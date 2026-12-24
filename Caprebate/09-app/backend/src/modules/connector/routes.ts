/**
 * THE CONNECTOR'S ADDRESSES. Phase 166, 22 December 2026.
 *
 *   /.well-known/oauth-protected-resource[/mcp]   public: what /mcp is and who signs people in for it
 *   /.well-known/oauth-authorization-server       public: where each step of the sign-in is
 *   /oauth/register                               Claude says who it is; nothing is kept
 *   /oauth/authorize                              the person, in their browser: sign in, then "Allow"
 *   /oauth/consent                                Allow or Cancel, pressed
 *   /oauth/token                                  Claude collects or renews its keys
 *   /mcp                                          Claude asks; its key is the only thing looked at, never a cookie
 *   /staff/connect-claude                         the person's own connection, and who may connect
 *   /staff/connect-claude/changes/<id>            one change Claude prepared, for the person to confirm or cancel
 *   /staff/connect-claude/documents/<id>          where Claude says some documents go, for the person to file (Phase 172)
 *
 * A browser's cookie opens the pages and never /mcp; Claude's key opens /mcp and never a page.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  JSON_HEADERS, PayloadTooLarge, allowConnection, authorise, can, connectorPeople, connectorPerson, changesToConfirm, clearOldChanges, clearOldFilings, cookie, disconnect, filingOf, filingsWaiting, findById, form, html, inContext,
  keysForCode, keysForRenewal, leaveOutFilingLine, mayConnect, nav, openConnections, piecesOf, rateLimit, readBody, redirect, setConnectionWrites, setCookie, setMayConnect, takeChange, toActor, waitingChange,
  type Actor, type Change, type ConnectorDeps, type StaffRequest, type WaitingChange, type WebRequest, type WebResult,
} from '../../core/index.ts';
import { ASKED_FIELDS, CLIENT_ID, SCOPE, backTo, readAsked, registration, resourceFile, resourceOf, signInFile } from './claude-sign-in.ts';
import { CHANGES_PATH, CHANGE_TOOLS, MOVED_ON, stillThere, type Saved } from './changes.ts';
import { SITE_JS_HEADERS } from '../../shared/index.ts';
import { earlyQuestionsFor, readUpload, receivableTypes } from '../claims/index.ts';
import { organisationList } from '../crm/index.ts';
import { FILING_PATH, FILING_TOOLS, fileLine, mayFile, placesOf } from './filing.ts';
import { filingPage, noFilingPage } from './filing-pages.ts';
import { FILING_JS } from './filing-script.ts';
import { answer } from './mcp.ts';
import { CONNECT_PATH, allowPage, confirmPage, connectClaudePage, goBackPage, notConnectedPage } from './pages.ts';
import { OUTSIDE_TOOLS } from './outside.ts';
import { SCREEN_TOOLS, type Screen } from './screens.ts';
import { TOOLS } from './tools.ts';

/** The most one person's Claude may ask in a quarter of an hour. */
export const ASKS_PER_WINDOW = 300;
/** Holds the request to connect while the person signs in. Ten minutes; cleared when it is used. */
const RETURN_COOKIE = 'cb_connect';
const RETURN_SECONDS = 600;

const originOf = (publicOrigin: string | undefined): string => (publicOrigin ?? 'http://localhost:8103').replace(/\/+$/, '');

function json(res: ServerResponse, status: number, body: Record<string, unknown> | undefined, more: Record<string, string> = {}): 'handled' {
  res.writeHead(status, { ...JSON_HEADERS, ...more });
  res.end(body === undefined ? '' : JSON.stringify(body));
  return 'handled';
}

async function jsonBody(req: IncomingMessage, max: number): Promise<unknown> {
  const raw = await readBody(req, max);
  try { return JSON.parse(raw.toString('utf8')) as unknown; } catch { return undefined; }
}

const deps = (w: { d: { app: WebRequest['d']['app'] } }): ConnectorDeps => ({ db: w.d.app.db, audit: w.d.app.audit, now: w.d.app.now });

