import { eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isSessionTokenFormat, verifySessionToken } from '../lib/session.ts';
import type { UserProfile, UserRole } from '../shared/types.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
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

export async function upsertUserFromToken(decoded: DecodedIdToken): Promise<UserProfile> {
  try {
    const email = (decoded.email ?? 'operator@goldenhour.local').toLowerCase();
    const displayName =
      decoded.name ||
      email
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());

    const rows = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        displayName,
        role: 'control_room',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          updatedAt: new Date(),
        },
      })
      .returning();

    return toUserProfile(rows[0]);
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to verify user account. Please try again.', { cause: error });
  }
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
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty bearer token' });
    return;
  }

  // Path 1: Server-signed Email/Password session token
  if (isSessionTokenFormat(token)) {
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
      return;
    } catch (error) {
      console.error('Session user lookup failed:', error);
      res.status(500).json({ error: 'Database error while verifying session' });
      return;
    }
  }

  // Path 2: Firebase Google ID token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.userProfile = await upsertUserFromToken(decoded);
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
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
