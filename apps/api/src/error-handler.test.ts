import path from 'node:path';
import express from 'express';
import multer from 'multer';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { evaluateAssessment } from '@roleready/assessment-engine';
import { loadRoleCatalogue, loadSkillTaxonomy } from '@roleready/role-engine';
import { errorHandler } from './middleware/security.js';

const DATA_DIR = path.resolve(process.cwd(), '../../data');

describe('Task H5 RC-02: API errorHandler 4xx mapping', () => {
  function makeApp(err: Error) {
    const app = express();
    app.get('/boom', (_req, _res, next) => next(err));
    app.use(errorHandler);
    return app;
  }

  it('returns 413 FILE_TOO_LARGE for Multer LIMIT_FILE_SIZE', async () => {
    const res = await request(makeApp(new multer.MulterError('LIMIT_FILE_SIZE'))).get('/boom');
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('returns 400 INVALID_UPLOAD for other Multer errors', async () => {
    const res = await request(makeApp(new multer.MulterError('LIMIT_UNEXPECTED_FILE'))).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_UPLOAD');
  });

  it('returns 400 INVALID_JSON for malformed JSON body SyntaxError', async () => {
    const err = Object.assign(new SyntaxError('Unexpected token'), { status: 400 });
    const res = await request(makeApp(err)).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('returns 500 INTERNAL_ERROR without leaking internal messages on unexpected errors', async () => {
    const res = await request(makeApp(new Error('secret-db-password-leak'))).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('secret-db-password-leak');
  });
});

describe('Task H5 RC-01: Empty evidence assessment honesty', () => {
  it('produces zero score, zero coverage, low confidence, and all not_assessed findings for empty evidence', () => {
    const roles = loadRoleCatalogue(DATA_DIR);
    const taxonomy = loadSkillTaxonomy(DATA_DIR);
    const skillNames = Object.fromEntries(taxonomy.skills.map((s) => [s.skill_id, s.name]));
    const role = roles.find((r) => r.role_id === 'junior-devops-engineer')!;

    const output = evaluateAssessment(role, [], skillNames);
    expect(output.overallScore).toBe(0);
    expect(output.evidenceCoverage).toBe(0);
    expect(output.confidence).toBe('low');
    expect(output.findings.every((f) => f.status === 'not_assessed')).toBe(true);
    expect(output.findings.every((f) => f.evidenceCount === 0)).toBe(true);
  });
});
