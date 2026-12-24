/**
 * WHAT CLAUDE CAN LOOK UP OUTSIDE CAP REBATE. Phase 171, 24 December 2026.
 *
 * Five look-ups, for everyone who may connect: the addresses at a postcode (Homedata), a company by name (Companies
 * House), one building's energy certificate, one place's care registration, and which services are on. Lakhbir, asked in
 * the chat who should have them: "Everyone connected ... only super admins can run research or send".
 *
 * THE SAME CONNECTORS THE WEBSITE USES. Our keys stay here, every call leaves through callOutside, and its audit row
 * carries the person's name. NOTHING IS KEPT: no answer is written on a client, so the research, its gates and its paid
 * look-ups after signing are untouched.
 *
 * WHERE THEY RUN: where the look-ups' testing waiver holds (the test website), or once the free gate opens. On the live
 * website they are shut until the privacy notice is published, whatever each service's own switch says.
 */
import { can, rateLimit } from '../../core/index.ts';
import {
  ADDRESS_LOOKUP, ADDRESS_SEARCH_CAP, COMPANY_SEARCH, FREE_CONNECTORS, accountsTypeWords, addressLookupMissing, checkPostcode, companySearchMissing, findAddresses, freeGateWaived,
  lookupsWaivedHere, nationFromCountry, normalisePostcode, runConnector, searchCompanies, searchesToday, staffSearchesToday, switchesHere, type CallDeps, type ConnectorRun, type Nation,
} from '../../integrations/index.ts';
import { servicesNow } from '../admin/index.ts';
import { freeGate } from '../assessment/index.ts';
import { ToolProblem, type Tool, type ToolContext } from './mcp.ts';

/** Address searches cost 2p and share the public address box's 50 a day, so staff have a part of it and never all. */
export const STAFF_SEARCHES = Object.freeze({ per_day: 20, per_person: 10 } as const);
/** The most outside look-ups one person's Claude may make in a quarter of an hour. */
export const OUTSIDE_PER_WINDOW = 30;

type Args = Readonly<Record<string, unknown>>;

function words(a: Args, key: string, needed: boolean): string {
  const v = a[key];
  if (v === undefined || v === null || v === '') { if (needed) throw new ToolProblem(`"${key}" is needed.`); return ''; }
  if (typeof v !== 'string' || v.length > 160) throw new ToolProblem(`"${key}" is a few words of text.`);
  return v.trim();
}
function postcode(a: Args): string {
  const pc = normalisePostcode(words(a, 'postcode', true));
  if (pc === null) throw new ToolProblem('That does not look like a UK postcode.');
  return pc;
}

/** Whether this person may ask now, and what every call carries. Asked before anything is sent. */
function asking(c: ToolContext): { deps: CallDeps; who: { id: string; role: string } } {
  staffOnly(c);
  if (!lookupsWaivedHere() && !freeGate().free_enabled) throw new ToolProblem('Outside look-ups are not switched on here yet. They wait for our privacy notice to be published.');
  if (!rateLimit(c.app.deps, `connector-outside:${c.actor.id}`, OUTSIDE_PER_WINDOW)) throw new ToolProblem('That is a lot of outside look-ups. Try again in a quarter of an hour.');
  return { deps: { audit: c.app.audit, now: c.app.now, transport: c.app.outside }, who: { id: c.actor.id, role: c.actor.role } };
}
function staffOnly(c: ToolContext): void {
  if (!can(c.actor, 'backoffice.enter', { type: 'business', id: 'connector' })) throw new ToolProblem('Outside look-ups are for our own staff.');
}

const notOn = (service: string): ToolProblem => new ToolProblem(`${service} is not switched on here, so nothing was looked up.`);

/** A postcode's country and council, which the two registers need before they can be asked. */
async function place(c: ToolContext, ask: ReturnType<typeof asking>, pc: string): Promise<{ nation: Nation | null; council: string | null }> {
  const o = c.app.startLookups;
  const p = await checkPostcode({ postcode: pc, gate: o?.gate ?? freeGate(), deps: ask.deps, who: ask.who, ...(o === undefined ? {} : { config: o.postcode }) });
  if (p.state === 'NOT_FOUND') throw new ToolProblem('No such postcode was found. Check it and try again.');
  if (p.state === 'NOT_CHECKED') throw new ToolProblem(pc.startsWith('BT') ? 'We cannot look up places in Northern Ireland.' : 'The postcode could not be checked just now, so nothing was looked up. Try again in a moment.');
  return { nation: nationFromCountry(p.country), council: p.council_area };
}

