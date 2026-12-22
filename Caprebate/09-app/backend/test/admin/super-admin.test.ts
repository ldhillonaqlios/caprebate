/**
 * PHASE 165, 22 DECEMBER 2026: A SUPER ADMIN LEVEL ABOVE ADMIN.
 *
 *   1  an Admin without the mark is refused every address that runs accounts and roles, and nothing is changed
 *   2  that Admin keeps everything else, and is shown no link to what they cannot open
 *   3  a super admin makes an Admin or a super admin, and takes the mark away; the person is signed out, and it is audited
 *   4  the database keeps one super admin, and refuses the mark on any other role
 *   5  the migration marks every Admin who can sign in, and nobody else
 *   6  first-admin gives the mark, and gives it back where no super admin is left
 *
 * Real requests with real sessions for the refusals. Every person is invented.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startHarness, type Harness } from '../ui-tidy-harness.ts';
import { testApp } from '../helpers.ts';
import { can, createUser, findById, makeFirstAdmin, FirstAdminError, toActor, type Actor } from '../../src/core/index.ts';
import * as S from '../../src/modules/admin/settings.ts';

let H: Harness;
let salesId = ''; let clientId = '';
/** The harness's Sales login, turned into an Admin without the mark: its role is read afresh on every request. */
const PLAIN = 'sales';
const markOf = (id: string) => H.made.app.db.get<{ role: string; super_admin: number }>('SELECT role, super_admin FROM users WHERE id = ?', [id]);
const snapshot = () => JSON.stringify(H.made.app.db.all('SELECT id, email, role, super_admin, disabled_at, password_hash, mfa_method FROM users ORDER BY id'));

before(async () => {
  H = await startHarness('super');
  salesId = H.actor(PLAIN).id;
  clientId = H.actor('client').id;
  H.made.app.db.run("UPDATE users SET role = 'ADMIN' WHERE id = ?", [salesId]);
});
after(() => H.close());

describe('an Admin who is not a super admin', () => {
  test('is refused every address that runs accounts and roles, and nothing changes', async () => {
    const other = H.actor('admin').id;
    const was = snapshot();
    for (const path of ['/staff/users', '/staff/admin/roles', '/staff/admin/roles/new']) {
      assert.equal((await H.get(PLAIN, path)).status, 403, path);
    }
    const posts: [string, Record<string, string>][] = [
      ['/staff/users/create', { email: 'in.by.the.back@example.invalid', display_name: 'Back Door', role: 'SUPER_ADMIN' }],
      ['/staff/users/create', { email: 'in.by.the.back@example.invalid', display_name: 'Back Door', role: 'SALES' }],
      [`/staff/users/${salesId}/role`, { role: 'SUPER_ADMIN' }],
      [`/staff/users/${other}/role`, { role: 'SALES' }],
      [`/staff/users/${other}/disable`, {}],
      [`/staff/users/${other}/temporary-password`, {}],
      [`/staff/users/${other}/reset-two-factor`, {}],
      ['/staff/admin/roles', { name: 'Everything', 'g:backoffice.enter': 'ADMIN' }],
    ];
    for (const [path, fields] of posts) assert.equal((await H.post(PLAIN, path, fields)).status, 403, path);
    assert.equal(snapshot(), was, 'a refused request changed a login');
  });

  test('keeps the rest of Admin, with no link to what it cannot open', async () => {
    for (const path of ['/staff', '/staff?view=admin', '/staff/admin', '/staff/connections', '/staff/rules', '/staff/admin-settings',
      '/staff/compliance', '/staff/audit', '/staff/email-addresses', '/staff/settings']) {
      const r = await H.get(PLAIN, path);
      assert.equal(r.status, 200, path);
      assert.doesNotMatch(r.body, /href="\/staff\/(users|admin\/roles)|action="\/staff\/users/, `${path} offers a page this login cannot open`);
    }
    assert.match((await H.get(PLAIN, '/staff?view=admin')).body, /<td data-label="Role">super admin<\/td>[\s\S]*Only a super admin can add people/);
    assert.match((await H.get('admin', '/staff/admin')).body, /href="\/staff\/users"/);
  });

  test('cannot read the saved emails, which hold other people’s sign-in codes', () => {
    const admin: Actor = { id: 'u-a', role: 'ADMIN', business_id: null, disabled: false };
    assert.equal(can(admin, 'dev_outbox.read', { type: 'configuration', id: 'dev-outbox' }), false);
    assert.equal(can({ ...admin, super_admin: true }, 'dev_outbox.read', { type: 'configuration', id: 'dev-outbox' }), true);
    assert.equal(can({ ...admin, super_admin: true, disabled: true }, 'user.list', { type: 'user', id: 'u-a', role: 'ADMIN' }), false);
  });
});

