/**
 * WHAT CLAUDE CAN LOOK UP (Phase 166): every tool, as every staff login, on the seeded records; and what must never come
 * out: a value, an estimate, a fee, a note, a message, a register, a write.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { REGISTERED_ACTIONS, READ_ONLY_RULES, can, type Actor, type Obj } from '../../src/core/authz.ts';
import { answer, withoutAmounts, type Heard } from '../../src/modules/connector/mcp.ts';
import { TOOLS } from '../../src/modules/connector/tools.ts';
import { startHarness, type Harness, type Login } from '../ui-tidy-harness.ts';

const STAFF: readonly Login[] = ['admin', 'sales', 'accounting', 'surveying', 'readonly'];
let h: Harness;
before(async () => { h = await startHarness('connector'); });
after(() => h.close());

type Said = { isError: boolean; text: string; json: Record<string, unknown>; heard: Heard[] };
async function ask(who: Login, name: string, args: Record<string, unknown> = {}): Promise<Said> {
  const heard: Heard[] = [];
  const a = await answer({ app: h.made.app, origin: 'https://x.example.invalid', actor: { ...h.actor(who), through_claude: true }, display_name: who }, TOOLS,
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, (x) => heard.push(x));
  const r = a.body?.['result'] as { content: { text: string }[]; isError: boolean } | undefined;
  assert.ok(r !== undefined, JSON.stringify(a.body));
  const text = r.content[0]?.text ?? '';
  return { isError: r.isError, text, json: r.isError ? {} : JSON.parse(text) as Record<string, unknown>, heard };
}
const rows = (s: Said, key?: string): Record<string, unknown>[] =>
  ((key === undefined ? s.json : s.json[key] as Record<string, unknown>)['shown'] ?? []) as Record<string, unknown>[];

/** Every answer this login can get: each tool, and one client and one claim opened for every one it can find. */
async function everything(who: Login): Promise<string> {
  const out: string[] = [];
  const claims = await ask(who, 'list_claims');
  out.push(claims.text);
  for (const c of claims.isError ? [] : rows(claims)) {
    out.push((await ask(who, 'get_claim', { claim: c['reference'] })).text, (await ask(who, 'get_client', { client_id: c['client_id'] })).text);
  }
  for (const w of ['a', 'e', 'the', 'example', 'CB', 'clinic', 'surgery']) out.push((await ask(who, 'search', { words: w })).text);
  for (const [n, a] of [['who_am_i', {}], ['list_leads', {}], ['list_tasks', {}], ['list_tasks', { which: 'due' }], ['list_calls', {}]] as const) out.push((await ask(who, n, a)).text);
  return out.join('\n');
}

test('the marker only takes away: through Claude nobody may do what the view-only login may not', async () => {
  const objs: Obj[] = ['business', 'claim', 'estimate', 'invoice', 'internal_note', 'lead', 'property', 'contact', 'staff_task', 'user', 'booking', 'pipeline', 'configuration']
    .map((type) => ({ type, id: 'x', business_id: 'b', role: 'SALES', assigned_surveyor_ids: ['u'], carries_value: true, readers: 'FINANCE' }) as unknown as Obj);
  let yes = 0;
  for (const role of ['ADMIN', 'SALES', 'ACCOUNTING', 'SURVEYING', 'READ_ONLY'] as const) {
    const person: Actor = { id: 'u', role, business_id: null, disabled: false };
    for (const action of REGISTERED_ACTIONS) for (const o of objs) {
      if (!can({ ...person, through_claude: true }, action, o)) continue;
      yes++;
      assert.ok(can(person, action, o), `${role} ${action}: more than the person has`);
      assert.notEqual(READ_ONLY_RULES[action]?.allow ?? null, null, `${role} ${action}: not the view-only login's`);
    }
  }
  assert.ok(yes > 20, 'the loop found something it allows');
});

test('Sales and Admin find a client, open it, and follow it to a claim', async () => {
  for (const who of ['admin', 'sales'] as const) {
    const claims = rows(await ask(who, 'list_claims'));
    assert.ok(claims.length > 0);
    const c = claims[0] ?? {};
    const client = await ask(who, 'get_client', { client_id: c['client_id'] });
    assert.equal(client.json['name'], c['client']);
    const found = rows(await ask(who, 'search', { words: String(c['client']).slice(0, 12) }));
    assert.ok(found.some((x) => x['id'] === c['client_id']), 'search gives the id the next tool takes');
    const claim = await ask(who, 'get_claim', { claim: String(c['reference']).toLowerCase() });
    assert.equal(claim.json['stage'], c['stage']);
    assert.ok(typeof claim.json['next_action'] === 'string');
    assert.deepEqual(claim.heard, [{ tool: 'get_claim', outcome: 'ALLOWED' }]);
    assert.ok(rows(await ask(who, 'list_leads')).length > 0);
  }
});

