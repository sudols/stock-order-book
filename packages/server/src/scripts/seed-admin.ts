import 'dotenv/config';
import crypto from 'node:crypto';
import { getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import '../middleware/auth.js';

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const eqArg = process.argv.find((arg) => arg.startsWith(prefix));
  return eqArg ? eqArg.slice(prefix.length) : undefined;
}

function generateStrongPassword(): string {
  const raw = crypto.randomBytes(16).toString('base64url');
  return `Gb!${raw}9A`;
}

async function main() {
  if (getApps().length === 0) {
    throw new Error(
      'Firebase Admin SDK is not initialized. Ensure FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY are set in .env.',
    );
  }

  const email = (parseArg('--email') || process.env.ADMIN_EMAIL || 'admin@glassbox.dev').trim();
  const explicitPassword = parseArg('--password') || process.env.ADMIN_PASSWORD;
  const password = explicitPassword || generateStrongPassword();
  const resetPassword = process.argv.includes('--reset-password') || !explicitPassword;

  const auth = getAuth();
  let userRecord;
  let created = false;

  try {
    userRecord = await auth.getUserByEmail(email);
    if (resetPassword) {
      userRecord = await auth.updateUser(userRecord.uid, {
        password,
        emailVerified: true,
        displayName: userRecord.displayName || 'Glass-Box Admin',
      });
    }
  } catch (err: any) {
    if (err?.code !== 'auth/user-not-found') {
      throw err;
    }
    userRecord = await auth.createUser({
      email,
      password,
      displayName: 'Glass-Box Admin',
      emailVerified: true,
    });
    created = true;
  }

  const existingClaims = userRecord.customClaims ?? {};
  await auth.setCustomUserClaims(userRecord.uid, {
    ...existingClaims,
    admin: true,
    role: 'ADMIN',
  });

  const verified = await auth.getUser(userRecord.uid);

  console.log(created ? 'Created Firebase Admin account:' : 'Updated Firebase Admin account:');
  console.log(`  UID:      ${verified.uid}`);
  console.log(`  Email:    ${verified.email}`);
  console.log(`  Claims:   ${JSON.stringify(verified.customClaims)}`);
  if (created || resetPassword) {
    console.log(`  Password: ${password}`);
  }
}

main().catch((err) => {
  console.error('Failed to provision admin user:', err);
  process.exit(1);
});
