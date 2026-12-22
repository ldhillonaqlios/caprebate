/**
 * SIGNING IN: THE STEPS BETWEEN A RIGHT PASSWORD AND A SESSION.
 *
 * WHAT THE OWNER DECIDED:
 *   - the super user creates a person's account with a TEMPORARY password, shown once, good for seven days; at the
 *     first sign-in the person chooses their own password and sets up a second factor;
 *   - EVERY STAFF LOGIN gives a second factor at every sign-in; a client may choose to;
 *   - the second factor is a CODE BY EMAIL or an AUTHENTICATOR APP (no text messages);
 *   - a forgotten password is reset by an emailed link;
 *   - the super user can give someone a new temporary password, or clear their second factor so they set it up again.
 *
 * HOW. The password is checked by `verifyPassword` (src/core/auth.ts), which issues nothing. `nextSignInStep` says what is
 * left. If something is, a row in `sign_in_steps` holds the sign-in part way, and the browser holds a random token for
 * it in an httpOnly cookie (only its hash is stored). Each step is short-lived, counts its wrong codes, and finishes
 * once. Only a finished step issues a session (`startSession`). `login` itself refuses while a step is left, so the
 * JSON API cannot be used to go round this.
 *
 * WHAT IS NEVER KEPT OR PRINTED: a password, a code, a token or an app's secret, in any log line or audit row. An
 * emailed code is kept only as a hash, for ten minutes. The app's secret is shown to the person once, as a QR code
 * and as text, while they set it up.
 *
 *
 *   - THE JSON API WALKS THE SAME STEPS. `/api/login` and `/api/login/step/...` (src/app/server.ts) call these same
 *     functions, with the step's token in the request body instead of the `cb_step` cookie; `describeStep` says what a
 *     step needs, for the page and for the API alike. There is no second implementation.
 *   - THE APP'S SECRET IS SEALED where a key is set (src/core/mfa-seal.ts, CAPREBATE_MFA_KEY): in `pending_secret` while
 *     it is set up and in `users.mfa_secret` after. A text secret from before still works, and is sealed the next time
 *     it signs somebody in.
 *   - A SIGN-IN CODE'S EMAIL HAS ITS OWN KIND, SIGN_IN_CODE, so that once it has really been sent its words can be
 *     taken out of the outbox (src/integrations/email/email-provider.ts, blankSentSecrets).
 *
 * RECOVERY CODES:
 *   - TEN ARE MADE WHEN A SECOND STEP IS SET UP, and the answer to that step carries them ONCE (`recovery_codes` on
 *     SESSION or ACCOUNT_DONE), for the page and the API to show. "Make new recovery codes" (`makeNewRecoveryCodes`)
 *     makes ten more and throws every old one away. Only a hash of each is kept.
 *   - AT THE VERIFY STEP a recovery code is taken in place of the app or email code (`submitRecoveryCode`): it counts
 *     toward the same five wrong codes, works once, is audited as RECOVERY_CODE_USED with how many are left (never the
 *     code), and the person is emailed that one was used and how many remain (kind RECOVERY_CODE_USED, which carries
 *     no code, so it is not one of the kinds blankSentSecrets empties).
 *   - WHAT CLEARS THEM: setting up a new second step, the super user's "Reset second step", and a client turning
 *     theirs off. A new temporary password does not.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { renderSVG } from 'uqr';
import type { App } from './app.ts';
import type { Actor } from './authz.ts';
import { authorise } from './authz.ts';
import {
  AuthError, isInventedLogin, nextSignInStep, revokeAllSessions, startSession, verifyPassword, type LoginResult, type SignInStep,
} from './auth.ts';
import { assignRole, canonicalEmail, createUser, findById, hashToken, newId, type User } from './users.ts';
import { grouped, newSecret, otpauthUri, verifyCode } from './totp.ts';
import { isSealed, mfaKeyFrom, openSecret, sealSecret } from './mfa-seal.ts';
import { h, localWhen, page, raw, type Safe } from '../shared/index.ts';
import type { BrandedEmail, EmailContent } from '../integrations/index.ts';
import { clearRecoveryCodes, recoveryCodesLeft, replaceRecoveryCodes, useRecoveryCode, RECOVERY_CODES_LOW } from './recovery-codes.ts';
import { getSignInStepsIdUserIdById, getSignInStepsIdUserIdByTokenHash, getUsersMfaMethodById, getUsersMfaMethodMfaSecretById, insertSignInSteps, updateSignInStepsAttemptsById, updateSignInStepsCodeHashCodeExpiresAtById, updateSignInStepsFinishedAtById, updateSignInStepsPendingMethodPendingSecretById, updateSignInStepsStepPendingMethodById, updateUsersMfaLastStepById, updateUsersMfaMethodMfaSecretById, updateUsersMfaMethodMfaSecretById2, updateUsersMfaSecretById, updateUsersPasswordHashPasswordTemporaryUntilById, updateUsersPasswordHashPasswordTemporaryUntilById2, listUsersIdEmailCanonicalByRoleAdminOpen, getUsersIdByEmailCanonical, updateUsersPasswordTemporaryUntilById, updateUsersDisabledAtUpdatedAtById } from './data.ts';

export const STEP_COOKIE = 'cb_step';
export const STEP_TTL_MS = 15 * 60 * 1000;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_WRONG_CODES = 5;
export const MAX_CODES_SENT = 5;
export const TEMPORARY_PASSWORD_DAYS = 7;
export const MIN_PASSWORD = 12;
export const ISSUER = 'Cap Rebate';

export type Method = 'EMAIL' | 'APP';
type StepRow = {
  id: string; user_id: string; purpose: 'SIGN_IN' | 'ACCOUNT'; step: SignInStep;
  pending_method: Method | null; pending_secret: string | null;
  code_hash: string | null; code_expires_at: string | null; codes_sent: number; attempts: number;
  expires_at: string; finished_at: string | null;
};
type Security = { mfa_method: Method | null; mfa_secret: string | null; mfa_last_step: number | null; password_hash: string };

/**
 * `recovery_codes` is set ONCE, on the answer to the step that set a second step up - the only time they
 * exist as text. `recovery_left` is how many unused codes a person with a second step has, after a sign-in.
 */