/** Where a person who was sent to sign in goes next: back to the request to connect, once, if that is why they came. */
export function connectReturn(req: IncomingMessage, res: ServerResponse): string | undefined {
  const q = cookie(req, RETURN_COOKIE);
  if (q === undefined || q === '') return undefined;
  setCookie(res, RETURN_COOKIE, '', 0);
  return `/oauth/authorize?${new URLSearchParams(q).toString()}`;
}

/** The back office, lent by the start-up wiring (src/app/router.ts) because its screens are above this module. */
export type BackOffice = {
  readonly screen: (actor: Actor, address: string) => Promise<Screen>;
  /** Sends a filled form to the back office as this person: the answer comes back, or, given `res`, goes to their browser. */
  readonly save: (actor: Actor, c: Change, res?: ServerResponse) => Promise<Saved>;
};

/** One line for a change made or not: the screen and the form's address, never what was typed. */
function noteChange(c: ConnectorDeps, who: Actor, w: WaitingChange, kind: 'CLAUDE_CHANGE_MADE' | 'CLAUDE_CHANGE_CANCELLED', ok: boolean): void {
  c.audit.append({ at: c.now(), kind, outcome: ok ? 'ALLOWED' : 'REFUSED', actor_id: who.id, actor_role: who.role, object_type: 'connector_grant', object_id: w.grant_id,
    detail: { screen: w.change.page.split('?')[0] ?? '', form: w.change.target.split('?')[0] ?? '', said_yes: w.level === 'CHAT' ? 'in Claude' : 'on the Confirm page' } });
}

/** The Confirm page, and its two buttons. Only the person whose Claude prepared it, signed in, while it still waits. */
async function changeRoutes(w: WebRequest, back: BackOffice): Promise<WebResult | undefined> {
  const m = /^\/staff\/connect-claude\/changes\/([a-f0-9-]{36})(\/confirm|\/cancel)?$/.exec(w.path);
  if (m === null || (m[2] === undefined ? w.method !== 'GET' : w.method !== 'POST')) return undefined;
  const { d, res, actor } = w;
  if (actor === undefined) { redirect(res, '/login'); return 'handled'; }
  const c = deps(w);
  const gone = (status: number, why: string): Promise<WebResult> => inContext(d, w.path, async () => { html(res, status, confirmPage(nav(actor), null, why)); return 'handled'; });
  const it = waitingChange(c, actor.id, m[1] ?? '');
  if (it === undefined) return gone(404, 'It was made, cancelled or ran out of time. A change waits half an hour. Ask Claude to prepare it again.');
  if (m[2] === undefined) return inContext(d, w.path, async () => { html(res, 200, confirmPage(nav(actor), it)); return 'handled'; });
  if (m[2] === '/cancel') {
    if (takeChange(c, it.id)) noteChange(c, actor, it, 'CLAUDE_CHANGE_CANCELLED', true);
    redirect(res, `${CONNECT_PATH}?done=cancelled`); return 'handled';
  }
  if (!await stillThere((at) => back.screen(actor, at), it.change)) { takeChange(c, it.id); return gone(409, MOVED_ON); }
  if (!takeChange(c, it.id)) return gone(404, 'It has been made or cancelled already.');
  // The website answers the person's browser itself, as if they had pressed the button on the screen. So a new temporary
  // password is shown to them and never to Claude.
  let ok = false;
  try { ok = (await back.save(actor, it.change, res)).status < 400; } finally { noteChange(c, actor, it, 'CLAUDE_CHANGE_MADE', ok); }
  return 'handled';
}

