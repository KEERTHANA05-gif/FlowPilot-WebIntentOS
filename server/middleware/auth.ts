import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../config/db.ts';
import { env } from '../config/env.ts';
import { SafeUser, toSafeUser, UserRole } from '../models/schemas.ts';

export interface AuthenticatedRequest extends Request {
  user?: SafeUser;
}

interface JwtPayload {
  sub: string;
  email: string;
}

export function signAuthToken(user: SafeUser): string {
  return jwt.sign({ sub: user.id, email: user.email }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

/**
 * Verifies JWT signature and reloads the user's current role directly from the database.
 * Never trusts role information supplied by the client or stale token claims.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Authentication required. Please sign in with a valid Bearer token.',
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    if (!decoded || typeof decoded.sub !== 'string') {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }

    const dbUser = await db.findUserById(decoded.sub);
    if (!dbUser) {
      res.status(401).json({ error: 'User account no longer exists.' });
      return;
    }

    req.user = toSafeUser(dbUser);
    next();
  } catch {
    res.status(401).json({
      error: 'Session token is invalid or expired. Please sign in again.',
    });
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Role "${req.user.role}" does not have permission for this resource. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}