/** One register asked, as the research asks it, but about an address typed in the chat. Nothing it says is kept. */
async function register(c: ToolContext, id: 'EPC' | 'CQC', query: Record<string, unknown>, ask: ReturnType<typeof asking>): Promise<ConnectorRun> {
  const built = FREE_CONNECTORS[id];
  if (built === undefined) throw notOn('That register');
  const open = freeGate().free_enabled || freeGateWaived(id);
  return runConnector(built.connector, { deps: ask.deps, actor_id: ask.who.id, actor_role: ask.who.role, claim_id: null, secrets: null,
    gate: { free_gate_open: open, engagement_signed: false, switched_on: true } }, query,
  open ? { state: 'NOT_RUN', detail: '' } : { state: 'NOT_PERMITTED_YET', detail: '' }, c.app.secrets, switchesHere());
}

/** The run's facts, or why there are none, in the words of a chat and not of a client's record. */
function facts(run: ConnectorRun, name: string, covers: string): Readonly<Record<string, unknown>> {
  if (run.state === 'FIRED' && run.bundle !== null) return run.bundle.facts;
  if (run.readiness !== 'READY') throw notOn(name);
  if (run.state === 'NOT_RUN') throw new ToolProblem(`${name} covers ${covers} only, so nothing was looked up.`);
  if (run.failure_code === 'NO_MATCH') throw new ToolProblem(`${name} lists nothing for that address.`);
  if (run.failure_code === 'MATCH_REVIEW') throw new ToolProblem(`${name} has more than one close match there, so none was picked. Give the full first line of the address.`);
  if (run.failure_code === 'INSUFFICIENT_INPUT') throw new ToolProblem('There was not enough of the address to look it up. Give the first line and the postcode.');
  throw new ToolProblem(`${name} did not answer just now. Try again in a moment.`);
}

const PLACE = {
  postcode: { type: 'string', maxLength: 10, description: 'The full postcode' },
  address: { type: 'string', maxLength: 160, description: 'The first line of the address, such as "12 Example Street"' },
} as const;
const property = (address: string, pc: string, nation: Nation | null): Record<string, unknown> => ({ id: 'typed-in-the-chat', address_line_1: address === '' ? null : address, address_line_2: null, town: null, postcode: pc, jurisdiction: nation });

