import { initializeApp } from 'firebase/app';
import { getAuth, type User } from 'firebase/auth';
import { API_URL } from './trpc';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
};

let authStr: any = null;

if (firebaseConfig.apiKey) {
  try {
    const app = initializeApp(firebaseConfig);
    authStr = getAuth(app);
  } catch (e) {
    console.error('Firebase init failed:', e);
  }
}

export const auth = authStr;

const DEFAULT_ADMIN_EMAILS = (
  import.meta.env.VITE_ADMIN_EMAILS || 'admin@glassbox.dev'
)
  .split(',')
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean);

export async function resolveIsAdminUser(
  user: User | null,
  forceRefresh = false,
): Promise<boolean> {
  if (!user) return false;
  try {
    const tokenResult = await user.getIdTokenResult(forceRefresh);
    if (tokenResult.claims.admin === true || tokenResult.claims.role === 'ADMIN') {
      return true;
    }

    const res = await fetch(`${API_URL}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${tokenResult.token}`,
      },
    });
    if (res.ok) {
      const data = (await res.json()) as { isAdmin?: boolean };
      return Boolean(data?.isAdmin);
    }
    if (res.status === 401 || res.status === 403) {
      return false;
    }
  } catch {
    // Fall back to configured admin email list for UI gating when backend is unreachable
  }

  return Boolean(user.email && DEFAULT_ADMIN_EMAILS.includes(user.email.toLowerCase()));
}
