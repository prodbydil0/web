import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './db';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function getAdminAuthStatus(): {
  configuredViaEnv: boolean;
  claimedInDb: boolean;
  needsInitialSetup: boolean;
} {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass) {
    return { configuredViaEnv: true, claimedInDb: false, needsInitialSetup: false };
  }
  const db = getDb();
  const row = db
    .prepare(`SELECT value_json FROM site_settings WHERE key = 'admin_password_hash'`)
    .get() as { value_json: string } | undefined;
  const hasDbHash = Boolean(row && JSON.parse(row.value_json));
  return {
    configuredViaEnv: false,
    claimedInDb: hasDbHash,
    needsInitialSetup: !hasDbHash,
  };
}

export function verifyAdminCredentials(password: string): boolean {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass) {
    const a = Buffer.from(password);
    const b = Buffer.from(envPass);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  const db = getDb();
  const row = db
    .prepare(`SELECT value_json FROM site_settings WHERE key = 'admin_password_hash'`)
    .get() as { value_json: string } | undefined;
  if (!row) return false;
  const storedHash = JSON.parse(row.value_json) as string;
  return verifyPassword(password, storedHash);
}

export function signAdminToken(): string {
  const payload = {
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12h
    jti: crypto.randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminToken(token: string): boolean {
  if (!token || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return payload.role === 'admin' && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Administrator authorization required.' });
    return;
  }
  next();
}

export function signOrderAccessToken(orderNumber: string, customerEmail: string): string {
  const payload = {
    orderNumber,
    email: customerEmail.toLowerCase(),
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30, // 30d lookup/receipt/upload token
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`order:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOrderAccessToken(token: string, expectedOrderNumber: string): boolean {
  if (!token || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`order:${encoded}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      orderNumber?: string;
      exp?: number;
    };
    return (
      payload.orderNumber === expectedOrderNumber &&
      typeof payload.exp === 'number' &&
      payload.exp > Date.now()
    );
  } catch {
    return false;
  }
}
