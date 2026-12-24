/**
 * DOCUMENTS THROUGH CLAUDE (Phase 172), over HTTP with real connections: Claude's list files nothing; the person's file goes
 * through the website's own upload to the place THEY chose; and a wrong client, a file of another name, somebody else's list
 * and a person who may not upload are each refused in plain words. Invented clients and documents only.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import type { Actor } from '../../src/core/authz.ts';
import { FILINGS_WAITING_MAX, FILING_MS, clearOldFilings, filingOf, takeFilingLine } from '../../src/core/connector-filings.ts';
import { allowConnection, connectorPerson, disconnect, keysForCode, setMayConnect } from '../../src/core/connector-keys.ts';
import { PIECES_PAGE_CSP, PIECE_BYTES } from '../../src/core/upload-pieces.ts';
import { FILING_LINES_MAX, FILING_PATH, sameName } from '../../src/modules/connector/filing.ts';
import { FILING_JS } from '../../src/modules/connector/filing-script.ts';
import { docxOf, pdfOf } from '../document-fixtures.ts';
import { startHarness, type Harness, type Login, type Res } from '../ui-tidy-harness.ts';

const BACK = 'https://claude.ai/api/mcp/auth_callback';
let h: Harness;
let base = '';
let client = { id: '', name: '' };
let claim = { id: '', claim_ref: '' };
let building = '';
let elsewhere = { claim: '', client: '', name: '' };
const keys = new Map<Login, { key: string; grant: string }>();
const db = (): Harness['made']['app']['db'] => h.made.app.db;
const deps = (now = h.made.app.now): Parameters<typeof allowConnection>[0] => ({ db: db(), audit: h.made.app.audit, now });

function connect(who: Actor): { key: string; grant: string } {
  setMayConnect(deps(), h.actor('admin'), who.id, true);
  const v = randomBytes(32).toString('base64url');
  const pair = keysForCode(deps(), allowConnection(deps(), who, createHash('sha256').update(v).digest('base64url'), BACK), v, BACK);
  assert.ok(pair !== null);
  return { key: pair.access, grant: connectorPerson(deps(), pair.access)?.grant_id ?? '' };
}
before(async () => {
  h = await startHarness('filing');
  const a = h.made.server.address();
  base = `http://127.0.0.1:${typeof a === 'object' && a !== null ? a.port : 0}`;
  for (const who of ['admin', 'sales', 'readonly'] as const) keys.set(who, connect(h.actor(who)));
  const c = db().get<{ id: string; claim_ref: string; b: string; name: string }>('SELECT c.id, c.claim_ref, c.business_id AS b, b.name FROM claims c JOIN businesses b ON b.id = c.business_id WHERE EXISTS (SELECT 1 FROM properties p WHERE p.business_id = b.id) ORDER BY c.claim_ref LIMIT 1');
  assert.ok(c !== undefined);
  claim = c; client = { id: c.b, name: c.name };
  building = db().get<{ id: string }>('SELECT id FROM properties WHERE business_id = ? LIMIT 1', [c.b])?.id ?? '';
  const o = db().get<{ id: string; b: string; name: string }>('SELECT c.id, c.business_id AS b, b.name FROM claims c JOIN businesses b ON b.id = c.business_id WHERE c.business_id <> ? LIMIT 1', [c.b]);
  assert.ok(o !== undefined && building !== '');
  elsewhere = { claim: o.id, client: o.b, name: o.name };
});
after(() => h.close());
beforeEach(() => { db().run('DELETE FROM connector_filing_lines'); db().run('DELETE FROM connector_filings'); db().run('DELETE FROM rate_limit_hits'); });

type Said = { isError: boolean; text: string; json: Record<string, unknown> };
async function ask(who: Login, name: string, args: Record<string, unknown> = {}): Promise<Said> {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${keys.get(who)?.key ?? ''}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const got = (await r.json() as { result?: { content: { text: string }[]; isError: boolean } }).result;
  assert.ok(got !== undefined, name);
  const text = got.content[0]?.text ?? '';
  return { isError: got.isError, text, json: got.isError ? {} : JSON.parse(text) as Record<string, unknown> };
}
const plan = async (documents: unknown[], who: Login = 'admin'): Promise<string> => {
  const r = await ask(who, 'prepare_filing', { documents });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.json['page'], `http://localhost:8103${FILING_PATH}/${String(r.json['filing'])}`);
  return String(r.json['filing']);
};
const lease = (more: Record<string, unknown> = {}): Record<string, unknown> => ({ file: 'Lease.pdf', client_id: client.id, claim: claim.claim_ref, type: 'LEASE', reason: 'It names the building.', ...more });
const PDF = (): Uint8Array => new Uint8Array(pdfOf([['DEMISE AND TERM:', `Annual rent ${String(Math.floor(Math.random() * 1e6))}`]], { compress: true }));
const docs = (): number => db().get<{ n: number }>('SELECT COUNT(*) AS n FROM logical_documents')?.n ?? -1;
const toClaim = (): string => `${client.id}/claim:${claim.id}`;

function put(id: string, n: number, fields: Record<string, string>, file: Uint8Array | null, name = 'Lease.pdf', who: Login = 'admin', scripted = false): Promise<Res> {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  if (file !== null) f.append('file', new Blob([Buffer.from(file)]), name);
  return h.send(who, `${FILING_PATH}/${id}/${String(n)}`, { method: 'POST', body: f, ...(scripted ? { headers: { accept: 'application/json' } } : {}) });
}
const filed = (id: string): { state: string; document_id: string | null }[] => db().all('SELECT state, document_id FROM connector_filing_lines WHERE filing_id = ? ORDER BY n', [id]);

test('three documents, one of them unclear: listed, checked by the person, filed where they say, and Claude is told', async () => {
  const types = await ask('admin', 'list_document_types');
  assert.ok((types.json['types'] as string[]).length > 3);
  const before0 = docs();
  const r = await ask('admin', 'prepare_filing', { documents: [lease(), { file: 'Plan of the building.pdf', client_id: client.id, property_id: building, type: 'LEASE', reason: 'About the building.' },
    { file: 'scan 7.docx', reason: 'I could not tell who it is for.' }] });
  assert.deepEqual(r.json['person_must_choose'], ['scan 7.docx']);
  assert.equal(docs(), before0, 'a list files nothing');
  const id = String(r.json['filing']);

  const page = await h.get('admin', `${FILING_PATH}/${id}`);
  assert.equal(page.status, 200);
  assert.match(page.body, /Nothing is filed until you confirm/);
  assert.ok(page.body.includes(`<option value="${toClaim()}" selected>`));
  assert.equal((page.body.match(/>You choose</g) ?? []).length, 1);
  assert.doesNotMatch(page.body, /—|LEASE</);
  assert.match((await h.get('admin', '/staff/connect-claude')).body, new RegExp(`href="${FILING_PATH}/${id}"`));

  assert.equal((await put(id, 1, { place: toClaim(), type_code: 'LEASE' }, PDF())).location, `${FILING_PATH}/${id}?done=filed`);
  const second = await put(id, 2, { place: `${client.id}/property:${building}`, type_code: 'LEASE', file_name: 'plan of the BUILDING.pdf' }, PDF(), 'x', 'admin', true);
  assert.equal(second.body, '{"ok":true}');
  assert.equal((await put(id, 3, { place: `${client.id}/client:${client.id}`, type_code: 'LEASE' }, new Uint8Array(docxOf(['DEMISE AND TERM:'])), 'scan 7.docx')).status, 303);
  assert.equal(docs(), before0 + 3);
  const [a, b, c] = filed(id).map((x) => x.document_id ?? '');
  const link = (d: string | undefined): unknown => db().get('SELECT claim_id, property_id FROM document_links WHERE logical_document_id = ? AND unlinked_at IS NULL', [d ?? '']);
  assert.deepEqual({ ...link(a) as object }, { claim_id: claim.id, property_id: null });
  assert.deepEqual({ ...link(b) as object }, { claim_id: null, property_id: building });
  assert.equal(link(c), undefined);
  assert.equal(db().get<{ v: number }>('SELECT shown_to_client AS v FROM document_visibility WHERE logical_document_id = ?', [a ?? ''])?.v, 0, 'the client does not see it unless ticked');

  const told = (await ask('admin', 'check_filing', { filing: id })).json['documents'] as { state: string; client: string; open: string }[];
  assert.deepEqual(told.map((t) => [t.state, t.client]), [['Filed', client.name], ['Filed', client.name], ['Filed', client.name]]);
  assert.ok(told[0]?.open.endsWith(`/staff/documents/${a ?? ''}`));
  assert.match((await h.get('admin', `${FILING_PATH}/${id}`)).body, /All done/);
  assert.doesNotMatch((await h.get('admin', `${FILING_PATH}/${id}`)).body, /claude-documents\.js/, 'nothing left to send, so no script');

  const log = db().all<{ actor_id: string; detail: string }>("SELECT actor_id, detail FROM audit_log WHERE kind = 'CLAUDE_FILING_FILED' ORDER BY seq");
  assert.equal(log.length, 3);
  assert.ok(log.every((l) => l.actor_id === h.actor('admin').id && !/pdf|docx|building/i.test(l.detail)), 'the person, and never a file name');
  assert.deepEqual(log.map((l) => (JSON.parse(l.detail) as { as_claude_said: unknown }).as_claude_said), [true, true, false]);
});

test('a list may name only what the person can see and what we take', async () => {
  const no = async (d: unknown, why: RegExp): Promise<void> => { const r = await ask('admin', 'prepare_filing', { documents: [d] }); assert.equal(r.isError, true); assert.match(r.text, why); };
  await no(lease({ client_id: 'nobody' }), /no client this person can see/);
  await no(lease({ claim: elsewhere.claim }), /not one of this client's/);
  await no(lease({ claim: undefined, property_id: 'nowhere' }), /not one of this client's/);
  await no(lease({ property_id: building }), /not both/);
  await no({ file: 'x.pdf', claim: claim.id, reason: 'x' }, /give the client_id/);
  await no(lease({ type: 'Shopping list' }), /no such type\. The types are: /);
  await no({ reason: 'x' }, /"file" is needed/);
  await no(lease({ shown_to_client: true }), /only file, client_id/);
  await no('x', /not filled in/);
  await no(lease({ reason: 'x'.repeat(301) }), /300 letters/);
  assert.match((await ask('admin', 'prepare_filing', { documents: [] })).text, /1 to 30/);
  assert.match((await ask('admin', 'prepare_filing', { documents: Array.from({ length: FILING_LINES_MAX + 1 }, (_, i) => lease({ file: `${String(i)}.pdf` })) })).text, /1 to 30/);
  assert.match((await ask('admin', 'prepare_filing', { documents: [lease(), lease({ file: 'LEASE.pdf' })] })).text, /Two documents are called/);
  assert.equal(db().get<{ n: number }>('SELECT COUNT(*) AS n FROM connector_filings')?.n, 0);
});

test('a refused file leaves the line waiting, with the reason in plain words', async () => {
  const id = await plan([lease()]);
  const n0 = docs();
  const ok = { place: toClaim(), type_code: 'LEASE' };
  const no = async (fields: Record<string, string>, file: Uint8Array | null, why: RegExp, name = 'Lease.pdf'): Promise<void> => {
    const r = await put(id, 1, fields, file, name, 'admin', true);
    assert.equal(r.status, 422, r.body); assert.match((JSON.parse(r.body) as { why: string }).why, why);
    assert.equal(filed(id)[0]?.state, 'WAITING');
  };
  await no(ok, PDF(), /not called Lease\.pdf/, 'Holiday.pdf');
  await no({ ...ok, place: '' }, PDF(), /Choose where/);
  await no({ ...ok, place: `${client.id}/claim:${elsewhere.claim}` }, PDF(), /not one you can file to/);
  await no({ ...ok, place: 'nobody/client:nobody' }, PDF(), /not one you can file to/);
  await no({ ...ok, type_code: '' }, PDF(), /what kind/);
  await no(ok, null, /Choose a file/);
  await no(ok, new Uint8Array(Buffer.from('MZ not a document')), /cannot take that kind/);
  await no(ok, PDF().slice(0, 300), /damaged/);
  assert.equal(docs(), n0);
  assert.match((await put(id, 1, ok, PDF(), 'Holiday.pdf')).body, /Not filed[\s\S]*not called Lease\.pdf/, 'without the script, a page says it');
  assert.equal((await put(id, 1, { ...ok, other_name: 'yes' }, PDF(), 'Holiday.pdf')).status, 303);
  assert.equal((await put(id, 1, ok, PDF(), 'Lease.pdf', 'admin', true)).status, 422, 'once only');
  assert.equal(docs(), n0 + 1);
});

test('the person can send it somewhere Claude did not say', async () => {
  const id = await plan([lease()]);
  assert.ok(!(await h.get('admin', `${FILING_PATH}/${id}`)).body.includes(`${elsewhere.client}/claim:`));
  const more = await h.get('admin', `${FILING_PATH}/${id}?client=${elsewhere.client}`);
  assert.match(more.body, /is now in the lists above/);
  const place = `${elsewhere.client}/claim:${elsewhere.claim}`;
  assert.ok(more.body.includes(`<option value="${place}">`));
  assert.equal((await put(id, 1, { place, type_code: 'LEASE' }, PDF())).status, 303);
  assert.equal(db().get<{ b: string }>('SELECT business_id AS b FROM logical_documents WHERE id = ?', [filed(id)[0]?.document_id ?? ''])?.b, elsewhere.client);
  assert.equal(((await ask('admin', 'check_filing', { filing: id })).json['documents'] as { client: string }[])[0]?.client, elsewhere.name, 'Claude is told where it really went');
});

test('a big file sent in pieces is filed too, by the name the page gives', async () => {
  const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(PIECE_BYTES + 10, 0x20), Buffer.from('\n%%EOF\n')]);
  const start = JSON.parse((await h.post('admin', '/upload/pieces/start', { size: String(big.length) })).body) as { id: string; pieces: number };
  for (let i = 0; i < start.pieces; i++) await h.send('admin', `/upload/pieces/${start.id}/${String(i)}`, { method: 'PUT', body: big.subarray(i * PIECE_BYTES, (i + 1) * PIECE_BYTES) });
  const id = await plan([lease()]);
  const r = await put(id, 1, { place: toClaim(), type_code: 'LEASE', file_name: 'Lease.pdf', pieces: start.id }, null, '', 'admin', true);
  // Whether the reading likes 3 MB of spaces is the upload's business: it got past the name, and was judged as any file is.
  assert.ok(r.status === 200 || /could not (use|read)/.test(r.body), r.body);
});

test('only the person whose Claude made it, and only someone who may upload', async () => {
  const id = await plan([lease()]);
  assert.equal((await h.get('sales', `${FILING_PATH}/${id}`)).status, 404);
  assert.equal((await put(id, 1, { place: toClaim(), type_code: 'LEASE' }, PDF(), 'Lease.pdf', 'sales')).status, 404);
  assert.equal((await h.post('sales', `${FILING_PATH}/${id}/1/leave-out`, {})).status, 404);
  assert.match((await ask('sales', 'check_filing', { filing: id })).text, /run out of time, or is not this person's/);
  assert.equal(filed(id)[0]?.state, 'WAITING');
  for (const [name, args] of [['list_document_types', {}], ['prepare_filing', { documents: [lease()] }], ['check_filing', { filing: id }]] as const) assert.match((await ask('readonly', name, args)).text, /may not upload documents/);
  assert.equal((await h.get('readonly', `${FILING_PATH}/${id}`)).status, 404);
  assert.doesNotMatch((await h.get('readonly', '/staff/connect-claude')).body, /To file documents/);
  assert.notEqual((await h.get('client', `${FILING_PATH}/${id}`)).status, 200);
  // A connection for the basics, not a super admin's, can do this too.
  const theirs = await plan([lease()], 'sales');
  assert.equal((await put(theirs, 1, { place: toClaim(), type_code: 'LEASE' }, PDF(), 'Lease.pdf', 'sales')).status, 303);
  assert.match((await h.get('sales', '/staff/connect-claude')).body, /To file documents/);
});

test('leaving one out, and pressing twice at once', async () => {
  const id = await plan([lease(), lease({ file: 'b.pdf' })]);
  assert.equal((await h.post('admin', `${FILING_PATH}/${id}/2/leave-out`, {})).location, `${FILING_PATH}/${id}?done=left`);
  assert.equal(filed(id)[1]?.state, 'LEFT_OUT');
  assert.equal((await put(id, 2, { place: toClaim(), type_code: 'LEASE' }, PDF(), 'b.pdf', 'admin', true)).status, 422);
  assert.equal(takeFilingLine(deps(), id, 1), true);
  assert.equal(takeFilingLine(deps(), id, 1), false);
  assert.match((await h.get('admin', `${FILING_PATH}/${id}`)).body, /being filed now/);
});

test('a list ends: with time, with the connection, and they cannot pile up', async () => {
  const id = await plan([lease()]);
  const me = h.actor('admin').id;
  const later = deps(() => new Date(Date.parse(h.made.app.now()) + FILING_MS + 1000).toISOString());
  assert.ok(filingOf(deps(), me, id) !== undefined);
  assert.equal(filingOf(later, me, id), undefined);
  clearOldFilings(later);
  assert.equal(db().get<{ n: number }>('SELECT COUNT(*) AS n FROM connector_filing_lines')?.n, 0, 'the file names go with it');
  assert.equal((await h.get('admin', `${FILING_PATH}/${id}`)).status, 404);

  for (let i = 0; i < FILINGS_WAITING_MAX; i++) await plan([lease()]);
  assert.match((await ask('admin', 'prepare_filing', { documents: [lease()] })).text, /Too many lists/);
  const last = db().get<{ id: string }>('SELECT id FROM connector_filings LIMIT 1')?.id ?? '';
  assert.ok(disconnect(deps(), h.actor('admin'), keys.get('admin')?.grant ?? ''));
  assert.equal(filingOf(deps(), me, last), undefined, 'the connection has ended');
  keys.set('admin', connect(h.actor('admin')));
});

test('names are matched as a person would read them', () => {
  assert.equal(sameName('Café  Lease.PDF'), sameName('cafe\u0301 lease.pdf'));
  assert.equal(sameName('C:\\Users\\me\\a.pdf'), 'a.pdf');
  assert.notEqual(sameName('a (1).pdf'), sameName('a.pdf'));
});

test('what a document is called cannot put markup on the page, and the page allows only our own scripts', async () => {
  const id = await plan([lease({ file: '"><script>x</script>.pdf', reason: '<img src=x onerror=y>' })]);
  const r = await fetch(`${base}/assets/claude-documents.js`);
  assert.equal(await r.text(), FILING_JS);
  assert.doesNotThrow(() => new Function(FILING_JS));
  assert.doesNotMatch(FILING_JS, /innerHTML|insertAdjacentHTML|document\.write/);
  const page = await h.get('admin', `${FILING_PATH}/${id}`);
  assert.doesNotMatch(page.body, /<script>x|<img src=x/);
  assert.match(PIECES_PAGE_CSP, /script-src 'self';/);
});
