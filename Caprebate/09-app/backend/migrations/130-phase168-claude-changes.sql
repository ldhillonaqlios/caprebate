-- ===========================================================================
-- 130 — A SUPER ADMIN'S CLAUDE MAY MAKE CHANGES                          Phase 168, 22 December 2026
--
-- Off on every connection until the super admin switches it on for that connection, in their own browser.
-- connector_changes holds a change Claude has filled in and nobody has agreed to yet. It holds what would be saved, so a
-- row lives half an hour at most: it is deleted when the change is made, cancelled or out of time. What was done is in
-- the audit log and in the record itself.
-- ===========================================================================

ALTER TABLE connector_grants ADD COLUMN writes INTEGER NOT NULL DEFAULT 0 CHECK (writes IN (0, 1));

CREATE TABLE connector_changes (
  id          TEXT PRIMARY KEY,
  grant_id    TEXT NOT NULL REFERENCES connector_grants(id),
  -- CHAT: may be made once the person says yes in Claude. CONFIRM: only by the person, on the Confirm page.
  level       TEXT NOT NULL CHECK (level IN ('CHAT', 'CONFIRM')),
  change      TEXT NOT NULL CHECK (json_valid(change)),
  expires_at  TEXT NOT NULL
) STRICT;

CREATE INDEX connector_changes_by_grant ON connector_changes (grant_id);
