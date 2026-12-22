/**
 * A SUPER ADMIN'S CLAUDE OPENS THE BACK OFFICE'S OWN SCREENS. Phase 167, 22 December 2026 (Lakhbir: "super admin should be
 * able to read everything").
 *
 * The screen is drawn by the same code, for the same person, with the same permissions, and handed over as words. So
 * nothing is worked out twice, and a figure Claude reads is the figure the person sees.
 *
 * ONLY THE ADDRESSES BELOW, and only to look (GET). A new screen is not here until somebody adds it: the test in
 * test/connector/claude-reads-all.test.ts follows every link in the back office and fails on one in neither list.
 */
import { ToolProblem, type Tool } from './mcp.ts';

/** Draws one screen as this person. The start-up wiring lends it, because the screens are above this module. */
export type Screen = { readonly status: number; readonly body: string };

const ID = '[A-Za-z0-9-]+';
type Place = { readonly address: string; readonly title: string };

/** Where to start. Every other address is found as a link on one of these. */
export const START_SCREENS: readonly Place[] = Object.freeze([
  { address: '/staff?view=sales', title: 'Home for Sales. Also view=accounting, view=surveying, view=admin' },
  { address: '/staff/clients', title: 'Every client' },
  { address: '/staff/claims', title: 'Every claim' },
  { address: '/staff/pipeline', title: 'Claims by stage' },
  { address: '/staff/next-actions', title: 'Claims with no next step' },
  { address: '/staff/leads', title: 'Leads' },
  { address: '/staff/enquiries', title: 'Enquiries from the website' },
  { address: '/staff/assessments', title: 'Filled assessments, with their estimates' },
  { address: '/staff/tasks?view=all', title: 'Every open task' },
  { address: '/staff/calendar?view=week', title: 'Calls booked. Add date=2026-12-31 for another week' },
  { address: '/staff/replies', title: 'Emails from clients waiting to be filed' },
  { address: '/staff/whatsapp', title: 'WhatsApp messages' },
  { address: '/staff/documents', title: 'Documents' },
  { address: '/staff/survey', title: 'Survey jobs' },
  { address: '/staff/finance', title: 'Invoices, and what is owed' },
  { address: '/staff/introducers', title: 'Introducers' },
  { address: '/staff/introducer-rewards', title: 'What introducers are owed' },
  { address: '/staff/reports', title: 'Reports' },
  { address: '/staff/compliance', title: 'The compliance registers' },
  { address: '/staff/audit', title: 'The audit log' },
  { address: '/staff/users', title: 'Users and roles' },
  { address: '/staff/admin-settings', title: 'Settings' },
  { address: '/staff/rules', title: 'The tax rules in use' },
  { address: '/staff/connections', title: 'Outside services, on or off' },
  { address: '/staff/help', title: 'Help' },
]);

const OPENS: readonly RegExp[] = [
  /^\/staff$/,
  /^\/staff\/(admin|admin-settings|admin\/roles|assessments|audit|automation|calendar|claims|clients|connections|document-types|documents|email-addresses|enquiries|finance|help|introducer-rewards|introducers|leads|legal|next-actions|pipeline|replies|reports|rules|search|settings|survey|tasks|templates|users|whatsapp)$/,
  /^\/staff\/compliance(\/(aml|breaches|complaints|identity|retention|rights))?$/,
  new RegExp(`^/staff/(assessments|automation|calendar|claims|clients|contacts|documents|finance|introducers|leads|properties|survey|tasks|templates)/${ID}$`),
  new RegExp(`^/staff/clients/${ID}/(claims/${ID}|email|files|whatsapp)$`),
  new RegExp(`^/staff/leads/${ID}/email$`),
  new RegExp(`^/staff/survey/${ID}/pack(/version/\\d{1,6}(/report)?)?$`),
];

/** Left out on purpose, and why. The test reads this list too. */
export const LEFT_OUT: readonly (readonly [RegExp, string])[] = Object.freeze([
  [/\.(json|csv|pdf)$/, 'the same facts as a screen, as a file'],
  [/^\/staff\/(dev-outbox|keys|two-factor)(\/|$)/, 'sign-in codes and keys'],
  [/\/download$/, 'the original file of a document'],
  [/^\/staff\/(connect-claude|connections\/import|dashboard)$/, 'a way to change something, or an old address that sends you on'],
  [/^\/staff\/admin\/roles\/new$/, 'an empty form'],
] as const);

export const opensForClaude = (path: string): boolean => OPENS.some((r) => r.test(path)) && !LEFT_OUT.some(([r]) => r.test(path));