export const OUTSIDE_TOOLS: readonly Tool[] = Object.freeze([
  {
    name: 'find_addresses', title: 'Find the addresses at a postcode', outside: true,
    description: 'Asks Homedata for every building at a postcode, with each one\'s property number (UPRN). Costs 2p a search, and the searches in a day are limited, so do not repeat one. '
      + 'Use it when the person asks to check Homedata, or for an address. It does not give a building\'s size, price or owner.',
    input: { type: 'object', properties: { postcode: PLACE.postcode }, required: ['postcode'], additionalProperties: false },
    run: async (c, a) => {
      const pc = postcode(a);
      const o = c.app.addressLookup;
      const ask = asking(c);
      if (addressLookupMissing(o?.config ?? ADDRESS_LOOKUP, c.app.secrets, o?.policy).length > 0) throw notOn('Homedata');
      const used = staffSearchesToday(c.app.db, c.app.now(), c.actor.id);
      const today = searchesToday(c.app.db, c.app.now());
      if (used.mine >= STAFF_SEARCHES.per_person) throw new ToolProblem(`You have used your ${String(STAFF_SEARCHES.per_person)} address searches for today.`);
      if (used.all >= STAFF_SEARCHES.per_day || today >= ADDRESS_SEARCH_CAP.per_day) throw new ToolProblem('The team has used its address searches for today. Try again tomorrow.');
      const r = await findAddresses({ postcode: pc, deps: ask.deps, who: ask.who, secrets: c.app.secrets, used: { today, visitor: 0 },
        ...(o === undefined ? {} : { config: o.config, ...(o.policy === undefined ? {} : { policy_override: o.policy }) }) });
      const left = Math.max(0, STAFF_SEARCHES.per_person - used.mine - (r.searched ? 1 : 0));
      if (r.state === 'NONE') return { source: 'Homedata', postcode: pc, addresses: [], total: 0, your_searches_left_today: left };
      if (r.state !== 'FOUND') throw new ToolProblem('Homedata did not answer just now. Try again in a moment.');
      return { source: 'Homedata', postcode: pc, addresses: r.addresses.slice(0, 100).map((x) => ({ address: x.label, property_number: x.uprn })), total: r.addresses.length,
        ...(r.addresses.length > 100 ? { note: 'Only the first 100 are shown.' } : {}), your_searches_left_today: left };
    },
  },
  {
    name: 'find_company', title: 'Find a company', outside: true,
    description: 'Searches Companies House by name: up to eight companies, each with its number, status, registered office postcode and the type of its latest accounts. Free. Never a director or owner.',
    input: { type: 'object', properties: { name: { type: 'string', maxLength: 160, description: 'The company\'s name, or part of it' } }, required: ['name'], additionalProperties: false },
    run: async (c, a) => {
      const name = words(a, 'name', true);
      if (name.length < 2) throw new ToolProblem('Give at least two letters of the name.');
      const ask = asking(c);
      const o = c.app.startLookups;
      const gate = o?.gate ?? freeGate();
      if (companySearchMissing(o?.company ?? COMPANY_SEARCH, gate, c.app.secrets).length > 0) throw notOn('Companies House');
      const r = await searchCompanies({ name, gate, deps: ask.deps, who: ask.who, secrets: c.app.secrets, ...(o === undefined ? {} : { config: o.company }) });
      if (r.state === 'NOT_SEARCHED') throw new ToolProblem('Companies House did not answer just now. Try again in a moment.');
      return { source: 'Companies House', companies: r.state === 'NONE' ? [] : r.candidates.map((x) => ({ name: x.name, number: x.number, status: x.status, office_postcode: x.office_postcode,
        latest_accounts: accountsTypeWords(x.accounts_type) ?? 'not known' })) };
    },
  },
  {
    name: 'find_energy_certificate', title: 'Find an energy certificate', outside: true,
    description: 'The latest energy certificate of one commercial or public building in England or Wales: floor area, building type and date. Free. Give the first line of the address, or, better, the property number from find_addresses.',
    input: { type: 'object', properties: { ...PLACE, property_number: { type: 'string', maxLength: 14, description: 'The property number (UPRN) from find_addresses' } }, required: ['postcode'], additionalProperties: false },
    run: async (c, a) => {
      const pc = postcode(a), address = words(a, 'address', false), uprn = words(a, 'property_number', false);
      if (uprn !== '' && !/^\d{1,14}$/.test(uprn)) throw new ToolProblem('"property_number" is digits only.');
      if (uprn === '' && address === '') throw new ToolProblem('Give the first line of the address, or the property number.');
      const ask = asking(c);
      const { nation } = await place(c, ask, pc);
      const f = facts(await register(c, 'EPC', { property: property(address, pc, nation), nation, sector: null, uprn: uprn === '' ? null : uprn }, ask), 'The energy certificate register', 'England and Wales');
      return { source: 'Energy certificate register', floor_area_m2: f['epc_total_floor_area_m2'] ?? 'not given', building_type: f['epc_property_type'] ?? 'not given', registered_on: f['epc_lodgement_date'] ?? 'not given', certificate_number: f['epc_rrn'] ?? 'not given' };
    },
  },
  {
    name: 'find_care_registration', title: 'Find a care registration', outside: true,
    description: 'The Care Quality Commission\'s entry for one place in England: its status, registered beds, services and activities. Free. Needs the first line of the address and the postcode. It gives no names and no rating.',
    input: { type: 'object', properties: PLACE, required: ['postcode', 'address'], additionalProperties: false },
    run: async (c, a) => {
      const pc = postcode(a), address = words(a, 'address', true);
      const ask = asking(c);
      const { nation, council } = await place(c, ask, pc);
      const f = facts(await register(c, 'CQC', { property: property(address, pc, nation), nation, sector: null, council, company_number: null }, ask), 'The Care Quality Commission', 'England');
      return { source: 'Care Quality Commission, Open Government Licence', location_id: f['cqc_location_id'], status: f['registration_status'] ?? 'not given', registered_on: f['registration_date'] ?? 'not given',
        registered_beds: f['beds_registered'] ?? 'not given', services: f['service_types'] ?? 'not given', activities: f['regulated_activities'] ?? 'not given', specialisms: f['specialisms'] ?? 'not given' };
    },
  },
  {
    name: 'check_services', title: 'Which outside services are on',
    description: 'Every outside service Cap Rebate uses, whether it is on, and how its last call went. It calls nothing. "On" means it can run, not that it was tested just now.',
    input: { type: 'object', properties: {}, additionalProperties: false },
    run: (c) => {
      staffOnly(c);
      return { services: servicesNow(c.app).map((s) => ({ name: s.name, does: s.does, on: s.on, last_call: s.last === null ? 'never from here' : `${s.last.at}: ${s.last.result}` })) };
    },
  },
] satisfies Tool[]);