export type StepResult =
  | { readonly kind: 'SESSION'; readonly login: LoginResult; readonly recovery_codes?: readonly string[]; readonly recovery_left?: number }
  | { readonly kind: 'ACCOUNT_DONE'; readonly recovery_codes?: readonly string[] }
  | { readonly kind: 'STEP'; readonly note?: string }
  | { readonly kind: 'ERROR'; readonly why: string }
  | { readonly kind: 'GONE'; readonly why: string };

export const STEP_GONE = 'That sign-in has timed out. Please sign in again.';
export const TOO_MANY_CODES = 'Too many wrong codes. Please sign in again.';
export const WRONG_CODE = 'That code is not right, or it has expired. Try again.';
export const WRONG_RECOVERY_CODE = 'That recovery code is not right, or it has been used. Try again.';

/*
 * THE BRANDED EMAIL LAYOUT, AS A PORT (Phase 161m2). The layout is the outside services' (src/integrations/email/
 * email-layout.ts, brandedEmail), which sit above the core, so the core cannot import it. The start-up hands it in
 * (src/app/build-app.ts), as the CRM hands the outside services their do-not-contact check. Asked before it is handed in,
 * it refuses rather than guess: no email is written.
 */
export type EmailLayout = (c: EmailContent, opts?: { readonly publicOrigin?: string | null }) => BrandedEmail;
var emailLayout: EmailLayout | undefined;
export function setEmailLayout(layout: EmailLayout): void { emailLayout = layout; }
function branded(c: EmailContent, origin: string | null): BrandedEmail {
  if (emailLayout === undefined) throw new Error('The email layout is not set up. The start-up sets it up, so no email was written.');
  return emailLayout(c, { publicOrigin: origin });
}
/** The site's address for a link in an email: the one the caller has, else CAPREBATE_PUBLIC_ORIGIN, else none. */
function originFor(origin: string | undefined): string | null {
  const o = (origin ?? process.env['CAPREBATE_PUBLIC_ORIGIN'] ?? '').trim().replace(/\/+$/, '');
  return o === '' ? null : o;
}

/** signin-code (emails.py): the code, large, and what to do if it was not you. The code is never in the subject. */
export function signInCodeEmail(code: string): EmailContent {
  return {
    // emails.py's subject carries the code; it is left out here, because the outbox keeps a subject after sending
    // (blankSentSecrets empties the words only), and a code is never kept as text.
    subject: 'Your Cap Rebate sign-in code',
    preheader: 'Your code works once, for 10 minutes.',
    heading: 'Your sign-in code',
    blocks: [
      { kind: 'code', text: code },
      'Enter this code to finish signing in. It works once, for 10 minutes.',
      'If you did not try to sign in, someone may know your password. Please change it now, and tell us at security@caprebate.co.uk.',
    ],
    sign: 'The Cap Rebate team',
    security: true,
  };
}

/** recovery-code-used (emails.py): when, how many are left, and a link to the person's own second-step page. */
export function recoveryCodeUsedEmail(at: string, left: number, settingsLink: string | null): EmailContent {
  return {
    subject: 'A recovery code was used to sign in to Cap Rebate',
    preheader: `You have ${left} recovery ${left === 1 ? 'code' : 'codes'} left.`,
    heading: 'A recovery code was used',
    blocks: [
      `A recovery code was used to sign in to your Cap Rebate login on ${localWhen(at)}.`,
      `You have **${left}** recovery ${left === 1 ? 'code' : 'codes'} left. When you are down to two, please make a new set in your account settings.`,
      'If this was not you, change your password now and tell us at security@caprebate.co.uk.',
    ],
    button: settingsLink === null ? null : { label: 'Open account settings', href: settingsLink },
    sign: 'The Cap Rebate team',
    security: true,
  };
}

function security(app: App, user_id: string): Security | undefined {
  return getUsersMfaMethodMfaSecretById<Security>(app.db, [user_id]);
}

function openStep(app: App, user: User, purpose: StepRow['purpose'], step: SignInStep): string {
  const raw0 = randomBytes(32).toString('hex');
  const at = app.now();
  const id = newId();
  insertSignInSteps(app.db, [id, hashToken(raw0), user.id, purpose, step, at, new Date(Date.parse(at) + STEP_TTL_MS).toISOString()]);
  app.audit.append({ at, kind: 'SIGN_IN_STEP_STARTED', outcome: 'ALLOWED', actor_id: user.id, actor_role: user.role,
    object_type: 'sign_in_step', object_id: id, detail: { step, purpose } });
  if (step === 'VERIFY' && security(app, user.id)?.mfa_method === 'EMAIL') sendCode(app, loadById(app, id)!, user);
  return raw0;
}

