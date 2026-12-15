/**
 * THE CLOSEST-MATCH ENGINE. 15 December 2026, Phase 164b, from the Lockwood mock trial and Lakhbir's question:
 * "if there are estimates with no BCIS data, can we not pull something which is the closest to the match?"
 *
 * WHAT IT DOES. For a pack line with no rate, it looks in the BCIS data already loaded for the nearest evidence and
 * proposes it, in four tiers, each labelled so a reader can tell what it is:
 *
 *   ITEM          BCIS prices this very item (its Schedule of rates). Source type BCIS.
 *   WEB           Prices found online for this line, each recorded with its page and day (Phase 164c). The median, before
 *                 VAT, at the day it was seen: the pack brings it back to the purchase date by the BCIS index, as it does any
 *                 rate priced at another day. Source type ESTIMATE. It comes after an exact BCIS item (BCIS is the price
 *                 book) and before a nearby item or an element share, since it is a price for this very thing.
 *   RELATED_ITEM  BCIS prices a nearby item. The difference is said. Source type ESTIMATE.
 *   ELEMENT       No item. The average for the building element the line sits in, as a lump sum shared by the lines
 *                 that sit in it. A ceiling, not a price. Source type ESTIMATE.
 *   INSIDE        The line is probably already counted in another line. Nothing is added.
 *   NONE          Nothing in BCIS fits. No number is made up: a quotation is needed.
 *
 * WHAT IT NEVER DOES. It never enters a rate. It only proposes: the surveyor accepts, through the same entry as any typed
 * rate (src/modules/survey/survey-pack.ts, acceptMatch), with their name and a reason. It never matches on a word alone
 * (the Lockwood fire alarm "match" in BCIS was a testing service, and "intruder" finds anti-intruder fencing): every
 * rule says which words rule an item out. A line with no rule gets no proposal.
 *
 * THE STATISTIC is the median, the cautious one (Lakhbir, 15 December 2026). Where the data holds no median, the mean is
 * used and the words say so.
 *
 * Pure: no database, no clock, no file. The pack passes in the loaded BCIS data and the line facts.
 */
import { baseWords, normCode, type BcisData, type BcisItem } from './bcis-data.ts';

export const ESTIMATE_STATISTIC: 'median' | 'mean' = 'median';

export type MatchTier = 'ITEM' | 'WEB' | 'RELATED_ITEM' | 'ELEMENT' | 'INSIDE' | 'NONE';

export type MatchRule = {
  /** The fixture list's id. */
  readonly line: string;
  /** Lines in one family share one element's average. */
  readonly family?: string;
  readonly item?: {
    /** Every group must be met; a group is met by any one of its words (lower case, found anywhere in the description). */
    readonly terms: readonly (readonly string[])[];
    /** Any of these rules an item out, whatever else it says. */
    readonly avoid: readonly string[];
    /** Items with these words come first, if any have them. */
    readonly prefer?: readonly string[];
    /** True: the item is this very thing. False: a near one, and `difference` says how it differs. */
    readonly same: boolean;
    readonly difference: string;
  };
  readonly element?: { readonly code: string; readonly name: string };
  readonly inside?: { readonly line: string; readonly why: string };
};

const FAKE_SERVICES = ['testing', 'test and report', 'inspection', 'survey', 'maintenance', 'removal', 'demolition', 'disposal'] as const;