test('no value, estimate, fee, note or message comes out, for any login', async () => {
  const db = h.made.app.db;
  const claim = db.get<{ id: string; business_id: string }>('SELECT id, business_id FROM claims LIMIT 1');
  assert.ok(claim !== undefined);
  // Planted where a person could type them: a task's title and description, a contact's notes, a claim's hold reason.
  const t = db.get<{ id: string }>('SELECT id FROM staff_tasks WHERE claim_id IS NOT NULL LIMIT 1');
  assert.ok(t !== undefined, 'the seed has a task on a claim');
  db.run("UPDATE staff_tasks SET title = 'Chase the £42,137 claim, 42137 pounds', description = 'PLANTED-DESCRIPTION' WHERE id = ?", [t.id]);
  db.run("UPDATE contacts SET notes = 'PLANTED-NOTE'");
  db.run("UPDATE claims SET hold_reason = 'PLANTED-REASON' WHERE id = ?", [claim.id]);
  db.run('UPDATE properties SET acquisition_price_pence = 98765400');
  const seen = await everything('admin');
  assert.match(seen, /Chase the \[amount not shown\] claim/, 'the planted task is in the answers, so the search below means something');
  for (const who of STAFF) {
    const all = await everything(who);
    assert.doesNotMatch(all, /PLANTED/, who);
    assert.doesNotMatch(all, /£\s?\d|42,?137|987,?654/, who);
    assert.doesNotMatch(all, /"(value|shown_range|money|figures|facts|timeline|notes|description|hold_reason|estimated_fee|acquisition_price|invoice\w*)"/, who);
    assert.doesNotMatch(all, /"kind":"(invoice|note)"/, who);
  }
});

test('each login sees no more than its own screens do', async () => {
  const accounts = rows(await ask('accounting', 'list_claims'));
  assert.ok(accounts.every((r) => r['stage'] === null && r['property'] === null), 'Accounting reads client and reference only');
  assert.ok((await ask('accounting', 'list_leads')).isError);
  assert.ok((await ask('surveying', 'list_leads')).isError);
  const all = rows(await ask('admin', 'list_claims'));
  assert.ok(rows(await ask('surveying', 'list_claims')).length <= all.length);
  const mine = new Set(rows(await ask('surveying', 'list_claims')).map((r) => r['id']));
  for (const c of all.filter((x) => !mine.has(x['id']))) assert.ok((await ask('surveying', 'get_claim', { claim: c['id'] })).isError, 'nor by its id');
});

test('a record that is not there and one that is refused read the same', async () => {
  const none = await ask('admin', 'get_client', { client_id: 'nobody' });
  const no = await ask('accounting', 'get_client', { client_id: rows(await ask('admin', 'list_claims'))[0]?.['client_id'] });
  assert.ok(none.isError && no.isError);
  assert.equal(none.text, no.text);
  assert.equal(no.heard[0]?.outcome, 'REFUSED');
});

test('looking changes nothing', async () => {
  // Every row any statement has written on this connection, whichever table.
  const count = (): number | undefined => h.made.app.db.get<{ n: number }>('SELECT total_changes() AS n')?.n;
  const was = count();
  for (const who of STAFF) await everything(who);
  assert.equal(count(), was);
  h.made.app.db.run('DELETE FROM rate_limit_hits');
  h.made.app.db.run("INSERT INTO rate_limit_hits (bucket, window_start, hits) VALUES ('x', 'y', 1)");
  assert.notEqual(count(), was, 'and a write would have been seen');
});

test('a wrong question is answered in plain words, with the real choices', async () => {
  assert.match((await ask('admin', 'list_claims', { stage: 'nonsense' })).text, /The choices are: /);
  assert.match((await ask('admin', 'list_leads', { from: '2026-02-31' })).text, /is a date like/);
  assert.match((await ask('admin', 'search', {})).text, /"words" is needed/);
  assert.match((await ask('admin', 'search', { words: 'x'.repeat(101) })).text, /a few words/);
  assert.match((await ask('admin', 'list_calls', { week_of: '2026-12-22' })).text, /week_from/);
  const stage = String(rows(await ask('admin', 'list_claims'))[0]?.['stage']);
  assert.ok(rows(await ask('admin', 'list_claims', { stage: stage.toUpperCase() })).every((r) => r['stage'] === stage));
});

test('the last net takes an amount out of any words', async () => {
  assert.equal(withoutAmounts('about £42,000, £1.2m or 5,000 pounds; ring 020 7946 0000 on 22 December 2026'),
    'about [amount not shown], [amount not shown] or [amount not shown]; ring 020 7946 0000 on 22 December 2026');
});
