/**
 * A SUPER ADMIN'S CLAUDE READS EVERYTHING (Phase 167), over HTTP with a real connection: every screen the back office links
 * to, the same facts the person sees, nothing written, no key or code, and none of it for anybody else.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { Actor } from '../../src/core/authz.ts';
import { allowConnection, connectorPerson, keysForCode, setMayConnect } from '../../src/core/connector-keys.ts';
import { WriteWhileLooking, onlyLooking } from '../../src/core/db.ts';
import { assignRole } from '../../src/modules/admin/settings.ts';
import { LEFT_OUT, PART, START_SCREENS, opensForClaude, screenAddress, screenWords } from '../../src/modules/connector/screens.ts';
import { startHarness, type Harness, type Login } from '../ui-tidy-harness.ts';

const BACK = 'https://claude.ai/api/mcp/auth_callback';
let h: Harness;
let base = '';
before(async () => {
  h = await startHarness('reads-all');
  const a = h.made.server.address();
  base = `http://127.0.0.1:${typeof a === 'object' && a !== null ? a.port : 0}`;
});
after(() => h.close());

const deps = (): Parameters<typeof allowConnection>[0] => ({ db: h.made.app.db, audit: h.made.app.audit, now: h.made.app.now });
function keyFor(who: Actor): string {
  setMayConnect(deps(), h.actor('admin'), who.id, true);
  const v = randomBytes(32).toString('base64url');
  const code = allowConnection(deps(), who, createHash('sha256').update(v).digest('base64url'), BACK);
  const pair = keysForCode(deps(), code, v, BACK);
  assert.ok(pair !== null);
  return pair.access;
}
type Said = { status: number; isError: boolean; text: string; json: Record<string, unknown> };
async function rpc(key: string, method: string, params: Record<string, unknown> = {}): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return { status: r.status, body: await r.json() as Record<string, unknown> };
}
async function ask(key: string, name: string, args: Record<string, unknown> = {}): Promise<Said> {
  h.made.app.db.run('DELETE FROM rate_limit_hits');
  const r = await rpc(key, 'tools/call', { name, arguments: args });
  const got = r.body['result'] as { content: { text: string }[]; isError: boolean } | undefined;
  if (got === undefined) return { status: r.status, isError: true, text: JSON.stringify(r.body), json: {} };
  const text = got.content[0]?.text ?? '';
  return { status: r.status, isError: got.isError, text, json: got.isError ? {} : JSON.parse(text) as Record<string, unknown> };
}
async function screen(key: string, address: string): Promise<string> {
  const first = await ask(key, 'open_screen', { address });
  assert.equal(first.isError, false, `${address}: ${first.text}`);
  let words = String(first.json['words']);
  for (let p = 2; p <= Number(first.json['parts']); p++) words += String((await ask(key, 'open_screen', { address, part: p })).json['words']);
  return words;
}
const shape = (p: string): string => p.replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/g, ':id').replace(/=[^&]*/g, '=');
const links = (html: string): string[] => [...html.matchAll(/href="(\/staff[^"#]*)/g)].map((m) => (m[1] ?? '').replace(/&amp;/g, '&'));

/** One of every kind of screen the super admin can reach by following links. */
let found: string[] | undefined;
async function everyScreen(): Promise<string[]> {
  if (found !== undefined) return found;
  const seen = new Map<string, string>();
  const queue = START_SCREENS.map((s) => s.address);
  while (queue.length > 0) {
    const at = queue.shift() ?? '';
    if (seen.has(shape(at))) continue;
    seen.set(shape(at), at);
    const r = await h.get('admin', at);
    if (r.status === 200) queue.push(...links(r.body));
  }
  found = [...seen.values()];
  assert.ok(found.length > 60, `only ${String(found.length)} screens found`);
  return found;
}

test('every screen in the back office can be opened, or is left out on purpose', async () => {
  const neither = (await everyScreen()).map((a) => a.split('?')[0] ?? '').filter((p) => !opensForClaude(p) && !LEFT_OUT.some(([r]) => r.test(p)));
  assert.deepEqual([...new Set(neither)], [], 'add each to OPENS or to LEFT_OUT in src/modules/connector/screens.ts');
});

test('Claude reads the facts the person sees, on every screen', async () => {
  const key = keyFor(h.actor('admin'));
  for (const a of await everyScreen()) {
    if (!opensForClaude(a.split('?')[0] ?? '')) continue;
    const page = await h.get('admin', a);
    const got = await screen(key, a);
    // Line for line. Only the two logs differ, because reading them is itself written down.
    if (a.startsWith('/staff/audit') || /^\/staff\/survey\/[^/]+$/.test(a)) continue;
    const given = new Set(got.split('\n'));
    assert.deepEqual(screenWords(page.body).split('\n').filter((l) => !given.has(l)), [], a);
  }
});

test('values, fees, notes and messages are there to be read', async () => {
  const db = h.made.app.db;
  const c = db.get<{ id: string; business_id: string }>('SELECT id, business_id FROM claims LIMIT 1');
  assert.ok(c !== undefined);
  db.run("UPDATE claims SET hold_reason = 'Waiting on the £42,137 invoice' WHERE id = ?", [c.id]);
  db.run("UPDATE staff_tasks SET title = 'Chase the £42,137 claim' WHERE claim_id IS NOT NULL");
  const key = keyFor(h.actor('admin'));
  assert.match(await screen(key, '/staff/tasks?view=all'), /£42,137/, 'an amount is not taken out');
  assert.match(await screen(key, '/staff/finance'), /£\d/);
  assert.match((await ask(key, 'who_am_i')).text, /everything this login can open/);
});

test('it writes nothing: the database refuses, and opening a screen leaves only the usual record of reading', async () => {
  const app = h.made.app;
  for (const sql of ["UPDATE claims SET hold_reason = 'x'", 'DELETE FROM contacts', "INSERT INTO rate_limit_hits (bucket, window_start, hits) VALUES ('x', 'y', 1)", 'DROP TABLE claims']) {
    onlyLooking(() => { assert.throws(() => app.db.run(sql), WriteWhileLooking, sql); assert.throws(() => app.db.all(sql), WriteWhileLooking, sql); });
  }
  onlyLooking(() => {
    assert.throws(() => app.db.execDdl('DROP TABLE claims'), WriteWhileLooking);
    assert.throws(() => app.db.get("WITH x AS (SELECT 1) INSERT INTO contacts (id) VALUES ('x') RETURNING id"), WriteWhileLooking);
    assert.ok(app.db.get('SELECT COUNT(*) AS n FROM claims') !== undefined);
  });

  const key = keyFor(h.actor('admin'));
  // So a screen that tried to change anything would fail to open here.
  // Nor does a screen call an outside service because Claude opened it.
  const screens = (await everyScreen()).filter((a) => opensForClaude(a.split('?')[0] ?? ''));
  const real = globalThis.fetch;
  const outside: string[] = [];
  globalThis.fetch = (async (to: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = to instanceof Request ? to.url : String(to);
    if (!url.startsWith(base)) { outside.push(url); throw new Error('no outside calls'); }
    return real(to, init);
  }) as typeof fetch;
  try { for (const a of screens) await screen(key, a); } finally { globalThis.fetch = real; }
  assert.deepEqual(outside, []);
});

test('keys, codes and other people\'s sign-ins stay out of reach', async () => {
  const key = keyFor(h.actor('admin'));
  for (const a of ['/staff/dev-outbox', '/staff/keys', '/staff/two-factor', '/staff/leads/export.csv', '/staff/documents/x/download', '/portal', '/mcp', '/staff/../login',
    'https://example.com/staff', '//example.com/staff', '/staff/users/x/temporary-password', '/staff%2Fkeys', '/staff/connect-claude', '']) {
    const s = await ask(key, 'open_screen', { address: a });
    assert.ok(s.isError, a);
    assert.match(s.text, /not a screen Claude can open/, a);
  }
  const hidden = '<main><form><input type="hidden" name="_form" value="SECRET1"><input type="password" value="SECRET2"><input name="n" value="Kept &amp; shown"><script>SECRET3</script></form><a href="/staff/finance?x=1&amp;y=2#z">Invoices</a><td>£5</td></main>';
  assert.equal(screenWords(hidden), '[Kept & shown] \nInvoices (/staff/finance?x=1&y=2) £5 |'.replace(' \n', '\n'));
  assert.equal(screenAddress('https://x.example.invalid', '/staff/claims?sort=age'), '/staff/claims?sort=age');
  assert.match((await ask(key, 'open_screen', { address: '/staff/clients/nobody' })).text, /Nothing to show/);
  assert.match((await ask(key, 'open_screen', { address: '/staff', part: 99 })).text, /That screen has/);
  assert.ok(PART > 1000);
});

test('nobody else has it: not an Admin, not Sales, not a connection from before', async () => {
  const tools = async (key: string): Promise<string[]> => ((await rpc(key, 'tools/list')).body['result'] as { tools: { name: string }[] }).tools.map((t) => t.name);
  for (const who of ['sales', 'accounting', 'surveying', 'readonly'] as const satisfies readonly Login[]) {
    const key = keyFor(h.actor(who));
    assert.ok(!(await tools(key)).includes('open_screen'), who);
    assert.ok((await ask(key, 'open_screen', { address: '/staff/clients' })).isError, who);
  }
  const boss = h.actor('admin');
  // Allowed as a plain Admin, or before this phase: the connection says the basics, whatever the login has now.
  const old = keyFor({ ...boss, super_admin: false });
  assert.equal(connectorPerson(deps(), old)?.reads_all, false);
  assert.ok(!(await tools(old)).includes('open_screen'));

  // And a super admin made an Admin loses the connection at once.
  const db = h.made.app.db;
  const id = db.get<{ id: string }>("SELECT id FROM users WHERE email = 'sales@example.invalid'")?.id ?? '';
  const d = h.made.app.deps as Parameters<typeof assignRole>[0];
  assignRole(d, boss, id, 'SUPER_ADMIN');
  const key = keyFor({ ...h.actor('sales') });
  assert.ok((await tools(key)).includes('open_screen'));
  assignRole(d, boss, id, 'ADMIN');
  assert.equal((await rpc(key, 'tools/list')).status, 401);
});

test('the Allow page says which it is, and the log says which screen', async () => {
  const q = new URLSearchParams({ response_type: 'code', client_id: 'claude', redirect_uri: BACK, state: 's', code_challenge: 'a'.repeat(43), code_challenge_method: 'S256' }).toString();
  setMayConnect(deps(), h.actor('admin'), h.actor('admin').id, true);
  setMayConnect(deps(), h.actor('admin'), h.actor('accounting').id, true);
  const mine = (await h.get('admin', `/oauth/authorize?${q}`)).body;
  assert.match(mine, /read everything you can open as a super admin/);
  assert.match(mine, /Claude Team account only/);
  assert.match((await h.get('accounting', `/oauth/authorize?${q}`)).body, /never sees claim values/);
  const key = keyFor(h.actor('admin'));
  await screen(key, '/staff/claims?sort=age');
  const last = h.made.app.db.get<{ detail: string }>("SELECT detail FROM audit_log WHERE kind = 'CLAUDE_ASKED' ORDER BY seq DESC LIMIT 1");
  assert.match(last?.detail ?? '', /"screen":"\/staff\/claims"/);
});
