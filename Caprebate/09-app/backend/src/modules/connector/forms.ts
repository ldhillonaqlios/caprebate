/**
 * THE FORMS ON A SCREEN, READ AS A BROWSER READS THEM, AND WHO MAY PRESS THEIR BUTTON. Phase 168, 22 December 2026.
 *
 * A super admin's Claude makes a change by filling in the website's own form, so there is no second way to save anything:
 * the same code checks it, saves it and refuses it. This file finds the forms, says what each holds, and works out what a
 * browser would send with Claude's answers in it. A hidden field is never Claude's to set.
 *
 * WHO PRESSES THE BUTTON (`levelOf`):
 *   CHAT     an everyday change on the short list below: Claude may save it once the person says yes in the chat.
 *   CONFIRM  EVERYTHING ELSE, a form nobody has thought about yet included: only the person, on our own page.
 *   WEBSITE  not through Claude at all: a sign-off that is somebody's professional word, the person's own sign-in, keys.
 */
import { createHash } from 'node:crypto';
import type { ChangeLine } from '../../core/index.ts';
import { attr, plain } from './screens.ts';

const ID = '[A-Za-z0-9-]+';
export type Level = 'CHAT' | 'CONFIRM' | 'WEBSITE';

/** Saved inside the team only, and put right by saving again. None of these sends anything to a client. */
const CHAT: readonly RegExp[] = [
  new RegExp(`^/staff/tasks(/${ID}(/status)?)?$`),
  new RegExp(`^/staff/time-blocks(/${ID}/remove)?$`),
  new RegExp(`^/staff/leads(/${ID}(/(call|checks))?)?$`),
  new RegExp(`^/staff/claims/${ID}(/(notes|next-action))?$`),
  new RegExp(`^/staff/properties/${ID}(/notes)?$`),
  new RegExp(`^/staff/clients/${ID}/notes$`),
];

