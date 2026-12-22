/**
 * PHASE 169, 22 DECEMBER 2026 — THE TEST WEBSITE LEFT EMPTY (tools/empty-test-website.ts). On a local file, never the
 * network: only the records go; the real logins still sign in; the next deploy adds nothing back; every back-office
 * screen opens with nothing in it; the copy puts it all back; and another database is refused.
 */
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { seed } from '../../src/app/seed.ts';
import { createApp } from '../../src/app/server.ts';
import { AuditLog } from '../../src/core/audit.ts';
import { Db } from '../../src/core/db.ts';
import { makeFirstAdmin } from '../../src/core/index.ts';
import { KEPT, run, tableCounts } from '../../tools/empty-test-website.ts';

const API = await import(new URL('../../../../../api/index.mjs', import.meta.url).href) as {
  seedOnce(made: unknown, seed: unknown): Promise<{ seeded: boolean; complete: boolean }>; lockSeedLogins(db: unknown, now: () => string): number;
};
const dir = mkdtempSync(join(tmpdir(), 'cb-169-'));
const file = join(dir, 'site.db');
const backups = join(dir, 'copies');
const boot = (f = file): ReturnType<typeof createApp> => createApp(f, { documentRoot: mkdtempSync(join(tmpdir(), 'cb-169-docs-')), twoFactor: 'off' });
const go = (args: string[], f = file, env = {}): ReturnType<typeof run> => run([...args, '--file', f], env, { backups });
const rows = (f: string): Record<string, number> => {
  const d = new Db(f);
  try { return tableCounts(d); } finally { d.close(); }
};
let password = '';

before(async () => {
  const made = await boot();
  assert.equal((await API.seedOnce(made, seed)).complete, true);
  API.lockSeedLogins(made.app.db, made.app.now);
  const d = made.app.db;
  const boss = await makeFirstAdmin(made.app, { email: 'boss@company.co.uk', display_name: 'The Boss', again: false });
  password = boss.password;
  const id = boss.user.id;
  const t = made.app.now();
  d.run("INSERT INTO recovery_codes (id, user_id, code_hash, made_at) VALUES ('rc1', ?, 'h', ?)", [id, t]);
  const invented = d.get<{ id: string }>("SELECT id FROM users WHERE email = 'admin@example.invalid'")?.id ?? '';
  d.run("INSERT INTO email_sender (id, display_name, address, reply_to, set_by, set_at) VALUES ('es-theirs', 'Our name', 'hello@company.co.uk', 'hello@company.co.uk', ?, ?)", [invented, t]);
  d.run("INSERT INTO recovery_codes (id, user_id, code_hash, made_at) VALUES ('rc2', ?, 'h', ?)", [invented, t]);
  d.run("UPDATE businesses SET contact_email = 'real@practice.co.uk' WHERE COALESCE(legal_name, name) LIKE 'Aldergate%'");
  made.close();
});

test('the list changes nothing and says what goes and who stays; no empty without --yes', async () => {
  const was = rows(file);
  const r = await go([]);
  assert.equal(r.code, 0);
  const said = r.lines.join('\n');
  assert.match(said, /6 {2}client companies/);
  assert.match(said, /somebody added them:\n\s+Aldergate/);
  assert.match(said, /boss@company\.co\.uk \(super admin\)/);
  assert.doesNotMatch(said, /example\.invalid/);
  assert.equal((await go(['--empty'])).code, 1);
  assert.deepEqual(rows(file), was);
});

test('another database, the live website and a site with no super admin left are refused', async () => {
  const other = join(dir, 'other.db');
  (await boot(other)).close();
  assert.match((await go(['--empty', '--yes'], other)).lines.join(' '), /Refused/);
  assert.match((await go(['--empty', '--yes'], file, { CAPREBATE_PRODUCTION: '1' })).lines.join(' '), /live website/);
  const copy = join(dir, 'nobody.db');
  copyFileSync(file, copy);
  const d = new Db(copy); d.run("UPDATE users SET email = 'boss@example.invalid' WHERE email = 'boss@company.co.uk'"); d.close();
  const was = rows(copy);
  assert.match((await go(['--empty', '--yes'], copy)).lines.join(' '), /no super admin/);
  assert.deepEqual(rows(copy), was);
});

