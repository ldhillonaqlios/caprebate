/**
 * A SUPER ADMIN'S CLAUDE MAKES CHANGES (Phase 168), over HTTP with a real connection: off until switched on, everyday
 * changes after a yes, everything else only by the person on the Confirm page, sign-offs and keys never, and the same
 * saving and refusing as the website's own button.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { Actor } from '../../src/core/authz.ts';
import { CHANGES_WAITING_MAX, setConnectionWrites } from '../../src/core/connector-changes.ts';
import { allowConnection, connectorPerson, keysForCode, setMayConnect } from '../../src/core/connector-keys.ts';
import { assignRole } from '../../src/modules/admin/settings.ts';
import { FormProblem, fillForm, formsOn, levelOf } from '../../src/modules/connector/forms.ts';
import { START_SCREENS, opensForClaude } from '../../src/modules/connector/screens.ts';
import { startHarness, type Harness } from '../ui-tidy-harness.ts';

const BACK = 'https://claude.ai/api/mcp/auth_callback';
let h: Harness;
let base = '';
let key = '';
let grant = '';
before(async () => {
  h = await startHarness('changes');
  const a = h.made.server.address();
  base = `http://127.0.0.1:${typeof a === 'object' && a !== null ? a.port : 0}`;
  [key, grant] = connect(h.actor('admin'));
});
after(() => h.close());

const deps = (): Parameters<typeof allowConnection>[0] => ({ db: h.made.app.db, audit: h.made.app.audit, now: h.made.app.now });
const db = (): Harness['made']['app']['db'] => h.made.app.db;
function connect(who: Actor): [string, string] {
  setMayConnect(deps(), h.actor('admin'), who.id, true);
  const v = randomBytes(32).toString('base64url');
  const pair = keysForCode(deps(), allowConnection(deps(), who, createHash('sha256').update(v).digest('base64url'), BACK), v, BACK);
  assert.ok(pair !== null);
  return [pair.access, connectorPerson(deps(), pair.access)?.grant_id ?? ''];
}
const on = (): void => { assert.ok(setConnectionWrites(deps(), h.actor('admin'), grant, true)); };
async function rpc(k: string, method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  db().run('DELETE FROM rate_limit_hits');
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${k}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return await r.json() as Record<string, unknown>;
}
type Said = { isError: boolean; text: string; json: Record<string, unknown> };
async function ask(name: string, args: Record<string, unknown>, k = key): Promise<Said> {
  const got = (await rpc(k, 'tools/call', { name, arguments: args }))['result'] as { content: { text: string }[]; isError: boolean } | undefined;
  if (got === undefined) return { isError: true, text: 'no such tool', json: {} };
  const text = got.content[0]?.text ?? '';
  return { isError: got.isError, text, json: got.isError ? {} : JSON.parse(text) as Record<string, unknown> };
}
type Listed = { form: string; heading: string; about?: string; buttons: string[]; who_saves: string; fields?: { name: string }[] };
async function find(address: string, want: (f: Listed & { fields: { name: string }[] }) => boolean, about?: string): Promise<Listed> {
  const r = await ask('list_forms', { address, ...(about === undefined ? {} : { about }) });
  assert.equal(r.isError, false, r.text);
  const f = (r.json['forms'] as Listed[]).find((x) => want({ ...x, fields: x.fields ?? [] }));
  assert.ok(f !== undefined, `${address}: ${r.text.slice(0, 600)}`);
  return f;
}
/** A client's own page, which has the form that adds a task. */
const client = (): string => `/staff/clients/${db().get<{ b: string }>('SELECT business_id AS b FROM claims LIMIT 1')?.b ?? ''}`;
const newTask = (f: Listed): boolean => f.buttons.includes('Add the task');
const idIn = (r: Said): string => /changes\/([a-f0-9-]{36})/.exec(String(r.json['confirm_page']))?.[1] ?? '';
const waiting = (): number => db().get<{ n: number }>('SELECT COUNT(*) AS n FROM connector_changes')?.n ?? -1;
const lastMade = (): { outcome: string; detail: string } | undefined => db().get("SELECT outcome, detail FROM audit_log WHERE kind = 'CLAUDE_CHANGE_MADE' ORDER BY seq DESC LIMIT 1");

