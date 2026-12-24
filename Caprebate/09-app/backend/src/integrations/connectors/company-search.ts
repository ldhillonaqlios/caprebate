/**
 * "FIND MY COMPANY" AT THE START OF THE ASSESSMENT — a search of Companies House by name.
 *
 * the owner: "with the am i eligible we should be asking for address and company name", and, for the first screen,
 * the company name with a search. The person types their business's name and presses "Find my company"; the SERVER
 * asks Companies House (its public search, /search/companies) and the page lists up to eight companies to choose from,
 * or "none of these". The page itself makes no call: every search is a form sent to this server, so the key stays here.
 *
 * WHAT IS KEPT FROM A RESULT, AND ONLY THAT: the company's name, its number, its status, its registered office's
 * POSTCODE and the type of its latest accounts — the source register's permitted fields for CH_COMPANY (company_number, company_status,
 * registered_office_postcode), and the name the person is choosing as their own. Never an officer, a director or an
 * address line. THE COMPANY'S TYPE ONLY WITH COMPANY_TYPE_FROM_REGISTER ON: the
 * register now lists `company_type` as a PROPOSED permitted field for the data protection officer to agree, and while
 * the switch is off it is not kept and the assessment asks the legal form, exactly as before.
 *
 * SWITCHED OFF, LIKE THE POSTCODE CHECK (postcode-check.ts), until three things are true: the free-tier gate is open
 * (the privacy notice published and linked), Companies House is named in that notice for THIS use (a visitor's own
 * search, before any engagement), and this switch is on. And the key must be in the key file. Until then the screen
 * has no "Find" button and the name is typed; nothing is sent.
 */

import { callOutside, type CallDeps } from './http.ts';
import type { GateStatus } from './registers.ts';
import type { SecretStore } from '../../core/index.ts';

export type CompanySearchConfig = {
  readonly enabled: boolean;
  /** Companies House is named in the published privacy notice for a visitor's own search at the assessment. */
  readonly named_in_privacy_notice: boolean;
  /** TESTING ONLY, as POSTCODE_CHECK's (postcode-check.ts): sent before the notice names the service. Absent is false. */
  readonly papers_waived_for_testing?: boolean;
  readonly waiver_record?: string | null;
};

/*
 * SWITCHED ON FOR TESTING, under the same
 * recorded waiver as the postcode check. The key is still needed: in the key file locally, and on the test website
 * COMPANIES_HOUSE_API_KEY in its settings (api/index.mjs reads it behind the test password). Without it there is no
 * "Find my company" button and the name is typed, as before.
 */
export const COMPANY_SEARCH: CompanySearchConfig = Object.freeze({
  enabled: true, named_in_privacy_notice: false,
  papers_waived_for_testing: true,
  waiver_record: 'The owner (Head of Business Development), 30 September 2026, in the chat with Claude: "switch on companies house and postcodes.io". The privacy notice is a draft and is not published; it does not yet name Companies House for this use. Test website, invented data only. Asked whether that is acceptable for testing: "yes its acceptable" (the owner, 30 September 2026).',
});

export type CompanyCandidate = {
  readonly name: string;
  readonly number: string;
  readonly status: string | null;
  readonly office_postcode: string | null;
  /** Companies House's company type ("ltd", "plc", "llp" ...). Kept ONLY with COMPANY_TYPE_FROM_REGISTER on. */
  readonly company_type?: string | null;
  /** The type of its latest accounts, from its profile ("dormant", "micro-entity" ...). Null when none
   *  is filed or the profile could not be read — not known, never "not dormant" (N4). */
  readonly accounts_type?: string | null;
};

/*
 * THE LOCKWOOD RUN, L2. "Find this company" offered LOCKWOOD SURGERY PRIME HEALTH LTD
 * first: the right name and postcode, but it files DORMANT accounts, so it has no tax for allowances to relieve, and
 * nothing on the screen said so. Each match now shows its status AND its accounts type, read from its profile
 * (/company/{company_number}: accounts.last_accounts.type), and a dormant company is flagged at once. One profile call
 * per match, at most eight, under the same key, switch and recorded waiver as the search, inside Companies House's
 * published 600 in five minutes. A profile that cannot be read leaves the accounts type not known, and the match is
 * still offered.
 */
