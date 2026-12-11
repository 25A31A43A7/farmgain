import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { prisma } from '../utils/prisma.js';

export const AUTH_COOKIE_NAME = 'fg_session';

export interface AuthUser {
  id: string;
  fullName: string;
  mobile: string;
  role: 'FARMER' | 'OPERATOR' | 'ADMIN';
  preferredLanguage: 'en-IN' | 'te-IN' | 'hi-IN';
  isDemoAccount: boolean;
  farmerProfileId?: string;
  operatorProfileId?: string;
  operatorCentreId?: string;
  adminProfileId?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signSessionToken(payload: { userId: string; role: string }): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '7d' });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    path: '/',
  });
}

async function resolveUserFromToken(token: string): Promise<AuthUser | null> {
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as { userId: string; role: string };
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        farmerProfile: { select: { id: true } },
        operatorProfile: { select: { id: true, centreId: true } },
        adminProfile: { select: { id: true } },
      },
    });
    if (!user) return null;
    return {
      id: user.id,
      fullName: user.fullName,
      mobile: user.mobile,
      role: user.role as AuthUser['role'],
      preferredLanguage: user.preferredLanguage as AuthUser['preferredLanguage'],
      isDemoAccount: user.isDemoAccount,
      farmerProfileId: user.farmerProfile?.id,
      operatorProfileId: user.operatorProfile?.id,
      operatorCentreId: user.operatorProfile?.centreId,
      adminProfileId: user.adminProfile?.id,
    };
  } catch {
    return null;
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (token) {
    const user = await resolveUserFromToken(token);
    if (user) req.user = user;
  }
  next();
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please log in to FarmGain.' });
    return;
  }
  const user = await resolveUserFromToken(token);
  if (!user) {
    clearAuthCookie(res);
    res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    return;
  }
  req.user = user;
  next();
}

export function requireRole(...roles: Array<'FARMER' | 'OPERATOR' | 'ADMIN'>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${roles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

export const sensitiveActionLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again.' },
});
