/**
 * PHASE 170 (23 December 2026): ONE RULE FOR A KEY, WHEREVER IT IS SET. A website may name keys it never uses
 * (App.refusedKeys; the test website's list is in api/index.mjs). Until now a key saved on Home's Admin tab got past that
 * list. And on the Connections page "On" means the service can run: switched on with no key reads as waiting for it.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { secretsFromValues } from '../../src/core/secrets.ts';
import { keysView, saveKey } from '../../src/modules/admin/index.ts';
import { refreshSavedKeys } from '../../src/modules/admin/saved-keys.ts';
import { connectionsView } from '../../src/modules/admin/connections.ts';
import { SEED_PASSWORD } from '../../src/app/seed.ts';
import { startHarness, type Harness } from '../ui-tidy-harness.ts';

const MFA = randomBytes(32).toString('base64');
let H: Harness;
before(async () => { H = await startHarness('refused-keys-170'); H.made.app.secrets = secretsFromValues({ CAPREBATE_MFA_KEY: MFA }); });
after(async () => { await H.close(); });

const row = (id: string) => connectionsView(H.made.app, H.actor('admin')).find((r) => r.c.id === id)!;

describe('a key this website never uses', () => {
  test('one saved before it was refused stops being used, and shows why; another key is untouched', async () => {
    const app = H.made.app;
    const admin = H.actor('admin');
    for (const k of ['WHATSAPP_ACCESS_TOKEN', 'HOMEDATA_API_KEY']) {
      assert.deepEqual(await saveKey(app, admin, k, `invented-${k.toLowerCase()}`, SEED_PASSWORD), { ok: true });
    }
    assert.ok(app.secrets.names().includes('WHATSAPP_ACCESS_TOKEN'), 'the saved key was not in use to begin with');
    app.refusedKeys = ['WHATSAPP_ACCESS_TOKEN'];
    (app as { savedKeysMark?: number }).savedKeysMark = 0; // as a website just started
    refreshSavedKeys(app);
    assert.ok(!app.secrets.names().includes('WHATSAPP_ACCESS_TOKEN'), 'a refused key saved on the Admin tab is used');
    assert.ok(app.secrets.names().includes('HOMEDATA_API_KEY'));
    const v = keysView(app, admin).rows.find((r) => r.name === 'WHATSAPP_ACCESS_TOKEN')!;
    assert.equal(v.refused, true);
    assert.equal(v.state, 'SET_OFF');
    assert.match(v.why_off ?? '', /never uses this key/);
  });

  test('a new value is refused and nothing is kept; the page offers no box for it', async () => {
    const app = H.made.app;
    const count = () => app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM saved_keys')!.n;
    const was = count();
    const r = await saveKey(app, H.actor('admin'), 'WHATSAPP_ACCESS_TOKEN', 'another-invented-value', SEED_PASSWORD);
    assert.equal(r.ok, false);
    assert.equal(count(), was);
    const page = (await H.get('admin', '/staff?view=admin')).body;
    assert.ok(!page.includes('id="kv-WHATSAPP_ACCESS_TOKEN"'), 'the page still offers to save it');
    assert.ok(page.includes('id="kv-HOMEDATA_API_KEY"'));
  });
});

describe('"On" on the Connections page means it can run', () => {
  test('switched on with no key: Off, waiting for its keys; an optional key alone holds nothing back', () => {
    const app = H.made.app;
    const kept = app.secrets;
    try {
      app.secrets = secretsFromValues({ CAPREBATE_MFA_KEY: MFA });
      assert.deepEqual([row('DIDIT').on, row('DIDIT').why_off], [false, 'Waiting for its keys.']);
      assert.deepEqual([row('HOMEDATA').on, row('HOMEDATA').why_off], [false, 'Waiting for its key.']);
      app.secrets = secretsFromValues({ IONOS_SMTP_HOST: 'smtp.ionos.co.uk', IONOS_SMTP_USER: 'invented@example.invalid', IONOS_SMTP_PASSWORD: 'invented-password-170' });
      assert.equal(row('IONOS_EMAIL').on, true, 'a missing port, which has a default, turned the service off');
    } finally { app.secrets = kept; }
  });
});
