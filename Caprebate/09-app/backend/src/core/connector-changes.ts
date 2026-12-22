/**
 * THE CHANGES A SUPER ADMIN'S CLAUDE HAS FILLED IN, WAITING FOR A YES. Phase 168, 22 December 2026 (Lakhbir: "read
 * everything and write if they wish").
 *
 * Kept here, beside the keys (src/core/connector-keys.ts), because whether one may still be made hangs on the same things:
 * a connection that stands, for everything, belonging to someone who is a super admin now, with changes switched on. All
 * of it is asked again when the change is made, not only when it was prepared.
 */
import { randomUUID } from 'node:crypto';
import { connectionWrites, type ConnectorDeps } from './connector-keys.ts';
import {
  deleteConnectorChangeById, deleteConnectorChangesByGrantId, deleteConnectorChangesExpired, getConnectorChangeById, getConnectorChangesCountByGrantId,
  getConnectorGrantById, insertConnectorChange, listConnectorChangesByUserId, updateConnectorGrantWritesById,
} from './data.ts';

/** How long a prepared change waits. */
export const CHANGE_MS = 30 * 60 * 1000;
export const CHANGES_WAITING_MAX = 20;

export type ChangeLine = { readonly label: string; readonly from: string; readonly to: string; readonly changed: boolean };
/** One filled form: where it is, what it will send, and what a person is shown. */
export type Change = {
  /** The screen the form is on, and the form's own fingerprint there: if either is different later, the change is off. */
  readonly page: string; readonly mark: string;
  readonly target: string; readonly body: string;
  readonly screen: string; readonly heading: string; readonly about: string; readonly button: string; readonly lines: readonly ChangeLine[];
};
export type WaitingChange = { readonly id: string; readonly grant_id: string; readonly level: 'CHAT' | 'CONFIRM'; readonly expires_at: string; readonly change: Change };
type Row = { id: string; grant_id: string; level: 'CHAT' | 'CONFIRM'; expires_at: string; change: string };
const read = (r: Row): WaitingChange => ({ ...r, change: JSON.parse(r.change) as Change });

export function clearOldChanges(d: ConnectorDeps): void { deleteConnectorChangesExpired(d.db, [d.now()]); }

/** Undefined when too many are waiting already. */
export function keepChange(d: ConnectorDeps, grant_id: string, level: 'CHAT' | 'CONFIRM', change: Change): WaitingChange | undefined {
  clearOldChanges(d);
  if ((getConnectorChangesCountByGrantId<{ n: number }>(d.db, [grant_id])?.n ?? 0) >= CHANGES_WAITING_MAX) return undefined;
  const w: WaitingChange = { id: randomUUID(), grant_id, level, expires_at: new Date(Date.parse(d.now()) + CHANGE_MS).toISOString(), change };
  insertConnectorChange(d.db, [w.id, grant_id, level, JSON.stringify(change), w.expires_at]);
  return w;
}

/** The change, if it is this person's and could be made right now. */
export function waitingChange(d: ConnectorDeps, user_id: string, id: string): WaitingChange | undefined {
  const r = getConnectorChangeById<Row>(d.db, [id]);
  if (r === undefined || r.expires_at <= d.now() || connectionWrites(d, r.grant_id)?.id !== user_id) return undefined;
  return read(r);
}

export function changesToConfirm(d: ConnectorDeps, user_id: string): WaitingChange[] {
  return listConnectorChangesByUserId<Row>(d.db, [user_id, d.now()]).filter((r) => r.level === 'CONFIRM' && connectionWrites(d, r.grant_id) !== undefined).map(read);
}

/** Take it, to make it or to cancel it. True for one caller only, however many ask at once. */
export function takeChange(d: ConnectorDeps, id: string): boolean { return deleteConnectorChangeById(d.db, [id]).changes === 1; }

/** The person switches changes on or off for one of their own connections. Off drops whatever was waiting. */
export function setConnectionWrites(d: ConnectorDeps, actor: { id: string; role: string; super_admin?: boolean }, grant_id: string, on: boolean): boolean {
  const g = getConnectorGrantById<{ user_id: string; ended_at: string | null; reads_all: number }>(d.db, [grant_id]);
  if (g === undefined || g.user_id !== actor.id || g.ended_at !== null || (on && (g.reads_all !== 1 || actor.super_admin !== true))) return false;
  updateConnectorGrantWritesById(d.db, [on ? 1 : 0, grant_id]);
  if (!on) deleteConnectorChangesByGrantId(d.db, [grant_id]);
  d.audit.append({ at: d.now(), kind: on ? 'CLAUDE_CHANGES_ON' : 'CLAUDE_CHANGES_OFF', outcome: 'ALLOWED', actor_id: actor.id, actor_role: actor.role,
    object_type: 'connector_grant', object_id: grant_id, detail: {} });
  return true;
}
