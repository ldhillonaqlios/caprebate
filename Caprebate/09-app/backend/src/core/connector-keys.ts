/**
 * THE KEYS CLAUDE HOLDS FOR A MEMBER OF STAFF. Phase 166, 22 December 2026 (Lakhbir: "Build read-only").
 *
 * A person connects their own Claude. They sign in here as they always do, second step included, and press Allow. Claude
 * is then given a key, never their password. In the core, because it is a way of signing in: whatever ends a person's
 * sessions (src/core/auth.ts, revokeAllSessions) ends their connection too.
 *
 * WHAT MAKES A KEY GOOD, ASKED ON EVERY USE (`connectorPerson`), so nothing has to remember to take one away:
 *   the key is known, an ACCESS key and in time; its connection has not ended and is in time; the person is still
 *   allowed to connect, still has a working login that is not a client's, and still has the role they allowed it with.
 *
 * THE LIVES. An access key lasts an hour. A renewing key works once and gives a new pair. The whole connection ends after
 * 90 days, and the person signs in and presses Allow again: a renewing key alone never keeps a connection for ever.
 *
 * A RENEWING KEY USED TWICE means two holders, so the connection ends. The one exception is RENEW_AGAIN_MS: when our
 * answer is lost on the way, Claude asks again at once with the same key.
 */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AuditLog } from './audit.ts';
import type { Db } from './db.ts';
import type { User } from './users.ts';
import { findById, hashToken } from './users.ts';
import {
  deleteConnectorCodesExpired, deleteConnectorKeysExpired, deleteConnectorPeopleByUserId, getConnectorCode, getConnectorGrantById,
  getConnectorKey, getConnectorPerson, insertConnectorCode, insertConnectorGrant, insertConnectorKey, insertConnectorPerson,
  listConnectorGrantsOpenByUserId, listConnectorPeople, updateConnectorCodeUsed, updateConnectorGrantEndedById,
  updateConnectorGrantLastUsedById, updateConnectorGrantsEndedByUserId, updateConnectorKeyUsed,
} from './data.ts';

export const CONNECTOR_CODE_MS = 5 * 60 * 1000;
export const CONNECTOR_ACCESS_MS = 60 * 60 * 1000;
export const CONNECTOR_GRANT_MS = 90 * 24 * 60 * 60 * 1000;
export const RENEW_AGAIN_MS = 30 * 1000;
const LAST_USED_EVERY_MS = 60 * 1000;

export type ConnectorDeps = { readonly db: Db; readonly audit: AuditLog; readonly now: () => string };
type Grant = { id: string; user_id: string; role: string; created_at: string; expires_at: string; last_used_at: string | null; ended_at: string | null; reads_all: number; writes: number };
type Key = { key_hash: string; grant_id: string; kind: 'ACCESS' | 'RENEW'; expires_at: string; used_at: string | null };
type Code = { code_hash: string; grant_id: string; challenge: string; redirect_uri: string; expires_at: string; used_at: string | null };

export type KeyPair = { readonly access: string; readonly renew: string; readonly access_seconds: number };
/** `reads_all`: a super admin, on a connection they allowed for everything they can open (Phase 167). Asked again on every use. */
export type ConnectorPerson = { readonly user: User; readonly grant_id: string; readonly reads_all: boolean;
  /** Changes are switched on for this connection (Phase 168). Never without `reads_all`. */
  readonly writes: boolean };

const ms = (iso: string): number => Date.parse(iso);
const later = (d: ConnectorDeps, by: number): string => new Date(ms(d.now()) + by).toISOString();
const past = (d: ConnectorDeps, iso: string): boolean => ms(iso) <= ms(d.now());
const newKey = (): string => randomBytes(32).toString('base64url');

/* ------------------------------------------------------------------ *
 * who may connect
 * ------------------------------------------------------------------ */

/** Whether this login may connect Claude: switched on for them, still working, and staff. */
export function mayConnect(d: ConnectorDeps, user_id: string): boolean {
  const u = findById(d.db, user_id);
  return u !== undefined && !u.disabled && u.role !== 'CLIENT' && getConnectorPerson(d.db, [user_id]) !== undefined;
}

export type PersonLine = { readonly id: string; readonly display_name: string; readonly role: string; readonly allowed: boolean; readonly connected: boolean };