/** The rules. One per fixture line the engine knows; a line not here gets no proposal. */
export const MATCH_RULES: readonly MatchRule[] = Object.freeze([
  { line: 'LS-MP-001', family: 'sanitary', element: { code: '5.1', name: 'Sanitary installations' },
    item: { terms: [['lavatory basin', 'wash basin', 'washbasin']], avoid: [...FAKE_SERVICES], same: false,
      difference: 'a basin only; no baths, showers or fittings' } },
  { line: 'LS-GP-001', family: 'sanitary', element: { code: '5.1', name: 'Sanitary installations' },
    item: { terms: [['lavatory basin', 'wash basin', 'washbasin']], avoid: [...FAKE_SERVICES], same: false,
      difference: 'a standard basin, not a clinical one' } },
  { line: 'LS-MP-002', family: 'fittings', element: { code: '4', name: 'Fittings, furnishings and equipment' },
    item: { terms: [['worktop', 'reception desk', 'fitted furniture', 'fitted unit', 'kitchen unit']], avoid: ['street', 'door', 'light', 'under cabinet', ...FAKE_SERVICES], same: false, difference: 'units only' } },
  { line: 'LS-GP-003', family: 'fittings', element: { code: '4', name: 'Fittings, furnishings and equipment' },
    item: { terms: [['worktop', 'fitted furniture', 'fitted unit']], avoid: ['street', 'door', 'light', 'under cabinet', ...FAKE_SERVICES], same: false, difference: 'units only' } },
  { line: 'LS-MP-003', family: 'fire', element: { code: '5.11', name: 'Fire and lightning protection' },
    item: { terms: [['fire alarm', 'smoke detector', 'fire detection']], avoid: [...FAKE_SERVICES], same: true, difference: '' } },
  { line: 'LS-MP-005', family: 'comms-security', element: { code: '5.12', name: 'Communications and security' },
    item: { terms: [['intruder', 'burglar']], avoid: ['fenc', 'chain link', 'anti-intruder', ...FAKE_SERVICES], same: true, difference: '' } },
  { line: 'LS-MP-007', family: 'comms-security', element: { code: '5.12', name: 'Communications and security' },
    item: { terms: [['access control', 'door entry', 'intercom', 'fob']], avoid: [...FAKE_SERVICES], same: true, difference: '' } },
  { line: 'LS-MP-008', family: 'comms-security', element: { code: '5.12', name: 'Communications and security' },
    item: { terms: [['data outlet', 'data cabling', 'cat 5', 'cat 6', 'cat5', 'cat6', 'structured cabling']], avoid: [...FAKE_SERVICES], same: true, difference: '' } },
  { line: 'LS-GP-005', family: 'comms-security', element: { code: '5.12', name: 'Communications and security' },
    item: { terms: [['patient call', 'nurse call', 'check-in kiosk', 'calling system']], avoid: [...FAKE_SERVICES], same: true, difference: '' } },
  { line: 'LS-GP-006', family: 'comms-security', element: { code: '5.12', name: 'Communications and security' },
    item: { terms: [['telephone system', 'pbx', 'telephone exchange', 'handset']], avoid: ['socket', 'master', 'faceplate', ...FAKE_SERVICES], same: true, difference: '' } },
  { line: 'LS-MP-012',
    item: { terms: [['carpet']], avoid: ['underlay', 'edge', 'riser', 'tread', 'landing', 'winder', 'cutting', ...FAKE_SERVICES], prefer: ['plain', 'floors'], same: true, difference: '' } },
  { line: 'LS-GP-002', inside: { line: 'LS-SR-001', why: 'Examination lamps are normally part of the electrical system, which has its own line' } },
  { line: 'LS-GP-011' },
] satisfies readonly MatchRule[]);

export type MatchLine = {
  readonly id: string;
  readonly removed: boolean;
  readonly qty_milli: number | null;
  readonly rate_pence: number | null;
  /** The line's rebuild cost where it has one (quantity × rate), in pence. */
  readonly cost_pence: number | null;
};

/** One price found online for a line (survey_pack_web_evidence, migration 126). */
export type WebPrice = {
  readonly id: string;
  readonly line: string;
  readonly what: string;
  /** In pence, one unit of `per`, as the page showed it. */
  readonly price_pence: number;
  readonly per: 'ITEM' | 'SYSTEM' | 'M2' | 'M' | 'POINT';
  readonly vat: 'EXCL' | 'INCL' | 'UNKNOWN';
  readonly kind: 'PRODUCT_PRICE' | 'COST_GUIDE' | 'SUPPLIER_QUOTE_PUBLISHED';
  readonly source_name: string;
  readonly seen_on: string;
};

export type MatchContext = {
  readonly data: BcisData;
  /** Prices found online, for any lines. */
  readonly evidence?: readonly WebPrice[];
  /** The factor that brings a price at the given day back to the pack's day, or null where the index cannot. */
  readonly index_back?: (from: string) => number | null;
  /** The BCIS building function the pack is priced for. */
  readonly type_name: string;
  readonly gia_milli: number | null;
  /** Location factor × index factor, as the pack's own drafts use. */
  readonly k: number;
  /** The day the proposed rate is priced at, or null. */
  readonly priced_at: string | null;
  readonly statistic?: 'median' | 'mean';
};