test('changes are off until the person switches them on, for their own full connection only', async () => {
  const f = await find(client(), newTask);
  const no = await ask('prepare_change', { address: client(), form: f.form, values: { title: 'x' } });
  assert.match(no.text, /switched off/);
  assert.match((await ask('make_change', { change: 'x' })).text, /switched off/);
  assert.equal(waiting(), 0);
  assert.equal(setConnectionWrites(deps(), h.actor('sales'), grant, true), false, 'somebody else\'s');
  assert.equal(setConnectionWrites(deps(), { ...h.actor('admin'), super_admin: false }, grant, true), false, 'not a super admin');
  const [narrow, narrowGrant] = connect({ ...h.actor('admin'), super_admin: false });
  assert.equal(setConnectionWrites(deps(), h.actor('admin'), narrowGrant, true), false, 'a connection for the basics');
  assert.equal((await ask('list_forms', { address: '/staff/tasks' }, narrow)).text, 'no such tool');

  const page = (await h.get('admin', '/staff/connect-claude')).body;
  assert.match(page, /Switch changes on/);
  assert.equal((await h.post('admin', '/staff/connect-claude/writes', { connection: grant, to: 'on' })).location, '/staff/connect-claude?done=writes-on');
  assert.match((await h.get('admin', '/staff/connect-claude')).body, /Switch changes off/);
  const tools = ((await rpc(key, 'tools/list'))['result'] as { tools: { name: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean } }[] }).tools;
  assert.deepEqual(tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name), ['prepare_filing', 'prepare_change', 'make_change']);
  assert.deepEqual(tools.filter((t) => t.annotations.destructiveHint).map((t) => t.name), ['make_change']);
});

test('an everyday change: prepared, nothing saved, then saved once after the yes, and marked as through Claude', async () => {
  on();
  const f = await find(client(), newTask);
  const p = await ask('prepare_change', { address: client(), form: f.form, values: { title: 'Ring the practice manager & ask for <plans>', owner_id: h.actor('admin').id } });
  assert.equal(p.isError, false, p.text);
  const n = (): number => db().get<{ n: number }>("SELECT COUNT(*) AS n FROM staff_tasks WHERE title = 'Ring the practice manager & ask for <plans>'")?.n ?? -1;
  assert.equal(n(), 0);
  assert.deepEqual((p.json['changes'] as { to: string }[]).map((l) => l.to), ['Ring the practice manager & ask for <plans>', 'Admin User (admin)']);
  const change = String(p.json['change']);
  const seq = db().get<{ s: number }>('SELECT max(seq) AS s FROM audit_log')?.s ?? 0;
  const [first, second] = await Promise.all([ask('make_change', { change }), ask('make_change', { change })]);
  assert.equal([first, second].filter((r) => !r.isError).length, 1, `${first.text} / ${second.text}`);
  assert.equal(n(), 1);
  assert.equal(waiting(), 0, 'what was typed is not kept');
  const made = db().get<{ detail: string; actor_id: string }>("SELECT detail, actor_id FROM audit_log WHERE seq > ? AND kind LIKE '%TASK%' LIMIT 1", [seq]);
  assert.match(made?.detail ?? '', /"through_claude":true/);
  assert.equal(made?.actor_id, h.actor('admin').id);
  assert.equal(lastMade()?.outcome, 'ALLOWED');
  assert.doesNotMatch(lastMade()?.detail ?? '', /practice manager/);
  // The same change by hand is not marked.
  const hand = await h.post('admin', '/staff/tasks', { title: 'By hand', activity_type: 'TASK', business_id: client().slice('/staff/clients/'.length), owner_id: h.actor('admin').id });
  assert.equal(hand.status, 303, hand.body.slice(0, 3000).replace(/<[^>]*>/g, ' '));
  assert.doesNotMatch(db().get<{ detail: string }>("SELECT detail FROM audit_log WHERE kind LIKE '%TASK%' ORDER BY seq DESC LIMIT 1")?.detail ?? '', /through_claude/);
});

test('the website\'s own refusal comes back in its own words, and nothing is saved', async () => {
  on();
  const t = db().get<{ id: string }>("SELECT id FROM staff_tasks WHERE status = 'OPEN' LIMIT 1")?.id ?? '';
  const f = await find(`/staff/tasks/${t}`, (x) => x.fields.some((y) => y.name === 'title'));
  const p = await ask('prepare_change', { address: `/staff/tasks/${t}`, form: f.form, values: { due_on: 'not a day' } });
  const r = await ask('make_change', { change: p.json['change'] });
  assert.ok(r.isError);
  assert.match(r.text, /^Not saved\. \S/);
  assert.equal(lastMade()?.outcome, 'REFUSED');
});

