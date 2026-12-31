import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { Router } from 'express';
import {
  analyzeResumeText,
  extractResumeText,
  MAX_RESUME_BYTES,
  validateResumeBuffer
} from '@roleready/resume-engine';
import type { SkillTaxonomy } from '@roleready/role-engine';
import { authenticate } from '../middleware/auth.js';
import type { ResumeRepository, StoredResumeRecord } from '../repositories/types.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_BYTES,
    files: 1
  }
});

export function createResumesRouter(
  taxonomy: SkillTaxonomy,
  localStorageDir: string,
  sessionSecret: string,
  resumesRepo: ResumeRepository
): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const userId = authenticate(req, res, sessionSecret);
      if (!userId) return;

      const records = await resumesRepo.listByUser(userId);
      const items = records.map((r) => ({
        id: r.id,
        originalName: r.originalName,
        fileType: r.fileType,
        sizeBytes: r.sizeBytes,
        sha256: r.sha256,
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

  router.post('/', upload.single('file'), async (req, res) => {
    try {
      const userId = authenticate(req, res, sessionSecret);
      if (!userId) return;

      if (!req.file || !req.file.buffer) {
        res.status(400).json({
          success: false,
          error: { code: 'FILE_REQUIRED', message: 'Upload a PDF or DOCX file in the "file" field.' }
        });
        return;
      }

      // Validate magic bytes first before extracting or saving to disk.
      const fileType = validateResumeBuffer(req.file.buffer);
      const extracted = await extractResumeText(req.file.buffer);

      const id = crypto.randomUUID();
      const safeName = `${id}.${fileType}`;
      fs.mkdirSync(localStorageDir, { recursive: true });
      fs.writeFileSync(path.join(localStorageDir, safeName), req.file.buffer);

      const record: StoredResumeRecord = {
        id,
        ownerUserId: userId,
        originalName: path.basename(req.file.originalname),
        fileType,
        sizeBytes: req.file.size,
        sha256: extracted.sha256,
        storageKey: safeName,
        extractedText: extracted.text,
        createdAt: new Date().toISOString()
      };
      await resumesRepo.create(record);

      res.status(201).json({
        success: true,
        data: {
          id: record.id,
          originalName: record.originalName,
          fileType: record.fileType,
          sizeBytes: record.sizeBytes,
          sha256: record.sha256,
          createdAt: record.createdAt
        }
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to process resume upload.';
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_RESUME', message }
      });
    }
  });

  router.post('/:id/analyze', async (req, res, next) => {
    try {
      const userId = authenticate(req, res, sessionSecret);
      if (!userId) return;

      const id = String(req.params.id);
      const record = await resumesRepo.findById(id);
      if (!record) {
        res.status(404).json({
          success: false,
          error: { code: 'RESUME_NOT_FOUND', message: `Resume '${id}' not found.` }
        });
        return;
      }

      if (record.ownerUserId !== userId) {
        res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You do not have access to this resume.' }
        });
        return;
      }

      const analysis = analyzeResumeText(record.extractedText, taxonomy);
      res.json({
        success: true,
        data: {
          resumeId: record.id,
          fileType: record.fileType,
          originalName: record.originalName,
          ...analysis
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
