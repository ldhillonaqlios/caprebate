/**
 * FINANCE ON THE CLAIM — INVOICES, CREDIT NOTES AND MONEY RECEIVED.
 * CRM 7 of 10.
 *
 * The schema is migration 016; the fee is src/modules/claims/fee-controls.ts; the VAT and
 * its monitoring are src/modules/finance/vat.ts; the pages are src/modules/finance/finance-pages.ts. The
 * scope is 09-app/docs/CAPREBATE-CRM-DISPOSITION.md, section 13.
 *
 * ───────────────────────────────────────────────────────────────────────────
 * AN INVOICE BELONGS TO A CLAIM, AND ITS AMOUNT IS NEVER TYPED
 *
 * Our fee is raised on a claim at the invoice stage, once the fee trigger is
 * reached — FEE_TRIGGER in src/modules/crm/pipeline.ts, read and never re-decided — and
 * inside the amendment window. Its figure is the tax adviser's signed-off figure;
 * its fee derives from that through CB_FEE and the fee controls; its VAT from the
 * recorded VAT position. A claim that has exited is refused, and a claim that left
 * OUTSIDE_AMENDMENT_WINDOW is refused every kind of invoice: that exit stops the
 * job before a fee is incurred (SOP 9).
 *
 * A NUMBER from one gapless series, never reused; an invoice cancelled before it
 * was sent keeps its number, recorded as cancelled. THE DUE DATE comes from the
 * letter's payment terms — blank today, so it is UNSET and says so, never thirty
 * days by default. A CREDIT NOTE is the only way a raised amount changes, and it
 * takes no typed amount either: in full, or clause 13's recalculation.
 *
 * RECORDED, NOT COLLECTED. Money received is a row a person writes after seeing
 * the bank: the day, the amount, bank transfer, who, and whether the client
 * confirmed our bank details on a channel other than email. The outstanding
 * balance, the payment state and OVERDUE are read from the rows, never stored.
 *
 * ACCOUNTING REACHES MONEY ONLY. Nothing here joins the answers, the register
 * data, the notes, the surveyor's workings or the estimate: the sign-off record is
 * read inside the server to copy one figure onto the invoice, as migration 006
 * decided for its five facts, and nothing of it is returned but that figure.
 */

import type { Db } from '../../core/index.ts';
import type { AuditKind, AuditLog, Outcome } from '../../core/audit.ts';
import { authorise, can, type Actor } from '../../core/index.ts';
import { NotFoundAsRefusal } from '../../core/index.ts';
import { localDate, localStamp, ukDate } from '../../shared/index.ts';
import { brandedEmail, type BrandedEmail, type EmailTransport } from '../../integrations/index.ts';
import { formatPence, toPence } from '../../shared/index.ts';
import { addDaysToDate, dueReading, taskObj, type DueReading } from '../clients/index.ts';
import { claimStage } from '../../shared/index.ts';
import { enteredAt, loadPipelineClaim, reportDeliveredOn } from '../claims/index.ts';
import { feeTriggerReached, liveFeeInvoiceCount, type FeeTrigger } from './fee-invoices.ts';
import { clawbackReading, invoiceWindowNeed, signOffSinceEntry } from '../claims/index.ts';
import { claimantTypeForGate } from '../assessment/index.ts';
import { claimObjFor } from '../claims/index.ts';
import { breakFeeGuide, computeFee, controlsView, letterFees, listClaimsEndedEarly, FEE_CONTROLS, PAYMENT_TERMS_QUESTION, type BreakFeeGuide, type ControlsView, type FeeControls } from '../claims/index.ts';
import { ensureVatTask, expectedFees, monthStart, settingsView, vatForInvoice, vatReading, type SettingsView, type VatReading } from './vat.ts';
import { feeVersusBenefit, type FeeVersusBenefit } from './finance.ts';
import { assertFinanceSection, financeSectionObj } from './finance.permissions.ts';
import { feeList, type FeeView } from '../clients/index.ts';
import { announce } from '../../core/index.ts';
import type { Letter } from '../claims/index.ts';
import { getBusinessesNameById, getBusinessesSectorById, getContactsIdBusinessIdById2, getStaffTasksIdTitleByClaimIdRuleId } from '../clients/index.ts';
import { getHmrcEnquiriesAmendedFigurePenceByClaimIdClosedOn } from '../claims/index.ts';
import { getInvoiceCreditNotesAVByInvoiceId, getInvoiceNumbersCOALESCEMAXSeqN, getInvoicePaymentsCountByInvoiceIdVoidedAt, getInvoicePaymentsIdInvoiceIdById, getInvoicePaymentsNByInvoiceIdVoidedAt, getInvoicesCountByClaimId, getInvoicesIdByIdClaimId, insertInvoiceCreditNotes, insertInvoiceNumbers, insertInvoicePayments, insertInvoices, listInvoiceCreditNotesIdBasisByInvoiceId, listInvoiceCreditNotesInvoiceIdAmountPence, listInvoicePaymentsIdReceivedOnByInvoiceId, listInvoicePaymentsInvoiceIdAmountPenceByVoidedAt, updateInvoiceNumbersStateCancelledAtByInvoiceIdKind, updateInvoicePaymentsVoidedAtVoidedByById, updateInvoicesInvoiceStatusCancelledAtById, updateInvoicesInvoiceStatusSentOnById } from './data.ts';
import { getInvoiceCreditNotesEmailById, getInvoicePaymentsEmailById } from './data.ts';
import { getClaimsCreatedAtNameById, getClaimsIdBusinessIdById, getInvoicesIdBusinessIdById, listInvoicesIdBusinessId, listInvoicesIdBusinessIdByClaimId, listInvoicesLiveBreakFeeByBusinessId } from './data.ts';
import { resultVersions } from '../../shared/index.ts';
import { rulesThroughFinance } from './logic/rules.ts';

export type InvoiceDeps = { db: Db; audit: AuditLog; now: () => string; newId: () => string };
/** `field` is the posted name a refusal is about, where it is about one, so the
 *  message is drawn beside that field rather than at the top of the form. A refusal about the invoice's own
 *  state — already sent, already cancelled, nothing owed — is about no one field and carries none. */
export type InvoiceResult = { readonly ok: true; readonly id: string } | { readonly ok: false; readonly why: string; readonly field?: string };
type Fields = Readonly<Record<string, string | null | undefined>>;
type LetterSource = Pick<Letter, 'paragraphs' | 'openTerms'>;

/** Everything a test — or the day a decision lands — may set in place of what ships. */
export type InvoiceOptions = {
  readonly controls?: FeeControls;
  readonly letter?: LetterSource;
  readonly feeTrigger?: FeeTrigger;
  readonly clawback?: { readonly enabled: boolean };
};

/* ================================================================== *
 * 1 · THE WORDS
 * ================================================================== */

type Vocab = Readonly<Record<string, string>>;

export const INVOICE_KINDS: Vocab = Object.freeze({
  FEE: 'our fee',
  BREAK_FEE: 'the break fee, clause 5',
  ABORT_FEE: 'the abort fee, clause 4',
});

export const CLAIM_INVOICE_STATES: Vocab = Object.freeze({
  RAISED: 'raised, not sent',
  SENT: 'sent',
  CANCELLED: 'cancelled before it was sent — its number is recorded as cancelled and never reused',
});

export const CREDIT_BASES: Vocab = Object.freeze({
  CREDIT_IN_FULL: 'credited in full',
  CLAUSE_13_REDUCTION: 'reduced under clause 13 — the fee recalculated on the corrected figure',
});

export const BANK_CONFIRMATIONS: Vocab = Object.freeze({
  OTHER_CHANNEL: 'the client confirmed our bank details on a channel other than email',
  NOT_CONFIRMED: 'NOT confirmed on a channel other than email',
  NOT_KNOWN: 'not known whether the client confirmed our bank details on a channel other than email',
});

/** Never asked — which reads exactly as not known does, and is neither a confirmation (N4). */
export const BANK_NEVER_ASKED = 'never asked whether the client confirmed our bank details on a channel other than email';

export const RECORDED_NOT_COLLECTED =
  'RECORDED, NOT COLLECTED. Nothing tells this system that a transfer arrived: a person who has seen the bank records it here. ' +
  'There is no card processor, no bank feed and no route that takes money.';

export const DUE_UNSET = 'UNSET';

export function formatInvoiceNumber(seq: number | null): string | null {
  return seq === null ? null : `CB-${String(seq).padStart(6, '0')}`;
}

function words(vocab: Vocab, key: string | null, fallback: string): string {
  return key !== null && Object.hasOwn(vocab, key) ? (vocab[key] ?? fallback) : fallback;
}

function clean(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.trim();
  return t === '' ? null : t;
}