/** Every working staff login, whether they may connect, and whether they have. */
export function connectorPeople(d: ConnectorDeps): PersonLine[] {
  return listConnectorPeople<{ id: string; display_name: string; role: string; allowed: number; open: number }>(d.db, [d.now()])
    .map((r) => ({ id: r.id, display_name: r.display_name, role: r.role, allowed: r.allowed === 1, connected: r.allowed === 1 && r.open === 1 }));
}

/** Switch the connector on or off for one person. The caller has authorised it. Off ends what they have, at once. */
export function setMayConnect(d: ConnectorDeps, by: { id: string; role: string }, user_id: string, on: boolean): void {
  if (on) insertConnectorPerson(d.db, [user_id, by.id, d.now()]);
  else {
    deleteConnectorPeopleByUserId(d.db, [user_id]);
    updateConnectorGrantsEndedByUserId(d.db, [d.now(), 'SWITCHED_OFF', user_id]);
  }
  d.audit.append({ at: d.now(), kind: on ? 'CLAUDE_ALLOWED' : 'CLAUDE_NOT_ALLOWED', outcome: 'ALLOWED', actor_id: by.id, actor_role: by.role,
    object_type: 'user', object_id: user_id, detail: {} });
}

/* ------------------------------------------------------------------ *
 * connecting
 * ------------------------------------------------------------------ */

/** The person pressed Allow: a connection, and the single-use code Claude collects its keys with. */
export function allowConnection(d: ConnectorDeps, user: { id: string; role: string; super_admin?: boolean }, challenge: string, redirect_uri: string): string {
  // Tidying: a code or a key past its time is refused already, so its row is only dust.
  deleteConnectorCodesExpired(d.db, [later(d, -CONNECTOR_GRANT_MS)]);
  deleteConnectorKeysExpired(d.db, [later(d, -CONNECTOR_GRANT_MS)]);
  const grant_id = randomUUID();
  const code = newKey();
  insertConnectorGrant(d.db, [grant_id, user.id, user.role, d.now(), later(d, CONNECTOR_GRANT_MS), user.super_admin === true ? 1 : 0]);
  insertConnectorCode(d.db, [hashToken(code), grant_id, challenge, redirect_uri, later(d, CONNECTOR_CODE_MS)]);
  d.audit.append({ at: d.now(), kind: 'CLAUDE_CONNECTED', outcome: 'ALLOWED', actor_id: user.id, actor_role: user.role,
    object_type: 'connector_grant', object_id: grant_id, detail: { reads_all: user.super_admin === true } });
  return code;
}