function loadById(app: App, id: string): StepRow | undefined {
  return getSignInStepsIdUserIdById<StepRow>(app.db, [id]);
}

/** A step still open for this token: not finished, not past its time, and its person still active. */
export function openFor(app: App, raw0: string | undefined): { row: StepRow; user: User } | undefined {
  if (raw0 === undefined || raw0 === '') return undefined;
  const row = getSignInStepsIdUserIdByTokenHash<StepRow>(app.db, [hashToken(raw0)]);
  if (row === undefined || row.finished_at !== null || Date.parse(row.expires_at) <= Date.parse(app.now())) return undefined;
  const user = findById(app.db, row.user_id);
  if (user === undefined || user.disabled) return undefined;
  return { row, user };
}

function finishRow(app: App, row: StepRow): void {
  updateSignInStepsFinishedAtById(app.db, [app.now(), row.id]);
}

/** A code is six digits, sent to the person's own sign-in address, kept only as a hash for ten minutes. */
function sendCode(app: App, row: StepRow, user: User): StepResult {
  if (row.codes_sent >= MAX_CODES_SENT) return { kind: 'ERROR', why: 'We have sent the most codes we can for this sign-in. Please sign in again.' };
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const at = app.now();
  updateSignInStepsCodeHashCodeExpiresAtById(app.db, [hashToken(`${row.id}:${code}`), new Date(Date.parse(at) + CODE_TTL_MS).toISOString(), row.id]);
  const e = branded(signInCodeEmail(code), originFor(undefined));
  const sent = app.email.send({ to_email: user.email, kind: 'SIGN_IN_CODE', subject: e.subject, body: e.text, html: e.html });
  app.audit.append({ at, kind: 'SIGN_IN_CODE_SENT', outcome: sent.refused === null ? 'ALLOWED' : 'REFUSED', actor_id: user.id,
    actor_role: user.role, object_type: 'sign_in_step', object_id: row.id, detail: sent.refused === null ? {} : { reason: sent.refused } });
  return { kind: 'STEP', note: 'We have sent you a new code.' };
}

/** THE START: the password, then either a session or the first step. */
export async function beginSignIn(app: App, email: string, password: string, source?: string): Promise<
  { readonly kind: 'SESSION'; readonly login: LoginResult } | { readonly kind: 'STEP'; readonly token: string }> {
  const user = await verifyPassword(app.deps, email, password, source); // And from one network address
  const step = nextSignInStep(app.deps, user.id); // may throw E_TEMPORARY_EXPIRED
  if (step === null) return { kind: 'SESSION', login: startSession(app.deps, user, {}) };
  return { kind: 'STEP', token: openStep(app, user, 'SIGN_IN', step) };
}

/** After a step: the next one, or the end. `codes` are the recovery codes a SETUP just made, passed on once. */
function advance(app: App, row: StepRow, user: User, how: Record<string, unknown>, codes?: readonly string[]): StepResult {
  const next = row.purpose === 'SIGN_IN' ? nextSignInStep(app.deps, user.id) : null;
  if (next === null || (next === 'VERIFY' && (row.step === 'SETUP' || row.step === 'VERIFY'))) {
    finishRow(app, row);
    const made = codes === undefined ? {} : { recovery_codes: codes };
    if (row.purpose === 'ACCOUNT') return { kind: 'ACCOUNT_DONE', ...made };
    const login = startSession(app.deps, user, how);
    const hasStep = security(app, user.id)?.mfa_method != null;
    return { kind: 'SESSION', login, ...made, ...(hasStep ? { recovery_left: recoveryCodesLeft(app, user.id) } : {}) };
  }
  updateSignInStepsStepPendingMethodById(app.db, [next, row.id]);
  if (next === 'VERIFY' && security(app, user.id)?.mfa_method === 'EMAIL') sendCode(app, loadById(app, row.id)!, user);
  return { kind: 'STEP' };
}

/** NEW_PASSWORD: the person's own password, in place of the temporary one. */
export async function submitNewPassword(app: App, raw0: string | undefined, next: string, again: string): Promise<StepResult> {
  const open = openFor(app, raw0);
  if (open === undefined) return { kind: 'GONE', why: STEP_GONE };
  const { row, user } = open;
  if (row.step !== 'NEW_PASSWORD') return { kind: 'STEP' };
  if (next.length < MIN_PASSWORD || next.length > 1024) return { kind: 'ERROR', why: `Choose a password of at least ${MIN_PASSWORD} characters.` };
  if (next !== again) return { kind: 'ERROR', why: 'The two passwords are not the same. Type it again.' };
  const s = security(app, user.id);
  if (s !== undefined && await app.hasher.verify(s.password_hash, next)) {
    return { kind: 'ERROR', why: 'Choose a new password, not the temporary one you were given.' };
  }
  const hash = await app.hasher.hash(next);
  updateUsersPasswordHashPasswordTemporaryUntilById2(app.db, [hash, app.now(), user.id]);
  app.audit.append({ at: app.now(), kind: 'PASSWORD_CHANGED', outcome: 'ALLOWED', actor_id: user.id, actor_role: user.role,
    detail: { because: 'TEMPORARY_PASSWORD_REPLACED' } });
  return advance(app, row, user, {});
}

