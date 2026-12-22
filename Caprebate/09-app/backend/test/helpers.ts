/** Shared fixtures. A fake hasher keeps the suite fast; the real one is exercised in core/auth.test.ts. */
import type { App } from '../src/core/app.ts';
import { buildApp } from '../src/app/build-app.ts';
import type { PasswordHasher } from '../src/core/password.ts';
import type { Actor } from '../src/core/authz.ts';
import type { AppRole } from '../src/core/roles.ts';
import { randomUUID } from 'node:crypto';
import type { Db } from '../src/core/db.ts';
import { AuditLog } from '../src/core/audit.ts';
import { seedSignatureRecord } from '../src/modules/claims/signing.ts';

/**
 * PHASE 146f: A LETTER A FIXTURE MARKS SIGNED ALSO NEEDS ITS SIGNATURE RECORD, because assertSignedEngagement now
 * reads the record (src/modules/claims/signing.ts). Writes one marked SEED if the engagement has none. Idempotent.
 */
export function signatureRecordFor(db: Db, business_id: string, at: string): void {
  const has = db.get<{ n: number }>(
    'SELECT COUNT(*) AS n FROM engagement_signatures s JOIN engagements e ON e.id = s.engagement_id WHERE e.business_id = ?', [business_id])?.n ?? 0;
  if (has === 0) seedSignatureRecord({ db, audit: new AuditLog(db), now: () => at, newId: randomUUID }, business_id, at);
}

/**
 * NOT A PASSWORD HASHER. It is a marker so a test can prove that what a
 * response leaks would have been recognisable if it leaked. Never exported
 * from src/, and never used by anything that runs outside a test.
 */
export function fakeHasher(): PasswordHasher {
  return {
    id: 'fake',
    async hash(p: string): Promise<string> { return `fake$${p}`; },
    async verify(stored: string, p: string): Promise<boolean> { return stored === `fake$${p}`; },
    needsRehash(): boolean { return false; },
  };
}

let tick = 0;
export function fixedClock(): () => string {
  return () => new Date(Date.UTC(2026, 8, 8, 12, 0, 0) + tick++ * 1000).toISOString();
}

export async function testApp(hasher?: PasswordHasher): Promise<App> {
  // PHASE 151j: the unit tests sign in with a password alone, so the second step is off here, and said so. It is
  // proved on the default (every staff login must) in test/core/sign-in-steps.test.ts.
  return buildApp({ hasher: hasher ?? fakeHasher(), now: fixedClock(), twoFactor: 'off' });
}

export function actor(role: AppRole, id = `u-${role}`, business_id: string | null = null): Actor {
  // Phase 165: 'ADMIN' here is the super admin, as the seeded Admin is. An Admin without the mark is spelt out by its test.
  return { id, role, business_id: role === 'CLIENT' ? business_id : null, disabled: false, super_admin: role === 'ADMIN' };
}

/** Walks any value and yields every string and number in it, at any depth. */
export function* scalars(v: unknown): Generator<string | number> {
  if (typeof v === 'string' || typeof v === 'number') { yield v; return; }
  if (Array.isArray(v)) { for (const x of v) yield* scalars(x); return; }
  if (v !== null && typeof v === 'object') {
    for (const x of Object.values(v as Record<string, unknown>)) yield* scalars(x);
  }
}

/** Every key name in a value, at any depth. */
export function* keys(v: unknown): Generator<string> {
  if (Array.isArray(v)) { for (const x of v) yield* keys(x); return; }
  if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) { yield k; yield* keys(x); }
  }
}