test('a screen that has changed since stops the change', async () => {
  on();
  const t = db().get<{ id: string }>("SELECT id FROM staff_tasks WHERE status = 'OPEN' LIMIT 1")?.id ?? '';
  const f = await find(`/staff/tasks/${t}`, (x) => x.fields.some((y) => y.name === 'title'));
  const p = await ask('prepare_change', { address: `/staff/tasks/${t}`, form: f.form, values: { description: 'From Claude' } });
  db().run("UPDATE staff_tasks SET title = 'Somebody else was here' WHERE id = ?", [t]);
  assert.match((await ask('make_change', { change: p.json['change'] })).text, /changed since/);
  assert.equal(db().get<{ title: string }>('SELECT title FROM staff_tasks WHERE id = ?', [t])?.title, 'Somebody else was here');
});

test('a login, a client message and a deletion wait for the person, and make_change cannot save them', async () => {
  on();
  const make = await find('/staff/users', (f) => f.buttons.includes('Create'));
  assert.match(make.who_saves, /Only the person/);
  const p = await ask('prepare_change', { address: '/staff/users', form: make.form, values: { email: 'new.person@example.invalid', display_name: 'New Person', role: 'Super admin' } });
  assert.equal(p.isError, false, p.text);
  assert.equal(p.json['change'], undefined);
  const id = idIn(p);
  assert.match((await ask('make_change', { change: id })).text, /Only the person/);
  const there = (): unknown => db().get("SELECT id FROM users WHERE email = 'new.person@example.invalid'");
  assert.equal(there(), undefined);

  const at = `/staff/connect-claude/changes/${id}`;
  // Claude's key opens no page; nobody else's login sees it.
  assert.equal((await fetch(base + at, { redirect: 'manual', headers: { authorization: `Bearer ${key}` } })).headers.get('location'), '/login');
  assert.equal((await fetch(`${base}${at}/confirm`, { method: 'POST', redirect: 'manual', headers: { authorization: `Bearer ${key}` } })).headers.get('location'), '/login');
  for (const who of ['sales', 'client'] as const) {
    assert.equal((await h.get(who, at)).status, 404);
    assert.equal((await h.post(who, `${at}/confirm`, {})).status, 404);
  }
  assert.equal(there(), undefined);
  const page = await h.get('admin', at);
  assert.match(page.body, /Nothing has happened yet/);
  assert.match(page.body, /new\.person@example\.invalid/);
  assert.match(page.body, /Super admin/);
  assert.match((await h.get('admin', '/staff/connect-claude')).body, /Waiting for you/);

  const done = await h.post('admin', `${at}/confirm`, {});
  assert.equal(done.status, 200, done.body.slice(0, 300));
  assert.match(done.body, /temporary password/i, 'shown to the person, in their browser');
  assert.ok(there() !== undefined);
  assert.match(lastMade()?.detail ?? '', /on the Confirm page/);
  assert.equal((await h.post('admin', `${at}/confirm`, {})).status, 404, 'once');

  // A company we may write to: its form opens on email.
  let c = ''; let write: Listed | undefined;
  // One with nobody to email opens on the team instead, and ids are random, so the first is not always the right one.
  for (const x of db().all<{ b: string }>('SELECT DISTINCT business_id AS b FROM claims')) {
    const f = await find(`/staff/clients/${x.b}`, (l) => l.heading === 'Send a message', 'Send a message');
    if (!f.buttons.includes('Send to their portal')) continue;
    const opens = await ask('prepare_change', { address: `/staff/clients/${x.b}`, form: f.form, values: { body: 'Hello' }, button: 'Send to their portal' });
    if (/"via" as "email"/.test(opens.text)) { write = f; c = x.b; break; }
  }
  assert.ok(write !== undefined, 'a company the form opens on email for');
  assert.match(write.who_saves, /Only the person/);
  // The way it is sent and the button must agree, and the page shows only what that way uses.
  const say = (values: Record<string, unknown>, button?: string): Promise<Said> => ask('prepare_change', { address: `/staff/clients/${c}`, form: write.form, values, ...(button === undefined ? {} : { button }) });
  assert.match((await say({ body: 'Hello' }, 'Send to their portal')).text, /Say which button for "via" as "email"/);
  assert.match((await say({ via: 'Portal message', body: 'Hello', subject: 'x' })).text, /not used when/);
  const sent = await say({ via: 'Portal message', body: 'Hello' });
  assert.equal(sent.json['button'], 'Send to their portal', sent.text);
  assert.doesNotMatch(sent.text, /free hour|Who did you speak to|"To"/);
  assert.match(sent.text, /Portal message/);
  const off = await find('/staff/users', (f) => f.buttons.includes('Disable') && (f.about ?? '').includes('sales@example.invalid'), 'sales@example.invalid');
  const d = await ask('prepare_change', { address: '/staff/users', form: off.form });
  assert.match((await h.get('admin', `/staff/connect-claude/changes/${idIn(d)}`)).body, /sales@example\.invalid/, 'it says who');
  assert.equal((await h.post('admin', `/staff/connect-claude/changes/${idIn(d)}/cancel`, {})).location, '/staff/connect-claude?done=cancelled');
  assert.equal(db().get<{ d: string | null }>("SELECT disabled_at AS d FROM users WHERE email = 'sales@example.invalid'")?.d, null);
});