/** SETUP: the person picks email codes or an authenticator app. */
export function chooseMethod(app: App, raw0: string | undefined, method: string): StepResult {
  const open = openFor(app, raw0);
  if (open === undefined) return { kind: 'GONE', why: STEP_GONE };
  const { row, user } = open;
  if (row.step !== 'SETUP') return { kind: 'STEP' };
  if (method !== 'EMAIL' && method !== 'APP') return { kind: 'ERROR', why: 'Choose how you would like to get your code.' };
  // The new secret is sealed before it is written, where a key is set; a key that is set and not right refuses.
  let pending: string | null = null;
  if (method === 'APP') {
    const sealed = sealSecret(mfaKeyFrom(app.secrets), user.id, newSecret());
    if (!sealed.ok) return { kind: 'ERROR', why: sealed.why };
    pending = sealed.stored;
  }
  updateSignInStepsPendingMethodPendingSecretById(app.db, [method, pending, row.id]);
  if (method === 'EMAIL') return sendCode(app, loadById(app, row.id)!, user);
  return { kind: 'STEP' };
}

export function resendCode(app: App, raw0: string | undefined): StepResult {
  const open = openFor(app, raw0);
  if (open === undefined) return { kind: 'GONE', why: STEP_GONE };
  const method = open.row.step === 'SETUP' ? open.row.pending_method : security(app, open.user.id)?.mfa_method;
  if (method !== 'EMAIL') return { kind: 'STEP' };
  return sendCode(app, open.row, open.user);
}

/**
 * ONE TRY AT A CODE, COUNTED - an app or email code, or a recovery code: they share the five. Past the
 * fifth, the sign-in ends and the answer is GONE.
 */
function countTry(app: App, row: StepRow, user: User): StepResult | null {
  updateSignInStepsAttemptsById(app.db, [row.id]);
  if (row.attempts + 1 <= MAX_WRONG_CODES) return null;
  finishRow(app, row);
  app.audit.append({ at: app.now(), kind: 'SIGN_IN_STEP_REFUSED', outcome: 'REFUSED', actor_id: user.id, actor_role: user.role,
    object_type: 'sign_in_step', object_id: row.id, detail: { reason: 'too_many_wrong_codes' } });
  return { kind: 'GONE', why: TOO_MANY_CODES };
}

/** A code: confirming a new second factor (SETUP), or giving the one they have (VERIFY). */
export function submitCode(app: App, raw0: string | undefined, code: string): StepResult {
  const open = openFor(app, raw0);
  if (open === undefined) return { kind: 'GONE', why: STEP_GONE };
  const { row, user } = open;
  if (row.step === 'NEW_PASSWORD') return { kind: 'STEP' };
  const s = security(app, user.id);
  const method = row.step === 'SETUP' ? row.pending_method : s?.mfa_method ?? null;
  if (method === null || s === undefined) return { kind: 'ERROR', why: 'Choose how you would like to get your code.' };
  // The app's secret, opened BEFORE a code is counted - a server that cannot open it is not the person's
  // wrong code. A sealed secret with no key, or the wrong key, refuses in words.
  const key = mfaKeyFrom(app.secrets);
  const stored = method === 'APP' ? (row.step === 'SETUP' ? row.pending_secret : s.mfa_secret) : null;
  let secret: string | null = null;
  let resealed: string | null = null; // L-12: opened with the key being replaced, sealed again with the new one
  if (stored !== null) {
    const opened = openSecret(key, user.id, stored);
    if (!opened.ok) {
      app.audit.append({ at: app.now(), kind: 'SIGN_IN_STEP_REFUSED', outcome: 'REFUSED', actor_id: user.id, actor_role: user.role,
        object_type: 'sign_in_step', object_id: row.id, detail: { reason: 'app_secret_not_opened' } });
      return { kind: 'ERROR', why: opened.why };
    }
    secret = opened.secret;
    if (opened.old === true) { const again = sealSecret(key, user.id, opened.secret); if (again.ok) resealed = again.stored; }
  }
  const over = countTry(app, row, user);
  if (over !== null) return over;
  const given = code.replace(/\s/g, '');
  const nowMs = Date.parse(app.now());
  let appStep: number | null = null;
  if (method === 'EMAIL') {
    const good = row.code_hash !== null && row.code_expires_at !== null && Date.parse(row.code_expires_at) > nowMs
      && row.code_hash === hashToken(`${row.id}:${given}`);
    if (!good) return { kind: 'ERROR', why: WRONG_CODE };
  } else {
    appStep = secret === null ? null : verifyCode(secret, given, nowMs, row.step === 'SETUP' ? null : s.mfa_last_step);
    if (appStep === null) return { kind: 'ERROR', why: WRONG_CODE };
  }
  if (row.step === 'SETUP') {
    updateUsersMfaMethodMfaSecretById(app.db, [method, method === 'APP' ? (resealed ?? row.pending_secret) : null, appStep, app.now(), user.id]);
    app.audit.append({ at: app.now(), kind: 'TWO_FACTOR_SET_UP', outcome: 'ALLOWED', actor_id: user.id, actor_role: user.role,
      object_type: 'user', object_id: user.id, detail: { method, purpose: row.purpose } });
    // A new second step, new recovery codes - every old one goes, and the ten new ones are shown once.
    const made = replaceRecoveryCodes(app, user.id);
    app.audit.append({ at: app.now(), kind: 'RECOVERY_CODES_MADE', outcome: 'ALLOWED', actor_id: user.id, actor_role: user.role,
      object_type: 'user', object_id: user.id, detail: { because: 'SECOND_STEP_SET_UP', made: made.codes.length, unused_thrown_away: made.voided } });
    return advance(app, row, user, { second_factor: method }, made.codes);
  } else if (appStep !== null) {
    updateUsersMfaLastStepById(app.db, [appStep, user.id]);
    // A secret kept as text from before a key was set is sealed now, on the one occasion it is in hand.
    if (key.state === 'KEY' && stored !== null && !isSealed(stored) && secret !== null) {
      const sealed = sealSecret(key, user.id, secret);
      if (sealed.ok) updateUsersMfaSecretById(app.db, [sealed.stored, user.id]);
    }
    // And one sealed with the key being replaced is moved to the new key now, the same way (L-12).
    if (resealed !== null) updateUsersMfaSecretById(app.db, [resealed, user.id]);
  }
  return advance(app, row, user, { second_factor: method });
}

