import type { Request, Response } from 'express';
import { verifyToken } from '../security/crypto.js';

/**
 * Extracts and verifies a Bearer JWT/HMAC token and returns the authenticated user ID.
 * Writes a 401 response and returns null if missing or invalid.
 */
export function authenticate(req: Request, res: Response, sessionSecret: string): string | null {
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
