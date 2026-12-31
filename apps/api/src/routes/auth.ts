import crypto from 'node:crypto';
import { Router } from 'express';
import { LoginInputSchema, RegisterInputSchema } from '@roleready/shared';
import { hashPassword, signToken, verifyPassword, verifyToken } from '../security/crypto.js';
import { authRateLimiter } from '../middleware/security.js';

export interface StoredUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  passwordHash: string;
  createdAt: string;
}

export function createAuthRouter(sessionSecret: string): Router {
  const router = Router();
  const usersByEmail = new Map<string, StoredUser>();

  router.post('/register', authRateLimiter, (req, res) => {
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
    if (usersByEmail.has(email)) {
      res.status(409).json({
        success: false,
        error: {
          code: 'EMAIL_EXISTS',
          message: 'An account with this email already exists.'
        }
      });
      return;
    }

    const user: StoredUser = {
      id: crypto.randomUUID(),
      email,
      fullName: parsed.data.fullName,
      role: 'candidate',
      passwordHash: hashPassword(parsed.data.password),
      createdAt: new Date().toISOString()
    };
    usersByEmail.set(email, user);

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
  });

  router.post('/login', authRateLimiter, (req, res) => {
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

    const user = usersByEmail.get(parsed.data.email.toLowerCase());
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
  });

  router.get('/me', (req, res) => {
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
    const user = usersByEmail.get(payload.email);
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
  });

  return router;
}