/** Not through Claude, and why. */
export const WEBSITE_ONLY: readonly (readonly [RegExp, string])[] = Object.freeze([
  [/^(?!\/staff\/)/, 'not a back-office form'],
  [/^\/staff\/survey\//, 'the surveyor\'s own figures, evidence and sign-off'],
  [new RegExp(`^/staff/claims/${ID}/(signoff|client-filing-confirmation)$`), 'the tax adviser\'s sign-off, or the client\'s own confirmation'],
  [/^\/staff\/legal\//, 'the data protection officer\'s approval'],
  [/^\/staff\/(settings|two-factor|me|welcome)(\/|$)/, 'the person\'s own sign-in and settings'],
  [/^\/staff\/(connect-claude|keys|connections)(\/|$)/, 'what Claude and other services may reach'],
  [/\.(csv|json|pdf)$/, 'a file to save'],
] as const);

export function levelOf(target: string): Level {
  const path = target.split(/[?#]/)[0] ?? '';
  if (WEBSITE_ONLY.some(([r]) => r.test(path))) return 'WEBSITE';
  return CHAT.some((r) => r.test(path)) ? 'CHAT' : 'CONFIRM';
}

export type Option = { readonly value: string; readonly label: string };
export type Field = {
  readonly name: string; readonly label: string; readonly kind: 'text' | 'choice' | 'choices' | 'tick';
  /** What it holds now, as it would be sent. */
  readonly now: readonly string[]; readonly options: readonly Option[]; readonly required: boolean;
  /** On the message form: only when it is sent by one of these. The page hides it otherwise. */
  readonly only?: readonly string[];
};
type Button = { readonly label: string; readonly name: string | null; readonly value: string; readonly only?: readonly string[] };
/** The message form's own choice of how to send, which shows and hides its other parts (`.only` in site.css). */
export const SEND_BY = 'via';
const MESSAGES = ['email', 'whatsapp', 'portal', 'team'];
export type PageForm = {
  /** The form's fingerprint: where it sends, what it holds now, and what it belongs to. */
  readonly mark: string; readonly target: string; readonly level: Level;
  readonly heading: string; readonly about: string; readonly buttons: readonly Button[]; readonly hidden: readonly (readonly [string, string])[]; readonly fields: readonly Field[];
};

const words = (html: string): string => plain(html.replace(/<(script|style|svg|template|form|select|textarea)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const has = (tag: string, name: string): boolean => new RegExp(`\\s${name}(?=[\\s=>/]|$)`, 'i').test(tag);
const get = (tag: string, name: string): string | null => { const v = attr(tag, name); return v === null ? null : plain(v); };

/** What the form is about: its row in a table, or else the nearest heading before it. */
function around(html: string, at: number): { heading: string; about: string } {
  const before = html.slice(0, at);
  const row = before.lastIndexOf('<tr');
  const about = row > before.lastIndexOf('</tr>') ? words(before.slice(row).replace(/<\/t[dh]>/gi, ', ')).replace(/(\s*,)+\s*$/, '').replace(/\s+,/g, ',') : '';
  // A heading counts only while the part of the page it belongs to is still open, so one row's folded part never names the next.
  let heading = '';
  const outer: string[] = [];
  for (const m of before.matchAll(/<(?:details|section|tr)\b[^>]*>|<\/(?:details|section|tr)>|<(h[1-6]|summary|legend)\b[^>]*>([\s\S]*?)<\/\1>|<div class="pnum"[^>]*>([\s\S]*?)<\/div>/gi)) {
    if (m[0].startsWith('</')) { heading = outer.pop() ?? heading; continue; }
    if (m[2] === undefined && m[3] === undefined) { outer.push(heading); continue; }
    const t = words(m[2] ?? m[3] ?? '');
    if (t !== '' && t !== 'Why?') heading = t;
  }
  return { heading, about };
}

type Control = { tag: string; kind: string; name: string; at: number; inner: string };

function readForm(html: string, page: string, open: string, inner: string, at: number): PageForm | null {
  if ((get(open, 'method') ?? 'get').toLowerCase() !== 'post') return null;
  const u = new URL(get(open, 'action') || page, 'http://localhost');
  if (u.origin !== 'http://localhost') return null;
  const target = `${u.pathname}${u.search}`;
  const clean = inner.replace(/<(datalist|template|script)\b[\s\S]*?<\/\1>/gi, (s) => ' '.repeat(s.length));
  const forId = new Map([...clean.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/gi)].flatMap((l) => { const f = get(l[1] ?? '', 'for'); return f === null ? [] : [[f, words(l[2] ?? '')] as const]; }));
  const labelFor = (c: Control): string => {
    const id = get(c.tag, 'id');
    const own = id === null ? undefined : forId.get(id);
    if (own !== undefined && own !== '') return own;
    const open0 = clean.lastIndexOf('<label', c.at);
    if (open0 >= 0 && open0 > clean.lastIndexOf('</label>', c.at)) {
      const t = words(clean.slice(open0, clean.indexOf('</label>', c.at)).replace(/<(select|textarea)\b[\s\S]*?<\/\1>/gi, ' '));
      if (t !== '') return t;
    }
    return get(c.tag, 'aria-label') ?? get(c.tag, 'placeholder') ?? c.name.replace(/_/g, ' ');
  };
  const controls: Control[] = [...clean.matchAll(/<input\b[^>]*>|<(select|textarea)\b([^>]*)>([\s\S]*?)<\/\1>/gi)].map((m) => {
    const tag = m[1] === undefined ? m[0] : `<${m[1]}${m[2] ?? ''}>`;
    return { tag, kind: m[1]?.toLowerCase() ?? (get(tag, 'type') ?? 'text').toLowerCase(), name: get(tag, 'name') ?? '', at: m.index, inner: m[3] ?? '' };
  }).filter((c) => c.name !== '' && !has(c.tag, 'disabled'));
  const byWay = controls.some((c) => c.kind === 'select' && get(c.tag, 'id') === SEND_BY);
  const only = (tag: string, at: number): { only?: readonly string[] } => {
    if (!byWay) return {};
    const ways = (cls: string): readonly string[] | null => { const w = /\bonly(?:-btn)?\b.*\bfor-([a-z]+)/.exec(cls)?.[1]; return w === undefined ? null : w === 'msg' ? MESSAGES : [w]; };
    const own = ways(get(tag, 'class') ?? '');
    if (own !== null) return { only: own };
    const open1: (readonly string[] | null)[] = [];
    for (const m of clean.slice(0, at).matchAll(/<div\b([^>]*)>|<\/div>/gi)) { if (m[1] === undefined) open1.pop(); else open1.push(ways(get(m[1], 'class') ?? '')); }
    const inside = open1.filter((w) => w !== null).at(-1);
    return inside === undefined ? {} : { only: inside };
  };
  const buttons: Button[] = [...clean.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)]
    .filter((b) => (get(b[1] ?? '', 'type') ?? 'submit').toLowerCase() === 'submit' && !has(b[1] ?? '', 'disabled') && !has(b[1] ?? '', 'formaction'))
    .map((b) => ({ label: words(b[2] ?? '') || get(b[1] ?? '', 'aria-label') || 'Save', name: get(b[1] ?? '', 'name'), value: get(b[1] ?? '', 'value') ?? '', ...only(b[1] ?? '', b.index) }));
  if (buttons.length === 0) return null;

  const hidden: [string, string][] = [];
  const fields: Field[] = [];
  // A file cannot be sent from a chat, and a password is never typed there.
  let closed = false;
  for (const c of controls) {
    const required = has(c.tag, 'required');
    if (c.kind === 'hidden') { hidden.push([c.name, get(c.tag, 'value') ?? '']); continue; }
    if (c.kind === 'file' || c.kind === 'password') { closed = true; continue; }
    if (['submit', 'button', 'reset', 'image'].includes(c.kind)) continue;
    if (c.kind === 'select') {
      const all = [...c.inner.matchAll(/<option\b([^>]*)>([^<]*)/gi)].filter((o) => !has(o[1] ?? '', 'disabled'))
        .map((o) => ({ value: get(o[1] ?? '', 'value') ?? words(o[2] ?? ''), label: words(o[2] ?? ''), on: has(o[1] ?? '', 'selected') }));
      const many = has(c.tag, 'multiple');
      const on = all.filter((o) => o.on);
      const now = many ? on : on.length > 0 ? on.slice(-1) : all.slice(0, 1);
      fields.push({ name: c.name, label: labelFor(c), kind: many ? 'choices' : 'choice', now: now.map((o) => o.value), options: all.map(({ value, label }) => ({ value, label })), required, ...only(c.tag, c.at) });
      continue;
    }
    if (c.kind === 'radio' || c.kind === 'checkbox') {
      const value = get(c.tag, 'value') ?? 'on';
      const said = labelFor(c); const bare = c.name.replace(/_/g, ' ');
      const o: Option = { value, label: said === bare ? value : said };
      const now = has(c.tag, 'checked') ? [o.value] : [];
      const i = fields.findIndex((f) => f.name === c.name);
      const prior = fields[i];
      if (prior === undefined) fields.push({ name: c.name, label: c.kind === 'radio' ? bare : said, kind: c.kind === 'radio' ? 'choice' : 'tick', now, options: [o], required, ...only(c.tag, c.at) });
      else fields[i] = { ...prior, kind: c.kind === 'radio' ? 'choice' : 'choices', label: bare, now: [...prior.now, ...now], options: [...prior.options, o] };
      continue;
    }
    fields.push({ name: c.name, label: labelFor(c), kind: 'text', now: [c.kind === 'textarea' ? plain(c.inner).replace(/^\r?\n/, '') : get(c.tag, 'value') ?? ''], options: [], required, ...only(c.tag, c.at) });
  }
  const { heading, about } = around(html, at);
  const mark = createHash('sha256').update(JSON.stringify([target, heading, about, buttons, hidden, fields])).digest('hex').slice(0, 20);
  return { mark, target, level: closed ? 'WEBSITE' : levelOf(target), heading, about, buttons, hidden, fields };
}

/** Every form on the screen that would change something. */
export function formsOn(html: string, page: string): PageForm[] {
  const start = html.search(/<main\b/i);
  const end = html.search(/<\/main>/i);
  const main = start < 0 ? html : html.slice(start, end < 0 ? undefined : end);
  return [...main.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)].flatMap((m) => {
    const f = readForm(main, page, ` ${m[1] ?? ''}`, m[2] ?? '', m.index);
    return f === null ? [] : [f];
  });
}
export const screenTitle = (html: string): string => words(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? '') || 'Cap Rebate';

/** What is wrong with Claude's answers, in words for Claude. */
export class FormProblem extends Error {}
const MOST_LETTERS = 20_000;

function answered(f: Field, given: unknown): readonly string[] {
  const no = (why: string): never => { throw new FormProblem(`"${f.name}": ${why}`); };
  if (f.kind === 'text') {
    if (typeof given !== 'string' && typeof given !== 'number') return no('give some words, a number or a date.');
    const t = String(given);
    return t.length > MOST_LETTERS ? no('that is too long.') : [t];
  }
  if (f.kind === 'tick' && typeof given === 'boolean') return given ? [f.options[0]?.value ?? 'on'] : [];
  const list = Array.isArray(given) ? given as unknown[] : [given];
  if (f.kind === 'choice' && list.length !== 1) return no('choose one.');
  const picked = list.map((g) => f.options.find((o) => o.value === String(g)) ?? f.options.find((o) => o.label.toLowerCase() === String(g).toLowerCase()) ?? no('that is not one of the choices.'));
  return picked.map((o) => o.value);
}

const shown = (f: Field, v: readonly string[]): string => {
  if (f.kind === 'text') return v[0] ?? '';
  if (f.kind === 'tick') return v.length === 0 ? 'No' : 'Yes';
  return v.map((x) => f.options.find((o) => o.value === x)?.label ?? x).join(', ');
};

export type Filled = { readonly body: string; readonly button: string; readonly lines: readonly ChangeLine[] };

/** What a browser would send with these answers typed in and that button pressed, and the same for a person to read. */
export function fillForm(f: PageForm, answers: Readonly<Record<string, unknown>>, button: string | undefined): Filled {
  const stranger = Object.keys(answers).find((k) => !f.fields.some((x) => x.name === k));
  if (stranger !== undefined) throw new FormProblem(`There is no "${stranger.slice(0, 60)}" to fill in on that form.`);
  const way = f.fields.find((x) => x.name === SEND_BY);
  const by = way === undefined ? '' : (Object.hasOwn(answers, SEND_BY) ? answered(way, answers[SEND_BY]) : way.now)[0] ?? '';
  const used = (x: { readonly only?: readonly string[] }): boolean => x.only === undefined || x.only.includes(by);
  const idle = f.fields.find((x) => Object.hasOwn(answers, x.name) && !used(x));
  if (idle !== undefined) throw new FormProblem(`"${idle.name}" is not used when "${SEND_BY}" is "${by}". It is for: ${(idle.only ?? []).join(', ')}.`);
  const buttons = f.buttons.filter(used);
  const pressed = button === undefined ? (buttons.length === 1 ? buttons[0] : undefined) : buttons.find((b) => b.label === button);
  if (pressed === undefined) throw new FormProblem(`Say which button${way === undefined ? '' : ` for "${SEND_BY}" as "${by}"`}: ${buttons.map((b) => `"${b.label}"`).join(', ')}.`);
  const send = new URLSearchParams(f.hidden.map(([k, v]) => [k, v]));
  const lines: ChangeLine[] = [];
  for (const x of f.fields) {
    const v = Object.hasOwn(answers, x.name) ? answered(x, answers[x.name]) : x.now;
    if (x.required && v.every((s) => s.trim() === '')) throw new FormProblem(`"${x.name}" is needed.`);
    for (const s of v) send.append(x.name, s);
    const from = shown(x, x.now); const to = shown(x, v);
    if (used(x) && (from !== '' || to !== '')) lines.push({ label: x.label.replace(/\s*\((required|optional)\)\s*$/i, ''), from, to, changed: from !== to });
  }
  if (pressed.name !== null) send.append(pressed.name, pressed.value);
  return { body: send.toString(), button: pressed.label, lines };
}
