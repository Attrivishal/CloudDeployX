import crypto from 'node:crypto';
import { Router } from 'express';
import { LoginInputSchema, RegisterInputSchema } from '@roleready/shared';
import type { StoredUserRecord, UserRepository } from '../repositories/types.js';
import { hashPassword, signToken, verifyPassword, verifyToken } from '../security/crypto.js';
import { authRateLimiter } from '../middleware/security.js';

export type { StoredUserRecord as StoredUser };

export function createAuthRouter(sessionSecret: string, usersRepo: UserRepository): Router {
  const router = Router();

  router.post('/register', authRateLimiter, async (req, res, next) => {
    try {
      const parsed = RegisterInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid registration details.',
            details: parsed.error.flatten()
          }
        });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const existing = await usersRepo.findByEmail(email);
      if (existing) {
        res.status(409).json({
          success: false,
          error: {
            code: 'EMAIL_EXISTS',
            message: 'An account with this email already exists.'
          }
        });
        return;
      }

      const user: StoredUserRecord = {
        id: crypto.randomUUID(),
        email,
        fullName: parsed.data.fullName,
        role: 'candidate',
        passwordHash: hashPassword(parsed.data.password),
        createdAt: new Date().toISOString()
      };

      try {
        await usersRepo.create(user);
      } catch (err) {
        if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
          res.status(409).json({
            success: false,
            error: {
              code: 'EMAIL_EXISTS',
              message: 'An account with this email already exists.'
            }
          });
          return;
        }
        throw err;
      }

      const token = signToken({ sub: user.id, email: user.email, role: user.role }, sessionSecret);
      res.status(201).json({
        success: true,
        data: {
          token,
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            createdAt: user.createdAt
          }
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authRateLimiter, async (req, res, next) => {
    try {
      const parsed = LoginInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid login credentials.'
          }
        });
        return;
      }

      const user = await usersRepo.findByEmail(parsed.data.email.toLowerCase());
      if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
        res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Email or password is incorrect.'
          }
        });
        return;
      }

      const token = signToken({ sub: user.id, email: user.email, role: user.role }, sessionSecret);
      res.json({
        success: true,
        data: {
          token,
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            createdAt: user.createdAt
          }
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', async (req, res, next) => {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing bearer token.' }
        });
        return;
      }
      const payload = verifyToken(header.slice(7), sessionSecret);
      if (!payload) {
        res.status(401).json({
          success: false,
          error: { code: 'INVALID_TOKEN', message: 'Token is invalid or expired.' }
        });
        return;
      }
      const user = await usersRepo.findByEmail(payload.email);
      if (!user) {
        res.status(404).json({
          success: false,
          error: { code: 'USER_NOT_FOUND', message: 'Account not found.' }
        });
        return;
      }
      res.json({
        success: true,
        data: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          createdAt: user.createdAt
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
