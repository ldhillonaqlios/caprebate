-- ===========================================================================
-- 126 — ONLINE EVIDENCE FOR A LINE'S RATE                                                  Phase 164c, 15 December 2026
--
-- The closest-match engine (src/modules/survey/match-engine.ts) can propose a rate worked out from prices found online,
-- when BCIS has no item for a line. This is where what was found is kept: what the page said, the price, whether it
-- includes VAT, the web address, the day it was seen, and who found it. The pack itself never goes on the web.
--
--   survey_pack_web_evidence   one row per price found. Never edited, never deleted.
--   survey_pack_web_withdrawn  a price taken back, with a reason. The evidence row stays; the engine ignores it.
--
-- A price found online is today's price. The pack brings it back to the purchase date with the BCIS index, like any rate
-- priced at another day. VAT: a price that says nothing about VAT is kept but not used until it is known.
-- ===========================================================================

CREATE TABLE survey_pack_web_evidence (
  id          TEXT PRIMARY KEY,
  pack_id     TEXT NOT NULL REFERENCES survey_packs(id),
  -- The fixture list's id of the line the price is for ('LS-MP-003').
  line_key    TEXT NOT NULL CHECK (length(trim(line_key)) BETWEEN 1 AND 40),
  what        TEXT NOT NULL CHECK (length(trim(what)) BETWEEN 1 AND 200),
  -- In pence, one unit of `per`, as the page showed it (before any VAT is taken off).
  price_pence INTEGER NOT NULL CHECK (price_pence > 0 AND price_pence <= 100000000000),
  per         TEXT NOT NULL CHECK (per IN ('ITEM','SYSTEM','M2','M','POINT')),
  vat         TEXT NOT NULL CHECK (vat IN ('EXCL','INCL','UNKNOWN')),
  kind        TEXT NOT NULL CHECK (kind IN ('PRODUCT_PRICE','COST_GUIDE','SUPPLIER_QUOTE_PUBLISHED')),
  source_name TEXT NOT NULL CHECK (length(trim(source_name)) BETWEEN 1 AND 120),
  source_url  TEXT NOT NULL CHECK (source_url GLOB 'https://*' AND length(source_url) <= 500),
  seen_on     TEXT NOT NULL CHECK (seen_on GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  note        TEXT CHECK (note IS NULL OR length(note) <= 500),
  -- Who or what found it: a person's name, or "Claude (AI)". The surveyor still checks.
  found_by    TEXT NOT NULL CHECK (length(trim(found_by)) BETWEEN 1 AND 80),
  by_user     TEXT NOT NULL REFERENCES users(id),
  at          TEXT NOT NULL
) STRICT;

CREATE INDEX survey_pack_web_evidence_by_line ON survey_pack_web_evidence (pack_id, line_key);

CREATE TRIGGER survey_pack_web_evidence_never_edited BEFORE UPDATE ON survey_pack_web_evidence
BEGIN SELECT RAISE(ABORT, 'online evidence is never edited: withdraw it and add a new one'); END;
CREATE TRIGGER survey_pack_web_evidence_never_deleted BEFORE DELETE ON survey_pack_web_evidence
BEGIN SELECT RAISE(ABORT, 'online evidence is never deleted: withdraw it'); END;

CREATE TABLE survey_pack_web_withdrawn (
  evidence_id TEXT PRIMARY KEY REFERENCES survey_pack_web_evidence(id),
  reason      TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  by_user     TEXT NOT NULL REFERENCES users(id),
  at          TEXT NOT NULL
) STRICT;

CREATE TRIGGER survey_pack_web_withdrawn_never_edited BEFORE UPDATE ON survey_pack_web_withdrawn
BEGIN SELECT RAISE(ABORT, 'a withdrawal is never edited'); END;
CREATE TRIGGER survey_pack_web_withdrawn_never_deleted BEFORE DELETE ON survey_pack_web_withdrawn
BEGIN SELECT RAISE(ABORT, 'a withdrawal is never deleted'); END;