/**
 * A RECOVERY CODE, IN PLACE OF THE APP OR EMAIL CODE, at the VERIFY step only (setting a step up needs the
 * step itself). It counts toward the same five wrong codes and works once. The audit row and the email say how many
 * are left, and never the code.
 */
export function submitRecoveryCode(app: App, raw0: string | undefined, code: string, origin?: string): StepResult {
  const open = openFor(app, raw0);
  if (open === undefined) return { kind: 'GONE', why: STEP_GONE };
  const { row, user } = open;
  if (row.step !== 'VERIFY' || security(app, user.id)?.mfa_method == null) return { kind: 'STEP' };
  const over = countTry(app, row, user);
  if (over !== null) return over;
  const used = useRecoveryCode(app, user.id, code);
  if (!used.ok) return { kind: 'ERROR', why: WRONG_RECOVERY_CODE };
  const at = app.now();
  app.audit.append({ at, kind: 'RECOVERY_CODE_USED', outcome: 'ALLOWED', actor_id: user.id, actor_role: user.role,
    object_type: 'user', object_id: user.id, detail: { left: used.left } });
  // The link opens the person's own second-step page, where new recovery codes are made.
  const site = originFor(origin);
  const e = branded(recoveryCodeUsedEmail(at, used.left,
    site === null ? null : `${site}${user.role === 'CLIENT' ? '/portal/two-factor' : '/staff/two-factor'}`), site);
  app.email.send({ to_email: user.email, kind: 'RECOVERY_CODE_USED', subject: e.subject, body: e.text, html: e.html });
  return advance(app, row, user, { second_factor: 'RECOVERY_CODE' });
}

/* ------------------------------------------------------------------ the person's own account */

/** Set up, or change, the second factor from a signed-in account: the same step, for this person, ending back there. */
export function startAccountSetup(app: App, actor: Actor): string {
  authorise(actor, 'user.change_own_password', { type: 'user', id: actor.id, role: actor.role });
  const user = findById(app.db, actor.id);
  if (user === undefined) throw new AuthError('E_AUTH_FAILED', 'not signed in');
  return openStep(app, user, 'ACCOUNT', 'SETUP');
}

/** A client may switch their second factor off. Staff may not: it is the rule for every staff login. */
export function removeOwnTwoFactor(app: App, actor: Actor): { ok: true } | { ok: false; why: string } {
  authorise(actor, 'user.change_own_password', { type: 'user', id: actor.id, role: actor.role });
  if (actor.role !== 'CLIENT') return { ok: false, why: 'Every staff login needs a second step. You can change it, but not turn it off.' };
  updateUsersMfaMethodMfaSecretById2(app.db, [app.now(), actor.id]);
  const cleared = clearRecoveryCodes(app, actor.id); // No second step, no recovery codes
  app.audit.append({ at: app.now(), kind: 'TWO_FACTOR_REMOVED', outcome: 'ALLOWED', actor_id: actor.id, actor_role: actor.role,
    object_type: 'user', object_id: actor.id, detail: { by: 'self', recovery_codes_cleared: cleared } });
  return { ok: true };
}

/**
 * "MAKE NEW RECOVERY CODES", from the person's own account: ten new ones, shown once, and every unused old
 * one thrown away. Only for a person who has a second step.
 */
export function makeNewRecoveryCodes(app: App, actor: Actor): { ok: true; codes: readonly string[] } | { ok: false; why: string } {
  authorise(actor, 'user.change_own_password', { type: 'user', id: actor.id, role: actor.role });
  if (ownTwoFactor(app, actor) === null) return { ok: false, why: 'Set up your second step first. Recovery codes come with it.' };
  const made = replaceRecoveryCodes(app, actor.id);
  app.audit.append({ at: app.now(), kind: 'RECOVERY_CODES_MADE', outcome: 'ALLOWED', actor_id: actor.id, actor_role: actor.role,
    object_type: 'user', object_id: actor.id, detail: { because: 'ASKED_FOR_NEW', made: made.codes.length, unused_thrown_away: made.voided } });
  return { ok: true, codes: made.codes };
}

/** How many unused recovery codes this person has. */
export function ownRecoveryCodesLeft(app: App, actor: Actor): number {
  return recoveryCodesLeft(app, actor.id);
}

export function ownTwoFactor(app: App, actor: Actor): Method | null {
  return (getUsersMfaMethodById<{ mfa_method: Method | null }>(app.db, [actor.id])?.mfa_method) ?? null;
}

/* ------------------------------------------------------------------ the super user's part */

const READABLE = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** Sixteen characters from a set with no look-alikes (no 0/O, 1/l/I), in four groups a person can read out. */
export function temporaryPassword(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let part = '';
    for (let i = 0; i < 4; i++) part += READABLE[randomInt(0, READABLE.length)];
    groups.push(part);
  }
  return groups.join('-');
}