export type Match = {
  readonly line: string;
  readonly tier: MatchTier;
  /** How much of a thing the proposal is entered with: the line's own quantity for an item, one for a lump sum. */
  readonly qty_milli: number | null;
  /** In pence a unit. */
  readonly rate_pence: number | null;
  readonly amount_pence: number | null;
  /** The source type to enter it under, or null where nothing is proposed. */
  readonly basis: 'BCIS' | 'ESTIMATE' | null;
  /** Up to 200 characters: goes in the rate's reference. */
  readonly ref: string;
  /** Plain words for the page. */
  readonly words: string;
  readonly matched: string;
  readonly difference: string;
  readonly confidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';
  readonly ceiling: boolean;
  /** Whether the surveyor can accept it as it stands. */
  readonly acceptable: boolean;
  /** The day to enter the rate at where it is not the pack's usual day (a price found online is priced the day it was seen). */
  readonly priced_at?: string | null;
};

const pounds = (p: number) => `£${(p / 100).toLocaleString('en-GB', { maximumFractionDigits: 2, minimumFractionDigits: p % 100 === 0 ? 0 : 2 })}`;
const lower = (s: string) => s.toLowerCase();

/** The items that fit a rule: every group met, no word ruled out. Best first. */
export function candidateItems(rule: NonNullable<MatchRule['item']>, items: readonly BcisItem[]): BcisItem[] {
  const fits = items.filter((it) => {
    const d = lower(`${it.description}`);
    if (rule.avoid.some((w) => d.includes(w))) return false;
    return rule.terms.every((group) => group.some((w) => d.includes(w)));
  });
  const pref = rule.prefer ?? [];
  const first = pref.length === 0 ? fits : fits.filter((it) => pref.some((w) => lower(it.description).includes(w)));
  return (first.length > 0 ? first : fits).slice().sort((a, b) => a.rate_pence - b.rate_pence);
}

/** The middle one of the candidates, the lower of the two where there are two. */
const middle = (c: readonly BcisItem[]): BcisItem | null => (c.length === 0 ? null : (c[Math.floor((c.length - 1) / 2)] as BcisItem));

/** Cut at a word, not in the middle of one. */
function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const at = cut.lastIndexOf(' ');
  return (at > n / 2 ? cut.slice(0, at) : cut).replace(/[;,:\s]+$/, '');
}

/** The sentence of the items' heading that says what BCIS adjusted the rates for, or nothing. */
const factorOf = (note: string | null | undefined): string => (note ?? '').match(/Adjustment factor\s*[\d.]*\d(?:\s*\([^)]*\))?/i)?.[0].trim() ?? '';

function refFor(parts: readonly string[]): string {
  const s = parts.filter((p) => p !== '').join('. ');
  return s.length <= 200 ? s : `${s.slice(0, 197)}...`;
}


/* ---- PRICES FOUND ONLINE (Phase 164c) ---- */

/** The standard rate of VAT. A price that includes it is taken back to the price before it. */
const VAT_RATE_PCT = 20;
const UNIT_WORDS: Readonly<Record<WebPrice['per'], string>> = Object.freeze({ ITEM: 'each', SYSTEM: 'for a system', M2: 'a square metre', M: 'a metre', POINT: 'a point' });
const UNIT_SHORT: Readonly<Record<WebPrice['per'], string>> = Object.freeze({ ITEM: 'item', SYSTEM: 'system', M2: 'm2', M: 'metre', POINT: 'point' });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export const dayWords = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m === null ? iso : `${String(Number(m[3]))} ${MONTHS[Number(m[2]) - 1] ?? ''} ${m[1]}`;
};

/** A page's price before VAT, in pence. */
export const beforeVat = (e: Pick<WebPrice, 'price_pence' | 'vat'>): number => (e.vat === 'INCL' ? Math.round((e.price_pence * 100) / (100 + VAT_RATE_PCT)) : e.price_pence);

/** The median; the middle two are averaged where there are two. */
function medianOf(nums: readonly number[]): number {
  const a = nums.slice().sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 === 1 ? (a[mid] as number) : Math.round(((a[mid - 1] as number) + (a[mid] as number)) / 2);
}

