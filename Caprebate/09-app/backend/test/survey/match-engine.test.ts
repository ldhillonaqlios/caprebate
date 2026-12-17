/**
 * PHASE 164b, 15 December 2026 — THE CLOSEST-MATCH ENGINE (src/modules/survey/match-engine.ts), the pure half.
 * From the Lockwood mock trial: lines BCIS cannot price got estimates worked out by hand. The engine now proposes them,
 * and every guard here comes from something that went wrong, or nearly did, in that trial. Figures are invented.
 *   1  a word alone is not a match: a testing service is not a fire alarm; fencing is not an intruder alarm
 *   2  an item that is this very thing is BCIS; a nearby one is an estimate, with its difference said; the middle price
 *   3  no item: the element's average, a lump sum, shared between the lines that need it, the same whatever is accepted first
 *   4  the median is the default; the mean only where the data has no median, and it says so
 *   5  inside another line, and nothing at all: nothing is made up; unknown, removed and already-priced lines get no proposal
 *   6  the importer reads items, a median column, and element codes written 05.08
 *   7  (Phase 164c) prices found online: the median before VAT, priced the day seen, an ESTIMATE; an exact BCIS item still wins
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { matchLines, candidateItems, beforeVat, MATCH_RULES, type MatchContext, type MatchLine, type WebPrice } from '../../src/modules/survey/match-engine.ts';
import { normCode, parseBcisElements, parseBcisItems, type BcisData } from '../../src/modules/survey/bcis-data.ts';

const TYPE = 'Health centres, clinics, group practice surgeries';
const P = (pounds: number) => Math.round(pounds * 100);
const DATA: BcisData = {
  loaded: true, kind: 'BCIS', source: 'invented', base: '2020-04', imported_at: null, locations: [],
  types: [{ name: TYPE, mean_pence: P(2500), median_pence: P(2450), sample: 40 }],
  elements: [
    { type_name: TYPE, code: '5.11', name: 'Fire and lightning protection', rate_pence: P(30), median_pence: P(20) },
    { type_name: TYPE, code: '5.12', name: 'Communications and security', rate_pence: P(120), median_pence: P(100) },
    { type_name: TYPE, code: '5.1', name: 'Sanitary installations', rate_pence: P(40), median_pence: null },
    { type_name: TYPE, code: '4', name: 'Fittings, furnishings and equipment', rate_pence: P(110), median_pence: P(100) },
  ],
  items: [
    { code: 'SL015A', description: 'Testing; survey, inspection, test and report, fire alarm system: open plan office areas up to 500 m2', unit: 'Item', rate_pence: P(206.26) },
    { code: 'XA005A', description: 'Anti-intruder chain link fencing to BS 1722: 2.4 m high fencing', unit: 'm', rate_pence: P(114.7) },
    { code: 'SJ003A', description: 'Intruder/burglar alarm with control panel, battery, keypad, grade 2 sounder and PIR sensor: wireless system', unit: 'Nr', rate_pence: P(584.75) },
    { code: 'RB070A', description: 'Lavatory basins, vitreous china; waste, taps, brackets: 560 x 405 mm white', unit: 'Nr', rate_pence: P(264.16) },
    { code: 'RB070B', description: 'Lavatory basins, vitreous china; waste, taps, brackets: 560 x 405 mm coloured', unit: 'Nr', rate_pence: P(372.64) },
    { code: 'RB070C', description: 'Lavatory basins, vitreous china; waste, taps, brackets: 635 x 455 mm white', unit: 'Nr', rate_pence: P(273.47) },
    { code: 'SB024A', description: 'BT accessories; telephone socket and mounting box: single flush mounting BT master telephone socket', unit: 'Nr', rate_pence: P(15.62) },
    { code: 'TQ002B', description: 'Plain coloured carpeting to: landings; not exceeding 4.00 m2', unit: 'm2', rate_pence: P(20.83) },
    { code: 'TQ002A', description: 'Plain coloured carpeting to: floors', unit: 'm2', rate_pence: P(18.87) },
    { code: 'TQ003A', description: 'Patterned carpeting to: floors', unit: 'm2', rate_pence: P(25.41) },
  ],
  items_note: 'Minor Works 2027, factor 0.86 (2Q 2020, Kirklees)', items_base: '2020-04',
};
const ctx = (over: Partial<MatchContext> = {}): MatchContext => ({ data: DATA, type_name: TYPE, gia_milli: 265_900, k: 1.06, priced_at: '2020-06-03', ...over });
const line = (id: string, o: Partial<MatchLine> = {}): MatchLine => ({ id, removed: false, qty_milli: null, rate_pence: null, cost_pence: null, ...o });
const get = (ms: ReturnType<typeof matchLines>, id: string) => ms.find((m) => m.line === id);

describe('1 · a word alone is not a match', () => {
  test('a testing service is not a fire alarm: the line falls to the element, never to the item', () => {
    const m = get(matchLines([line('LS-MP-003')], ctx()), 'LS-MP-003')!;
    assert.equal(m.tier, 'ELEMENT');
    assert.match(m.words, /BCIS has no item for this/);
    assert.equal(m.matched, 'Element 5.11 Fire and lightning protection');
  });
  test('fencing is not an intruder alarm', () => {
    const rule = MATCH_RULES.find((r) => r.line === 'LS-MP-005')!.item!;
    assert.deepEqual(candidateItems(rule, DATA.items!).map((i) => i.code), ['SJ003A']);
  });
  test('a telephone socket is not a telephone system', () => {
    const m = get(matchLines([line('LS-GP-006')], ctx()), 'LS-GP-006')!;
    assert.equal(m.tier, 'ELEMENT');
  });
  test('carpet: not the landings, not the patterned, the plain floors', () => {
    const rule = MATCH_RULES.find((r) => r.line === 'LS-MP-012')!.item!;
    assert.equal(candidateItems(rule, DATA.items!)[0]!.code, 'TQ002A');
  });
});

describe('2 · item, related item, and the middle price', () => {
  test('an item that is this very thing is BCIS; the amount is its price times the line’s own count; no count, nothing to accept', () => {
    const withQty = get(matchLines([line('LS-MP-005', { qty_milli: 2_000 })], ctx()), 'LS-MP-005')!;
    assert.deepEqual([withQty.tier, withQty.basis, withQty.rate_pence, withQty.amount_pence, withQty.confidence, withQty.acceptable], ['ITEM', 'BCIS', P(584.75), P(1169.5), 'HIGH', true]);
    const noQty = get(matchLines([line('LS-MP-005')], ctx()), 'LS-MP-005')!;
    assert.deepEqual([noQty.tier, noQty.amount_pence, noQty.acceptable], ['ITEM', null, false]);
  });
  test('a nearby item is an ESTIMATE, says how it differs, and is the middle one of those found', () => {
    const m = get(matchLines([line('LS-GP-001', { qty_milli: 9_000 })], ctx()), 'LS-GP-001')!;
    assert.deepEqual([m.tier, m.basis, m.confidence], ['RELATED_ITEM', 'ESTIMATE', 'MEDIUM']);
    assert.equal(m.rate_pence, P(273.47), 'the middle of 264.16, 273.47 and 372.64');
    assert.match(m.words, /It is not the same: a standard basin, not a clinical one/);
    assert.equal(m.amount_pence, Math.round(P(273.47) * 9));
  });
  test('the reference always fits the pack’s 200 characters', () => {
    for (const m of matchLines(MATCH_RULES.map((r) => line(r.line, { qty_milli: 3_000 })), ctx())) assert.ok(m.ref.length <= 200, `${m.line}: ${String(m.ref.length)}`);
  });
});

describe('3 · no item: the element’s average, shared, the same whatever is accepted first', () => {
  const comms = ['LS-MP-007', 'LS-MP-008', 'LS-GP-005', 'LS-GP-006'];
  test('the element’s median times the floor area, less the item-priced line, shared equally', () => {
    const ms = matchLines([...comms.map((id) => line(id)), line('LS-MP-005', { qty_milli: 1_000 })], ctx());
    const envelope = Math.round((P(100) * 265_900 * 1.06) / 1000);
    const left = envelope - P(584.75);
    const each = Math.round(left / 4 / 100) * 100;
    for (const id of comms) {
      const m = get(ms, id)!;
      assert.deepEqual([m.tier, m.basis, m.qty_milli, m.rate_pence, m.amount_pence, m.ceiling], ['ELEMENT', 'ESTIMATE', 1000, each, each, true], id);
    }
  });
  test('accepting one line does not move the others', () => {
    const before = matchLines(comms.map((id) => line(id)), ctx());
    const share = get(before, 'LS-MP-007')!.amount_pence!;
    const after = matchLines(comms.map((id) => (id === 'LS-MP-007' ? line(id, { qty_milli: 1000, rate_pence: share, cost_pence: share }) : line(id))), ctx());
    assert.equal(get(after, 'LS-MP-007'), undefined, 'a priced line gets no proposal');
    for (const id of comms.slice(1)) assert.equal(get(after, id)!.amount_pence, get(before, id)!.amount_pence, id);
  });
  test('with no floor area the element cannot be worked out, and the line says so', () => {
    const m = get(matchLines([line('LS-MP-007')], ctx({ gia_milli: null })), 'LS-MP-007')!;
    assert.deepEqual([m.tier, m.acceptable, m.amount_pence], ['NONE', false, null]);
    assert.match(m.words, /no floor area is recorded/);
  });
});

describe('4 · the median, and the mean only where there is no median', () => {
  test('median where the data has one; mean, and the words say so, where it has not', () => {
    const fire = get(matchLines([line('LS-MP-003')], ctx()), 'LS-MP-003')!;
    assert.equal(fire.amount_pence, Math.round((Math.round((P(20) * 265_900 * 1.06) / 1000)) / 100) * 100);
    assert.match(fire.words, /The median for Fire and lightning protection/);
    const san = get(matchLines([line('LS-MP-001')], ctx({ data: { ...DATA, items: [] } })), 'LS-MP-001')!;
    assert.match(san.words, /mean \(the data has no median\)/);
  });
  test('asked for the mean, it is used', () => {
    const fire = get(matchLines([line('LS-MP-003')], ctx({ statistic: 'mean' })), 'LS-MP-003')!;
    assert.match(fire.words, /The mean for Fire and lightning protection/);
  });
});

describe('5 · inside another line, and nothing at all', () => {
  test('examination lighting is probably in the electrical line: nothing is added, and it cannot be accepted', () => {
    const m = get(matchLines([line('LS-GP-002')], ctx()), 'LS-GP-002')!;
    assert.deepEqual([m.tier, m.amount_pence, m.acceptable, m.basis], ['INSIDE', 0, false, null]);
    assert.match(m.words, /counted twice/);
  });
  test('a vaccine fridge has nothing in BCIS: no number is made up', () => {
    const m = get(matchLines([line('LS-GP-011')], ctx()), 'LS-GP-011')!;
    assert.deepEqual([m.tier, m.rate_pence, m.amount_pence, m.acceptable], ['NONE', null, null, false]);
  });
  test('a line with no rule, a removed line and a line already priced get no proposal', () => {
    const ms = matchLines([line('LS-ZZ-999'), line('LS-MP-003', { removed: true }), line('LS-MP-007', { rate_pence: 100, cost_pence: 100, qty_milli: 1000 })], ctx());
    assert.deepEqual(ms, []);
  });
});

describe('6 · the importer reads items, a median column and element codes written 05.08', () => {
  test('BCIS writes "05.08"; the fixture list says "5.8"', () => {
    assert.deepEqual(['05.08', '5.8', '05.10', '04', '5'].map(normCode), ['5.8', '5.8', '5.10', '4', '5']);
  });
  test('elements: the codes are normalised and a median column is read', () => {
    const csv = 'Rebased to 2Q 2020,,,\nBuilding function,Element,£/m2,Median\nHealth centres,05.08 Electrical Installations,222,224\nHealth centres,05.12 Communications and security,104,\n';
    const r = parseBcisElements(csv);
    assert.deepEqual(r.elements.map((e) => [e.code, e.rate_pence, e.median_pence]), [['5.8', P(222), P(224)], ['5.12', P(104), null]]);
  });
  test('items: code, description, unit, rate; the heading is kept as the note; a row without a rate is passed over', () => {
    const csv = 'BCIS Schedule of rates, Minor Works 2027\nAdjustment factor 0.86. Rebased to 2Q 2020 and Kirklees\nCode,Description,Unit,Rate\nRB070A,"Lavatory basin, white",Nr,264.16\nRB071,Extra over for pedestal stand,Nr,\n';
    const r = parseBcisItems(csv);
    assert.deepEqual(r.items, [{ code: 'RB070A', description: 'Lavatory basin, white', unit: 'Nr', rate_pence: P(264.16) }]);
    assert.match(r.note ?? '', /Adjustment factor 0\.86/);
    assert.equal(r.base, '2020-04');
  });
  test('an items file with no item is refused whole', () => {
    assert.throws(() => parseBcisItems('Code,Description,Unit,Rate\nX,Y,Nr,\n'), /no item with a rate/);
  });
});

/* ---------------------------------------------------------------------------------------------------------------- */
describe('7 · prices found online (Phase 164c)', () => {
  const web = (id: string, line: string, over: Partial<WebPrice> = {}): WebPrice => ({ id, line, what: 'Wireless fire alarm kit', price_pence: P(1200), per: 'SYSTEM', vat: 'EXCL', kind: 'COST_GUIDE',
    source_name: 'Example Supplies', seen_on: '2026-12-15', ...over });
  const one = (lines: MatchLine[], ev: WebPrice[], over: Partial<MatchContext> = {}, id = 'LS-MP-003') => get(matchLines(lines, ctx({ evidence: ev, ...over })), id)!;

  test('VAT in the price is taken off; one price is a weak match, an ESTIMATE, priced the day it was seen', () => {
    assert.equal(beforeVat({ price_pence: P(1200), vat: 'INCL' }), P(1000));
    const m = one([line('LS-MP-003')], [web('w1', 'LS-MP-003', { price_pence: P(1200), vat: 'INCL' })]);
    assert.deepEqual([m.tier, m.basis, m.rate_pence, m.qty_milli, m.amount_pence, m.confidence, m.acceptable, m.priced_at, m.ceiling],
      ['WEB', 'ESTIMATE', P(1000), 1000, P(1000), 'LOW', true, '2026-12-15', false]);
    assert.match(m.ref, /^Online prices seen 15 Dec 2026: Example Supplies/);
    assert.ok(m.ref.length <= 200);
  });
  test('two prices from two places: the median before VAT, a fair match; one place twice stays weak', () => {
    const two = one([line('LS-MP-003')], [web('w1', 'LS-MP-003', { price_pence: P(900) }), web('w2', 'LS-MP-003', { price_pence: P(1500), source_name: 'Other Ltd' })]);
    assert.deepEqual([two.rate_pence, two.confidence], [P(1200), 'MEDIUM']);
    const same = one([line('LS-MP-003')], [web('w1', 'LS-MP-003', { price_pence: P(900) }), web('w2', 'LS-MP-003', { price_pence: P(1500) })]);
    assert.equal(same.confidence, 'LOW');
    const odd = one([line('LS-MP-003')], [web('w1', 'LS-MP-003', { price_pence: P(900) }), web('w2', 'LS-MP-003', { price_pence: P(1500), source_name: 'B' }), web('w3', 'LS-MP-003', { price_pence: P(2400), source_name: 'C' })]);
    assert.equal(odd.rate_pence, P(1500));
  });
  test('a price for a count of things needs the line’s own count; with none, it is shown but not acceptable', () => {
    const per = web('w1', 'LS-MP-005', { per: 'ITEM', price_pence: P(400), what: 'Intruder alarm' });
    // An exact BCIS item with a count wins; without a count the online price is the proposal.
    const wins = one([line('LS-MP-005', { qty_milli: 2_000 })], [per], {}, 'LS-MP-005');
    assert.equal(wins.tier, 'ITEM');
    const noCount = one([line('LS-MP-005')], [per], {}, 'LS-MP-005');
    assert.deepEqual([noCount.tier, noCount.amount_pence, noCount.acceptable], ['WEB', null, false]);
    assert.match(noCount.words, /Record how many there are/);
    const counted = one([line('LS-GP-006', { qty_milli: 3_000 })], [web('w1', 'LS-GP-006', { per: 'ITEM', price_pence: P(300) })], {}, 'LS-GP-006');
    assert.deepEqual([counted.tier, counted.qty_milli, counted.amount_pence], ['WEB', 3_000, P(900)]);
  });
  test('it comes before a nearby item and an element share: a price for this very thing', () => {
    const m = one([line('LS-GP-001', { qty_milli: 9_000 })], [web('w1', 'LS-GP-001', { per: 'ITEM', price_pence: P(310), what: 'Clinical wash basin' })], {}, 'LS-GP-001');
    assert.deepEqual([m.tier, m.rate_pence, m.amount_pence], ['WEB', P(310), P(2790)]);
  });
  test('a line with no rule, with a price found online, still gets a proposal; without one it gets none', () => {
    const fridge = one([line('LS-GP-011')], [web('w1', 'LS-GP-011', { what: 'Pharmacy fridge, 150 litres', price_pence: P(750), kind: 'PRODUCT_PRICE' })], {}, 'LS-GP-011');
    assert.deepEqual([fridge.tier, fridge.rate_pence, fridge.difference], ['WEB', P(750), 'a product price, fitting not included']);
    assert.match(fridge.words, /It is the product only, not fitting/);
    assert.equal(one([line('LS-GP-011')], [], {}, 'LS-GP-011').tier, 'NONE');
    const added = get(matchLines([line('LS-ADD-1', { qty_milli: 1_000 })], ctx({ evidence: [web('w1', 'LS-ADD-1', { per: 'ITEM' })] })), 'LS-ADD-1')!;
    assert.equal(added.tier, 'WEB');
  });
  test('a price that does not say if VAT is in it is kept but not used, and the proposal says so', () => {
    const ev = [web('w1', 'LS-MP-003', { vat: 'UNKNOWN' })];
    const m = one([line('LS-MP-003')], ev);
    assert.equal(m.tier, 'ELEMENT');
    assert.match(m.words, /1 online price left out: the page does not say if VAT is in it\./);
    const mixed = one([line('LS-MP-003')], [...ev, web('w2', 'LS-MP-003', { price_pence: P(800) })]);
    assert.deepEqual([mixed.tier, mixed.rate_pence], ['WEB', P(800)]);
    assert.match(mixed.words, /left out/);
  });
  test('prices in different units are not mixed: a tie gives no online proposal; the larger group is used', () => {
    const tie = one([line('LS-MP-003')], [web('w1', 'LS-MP-003'), web('w2', 'LS-MP-003', { per: 'M2', source_name: 'B' })]);
    assert.equal(tie.tier, 'ELEMENT');
    assert.match(tie.words, /different units/);
    const big = one([line('LS-MP-003', { qty_milli: 100_000 })], [web('w1', 'LS-MP-003', { per: 'M2', price_pence: P(10) }), web('w2', 'LS-MP-003', { per: 'M2', price_pence: P(20), source_name: 'B' }), web('w3', 'LS-MP-003')]);
    assert.deepEqual([big.tier, big.rate_pence, big.amount_pence], ['WEB', P(15), P(1500)]);
  });
  test('the other lines in a family keep their share of the element, less what the online price takes (brought back by the index)', () => {
    const lines = [line('LS-MP-007'), line('LS-MP-008')];
    const without = matchLines(lines, ctx());
    const priced = matchLines(lines, ctx({ evidence: [web('w1', 'LS-MP-007', { price_pence: P(5000) })], index_back: () => 0.8 }));
    const other = (ms: ReturnType<typeof matchLines>) => get(ms, 'LS-MP-008')!;
    assert.equal(get(priced, 'LS-MP-007')!.tier, 'WEB');
    // The element is £100 x 265.9 x 1.06 = £28,185 (median). Without evidence two lines share it; with a £5,000 line taken back at 0.8 (£4,000), one is left.
    assert.equal(other(without).amount_pence, 1_409_300);
    assert.equal(other(priced).amount_pence, 2_418_500);
  });
  test('a proposal without evidence is as before, and priced_at is not set', () => {
    const m = one([line('LS-MP-003')], []);
    assert.equal(m.tier, 'ELEMENT');
    assert.equal(m.priced_at ?? null, null);
  });
});