export const COMPANY_SEARCH_PROFILE_LIMIT = 8;

/** The accounts type in a company profile's JSON, or null. */
export function accountsTypeOfProfile(body: string | null): string | null {
  if (body === null) return null;
  try {
    const p = JSON.parse(body) as { accounts?: { last_accounts?: { type?: unknown } } };
    const t = p.accounts?.last_accounts?.type;
    return typeof t === 'string' && /^[a-z-]{2,40}$/.test(t.trim()) ? t.trim() : null;
  } catch { return null; }
}

/** The accounts type in words, for the list of matches. */
export function accountsTypeWords(t: string | null | undefined): string | null {
  if (typeof t !== 'string' || t === '') return null;
  return `${t.replace(/-/g, ' ')} accounts`;
}

/*
 * WORD QUESTION 198 ("When Companies House says a client is an LLP, what kind of business
 * should our estimate treat it as?"), for the accountant, with the data protection officer's one-line change to the
 * permitted fields. Built on our recommendation and SWITCHED OFF until both have answered:
 *   "ltd" and "plc"  -> a company ("Limited company"), filled in for the person, who can still change it;
 *   "llp"            -> an LLP, taxed like a partnership — NEVER filled in silently: the person is asked to confirm it;
 *   anything else    -> asked, as today (an unlimited company, a guarantee company, a Scottish partnership …).
 * A type not known — absent, blank, or the switch off — is asked (N4). Off, nothing is kept and nothing changes.
 */
export const COMPANY_TYPE_FROM_REGISTER: { readonly enabled: boolean; readonly question: number } = Object.freeze({
  enabled: false, question: 198,
});

export type EntityFromType = { readonly entity: 'ltd' | 'llp'; readonly confirm: boolean } | null;

/** What a Companies House company type tells the assessment's "what kind of business" — or null where it is asked. */
export function entityFromCompanyType(type: unknown, cfg: { readonly enabled: boolean } = COMPANY_TYPE_FROM_REGISTER): EntityFromType {
  if (cfg.enabled !== true || typeof type !== 'string') return null;
  const t = type.trim().toLowerCase();
  if (t === 'ltd' || t === 'plc') return { entity: 'ltd', confirm: false };
  if (t === 'llp') return { entity: 'llp', confirm: true };
  return null;
}

export type CompanySearch =
  | { readonly state: 'FOUND'; readonly candidates: readonly CompanyCandidate[] }
  | { readonly state: 'NONE' }
  | { readonly state: 'NOT_SEARCHED'; readonly why: string };

/** What must be true before a name is sent, in plain words. Empty means it can be sent. */
export function companySearchMissing(cfg: CompanySearchConfig, gate: GateStatus, secrets: SecretStore): string[] {
  const out: string[] = [];
  const waived = cfg.papers_waived_for_testing === true;
  if (!gate.free_enabled && !waived) out.push('Publish the privacy notice and link it from the assessment.');
  if (cfg.named_in_privacy_notice !== true && !waived) out.push('Name Companies House in the privacy notice, for a visitor’s own search.');
  if (cfg.enabled !== true) out.push('Then switch the company search on.');
  if ((secrets.forOwner('COMPANIES_HOUSE').get('COMPANIES_HOUSE_API_KEY') ?? '').trim() === '') out.push('Put the Companies House key in the key file.');
  return out;
}