describe('a super admin', () => {
  test('makes one of each, sees which is which, and the choice offers both', async () => {
    for (const [role, name] of [['ADMIN', 'Plain Admin'], ['SUPER_ADMIN', 'Second Super']] as const) {
      const r = await H.post('admin', '/staff/users/create', { email: `${role.toLowerCase()}.new@example.invalid`, display_name: name, role });
      assert.equal(r.status, 200, r.body);
    }
    const rows = S.staffList(H.made.app.db, H.actor('admin')).map((r) => r.user);
    assert.deepEqual(rows.filter((u) => u.email.includes('.new@')).map((u) => [u.role, u.super_admin]), [['ADMIN', false], ['ADMIN', true]]);
    const body = (await H.get('admin', '/staff/users')).body;
    const row = (email: string) => new RegExp(`${email.replace(/\./g, '\\.')}</span></td>\\s*<td data-label="Role"><span class="badge b-info">([^<]*)<`).exec(body)?.[1];
    assert.equal(row('super_admin.new@example.invalid'), 'Super admin');
    assert.equal(row('admin.new@example.invalid'), 'ADMIN');
    assert.match(body, /<option value="SUPER_ADMIN">Super admin<\/option>/);
  });

  test('gives the mark and takes it away: signed out each time, and in the audit log', async () => {
    assert.equal((await H.get(PLAIN, '/staff')).status, 200);
    assert.equal((await H.post('admin', `/staff/users/${salesId}/role`, { role: 'SUPER_ADMIN' })).status, 303);
    assert.deepEqual({ ...markOf(salesId) }, { role: 'ADMIN', super_admin: 1 });
    assert.equal((await H.get(PLAIN, '/staff')).status, 303, 'the old session was left running');
    assert.equal((await H.post('admin', `/staff/users/${salesId}/role`, { role: 'ADMIN' })).status, 303);
    assert.deepEqual({ ...markOf(salesId) }, { role: 'ADMIN', super_admin: 0 });
    // Straight from super admin to another role takes the mark with it.
    await H.post('admin', `/staff/users/${salesId}/role`, { role: 'SUPER_ADMIN' });
    await H.post('admin', `/staff/users/${salesId}/role`, { role: 'SALES' });
    assert.deepEqual({ ...markOf(salesId) }, { role: 'SALES', super_admin: 0 });
    const log = H.made.app.db.all<{ detail: string }>("SELECT detail FROM audit_log WHERE kind = 'ROLE_ASSIGNED' AND object_id = ? ORDER BY seq", [salesId]).map((r) => JSON.parse(r.detail) as unknown);
    assert.deepEqual(log, [{ from: 'ADMIN', to: 'SUPER_ADMIN' }, { from: 'SUPER_ADMIN', to: 'ADMIN' }, { from: 'ADMIN', to: 'SUPER_ADMIN' }, { from: 'SUPER_ADMIN', to: 'SALES' }]);
  });

  test('cannot take their own mark away, nor give it to a client', async () => {
    const me = H.actor('admin').id;
    const own = await H.post('admin', `/staff/users/${me}/role`, { role: 'ADMIN' });
    assert.equal(own.status, 400);
    assert.match(own.body, /you cannot change your own role/);
    assert.equal((await H.post('admin', `/staff/users/${clientId}/role`, { role: 'SUPER_ADMIN' })).status, 400);
    assert.deepEqual([markOf(me)?.super_admin, markOf(clientId)?.super_admin], [1, 0]);
  });
});

describe('the database', () => {
  test('keeps one super admin who can sign in, and refuses the mark on another role', async () => {
    const app = await testApp();
    const make = (n: string, role: 'ADMIN' | 'SALES', super_admin: boolean) =>
      createUser(app.db, app.now, { email: `${n}@invented.test`, display_name: n, role, super_admin, password_hash: 'x' }).id;
    const one = make('one', 'ADMIN', true);
    const plain = make('plain', 'ADMIN', false);
    assert.throws(() => make('sales', 'SALES', true), /a super admin is an Admin/);
    assert.throws(() => app.db.run('UPDATE users SET super_admin = 0 WHERE id = ?', [one]), /last super admin/);
    assert.throws(() => app.db.run("UPDATE users SET disabled_at = '2026-12-22' WHERE id = ?", [one]), /last super admin/);
    app.db.run("UPDATE users SET disabled_at = '2026-12-22' WHERE id = ?", [plain]);
    const two = make('two', 'ADMIN', true);
    app.db.run('UPDATE users SET super_admin = 0 WHERE id = ?', [one]);
    assert.throws(() => app.db.run('UPDATE users SET super_admin = 0 WHERE id = ?', [two]), /last super admin/);
  });

  test('the migration marks every Admin who can sign in, and nobody else', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, email_canonical TEXT, role TEXT, disabled_at TEXT)');
    db.exec("INSERT INTO users VALUES ('a','a@x','ADMIN',NULL),('b','b@x','ADMIN',NULL),('gone','g@x','ADMIN','2026-01-01'),('s','s@x','SALES',NULL)");
    db.exec(readFileSync(join(import.meta.dirname, '..', '..', 'migrations', '127-phase165-super-admin.sql'), 'utf8'));
    assert.deepEqual(db.prepare('SELECT id FROM users WHERE super_admin = 1 ORDER BY id').all().map((r) => r['id']), ['a', 'b']);
    db.close();
  });
});

describe('the first-admin command', () => {
  test('gives the mark, refuses while a super admin can sign in, and gives it back where none is left', async () => {
    const app = await testApp();
    const plain = createUser(app.db, app.now, { email: 'plain@invented.test', display_name: 'Plain', role: 'ADMIN', password_hash: 'x' });
    // An Admin without the mark cannot make logins, so does not stand in the way.
    const back = await makeFirstAdmin(app, { email: 'plain@invented.test', display_name: 'x', again: true });
    assert.equal(back.made, false);
    const marked = findById(app.db, plain.id);
    assert.ok(marked !== undefined && marked.super_admin);
    assert.equal(S.canAdminister(toActor(marked)), true);
    await assert.rejects(makeFirstAdmin(app, { email: 'other@invented.test', display_name: 'Other' }), FirstAdminError);
  });
});