export async function connectorRoutes(w: WebRequest, back: BackOffice): Promise<WebResult | undefined> {
  const { d, req, res, url, path, method, actor } = w;
  if (path.startsWith(`${CHANGES_PATH}/`)) return changeRoutes(w, back);
  // The filing page's one script. It names nobody and nothing, so it needs no sign-in.
  if (path === '/assets/claude-documents.js' && method === 'GET') { res.writeHead(200, SITE_JS_HEADERS); res.end(FILING_JS); return 'handled'; }
  if (!/^\/(mcp|oauth\/|\.well-known\/oauth-)/.test(path)) return undefined;
  const origin = originOf(d.publicOrigin);
  const c = deps(w);

  if (method === 'GET' && (path === '/.well-known/oauth-protected-resource' || path === '/.well-known/oauth-protected-resource/mcp')) return json(res, 200, resourceFile(origin));
  if (method === 'GET' && path === '/.well-known/oauth-authorization-server') return json(res, 200, signInFile(origin));

  if (path === '/oauth/register' && method === 'POST') {
    const body = await jsonBody(req, 16 * 1024);
    const made = typeof body === 'object' && body !== null ? registration(body as Record<string, unknown>) : null;
    return made === null ? json(res, 400, { error: 'invalid_redirect_uri', error_description: 'Only Claude can connect to Cap Rebate.' }) : json(res, 201, made);
  }

  if (path === '/oauth/token' && method === 'POST') {
    const f = new URLSearchParams((await readBody(req, 16 * 1024)).toString('utf8'));
    const refuse = (error: string): 'handled' => json(res, 400, { error });
    if (f.get('client_id') !== CLIENT_ID) return refuse('invalid_client');
    if (f.has('resource') && f.get('resource') !== resourceOf(origin)) return refuse('invalid_target');
    const kind = f.get('grant_type');
    if (kind !== 'authorization_code' && kind !== 'refresh_token') return refuse('unsupported_grant_type');
    const pair = kind === 'authorization_code'
      ? keysForCode(c, f.get('code') ?? '', f.get('code_verifier') ?? '', f.get('redirect_uri') ?? '')
      : keysForRenewal(c, f.get('refresh_token') ?? '');
    if (pair === null) return refuse('invalid_grant');
    return json(res, 200, { access_token: pair.access, token_type: 'Bearer', expires_in: pair.access_seconds, refresh_token: pair.renew, scope: SCOPE });
  }

  if (path === '/mcp') {
    const header = req.headers['authorization'];
    const key = typeof header === 'string' ? /^Bearer ([A-Za-z0-9_-]{20,200})$/i.exec(header)?.[1] : undefined;
    const who = connectorPerson(c, key);
    if (who === undefined) {
      const found = `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"${header === undefined ? '' : ', error="invalid_token"'}`;
      return json(res, 401, { error: header === undefined ? 'unauthorized' : 'invalid_token' }, { 'www-authenticate': found });
    }
    // No stream to open and no session to close: a question is asked with POST.
    if (method !== 'POST') return json(res, 405, { error: 'method_not_allowed' }, { allow: 'POST' });
    if (!rateLimit(d.app.deps, `connector:${who.user.id}`, ASKS_PER_WINDOW)) return json(res, 429, { error: 'too many questions; try again in a quarter of an hour' }, { 'retry-after': '900' });
    let message: unknown;
    try { message = await jsonBody(req, 256 * 1024); } catch (e) { if (e instanceof PayloadTooLarge) return json(res, 413, { error: 'too large' }); throw e; }
    const person: Actor = { ...toActor(who.user), through_claude: true };
    const a = await answer({ app: d.app, origin, actor: person, display_name: who.user.display_name, filing: { person: toActor(who.user), grant_id: who.grant_id, deps: c },
      ...(who.reads_all ? { screen: (address: string) => back.screen(toActor(who.user), address),
        changing: { on: who.writes, user_id: who.user.id, grant_id: who.grant_id, deps: c, save: (x: Change) => back.save(toActor(who.user), x), made: (x: WaitingChange, ok: boolean) => noteChange(c, person, x, 'CLAUDE_CHANGE_MADE', ok) } } : {}),
    }, who.reads_all ? [...TOOLS, ...OUTSIDE_TOOLS, ...FILING_TOOLS, ...SCREEN_TOOLS, ...CHANGE_TOOLS] : [...TOOLS, ...OUTSIDE_TOOLS, ...FILING_TOOLS], message, (h) => {
      c.audit.append({ at: c.now(), kind: 'CLAUDE_ASKED', outcome: h.outcome, actor_id: person.id, actor_role: person.role,
        object_type: 'connector_grant', object_id: who.grant_id, detail: { tool: h.tool, ...(h.address === undefined ? {} : { screen: h.address }) } });
    });
    return json(res, a.status, a.body);
  }

  const asking = path === '/oauth/authorize' && method === 'GET';
  const answering = path === '/oauth/consent' && method === 'POST';
  if (!asking && !answering) return json(res, 404, { error: 'not found' });

  const q = asking ? url.searchParams : await form(req);
  return inContext(d, path, async (): Promise<WebResult> => {
    const say = (status: number, why: string): 'handled' => { html(res, status, notConnectedPage(nav(actor), why)); return 'handled'; };
    const r = readAsked(origin, q);
    if (r.kind === 'NOT_CLAUDE') return say(400, 'Only Claude can connect to Cap Rebate. Go back to Claude and press Connect again.');
    if (actor === undefined) {
      if (answering) return say(401, 'You were signed out. Go back to Claude and press Connect again.');
      // Sign in as always, second step included, and come back here (connectReturn).
      const keep = new URLSearchParams(ASKED_FIELDS.flatMap((k) => (q.has(k) ? [[k, q.get(k) ?? '']] : []))).toString();
      if (encodeURIComponent(keep).length > 3500) return say(400, 'That link is too long to use. Go back to Claude and press Connect again.');
      setCookie(res, RETURN_COOKIE, keep, RETURN_SECONDS);
      redirect(res, '/login'); return 'handled';
    }
    if (r.kind === 'BACK') { redirect(res, r.to); return 'handled'; }
    if (!mayConnect(c, actor.id)) return say(403, 'Claude is not switched on for your login. Ask the person who runs your logins to switch it on, then press Connect in Claude again.');
    if (asking) {
      const fields = ASKED_FIELDS.flatMap((k) => (q.has(k) ? [[k, q.get(k) ?? ''] as const] : []));
      html(res, 200, allowPage(nav(actor), findById(c.db, actor.id)?.display_name ?? '', fields, new URL(r.asked.redirect_uri).hostname, actor.super_admin === true));
      return 'handled';
    }
    const yes = q.get('answer') === 'allow';
    const to = backTo(origin, r.asked, yes ? { code: allowConnection(c, actor, r.asked.challenge, r.asked.redirect_uri) } : { error: 'access_denied' });
    /* NOT A REDIRECT. Our pages say a form may be sent only to us (form-action 'self'), and a browser holds a form's
       redirects to that too, so it would stop here. The page sends the browser on, which is a new visit, not the form's. */
    res.setHeader('refresh', `0;url=${to}`);
    html(res, 200, goBackPage(nav(actor), to, yes));
    return 'handled';
  });
}