type WebResult = { readonly m: Match; readonly back_pence: number | null } | { readonly note: string };

/**
 * The proposal from prices found online for one line. Prices that do not say whether VAT is in them are kept but not
 * used. Prices in different units are not mixed: the biggest group is used, and a tie means no proposal. The median of
 * what is left, before VAT, is the rate. One price is a weak match; two or more from two different places a fair one.
 */
function webFor(line: MatchLine, rows: readonly WebPrice[], ctx: MatchContext): WebResult | null {
  if (rows.length === 0) return null;
  const usable = rows.filter((r) => r.vat !== 'UNKNOWN');
  const unknown = rows.length - usable.length;
  const unknownNote = unknown === 0 ? '' : `${String(unknown)} online price${unknown === 1 ? '' : 's'} left out: the page does not say if VAT is in ${unknown === 1 ? 'it' : 'them'}.`;
  if (usable.length === 0) return { note: unknownNote };
  const groups = new Map<WebPrice['per'], WebPrice[]>();
  for (const r of usable) groups.set(r.per, [...(groups.get(r.per) ?? []), r]);
  const sizes = [...groups.values()].map((g) => g.length).sort((a, b) => b - a);
  if (sizes.length > 1 && sizes[0] === sizes[1]) return { note: `Online prices are in different units, so none is used. Withdraw the ones that do not fit, or find more in one unit.${unknownNote === '' ? '' : ` ${unknownNote}`}` };
  const group = [...groups.values()].sort((a, b) => b.length - a.length)[0] as WebPrice[];
  const per = (group[0] as WebPrice).per;
  const mid = medianOf(group.map(beforeVat));
  const day = group.map((g) => g.seen_on).sort().pop() as string;
  const qty_milli = per === 'SYSTEM' ? 1000 : line.qty_milli;
  const amount = qty_milli === null ? null : Math.round((mid * qty_milli) / 1000);
  const names = [...new Set(group.map((g) => g.source_name))];
  const supplyOnly = group.every((g) => g.kind === 'PRODUCT_PRICE');
  const confidence = group.length >= 2 && names.length >= 2 ? 'MEDIUM' : 'LOW';
  const shown = names.slice(0, 3).map((n) => clip(n, 30)).join(', ') + (names.length > 3 ? ` and ${String(names.length - 3)} more` : '');
  const ref = refFor([`Online prices seen ${dayWords(day)}: ${shown}`, `${group.length > 1 ? 'Median' : 'Price'} ${pounds(mid)} before VAT, ${UNIT_SHORT[per]}`, supplyOnly ? 'Supply only, fitting not included' : '']);
  const lastDay = group.map((g) => g.seen_on).sort()[0] as string;
  const span = lastDay === day ? `seen on ${dayWords(day)}` : `seen from ${dayWords(lastDay)} to ${dayWords(day)}`;
  const words = `${group.length === 1 ? 'One price was' : `${String(group.length)} prices were`} found online, ${span}. ${group.length === 1 ? 'It is' : 'The median is'} ${pounds(mid)} ${UNIT_WORDS[per]}, before VAT. `
    + `${supplyOnly ? 'It is the product only, not fitting. ' : ''}${amount === null ? 'Record how many there are. ' : `For ${per === 'SYSTEM' ? 'one system' : String((qty_milli ?? 0) / 1000)} that is ${pounds(amount)}. `}`
    + `It is the price on that day. The pack brings it back to the purchase date by the BCIS index. Open the pages and check them before you use it.${unknownNote === '' ? '' : ` ${unknownNote}`}`;
  const factor = ctx.index_back === undefined ? null : ctx.index_back(day);
  return { back_pence: amount === null || factor === null ? null : Math.round(amount * factor),
    m: { line: line.id, tier: 'WEB', qty_milli, rate_pence: mid, amount_pence: amount, basis: 'ESTIMATE', ref, words, matched: clip((group[0] as WebPrice).what, 160),
      difference: supplyOnly ? 'a product price, fitting not included' : '', confidence, ceiling: false, acceptable: amount !== null && mid > 0, priced_at: day } };
}