test('an automation rule that asks a client for documents moves everyday forms to the Confirm page', async () => {
  on();
  assert.match((await find(client(), newTask)).who_saves, /make_change/);
  const f = await find(client(), newTask);
  const p = await ask('prepare_change', { address: client(), form: f.form, values: { title: 'Before the rule' } });
  const r = db().get<{ id: string; effect: string; trigger_event: string; active: number }>('SELECT id, effect, trigger_event, active FROM automation_rules LIMIT 1');
  assert.ok(r !== undefined);
  db().run("UPDATE automation_rules SET effect = 'REQUEST_DOCUMENT', trigger_event = 'TASK_COMPLETED', trigger_stage = NULL, trigger_activity = NULL, request_type = 'LEASE', assign_to = NULL, assign_role = NULL, active = 1 WHERE id = ?", [r.id]);
  try {
    assert.match((await find(client(), newTask)).who_saves, /Only the person/);
    assert.match((await ask('make_change', { change: p.json['change'] })).text, /Only the person/, 'one prepared before the rule too');
  } finally { db().run('UPDATE automation_rules SET active = 0 WHERE id = ?', [r.id]); }
});

test('sign-offs, survey work, own sign-in, keys and files are never through Claude; anything unknown needs Confirm', () => {
  for (const t of ['/staff/claims/x/signoff', '/staff/claims/x/client-filing-confirmation', '/staff/survey/x/commit', '/staff/survey/x/pack/anything', '/staff/legal/approve', '/staff/settings/password',
    '/staff/two-factor/off', '/staff/keys/EPC', '/staff/connections/register/CIW', '/staff/connect-claude/people', '/staff/connect-claude/writes', '/staff/claims/export.csv', '/logout', '/portal/letter/sign', '/login']) {
    assert.equal(levelOf(t), 'WEBSITE', t);
  }
  for (const t of ['/staff/something/new', '/staff/users/create', '/staff/admin/roles', '/staff/claims/x/stage', '/staff/clients/x/communicate', '/staff/finance/x/cancel', '/staff/contacts/x',
    '/staff/leads/x/convert', '/staff/leads/x/share-progress', '/staff/tasks/x/status/y', '/staff/claims/x/email', '/staff/calendar/x/schedule']) assert.equal(levelOf(t), 'CONFIRM', t);
  for (const t of ['/staff/tasks', '/staff/tasks/x/status', '/staff/claims/x/notes', '/staff/clients/x/notes']) assert.equal(levelOf(t), 'CHAT', t);
});

