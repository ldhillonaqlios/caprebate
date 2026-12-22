/**
 * PHASE 169, 22 December 2026 — LEAVE THE TEST WEBSITE EMPTY (Lakhbir: "remove all fake data", then "a clean test site").
 *
 *   node tools/empty-test-website.ts
 *       LISTS, reading only: what would go, and which logins would stay.
 *   node tools/empty-test-website.ts --empty --yes
 *       copies the whole database to a file on this computer and checks the copy; builds an empty one here, with the
 *       staff logins and the settings carried over; then empties the test database and puts that one there.
 *   node tools/empty-test-website.ts --put-back <file> --yes
 *       puts a copy made above back as it was.
 *
 * WHY THE WHOLE DATABASE. Its records refuse a delete by design (their triggers keep evidence), so tools/
 * test-website-people.ts empties it and builds it again. That one puts the invented seed back; this one does not.
 *
 * WHY IT STAYS EMPTY. A deploy seeds only a database with no logins (api/index.mjs, seedOnce), and one whose seed
 * "finished" is known by the view-only login u-demo-readonly. That one login is kept, renamed and locked. It is also how
 * the live website knows a test database and refuses it, so it must never be removed.
 *
 * WHERE: as test-website-people.ts, the test project's Turso settings for this run only, or --file <path>. It REFUSES
 * the live website and any database without that login.
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AuditLog } from '../src/core/audit.ts';
import { MIGRATIONS_DIR } from '../src/core/app.ts';
import { Db, pendingMigrations } from '../src/core/db.ts';
import { clearFiles, copyDatabase, holdsTestSeed, invented, where, type Deps } from './test-website-people.ts';

const MARK = 'u-demo-readonly';
/** Parents first. The set-up a person did, and what belongs to a login. Everything else is a record, and goes. */
export const KEPT = Object.freeze(['roles', 'users', 'custom_roles', 'custom_role_grants', 'document_types', 'vocabularies', 'reason_lists', 'automation_rules',
  'receipt_strip_recommendations', 'compliance_settings', 'finance_settings', 'introducer_reward_setting', 'email_sender', 'email_templates', 'saved_keys', 'legal_approvals',
  'healthcare_premises', 'register_file_imports', 'register_file_rows',
  'recovery_codes', 'terms_agreements', 'working_times', 'section_prefs', 'saved_views', 'surveyor_details', 'connector_people']);

const q = (n: string): string => `"${n.replace(/"/g, '""')}"`;
type User = { id: string; email: string; display_name: string; role: string; disabled_at: string | null; business_id: string | null; super_admin: number };

/** The staff logins that stay: every one at a real address. A client's login goes with the client. */
export function staffToKeep(db: Db): User[] {
  return db.all<User>('SELECT id, email, display_name, role, disabled_at, business_id, super_admin FROM users ORDER BY created_at').filter((u) => !invented(u.email) && u.role !== 'CLIENT' && u.business_id === null);
}

