/**
 * THE FILING PLANS A PERSON'S CLAUDE HAS MADE. Phase 172, 24 December 2026 (Lakhbir: "allow users to upload via their
 * claude, their claude reads the docs and then figures out where everything goes").
 *
 * Kept beside the keys, as the waiting changes are, because a plan is good only while the connection that made it
 * stands. A plan files nothing: the files come from the person, on our own page (src/modules/connector/filing.ts).
 */
import { randomUUID } from 'node:crypto';
import { connectionStands, type ConnectorDeps } from './connector-keys.ts';
import {
  deleteConnectorFilingLinesExpired, deleteConnectorFilingsExpired, getConnectorFilingById, getConnectorFilingsCountByGrantId, insertConnectorFiling, insertConnectorFilingLine,
  listConnectorFilingLinesByFilingId, listConnectorFilingsByUserId, updateConnectorFilingExpiresAtById, updateConnectorFilingLineEnd, updateConnectorFilingLineState,
} from './data.ts';

/** How long a plan waits, from when it was made or a file last went in. */
export const FILING_MS = 30 * 60 * 1000;
export const FILINGS_WAITING_MAX = 5;

export type FilingPlace = { readonly kind: 'CLIENT' | 'CLAIM' | 'PROPERTY'; readonly id: string };
/** One document. A null place or type is one Claude was not sure of: the person must choose. */
export type FilingLine = {
  readonly file: string; readonly client_id: string | null; readonly place: FilingPlace | null; readonly type_code: string | null; readonly reason: string;
  /** Said once it is filed, when part of it did not work. */
  readonly note?: string;
};
export type FilingState = 'WAITING' | 'SENDING' | 'FILED' | 'LEFT_OUT';
export type FiledLine = { readonly n: number; readonly line: FilingLine; readonly state: FilingState; readonly document_id: string | null };
export type Filing = { readonly id: string; readonly grant_id: string; readonly expires_at: string; readonly lines: readonly FiledLine[] };
type Row = { id: string; grant_id: string; expires_at: string };

const until = (d: ConnectorDeps): string => new Date(Date.parse(d.now()) + FILING_MS).toISOString();
const withLines = (d: ConnectorDeps, r: Row): Filing => ({ ...r, lines: listConnectorFilingLinesByFilingId<{ n: number; line: string; state: FilingState; document_id: string | null }>(d.db, [r.id])
  .map((l) => ({ ...l, line: JSON.parse(l.line) as FilingLine })) });

export function clearOldFilings(d: ConnectorDeps): void {
  d.db.tx(() => { deleteConnectorFilingLinesExpired(d.db, [d.now()]); deleteConnectorFilingsExpired(d.db, [d.now()]); });
}

/** Undefined when too many are waiting already. */
export function keepFiling(d: ConnectorDeps, grant_id: string, lines: readonly FilingLine[]): Filing | undefined {
  clearOldFilings(d);
  if ((getConnectorFilingsCountByGrantId<{ n: number }>(d.db, [grant_id])?.n ?? 0) >= FILINGS_WAITING_MAX) return undefined;
  const r: Row = { id: randomUUID(), grant_id, expires_at: until(d) };
  d.db.tx(() => {
    insertConnectorFiling(d.db, [r.id, r.grant_id, r.expires_at]);
    lines.forEach((l, i) => insertConnectorFilingLine(d.db, [r.id, i + 1, JSON.stringify(l)]));
  });
  return withLines(d, r);
}

/** The plan, if it is this person's, is in time, and the connection that made it still stands. */
export function filingOf(d: ConnectorDeps, user_id: string, id: string): Filing | undefined {
  const r = getConnectorFilingById<Row>(d.db, [id]);
  if (r === undefined || r.expires_at <= d.now() || connectionStands(d, r.grant_id)?.id !== user_id) return undefined;
  return withLines(d, r);
}

/** This person's plans with a document still to file. */
export function filingsWaiting(d: ConnectorDeps, user_id: string): Filing[] {
  return listConnectorFilingsByUserId<Row>(d.db, [user_id, d.now()]).filter((r) => connectionStands(d, r.grant_id) !== undefined)
    .map((r) => withLines(d, r)).filter((f) => f.lines.some((l) => l.state === 'WAITING'));
}

/** Take a line to file it. True for one caller only, however many ask at once. */
export function takeFilingLine(d: ConnectorDeps, id: string, n: number): boolean { return updateConnectorFilingLineState(d.db, ['SENDING', id, n, 'WAITING']).changes === 1; }
/** The file was refused, so the line waits again. */
export function putBackFilingLine(d: ConnectorDeps, id: string, n: number): void { updateConnectorFilingLineState(d.db, ['WAITING', id, n, 'SENDING']); }
export function leaveOutFilingLine(d: ConnectorDeps, id: string, n: number): boolean { return updateConnectorFilingLineState(d.db, ['LEFT_OUT', id, n, 'WAITING']).changes === 1; }

/** Filed: where it went in the end is kept, so Claude can be told, and the plan's half hour starts again. */
export function endFilingLine(d: ConnectorDeps, id: string, n: number, line: FilingLine, document_id: string): void {
  updateConnectorFilingLineEnd(d.db, [JSON.stringify(line), document_id, id, n]);
  updateConnectorFilingExpiresAtById(d.db, [until(d), id]);
}