/** The most letters in one answer. A longer screen comes in parts. */
export const PART = 30_000;

const NAMED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', pound: '£', middot: '·', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', hellip: '…', times: '×' };
export const plain = (s: string): string => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
  if (!e.startsWith('#')) return NAMED[e.toLowerCase()] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
export const attr = (tag: string, name: string): string | null => new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag)?.[1] ?? null;

/**
 * A page as words: its main part, with each link's address kept so the next screen can be opened. What a form's boxes hold
 * is kept, because some facts are only shown there. A hidden box and a password box never are: they hold our form keys.
 */
export function screenWords(html: string): string {
  const main = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(html)?.[1] ?? /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? '';
  return plain(main
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|svg|template|button)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<select\b[\s\S]*?<\/select>/gi, (s) => {
      const chosen = [...s.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].filter((o) => /\sselected\b/i.test(o[1] ?? '')).map((o) => (o[2] ?? '').trim());
      return chosen.length === 0 ? ' ' : ` [${chosen.join(', ')}] `;
    })
    .replace(/<textarea\b[^>]*>([\s\S]*?)<\/textarea>/gi, (_a, t: string) => (t.trim() === '' ? ' ' : ` [${t.trim()}] `))
    .replace(/<input\b[^>]*>/gi, (t) => {
      const type = (attr(t, 'type') ?? 'text').toLowerCase();
      if (type === 'checkbox' || type === 'radio') return /\schecked\b/i.test(t) ? ' [ticked] ' : ' [not ticked] ';
      const v = attr(t, 'value');
      return ['hidden', 'password', 'submit', 'file', 'button', 'image'].includes(type) || v === null || v === '' ? ' ' : ` [${v}] `;
    })
    .replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_a, tag: string, words: string) => {
      const to = attr(` ${tag}`, 'href');
      return to !== null && to.startsWith('/staff') && opensForClaude(plain(to).split(/[?#]/)[0] ?? '') ? `${words} (${to.split('#')[0] ?? ''})` : words;
    })
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<(br|hr|\/?p|\/?div|\/?tr|\/?h[1-6]|\/?ul|\/?ol|\/?section|\/?summary|\/?details|\/?dl|\/?dt|\/?dd|\/?table|\/?form|\/?label|\/?article)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' '))
    .replace(/[ \t\r\f\v]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
}

/** What was asked for, if it is an address that may be opened. */
export function screenAddress(origin: string, given: unknown): string {
  const no = new ToolProblem('That is not a screen Claude can open. Use list_screens, or an address given in brackets on a screen.');
  if (typeof given !== 'string' || given.length > 400) throw no;
  let u: URL;
  try { u = new URL(given, origin); } catch { throw no; }
  if (u.origin !== new URL(origin).origin || !opensForClaude(u.pathname)) throw no;
  return `${u.pathname}${u.search}`;
}

export const SCREEN_TOOLS: readonly Tool[] = Object.freeze([
  {
    name: 'list_screens', title: 'List the screens',
    description: 'The main back-office screens and their addresses, for open_screen. Every other screen is found as a link on one of these.',
    input: { type: 'object', properties: {}, additionalProperties: false },
    run: () => ({ screens: START_SCREENS }),
  },
  {
    name: 'open_screen', title: 'Open a screen',
    description: 'Reads any back-office screen as words: claim values, estimates, fees, invoices, notes, messages, survey figures, compliance registers and the audit log. '
      + 'Links are shown with their address in brackets, to open next. For one client or claim, open the address search gives. It changes nothing. A long screen comes in parts.',
    input: { type: 'object', properties: {
      address: { type: 'string', maxLength: 400, description: 'An address like /staff/finance' },
      part: { type: 'integer', minimum: 1, description: 'Which part of a long screen. The first if left out.' },
    }, required: ['address'], additionalProperties: false },
    run: async (c, a) => {
      const address = screenAddress(c.origin, a['address']);
      const part = a['part'] ?? 1;
      if (typeof part !== 'number' || !Number.isInteger(part) || part < 1) throw new ToolProblem('"part" is a whole number from 1.');
      const s = c.screen === undefined ? undefined : await c.screen(address);
      if (s === undefined || s.status !== 200) throw new ToolProblem('Nothing to show. It is not there, or this login cannot see it.');
      const words = screenWords(s.body);
      const parts = Math.max(1, Math.ceil(words.length / PART));
      if (part > parts) throw new ToolProblem(`That screen has ${String(parts)} part${parts === 1 ? '' : 's'}.`);
      return { address, part, parts, words: words.slice((part - 1) * PART, part * PART) };
    },
  },
] satisfies Tool[]);
