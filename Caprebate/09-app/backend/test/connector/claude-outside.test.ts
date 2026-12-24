/**
 * WHAT CLAUDE CAN LOOK UP OUTSIDE CAP REBATE (Phase 171): who may, what is sent, what comes back, whose name is on the
 * call, the limits, and that nothing goes where the look-ups are not open. Recorded and invented answers only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { secretsFromValues } from '../../src/core/secrets.ts';
import { answer, type Heard } from '../../src/modules/connector/mcp.ts';
import { OUTSIDE_PER_WINDOW, OUTSIDE_TOOLS, STAFF_SEARCHES } from '../../src/modules/connector/outside.ts';
import { connectClaudePage } from '../../src/modules/connector/pages.ts';
import { TOOLS } from '../../src/modules/connector/tools.ts';
import { ADDRESS_SEARCH_CAP } from '../../src/integrations/connectors/address-lookup.ts';
import type { Transport } from '../../src/integrations/connectors/http.ts';
import { raw } from '../../src/shared/index.ts';
import { startHarness, type Harness, type Login } from '../ui-tidy-harness.ts';

const STAFF: readonly Login[] = ['admin', 'sales', 'accounting', 'surveying', 'readonly'];
const fx = (path: string): string => readFileSync(new URL(`../fixtures/${path}`, import.meta.url), 'utf8');
const KEYS = { HOMEDATA_API_KEY: 'invented-homedata-key', COMPANIES_HOUSE_API_KEY: 'invented-ch-key', EPC_API_TOKEN: 'invented-epc-key', CQC_SUBSCRIPTION_KEY: 'invented-cqc-key' };
const HERE_ON = 'CAPREBATE_LOOKUPS_HERE';

let h: Harness;
let country = 'England';
let down = false;
const seen: URL[] = [];
const ANSWERS: readonly (readonly [RegExp, () => string])[] = [
  [/homedata\.co\.uk\/address\/postcode\/SW1A/, () => fx('phase156f/homedata-postcode-sw1a2aa.json')],
  [/postcodes\.io\/postcodes\/ZZ11ZZ/, () => JSON.stringify({ status: 200, result: { postcode: 'ZZ1 1ZZ', admin_district: 'Nowhere', region: null, country } })],
  [/\/api\/non-domestic\/search/, () => fx('phase146c/epc-nondomestic-search.json')],
  [/\/api\/certificate/, () => fx('phase146c/epc-certificate-nondomestic.json')],
  [/\/public\/v1\/locations$/, () => fx('phase146c/cqc-locations.json')],
  [/\/public\/v1\/locations\/1-INVENTED01/, () => fx('phase146c/cqc-location-01.json')],
  [/\/public\/v1\/locations\/1-INVENTED02/, () => fx('phase146c/cqc-location-02.json')],
  [/\/public\/v1\/providers\//, () => fx('phase146c/cqc-provider.json')],
  [/\/search\/companies/, () => JSON.stringify({ items: [{ title: 'INVENTED CARE HOMES LIMITED', company_number: '12345678', company_status: 'active', address: { address_line_1: '9 Somewhere Road', postal_code: 'LE10 1AA' } }] })],
  [/\/company\/12345678/, () => JSON.stringify({ accounts: { last_accounts: { type: 'micro-entity' } } })],
];
const transport: Transport = async (url) => {
  const u = new URL(url);
  seen.push(u);
  if (down) return new Response('{}', { status: 403 });
  const hit = ANSWERS.find(([re]) => re.test(decodeURIComponent(`${u.host}${u.pathname}`)));
  return new Response(hit === undefined ? '{}' : hit[1](), { status: hit === undefined ? 404 : 200, headers: { 'content-type': 'application/json' } });
};
const settings = (values: Record<string, string>): void => { Object.assign(h.made.app, { outside: transport, secrets: secretsFromValues(values) }); };

const was = process.env[HERE_ON];
before(async () => { h = await startHarness('outside'); });
after(() => { h.close(); if (was === undefined) delete process.env[HERE_ON]; else process.env[HERE_ON] = was; });
beforeEach(() => {
  process.env[HERE_ON] = '1'; country = 'England'; down = false; seen.length = 0; settings(KEYS);
  h.made.app.db.run('DELETE FROM rate_limit_hits');
});

async function ask(who: Login, name: string, args: Record<string, unknown> = {}): Promise<{ isError: boolean; text: string; json: Record<string, unknown> }> {
  const heard: Heard[] = [];
  const a = await answer({ app: h.made.app, origin: 'https://x.example.invalid', actor: { ...h.actor(who), through_claude: true }, display_name: who }, [...TOOLS, ...OUTSIDE_TOOLS],
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, (x) => heard.push(x));
  const r = a.body?.['result'] as { content: { text: string }[]; isError: boolean };
  assert.equal(heard.length, 1);
  const text = r.content[0]?.text ?? '';
  return { isError: r.isError, text, json: r.isError ? {} : JSON.parse(text) as Record<string, unknown> };
}
type CallRow = { actor_id: string | null; actor_role: string | null; detail: string };
const lastCall = (): CallRow | undefined => h.made.app.db.get<CallRow>("SELECT actor_id, actor_role, detail FROM audit_log WHERE kind = 'CONNECTOR_CALLED' ORDER BY seq DESC LIMIT 1");
/** Address searches already on the log today, by this person, or by a visitor with nobody's name. */
function searched(times: number, by: string | null): void {
  for (let i = 0; i < times; i++) h.made.app.audit.append({ at: h.made.app.now(), kind: 'CONNECTOR_CALLED', outcome: 'ALLOWED', actor_id: by, actor_role: null, object_type: 'connector', object_id: 'HOMEDATA_POSTCODE', detail: { service: 'HOMEDATA_POSTCODE' } });
}

