/**
 * THE RULES OF CLAUDE'S SIGN-IN, with no page and no database. Phase 166, 22 December 2026.
 *
 * Claude connects the standard way (OAuth 2.1, as claude.com/docs/connectors/building/authentication says, read that
 * day): it finds our sign-in from two public files, registers, sends the person here, and collects its keys with a code
 * and the secret half of a challenge (PKCE).
 *
 * ONLY CLAUDE CAN CONNECT. What makes an app Claude is where the person is sent back to, so the return addresses below
 * are the whole list, matched exactly. Registering gives every caller the same public name, CLIENT_ID, and stores
 * nothing: a registration for any other address is refused, so there is nothing to fill up and nobody to impersonate.
 * Claude Code on a computer returns to that computer, an address any program there can listen on, so it is not here.
 */
export const CLAUDE_RETURNS: readonly string[] = Object.freeze([
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
]);
export const CLIENT_ID = 'claude';
export const SCOPE = 'caprebate.read';
const SCOPES: readonly string[] = [SCOPE, 'offline_access'];

export const resourceOf = (origin: string): string => `${origin}/mcp`;

/** /.well-known/oauth-protected-resource: what the address is, and who signs people in for it. */
export function resourceFile(origin: string): Record<string, unknown> {
  return { resource: resourceOf(origin), authorization_servers: [origin], scopes_supported: SCOPES, bearer_methods_supported: ['header'], resource_name: 'Cap Rebate' };
}

/** /.well-known/oauth-authorization-server: where each step is. */
export function signInFile(origin: string): Record<string, unknown> {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: SCOPES,
    authorization_response_iss_parameter_supported: true,
  };
}

/** A registration: Claude's name, or null for anything that is not Claude. */
export function registration(body: Readonly<Record<string, unknown>>): Record<string, unknown> | null {
  const uris = body['redirect_uris'];
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10) return null;
  if (!uris.every((u) => typeof u === 'string' && CLAUDE_RETURNS.includes(u))) return null;
  return {
    client_id: CLIENT_ID, client_name: 'Claude', redirect_uris: uris, token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPES.join(' '),
  };
}

export type Asked = { readonly redirect_uri: string; readonly state: string; readonly challenge: string };
export type AskedAnswer =
  | { readonly kind: 'OK'; readonly asked: Asked }
  /** Not Claude, or a broken link: say so here and send nobody anywhere. */
  | { readonly kind: 'NOT_CLAUDE' }
  /** Claude, asking wrongly: Claude is told, at its own address. */
  | { readonly kind: 'BACK'; readonly to: string };

/** One value, or null when it is missing or given twice. */
const one = (q: URLSearchParams, k: string): string | null => { const v = q.getAll(k); return v.length === 1 ? v[0] ?? null : null; };

/** The fields of a request to connect, which the consent form carries from the page to the button. */
export const ASKED_FIELDS = ['response_type', 'client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'resource', 'scope'] as const;

export function backTo(origin: string, asked: Pick<Asked, 'redirect_uri' | 'state'>, answer: Readonly<Record<string, string>>): string {
  const u = new URL(asked.redirect_uri);
  for (const [k, v] of Object.entries(answer)) u.searchParams.set(k, v);
  if (asked.state !== '') u.searchParams.set('state', asked.state);
  u.searchParams.set('iss', origin);
  return u.toString();
}

export function readAsked(origin: string, q: URLSearchParams): AskedAnswer {
  const redirect_uri = one(q, 'redirect_uri');
  if (one(q, 'client_id') !== CLIENT_ID || redirect_uri === null || !CLAUDE_RETURNS.includes(redirect_uri)) return { kind: 'NOT_CLAUDE' };
  const state = one(q, 'state') ?? '';
  const wrong = (error: string, error_description: string): AskedAnswer =>
    ({ kind: 'BACK', to: backTo(origin, { redirect_uri, state }, { error, error_description }) });
  if (state.length > 2048) return { kind: 'NOT_CLAUDE' };
  if (one(q, 'response_type') !== 'code') return wrong('unsupported_response_type', 'only response_type=code is supported');
  const challenge = one(q, 'code_challenge');
  if (one(q, 'code_challenge_method') !== 'S256' || challenge === null || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return wrong('invalid_request', 'an S256 code_challenge is needed');
  if (q.has('resource') && one(q, 'resource') !== resourceOf(origin)) return wrong('invalid_target', 'that is not the address of this connector');
  const scope = one(q, 'scope');
  if (scope !== null && scope !== '' && !scope.split(' ').every((s) => SCOPES.includes(s))) return wrong('invalid_scope', 'that scope is not offered');
  return { kind: 'OK', asked: { redirect_uri, state, challenge } };
}