/** Whether `verifier` is what the challenge was made from (PKCE, S256). */
function challengeMet(challenge: string, verifier: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const got = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  const want = Buffer.from(challenge);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** The connection behind a code or key, if everything about it still holds; and the person. */
function standing(d: ConnectorDeps, grant_id: string): { grant: Grant; user: User } | undefined {
  const grant = getConnectorGrantById<Grant>(d.db, [grant_id]);
  if (grant === undefined || grant.ended_at !== null || past(d, grant.expires_at)) return undefined;
  const user = findById(d.db, grant.user_id);
  if (user === undefined || !mayConnect(d, user.id) || user.role !== grant.role) return undefined;
  return { grant, user };
}

function issue(d: ConnectorDeps, grant: Grant): KeyPair {
  const access = newKey();
  const renew = newKey();
  // Neither outlives the connection.
  const access_until = new Date(Math.min(ms(later(d, CONNECTOR_ACCESS_MS)), ms(grant.expires_at))).toISOString();
  insertConnectorKey(d.db, [hashToken(access), grant.id, 'ACCESS', access_until]);
  insertConnectorKey(d.db, [hashToken(renew), grant.id, 'RENEW', grant.expires_at]);
  return { access, renew, access_seconds: Math.max(1, Math.floor((ms(access_until) - ms(d.now())) / 1000)) };
}

function endGrant(d: ConnectorDeps, grant: Grant, reason: string, outcome: 'ALLOWED' | 'REFUSED', actor?: { id: string; role: string }): void {
  if (updateConnectorGrantEndedById(d.db, [d.now(), reason, grant.id]).changes !== 1) return;
  d.audit.append({ at: d.now(), kind: 'CLAUDE_DISCONNECTED', outcome, actor_id: actor?.id ?? grant.user_id, ...(actor === undefined ? {} : { actor_role: actor.role }),
    object_type: 'connector_grant', object_id: grant.id, detail: { reason } });
}

/** Claude's code for its first keys. Null is refused, with no reason given. A code used twice ends the connection. */
export function keysForCode(d: ConnectorDeps, code: string, verifier: string, redirect_uri: string): KeyPair | null {
  const row = getConnectorCode<Code>(d.db, [hashToken(code)]);
  if (row === undefined) return null;
  const s = standing(d, row.grant_id);
  if (s === undefined) return null;
  if (row.used_at !== null) { endGrant(d, s.grant, 'CODE_USED_TWICE', 'REFUSED'); return null; }
  if (past(d, row.expires_at) || row.redirect_uri !== redirect_uri || !challengeMet(row.challenge, verifier)) return null;
  // One caller wins, however many ask at once.
  if (updateConnectorCodeUsed(d.db, [d.now(), row.code_hash]).changes !== 1) return null;
  return issue(d, s.grant);
}

/** A renewing key for a new pair. */
export function keysForRenewal(d: ConnectorDeps, renew: string): KeyPair | null {
  const row = getConnectorKey<Key>(d.db, [hashToken(renew)]);
  if (row === undefined || row.kind !== 'RENEW' || past(d, row.expires_at)) return null;
  const s = standing(d, row.grant_id);
  if (s === undefined) return null;
  if (row.used_at !== null) {
    if (ms(d.now()) - ms(row.used_at) <= RENEW_AGAIN_MS) return issue(d, s.grant);
    endGrant(d, s.grant, 'KEY_USED_TWICE', 'REFUSED');
    return null;
  }
  updateConnectorKeyUsed(d.db, [d.now(), row.key_hash]);
  return issue(d, s.grant);
}

/** Whose key this is, if it is good right now. */
export function connectorPerson(d: ConnectorDeps, access: string | undefined): ConnectorPerson | undefined {
  if (access === undefined || access === '') return undefined;
  const row = getConnectorKey<Key>(d.db, [hashToken(access)]);
  if (row === undefined || row.kind !== 'ACCESS' || past(d, row.expires_at)) return undefined;
  const s = standing(d, row.grant_id);
  if (s === undefined) return undefined;
  const last = s.grant.last_used_at;
  if (last === null || ms(d.now()) - ms(last) >= LAST_USED_EVERY_MS) updateConnectorGrantLastUsedById(d.db, [d.now(), s.grant.id]);
  return { user: s.user, grant_id: s.grant.id, reads_all: s.grant.reads_all === 1 && s.user.super_admin,
    writes: s.grant.writes === 1 && s.grant.reads_all === 1 && s.user.super_admin };
}

/** Whose connection this is, if it still stands (src/core/connector-filings.ts). */
export function connectionStands(d: ConnectorDeps, grant_id: string): User | undefined { return standing(d, grant_id)?.user; }

/** Whose connection this is, if it still stands and may make changes (src/core/connector-changes.ts). */
export function connectionWrites(d: ConnectorDeps, grant_id: string): User | undefined {
  const s = standing(d, grant_id);
  return s !== undefined && s.grant.writes === 1 && s.grant.reads_all === 1 && s.user.super_admin ? s.user : undefined;
}

/* ------------------------------------------------------------------ *
 * a person's own connections
 * ------------------------------------------------------------------ */

export type ConnectionLine = { readonly id: string; readonly created_at: string; readonly expires_at: string; readonly last_used_at: string | null; readonly reads_all: number; readonly writes: number };

export function openConnections(d: ConnectorDeps, user_id: string): ConnectionLine[] {
  return listConnectorGrantsOpenByUserId<ConnectionLine>(d.db, [user_id, d.now()]);
}

/** The person ends one of their own. Somebody else's, or none, is false. */
export function disconnect(d: ConnectorDeps, actor: { id: string; role: string }, grant_id: string): boolean {
  const g = getConnectorGrantById<Grant>(d.db, [grant_id]);
  if (g === undefined || g.user_id !== actor.id || g.ended_at !== null) return false;
  endGrant(d, g, 'DISCONNECTED', 'ALLOWED', actor);
  return true;
}