test('every member of staff can look up a company, and the call carries their name but not the words', async () => {
  for (const who of STAFF) {
    const r = await ask(who, 'find_company', { name: 'Invented Care' });
    assert.deepEqual(r.json['companies'], [{ name: 'INVENTED CARE HOMES LIMITED', number: '12345678', status: 'active', office_postcode: 'LE10 1AA', latest_accounts: 'micro entity accounts' }], who);
    const row = lastCall();
    assert.equal(row?.actor_id, h.actor(who).id);
    assert.equal(row?.actor_role, h.actor(who).role);
    assert.doesNotMatch(row?.detail ?? '', /Invented/);
  }
});

test('a client is refused every one, and nothing is sent', async () => {
  for (const [name, args] of [['find_addresses', { postcode: 'SW1A 2AA' }], ['find_company', { name: 'Invented' }], ['find_energy_certificate', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' }],
    ['find_care_registration', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' }], ['check_services', {}]] as const) {
    assert.match((await ask('client', name, args)).text, /our own staff/, name);
  }
  assert.equal(seen.length, 0);
});

test('the addresses at a postcode: only the postcode is sent, and the property number comes back', async () => {
  const r = await ask('sales', 'find_addresses', { postcode: 'sw1a2aa' });
  assert.deepEqual(r.json['addresses'], [{ address: '10 Downing Street, London', property_number: '100023336956' }]);
  assert.equal(r.json['your_searches_left_today'], STAFF_SEARCHES.per_person - 1);
  assert.equal(seen.length, 1);
  assert.equal(seen[0]?.search, '');
  assert.match(decodeURIComponent(seen[0]?.pathname ?? ''), /^\/address\/postcode\/SW1A ?2AA\/$/);
  assert.match((await ask('sales', 'find_addresses', { postcode: 'nonsense' })).text, /does not look like/);
  assert.equal(seen.length, 1);
});

test('address searches stop at the person\'s limit, then the team\'s, and the public box keeps the rest', async () => {
  searched(STAFF_SEARCHES.per_person, h.actor('surveying').id);
  assert.match((await ask('surveying', 'find_addresses', { postcode: 'SW1A 2AA' })).text, /You have used your 10/);
  assert.equal((await ask('admin', 'find_addresses', { postcode: 'SW1A 2AA' })).isError, false, 'another person still can');
  searched(STAFF_SEARCHES.per_day, h.actor('accounting').id);
  assert.match((await ask('admin', 'find_addresses', { postcode: 'SW1A 2AA' })).text, /team has used/);
  assert.equal(seen.length, 1);
  assert.ok(STAFF_SEARCHES.per_day < ADDRESS_SEARCH_CAP.per_day);
});

test('the page names the same limits', () => {
  const page = connectClaudePage(raw(''), { address: 'x', allowed: true, everything: false, mine: [], waiting: [], people: null, done: null });
  assert.ok(page.includes(`You can make ${String(STAFF_SEARCHES.per_person)} a day, and the whole team ${String(STAFF_SEARCHES.per_day)}.`));
});

test('an energy certificate, by address or by property number', async () => {
  const r = await ask('readonly', 'find_energy_certificate', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' });
  assert.equal(r.json['floor_area_m2'], 1240, r.text);
  assert.equal(r.json['certificate_number'], '0000-0000-0000-0000-0002');
  assert.doesNotMatch(r.text, /Assessor|Invented Road/);
  await ask('sales', 'find_energy_certificate', { postcode: 'ZZ1 1ZZ', property_number: '999999999901' });
  assert.ok(seen.some((u) => u.pathname === '/api/non-domestic/search' && u.searchParams.get('uprn') === '999999999901'));
  assert.match((await ask('sales', 'find_energy_certificate', { postcode: 'ZZ1 1ZZ' })).text, /first line/);
  assert.match((await ask('sales', 'find_energy_certificate', { postcode: 'ZZ1 1ZZ', address: '99 Elsewhere Lane' })).text, /lists nothing|more than one/);
});

test('a care registration in England, without a name; elsewhere is said, not guessed', async () => {
  const r = await ask('surveying', 'find_care_registration', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' });
  assert.equal(r.json['registered_beds'], 40, r.text);
  assert.equal(r.json['status'], 'Registered');
  assert.doesNotMatch(r.text, /Manager|Invented Care Home/);
  country = 'Scotland';
  const n = seen.length;
  assert.match((await ask('surveying', 'find_care_registration', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' })).text, /covers England only/);
  assert.match((await ask('surveying', 'find_energy_certificate', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' })).text, /England and Wales only/);
  assert.equal(seen.length, n + 2, 'only the two postcode checks went out');
});

test('nothing goes out where the look-ups are not open, or a key is missing', async () => {
  settings({});
  assert.match((await ask('admin', 'find_company', { name: 'Invented' })).text, /not switched on here/);
  assert.match((await ask('admin', 'find_addresses', { postcode: 'ZZ1 1ZZ' })).text, /Homedata is not switched on here/);
  settings(KEYS);
  delete process.env[HERE_ON];
  for (const [name, args] of [['find_addresses', { postcode: 'SW1A 2AA' }], ['find_company', { name: 'Invented' }], ['find_energy_certificate', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' }], ['find_care_registration', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' }]] as const) {
    assert.match((await ask('admin', name, args)).text, /privacy notice/, name);
  }
  assert.equal(seen.length, 0);
});

test('a service that says no is said plainly, and one person cannot ask without end', async () => {
  down = true;
  assert.match((await ask('admin', 'find_company', { name: 'Invented' })).text, /did not answer just now/);
  down = false;
  for (let i = 1; i < OUTSIDE_PER_WINDOW; i++) await ask('admin', 'find_company', { name: 'Invented' });
  assert.match((await ask('admin', 'find_company', { name: 'Invented' })).text, /quarter of an hour/);
  assert.equal((await ask('sales', 'find_company', { name: 'Invented' })).isError, false);
});

test('the services: on or off and the last call, with no key name, switch or reason', async () => {
  const r = await ask('readonly', 'check_services');
  const all = r.json['services'] as { name: string; on: boolean; last_call: string }[];
  assert.equal(all.find((s) => s.name === 'Companies House')?.on, true);
  assert.match(all.find((s) => s.name === 'Companies House')?.last_call ?? '', /worked|said no/);
  assert.equal(all.find((s) => s.name === 'WhatsApp (live connection)')?.on, false);
  assert.doesNotMatch(r.text, /_KEY|_TOKEN|REGISTER_SWITCHES|invented-/);
  assert.equal(seen.length, 0);
});

test('nothing looked up is kept on a client', async () => {
  const kept = (): string => JSON.stringify([
    h.made.app.db.get('SELECT COUNT(*) AS n FROM register_records'),
    h.made.app.db.get('SELECT COUNT(*) AS n FROM research_runs'),
    h.made.app.db.get('SELECT COUNT(*) AS n FROM research_sources'),
  ]);
  const before = kept();
  await ask('sales', 'find_energy_certificate', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' });
  await ask('sales', 'find_care_registration', { postcode: 'ZZ1 1ZZ', address: '12 Invented Road' });
  assert.equal(kept(), before);
});
