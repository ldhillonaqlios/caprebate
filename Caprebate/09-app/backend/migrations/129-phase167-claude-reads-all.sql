-- ===========================================================================
-- 129 — A SUPER ADMIN'S CLAUDE READS EVERYTHING THEIR LOGIN READS        Phase 167, 22 December 2026
--
-- Marked on the connection when a super admin presses Allow, on a page that says so. A connection made before this keeps
-- what its page said then: no values, fees, notes or messages. It takes a new Connect and a new Allow to have more.
-- ===========================================================================

ALTER TABLE connector_grants ADD COLUMN reads_all INTEGER NOT NULL DEFAULT 0 CHECK (reads_all IN (0, 1));