export function temporaryUntil(now: string): string {
  return new Date(Date.parse(now) + TEMPORARY_PASSWORD_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * A NEW TEMPORARY PASSWORD FOR SOMEBODY, from the super user. Their sessions end; they sign in with it and choose
 * their own. Returned once, to be shown once; never stored in clear, never logged.
 */
export async function issueTemporaryPassword(app: App, actor: Actor, user_id: string): Promise<{ password: string; until: string; user: User }> {
  const user = findById(app.db, user_id);
  if (user === undefined) throw new AuthError('E_NO_USER', 'no such user');
  authorise(actor, 'user.update', { type: 'user', id: user.id, role: user.role });
  const password = temporaryPassword();
  const until = temporaryUntil(app.now());
  updateUsersPasswordHashPasswordTemporaryUntilById(app.db, [await app.hasher.hash(password), until, app.now(), user.id]);
  revokeAllSessions(app.deps, user.id, 'TEMPORARY_PASSWORD');
  app.audit.append({ at: app.now(), kind: 'TEMPORARY_PASSWORD_ISSUED', outcome: 'ALLOWED', actor_id: actor.id, actor_role: actor.role,
    object_type: 'user', object_id: user.id, detail: { until } });
  return { password, until, user };
}

/**
 * PHASE 161n1a (H-01): THE FIRST ADMIN LOGIN, made from the command line (`node src/app/cli.ts first-admin`), because
 * a website with no login that can sign in has nobody to open Admin > Users. On the test website the invented logins are
 * locked, so this is how Lakhbir gets in; it serves the live website's first login the same way.
 *   - it makes a super admin with a TEMPORARY password, returned once to be shown once (as Admin > Users shows one), good for
 *     the same days; at the first sign-in they choose their own and set up the second step;
 *   - it refuses an invented address (example.invalid), and it refuses while any other super admin can sign in: from then on
 *     a super admin makes every other login in Admin > Users;
 *   - `again` gives that same Admin a new temporary password (a lost one) and ends their sessions; their second step is
 *     cleared too, so a lost phone is not a dead end.
 * Written to the audit log with no actor (the command line), never the password.
 */
export class FirstAdminError extends Error {}
export async function makeFirstAdmin(app: App, args: { email: string; display_name: string; again?: boolean }): Promise<{ password: string; until: string; user: User; made: boolean }> {
  const email = args.email.trim();
  const name = args.display_name.trim();
  if (email.length < 3 || !email.includes('@') || /\s/.test(email)) throw new FirstAdminError('that does not look like an email address');
  if (isInventedLogin(email)) throw new FirstAdminError('an invented address (example.invalid) cannot be the Admin: give your own');
  const canonical = canonicalEmail(email);
  const others = listUsersIdEmailCanonicalByRoleAdminOpen<{ id: string; email_canonical: string; super_admin: number }>(app.db)
    .filter((u) => u.super_admin === 1 && u.email_canonical !== canonical && !isInventedLogin(u.email_canonical));
  if (others.length > 0) throw new FirstAdminError('a super admin who can sign in already exists: they make every other login in Admin > Users');
  const password = temporaryPassword();
  const until = temporaryUntil(app.now());
  const existing = getUsersIdByEmailCanonical<{ id: string }>(app.db, [canonical]);
  if (existing !== undefined) {
    const user = findById(app.db, existing.id);
    if (user === undefined || args.again !== true) throw new FirstAdminError('that address already has a login: add --again to give it a new temporary password');
    if (user.role !== 'ADMIN') throw new FirstAdminError('that address has a login that is not an Admin: an Admin changes its role in Admin > Users');
    updateUsersPasswordHashPasswordTemporaryUntilById(app.db, [await app.hasher.hash(password), until, app.now(), user.id]);
    updateUsersMfaMethodMfaSecretById2(app.db, [app.now(), user.id]);
    clearRecoveryCodes(app, user.id);
    updateUsersDisabledAtUpdatedAtById(app.db, [null, app.now(), user.id]);
    // Phase 165: with no other super admin, this is the way back to having one.
    if (!user.super_admin) {
      assignRole(app.db, app.now, user.id, 'ADMIN', true);
      app.audit.append({ at: app.now(), kind: 'ROLE_ASSIGNED', outcome: 'ALLOWED', actor_id: null, actor_role: null,
        object_type: 'user', object_id: user.id, detail: { from: 'ADMIN', to: 'SUPER_ADMIN', by: 'the first-admin command, again' } });
    }
    revokeAllSessions(app.deps, user.id, 'TEMPORARY_PASSWORD');
    app.audit.append({ at: app.now(), kind: 'TEMPORARY_PASSWORD_ISSUED', outcome: 'ALLOWED', actor_id: null, actor_role: null,
      object_type: 'user', object_id: user.id, detail: { until, by: 'the first-admin command, again' } });
    return { password, until, user, made: false };
  }
  if (name.length < 2 || name.length > 80) throw new FirstAdminError('a display name is between 2 and 80 characters');
  const user = createUser(app.db, app.now, { email, display_name: name, role: 'ADMIN', super_admin: true, password_hash: await app.hasher.hash(password), business_id: null });
  updateUsersPasswordTemporaryUntilById(app.db, [until, user.id]);
  app.audit.append({ at: app.now(), kind: 'USER_CREATED', outcome: 'ALLOWED', actor_id: null, actor_role: null,
    object_type: 'user', object_id: user.id, detail: { role: 'ADMIN', super_admin: true, temporary_until: until, by: 'the first-admin command' } });
  return { password, until, user, made: true };
}

/** Clear somebody's second factor, so they set it up again at their next sign-in (a lost phone). Their sessions end. */
export function resetTwoFactor(app: App, actor: Actor, user_id: string): User {
  const user = findById(app.db, user_id);
  if (user === undefined) throw new AuthError('E_NO_USER', 'no such user');
  authorise(actor, 'user.update', { type: 'user', id: user.id, role: user.role });
  updateUsersMfaMethodMfaSecretById2(app.db, [app.now(), user.id]);
  const cleared = clearRecoveryCodes(app, user.id); // The reset takes the recovery codes with it
  revokeAllSessions(app.deps, user.id, 'TWO_FACTOR_RESET');
  app.audit.append({ at: app.now(), kind: 'TWO_FACTOR_REMOVED', outcome: 'ALLOWED', actor_id: actor.id, actor_role: actor.role,
    object_type: 'user', object_id: user.id, detail: { by: 'administrator', recovery_codes_cleared: cleared } });
  return user;
}

/* ------------------------------------------------------------------ pages */

function masked(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}•••@${domain}`;
}

/**
 * WHAT A STEP NEEDS NEXT, ONCE, for the page below and for the JSON API (src/app/server.ts). Undefined when the
 * token opens no step. `needs` is what the person does now:
 *   CHOOSE_PASSWORD   type a password of their own, twice
 *   CHOOSE_METHOD     choose EMAIL or APP
 *   ADD_APP           add the key to their app (shown here, once, while they set it up), then give a code from it
 *   GIVE_CODE         give the code from their email or their app
 * `refused` is set when the app's secret cannot be opened on this server (src/core/mfa-seal.ts); it is said in words.
 * `recovery_code` is true where a recovery code may be given instead (the VERIFY step): the page's "Use a
 * recovery code instead", the API's /api/login/step/recovery.
 */
export type StepView = {
  readonly step: SignInStep;
  readonly needs: 'CHOOSE_PASSWORD' | 'CHOOSE_METHOD' | 'ADD_APP' | 'GIVE_CODE';
  /** The method being set up (SETUP), or the one the person has (VERIFY). */
  readonly method: Method | null;
  /** Where an emailed code goes (CHOOSE_METHOD) or went (GIVE_CODE by email), with most of the address hidden. */
  readonly sent_to: string | null;
  /** ADD_APP only: the app's key, and the address a QR code carries. */
  readonly app_key: string | null;
  readonly otpauth_uri: string | null;
  readonly role: User['role'];
  readonly expires_at: string;
  readonly refused: string | null;
  readonly recovery_code: boolean;
};

export function describeStep(app: App, raw0: string | undefined): StepView | undefined {
  const open = openFor(app, raw0);
  if (open === undefined) return undefined;
  const { row, user } = open;
  const base = { step: row.step, role: user.role, expires_at: row.expires_at, sent_to: null, app_key: null, otpauth_uri: null, refused: null,
    recovery_code: row.step === 'VERIFY' };
  if (row.step === 'NEW_PASSWORD') return { ...base, needs: 'CHOOSE_PASSWORD', method: null };
  if (row.step === 'SETUP' && row.pending_method === null) return { ...base, needs: 'CHOOSE_METHOD', method: null, sent_to: masked(user.email) };
  if (row.step === 'SETUP' && row.pending_method === 'APP' && row.pending_secret !== null) {
    const opened = openSecret(mfaKeyFrom(app.secrets), user.id, row.pending_secret);
    if (!opened.ok) return { ...base, needs: 'ADD_APP', method: 'APP', refused: opened.why };
    return { ...base, needs: 'ADD_APP', method: 'APP', app_key: grouped(opened.secret), otpauth_uri: otpauthUri(ISSUER, user.email, opened.secret) };
  }
  const method = row.step === 'SETUP' ? row.pending_method : security(app, user.id)?.mfa_method ?? null;
  return { ...base, needs: 'GIVE_CODE', method, sent_to: method === 'EMAIL' ? masked(user.email) : null };
}

/** `use` 'recovery' draws the VERIFY step as the recovery-code form ("Use a recovery code instead"). */
export function stepPage(app: App, raw0: string | undefined, error?: string, note?: string, use?: 'recovery'): string | undefined {
  const v = describeStep(app, raw0);
  if (v === undefined) return undefined;
  const why = error ?? v.refused ?? undefined;
  const msg = h`${why !== undefined ? h`<p class="err">${why}</p>` : raw('')}${note !== undefined ? h`<p class="ok">${note}</p>` : raw('')}`;
  const codeForm = (label: string) => h`<form method="post" action="/login/step/code">
      <label class="fl" for="step-code">${label}</label>
      <input class="fi" id="step-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" required>
      <button class="cta" type="submit">Continue</button></form>`;
  const resend = h`<form method="post" action="/login/step/resend" class="inline"><button class="linkish" type="submit">Send me a new code</button></form>`;
  const useEmail = h`<form method="post" action="/login/step/method"><input type="hidden" name="method" value="EMAIL">
        <button class="linkish" type="submit">Use an email code instead</button></form>`;
  const nobody = v.role === 'CLIENT' ? 'contact us and we will reset your second step' : 'ask your administrator to reset your second step';
  let body;
  if (use === 'recovery' && v.recovery_code) {
    body = h`<h1>Use a recovery code</h1>${msg}
      <p class="help">Type one of the recovery codes you saved when you set up your second step. Each code works once.</p>
      <form method="post" action="/login/step/recovery">
        <label class="fl" for="step-recovery">Your recovery code</label>
        <input class="fi" id="step-recovery" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
        <button class="cta" type="submit">Continue</button></form>
      <p class="help">No codes left? Then ${nobody}.</p>
      <p class="help"><a href="/login/step">Use my ${v.method === 'EMAIL' ? 'email' : 'app'} code instead</a></p>`;
  } else if (v.needs === 'CHOOSE_PASSWORD') {
    body = h`<h1>Choose your own password</h1>${msg}
      <p class="help">You signed in with a temporary password. Choose your own now. Use at least ${MIN_PASSWORD} characters.</p>
      <form method="post" action="/login/step/password">
        <label class="fl" for="step-new">New password</label><input class="fi" id="step-new" type="password" name="password" autocomplete="new-password" required>
        <label class="fl" for="step-again">Type it again</label><input class="fi" id="step-again" type="password" name="again" autocomplete="new-password" required>
        <button class="cta" type="submit">Save my password</button></form>`;
  } else if (v.needs === 'CHOOSE_METHOD') {
    body = h`<h1>Set up your second step</h1>${msg}
      <p class="help">${v.role === 'CLIENT' ? 'A second step keeps your account safe, even if someone learns your password.'
        : 'Every staff login needs a second step. It keeps our clients’ records safe, even if someone learns your password.'}</p>
      <form method="post" action="/login/step/method">
        <label class="fl">How would you like to get your code?</label>
        <div class="opts">
          <label class="opt"><input type="radio" name="method" value="APP" checked> An authenticator app on my phone (safest)</label>
          <label class="opt"><input type="radio" name="method" value="EMAIL"> An email to ${v.sent_to ?? ''}</label>
        </div>
        <button class="cta" type="submit">Continue</button></form>`;
  } else if (v.needs === 'ADD_APP') {
    body = v.app_key === null || v.otpauth_uri === null
      ? h`<h1>Add Cap Rebate to your authenticator app</h1>${msg}${useEmail}`
      : h`<h1>Add Cap Rebate to your authenticator app</h1>${msg}
      <ol class="help"><li>Open your authenticator app. Google Authenticator and Microsoft Authenticator both work.</li>
        <li>Add an account, and scan this code with your phone.</li>
        <li>Type the six numbers your app shows.</li></ol>
      <div class="qr">${raw(renderSVG(v.otpauth_uri))}</div>
      <p class="help">Cannot scan it? Type this key into the app instead: <strong><code>${v.app_key}</code></strong></p>
      ${codeForm('The six numbers from your app')}
      ${useEmail}`;
  } else {
    const byEmail = v.method === 'EMAIL';
    body = h`<h1>${v.step === 'SETUP' ? 'Check your email' : 'Your second step'}</h1>${msg}
      <p class="help">${byEmail ? `We sent a six-number code to ${v.sent_to ?? ''}. It works for 10 minutes.`
        : 'Open your authenticator app and type the six numbers it shows for Cap Rebate.'}</p>
      ${codeForm(byEmail ? 'The code from the email' : 'The six numbers from your app')}
      ${byEmail ? resend : raw('')}
      ${v.recovery_code ? h`<p class="help">${byEmail ? 'Cannot get to your email?' : 'Lost your phone?'} Use one of your recovery codes.
        No codes left? Then ${nobody}.</p>
      <p class="help"><a href="/login/step?use=recovery">Use a recovery code instead</a></p>` : raw('')}`;
  }
  return page({ title: 'Sign in', body: h`${body}<p class="help"><a href="/login">Start again</a></p>` });
}

/**
 * THE RECOVERY CODES, SHOWN ONCE: on the page after a second step is set up, and after "Make new recovery
 * codes". Nothing keeps them as text, so this page cannot be drawn again: the person saves or prints it now.
 */
export function recoveryCodesPage(codes: readonly string[], onward: { href: string; label: string }, nav?: Safe): string {
  return page({
    title: 'Your recovery codes', ...(nav === undefined ? {} : { nav }),
    body: h`<h1>Your recovery codes</h1>
      <p>If you lose your phone, or cannot get your code, you can sign in with one of these codes instead.</p>
      <ul class="help">
        <li><strong>Save them or print them now.</strong> They will not be shown again.</li>
        <li>Each code works once. You have ${String(codes.length)}.</li>
        <li>Keep them somewhere safe and away from your phone: a password manager, or a printed copy at home.</li>
        <li>When you are down to your last few, make new ones from "Your second step".</li>
      </ul>
      <ol class="recovery-codes" id="recovery-codes">${codes.map((c) => h`<li><code>${c}</code></li>`)}</ol>
      <p class="help">To print them, use your browser's Print.</p>
      <p><a class="cta" href="${onward.href}">${onward.label}</a></p>`,
  });
}

/** How many recovery codes are left, in words, for "Your second step" and the page after sign-in. */
export function recoveryCodesWords(left: number): { text: string; low: boolean } {
  const low = left <= RECOVERY_CODES_LOW;
  if (left === 0) return { text: 'You have no recovery codes left. Make new ones now, so you can still sign in if you lose your phone.', low };
  return { text: `You have ${left} recovery ${left === 1 ? 'code' : 'codes'} left.${low ? ' Make new ones now, before you run out.' : ''}`, low };
}
