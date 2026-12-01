import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, hashPassword, verifyPassword, writeAuditLog } from './db.ts';
import type { AuthUser, UserRole } from '../src/types/rescue.ts';

const RUNTIME_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

interface TokenPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

export function signToken(user: AuthUser): string {
  const payload: TokenPayload = {
    uid: user.id,
    role: user.role,
    exp: Date.now() + 12 * 3600 * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', RUNTIME_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', RUNTIME_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.uid || parsed.exp < Date.now()) return null;

    if (parsed.uid === 'ADMIN-ENV') {
      return {
        id: 'ADMIN-ENV',
        email: 'admin@rescuemesh.local',
        name: 'System Administrator',
        role: 'admin',
        teamId: null,
      };
    }

    const row = db
      .prepare('SELECT id, email, name, role, team_id FROM users WHERE id = ?')
      .get(parsed.uid) as
      | { id: string; email: string; name: string; role: UserRole; team_id: string | null }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      teamId: row.team_id,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (token) {
    const user = verifyToken(token);
    if (user) req.user = user;
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const user = verifyToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
    return;
  }
  req.user = user;
  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied for role '${req.user.role}'. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

export function getAdminClaimStatus(): { adminClaimed: boolean; envPasscodeActive: boolean } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const existingAdmin = db
    .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    .get() as { id: string } | undefined;
  return {
    adminClaimed: Boolean(existingAdmin),
    envPasscodeActive: Boolean(envPass && envPass.length > 0),
  };
}

export function registerAuthRoutes(app: import('express').Express): void {
  app.get('/api/auth/me', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const adminStatus = getAdminClaimStatus();
    res.json({
      user: req.user ?? null,
      ...adminStatus,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT id, email, name, role, password_hash, salt, team_id FROM users WHERE email = ?')
      .get(email) as
      | {
          id: string;
          email: string;
          name: string;
          role: UserRole;
          password_hash: string;
          salt: string;
          team_id: string | null;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash, row.salt)) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const user: AuthUser = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      teamId: row.team_id,
    };
    const token = signToken(user);
    writeAuditLog(user.id, user.role, 'USER_LOGIN', 'user', user.id, `Signed in as ${user.role}`);
    res.json({ token, user });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !email.includes('@') || !name || password.length < 8) {
      res.status(400).json({
        error: 'Valid email, name, and password (at least 8 characters) are required.',
      });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const id = `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const { hash, salt } = hashPassword(password);
    db.prepare(
      `INSERT INTO users (id, email, name, role, password_hash, salt, team_id, created_at)
       VALUES (?, ?, ?, 'resident', ?, ?, NULL, ?)`
    ).run(id, email, name, hash, salt, new Date().toISOString());

    const user: AuthUser = { id, email, name, role: 'resident', teamId: null };
    const token = signToken(user);
    writeAuditLog(id, 'resident', 'USER_REGISTERED', 'user', id, 'Resident account registered');
    res.status(201).json({ token, user });
  });

  // First-run admin claim OR ADMIN_PASSCODE verification
  app.post('/api/auth/admin-access', (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const email =
      typeof req.body?.email === 'string' && req.body.email.trim()
        ? req.body.email.trim().toLowerCase()
        : 'admin@rescuemesh.local';
    const name =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : 'System Administrator';

    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass && envPass.length > 0) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPass);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ error: 'Invalid administrator passcode.' });
        return;
      }
      const adminUser: AuthUser = {
        id: 'ADMIN-ENV',
        email,
        name,
        role: 'admin',
        teamId: null,
      };
      const token = signToken(adminUser);
      writeAuditLog('ADMIN-ENV', 'admin', 'ADMIN_LOGIN', 'user', 'ADMIN-ENV', 'Administrator authenticated via environment passcode');
      res.json({ token, user: adminUser });
      return;
    }

    const existingAdmin = db
      .prepare("SELECT id, email, name, role, password_hash, salt FROM users WHERE role = 'admin' LIMIT 1")
      .get() as
      | { id: string; email: string; name: string; role: UserRole; password_hash: string; salt: string }
      | undefined;

    if (!existingAdmin) {
      if (passcode.length < 8) {
        res.status(400).json({
          error: 'First-run admin claim requires a password of at least 8 characters.',
        });
        return;
      }
      const id = 'USR-ADMIN-01';
      const { hash, salt } = hashPassword(passcode);
      db.prepare(
        `INSERT INTO users (id, email, name, role, password_hash, salt, team_id, created_at)
         VALUES (?, ?, ?, 'admin', ?, ?, NULL, ?)`
      ).run(id, email, name, hash, salt, new Date().toISOString());

      const adminUser: AuthUser = { id, email, name, role: 'admin', teamId: null };
      const token = signToken(adminUser);
      writeAuditLog(id, 'admin', 'ADMIN_CLAIMED', 'user', id, 'First-run administrator credential claimed');
      res.status(201).json({ token, user: adminUser });
      return;
    }

    if (!verifyPassword(passcode, existingAdmin.password_hash, existingAdmin.salt)) {
      res.status(401).json({ error: 'Invalid administrator password.' });
      return;
    }

    const adminUser: AuthUser = {
      id: existingAdmin.id,
      email: existingAdmin.email,
      name: existingAdmin.name,
      role: 'admin',
      teamId: null,
    };
    const token = signToken(adminUser);
    writeAuditLog(adminUser.id, 'admin', 'ADMIN_LOGIN', 'user', adminUser.id, 'Administrator signed in');
    res.json({ token, user: adminUser });
  });

  // Preview demo role session (strictly non-admin demo accounts only)
  app.post('/api/auth/demo-session', (req: Request, res: Response) => {
    const requestedRole = req.body?.role;
    const roleMap: Record<string, string> = {
      coordinator: 'USR-COORD-01',
      rescue_team: 'USR-TEAM-01',
      resident: 'USR-RES-01',
    };
    const targetId = typeof requestedRole === 'string' ? roleMap[requestedRole] : undefined;
    if (!targetId) {
      res.status(400).json({
        error: 'Demo quick access is restricted to resident, rescue_team, or coordinator preview roles.',
      });
      return;
    }

    const row = db
      .prepare('SELECT id, email, name, role, team_id FROM users WHERE id = ?')
      .get(targetId) as
      | { id: string; email: string; name: string; role: UserRole; team_id: string | null }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Demo role account not found.' });
      return;
    }

    const user: AuthUser = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      teamId: row.team_id,
    };
    const token = signToken(user);
    writeAuditLog(user.id, user.role, 'DEMO_SESSION_START', 'user', user.id, `Started preview session as ${user.role}`);
    res.json({ token, user });
  });
}