test('emptied: the records gone, the logins and settings kept, a copy made, and put back exactly', async () => {
  const was = rows(file);
  const r = await go(['--empty', '--yes']);
  assert.equal(r.code, 0, r.lines.join('\n'));
  const now = rows(file);
  for (const [t, n] of Object.entries(now)) if (!KEPT.includes(t) && t !== 'schema_migrations' && t !== 'compliance_ref_series') assert.equal(n, t === 'audit_log' ? 1 : 0, t);
  assert.equal(now['schema_migrations'], was['schema_migrations']);
  const d = new Db(file);
  assert.deepEqual(d.all<{ email: string }>('SELECT email FROM users WHERE disabled_at IS NULL').map((u) => u.email), ['boss@company.co.uk']);
  assert.equal(d.all('SELECT id FROM users').length, 2, 'and the one that marks a test database, locked');
  assert.deepEqual(d.all<{ id: string }>('SELECT id FROM recovery_codes').map((x) => x.id), ['rc1']);
  assert.equal(d.get<{ set_by: string }>("SELECT set_by FROM email_sender WHERE id = 'es-theirs'")?.set_by, 'u-demo-readonly');
  assert.equal(new AuditLog(d).verify().intact, true);
  assert.throws(() => d.run('DELETE FROM audit_log'), 'its guards are back');
  d.close();

  const copies = readdirSync(backups);
  assert.equal(copies.length, 1);
  const copy = join(backups, copies[0] ?? '');
  assert.equal(statSync(copy).mode & 0o077, 0, 'nobody else on the computer can read it');
  assert.deepEqual(rows(copy), was);

  // Put back, onto a site half emptied as well as onto a finished one; never onto somebody else's.
  const half = join(dir, 'half.db');
  copyFileSync(file, half);
  assert.equal((await go(['--put-back', copy], half)).code, 1, 'not without --yes');
  assert.equal((await go(['--put-back', copy, '--yes'], half)).code, 0);
  assert.deepEqual(rows(half), was);
  const blank = join(dir, 'blank.db');
  assert.equal((await go(['--put-back', copy, '--yes'], blank)).code, 0);
  assert.deepEqual(rows(blank), was);
  const live = join(dir, 'live.db');
  const made = await boot(live);
  await makeFirstAdmin(made.app, { email: 'live@company.co.uk', display_name: 'Live', again: false });
  made.close();
  assert.match((await go(['--put-back', copy, '--yes'], live)).lines.join(' '), /Refused/);
});

test('the next deploy adds nothing back, the login works, and every back-office screen opens with nothing in it', async () => {
  const made = await boot();
  try {
    assert.deepEqual(await API.seedOnce(made, seed), { seeded: false, complete: true });
    assert.equal(API.lockSeedLogins(made.app.db, made.app.now), 0);
    assert.equal(made.app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM businesses')?.n, 0);
    // The temporary password is as it was; past that step, it is an ordinary login.
    made.app.db.run('UPDATE users SET password_temporary_until = NULL');
    await new Promise<void>((r) => made.server.listen(0, '127.0.0.1', () => r()));
    const a = made.server.address();
    const base = `http://127.0.0.1:${typeof a === 'object' && a !== null ? a.port : 0}`;
    const l = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'boss@company.co.uk', password }) });
    assert.equal(l.status, 200, await l.text());
    const cookie = l.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const seen = new Set<string>();
    const queue = ['/staff', '/staff/admin', '/staff/users', '/staff/finance', '/staff/connect-claude'];
    while (queue.length > 0) {
      const at = queue.shift() ?? '';
      if (seen.has(at) || seen.size > 250) continue;
      seen.add(at);
      made.app.db.run('DELETE FROM rate_limit_hits');
      const r = await fetch(base + at, { headers: { cookie } });
      const body = await r.text();
      assert.ok(r.status < 500, `${at}: ${r.status}`);
      queue.push(...[...body.matchAll(/href="(\/staff[^"#]*)/g)].map((m) => (m[1] ?? '').replace(/&amp;/g, '&')));
    }
    assert.ok(seen.size > 40, String(seen.size));
  } finally { made.close(); }
});
