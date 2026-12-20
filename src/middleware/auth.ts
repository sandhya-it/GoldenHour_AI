import { eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { isSessionTokenFormat, verifySessionToken } from '../lib/session.ts';
import type { UserProfile, UserRole } from '../shared/types.ts';

export interface AuthRequest extends Request {
  userProfile?: UserProfile;
}

function toUserProfile(u: typeof users.$inferSelect): UserProfile {
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    role: (u.role as UserRole) || 'control_room',
    assignedHospitalId: u.assignedHospitalId ?? null,
    assignedAmbulanceId: u.assignedAmbulanceId ?? null,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || !isSessionTokenFormat(token)) {
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
    return;
  }

  try {
    const rows = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
    if (rows.length === 0 || rows[0].uid !== payload.uid) {
      res.status(401).json({ error: 'Unauthorized: Account not found' });
      return;
    }
    req.userProfile = toUserProfile(rows[0]);
    next();
  } catch (error) {
    console.error('Session user lookup failed:', error);
    res.status(500).json({ error: 'Database error while verifying session' });
  }
};

export const requireRole = (allowed: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.userProfile) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!allowed.includes(req.userProfile.role)) {
      res.status(403).json({
        error: `Forbidden: Role '${req.userProfile.role}' cannot perform this action.`,
      });
      return;
    }
    next();
  };
};

export async function getUserById(id: number) {
  const rows = await db.select().from(users).where(eq(users.id, id));
  return rows[0] ?? null;
}