/**
 * THE FILING PAGE, AND ONE FILE FOR ONE LINE OF IT (Phase 172). Only the person whose Claude made the list, signed in, while
 * it waits. The page's script asks for JSON; a browser without it is sent back to the page.
 */
async function filingRoutes(w: StaffRequest, c: ConnectorDeps): Promise<WebResult | undefined> {
  const { d, req, res, url, method, actor } = w;
  const m = /^\/staff\/connect-claude\/documents\/([a-f0-9-]{36})(?:\/(\d{1,2})(\/leave-out)?)?$/.exec(w.path);
  if (m === null || method !== (m[2] === undefined ? 'GET' : 'POST')) return undefined;
  const scripted = req.headers['accept'] === 'application/json';
  const f = mayFile(actor) ? filingOf(c, actor.id, m[1] ?? '') : undefined;
  if (f === undefined) {
    if (scripted) return json(res, 404, { ok: false, why: 'This list has run out of time. Ask Claude to make it again.' });
    html(res, 404, noFilingPage(w.nav(actor))); return 'handled';
  }
  const here = `${FILING_PATH}/${f.id}`;
  if (m[2] === undefined) {
    const extra = url.searchParams.get('client');
    const wanted = [...new Set([...f.lines.map((l) => l.line.client_id), extra])].filter((x): x is string => x !== null && x !== '');
    const clients = wanted.map((x) => placesOf(d.app, actor, x)).filter((x) => x !== null);
    const types = receivableTypes(d.app.db);
    html(res, 200, filingPage(w.nav(actor), { filing: f, clients, types, questions: (id) => earlyQuestionsFor(actor, id, types),
      others: organisationList(d.app.db, actor, 2000).filter((o) => !clients.some((x) => x.id === o.id)).map((o) => ({ id: o.id, name: o.trading_name })),
      added: extra === null ? null : clients.find((x) => x.id === extra)?.name ?? null, done: url.searchParams.get('done') }));
    return 'handled';
  }
  const n = Number(m[2]);
  if (m[3] !== undefined) {
    const gone = leaveOutFilingLine(c, f.id, n);
    if (gone) c.audit.append({ at: c.now(), kind: 'CLAUDE_FILING_LEFT_OUT', outcome: 'ALLOWED', actor_id: actor.id, actor_role: actor.role, object_type: 'connector_grant', object_id: f.grant_id, detail: { line: n } });
    redirect(res, gone ? `${here}?done=left` : here); return 'handled';
  }
  const up = await readUpload(req, w.body, piecesOf(d.app, d.store, actor));
  // The script gives the name itself, because a file sent in pieces arrives without one.
  const r = up.ok ? await fileLine(d, c, actor, f, n, { ...up, filename: (up.fields['file_name'] ?? '') === '' ? up.filename : up.fields['file_name'] ?? '' }) : up;
  if (scripted) return json(res, r.ok ? 200 : 422, r);
  if (!r.ok) return w.problem(res, actor, 'Not filed', r.why, here);
  redirect(res, `${here}?done=filed`); return 'handled';
}

