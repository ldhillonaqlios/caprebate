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
 *
 * A browser's cookie opens the pages and never /mcp; Claude's key opens /mcp and never a page.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  JSON_HEADERS, PayloadTooLarge, allowConnection, authorise, can, connectorPeople, connectorPerson, cookie, disconnect, findById, form, html, inContext,
  keysForCode, keysForRenewal, mayConnect, nav, openConnections, rateLimit, readBody, redirect, setCookie, setMayConnect, toActor,
  type Actor, type ConnectorDeps, type StaffRequest, type WebRequest, type WebResult,
} from '../../core/index.ts';
import { ASKED_FIELDS, CLIENT_ID, SCOPE, backTo, readAsked, registration, resourceFile, resourceOf, signInFile } from './claude-sign-in.ts';
import { answer } from './mcp.ts';
import { CONNECT_PATH, allowPage, connectClaudePage, goBackPage, notConnectedPage } from './pages.ts';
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

/** `screen` draws one back-office screen as a person (src/app/router.ts); only a super admin's full connection is lent it. */
export async function connectorRoutes(w: WebRequest, screen: (actor: Actor, address: string) => Promise<Screen>): Promise<WebResult | undefined> {
  const { d, req, res, url, path, method, actor } = w;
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
    const a = await answer({ app: d.app, origin, actor: person, display_name: who.user.display_name,
      ...(who.reads_all ? { screen: (address: string) => screen(toActor(who.user), address) } : {}) }, who.reads_all ? [...TOOLS, ...SCREEN_TOOLS] : TOOLS, message, (h) => {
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

/** "Connect Claude" in the back office. */
export async function connectClaudeRoutes(w: StaffRequest): Promise<WebResult | undefined> {
  const { d, req, res, url, path, method, actor, nav: header, problem } = w;
  if (path !== CONNECT_PATH && !path.startsWith(`${CONNECT_PATH}/`)) return undefined;
  const c = deps(w);
  /* Who may switch it on for others is whoever runs the logins: the same permission as changing a login. */
  const runsLogins = can(actor, 'user.update', { type: 'user', id: actor.id, role: actor.role });

  if (path === '/staff/connect-claude' && method === 'GET') {
    html(res, 200, connectClaudePage(header(actor), {
      address: resourceOf(originOf(d.publicOrigin)), allowed: mayConnect(c, actor.id), everything: actor.super_admin === true, mine: openConnections(c, actor.id),
      people: runsLogins ? connectorPeople(c) : null, done: url.searchParams.get('done'),
    }));
    return 'handled';
  }
  if (path === '/staff/connect-claude/disconnect' && method === 'POST') {
    const ok = disconnect(c, actor, (await w.form(req)).get('connection') ?? '');
    redirect(res, ok ? `${CONNECT_PATH}?done=ended` : CONNECT_PATH); return 'handled';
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
