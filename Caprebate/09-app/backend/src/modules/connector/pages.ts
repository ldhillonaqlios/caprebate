/** THE CONNECTOR'S PAGES: pressing Allow, and "Connect Claude" in the back office. Phase 166, 22 December 2026. */
import type { ConnectionLine, PersonLine } from '../../core/index.ts';
import { roleName } from '../admin/index.ts';
import { h, page, raw, ukDate, type Safe } from '../../shared/index.ts';

export const CONNECT_PATH = '/staff/connect-claude';

/** "Allow Claude to look things up for you?" The hidden fields are the request, read again when the button is pressed. */
export function allowPage(nav: Safe, display_name: string, fields: readonly (readonly [string, string])[], returnsTo: string, everything = false): string {
  return page({
    title: 'Connect Claude', nav,
    body: h`<h1>Let Claude look things up for you?</h1>
      <p>You are signed in as <strong>${display_name}</strong>.</p>
      ${everything ? h`<p><strong>Claude can</strong> read everything you can open as a super admin. That includes claim values, fees, invoices, notes, client messages, the compliance registers and the audit log.</p>
      <p><strong>Claude cannot</strong> change, send or delete anything. It never sees passwords, sign-in codes or saved keys.</p>
      <p>What Claude reads is sent to your Claude account. For real client work, use our company's Claude Team account only.</p>`
      : h`<p><strong>Claude can</strong> look up what your role can see.</p>
      <p><strong>Claude cannot</strong> change, send or delete anything. It never sees claim values, estimates, fees, notes or messages.</p>`}
      <p>Press Allow only if you have just pressed Connect in your own Claude. If someone sent you a link to this page, press Cancel.</p>
      <p class="help">You will go back to ${returnsTo}. This lasts 90 days. You can end it at any time on your Connect Claude page.</p>
      <form method="post" action="/oauth/consent">
        ${fields.map(([k, v]) => h`<input type="hidden" name="${k}" value="${v}">`)}
        <button class="btn btn-primary" type="submit" name="answer" value="allow">Allow</button>
        <button class="btn btn-quiet" type="submit" name="answer" value="cancel">Cancel</button>
      </form>`,
  });
}

/** A page that says why nothing was connected, and sends nobody anywhere. */
export function notConnectedPage(nav: Safe, why: string): string {
  return page({ title: 'Not connected', nav, body: h`<h1>Claude was not connected</h1><p>${why}</p><p><a class="btn" href="/login">Go to your home page</a></p>` });
}

/** Allow or Cancel is pressed: back to Claude, by itself or by the link. */
export function goBackPage(nav: Safe, to: string, connected: boolean): string {
  return page({ title: 'Back to Claude', nav, body: h`<h1>${connected ? 'Claude is connected' : 'Nothing was connected'}</h1>
    <p>Taking you back to Claude.</p><p><a class="btn btn-primary" href="${to}">Go back to Claude</a></p>` });
}

export type ConnectView = {
  readonly address: string; readonly allowed: boolean; /** A super admin, whose Claude reads every screen. */ readonly everything: boolean; readonly mine: readonly ConnectionLine[];
  /** Everybody, for the person who runs the logins; null for anyone else. */
  readonly people: readonly PersonLine[] | null; readonly done: string | null;
};

const DONE: Readonly<Record<string, string>> = { ended: 'Claude is disconnected.', on: 'They can now connect Claude.', off: 'They can no longer connect Claude. Any connection they had has ended.' };

/** The steps, in the order a person meets them. The guide's training section says the same; change both together. */
function setUp(address: string, everything: boolean): Safe {
  return h`<h2>1. Check your Claude account</h2>
      <p>For real client work, use our company's Claude Team account, not a personal one.</p>
      <p>Trying it with a personal account? Use invented records only. First open Claude's settings, then Privacy, and switch off the setting that lets your chats improve its models.</p>
      <h2>2. Set it up once</h2>
      <ol>
        <li>Open Claude. Go to <strong>Customize</strong>, then <strong>Connectors</strong>.</li>
        <li>Is Cap Rebate already in the list? Go to step 5.</li>
        <li>Add a <strong>custom connector</strong>. On a Team account, only an owner can do this, in the organisation's settings. They do it once for everyone.</li>
        <li>Name it Cap Rebate. Paste this address, then press <strong>Add</strong>:<br><code>${address}</code></li>
        <li>Press <strong>Connect</strong>. Sign in to Cap Rebate if asked. Then press <strong>Allow</strong>.</li>
      </ol>
      <h2>3. Use it</h2>
      <p>Start a new chat. Check that Cap Rebate is switched on in the chat's list of connectors. Then try one of these:</p>
      <ul>
        <li>Which tasks of mine are late?</li>
        <li>Which claims need something doing this week?</li>
        <li>Look up a client by name. What are we still waiting for from them?</li>
        <li>Which calls are booked this week?</li>
      </ul>
      ${everything ? h`<p>As a super admin you can also ask:</p>
      <ul>
        <li>Which invoices are not paid yet?</li>
        <li>What is this claim worth, and what is our fee?</li>
        <li>Sum up the notes and messages for this client.</li>
      </ul>` : raw('')}
      <p class="help">Claude can make mistakes. Open the record in Cap Rebate before you act on an answer. Every look-up is kept in the audit log.</p>`;
}

export function connectClaudePage(nav: Safe, v: ConnectView): string {
  const done = v.done === null ? undefined : DONE[v.done];
  return page({
    title: 'Connect Claude', nav, wide: true,
    body: h`<div class="pagehead"><div><h1>Connect Claude</h1>
        <p class="lede">Let your own Claude look things up in Cap Rebate. It can read. It cannot change anything.</p></div></div>
      ${v.everything ? h`<p class="help">You are a super admin, so your Claude can read everything you can open. That includes values, fees, notes and messages. Did you connect before this was added? Press Disconnect below, then connect again.</p>` : raw('')}
      ${done === undefined ? raw('') : h`<p class="ok">${done}</p>`}
      ${v.allowed ? h`${setUp(v.address, v.everything)}
        <h2>Your connections</h2>
        ${v.mine.length === 0 ? h`<p>Claude is not connected to your login.</p>` : h`<table class="stack"><thead><tr><th>Connected</th><th>Claude can read</th><th>Last used</th><th>Ends</th><th></th></tr></thead><tbody>
          ${v.mine.map((c) => h`<tr><td data-label="Connected">${ukDate(c.created_at)}</td><td data-label="Claude can read">${c.reads_all === 1 ? 'Everything you can' : 'The basics'}</td><td data-label="Last used">${c.last_used_at === null ? 'Not yet' : ukDate(c.last_used_at)}</td>
            <td data-label="Ends">${ukDate(c.expires_at)}</td><td><form method="post" action="${CONNECT_PATH}/disconnect"><input type="hidden" name="connection" value="${c.id}"><button class="linkish" type="submit">Disconnect</button></form></td></tr>`)}
          </tbody></table>`}`
        : h`<p>Claude is not switched on for your login. ${v.people === null ? 'Ask the person who runs your logins to switch it on.' : 'You can switch it on below.'}</p>`}
      ${v.people === null ? raw('') : h`<h2>Who can connect Claude</h2>
        <p class="help">It is off for everyone until you switch it on. Switching it off ends their connection at once.</p>
        <table class="stack"><thead><tr><th>Name</th><th>Role</th><th>Claude</th><th></th></tr></thead><tbody>
          ${v.people.map((p) => h`<tr><td>${p.display_name}</td><td data-label="Role">${roleName(p.role)}</td>
            <td data-label="Claude">${p.connected ? h`<span class="badge b-ok">Connected</span>` : p.allowed ? h`<span class="badge b-info">Switched on</span>` : h`<span class="badge">Off</span>`}</td>
            <td><form method="post" action="${CONNECT_PATH}/people"><input type="hidden" name="person" value="${p.id}"><input type="hidden" name="to" value="${p.allowed ? 'off' : 'on'}">
              <button class="linkish" type="submit">${p.allowed ? 'Switch off' : 'Switch on'}</button></form></td></tr>`)}
        </tbody></table>`}`,
  });
}
