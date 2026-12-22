-- ===========================================================================
-- 127 — A SUPER ADMIN LEVEL ABOVE ADMIN                                                    Phase 165, 22 December 2026
--
-- Until now every Admin could add people, give roles and make other Admins. Now only a super admin can. A super admin
-- IS an Admin (role 'ADMIN') with this mark on the login, so every rule that asks for the Admin role is unchanged.
--
-- EVERY ADMIN WHO CAN SIGN IN WHEN THIS RUNS IS MARKED, so nobody loses anything and nobody is locked out. A super admin
-- then takes the mark off anyone who should not have it, on Users and roles.
--
-- The database itself refuses the mark on any other role, and refuses to leave no super admin who can sign in.
-- The one exception: the invented logins (example.invalid), which the test website turns off each time it starts.
-- ===========================================================================

ALTER TABLE users ADD COLUMN super_admin INTEGER NOT NULL DEFAULT 0 CHECK (super_admin IN (0, 1));

UPDATE users SET super_admin = 1 WHERE role = 'ADMIN' AND disabled_at IS NULL;

CREATE TRIGGER users_super_admin_is_an_admin_insert BEFORE INSERT ON users
WHEN NEW.super_admin = 1 AND NEW.role <> 'ADMIN'
BEGIN SELECT RAISE(ABORT, 'a super admin is an Admin'); END;

CREATE TRIGGER users_super_admin_is_an_admin_update BEFORE UPDATE ON users
WHEN NEW.super_admin = 1 AND NEW.role <> 'ADMIN'
BEGIN SELECT RAISE(ABORT, 'a super admin is an Admin'); END;

CREATE TRIGGER users_keep_one_super_admin BEFORE UPDATE ON users
WHEN OLD.super_admin = 1 AND OLD.disabled_at IS NULL AND (NEW.super_admin = 0 OR NEW.disabled_at IS NOT NULL)
  AND OLD.email_canonical NOT LIKE '%@example.invalid'
  AND NOT EXISTS (SELECT 1 FROM users WHERE super_admin = 1 AND disabled_at IS NULL AND id <> OLD.id)
BEGIN SELECT RAISE(ABORT, 'the last super admin stays: make another first'); END;