/** Whether the "Find my company" button is shown at all. */
export function companySearchOffered(cfg: CompanySearchConfig, gate: GateStatus, secrets: SecretStore): boolean {
  return companySearchMissing(cfg, gate, secrets).length === 0;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const NUMBER = /^(\d{8}|[A-Z]{2}\d{6})$/;
const POSTCODE = /^[A-Z]{1,2}[0-9][A-Z0-9]? ?[0-9][A-Z]{2}$/i;

export async function searchCompanies(i: {
  readonly name: string;
  readonly gate: GateStatus;
  readonly deps: CallDeps;
  readonly secrets: SecretStore;
  /** Who asked, for the call's audit row: a member of staff through Claude (Phase 171). Absent for a visitor. */
  readonly who?: { readonly id: string; readonly role: string };
  /** TESTS ONLY. Absent, COMPANY_SEARCH governs, and it is off. */
  readonly config?: CompanySearchConfig;
  /** TESTS ONLY. Absent, COMPANY_TYPE_FROM_REGISTER governs, and it is off. */
  readonly typeConfig?: { readonly enabled: boolean };
}): Promise<CompanySearch> {
  const keepType = (i.typeConfig ?? COMPANY_TYPE_FROM_REGISTER).enabled === true;
  const missing = companySearchMissing(i.config ?? COMPANY_SEARCH, i.gate, i.secrets);
  if (missing.length > 0) return { state: 'NOT_SEARCHED', why: missing.join(' ') };
  const q = i.name.trim().replace(/\s+/g, ' ');
  if (q.length < 2) return { state: 'NOT_SEARCHED', why: 'Type at least two letters of the name.' };
  if (q.length > 160) return { state: 'NOT_SEARCHED', why: 'That name is longer than a company name can be.' };
  const key = i.secrets.forOwner('COMPANIES_HOUSE').get('COMPANIES_HOUSE_API_KEY') ?? '';
  const r = await callOutside(i.deps, {
    service_id: 'COMPANIES_HOUSE', endpoint: '/search/companies', query: { q, items_per_page: '8' },
    headers: { authorization: 'Basic ' + Buffer.from(`${key}:`).toString('base64') },
    actor_id: i.who?.id ?? null, actor_role: i.who?.role ?? null, claim_id: null,
    gate: { free_gate_open: i.gate.free_enabled, engagement_signed: false, switched_on: true },
  });
  if (r.outcome !== 'OK' || r.body === null) return { state: 'NOT_SEARCHED', why: 'We could not search Companies House just now. Type the name and carry on.' };
  let items: unknown;
  try { items = (JSON.parse(r.body) as { items?: unknown }).items; } catch { items = undefined; }
  if (!Array.isArray(items)) return { state: 'NOT_SEARCHED', why: 'We could not read Companies House’s answer. Type the name and carry on.' };
  const candidates: CompanyCandidate[] = [];
  for (const it of items.slice(0, 8)) {
    const o = it !== null && typeof it === 'object' ? it as Record<string, unknown> : {};
    const number = str(o['company_number'])?.toUpperCase() ?? null;
    const name = str(o['title']);
    if (number === null || name === null || !NUMBER.test(number)) continue;
    const addr = o['address'] !== null && typeof o['address'] === 'object' ? o['address'] as Record<string, unknown> : {};
    const pc = str(addr['postal_code']);
    const candidate: CompanyCandidate = { name, number, status: str(o['company_status']), office_postcode: pc !== null && POSTCODE.test(pc) ? pc.toUpperCase() : null };
    candidates.push(keepType ? { ...candidate, company_type: str(o['company_type']) } : candidate);
  }
  if (candidates.length === 0) return { state: 'NONE' };
  // Each match's accounts type, from its profile, one call each.
  const withAccounts: CompanyCandidate[] = [];
  for (const [n, c] of candidates.entries()) {
    if (n >= COMPANY_SEARCH_PROFILE_LIMIT) { withAccounts.push({ ...c, accounts_type: null }); continue; }
    const p = await callOutside(i.deps, {
      service_id: 'COMPANIES_HOUSE', endpoint: '/company/{company_number}', params: { company_number: c.number },
      headers: { authorization: 'Basic ' + Buffer.from(`${key}:`).toString('base64') },
      actor_id: i.who?.id ?? null, actor_role: i.who?.role ?? null, claim_id: null,
      gate: { free_gate_open: i.gate.free_enabled, engagement_signed: false, switched_on: true },
    });
    withAccounts.push({ ...c, accounts_type: p.outcome === 'OK' ? accountsTypeOfProfile(p.body) : null });
  }
  return { state: 'FOUND', candidates: withAccounts };
}
