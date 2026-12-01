import { initializeApp, cert, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

// Initialize Firebase Admin SDK (runs once on import).
// Requires FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY env vars.
const hasCredentials =
  process.env.FIREBASE_PROJECT_ID &&
  process.env.FIREBASE_CLIENT_EMAIL &&
  process.env.FIREBASE_PRIVATE_KEY;

if (hasCredentials) {
  const firebaseConfig: ServiceAccount = {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  };
  initializeApp({ credential: cert(firebaseConfig) });
} else {
  console.warn('⚠️ No Firebase credentials found. Using MOCK AUTH.');
}

export class AuthError extends Error {
  readonly statusCode: 401 | 403;

  constructor(message: string, statusCode: 401 | 403) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
  }
}

export interface VerifiedAuthSession {
  uid: string;
  email?: string;
  isAdmin: boolean;
}

export interface VerifiedAdminUser {
  uid: string;
  email?: string;
  isAdmin: true;
}

export function extractBearerToken(authHeader?: string | string[]): string | null {
  const headerValue = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

const DEFAULT_ADMIN_EMAILS = 'admin@glassbox.dev';

export function isAdminClaims(
  decoded: { admin?: unknown; role?: unknown; email?: unknown },
  adminEmailsRaw: string | undefined = process.env.ADMIN_EMAILS ?? DEFAULT_ADMIN_EMAILS,
): boolean {
  if (decoded.admin === true || decoded.role === 'ADMIN') {
    return true;
  }

  if (typeof decoded.email === 'string' && adminEmailsRaw) {
    const allowed = new Set(
      adminEmailsRaw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    );
    if (allowed.has(decoded.email.toLowerCase())) {
      return true;
    }
  }

  return false;
}

/**
 * Verify a Firebase ID token and return the user's UID.
 * Throws on invalid / expired tokens.
 */
export async function verifyFirebaseToken(token: string): Promise<string> {
  // Allow Market Maker Bot
  if (process.env.BOT_SECRET_KEY && token === process.env.BOT_SECRET_KEY) {
    return 'mock-market-maker-bot';
  }

  if (!hasCredentials) {
    throw new Error('Firebase credentials not configured');
  }

  try {
    const decodedToken = await getAuth().verifyIdToken(token);
    return decodedToken.uid;
  } catch (error) {
    console.error('Error verifying Firebase token:', error);
    throw new Error('Unauthorized');
  }
}

/**
 * Verify a Firebase ID token and return session metadata including admin status.
 * Throws AuthError (401) if credentials are missing or the token is invalid.
 */
export async function verifyFirebaseSession(token: string): Promise<VerifiedAuthSession> {
  if (!hasCredentials) {
    throw new AuthError('Firebase credentials not configured', 401);
  }

  let decodedToken: Awaited<ReturnType<ReturnType<typeof getAuth>['verifyIdToken']>>;
  try {
    decodedToken = await getAuth().verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase token:', error);
    throw new AuthError('Unauthorized', 401);
  }

  return {
    uid: decodedToken.uid,
    email: decodedToken.email,
    isAdmin: isAdminClaims(decodedToken),
  };
}

/**
 * Verify a Firebase ID token and enforce admin privileges (`admin: true`, `role: 'ADMIN'`,
 * or `ADMIN_EMAILS` allowlist). Throws AuthError (401/403).
 */
export async function verifyFirebaseAdminToken(token: string): Promise<VerifiedAdminUser> {
  const session = await verifyFirebaseSession(token);
  if (!session.isAdmin) {
    throw new AuthError('Forbidden: Admin access required', 403);
  }

  return {
    uid: session.uid,
    email: session.email,
    isAdmin: true,
  };
}
