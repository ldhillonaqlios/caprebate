/**
 * WHAT CLAUDE CAN LOOK UP. Phase 166, 22 December 2026.
 *
 * EACH TOOL ASKS THE SAME FUNCTION THE SCREEN ASKS, as the person, marked `through_claude` (src/core/authz.ts), so a record
 * is refused here exactly where it is refused there, and the view-only login's rules are asked as well.
 *
 * AND EACH ANSWER IS WRITTEN OUT FIELD BY FIELD. A view is never passed on whole, so a field added to a screen tomorrow
 * does not reach Claude until somebody adds it here. Left out on purpose although the person may read them: notes,
 * descriptions, reasons typed on a claim, what a property cost, and anything a client wrote to us.
 */
import { calendar, claimView, claimsList, leadsList, myWork, organisationView, readParams, search, tasksDueByToday, type TaskView } from '../crm/index.ts';
import { startOfLocalDay } from '../clients/index.ts';
import { localStamp, ukDate } from '../../shared/index.ts';
import { ToolProblem, type Tool, type ToolContext } from './mcp.ts';

/** The most rows one answer holds. The rest are counted, so Claude knows to ask for fewer. */
export const MOST_ROWS = 50;

type Args = Readonly<Record<string, unknown>>;
const text = (description: string): Record<string, unknown> => ({ type: 'string', maxLength: 100, description });

function str(args: Args, key: string): string | undefined {
  const v = args[key];
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || v.length > 100) throw new ToolProblem(`"${key}" is a few words of text.`);
  return v.trim();
}
function must(args: Args, key: string): string {
  const v = str(args, key);
  if (v === undefined) throw new ToolProblem(`"${key}" is needed.`);
  return v;
}
function day(args: Args, key: string): string | undefined {
  const v = str(args, key);
  if (v === undefined) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) !== v) throw new ToolProblem(`"${key}" is a date like 2026-12-31.`);
  return v;
}
const some = <T, R>(rows: readonly T[], of: (r: T) => R): { shown: R[]; total: number; note?: string } => ({
  shown: rows.slice(0, MOST_ROWS).map(of), total: rows.length,
  ...(rows.length > MOST_ROWS ? { note: `Only the first ${String(MOST_ROWS)} are shown.` } : {}),
});
const link = (c: ToolContext, path: string): string => `${c.origin}${path}`;
const now = (c: ToolContext): string => c.app.now();

/** The filters given, as the screen's own list reads them. One it does not know is said, never guessed at. */
function filters(list: 'CLAIMS' | 'LEADS', given: Readonly<Record<string, string | undefined>>): ReturnType<typeof readParams> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(given)) if (v !== undefined) q.set(k, v);
  return readParams(list, q);
}
/** A choice by its words or its key; a wrong one is answered with the real choices. */
function choice(choices: readonly { value: string; label: string }[] | undefined, v: string | undefined, what: string): string | undefined {
  if (v === undefined) return undefined;
  const same = (a: string): boolean => a.toLowerCase() === v.toLowerCase();
  const c = (choices ?? []).find((x) => same(x.value) || same(x.label));
  if (c === undefined) throw new ToolProblem(`There is no ${what} "${v}". The choices are: ${(choices ?? []).map((x) => x.label).join('; ')}.`);
  return c.value;
}

const task = (c: ToolContext, t: TaskView): Record<string, unknown> => ({
  what: t.title, status: t.status.label, owner: t.owner.label, due: t.due.label, overdue: t.due.overdue, priority: t.priority.label,
  about: t.about.map((a) => a.label), open: link(c, `/staff/tasks/${t.id}`),
});

/** An id from an earlier answer, or a claim's own reference. */
function claimId(c: ToolContext, given: string): string {
  const row = claimsList(c.app.db, c.actor, filters('CLAIMS', {}).params).rows.find((r) => r.id === given || r.claim_ref.toLowerCase() === given.toLowerCase());
  if (row === undefined) throw new ToolProblem('No claim you can see has that id or reference. Search for the client first.');
  return row.id;
}