/** How many rows each table holds. */
export function tableCounts(db: Db): Record<string, number> {
  return Object.fromEntries(db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((t) => [t.name, Number(db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${q(t.name)}`)?.n)]));
}

function plan(db: Db): string[] {
  const n = (t: string): number => Number(db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${q(t)}`)?.n ?? 0);
  const added = db.all<{ name: string; contact_email: string | null }>('SELECT COALESCE(legal_name, name) AS name, contact_email FROM businesses').filter((b) => !invented(b.contact_email));
  const goes: [string, string][] = [['businesses', 'client companies'], ['contacts', 'contacts'], ['properties', 'properties'], ['leads', 'leads'], ['claims', 'claims'], ['staff_tasks', 'tasks'], ['bookings', 'booked calls'],
    ['documents', 'documents'], ['invoices', 'invoices'], ['introducers', 'introducers'], ['internal_notes', 'notes'], ['client_messages', 'client messages'], ['website_enquiries', 'website enquiries'],
    ['outbox', 'emails kept in the outbox'], ['surveyor_jobs', 'survey jobs'], ['audit_log', 'lines in the audit log (a new one starts)']];
  const keep = staffToKeep(db);
  const users = db.all<User>('SELECT id FROM users').length;
  return ['WILL GO:', ...goes.map(([t, w]) => `  ${String(n(t)).padStart(6)}  ${w}`), `  ${String(users - keep.length - 1).padStart(6)}  logins (invented ones, and clients')`,
    ...(added.length === 0 ? [] : ['', 'Of those companies, these do not have an invented address, so somebody added them:', ...added.map((b) => `          ${b.name}`)]),
    '', 'WILL STAY, with the same passwords and authenticator apps:',
    ...keep.map((u) => `          ${u.email} (${u.super_admin === 1 ? 'super admin' : u.role.toLowerCase()}${u.disabled_at === null ? '' : ', turned off'})`),
    '          the settings, lists, email templates, roles, automation rules, saved keys and legal approvals',
    '', 'Everyone signs in again afterwards, connects Claude again, and adds their profile photo again.'];
}

/** An empty database in a new file, with the logins and the settings of `from` in it. */
async function buildEmpty(from: Db, detail: Record<string, unknown>): Promise<string> {
  const { createApp } = await import('../src/app/server.ts');
  const local = join(mkdtempSync(join(tmpdir(), 'cb-empty-')), 'test.db');
  (await createApp(local, { documentRoot: mkdtempSync(join(tmpdir(), 'cb-empty-docs-')) })).close();
  const keep = new Set([...staffToKeep(from).map((u) => u.id), MARK]);
  const db = new Db(local);
  try {
    const triggers = db.all<{ name: string; sql: string }>("SELECT name, sql FROM sqlite_master WHERE type = 'trigger'");
    for (const t of triggers) db.execDdl(`DROP TRIGGER ${q(t.name)}`);
    for (const t of [...KEPT].reverse()) db.run(`DELETE FROM ${q(t)}`);
    for (const t of KEPT) {
      const cols = db.all<{ name: string; hidden: number }>(`PRAGMA table_xinfo(${q(t)})`).filter((c) => c.hidden === 0).map((c) => c.name);
      const people = db.all<{ table: string; from: string }>(`PRAGMA foreign_key_list(${q(t)})`).filter((f) => f.table === 'users').map((f) => f.from);
      for (const r of from.all<Record<string, unknown>>(`SELECT ${cols.map(q).join(', ')} FROM ${q(t)} ORDER BY rowid`)) {
        if (t === 'users' && !keep.has(String(r['id']))) continue;
        if (people.includes('user_id') && !keep.has(String(r['user_id']))) continue;
        // A setting a login that has gone once saved is kept, under the one that marks the database.
        for (const c of people) if (r[c] !== null && !keep.has(String(r[c]))) r[c] = MARK;
        db.run(`INSERT INTO ${q(t)} (${cols.map(q).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => r[c]) as never[]);
      }
    }
    const now = new Date().toISOString();
    db.run("UPDATE users SET display_name = 'Test website marker (cannot sign in)', disabled_at = COALESCE(disabled_at, ?), updated_at = ? WHERE id = ?", [now, now, MARK]);
    for (const t of triggers) db.execDdl(t.sql);
    new AuditLog(db).append({ at: now, kind: 'TEST_DATABASE_CLEARED', outcome: 'ALLOWED', actor_id: null, actor_role: null, object_type: 'database', object_id: 'test-website', detail });
    if (db.all('PRAGMA foreign_key_check').length > 0) throw new Error('the empty database has a broken link');
    if (!holdsTestSeed(db)) throw new Error('the empty database lost the login that marks it');
  } finally {
    db.close();
  }
  return local;
}

type Api = { emptyTestDatabase(db: unknown): { emptied: boolean; why: string }; emptyHalfBuilt(db: unknown): { emptied: boolean; why: string } };

export async function run(argv: readonly string[], env: Readonly<Record<string, string | undefined>>, deps: Deps & { backups?: string } = {}): Promise<{ lines: string[]; code: number }> {
  const no = (why: string, before: string[] = []): { lines: string[]; code: number } => ({ lines: [...before, why], code: 1 });
  if ((env['CAPREBATE_PRODUCTION'] ?? '').trim() === '1') return no('Refused: this is never run on the live website.');
  const at = where(argv, env);
  if (at === null) return no('Say which database: set CAPREBATE_DB_URL and CAPREBATE_DB_TOKEN (the test project\'s Turso settings) for this run, or --file <path>.');
  const api = (await import(pathToFileURL(join(import.meta.dirname, '..', '..', '..', '..', 'api', 'index.mjs')).href)) as Api;
  const db = new Db(at.location, at.authToken === undefined ? {} : { authToken: at.authToken });
  try {
    const back = argv.indexOf('--put-back');
    if (back >= 0) return putBack(db, api, argv[back + 1], argv.includes('--yes'));
    if (!holdsTestSeed(db)) return no('Refused: this is not the test website\'s database. Nothing was changed.');
    if (pendingMigrations(db, MIGRATIONS_DIR).length > 0) return no('Refused: the test website is behind this code. Let its latest deploy finish, then run this again. Nothing was changed.');
    const lines = plan(db);
    if (!argv.includes('--empty')) return { lines: [...lines, '', 'Nothing was changed.'], code: 0 };
    if (!argv.includes('--yes')) return no('Not emptied: add --yes.', [...lines, '']);
    if (!staffToKeep(db).some((u) => u.super_admin === 1 && u.disabled_at === null)) return no('Not emptied: no super admin who can sign in would be left.', [...lines, '']);

    const folder = deps.backups ?? join(homedir(), 'Caprebate test website copies');
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const copy = join(folder, `test-website-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    writeFileSync(copy, '', { mode: 0o600, flag: 'wx' });
    const kept = new Db(copy);
    let was;
    try {
      was = copyDatabase(db, kept);
      if (!new AuditLog(kept).verify().intact) return no('Not emptied: the copy\'s audit log does not check out. Nothing was changed.', [...lines, '']);
    } finally { kept.close(); }
    chmodSync(copy, 0o600);
    const local = await buildEmpty(db, { why: 'the invented records removed and not put back, on Lakhbir\'s yes (Phase 169)', rows_before: was.rows, logins_kept: staffToKeep(db).length });

    // Everything that can fail for a reason of its own has been done. Only now is anything removed.
    const how = `To put it back: --put-back "${copy}" --yes`;
    const e = api.emptyTestDatabase(db);
    if (!e.emptied) return no(`Not finished: ${e.why}. ${how}`, [...lines, '']);
    const from = new Db(local);
    let now;
    try { now = copyDatabase(from, db); } catch (err) { return no(`Not finished: the empty database was not copied there (${err instanceof Error ? err.message : 'an error'}). ${how}`, [...lines, '']); } finally { from.close(); }
    let files: string;
    try { files = (await clearFiles(env, deps)).words; } catch { files = 'the uploaded files could not all be deleted'; }
    return { lines: [...lines, '', `DONE. The test website is empty: ${was.rows} rows before, ${now.rows} now.`, `  ${files}.`, `  A copy of what was there: ${copy}`, `  ${how}`], code: 0 };
  } finally {
    db.close();
  }
}

/** Only onto the test database: marked as one, empty, or left part copied from this same file. */
function putBack(db: Db, api: Api, file: string | undefined, yes: boolean): { lines: string[]; code: number } {
  if (file === undefined || !existsSync(file)) return { lines: ['Say which copy: --put-back <file> --yes'], code: 1 };
  if (!yes) return { lines: ['Not put back: add --yes. It replaces what is on the test website now.'], code: 1 };
  const kept = new Db(file);
  try {
    if (!holdsTestSeed(kept)) return { lines: ['Refused: that file is not a copy of the test website.'], code: 1 };
    const has = db.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'") !== undefined;
    const mine = !has || db.all<{ id: string }>('SELECT id FROM users').every((u) => kept.get('SELECT id FROM users WHERE id = ?', [u.id]) !== undefined);
    if (!holdsTestSeed(db) && !mine) return { lines: ['Refused: this is not the test website\'s database. Nothing was changed.'], code: 1 };
    const e = holdsTestSeed(db) ? api.emptyTestDatabase(db) : api.emptyHalfBuilt(db);
    if (!e.emptied) return { lines: [`Not put back: ${e.why}.`], code: 1 };
    const r = copyDatabase(kept, db);
    return { lines: [`Put back: ${r.rows} rows in ${r.tables} tables. Uploaded files that were deleted are not in the copy.`], code: 0 };
  } finally {
    kept.close();
  }
}

if (import.meta.main) {
  const r = await run(process.argv.slice(2), process.env);
  for (const l of r.lines) console.log(l);
  process.exit(r.code);
}
