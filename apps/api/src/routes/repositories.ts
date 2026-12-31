import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  analyzeRepositoryToEvidence,
  cloneGithubRepoShallow,
  parseGithubRepoUrl
} from '@roleready/technical-analyzer';
import { authenticate } from '../middleware/auth.js';
import type { RepositoryStore, StoredRepositoryRecord } from '../repositories/types.js';

const CreateRepoSchema = z.object({
  url: z.string().min(3).max(300)
});

export function createRepositoriesRouter(
  sessionSecret: string,
  repoStore: RepositoryStore
): Router {
  const router = Router();

  async function loadOwned(req: Request, res: Response): Promise<StoredRepositoryRecord | null> {
    const userId = authenticate(req, res, sessionSecret);
    if (!userId) return null;

    const id = String(req.params.id);
    const record = await repoStore.findById(id);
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

  router.get('/', async (req, res, next) => {
    try {
      const userId = authenticate(req, res, sessionSecret);
      if (!userId) return;

      const records = await repoStore.listByUser(userId);
      const items = records.map((r) => ({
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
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

      const record: StoredRepositoryRecord = {
        id: crypto.randomUUID(),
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
      await repoStore.create(record);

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
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const record = await loadOwned(req, res);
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
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/analyze', async (req, res, next) => {
    try {
      const record = await loadOwned(req, res);
      if (!record) return;

      const runValidators = Boolean(req.body?.runValidators);
      record.status = 'queued';
      record.errorMessage = null;
      await repoStore.update(record);

      // Schedule non-blocking background analysis (BullMQ migration is tracked separately).
      setImmediate(async () => {
        record.status = 'processing';
        await repoStore.update(record).catch(() => undefined);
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
          await repoStore.update(record);
        } catch (err) {
          record.status = 'failed';
          record.errorMessage = err instanceof Error ? err.message : 'Repository analysis failed.';
          await repoStore.update(record).catch(() => undefined);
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
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/status', async (req, res, next) => {
    try {
      const record = await loadOwned(req, res);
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
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/findings', async (req, res, next) => {
    try {
      const record = await loadOwned(req, res);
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
    } catch (err) {
      next(err);
    }
  });

  return router;
}
