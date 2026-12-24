-- ===========================================================================
-- 131 — A FILING PLAN FROM CLAUDE                                        Phase 172, 24 December 2026
--
-- Claude has read some documents in a chat and says where each one goes. It cannot send us the files, so a plan holds
-- no file: the person puts the files in, on our own page, and each goes through the website's own upload.
--
-- A plan holds file names and the reason given for each place, so it lives half an hour from when it was last used. It is
-- then deleted. What was filed is in the documents themselves and in the audit log.
-- ===========================================================================

CREATE TABLE connector_filings (
  id          TEXT PRIMARY KEY,
  grant_id    TEXT NOT NULL REFERENCES connector_grants(id),
  expires_at  TEXT NOT NULL
) STRICT;

CREATE INDEX connector_filings_by_grant ON connector_filings (grant_id);

CREATE TABLE connector_filing_lines (
  filing_id   TEXT NOT NULL REFERENCES connector_filings(id),
  n           INTEGER NOT NULL CHECK (n > 0),
  line        TEXT NOT NULL CHECK (json_valid(line)),
  -- SENDING: its file is being taken in right now, so a second press cannot file it twice.
  state       TEXT NOT NULL DEFAULT 'WAITING' CHECK (state IN ('WAITING', 'SENDING', 'FILED', 'LEFT_OUT')),
  document_id TEXT,
  PRIMARY KEY (filing_id, n)
) STRICT;