function isDate(s: string | null): s is string {
  if (s === null || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function record(d: InvoiceDeps, actor: Actor, kind: AuditKind, object_type: string, id: string, outcome: Outcome, detail: Record<string, unknown>): void {
  d.audit.append({ at: d.now(), kind, outcome, actor_id: actor.id, actor_role: actor.role, object_type, object_id: id, detail });
}

/* ================================================================== *
 * 2 · THE NUMBER SERIES
 * ================================================================== */

/**
 * THE NEXT NUMBER — ONE MORE THAN THE LAST, in the caller's transaction. The
 * table's trigger refuses anything else, so a second writer racing this one fails
 * rather than skipping or reusing a number.
 */
export function allocateNumber(
  db: Db, kind: 'INVOICE' | 'CREDIT_NOTE', invoice_id: string, credit_note_id: string | null, by: string, at: string,
): number {
  const next = getInvoiceNumbersCOALESCEMAXSeqN<{ n: number }>(db)?.n ?? 1;
  insertInvoiceNumbers(db, [next, kind, invoice_id, credit_note_id, 'ISSUED', at, by]);
  return next;
}

/* ================================================================== *
 * 3 · THE MONEY — READ, NEVER STORED
 * ================================================================== */

export type MoneyState = 'CANCELLED' | 'NOTHING_RECEIVED' | 'PART_RECEIVED' | 'RECEIVED_IN_FULL' | 'CREDITED_IN_FULL' | 'MONEY_TO_RETURN';

export const MONEY_WORDS: Readonly<Record<MoneyState, string>> = Object.freeze({
  CANCELLED: 'cancelled — nothing is owed',
  NOTHING_RECEIVED: 'nothing received',
  PART_RECEIVED: 'part received',
  RECEIVED_IN_FULL: 'received in full',
  CREDITED_IN_FULL: 'credited in full — nothing is owed',
  MONEY_TO_RETURN: 'MORE HAS BEEN RECEIVED THAN IS NOW OWED — the difference is owed back to the client, and nothing here pays it',
});

export type InvoiceMoney = {
  readonly total_pence: number; readonly credited_pence: number; readonly received_pence: number; readonly outstanding_pence: number;
  readonly total: string; readonly credited: string; readonly received: string; readonly outstanding: string;
  readonly state: MoneyState; readonly label: string;
  readonly due: DueReading; readonly overdue: boolean;
  /** Money recorded without the client's confirmation on another channel — never asked and not known alike. */
  readonly unconfirmed_bank_details: number;
};

export function invoiceMoney(
  db: Db, i: { id: string; fee_pence: number; vat_pence: number; invoice_status: string; due_on: string | null }, nowIso: string,
): InvoiceMoney {
  const creditRow = getInvoiceCreditNotesAVByInvoiceId<{ a: number | null; v: number | null }>(db, [i.id]);
  const credited = (creditRow?.a ?? 0) + (creditRow?.v ?? 0);
  const received = getInvoicePaymentsNByInvoiceIdVoidedAt<{ n: number | null }>(db, [i.id])?.n ?? 0;
  const unconfirmed = getInvoicePaymentsCountByInvoiceIdVoidedAt<{ n: number }>(db, [i.id])?.n ?? 0;
  const total = i.fee_pence + i.vat_pence;
  const owed = total - credited;
  const outstanding = i.invoice_status === 'CANCELLED' ? 0 : owed - received;
  const state: MoneyState = i.invoice_status === 'CANCELLED' ? 'CANCELLED'
    : outstanding < 0 ? 'MONEY_TO_RETURN'
      : owed <= 0 ? 'CREDITED_IN_FULL'
        : received === 0 ? 'NOTHING_RECEIVED'
          : outstanding === 0 ? 'RECEIVED_IN_FULL' : 'PART_RECEIVED';
  const open = state === 'NOTHING_RECEIVED' || state === 'PART_RECEIVED';
  const due = dueReading(i.due_on, nowIso, !open);
  return {
    total_pence: total, credited_pence: credited, received_pence: received, outstanding_pence: outstanding,
    total: formatPence(total), credited: formatPence(credited), received: formatPence(received), outstanding: formatPence(outstanding),
    state, label: MONEY_WORDS[state], due, overdue: due.overdue, unconfirmed_bank_details: unconfirmed,
  };
}

/* ================================================================== *
 * 4 · READING A CLAIM'S INVOICES
 * ================================================================== */

type InvoiceRow = {
  id: string; business_id: string; claim_id: string; kind: string; claim_value_pence: number | null; fee_pence: number;
  fee_rate: number | null; invoice_status: string; vat_position: string; vat_pence: number; invoice_date: string;
  due_on: string | null; due_basis: string; sent_on: string | null; fee_basis: string; fee_warning: string | null;
  cancelled_at: string | null; cancel_reason: string | null; created_at: string; entity_type: string | null;
  tax_rate: number | null; pool_split_main_pence: number | null; pool_split_special_pence: number | null; period_start: string | null;
  claim_ref: string; client_name: string; seq: number | null; number_state: string | null; raiser: string | null; canceller: string | null;
};


function loadInvoice(db: Db, id: string): InvoiceRow {
  const r = getInvoicesIdBusinessIdById<InvoiceRow>(db, [id]);
  // A missing row, an organisation's old invoice and a forbidden row look the same from outside.
  if (r === undefined) throw new NotFoundAsRefusal();
  return r;
}

/** Whether `id` is a claim's invoice — for the page deciding which view to draw. Authorises nothing. */
export function isClaimInvoice(db: Db, id: string): boolean {
  return getInvoicesIdByIdClaimId<{ id: string }>(db, [id]) !== undefined;
}

export type CreditNoteView = {
  readonly id: string; readonly number: string | null; readonly basis: string; readonly amount: string; readonly vat: string;
  readonly issued_on: string; readonly reason: string; readonly recorded: string;
};

export type ReceivedView = {
  readonly id: string; readonly received_on: string; readonly amount: string; readonly method: string;
  readonly bank_details: string; readonly confirmed_off_email: boolean; readonly recorded: string; readonly voided: string | null;
};

export type ClaimInvoiceView = {
  readonly id: string;
  readonly number: string | null;
  readonly number_cancelled: boolean;
  readonly claim: { readonly id: string; readonly claim_ref: string };
  readonly client_name: string;
  readonly kind: { readonly key: string; readonly label: string };
  readonly state: { readonly key: string; readonly label: string };
  readonly invoice_date: string;
  readonly sent_on: string | null;
  readonly fee: string;
  readonly fee_pence: number;
  readonly fee_rate: string | null;
  readonly vat: string;
  readonly vat_position: string;
  /** The signed-off figure the fee was taken from — for our fee only. */
  readonly claim_figure: string | null;
  readonly fee_basis: string;
  readonly fee_warning: string | null;
  readonly due_on: string | null;
  readonly due_shown: string;
  readonly due_basis: string;
  readonly money: InvoiceMoney;
  readonly credit_notes: readonly CreditNoteView[];
  readonly received: readonly ReceivedView[];
  readonly raised: string;
  readonly cancelled: string | null;
  readonly comparison: FeeVersusBenefit | null;
  readonly may: {
    readonly send: boolean; readonly cancel: boolean; readonly credit: boolean; readonly record_received: boolean;
    readonly void_received: boolean;
  };
};

function viewOf(db: Db, actor: Actor, r: InvoiceRow, nowIso: string): ClaimInvoiceView {
  const obj = { type: 'invoice' as const, id: r.id, business_id: r.business_id };
  const money = invoiceMoney(db, r, nowIso);
  const credit_notes = listInvoiceCreditNotesIdBasisByInvoiceId<{
    id: string; basis: string; amount_pence: number; vat_pence: number; issued_on: string; reason: string; recorded_at: string; who: string | null; seq: number | null;
  }>(db, [r.id]).map((c) => ({
    id: c.id, number: formatInvoiceNumber(c.seq), basis: words(CREDIT_BASES, c.basis, c.basis), amount: formatPence(c.amount_pence),
    vat: formatPence(c.vat_pence), issued_on: c.issued_on, reason: c.reason, recorded: `${localStamp(c.recorded_at)} by ${c.who ?? 'a former user'}`,
  }));
  const received = listInvoicePaymentsIdReceivedOnByInvoiceId<{
    id: string; received_on: string; amount_pence: number; bank_details_confirmed: string | null; recorded_at: string; who: string | null;
    voided_at: string | null; void_reason: string | null; voider: string | null;
  }>(db, [r.id]).map((p) => ({
    id: p.id, received_on: p.received_on, amount: formatPence(p.amount_pence), method: 'bank transfer',
    bank_details: p.bank_details_confirmed === null ? BANK_NEVER_ASKED : words(BANK_CONFIRMATIONS, p.bank_details_confirmed, p.bank_details_confirmed),
    confirmed_off_email: p.bank_details_confirmed === 'OTHER_CHANNEL',
    recorded: `${localStamp(p.recorded_at)} by ${p.who ?? 'a former user'}`,
    voided: p.voided_at === null ? null : `voided ${localStamp(p.voided_at)} by ${p.voider ?? 'a former user'} — ${p.void_reason ?? ''}`,
  }));
  const live = r.invoice_status === 'RAISED' || r.invoice_status === 'SENT';
  return {
    id: r.id, number: formatInvoiceNumber(r.seq), number_cancelled: r.number_state === 'CANCELLED',
    claim: { id: r.claim_id, claim_ref: r.claim_ref }, client_name: r.client_name,
    kind: { key: r.kind, label: words(INVOICE_KINDS, r.kind, r.kind) },
    state: { key: r.invoice_status, label: words(CLAIM_INVOICE_STATES, r.invoice_status, r.invoice_status) },
    invoice_date: r.invoice_date, sent_on: r.sent_on,
    fee: formatPence(r.fee_pence), fee_pence: r.fee_pence,
    fee_rate: r.fee_rate === null ? null : `${(Math.round(r.fee_rate * 10000) / 100).toFixed(2)}%`,
    vat: formatPence(r.vat_pence), vat_position: r.vat_position,
    claim_figure: r.claim_value_pence === null ? null : formatPence(r.claim_value_pence),
    fee_basis: r.fee_basis, fee_warning: r.fee_warning,
    due_on: r.due_on, due_shown: r.due_on === null ? DUE_UNSET : r.due_on, due_basis: r.due_basis,
    money, credit_notes, received,
    raised: `${localStamp(r.created_at)} by ${r.raiser ?? 'a former user'}`,
    cancelled: r.cancelled_at === null ? null : `${localStamp(r.cancelled_at)} by ${r.canceller ?? 'a former user'} — ${r.cancel_reason ?? ''}`,
    comparison: r.kind === 'FEE' ? feeVersusBenefit(r) : null,
    may: {
      send: r.invoice_status === 'RAISED' && can(actor, 'invoice.write', obj),
      cancel: r.invoice_status === 'RAISED' && money.received_pence === 0 && credit_notes.length === 0 && can(actor, 'invoice.write', obj),
      credit: live && money.total_pence - money.credited_pence > 0 && can(actor, 'invoice.credit', obj),
      record_received: live && money.outstanding_pence > 0 && can(actor, 'invoice.record_received', obj),
      void_received: can(actor, 'invoice.record_received', obj),
    },
  };
}

/** One claim's invoice — authorised on the invoice and on the business, whose name it carries. */
export function claimInvoiceById(db: Db, actor: Actor, id: string, nowIso: string): ClaimInvoiceView {
  assertFinanceSection(actor);
  const r = loadInvoice(db, id);
  authorise(actor, 'invoice.read', { type: 'invoice', id: r.id, business_id: r.business_id });
  authorise(actor, 'business.read', { type: 'business', id: r.business_id });
  return viewOf(db, actor, r, nowIso);
}

/** Every claim invoice this actor may read — or one claim's. */
export function claimInvoices(db: Db, actor: Actor, nowIso: string, opts: { claim_id?: string; limit?: number } = {}): ClaimInvoiceView[] {
  const rows = opts.claim_id === undefined
    ? listInvoicesIdBusinessId<InvoiceRow>(db, [opts.limit ?? 500])
    : listInvoicesIdBusinessIdByClaimId<InvoiceRow>(db, [opts.claim_id]);
  return rows
    .filter((r) => can(actor, 'invoice.read', { type: 'invoice', id: r.id, business_id: r.business_id })
      && can(actor, 'business.read', { type: 'business', id: r.business_id }))
    .map((r) => viewOf(db, actor, r, nowIso));
}

export type ClaimMoneyLine = {
  readonly number: string | null;
  readonly kind: string;
  readonly invoice_status: string;
  readonly payment_status: string;
  readonly fee: string;
  readonly fee_pence: number | null;
  readonly vat_position: string;
  readonly outstanding: string;
  readonly due: string;
};

/** THE CLAIM PAGE'S MONEY — the claim's own invoices, for a reader on `invoice.read`. */
export function claimMoneyLines(db: Db, actor: Actor, claim_id: string, nowIso: string): ClaimMoneyLine[] {
  return claimInvoices(db, actor, nowIso, { claim_id }).map((v) => ({
    number: v.number, kind: v.kind.label, invoice_status: v.state.label, payment_status: v.money.label,
    fee: v.fee, fee_pence: v.fee_pence, vat_position: v.vat_position, outstanding: v.money.outstanding,
    due: v.due_on === null ? `No due date set yet — ${v.due_basis.replace(/^UNSET — /, '')}` : v.money.due.label,
  }));
}

/* ================================================================== *
 * 5 · RAISING AN INVOICE
 * ================================================================== */

type ClaimRow = { id: string; business_id: string; claim_ref: string; stage: string | null; created_at: string; sector: string | null };

function loadClaim(db: Db, id: string): ClaimRow {
  const c = getClaimsIdBusinessIdById<ClaimRow>(db, [id]);
  if (c === undefined) throw new NotFoundAsRefusal();
  return c;
}

/**
 * RAISE AN INVOICE ON A CLAIM — ACCOUNTING OR ADMIN.
 *
 * EVERY REFUSAL SAYS WHY, AND IS AUDITED with its code: an attempt to invoice a
 * claim that has exited, or before the fee is earned, is evidence.
 */
export function raiseInvoice(d: InvoiceDeps, actor: Actor, claim_id: string, input: Fields, opts: InvoiceOptions = {}): InvoiceResult {
  const c = loadClaim(d.db, claim_id);
  authorise(actor, 'invoice.raise', { type: 'invoice', id: c.id, business_id: c.business_id });
  const kind = clean(input['kind']) ?? 'FEE';
  if (!Object.hasOwn(INVOICE_KINDS, kind)) return { ok: false, why: 'Choose what the invoice is for: our fee, the break fee or the abort fee.', field: 'kind' };
  const refuse = (code: string, why: string): InvoiceResult => {
    record(d, actor, 'INVOICE_RAISED', 'claim', c.id, 'REFUSED', { kind, reason_code: code });
    return { ok: false, why };
  };
  const at = d.now();
  const today = localDate(at);
  const controls = opts.controls ?? FEE_CONTROLS;
  const s = claimStage(c.stage);

  // SOP 9: "Claim outside the amendment window at any point up to this stage: job stops before the fee is incurred."
  if (s.key === 'OUTSIDE_AMENDMENT_WINDOW') {
    return refuse('OUTSIDE_AMENDMENT_WINDOW',
      'This claim ended because it was too late to amend the tax return. The job stops before any fee is due, so no invoice is raised.');
  }

  let fee_pence: number;
  let fee_rate: number | null = null;
  let figure: number | null = null;
  let basis: string;
  let warning: string | null = null;
  let entity: 'company' | null = null;

  if (kind === 'FEE') {
    if (s.kind === 'EXIT') return refuse('CLAIM_EXITED', `This claim has left the procedure — ${s.label} — so our fee is not raised on it.`);
    if (s.key !== 'INVOICE') return refuse('NOT_AT_INVOICE', `Our fee is raised on a claim at the invoice stage, and this claim is at ${s.label}.`);
    const pc = loadPipelineClaim(d.db, c.id);
    const window = invoiceWindowNeed(d.db, pc, at);
    if (!window.met) return refuse('AMENDMENT_WINDOW', `${window.what} — not met: ${window.why}. The job stops before a fee is incurred.`);
    const trigger = feeTriggerReached(d.db, pc, opts.feeTrigger);
    if (!trigger.met) return refuse('FEE_TRIGGER_NOT_REACHED', `${trigger.what}: ${trigger.why}. Our fee is not raised before it is earned.`);
    if (liveFeeInvoiceCount(d.db, c.id) > 0) {
      return refuse('LIVE_INVOICE_EXISTS',
        'This claim already has a fee invoice. To change it, issue a credit note. Raise a new one only once that one is cancelled or fully credited.');
    }
    const signoff = signOffSinceEntry(d.db, pc);
    if (signoff === undefined) {
      return refuse('NO_SIGNED_FIGURE', 'The tax adviser has not signed off a figure for this claim. Our fee is worked out from it, so nothing is raised.');
    }
    figure = signoff.figure_pence;
    entity = claimantTypeForGate(d.db, c.business_id).value === 'COMPANY' ? 'company' : null;
    const f = computeFee({
      claim_value_pence: figure, sector: c.sector, entity_type: entity, tax_rate: null,
      pool_split_main_pence: null, pool_split_special_pence: null, period_start: null,
    }, controls);
    if (!f.ok) return refuse(f.code, f.why);
    fee_pence = f.fee_pence;
    fee_rate = f.fee_rate;
    warning = f.warning;
    basis = `${f.basis}. From the tax adviser’s signed-off figure, signed on ${signoff.signed_on}. ` +
      `The fee controls when it was raised: ${f.readings.above_benefit}; ${f.readings.minimum_fee}; ${f.readings.multi_site_discount}; ${f.readings.break_and_abort}.`;
  } else {
    /* PHASE 161m1 (Lakhbir, 11 November 2026): NEVER BY THE APP, WHATEVER THE SWITCH. This path used to raise clause 5's
       break fee as one flat £995 when the break-and-abort switch was on. Now a break fee is raised only by an admin, by
       hand, with the amount they enter (raiseBreakFeeByHand); and there is no abort fee, because clause 4 says no fee is
       payable where no material claim is identified. Refused and audited, as every refusal here is. */
    return kind === 'BREAK_FEE'
      ? refuse('NOT_RAISED_BY_THE_APP', 'The app never raises a break fee by itself. If the client ended the agreement early, an admin raises it by hand, from the finance page.')
      : refuse('NO_ABORT_FEE', 'There is no abort fee. The engagement letter says no fee is payable if no material claim is found, so nothing is raised.');
  }

  return writeInvoice(d, actor, c, { kind, figure, fee_pence, fee_rate, basis, warning, entity, at, today, letter: opts.letter, controls }, refuse);
}

type InvoiceFields = {
  readonly kind: string; readonly figure: number | null; readonly fee_pence: number; readonly fee_rate: number | null;
  readonly basis: string; readonly warning: string | null; readonly entity: 'company' | null; readonly at: string; readonly today: string;
  readonly letter: LetterSource | undefined; readonly controls: FeeControls; readonly detail?: Record<string, unknown>;
};

/**
 * THE INVOICE ITSELF, AS EVERY INVOICE IS WRITTEN: the VAT from the recorded position, the due date from clause 4, the
 * next number in the series, the versions with it (migration 122), audited, and announced in the same transaction.
 */
function writeInvoice(
  d: InvoiceDeps, actor: Actor, c: ClaimRow, f: InvoiceFields, refuse: (code: string, why: string) => InvoiceResult,
): InvoiceResult {
  const vat = vatForInvoice(d.db, f.fee_pence, f.today);
  if (!vat.ok) return refuse('VAT_POSITION_NOT_RECORDED', vat.why);
  const terms = letterFees(f.letter).payment_terms;
  const due_on = terms.state === 'DAYS' ? addDaysToDate(f.today, terms.days) : null;
  const due_basis = terms.state === 'DAYS'
    ? `due ${terms.label}`
    : `${DUE_UNSET} — ${terms.label} “${PAYMENT_TERMS_QUESTION}” is for the owner to decide.`;

  const id = d.newId();
  const kind = f.kind;
  d.db.tx(() => {
    insertInvoices(d.db, [id, c.business_id, c.id, kind, f.figure, f.fee_pence, f.fee_rate, 'RAISED', 'UNPAID', vat.words, vat.setting_id, vat.vat_pence,
        f.today, due_on, due_basis, f.basis, f.warning, actor.id, f.at, f.entity,
        // Phase 161m: the engine's version and every rule's, with the invoice and never after (migration 122).
        JSON.stringify(resultVersions(rulesThroughFinance()))]);
    const seq = allocateNumber(d.db, 'INVOICE', id, null, actor.id, f.at);
    // The kind, the number and whether a due date was set — never an amount.
    record(d, actor, 'INVOICE_RAISED', 'invoice', id, 'ALLOWED', {
      kind, number: formatInvoiceNumber(seq), claim_id: c.id, due: due_on === null ? DUE_UNSET : 'SET', ...(f.detail ?? {}),
    });
    ensureVatTask(d.db, d.now, d.newId, vatReading(d.db, f.at, { controls: f.controls }), actor.id);
    // Told in the same transaction: reward model C accrues its percentage on the fee AS INVOICED (the CRM listens).
    announce({ ...d, actor }, 'finance', 'invoice.raised', { invoice_id: id, kind });
  });
  return { ok: true, id };
}

/* ================================================================== *
 * 5a · THE BREAK FEE, RAISED BY HAND — ADMIN ALONE (Phase 161m1)
 * ================================================================== */

/** The stages at which a client may have ended the agreement early: withdrew, or cancelled. */
export const ENDED_EARLY_STAGES: readonly string[] = Object.freeze(['CLIENT_WITHDREW', 'CANCELLED']);

/** The most a break fee typed by hand may be: a slip of the keyboard, not a decision. */
export const BREAK_FEE_BY_HAND_MAX_PENCE = 1_000_000_00;

/**
 * RAISE CLAUSE 5'S BREAK FEE BY HAND. ADMIN ALONE (`invoice.raise_by_hand`), on a claim the client ended early, with the
 * amount the admin enters: the guide (breakFeeGuide) is shown beside the field and pre-fills it, and the admin may change
 * it, because the surveyor's charges are added by hand. One live break fee an agreement. Every refusal is audited, as
 * raiseInvoice's are; the invoice is sealed and numbered as every invoice is, and carries the versions it was raised with.
 * The audit records that the amount was typed and whether it matched the guide, never the amount (it is on the invoice).
 */
export function raiseBreakFeeByHand(d: InvoiceDeps, actor: Actor, claim_id: string, input: Fields, opts: InvoiceOptions = {}): InvoiceResult {
  const c = loadClaim(d.db, claim_id);
  authorise(actor, 'invoice.raise_by_hand', { type: 'invoice', id: c.id, business_id: c.business_id });
  const kind = 'BREAK_FEE';
  const refuse = (code: string, why: string, field?: string): InvoiceResult => {
    record(d, actor, 'INVOICE_RAISED', 'claim', c.id, 'REFUSED', { kind, by_hand: true, reason_code: code });
    return field === undefined ? { ok: false, why } : { ok: false, why, field };
  };
  const s = claimStage(c.stage);
  if (s.key === null || !ENDED_EARLY_STAGES.includes(s.key)) {
    return refuse('NOT_ENDED_EARLY', `A break fee is raised only on a claim the client ended early (withdrew or cancelled). This claim is at ${s.label}.`);
  }
  if (listInvoicesLiveBreakFeeByBusinessId<{ id: string }>(d.db, [c.business_id]).length > 0) {
    return refuse('LIVE_INVOICE_EXISTS', 'This client already has a break fee invoice. To change it, issue a credit note first.');
  }
  const raw = clean(input['amount']);
  const pounds = raw === null ? Number.NaN : Number(raw.replace(/[£,\s]/g, ''));
  const pence = Number.isFinite(pounds) && pounds > 0 ? toPence(pounds) : null;
  if (pence === null || pence <= 0) return refuse('NO_AMOUNT', 'Enter the break fee in pounds.', 'amount');
  if (pence > BREAK_FEE_BY_HAND_MAX_PENCE) return refuse('AMOUNT_TOO_LARGE', `That is more than ${formatPence(BREAK_FEE_BY_HAND_MAX_PENCE)}. Check the amount.`, 'amount');
  const note = clean(input['note']);
  if (note !== null && note.length > 2000) return refuse('NOTE_TOO_LONG', 'The note is longer than we store: 2,000 characters is the limit.', 'note');

  const guide = endedEarlyGuide(d.db, c.business_id, opts.letter);
  const matches = guide.letter_pence !== null && guide.letter_pence === pence;
  const at = d.now();
  const exact = `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const basis = `The break fee, clause 5, raised by hand by an admin: ${exact}. ` +
    `The guide on the day: ${guide.lines.join(' ')} ${matches ? 'The amount is the guide’s.' : 'The amount was entered by hand.'}` +
    (note === null ? '' : ` The admin’s note: ${note}`);
  return writeInvoice(d, actor, c, {
    kind, figure: null, fee_pence: pence, fee_rate: null, basis, warning: null, entity: null, at, today: localDate(at),
    letter: opts.letter, controls: opts.controls ?? FEE_CONTROLS, detail: { by_hand: true, amount: 'ENTERED_BY_HAND', matches_guide: matches },
  }, refuse);
}

type EndedRow = { id: string; claim_ref: string; business_id: string; stage: string; property_id: string | null; surveyor_id: string | null };

/** The break-fee guide for one client: the properties on the claims they ended early, and any surveyor recorded. */
function endedEarlyGuide(db: Db, business_id: string, letter?: LetterSource): BreakFeeGuide {
  return guideFor(listClaimsEndedEarly<EndedRow>(db).filter((r) => r.business_id === business_id), letter);
}

function guideFor(rows: readonly EndedRow[], letter?: LetterSource): BreakFeeGuide {
  return breakFeeGuide({
    properties: new Set(rows.map((r) => r.property_id).filter((p): p is string => p !== null)).size,
    claims_without_property: rows.filter((r) => r.property_id === null).length,
    surveyor_recorded: rows.some((r) => r.surveyor_id !== null),
  }, letter);
}

/** One client who ended early, as the finance page shows it. */
export type EndedEarlyClient = {
  readonly business_id: string;
  readonly client_name: string;
  readonly claims: readonly { readonly id: string; readonly claim_ref: string; readonly stage: string }[];
  /** The claim the break fee is raised on: the first of them. */
  readonly raise_on: string;
  readonly guide: BreakFeeGuide;
  /** The guide's figure in pounds, to pre-fill the admin's field; empty where the guide has none. */
  readonly prefill: string;
  /** The live break fee invoice already raised for this client, if one is. */
  readonly invoice: { readonly id: string; readonly claim_id: string } | null;
  readonly may_raise_by_hand: boolean;
};

/** Every client with a claim they ended early that this actor may read, with the break-fee guide. */
export function endedEarlyClients(db: Db, actor: Actor, opts: { letter?: LetterSource } = {}): EndedEarlyClient[] {
  const rows = listClaimsEndedEarly<EndedRow>(db)
    .filter((r) => can(actor, 'claim.read', claimObjFor(db, { id: r.id, business_id: r.business_id })));
  const byClient = new Map<string, EndedRow[]>();
  for (const r of rows) byClient.set(r.business_id, [...(byClient.get(r.business_id) ?? []), r]);
  return [...byClient.entries()].map(([business_id, claims]) => {
    const guide = guideFor(claims, opts.letter);
    const live = listInvoicesLiveBreakFeeByBusinessId<{ id: string; claim_id: string }>(db, [business_id])[0];
    const first = claims[0] as EndedRow;
    return {
      business_id,
      client_name: getBusinessesNameById<{ name: string }>(db, [business_id])?.name ?? '',
      claims: claims.map((r) => ({ id: r.id, claim_ref: r.claim_ref, stage: claimStage(r.stage).label })),
      raise_on: first.id,
      guide,
      prefill: guide.letter_pence === null ? '' : (guide.letter_pence / 100).toFixed(2),
      invoice: live === undefined ? null : { id: live.id, claim_id: live.claim_id },
      may_raise_by_hand: live === undefined && can(actor, 'invoice.raise_by_hand', { type: 'invoice', id: first.id, business_id }),
    };
  });
}

/* ================================================================== *
 * 6 · SENT, CANCELLED, CREDITED
 * ================================================================== */

export function markSent(d: InvoiceDeps, actor: Actor, id: string, input: Fields): InvoiceResult {
  const r = loadInvoice(d.db, id);
  authorise(actor, 'invoice.write', { type: 'invoice', id: r.id, business_id: r.business_id });
  if (r.invoice_status !== 'RAISED') {
    return { ok: false, why: r.invoice_status === 'SENT' ? 'This invoice is already recorded as sent.' : 'A cancelled invoice is not sent.' };
  }
  const today = localDate(d.now());
  const sent = clean(input['sent_on']) ?? today;
  if (!isDate(sent)) return { ok: false, why: 'Give the day it was sent, as a date.', field: 'sent_on' };
  if (sent < r.invoice_date) return { ok: false, why: 'An invoice is not sent before the day it was raised.', field: 'sent_on' };
  if (sent > today) return { ok: false, why: 'An invoice is recorded as sent once it has been — not on a day still to come.', field: 'sent_on' };
  d.db.tx(() => {
    updateInvoicesInvoiceStatusSentOnById(d.db, [sent, r.id]);
    record(d, actor, 'INVOICE_SENT', 'invoice', r.id, 'ALLOWED', { number: formatInvoiceNumber(r.seq) });
  });
  return { ok: true, id: r.id };
}

/**
 * CANCEL AN INVOICE RAISED IN ERROR, BEFORE IT IS SENT. Its number stays in the
 * series, recorded as cancelled, and is never issued again. A sent invoice, or one
 * with money or a credit note against it, is credited instead.
 */
export function cancelInvoice(d: InvoiceDeps, actor: Actor, id: string, input: Fields): InvoiceResult {
  const r = loadInvoice(d.db, id);
  authorise(actor, 'invoice.write', { type: 'invoice', id: r.id, business_id: r.business_id });
  if (r.invoice_status === 'CANCELLED') return { ok: false, why: 'This invoice is already cancelled.' };
  if (r.invoice_status === 'SENT') return { ok: false, why: 'A sent invoice is not cancelled — it went to the client, so it is credited, with a credit note.' };
  const m = invoiceMoney(d.db, r, d.now());
  if (m.received_pence > 0 || m.credited_pence > 0) return { ok: false, why: 'Money or a credit note is recorded against this invoice, so it is credited rather than cancelled.' };
  const reason = clean(input['reason']);
  if (reason === null) return { ok: false, why: 'Say why the invoice is cancelled.', field: 'reason' };
  if (reason.length > 2000) return { ok: false, why: 'The reason is longer than we store — 2,000 characters is the limit.' };
  const at = d.now();
  d.db.tx(() => {
    updateInvoicesInvoiceStatusCancelledAtById(d.db, [at, actor.id, reason, r.id]);
    updateInvoiceNumbersStateCancelledAtByInvoiceIdKind(d.db, [at, actor.id, r.id]);
    record(d, actor, 'INVOICE_CANCELLED', 'invoice', r.id, 'ALLOWED', { number: formatInvoiceNumber(r.seq) });
    ensureVatTask(d.db, d.now, d.newId, vatReading(d.db, at), actor.id);
  });
  return { ok: true, id: r.id };
}

function creditedSoFar(db: Db, invoice_id: string): { amount: number; vat: number } {
  const r = getInvoiceCreditNotesAVByInvoiceId<{ a: number | null; v: number | null }>(db, [invoice_id]);
  return { amount: r?.a ?? 0, vat: r?.v ?? 0 };
}

function issueCredit(
  d: InvoiceDeps, actor: Actor, r: InvoiceRow, basis: 'CREDIT_IN_FULL' | 'CLAUSE_13_REDUCTION', amount: number, vat: number,
  corrected: number | null, reason: string,
): InvoiceResult {
  const id = d.newId();
  const at = d.now();
  d.db.tx(() => {
    insertInvoiceCreditNotes(d.db, [id, r.id, basis, amount, vat, corrected, localDate(at), reason, actor.id, at]);
    const seq = allocateNumber(d.db, 'CREDIT_NOTE', r.id, id, actor.id, at);
    record(d, actor, 'CREDIT_NOTE_ISSUED', 'credit_note', id, 'ALLOWED', {
      basis, number: formatInvoiceNumber(seq), invoice_id: r.id,
    });
    ensureVatTask(d.db, d.now, d.newId, vatReading(d.db, at), actor.id);
    // Told in the same transaction: a fee reduced under clause 13 reverses reward model C's percentage on it (the CRM listens).
    announce({ ...d, actor }, 'finance', 'credit_note.issued', { credit_note_id: id, invoice_id: r.id, basis });
  });
  return { ok: true, id };
}

/** CREDIT WHAT IS LEFT, IN FULL — with a reason, and no amount typed. */
export function creditInFull(d: InvoiceDeps, actor: Actor, id: string, input: Fields): InvoiceResult {
  const r = loadInvoice(d.db, id);
  authorise(actor, 'invoice.credit', { type: 'invoice', id: r.id, business_id: r.business_id });
  if (r.invoice_status === 'CANCELLED') return { ok: false, why: 'A cancelled invoice has nothing to credit.' };
  const so = creditedSoFar(d.db, r.id);
  const amount = r.fee_pence - so.amount;
  if (amount <= 0) return { ok: false, why: 'This invoice is already credited in full.' };
  const reason = clean(input['reason']);
  if (reason === null) return { ok: false, why: 'Say why the invoice is credited.', field: 'reason' };
  if (reason.length > 2000) return { ok: false, why: 'The reason is longer than we store — 2,000 characters is the limit.' };
  return issueCredit(d, actor, r, 'CREDIT_IN_FULL', amount, Math.max(0, r.vat_pence - so.vat), null, reason);
}

/**
 * CLAUSE 13 — THE FEE RECALCULATED ON THE CORRECTED FIGURE. CRM 6 of 10's
 * FEE_CLAWBACK is the switch and it is ON since 11 Nov 2026; while it is off, or clause 13 is blank,
 * this refuses and is audited as that module audits it. On, it reads the reduced
 * figure from the claim's closed HMRC enquiry and credits the difference — the
 * calculation the letter says the client can perform.
 */
export function creditClause13(d: InvoiceDeps, actor: Actor, id: string, input: Fields, opts: InvoiceOptions = {}): InvoiceResult {
  const r = loadInvoice(d.db, id);
  authorise(actor, 'invoice.credit', { type: 'invoice', id: r.id, business_id: r.business_id });
  const reading = clawbackReading({ ...(opts.clawback === undefined ? {} : { gate: opts.clawback }), ...(opts.letter === undefined ? {} : { openTerms: opts.letter.openTerms }) });
  if (!reading.applies) {
    record(d, actor, 'FEE_CLAWBACK_NOT_APPLIED', 'invoice', r.id, 'REFUSED', { reason: reading.reason, blanks: reading.blanks.length });
    return { ok: false, why: `No clause 13 credit note is issued: ${reading.why.replace(/\.$/, '')}.` };
  }
  if (r.kind !== 'FEE' || r.invoice_status === 'CANCELLED') return { ok: false, why: 'Clause 13 reduces our fee on a raised invoice.' };
  const reduced = getHmrcEnquiriesAmendedFigurePenceByClaimIdClosedOn<{ amended_figure_pence: number }>(d.db, [r.claim_id]);
  if (reduced === undefined) return { ok: false, why: 'No reduced figure is recorded on this claim — clause 13 recalculates on the corrected figure, and there is none.' };
  const sector = getBusinessesSectorById<{ sector: string | null }>(d.db, [r.business_id])?.sector ?? null;
  let corrected = 0;
  if (reduced.amended_figure_pence > 0) {
    const f = computeFee({
      claim_value_pence: reduced.amended_figure_pence, sector, entity_type: null, tax_rate: null,
      pool_split_main_pence: null, pool_split_special_pence: null, period_start: null,
    }, opts.controls ?? FEE_CONTROLS);
    if (!f.ok) return { ok: false, why: f.why };
    corrected = f.fee_pence;
  }
  const so = creditedSoFar(d.db, r.id);
  const amount = r.fee_pence - corrected - so.amount;
  if (amount <= 0) return { ok: false, why: 'The fee on the corrected figure is not less than what this invoice still asks for, so there is nothing to credit.' };
  const vat = r.fee_pence === 0 ? 0 : Math.min(r.vat_pence - so.vat, Math.round((r.vat_pence * amount) / r.fee_pence));
  const reason = clean(input['reason']) ?? 'Clause 13: the fee recalculated on the corrected figure, and the difference credited.';
  return issueCredit(d, actor, r, 'CLAUSE_13_REDUCTION', amount, Math.max(0, vat), reduced.amended_figure_pence, reason);
}

/* ================================================================== *
 * 7 · MONEY RECEIVED — RECORDED, NOT COLLECTED
 * ================================================================== */

export function recordReceived(d: InvoiceDeps, actor: Actor, id: string, input: Fields): InvoiceResult {
  const r = loadInvoice(d.db, id);
  authorise(actor, 'invoice.record_received', { type: 'invoice', id: r.id, business_id: r.business_id });
  if (r.invoice_status === 'CANCELLED') return { ok: false, why: 'Nothing is owed on a cancelled invoice.' };
  const today = localDate(d.now());
  const on = clean(input['received_on']);
  if (!isDate(on)) return { ok: false, why: 'Give the day the money arrived, as a date.', field: 'received_on' };
  if (on > today) return { ok: false, why: 'Money is recorded once it has arrived — not on a day still to come.', field: 'received_on' };
  if (on < r.invoice_date) return { ok: false, why: 'Money against this invoice cannot have arrived before it was raised.', field: 'received_on' };
  const method = clean(input['method']) ?? 'BANK_TRANSFER';
  if (method !== 'BANK_TRANSFER') return { ok: false, why: 'Bank transfer is the only way we are paid. There is no card processor.', field: 'method' };
  const raw = clean(input['amount']);
  const pounds = raw === null ? Number.NaN : Number(raw.replace(/[£,\s]/g, ''));
  const pence = Number.isFinite(pounds) && pounds > 0 ? toPence(pounds) : null;
  if (pence === null || pence <= 0) return { ok: false, why: 'Give the amount that arrived, in pounds.', field: 'amount' };
  const m = invoiceMoney(d.db, r, d.now());
  if (pence > m.outstanding_pence) {
    return { ok: false, why: `That is more than this invoice still asks for (${m.outstanding}). Record what arrived against what is owed, and nothing more.` };
  }
  const confirmed = clean(input['bank_details_confirmed']);
  if (confirmed !== null && !Object.hasOwn(BANK_CONFIRMATIONS, confirmed)) {
    return { ok: false, why: 'Did the client check our bank details another way than email? Say yes, no or not known, or leave it blank.' };
  }
  const pid = d.newId();
  d.db.tx(() => {
    insertInvoicePayments(d.db, [pid, r.id, on, pence, 'BANK_TRANSFER', confirmed, actor.id, d.now()]);
    // Whether the details were confirmed — never the amount.
    record(d, actor, 'MONEY_RECEIVED_RECORDED', 'invoice_payment', pid, 'ALLOWED', {
      invoice_id: r.id, bank_details: confirmed ?? 'NEVER_ASKED',
    });
  });
  return { ok: true, id: pid };
}

/** A MISTAKEN RECORD, VOIDED ONCE WITH A REASON — never deleted and never edited. Returns the invoice's id. */
export function voidReceived(d: InvoiceDeps, actor: Actor, payment_id: string, input: Fields): InvoiceResult {
  const p = getInvoicePaymentsIdInvoiceIdById<{ id: string; invoice_id: string; voided_at: string | null }>(d.db, [payment_id]);
  if (p === undefined) throw new NotFoundAsRefusal();
  const r = loadInvoice(d.db, p.invoice_id);
  authorise(actor, 'invoice.record_received', { type: 'invoice', id: r.id, business_id: r.business_id });
  if (p.voided_at !== null) return { ok: false, why: 'This record is already voided.' };
  const reason = clean(input['reason']);
  if (reason === null) return { ok: false, why: 'Say why the record is voided.', field: 'reason' };
  if (reason.length > 2000) return { ok: false, why: 'The reason is longer than we store — 2,000 characters is the limit.' };
  d.db.tx(() => {
    updateInvoicePaymentsVoidedAtVoidedByById(d.db, [d.now(), actor.id, reason, p.id]);
    record(d, actor, 'MONEY_RECEIVED_VOIDED', 'invoice_payment', p.id, 'ALLOWED', { invoice_id: r.id });
  });
  return { ok: true, id: r.id };
}

/* ================================================================== *
 * 8 · THE FINANCE DASHBOARD — ACCOUNTING AND ADMIN
 * ================================================================== */

export type DashboardMonth = {
  readonly month: string;
  readonly invoiced_pence: number; readonly credited_pence: number; readonly received_pence: number; readonly expected_pence: number;
  readonly invoiced: string; readonly credited: string; readonly received: string; readonly expected: string;
};

export type ExpectedClaim = {
  readonly claim_id: string; readonly claim_ref: string; readonly client_name: string; readonly entered_invoice_on: string;
  readonly expected: string; readonly expected_pence: number | null; readonly why: string | null;
  /**
   * WHEN THE FEE IS EXPECTED — the date our report was delivered for filing, which is when the fee is
   * earned (FEE_TRIGGER). Null where no delivery is recorded: an unknown delivery has no date, and is never today.
   */
  readonly expected_on: string | null;
  readonly expected_on_reading: string;
  /** The due date an invoice raised on that delivery date would carry, where clause 4's payment terms state a number of days. */
  readonly due_if_invoiced_on_delivery: string | null;
  /** The task `rule-invoice-finance-task` raised when the claim entered INVOICE — read, never a second. */
  readonly finance_task: { readonly id: string; readonly title: string; readonly status: string; readonly due: DueReading } | null;
  readonly may_raise: boolean;
};

export type FinanceDashboard = {
  readonly months: readonly DashboardMonth[];
  readonly totals: {
    readonly invoiced: string; readonly credited: string; readonly received: string; readonly outstanding: string;
    readonly overdue: string; readonly overdue_count: number; readonly without_a_due_date: number;
  };
  readonly expected: { readonly claims: readonly ExpectedClaim[]; readonly total: string; readonly without_a_fee: number };
  readonly invoices: readonly ClaimInvoiceView[];
  readonly organisation_invoices_from_before: number;
  readonly vat: VatReading;
  readonly settings: SettingsView;
  readonly may_record_setting: boolean;
  readonly controls: ControlsView;
  /** Phase 161m1: the clients who ended early, each with the break-fee guide. Nothing is raised from it by itself. */
  readonly ended_early: readonly EndedEarlyClient[];
  /** Model B's fees to a firm — listed, never paid from here. */
  readonly introducer_fees: readonly FeeView[];
  readonly recorded_not_collected: string;
};

export const FINANCE_TASK_RULE = 'rule-invoice-finance-task';

export function financeDashboard(db: Db, actor: Actor, nowIso: string, opts: InvoiceOptions = {}): FinanceDashboard {
  assertFinanceSection(actor);
  const today = localDate(nowIso);
  const invoices = claimInvoices(db, actor, nowIso);
  const live = invoices.filter((v) => v.state.key !== 'CANCELLED');

  const expectedAll = expectedFees(db, { controls: opts.controls ?? FEE_CONTROLS })
    .filter((e) => can(actor, 'claim.read', claimObjFor(db, { id: e.claim_id, business_id: e.business_id })))
    .map((e): ExpectedClaim => {
      const c = getClaimsCreatedAtNameById<{ created_at: string; name: string }>(db, [e.claim_id]);
      const entered = localDate(enteredAt(db, { id: e.claim_id, created_at: c?.created_at ?? nowIso }, 'INVOICE'));
      const t = getStaffTasksIdTitleByClaimIdRuleId<{ id: string; title: string; status: string; due_on: string | null; owner_id: string | null; owner_role: string | null; business_id: string | null; claim_id: string | null }>(db, [e.claim_id, FINANCE_TASK_RULE]);
      const task = t !== undefined && can(actor, 'staff_task.read', taskObj(db, t))
        ? { id: t.id, title: t.title, status: t.status, due: dueReading(t.due_on, nowIso, t.status === 'COMPLETED' || t.status === 'CANCELLED') }
        : null;
      const delivered = reportDeliveredOn(db, e.claim_id);
      const terms = letterFees(opts.letter).payment_terms;
      return {
        claim_id: e.claim_id, claim_ref: e.claim_ref, client_name: c?.name ?? '', entered_invoice_on: entered,
        expected: e.expected_pence === null ? `not known — ${e.why ?? 'no fee could be computed'}` : formatPence(e.expected_pence),
        expected_pence: e.expected_pence, why: e.why,
        expected_on: delivered?.on ?? null,
        expected_on_reading: delivered === null
          ? 'NO DATE — no delivery of our report for filing is recorded, so when the fee is earned is not known'
          : `earned on ${delivered.on}, when our report was delivered for filing`,
        due_if_invoiced_on_delivery: delivered !== null && terms.state === 'DAYS' ? addDaysToDate(delivered.on, terms.days) : null,
        finance_task: task,
        may_raise: can(actor, 'invoice.raise', { type: 'invoice', id: e.claim_id, business_id: e.business_id }),
      };
    });

  const credits = listInvoiceCreditNotesInvoiceIdAmountPence<{ invoice_id: string; amount_pence: number; issued_on: string }>(db).filter((c) => invoices.some((v) => v.id === c.invoice_id));
  const payments = listInvoicePaymentsInvoiceIdAmountPenceByVoidedAt<{ invoice_id: string; amount_pence: number; received_on: string }>(db).filter((p) => invoices.some((v) => v.id === p.invoice_id));

  const months: DashboardMonth[] = Array.from({ length: 12 }, (_, i) => monthStart(today, i).slice(0, 7)).map((month) => {
    const invoiced = live.filter((v) => v.invoice_date.startsWith(month)).reduce((a, v) => a + v.fee_pence, 0);
    const credited = credits.filter((c) => c.issued_on.startsWith(month)).reduce((a, c) => a + c.amount_pence, 0);
    const received = payments.filter((p) => p.received_on.startsWith(month)).reduce((a, p) => a + p.amount_pence, 0);
    // A fee is expected in the month our report was delivered for filing; with no delivery recorded it is in no month.
    const expected = expectedAll.filter((e) => e.expected_on !== null && e.expected_on.startsWith(month)).reduce((a, e) => a + (e.expected_pence ?? 0), 0);
    return {
      month, invoiced_pence: invoiced, credited_pence: credited, received_pence: received, expected_pence: expected,
      invoiced: formatPence(invoiced), credited: formatPence(credited), received: formatPence(received), expected: formatPence(expected),
    };
  });

  const open = live.filter((v) => v.money.state === 'NOTHING_RECEIVED' || v.money.state === 'PART_RECEIVED');
  const overdue = open.filter((v) => v.money.overdue);
  const sum = (xs: readonly number[]): number => xs.reduce((a, x) => a + x, 0);
  const countedExpected = expectedAll.filter((e) => e.expected_pence !== null);

  return {
    months,
    totals: {
      invoiced: formatPence(sum(live.map((v) => v.fee_pence))),
      credited: formatPence(sum(credits.map((c) => c.amount_pence))),
      received: formatPence(sum(payments.map((p) => p.amount_pence))),
      outstanding: formatPence(sum(open.map((v) => v.money.outstanding_pence))),
      overdue: formatPence(sum(overdue.map((v) => v.money.outstanding_pence))),
      overdue_count: overdue.length,
      without_a_due_date: open.filter((v) => v.due_on === null).length,
    },
    expected: {
      claims: expectedAll,
      total: formatPence(sum(countedExpected.map((e) => e.expected_pence ?? 0))),
      without_a_fee: expectedAll.length - countedExpected.length,
    },
    invoices,
    organisation_invoices_from_before: getInvoicesCountByClaimId<{ n: number }>(db)?.n ?? 0,
    vat: vatReading(db, nowIso, { controls: opts.controls ?? FEE_CONTROLS }),
    settings: settingsView(db, actor, today),
    may_record_setting: can(actor, 'finance_setting.write', financeSectionObj()),
    controls: controlsView(opts.controls ?? FEE_CONTROLS, opts.letter),
    ended_early: endedEarlyClients(db, actor, opts.letter === undefined ? {} : { letter: opts.letter }),
    introducer_fees: feeList(db, actor),
    recorded_not_collected: RECORDED_NOT_COLLECTED,
  };
}

/* ================================================================== *
 * 9 · THE MONEY EMAILS: BUILT, AND REFUSED (Phase 161m2)
 *
 * The invoice, the clause 13 credit note and the thank-you for a payment, each on the branded layout in the approved
 * wording (invoice, credit-note and payment-received in 05-reports-and-templates/emails/emails.py). An ADMIN sends each
 * one by hand, and nothing sends one by itself. ALL THREE ARE REFUSED while the invoice-fraud procedure is not in force,
 * exactly as every other invoice email is refused today (the automation's INVOICE_EMAIL and INVOICE_REMINDER, the
 * templates' refused words): an email about an invoice or a payment is the email a fraudster copies. The thank-you
 * carries no bank details, but it names an invoice and an amount, and the procedure is what decides how we write to a
 * client about money; so it waits with the other two. Lifting the refusal is the procedure's piece of work, not this flag.
 * ================================================================== */

/**
 * THE INVOICE-FRAUD PROCEDURE: WHERE IT STANDS. CRM 7 of 10, kept here since Phase 161m2 so the finance module that
 * builds the money emails reads the same block the CRM's rules and the admin's templates read (src/modules/crm/automation.ts
 * names it from here, as before). test/finance/invoices-and-fee-controls.test.ts reads the operating procedures' export
 * and fails if this says in force while the export says draft.
 */
export const INVOICE_FRAUD_PROCEDURE: { readonly in_force: boolean; readonly where: string; readonly signoff: string } = Object.freeze({
  in_force: false,
  where: 'Section 9 of our operating procedures. It is marked as a DRAFT ADDITION, written on 11 September 2026',
  signoff: 'the solicitor, the DPO and the developer still have to sign it off',
});

/** What an admin reads when a money email is refused. */
export const MONEY_EMAIL_REFUSED =
  'Invoices, credit notes and payment emails are not sent by email yet. That waits on our invoice-fraud procedure, ' +
  'which is not in force. Send it by hand, by post or as the client asked, and record it.';

/** Null when a money email may go; otherwise why not. */
export function moneyEmailRefusal(procedure: { readonly in_force: boolean } = INVOICE_FRAUD_PROCEDURE): string | null {
  return procedure.in_force === true ? null : MONEY_EMAIL_REFUSED;
}

/** Pounds and pence as an invoice states them: "£1,234.56", and "£1,200" for whole pounds. */
export function poundsExact(pence: number): string {
  const whole = Math.floor(Math.abs(pence) / 100);
  const p = Math.abs(pence) % 100;
  return `${pence < 0 ? '-' : ''}£${whole.toLocaleString('en-GB')}${p === 0 ? '' : `.${String(p).padStart(2, '0')}`}`;
}

/** A fee rate as a person reads it: 0.03 is "3%", 0.025 is "2.5%". */
function rateWords(rate: number): string {
  return `${String(Math.round(rate * 10000) / 100)}%`;
}

function portalLink(origin: string | null): string | null {
  const o = (origin ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/?#]+$/i.test(o) ? `${o}/portal` : null;
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

/** THE INVOICE EMAIL (emails.py: invoice). The fee row is said only where the invoice carries a rate and a figure. */
export function invoiceEmail(f: {
  readonly invoice_number: string; readonly organisation: string; readonly rate: number | null; readonly allowances_pence: number | null;
  readonly amount_pence: number; readonly invoice_date: string; readonly due_on: string | null; readonly origin: string | null;
}): BrandedEmail {
  const due = f.due_on === null ? null : `${ukDate(f.due_on)} (${String(daysBetween(f.invoice_date, f.due_on))} days)`;
  const link = portalLink(f.origin);
  const rows: [string, string][] = [['Invoice', f.invoice_number]];
  if (f.rate !== null && f.allowances_pence !== null) rows.push(['Our fee', `${rateWords(f.rate)} of ${poundsExact(f.allowances_pence)} capital allowances identified`]);
  rows.push(['Amount due', poundsExact(f.amount_pence)]);
  if (due !== null) rows.push(['Due by', due]);
  return brandedEmail({
    subject: `Invoice ${f.invoice_number} from Cap Rebate`,
    preheader: f.due_on === null ? 'Our fee for your capital allowances report.' : `Our fee for your capital allowances report. Due by ${ukDate(f.due_on)}.`,
    heading: 'Your invoice',
    blocks: [
      `Thank you for working with us. Our invoice for ${f.organisation} is attached.`,
      { kind: 'facts', rows },
      '**Before you pay**, please check the bank details on the invoice match the ones in your portal. We will never change our bank details by email. If an email ever asks you to pay a different account, do not pay it: tell us at contact@caprebate.co.uk.',
    ],
    button: link === null ? null : { label: 'See the invoice in your portal', href: link },
    sign: 'The Cap Rebate team',
    security: true,
  }, { publicOrigin: f.origin });
}

/** THE CLAUSE 13 CREDIT NOTE EMAIL (emails.py: credit-note). Fees are before VAT; the credit says its VAT where it has any. */
export function creditNoteEmail(f: {
  readonly credit_number: string; readonly old_allowances_pence: number; readonly new_allowances_pence: number;
  readonly old_fee_pence: number; readonly new_fee_pence: number; readonly credit_pence: number; readonly credit_vat_pence: number;
  readonly rate: number | null;
  readonly origin: string | null;
}): BrandedEmail {
  const credit = f.credit_vat_pence > 0 ? `${poundsExact(f.credit_pence)} plus ${poundsExact(f.credit_vat_pence)} VAT` : poundsExact(f.credit_pence);
  const back = poundsExact(f.credit_pence + f.credit_vat_pence);
  const link = portalLink(f.origin);
  return brandedEmail({
    subject: `Credit note ${f.credit_number} from Cap Rebate`,
    preheader: 'Your claim was reduced, so our fee has been recalculated.',
    heading: 'A credit to your account',
    blocks: [
      `The capital allowances on your claim have been reduced from ${poundsExact(f.old_allowances_pence)} to ${poundsExact(f.new_allowances_pence)}. As our engagement letter says, our ${f.rate === null ? '' : `${rateWords(f.rate)} `}fee is recalculated on the new figure.`,
      { kind: 'facts', rows: [['Fee before', poundsExact(f.old_fee_pence)], ['Fee now', poundsExact(f.new_fee_pence)], ['Credit to you', credit]] },
      `If you have already paid, we will refund ${back} to the account you paid from. If not, the credit is taken off what you owe. The credit note is attached.`,
    ],
    button: link === null ? null : { label: 'See your account', href: link },
    sign: 'The Cap Rebate team',
  }, { publicOrigin: f.origin });
}

/** THE THANK-YOU FOR A PAYMENT (emails.py: payment-received). No bank details, and no link. */
export function paymentReceivedEmail(f: { readonly amount_pence: number; readonly invoice_number: string; readonly origin: string | null }): BrandedEmail {
  return brandedEmail({
    subject: 'Thank you for your payment',
    preheader: `We have received ${poundsExact(f.amount_pence)} for invoice ${f.invoice_number}.`,
    heading: 'Thank you for your payment',
    blocks: [
      `We have received your payment of ${poundsExact(f.amount_pence)} for invoice ${f.invoice_number}. Thank you.`,
      'If HMRC asks about your claim, we support you on our valuation free of charge, as our engagement letter says.',
    ],
    sign: 'The Cap Rebate team',
  }, { publicOrigin: f.origin });
}

export type MoneyEmailDeps = InvoiceDeps & { readonly email: EmailTransport };
/** Who it goes to (one of the company's own contacts with an email address), the site's address, and the PDF to attach. */
export type MoneyEmailInput = { readonly contact_id: string; readonly origin: string | null; readonly pdf?: Uint8Array | null };

/** An admin, on this invoice, and only while the procedure is in force: null to go on, or the refusal. */
function moneyEmailGate(actor: Actor, r: InvoiceRow): InvoiceResult | null {
  authorise(actor, 'invoice.write', { type: 'invoice', id: r.id, business_id: r.business_id });
  if (actor.role !== 'ADMIN') return { ok: false, why: 'Only an admin sends an invoice, a credit note or a payment email, and only by hand.' };
  const refused = moneyEmailRefusal();
  return refused === null ? null : { ok: false, why: refused };
}

function queueMoneyEmail(d: MoneyEmailDeps, actor: Actor, r: InvoiceRow, f: MoneyEmailInput, e: BrandedEmail, filename: string | null): InvoiceResult {
  const ct = getContactsIdBusinessIdById2<{ id: string; business_id: string | null; email: string | null }>(d.db, [f.contact_id.trim()]);
  if (ct === undefined || ct.business_id !== r.business_id) return { ok: false, why: 'Choose one of this company’s own contacts.', field: 'contact_id' };
  if (ct.email === null || ct.email.trim() === '') return { ok: false, why: 'That contact has no email address recorded. Record their address first.', field: 'contact_id' };
  if (filename !== null && (f.pdf === undefined || f.pdf === null || f.pdf.length === 0)) return { ok: false, why: 'Attach the PDF first.', field: 'pdf' };
  const pdf = f.pdf ?? null;
  const sent = d.email.send({
    to_email: ct.email.trim(), subject: e.subject, body: e.text, html: e.html, kind: 'NOTIFICATION',
    business_id: r.business_id, claim_id: r.claim_id, contact_id: ct.id, written_by: actor.id,
    ...(filename === null || pdf === null ? {} : { inline_files: [{ filename, content_type: 'application/pdf' as const, bytes: pdf }] }),
  });
  if (sent.id === null) return { ok: false, why: 'This company asked us not to contact them. Nothing was sent.' };
  record(d, actor, 'EMAIL_QUEUED', 'outbox', sent.id, 'ALLOWED', { invoice: r.id, contact: ct.id, business: r.business_id });
  return { ok: true, id: sent.id };
}

/** AN ADMIN SENDS AN INVOICE BY HAND, the invoice PDF attached. Refused while the invoice-fraud procedure is not in force. */
export function emailInvoice(d: MoneyEmailDeps, actor: Actor, invoice_id: string, f: MoneyEmailInput): InvoiceResult {
  const r = loadInvoice(d.db, invoice_id);
  const gate = moneyEmailGate(actor, r);
  if (gate !== null) return gate;
  const number = formatInvoiceNumber(r.seq);
  if (number === null || r.invoice_status === 'CANCELLED') return { ok: false, why: 'Only a raised invoice with its number is sent.' };
  const m = invoiceMoney(d.db, r, d.now());
  const e = invoiceEmail({
    invoice_number: number, organisation: r.client_name, rate: r.kind === 'FEE' ? r.fee_rate : null,
    allowances_pence: r.kind === 'FEE' ? r.claim_value_pence : null, amount_pence: m.outstanding_pence,
    invoice_date: r.invoice_date, due_on: r.due_on, origin: f.origin,
  });
  return queueMoneyEmail(d, actor, r, f, e, `invoice-${number}.pdf`);
}

/** AN ADMIN SENDS A CLAUSE 13 CREDIT NOTE BY HAND, the credit note attached. Refused as the invoice is. */
export function emailCreditNote(d: MoneyEmailDeps, actor: Actor, credit_note_id: string, f: MoneyEmailInput): InvoiceResult {
  const c = getInvoiceCreditNotesEmailById<{ id: string; invoice_id: string; basis: string; amount_pence: number; vat_pence: number;
    corrected_claim_value_pence: number | null; seq: number | null }>(d.db, [credit_note_id]);
  if (c === undefined) throw new NotFoundAsRefusal();
  const r = loadInvoice(d.db, c.invoice_id);
  const gate = moneyEmailGate(actor, r);
  if (gate !== null) return gate;
  const number = formatInvoiceNumber(c.seq);
  if (c.basis !== 'CLAUSE_13_REDUCTION' || c.corrected_claim_value_pence === null || r.claim_value_pence === null || number === null) {
    return { ok: false, why: 'This email is for a clause 13 credit note, where the claim was reduced.' };
  }
  const e = creditNoteEmail({
    credit_number: number, old_allowances_pence: r.claim_value_pence, new_allowances_pence: c.corrected_claim_value_pence,
    rate: r.fee_rate, old_fee_pence: r.fee_pence, new_fee_pence: r.fee_pence - creditedSoFar(d.db, r.id).amount, credit_pence: c.amount_pence,
    credit_vat_pence: c.vat_pence, origin: f.origin,
  });
  return queueMoneyEmail(d, actor, r, f, e, `credit-note-${number}.pdf`);
}

/** AN ADMIN THANKS A CLIENT FOR A PAYMENT RECORDED. Refused as the invoice is: see the top of this section. */
export function emailPaymentReceived(d: MoneyEmailDeps, actor: Actor, payment_id: string, f: MoneyEmailInput): InvoiceResult {
  const p = getInvoicePaymentsEmailById<{ id: string; invoice_id: string; amount_pence: number; voided_at: string | null }>(d.db, [payment_id]);
  if (p === undefined) throw new NotFoundAsRefusal();
  const r = loadInvoice(d.db, p.invoice_id);
  const gate = moneyEmailGate(actor, r);
  if (gate !== null) return gate;
  const number = formatInvoiceNumber(r.seq);
  if (p.voided_at !== null || number === null) return { ok: false, why: 'A voided record, or an invoice with no number, has no thank-you.' };
  return queueMoneyEmail(d, actor, r, f, paymentReceivedEmail({ amount_pence: p.amount_pence, invoice_number: number, origin: f.origin }), null);
}