export const TOOLS: readonly Tool[] = Object.freeze([
  {
    name: 'who_am_i', title: 'Who am I connected as',
    description: 'Which Cap Rebate login this Claude is connected as, and its role. Use it to check the connection works.',
    input: { type: 'object', properties: {}, additionalProperties: false },
    run: (c) => ({ connected_as: c.display_name, role: c.actor.role, access: c.screen === undefined ? 'read only' : 'read only, everything this login can open' }),
  },
  {
    name: 'search', title: 'Search',
    description: 'Finds clients, new enquiries, contacts, properties and claims by name, address, postcode or claim reference. Start here to get the id the other tools need.',
    input: { type: 'object', properties: { words: text('What to look for, at least 2 letters') }, required: ['words'], additionalProperties: false },
    run: (c, a) => {
      const r = search(c.app.db, c.actor, must(a, 'words'));
      return { ...some(r.hits, (x) => ({ kind: x.kind.toLowerCase(), name: x.label, detail: x.detail, id: x.href.split('/').pop() ?? '', open: link(c, x.href) })),
        ...(r.note === null ? {} : { note: r.note }) };
    },
  },
  {
    name: 'get_client', title: 'Look at one client',
    description: 'One client: who they are, their contacts, properties and claims. Needs the client id from search, list_claims or list_leads.',
    input: { type: 'object', properties: { client_id: text('The client id') }, required: ['client_id'], additionalProperties: false },
    run: (c, a) => {
      const o = organisationView(c.app.db, c.actor, must(a, 'client_id'));
      return {
        id: o.id, name: o.trading_name, legal_name: o.legal_name.display, company_number: o.company_number.display, sector: o.sector,
        status: o.client_status.label, do_not_contact: o.client_status.do_not_contact, owner: o.owner?.name ?? null, website: o.website,
        registered_address: o.registered_address, trading_address: o.trading_address,
        contacts: o.contacts === null ? null : some(o.contacts, (p) => ({ name: p.full_name, job_title: p.job_title, email: p.email, phone: p.phone,
          decision_maker: p.is_decision_maker.label, last_contact: p.last_contact, may_contact: p.consent.contact })),
        properties: some(o.properties, (p) => ({ id: p.id, name: p.label, postcode: p.postcode, country: p.jurisdiction, claims: p.claims })),
        claims: some(o.claims, (x) => ({ id: x.id, reference: x.claim_ref, property: x.property, stage: x.stage, next_action: x.next_action, next_action_due: x.next_action_due })),
        open: link(c, `/staff/clients/${o.id}`),
      };
    },
  },
  {
    name: 'list_claims', title: 'List claims',
    description: 'The claims and what stage each is at. Can be narrowed to one stage, or sorted by the next action due.',
    input: { type: 'object', properties: { stage: text('A stage by its name'), sort: { type: 'string', enum: ['company', 'next_action', 'age', 'priority'], description: 'The order' } }, additionalProperties: false },
    run: (c, a) => {
      const all = claimsList(c.app.db, c.actor, filters('CLAIMS', {}).params);
      const p = filters('CLAIMS', { stage: choice(all.choices['stage'], str(a, 'stage'), 'stage'), sort: str(a, 'sort') });
      const v = claimsList(c.app.db, c.actor, p.params, p.ignored);
      return { ...some(v.rows, (r) => ({ id: r.id, reference: r.claim_ref, client: r.client, client_id: r.business_id, property: r.property ?? null, stage: r.stage ?? null,
        owner: r.owner ?? null, next_action: r.next_action ?? null, next_action_due: r.next_action_due ?? null, opened: r.opened })), ...(v.said.length === 0 ? {} : { said: v.said }) };
    },
  },
  {
    name: 'get_claim', title: 'Look at one claim',
    description: 'One claim: its stage, next action, who it waits on, open tasks, and the documents we still need. Takes the claim id or its reference.',
    input: { type: 'object', properties: { claim: text('The claim id or reference') }, required: ['claim'], additionalProperties: false },
    run: (c, a) => {
      const v = claimView(c.app.db, c.actor, claimId(c, must(a, 'claim')), { now: now(c) });
      return {
        id: v.id, reference: v.claim_ref, client: v.client.name, client_id: v.client.business_id,
        ...(v.header === undefined ? {} : { property: v.header.property === null ? null : { name: v.header.property.label, postcode: v.header.property.postcode, town: v.header.property.town },
          stage: v.header.stage.label, owner: v.header.owner }),
        ...(v.overview === undefined ? {} : { kind: v.overview.workstream.label, priority: v.overview.priority.label, surveyor: v.overview.surveyor,
          expected_completion: v.overview.expected_completion === null ? null : ukDate(v.overview.expected_completion) }),
        ...(v.tasks === undefined ? {} : { next_action: v.tasks.next_action.sentence,
          ...(v.tasks.waiting === undefined ? {} : { waiting_on: v.tasks.waiting.who }),
          open_tasks: some(v.tasks.tasks.filter((t) => t.closed === null), (t) => task(c, t)) }),
        ...(v.documents.requests === undefined ? {} : { documents_asked_for: some(v.documents.requests, (r) => ({ what: r.type.label, state: r.state_words, due: r.due.label, overdue: r.due.overdue })) }),
        open: link(c, `/staff/claims/${v.id}`),
      };
    },
  },
  {
    name: 'list_leads', title: 'List leads',
    description: 'New business: each lead, where it came from, its status and its next action. Newest first.',
    input: { type: 'object', properties: { status: text('New, Contacted, Qualified, Nurture, Converted or Lost'), from: text('On or after this date, like 2026-12-31') }, additionalProperties: false },
    run: (c, a) => {
      const all = leadsList(c.app.db, c.actor, filters('LEADS', {}).params);
      const p = filters('LEADS', { status: choice(all.choices['status'], str(a, 'status'), 'status'), from: day(a, 'from') });
      return some(leadsList(c.app.db, c.actor, p.params, p.ignored).rows, (r) => ({ id: r.id, name: r.organisation, source: r.source, came_from: r.origin, date: r.lead_date, sector: r.sector,
        status: r.status.label, owner: r.owner, next_action: r.next_action, next_action_due: r.next_action_due, open: link(c, `/staff/leads/${r.id}`) }));
    },
  },
  {
    name: 'list_tasks', title: 'List tasks',
    description: 'Open tasks: "mine" is what this person owns or their team has waiting; "due" is every task they can see that is due today or late.',
    input: { type: 'object', properties: { which: { type: 'string', enum: ['mine', 'due'], description: 'Which tasks. Mine if left out.' } }, additionalProperties: false },
    run: (c, a) => {
      const which = str(a, 'which') ?? 'mine';
      if (which !== 'mine' && which !== 'due') throw new ToolProblem('"which" is mine or due.');
      return some(which === 'due' ? tasksDueByToday(c.app.db, c.actor, now(c)) : myWork(c.app.db, c.actor, now(c)).tasks, (t) => task(c, t));
    },
  },
  {
    name: 'list_calls', title: 'List booked calls',
    description: 'The calls booked for a week, who with and who is taking each, and the people who asked for a call and have no time yet.',
    input: { type: 'object', properties: { week_of: text('Any day in the week, like 2026-12-31. This week if left out.') }, additionalProperties: false },
    run: (c, a) => {
      const d = day(a, 'week_of');
      const v = calendar(c.app.db, c.actor, { view: 'week', date: d === undefined ? now(c) : startOfLocalDay(`${d}T12:00:00.000Z`), now: now(c) });
      const row = (b: (typeof v.scheduled)[number]): Record<string, unknown> =>
        ({ with: b.business_name, when: b.starts_at === null ? 'no time yet' : localStamp(b.starts_at), how: b.channel_label, taken_by: b.assigned_name });
      return { week_from: ukDate(v.from), booked: some(v.scheduled, row), waiting_for_a_time: some(v.awaiting, row) };
    },
  },
] satisfies Tool[]);