/**
 * The proposals for every line that has no rate. Lines in one family share one element's average, so the answer for a line
 * does not depend on which of its family has been accepted first: what is already priced, or proposed by item, is taken
 * off the element's total, and what is left is shared equally between the lines that still need it.
 */
export function matchLines(lines: readonly MatchLine[], ctx: MatchContext): Match[] {
  const stat = ctx.statistic ?? ESTIMATE_STATISTIC;
  const items = ctx.data.items ?? [];
  const byId = new Map(lines.map((l) => [l.id, l] as const));
  const open = (l: MatchLine | undefined): l is MatchLine => l !== undefined && !l.removed && l.rate_pence === null;

  // Pass 1: the item tiers.
  type Pass1 = { rule: MatchRule; line: MatchLine; item: BcisItem | null; amount: number | null; web: WebResult | null };
  const pass1: Pass1[] = [];
  for (const rule of MATCH_RULES) {
    const line = byId.get(rule.line);
    if (line === undefined || line.removed) continue;
    const found = rule.item === undefined ? null : middle(candidateItems(rule.item, items));
    const amount = found === null || line.qty_milli === null ? null : Math.round((found.rate_pence * line.qty_milli) / 1000);
    pass1.push({ rule, line, item: found, amount, web: webFor(line, (ctx.evidence ?? []).filter((e) => e.line === line.id), ctx) });
  }
  // A line with prices found online but no rule of its own is still proposed.
  for (const id of new Set((ctx.evidence ?? []).map((e) => e.line))) {
    const line = byId.get(id);
    if (line === undefined || line.removed || pass1.some((p) => p.line.id === id)) continue;
    pass1.push({ rule: { line: id }, line, item: null, amount: null, web: webFor(line, (ctx.evidence ?? []).filter((e) => e.line === id), ctx) });
  }

  // The element envelope for each family, and what is already taken out of it.
  const elementRate = (code: string): { pence: number; used: 'median' | 'mean' } | null => {
    const e = ctx.data.elements.find((x) => x.type_name.toLowerCase() === ctx.type_name.toLowerCase() && normCode(x.code) === normCode(code));
    if (e === undefined) return null;
    if (stat === 'median' && e.median_pence !== undefined && e.median_pence !== null) return { pence: e.median_pence, used: 'median' };
    return { pence: e.rate_pence, used: 'mean' };
  };
  const envelope = (code: string): { pence: number; used: 'median' | 'mean' } | null => {
    const r = elementRate(code);
    if (r === null || ctx.gia_milli === null) return null;
    return { pence: Math.round((r.pence * ctx.gia_milli * ctx.k) / 1000), used: r.used };
  };
  const families = new Map<string, Pass1[]>();
  for (const p of pass1) if (p.rule.family !== undefined) families.set(p.rule.family, [...(families.get(p.rule.family) ?? []), p]);

  const out: Match[] = [];
  for (const p of pass1) {
    const { rule, line } = p;
    if (!open(line)) continue;
    // An exact BCIS item with a count wins; after it, prices found online for this very line.
    const itemWins = rule.item !== undefined && rule.item.same && p.item !== null && p.amount !== null;
    if (!itemWins && p.web !== null && 'm' in p.web) { out.push(p.web.m); continue; }
    const note = p.web !== null && 'note' in p.web ? p.web.note : '';
    const emit = (m: Match): void => { out.push(note === '' ? m : { ...m, words: `${m.words} ${note}` }); };
    // INSIDE
    if (rule.inside !== undefined) {
      const other = byId.get(rule.inside.line);
      emit({ line: line.id, tier: 'INSIDE', qty_milli: null, rate_pence: null, amount_pence: 0, basis: null, ref: '', matched: rule.inside.line,
        words: `${rule.inside.why}. Check that it is not counted twice before you add anything.${other !== undefined && other.cost_pence === null ? ' That line has no cost yet.' : ''}`,
        difference: '', confidence: 'NONE', ceiling: false, acceptable: false });
      continue;
    }
    // ITEM / RELATED_ITEM
    if (rule.item !== undefined && p.item !== null) {
      const it = p.item;
      const same = rule.item.same;
      const ref = refFor([same ? `BCIS Schedule of rates ${it.code}, ${clip(it.description, 100)}` : `Related BCIS item ${it.code}, ${clip(it.description, 70)}. Not the same: ${rule.item.difference}`,
        factorOf(ctx.data.items_note)]);
      const words = same
        ? `BCIS prices this item: ${it.description}. It is ${pounds(it.rate_pence)} each${p.amount === null ? '. Record how many there are' : `, ${pounds(p.amount)} for ${String(line.qty_milli === null ? 0 : line.qty_milli / 1000)}`}.`
        : `BCIS prices a nearby item: ${it.description}. It is ${pounds(it.rate_pence)} each${p.amount === null ? '. Record how many there are' : `, ${pounds(p.amount)} for ${String(line.qty_milli === null ? 0 : line.qty_milli / 1000)}`}. It is not the same: ${rule.item.difference}.`;
      emit({ line: line.id, tier: same ? 'ITEM' : 'RELATED_ITEM', qty_milli: line.qty_milli, rate_pence: it.rate_pence, amount_pence: p.amount,
        basis: same ? 'BCIS' : 'ESTIMATE', ref, words, matched: `${it.code} ${it.description}`.slice(0, 160), difference: same ? '' : rule.item.difference,
        confidence: same ? 'HIGH' : 'MEDIUM', ceiling: false, acceptable: p.amount !== null });
      continue;
    }
    // ELEMENT
    if (rule.element !== undefined) {
      const env = envelope(rule.element.code);
      const fam = rule.family === undefined ? [p] : families.get(rule.family) ?? [p];
      if (env === null) {
        emit({ line: line.id, tier: 'NONE', qty_milli: null, rate_pence: null, amount_pence: null, basis: null, ref: '', matched: '',
          words: `BCIS has no item for this, and the data has no average for ${rule.element.name}${ctx.gia_milli === null ? ' (or no floor area is recorded)' : ''}. Get a quotation.`,
          difference: '', confidence: 'NONE', ceiling: false, acceptable: false });
        continue;
      }
      // Taken out of the envelope: lines already priced, and lines BCIS prices by item.
      let taken = 0;
      let needing = 0;
      for (const q of fam) {
        if (q.line.removed) continue;
        if (q.line.rate_pence !== null && q.line.cost_pence !== null) taken += q.line.cost_pence;
        else if (q.web !== null && 'm' in q.web && !(q.rule.item?.same === true && q.item !== null && q.amount !== null)) taken += q.web.back_pence ?? 0;
        else if (q.item !== null && q.amount !== null) taken += q.amount;
        else if (q.item === null) needing += 1;   // matched by item with no count yet: it leaves the element alone
      }
      const left = Math.max(0, env.pence - taken);
      const share = needing === 0 ? 0 : Math.round(left / needing / 100) * 100;
      const ceiling = true;
      const stat_words = env.used === 'median' ? 'median' : stat === 'median' ? 'mean (the data has no median)' : 'mean';
      const ref = refFor([`Share of BCIS element ${rule.element.code} ${rule.element.name}, ${ctx.type_name}, ${ctx.data.base === '' ? '' : baseWords(ctx.data.base)}`, `${stat_words.charAt(0).toUpperCase()}${stat_words.slice(1)}, lump sum, a ceiling`, rule.item !== undefined ? 'No matching BCIS item' : '']);
      emit({ line: line.id, tier: 'ELEMENT', qty_milli: 1000, rate_pence: share, amount_pence: share, basis: 'ESTIMATE', ref,
        words: `BCIS has no item for this. The ${stat_words} for ${rule.element.name} is ${pounds(env.pence)} for the whole building. ${needing > 1 ? `${String(needing)} lines share it, so each gets` : 'This line gets'} ${pounds(share)}. It is a ceiling, not a price. Get a quotation if you can.`,
        matched: `Element ${rule.element.code} ${rule.element.name}`, difference: 'a share of a whole element, not a price for this item', confidence: 'LOW', ceiling, acceptable: share > 0 });
      continue;
    }
    // NONE
    emit({ line: line.id, tier: 'NONE', qty_milli: null, rate_pence: null, amount_pence: null, basis: null, ref: '', matched: '',
      words: 'Nothing in BCIS fits this. No number is made up. Get a quotation.', difference: '', confidence: 'NONE', ceiling: false, acceptable: false });
  }
  return out;
}