test('every form in the back office is read as a browser would send it, and stays the same from one look to the next', async () => {
  const seen = new Set<string>();
  const queue = START_SCREENS.map((s) => s.address);
  const shape = (p: string): string => p.replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/g, ':id').replace(/=[^&]*/g, '=');
  let forms = 0;
  while (queue.length > 0) {
    const at = queue.shift() ?? '';
    if (seen.has(shape(at)) || !opensForClaude(at.split('?')[0] ?? '')) continue;
    seen.add(shape(at));
    const r = await h.get('admin', at);
    if (r.status !== 200) continue;
    queue.push(...[...r.body.matchAll(/href="(\/staff[^"#]*)/g)].map((m) => (m[1] ?? '').replace(/&amp;/g, '&')));
    const got = formsOn(r.body, at);
    const again = formsOn((await h.get('admin', at)).body, at);
    assert.deepEqual(got.map((f) => f.mark), again.map((f) => f.mark), `${at}: a form changes by itself, so no change to it could ever be saved`);
    for (const f of got) {
      if (f.level === 'WEBSITE') continue;
      forms++;
      assert.ok(f.buttons.every((b) => b.label !== ''), f.target);
      assert.ok(f.heading !== '' || f.about !== '', `${at} ${f.target}: nothing says what it is about`);
      for (const x of f.fields) assert.ok(x.label !== '', `${f.target} ${x.name}`);
    }
  }
  assert.ok(forms > 100, String(forms));
});

test('what a form will take', () => {
  const html = `<main><h1>S</h1><h2>Things</h2><form method="post" action="/staff/x?y=1&amp;z=2"><input type="hidden" name="to" value="A&amp;B">
    <label>Name (required) <input name="n" value="Old" required></label><select name="s"><option value="1">One</option><option value="2" selected>Two &amp; more</option></select>
    <input type="checkbox" name="t" value="yes" checked><input type="checkbox" name="m" value="a"><input type="checkbox" name="m" value="b" checked>
    <input type="radio" name="r" value="p"><input type="radio" name="r" value="q" checked><textarea name="w">\nLine 1\nLine 2</textarea><input name="gone" value="z" disabled>
    <datalist><option value="no"></datalist><button name="go" value="1">Do it</button><button name="go" value="2">Do that</button></form></main>`;
  const f = formsOn(html, '/staff/p')[0];
  assert.ok(f !== undefined);
  assert.equal(f.target, '/staff/x?y=1&z=2');
  assert.equal(fillForm(f, {}, 'Do it').body, new URLSearchParams([['to', 'A&B'], ['n', 'Old'], ['s', '2'], ['t', 'yes'], ['m', 'b'], ['r', 'q'], ['w', 'Line 1\nLine 2'], ['go', '1']]).toString());
  const x = fillForm(f, { n: 'New', s: 'one', t: false, m: ['a', 'b'], r: 'p' }, 'Do that');
  assert.equal(x.body, new URLSearchParams([['to', 'A&B'], ['n', 'New'], ['s', '1'], ['m', 'a'], ['m', 'b'], ['r', 'p'], ['w', 'Line 1\nLine 2'], ['go', '2']]).toString());
  assert.deepEqual(x.lines.filter((l) => l.changed).map((l) => l.label), ['Name', 's', 't', 'm', 'r']);
  for (const [v, b] of [[{ to: 'x' }, 'Do it'], [{ gone: 'x' }, 'Do it'], [{ s: '3' }, 'Do it'], [{ n: '' }, 'Do it'], [{ n: {} }, 'Do it'], [{ r: ['p', 'q'] }, 'Do it'], [{}, undefined], [{}, 'Other']] as const) {
    assert.throws(() => fillForm(f, v, b), FormProblem, JSON.stringify([v, b]));
  }
  assert.equal(formsOn('<main><form method="post" action="/staff/x"><input type="file" name="f"><button>Go</button></form></main>', '/staff/p')[0]?.level, 'WEBSITE');
  assert.deepEqual(formsOn('<main><form method="post" action="https://example.com/staff/x"><button>Go</button></form></main>', '/staff/p'), []);
});

test('waiting changes end: with the switch, with time, with the super admin mark, and they cannot pile up', async () => {
  on();
  const f = await find(client(), newTask);
  const prepare = (): Promise<Said> => ask('prepare_change', { address: client(), form: f.form, values: { title: 'Never saved' } });
  let p = await prepare();
  assert.equal((await h.post('admin', '/staff/connect-claude/writes', { connection: grant, to: 'off' })).location, '/staff/connect-claude?done=writes-off');
  assert.equal(waiting(), 0);
  on();
  assert.match((await ask('make_change', { change: p.json['change'] })).text, /not waiting/);
  p = await prepare();
  db().run("UPDATE connector_changes SET expires_at = '2020-01-01T00:00:00.000Z'");
  assert.match((await ask('make_change', { change: p.json['change'] })).text, /not waiting/);
  assert.equal(waiting(), 0);
  for (let i = 0; i < CHANGES_WAITING_MAX; i++) assert.equal((await prepare()).isError, false);
  assert.match((await prepare()).text, /Too many/);

  const sales = db().get<{ id: string }>("SELECT id FROM users WHERE email = 'sales@example.invalid'")?.id ?? '';
  const d = h.made.app.deps as Parameters<typeof assignRole>[0];
  assignRole(d, h.actor('admin'), sales, 'SUPER_ADMIN');
  const [theirs, theirGrant] = connect(h.actor('sales'));
  assert.ok(setConnectionWrites(deps(), h.actor('sales'), theirGrant, true));
  const mine = await prepare().then(() => db().get<{ id: string }>('SELECT id FROM connector_changes LIMIT 1')?.id ?? '');
  assert.match((await ask('make_change', { change: mine }, theirs)).text, /not waiting/, 'one person\'s change is not another\'s');
  assignRole(d, h.actor('admin'), sales, 'ADMIN');
  assert.equal(connectorPerson(deps(), theirs), undefined);
  assert.equal(db().get<{ n: number }>("SELECT COUNT(*) AS n FROM staff_tasks WHERE title = 'Never saved'")?.n, 0);
});
