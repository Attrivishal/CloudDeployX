import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  analyzeRepositoryToEvidence,
  cloneGithubRepoShallow,
  parseGithubRepoUrl,
  type TechnicalFinding
} from '@roleready/technical-analyzer';
import type { EvidenceItem } from '@roleready/assessment-engine';
import { verifyToken } from '../security/crypto.js';

const CreateRepoSchema = z.object({
  url: z.string().min(3).max(300)
});

type JobStatus = 'idle' | 'queued' | 'processing' | 'completed' | 'failed';

interface StoredRepository {
  id: string;
  ownerUserId: string;
  owner: string;
  name: string;
  url: string;
  cloneUrl: string;
  status: JobStatus;
  errorMessage: string | null;
  findings: TechnicalFinding[];
  evidence: EvidenceItem[];
  languages: string[];
  fileCount: number;
  createdAt: string;
  lastAnalyzedAt: string | null;
}

function authenticate(req: Request, res: Response, sessionSecret: string): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Valid Bearer token is required.' }
    });
    return null;
  }
  const payload = verifyToken(header.slice(7), sessionSecret);
  if (!payload) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_TOKEN', message: 'Token is invalid or expired.' }
    });
    return null;
  }
  return payload.sub;
}

export function createRepositoriesRouter(sessionSecret: string): Router {
  const router = Router();
  const store = new Map<string, StoredRepository>();

  function loadOwned(req: Request, res: Response): StoredRepository | null {
    const userId = authenticate(req, res, sessionSecret);
    if (!userId) return null;

    const id = String(req.params.id);
    const record = store.get(id);
    if (!record) {
      res.status(404).json({
        success: false,
        error: { code: 'REPOSITORY_NOT_FOUND', message: `Repository '${id}' not found.` }
      });
      return null;
    }
    if (record.ownerUserId !== userId) {
      res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not have access to this repository.' }
      });
      return null;
    }
    return record;
  }

  router.get('/', (req, res) => {
    const userId = authenticate(req, res, sessionSecret);
    if (!userId) return;

    const items = [...store.values()]
      .filter((r) => r.ownerUserId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        id: r.id,
        owner: r.owner,
        name: r.name,
        url: r.url,
        status: r.status,
        languages: r.languages,
        fileCount: r.fileCount,
        findingsCount: r.findings.length,
        lastAnalyzedAt: r.lastAnalyzedAt,
        createdAt: r.createdAt
      }));

    res.json({
      success: true,
      data: items,
      meta: { total: items.length }
    });
  });

  router.post('/', (req, res) => {
    const userId = authenticate(req, res, sessionSecret);
    if (!userId) return;

    const parsed = CreateRepoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid repository URL payload.' }
      });
      return;
    }

    let gh;
    try {
      gh = parseGithubRepoUrl(parsed.data.url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid GitHub repository URL.';
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_REPO_URL', message }
      });
      return;
    }

    const id = crypto.randomUUID();
    const record: StoredRepository = {
      id,
      ownerUserId: userId,
      owner: gh.owner,
      name: gh.repo,
      url: gh.htmlUrl,
      cloneUrl: gh.cloneUrl,
      status: 'idle',
      errorMessage: null,
      findings: [],
      evidence: [],
      languages: [],
      fileCount: 0,
      createdAt: new Date().toISOString(),
      lastAnalyzedAt: null
    };
    store.set(id, record);

    res.status(201).json({
      success: true,
      data: {
        id: record.id,
        owner: record.owner,
        name: record.name,
        url: record.url,
        status: record.status,
        createdAt: record.createdAt
      }
    });
  });

  router.get('/:id', (req, res) => {
    const record = loadOwned(req, res);
    if (!record) return;
    res.json({
      success: true,
      data: {
        id: record.id,
        owner: record.owner,
        name: record.name,
        url: record.url,
        status: record.status,
        languages: record.languages,
        fileCount: record.fileCount,
        findingsCount: record.findings.length,
        lastAnalyzedAt: record.lastAnalyzedAt
      }
    });
  });

  router.post('/:id/analyze', (req, res) => {
    const record = loadOwned(req, res);
    if (!record) return;

    const runValidators = Boolean(req.body?.runValidators);
    record.status = 'queued';
    record.errorMessage = null;

    // Schedule non-blocking background analysis so HTTP responds immediately.
    setImmediate(() => {
      record.status = 'processing';
      let cleanup: (() => void) | null = null;
      try {
        const cloned = cloneGithubRepoShallow({
          owner: record.owner,
          repo: record.name,
          cloneUrl: record.cloneUrl,
          htmlUrl: record.url
        });
        cleanup = cloned.cleanup;
        const { report, evidence } = analyzeRepositoryToEvidence(
          cloned.tmpDir,
          `${record.owner}/${record.name}`,
          { runValidators }
        );
        record.findings = report.findings;
        record.evidence = evidence;
        record.languages = report.languages;
        record.fileCount = report.fileCount;
        record.lastAnalyzedAt = new Date().toISOString();
        record.status = 'completed';
      } catch (err) {
        record.status = 'failed';
        record.errorMessage = err instanceof Error ? err.message : 'Repository analysis failed.';
      } finally {
        if (cleanup) cleanup();
      }
    });

    res.status(202).json({
      success: true,
      data: {
        id: record.id,
        status: record.status
      }
    });
  });

  router.get('/:id/status', (req, res) => {
    const record = loadOwned(req, res);
    if (!record) return;
    res.json({
      success: true,
      data: {
        id: record.id,
        status: record.status,
        errorMessage: record.errorMessage,
        lastAnalyzedAt: record.lastAnalyzedAt
      }
    });
  });

  router.get('/:id/findings', (req, res) => {
    const record = loadOwned(req, res);
    if (!record) return;
    res.json({
      success: true,
      data: {
        id: record.id,
        status: record.status,
        findings: record.findings,
        evidence: record.evidence
      }
    });
  });

  return router;
}