/** "Connect Claude" in the back office. */
export async function connectClaudeRoutes(w: StaffRequest): Promise<WebResult | undefined> {
  const { d, req, res, url, path, method, actor, nav: header, problem } = w;
  if (path !== CONNECT_PATH && !path.startsWith(`${CONNECT_PATH}/`)) return undefined;
  const c = deps(w);
  if (path.startsWith(`${FILING_PATH}/`)) return filingRoutes(w, c);
  /* Who may switch it on for others is whoever runs the logins: the same permission as changing a login. */
  const runsLogins = can(actor, 'user.update', { type: 'user', id: actor.id, role: actor.role });

  if (path === '/staff/connect-claude' && method === 'GET') {
    clearOldChanges(c);
    clearOldFilings(c);
    html(res, 200, connectClaudePage(header(actor), {
      address: resourceOf(originOf(d.publicOrigin)), allowed: mayConnect(c, actor.id), everything: actor.super_admin === true, mine: openConnections(c, actor.id), waiting: changesToConfirm(c, actor.id), filings: filingsWaiting(c, actor.id), may_file: mayFile(actor),
      people: runsLogins ? connectorPeople(c) : null, done: url.searchParams.get('done'),
    }));
    return 'handled';
  }
  if (path === '/staff/connect-claude/disconnect' && method === 'POST') {
    const ok = disconnect(c, actor, (await w.form(req)).get('connection') ?? '');
    redirect(res, ok ? `${CONNECT_PATH}?done=ended` : CONNECT_PATH); return 'handled';
  }
  if (path === '/staff/connect-claude/writes' && method === 'POST') {
    const f = await w.form(req);
    const to = f.get('to');
    const ok = (to === 'on' || to === 'off') && setConnectionWrites(c, actor, f.get('connection') ?? '', to === 'on');
    redirect(res, ok ? `${CONNECT_PATH}?done=writes-${String(to)}` : CONNECT_PATH); return 'handled';
  }
  if (path === '/staff/connect-claude/people' && method === 'POST') {
    const f = await w.form(req);
    const target = findById(c.db, f.get('person') ?? '');
    authorise(actor, 'user.update', { type: 'user', id: target?.id ?? 'none', role: target?.role ?? 'CLIENT' });
    const to = f.get('to');
    if (target === undefined || target.disabled || target.role === 'CLIENT' || (to !== 'on' && to !== 'off')) {
      return problem(res, actor, 'Nothing was changed', 'Claude can only be switched on for a member of staff who can sign in.', CONNECT_PATH);
    }
    setMayConnect(c, actor, target.id, to === 'on');
    redirect(res, `${CONNECT_PATH}?done=${to}`); return 'handled';
  }
  return undefined;
}
