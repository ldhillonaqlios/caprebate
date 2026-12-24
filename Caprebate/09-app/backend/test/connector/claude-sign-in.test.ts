/**
 * THE CLAUDE CONNECTOR'S SIGN-IN (Phase 166), walked over HTTP as Claude walks it, and then attacked: a wrong or missing
 * challenge, a code or key used twice, another website's address, a client's login, a login not switched on, switched
 * off, given another role or turned off, a form with no token, and keys past their time.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../../src/app/server.ts';
import { seed } from '../../src/app/seed.ts';
import { revokeAllSessions } from '../../src/core/auth.ts';
import { CONNECTOR_ACCESS_MS, CONNECTOR_GRANT_MS, RENEW_AGAIN_MS } from '../../src/core/connector-keys.ts';
import { disableUser } from '../../src/core/users.ts';
import { CLAUDE_RETURNS } from '../../src/modules/connector/claude-sign-in.ts';
import { TOOLS } from '../../src/modules/connector/tools.ts';
import { FILING_TOOLS } from '../../src/modules/connector/filing.ts';
import { OUTSIDE_TOOLS } from '../../src/modules/connector/outside.ts';

const ORIGIN = 'https://caprebate.example.invalid';
const BACK = 'https://claude.ai/api/mcp/auth_callback';
let clock = Date.parse('2026-12-22T09:00:00.000Z');
let made: Awaited<ReturnType<typeof createApp>>;
let base = '';
let password = '';
const ids = new Map<string, string>();

before(async () => {
  made = await createApp(':memory:', { twoFactor: 'off', formTokens: 'on', publicOrigin: ORIGIN, now: () => new Date(clock).toISOString(), documentRoot: mkdtempSync(join(tmpdir(), 'cb-conn-')) });
  await new Promise<void>((r) => made.server.listen(0, '127.0.0.1', () => r()));
  const a = made.server.address();
  base = `http://127.0.0.1:${typeof a === 'object' && a !== null ? a.port : 0}`;
  password = (await seed(made.app.db, made.app.hasher, made.app.now)).password;
  for (const u of made.app.db.all<{ id: string; email: string }>('SELECT id, email FROM users')) ids.set(u.email.split('@')[0] ?? '', u.id);
});
after(() => made.close());
beforeEach(() => {
  made.app.db.run('DELETE FROM connector_keys');
  made.app.db.run('DELETE FROM connector_codes');
  made.app.db.run('DELETE FROM connector_grants');
  made.app.db.run('DELETE FROM connector_people');
  made.app.db.run('DELETE FROM rate_limit_hits');
  made.app.db.run("UPDATE users SET disabled_at = NULL, role = 'SALES' WHERE id = ?", [ids.get('sales') ?? '']);
});

type Page = { status: number; body: string; headers: Headers };
async function go(path: string, init: RequestInit = {}): Promise<Page> {
  const r = await fetch(base + path, { redirect: 'manual', ...init });
  return { status: r.status, body: await r.text(), headers: r.headers };
}
const formPost = (fields: Record<string, string>, cookie = ''): RequestInit => ({ method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: new URLSearchParams(fields).toString() });
const cookiesOf = (p: Page): string => p.headers.getSetCookie().filter((c) => !/Max-Age=0/.test(c)).map((c) => c.split(';')[0]).join('; ');
async function signIn(who: string, cookie = ''): Promise<Page> {
  const r = await go('/login', formPost({ email: `${who}@example.invalid`, password }, cookie));
  assert.equal(r.status, 303);
  return r;
}
const hidden = (html: string, action: string): Record<string, string> => {
  const f = [...html.matchAll(/<form\b[\s\S]*?<\/form>/g)].map((m) => m[0]).find((x) => x.includes(`action="${action}"`)) ?? '';
  assert.notEqual(f, '', `no form to ${action}`);
  const un = (s: string): string => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return Object.fromEntries([...f.matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1] ?? '', un(m[2] ?? '')]));
};
const verifier = (): string => randomBytes(32).toString('base64url');
const challengeOf = (v: string): string => createHash('sha256').update(v).digest('base64url');
const ask = (v: string, over: Record<string, string> = {}): string => `/oauth/authorize?${new URLSearchParams({
  response_type: 'code', client_id: 'claude', redirect_uri: BACK, state: 'st&"<1>', code_challenge: challengeOf(v), code_challenge_method: 'S256',
  resource: `${ORIGIN}/mcp`, scope: 'caprebate.read offline_access', ...over }).toString()}`;
function allow(who: string): void {
  made.app.db.run('INSERT INTO connector_people (user_id, allowed_by, allowed_at) VALUES (?, ?, ?)', [ids.get(who) ?? '', ids.get('admin') ?? '', made.app.now()]);
}
async function press(who: string, v: string, answer = 'allow'): Promise<URL> {
  const cookie = cookiesOf(await signIn(who));
  const p = await go(ask(v), { headers: { cookie } });
  assert.equal(p.status, 200, p.body);
  const r = await go('/oauth/consent', formPost({ ...hidden(p.body, '/oauth/consent'), answer }, cookie));
  assert.equal(r.status, 200, r.body);
  const to = /^0;url=(.+)$/.exec(r.headers.get('refresh') ?? '')?.[1] ?? '';
  assert.ok(to.startsWith(`${BACK}?`), to);
  return new URL(to);
}
const token = (fields: Record<string, string>): Promise<Page> => go('/oauth/token', formPost({ client_id: 'claude', ...fields }));
const trade = (code: string, v: string, over: Record<string, string> = {}): Promise<Page> =>
  token({ grant_type: 'authorization_code', code, code_verifier: v, redirect_uri: BACK, ...over });
const renewWith = (k: string): Promise<Page> => token({ grant_type: 'refresh_token', refresh_token: k });
type Keys = { access_token: string; refresh_token: string; expires_in: number };
async function connected(who = 'sales'): Promise<Keys> {
  allow(who);
  const v = verifier();
  const r = await trade((await press(who, v)).searchParams.get('code') ?? '', v);
  assert.equal(r.status, 200, r.body);
  return JSON.parse(r.body) as Keys;
}
const mcp = (key: string | null, message: unknown, method = 'POST'): Promise<Page> => go('/mcp', { method,
  headers: { 'content-type': 'application/json', ...(key === null ? {} : { authorization: `Bearer ${key}` }) }, ...(method === 'POST' ? { body: JSON.stringify(message) } : {}) });
const who = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'who_am_i', arguments: {} } };
const good = async (key: string): Promise<boolean> => (await mcp(key, who)).status === 200;
const audits = (kind: string): number => made.app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM audit_log WHERE kind = ?', [kind])?.n ?? 0;

test('Claude finds its way: a 401 that names the file, the two files, and a registration', async () => {
  const no = await mcp(null, who);
  assert.equal(no.status, 401);
  const file = /resource_metadata="([^"]+)"/.exec(no.headers.get('www-authenticate') ?? '')?.[1] ?? '';
  assert.equal(file, `${ORIGIN}/.well-known/oauth-protected-resource/mcp`);
  const res = JSON.parse((await go(new URL(file).pathname)).body) as { resource: string; authorization_servers: string[] };
  assert.equal(res.resource, `${ORIGIN}/mcp`);
  assert.deepEqual(res.authorization_servers, [ORIGIN]);
  const as = JSON.parse((await go('/.well-known/oauth-authorization-server')).body) as Record<string, unknown>;
  assert.equal(as['issuer'], ORIGIN);
  assert.deepEqual(as['code_challenge_methods_supported'], ['S256']);
  const reg = await go('/oauth/register', { method: 'POST', body: JSON.stringify({ client_name: 'Claude', redirect_uris: [BACK] }) });
  assert.equal(reg.status, 201);
  assert.equal((JSON.parse(reg.body) as { client_id: string }).client_id, 'claude');
});

test('the whole way: sign in, land back on the question, Allow, keys, a lookup, a renewal; and the log says so', async () => {
  allow('sales');
  const v = verifier();
  const first = await go(ask(v));
  assert.equal(first.status, 303);
  assert.equal(first.headers.get('location'), '/login');
  const signed = await signIn('sales', cookiesOf(first));
  const on = signed.headers.get('location') ?? '';
  assert.ok(on.startsWith('/oauth/authorize?'), on);
  const cookie = cookiesOf(signed);
  const p = await go(on, { headers: { cookie } });
  assert.match(p.body, /Let Claude look things up for you\?/);
  assert.match(p.body, /claude\.ai/);
  const r = await go('/oauth/consent', formPost({ ...hidden(p.body, '/oauth/consent'), answer: 'allow' }, cookie));
  const to = new URL((r.headers.get('refresh') ?? '').replace(/^0;url=/, ''));
  assert.equal(to.searchParams.get('state'), 'st&"<1>', 'the state comes back exactly');
  assert.equal(to.searchParams.get('iss'), ORIGIN);
  const t = await trade(to.searchParams.get('code') ?? '', v);
  assert.equal(t.headers.get('cache-control'), 'no-store');
  const keys = JSON.parse(t.body) as Keys;
  assert.equal(keys.expires_in, CONNECTOR_ACCESS_MS / 1000);
  const asked = audits('CLAUDE_ASKED');
  const said = await mcp(keys.access_token, who);
  assert.match(said.body, /read only/);
  assert.match(said.body, /SALES/);
  assert.equal(audits('CLAUDE_ASKED'), asked + 1);
  const again = JSON.parse((await renewWith(keys.refresh_token)).body) as Keys;
  assert.ok(await good(again.access_token));
  const kept = JSON.stringify([made.app.db.all('SELECT * FROM connector_keys'), made.app.db.all('SELECT * FROM connector_codes'),
    made.app.db.all('SELECT * FROM connector_grants'), made.app.db.all('SELECT detail FROM audit_log')]);
  for (const secret of [keys.access_token, keys.refresh_token, to.searchParams.get('code') ?? 'x']) assert.ok(!kept.includes(secret), 'only hashes are kept');
});

test('Cancel connects nothing, and tells Claude', async () => {
  allow('sales');
  const to = await press('sales', verifier(), 'cancel');
  assert.equal(to.searchParams.get('error'), 'access_denied');
  assert.equal(to.searchParams.get('code'), null);
  assert.equal(made.app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM connector_grants')?.n, 0);
});

test('only Claude: every other return address is refused, and nobody is sent to it', async () => {
  assert.deepEqual(CLAUDE_RETURNS, ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']);
  allow('sales');
  const cookie = cookiesOf(await signIn('sales'));
  for (const bad of ['https://evil.example/cb', `${BACK}/`, `${BACK}?x=1`, 'https://claude.ai.evil.example/api/mcp/auth_callback', 'http://claude.ai/api/mcp/auth_callback',
    'https://claude.ai/api/mcp/auth_callback#x', 'https://claude.ai/other', 'http://localhost:9999/callback', 'javascript:alert(1)', '']) {
    const r = await go(ask(verifier(), { redirect_uri: bad }), { headers: { cookie } });
    assert.equal(r.status, 400, bad);
    assert.equal(r.headers.get('location'), null, bad);
    assert.equal((await go('/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [BACK, bad] }) })).status, 400, bad);
  }
  const twice = await go(`${ask(verifier())}&redirect_uri=${encodeURIComponent('https://evil.example/cb')}`, { headers: { cookie } });
  assert.equal(twice.status, 400, 'given twice');
});

test('no challenge, a plain one, or another connector\'s address: Claude is told no', async () => {
  allow('sales');
  const cookie = cookiesOf(await signIn('sales'));
  for (const over of [{ code_challenge_method: 'plain' }, { code_challenge: '' }, { code_challenge: 'short' }, { response_type: 'token' }, { resource: 'https://other.example/mcp' }, { scope: 'everything' }]) {
    const r = await go(ask(verifier(), over), { headers: { cookie } });
    assert.equal(r.status, 303, JSON.stringify(over));
    const to = new URL(r.headers.get('location') ?? '');
    assert.equal(to.origin, 'https://claude.ai');
    assert.ok(to.searchParams.get('error'));
    assert.equal(to.searchParams.get('code'), null);
  }
});

test('a code: the wrong secret, the wrong address, too late and used twice are refused; twice ends the connection', async () => {
  allow('sales');
  const v = verifier();
  const code = (await press('sales', v)).searchParams.get('code') ?? '';
  for (const r of [await trade(code, verifier()), await trade(code, ''), await trade(code, v, { redirect_uri: CLAUDE_RETURNS[1] ?? '' }), await trade(code, v, { client_id: 'other' }), await trade('made-up', v)]) {
    assert.equal(r.status, 400);
    assert.ok(!r.body.includes('access_token'));
  }
  const keys = JSON.parse((await trade(code, v)).body) as Keys;
  assert.ok(await good(keys.access_token));
  assert.equal((await trade(code, v)).status, 400);
  assert.equal(await good(keys.access_token), false, 'a stolen code ends the connection it made');

  const late = (await press('sales', v)).searchParams.get('code') ?? '';
  clock += 5 * 60 * 1000 + 1;
  assert.equal((await trade(late, v)).status, 400);
});

test('keys: an access key lasts an hour, a renewing key opens nothing, one used twice ends it all, and 90 days is the end', async () => {
  const k = await connected();
  assert.equal(await good(k.refresh_token), false, 'a renewing key asks nothing');
  assert.equal((await renewWith(k.access_token)).status, 400, 'an access key renews nothing');
  const k2 = JSON.parse((await renewWith(k.refresh_token)).body) as Keys;
  assert.equal((await renewWith(k.refresh_token)).status, 200, 'at once again: our answer was lost on the way');
  clock += CONNECTOR_ACCESS_MS;
  assert.equal(await good(k2.access_token), false, 'an hour is up');
  const k3 = JSON.parse((await renewWith(k2.refresh_token)).body) as Keys;
  assert.ok(await good(k3.access_token));
  clock += RENEW_AGAIN_MS + 1;
  assert.equal((await renewWith(k2.refresh_token)).status, 400);
  assert.equal(await good(k3.access_token), false, 'two holders: the connection ends');
  assert.equal((await renewWith(k3.refresh_token)).status, 400);

  made.app.db.run('DELETE FROM connector_people');
  const last = await connected();
  clock += CONNECTOR_GRANT_MS;
  assert.equal((await renewWith(last.refresh_token)).status, 400, 'no renewal outlives the 90 days');
});

test('who: off until switched on; never a client; a client is not even listed', async () => {
  const cookie = cookiesOf(await signIn('sales'));
  assert.equal((await go(ask(verifier()), { headers: { cookie } })).status, 403);
  allow('client');
  assert.equal((await go(ask(verifier()), { headers: { cookie: cookiesOf(await signIn('client')) } })).status, 403);
  const admin = cookiesOf(await signIn('admin'));
  const page = (await go('/staff/connect-claude', { headers: { cookie: admin } })).body;
  assert.ok(!page.includes(`value="${ids.get('client') ?? 'x'}"`));
  const f = hidden(page, '/staff/connect-claude/people');
  const r = await go('/staff/connect-claude/people', formPost({ ...f, person: ids.get('client') ?? '', to: 'on' }, admin));
  assert.notEqual(r.status, 303);
});

test('the switch: the person who runs the logins only, and off ends the connection at once', async () => {
  const sales = cookiesOf(await signIn('sales'));
  assert.ok(!(await go('/staff/connect-claude', { headers: { cookie: sales } })).body.includes('Who can connect Claude'));
  const admin = cookiesOf(await signIn('admin'));
  const turn = async (to: string): Promise<Page> => {
    const f = hidden((await go('/staff/connect-claude', { headers: { cookie: admin } })).body, '/staff/connect-claude/people');
    return go('/staff/connect-claude/people', formPost({ ...f, person: ids.get('sales') ?? '', to }, admin));
  };
  assert.equal((await turn('on')).headers.get('location'), '/staff/connect-claude?done=on');
  made.app.db.run('DELETE FROM connector_people');
  const k = await connected();
  assert.match((await go('/staff/connect-claude', { headers: { cookie: admin } })).body, /Connected/);
  assert.equal((await turn('off')).status, 303);
  assert.equal(await good(k.access_token), false);
  assert.equal((await renewWith(k.refresh_token)).status, 400);
  await turn('on');
  assert.equal(await good(k.access_token), false, 'switched on again is a fresh start, not the old connection');
});

test('a sales login cannot switch anyone on, even with a form of its own', async () => {
  allow('sales');
  const cookie = cookiesOf(await signIn('sales'));
  const f = hidden((await go(ask(verifier()), { headers: { cookie } })).body, '/oauth/consent');
  const r = await go('/staff/connect-claude/people', formPost({ cb_form: f['cb_form'] ?? '', cb_once: f['cb_once'] ?? '', person: ids.get('sales') ?? '', to: 'on' }, cookie));
  assert.equal(r.status, 403);
});

test('Allow cannot be pressed for you: no token, a used one, or another website\'s form', async () => {
  allow('sales');
  const cookie = cookiesOf(await signIn('sales'));
  const f = { ...hidden((await go(ask(verifier()), { headers: { cookie } })).body, '/oauth/consent'), answer: 'allow' };
  const { cb_form: _a, cb_once: _b, ...bare } = f as Record<string, string>;
  assert.equal((await go('/oauth/consent', formPost(bare, cookie))).status, 403);
  const cross = formPost(f, cookie);
  assert.equal((await go('/oauth/consent', { ...cross, headers: { ...(cross.headers as Record<string, string>), 'sec-fetch-site': 'cross-site' } })).status, 403);
  const page = await go(ask(verifier()), { headers: { cookie } });
  assert.equal(page.headers.get('x-frame-options'), 'DENY', 'nor laid under another page');
  const once = { ...hidden(page.body, '/oauth/consent'), answer: 'allow' };
  assert.equal((await go('/oauth/consent', formPost(once, cookie))).status, 200);
  assert.equal((await go('/oauth/consent', formPost(once, cookie))).status, 403, 'once');
});

test('what ends a session ends the connection: a login turned off, another role, a reset', async () => {
  const each: [string, (id: string) => void | Promise<unknown>][] = [
    ['turned off', (id) => { disableUser(made.app.db, made.app.now, id); }],
    ['another role, however it was changed', (id) => { made.app.db.run("UPDATE users SET role = 'ACCOUNTING' WHERE id = ?", [id]); }],
    ['second step reset', (id) => { revokeAllSessions(made.app.deps, id, 'TWO_FACTOR_RESET'); }],
  ];
  for (const [what, act] of each) {
    made.app.db.run('DELETE FROM connector_people');
    const id = ids.get('sales') ?? '';
    const k = await connected();
    assert.ok(await good(k.access_token), what);
    await act(id);
    assert.equal(await good(k.access_token), false, what);
    assert.equal((await renewWith(k.refresh_token)).status, 400, what);
    made.app.db.run("UPDATE users SET disabled_at = NULL, role = 'SALES' WHERE id = ?", [id]);
  }
});

test('a person ends their own connection, and nobody else\'s', async () => {
  const k = await connected();
  const grant = made.app.db.get<{ id: string }>('SELECT id FROM connector_grants WHERE ended_at IS NULL')?.id ?? '';
  allow('surveying');
  const v = verifier();
  await press('surveying', v);
  const other = cookiesOf(await signIn('surveying'));
  const of = hidden((await go('/staff/connect-claude', { headers: { cookie: other } })).body, '/staff/connect-claude/disconnect');
  await go('/staff/connect-claude/disconnect', formPost({ ...of, connection: grant }, other));
  assert.ok(await good(k.access_token), 'not theirs to end');
  const mine = cookiesOf(await signIn('sales'));
  const f = hidden((await go('/staff/connect-claude', { headers: { cookie: mine } })).body, '/staff/connect-claude/disconnect');
  assert.equal((await go('/staff/connect-claude/disconnect', formPost(f, mine))).headers.get('location'), '/staff/connect-claude?done=ended');
  assert.equal(await good(k.access_token), false);
});

test('a key opens /mcp and no page; a cookie opens pages and never /mcp', async () => {
  const k = await connected();
  assert.equal((await go('/staff', { headers: { authorization: `Bearer ${k.access_token}` } })).status, 303);
  const cookie = cookiesOf(await signIn('sales'));
  assert.equal((await go('/mcp', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(who) })).status, 401);
});

test('the conversation: hello, the list, odd messages, and too many', async () => {
  const k = await connected();
  const say = async (m: unknown): Promise<{ status: number; r: { result?: Record<string, unknown>; error?: { code: number } } }> => {
    const x = await mcp(k.access_token, m);
    return { status: x.status, r: x.body === '' ? {} : JSON.parse(x.body) as { result?: Record<string, unknown>; error?: { code: number } } };
  };
  const hello = (v: string): unknown => ({ jsonrpc: '2.0', id: 'a', method: 'initialize', params: { protocolVersion: v, capabilities: {}, clientInfo: { name: 'x', version: '1' } } });
  assert.equal((await say(hello('2025-06-18'))).r.result?.['protocolVersion'], '2025-06-18');
  assert.equal((await say(hello('1999-01-01'))).r.result?.['protocolVersion'], '2025-11-25');
  assert.equal((await say({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const list = (await say({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).r.result?.['tools'] as { name: string; annotations: { readOnlyHint: boolean } }[];
  assert.equal(list.length, TOOLS.length + OUTSIDE_TOOLS.length + FILING_TOOLS.length);
  // One keeps a list for the person and files nothing (Phase 172).
  assert.deepEqual(list.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name), ['prepare_filing']);
  assert.equal((await say({ jsonrpc: '2.0', id: 3, method: 'resources/list' })).r.error?.code, -32601);
  assert.equal((await say({ ...who, params: { name: 'delete_everything' } })).r.error?.code, -32602);
  assert.equal((await say({ ...who, params: { name: 'who_am_i', arguments: { x: 1 } } })).r.error?.code, -32602);
  assert.equal((await say([who])).status, 400);
  assert.equal((await mcp(k.access_token, who, 'GET')).status, 405);
  made.app.db.run('UPDATE rate_limit_hits SET hits = 300 WHERE bucket LIKE ?', ['connector:%']);
  assert.equal((await mcp(k.access_token, who)).status, 429);
});
