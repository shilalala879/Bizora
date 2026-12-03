/**
 * Bizora Phase 3 Verification Tests
 * Covers: decimal precision (ROUND_HALF_UP), line & proportional invoice discounts,
 * tax-inclusive vs exclusive GST, intra/inter/unknown state splits, non-GST businesses,
 * payment status derivation & overpayment guard, proportional returns, customer/supplier
 * outstanding balances (including cancelled-sale credit reallocation), dashboard KPI separation
 * (revenue excl. tax vs cash collected), FY boundaries, and Phase 3 SQL idempotency.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  addMoney,
  computeCustomerOutstanding,
  computeDashboardSalesKpis,
  computeDocumentTotals,
  computeProportionalReturnLine,
  computeRemainingBalance,
  computeSupplierPayable,
  derivePaymentStatus,
  roundMoney,
  subMoney,
  validatePaymentAgainstRemaining,
} from '../src/lib/financeMath';
import {getFinancialYearLabel} from '../src/lib/businessConfig';
import type {Payment, Purchase, Sale, SaleReturn} from '../src/types/database';

function makeSale(overrides: Partial<Sale> = {}): Sale {
  return {
    id: 'sale-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    invoice_number: 'INV-2026-27-0001',
    fy_label: '2026-27',
    customer_id: 'cust-1',
    customer_name: 'Acme Traders',
    customer_state_code: '27',
    customer_gstin: null,
    sale_date: '2026-05-10',
    status: 'confirmed',
    payment_status: 'unpaid',
    gst_applied: true,
    tax_mode: 'intra_state',
    invoice_discount_type: 'none',
    invoice_discount_value: 0,
    subtotal: 1000,
    discount_total: 0,
    tax_total: 180,
    cgst_total: 90,
    sgst_total: 90,
    igst_total: 0,
    grand_total: 1180,
    amount_paid: 0,
    credited_refund_total: 0,
    notes: null,
    confirmed_at: '2026-05-10T10:00:00.000Z',
    cancelled_at: null,
    created_by: 'user-1',
    created_at: '2026-05-10T10:00:00.000Z',
    updated_at: '2026-05-10T10:00:00.000Z',
    ...overrides,
  };
}

function makePurchase(overrides: Partial<Purchase> = {}): Purchase {
  return {
    id: 'pur-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    purchase_number: 'PO-2026-27-0001',
    fy_label: '2026-27',
    supplier_id: 'sup-1',
    supplier_name: 'Metro Wholesale',
    supplier_state_code: '27',
    supplier_gstin: null,
    supplier_invoice_no: null,
    purchase_date: '2026-05-05',
    status: 'received',
    payment_status: 'unpaid',
    gst_applied: true,
    tax_mode: 'intra_state',
    invoice_discount_type: 'none',
    invoice_discount_value: 0,
    subtotal: 500,
    discount_total: 0,
    tax_total: 90,
    cgst_total: 45,
    sgst_total: 45,
    igst_total: 0,
    grand_total: 590,
    amount_paid: 0,
    credited_refund_total: 0,
    notes: null,
    ordered_at: '2026-05-05T09:00:00.000Z',
    received_at: '2026-05-05T11:00:00.000Z',
    cancelled_at: null,
    created_by: 'user-1',
    created_at: '2026-05-05T09:00:00.000Z',
    updated_at: '2026-05-05T11:00:00.000Z',
    ...overrides,
  };
}

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    direction: 'received',
    party_type: 'customer',
    party_id: 'cust-1',
    party_name: 'Acme Traders',
    sale_id: 'sale-1',
    purchase_id: null,
    is_refund: false,
    is_advance_or_credit: false,
    amount: 500,
    payment_date: '2026-05-10',
    method: 'upi',
    reference_no: null,
    notes: null,
    created_by: 'user-1',
    created_at: '2026-05-10T10:05:00.000Z',
    ...overrides,
  };
}

test('decimal precision avoids IEEE-754 drift and rounds half-up per line then sums', () => {
  assert.equal(addMoney(0.1, 0.2), 0.3);
  assert.equal(subMoney(1.0, 0.9), 0.1);
  assert.equal(roundMoney(19.995), 20);
  assert.equal(roundMoney(10.005), 10.01);

  // 3 lines of 1 * 33.33 @ 18% GST -> per-line tax = round(33.33 * 0.18) = 6.00, total tax = 18.00
  const doc = computeDocumentTotals({
    lines: [
      {quantity: 1, unit_price: 33.33, discount_type: 'none', discount_value: 0, tax_rate: 18, tax_inclusive: false},
      {quantity: 1, unit_price: 33.33, discount_type: 'none', discount_value: 0, tax_rate: 18, tax_inclusive: false},
      {quantity: 1, unit_price: 33.33, discount_type: 'none', discount_value: 0, tax_rate: 18, tax_inclusive: false},
    ],
    gstRegistered: true,
    businessStateCode: '27',
    partyStateCode: '27',
    invoiceDiscountType: 'none',
    invoiceDiscountValue: 0,
  });

  assert.equal(doc.subtotal, 99.99);
  assert.equal(doc.tax_total, 18);
  assert.equal(doc.grand_total, 117.99);
});

test('percentage & fixed line discounts + proportional invoice discount reconcile exact pennies', () => {
  const doc = computeDocumentTotals({
    lines: [
      // gross = 100.00, 10% disc = 10.00 -> netAfterLine = 90.00
      {quantity: 1, unit_price: 100, discount_type: 'percent', discount_value: 10, tax_rate: 18, tax_inclusive: false},
      // gross = 200.00, fixed 20.00 -> netAfterLine = 180.00
      {quantity: 2, unit_price: 100, discount_type: 'fixed', discount_value: 20, tax_rate: 18, tax_inclusive: false},
      // gross = 100.00, no line disc -> netAfterLine = 100.00
      {quantity: 1, unit_price: 100, discount_type: 'none', discount_value: 0, tax_rate: 18, tax_inclusive: false},
    ],
    gstRegistered: true,
    businessStateCode: '27',
    partyStateCode: '29',
    // sumNetAfterLine = 370.00; invoice fixed discount 10.00 splits 90/370, 180/370, remainder on last line
    invoiceDiscountType: 'fixed',
    invoiceDiscountValue: 10,
  });

  const allocatedSum = doc.lines.reduce((s, l) => addMoney(s, l.allocated_invoice_discount), 0);
  assert.equal(allocatedSum, 10);
  assert.equal(doc.discount_total, 40); // 10 + 20 + 10
  assert.equal(doc.subtotal, 360); // 370 - 10
  assert.equal(doc.tax_mode, 'inter_state');
  assert.equal(doc.igst_total, doc.tax_total);
  assert.equal(doc.cgst_total, 0);
  assert.equal(doc.sgst_total, 0);
});

test('tax-inclusive pricing extracts taxable base accurately and preserves line total', () => {
  const doc = computeDocumentTotals({
    lines: [
      {quantity: 1, unit_price: 118, discount_type: 'none', discount_value: 0, tax_rate: 18, tax_inclusive: true},
    ],
    gstRegistered: true,
    businessStateCode: '27',
    partyStateCode: '27',
    invoiceDiscountType: 'none',
    invoiceDiscountValue: 0,
  });

  assert.equal(doc.subtotal, 100);
  assert.equal(doc.tax_total, 18);
  assert.equal(doc.cgst_total, 9);
  assert.equal(doc.sgst_total, 9);
  assert.equal(doc.grand_total, 118);
});

test('non-GST businesses strip all tax regardless of line tax rates', () => {
  const doc = computeDocumentTotals({
    lines: [
      {quantity: 2, unit_price: 250, discount_type: 'none', discount_value: 0, tax_rate: 18, tax_inclusive: true},
    ],
    gstRegistered: false,
    businessStateCode: '27',
    partyStateCode: '27',
    invoiceDiscountType: 'none',
    invoiceDiscountValue: 0,
  });

  assert.equal(doc.gst_applied, false);
  assert.equal(doc.tax_mode, 'none');
  assert.equal(doc.tax_total, 0);
  assert.equal(doc.cgst_total, 0);
  assert.equal(doc.sgst_total, 0);
  assert.equal(doc.igst_total, 0);
  assert.equal(doc.subtotal, 500);
  assert.equal(doc.grand_total, 500);
});

test('GST split handles intra-state odd-paise and unknown-state correctly', () => {
  // Odd tax_amount: 1 * 0.50 @ 18% = 0.09 -> cgst 0.05, sgst 0.04
  const intraOdd = computeDocumentTotals({
    lines: [
      {quantity: 1, unit_price: 0.5, discount_type: 'none', discount_value: 0, tax_rate: 18, tax_inclusive: false},
    ],
    gstRegistered: true,
    businessStateCode: '27',
    partyStateCode: '27',
    invoiceDiscountType: 'none',
    invoiceDiscountValue: 0,
  });
  assert.equal(intraOdd.tax_mode, 'intra_state');
  assert.equal(intraOdd.tax_total, 0.09);
  assert.equal(intraOdd.cgst_total, 0.05);
  assert.equal(intraOdd.sgst_total, 0.04);

  const unknownState = computeDocumentTotals({
    lines: [
      {quantity: 1, unit_price: 100, discount_type: 'none', discount_value: 0, tax_rate: 18, tax_inclusive: false},
    ],
    gstRegistered: true,
    businessStateCode: '27',
    partyStateCode: null,
    invoiceDiscountType: 'none',
    invoiceDiscountValue: 0,
  });
  assert.equal(unknownState.tax_mode, 'unknown_state');
  assert.equal(unknownState.tax_total, 18);
  assert.equal(unknownState.cgst_total, 0);
  assert.equal(unknownState.sgst_total, 0);
  assert.equal(unknownState.igst_total, 0);
});

test('payment status derivation, remaining balance, and overpayment guard enforce strict rules', () => {
  assert.equal(derivePaymentStatus(1000, 0, 0), 'unpaid');
  assert.equal(derivePaymentStatus(1000, 400, 0), 'partial');
  assert.equal(derivePaymentStatus(1000, 800, 200), 'paid');
  assert.equal(computeRemainingBalance(1000, 400, 150), 450);

  const blocked = validatePaymentAgainstRemaining({
    amount: 500,
    remainingBalance: 450,
    allowOverpaymentAsCredit: false,
  });
  assert.ok(blocked && blocked.includes('exceeds remaining balance'));

  const allowedCredit = validatePaymentAgainstRemaining({
    amount: 500,
    remainingBalance: 450,
    allowOverpaymentAsCredit: true,
  });
  assert.equal(allowedCredit, null);
});

test('proportional returns, customer outstanding (with credit reallocation), supplier payable, and dashboard KPIs separate revenue from cash', () => {
  const retLine = computeProportionalReturnLine({
    originalQuantity: 4,
    returnQuantity: 1,
    lineTaxableAmount: 400,
    lineTaxAmount: 72,
    lineTotal: 472,
  });
  assert.equal(retLine.taxableRefund, 100);
  assert.equal(retLine.taxRefund, 18);
  assert.equal(retLine.totalRefund, 118);

  const sales: Sale[] = [
    // Open confirmed sale: 1180 total, 500 paid -> 680 due (subtotal 1000)
    makeSale({id: 's1', sale_date: '2026-05-10', grand_total: 1180, subtotal: 1000, amount_paid: 500}),
    // Cancelled sale where 200 payment was retained as customer credit
    makeSale({
      id: 's2',
      sale_date: '2026-05-12',
      status: 'cancelled',
      grand_total: 590,
      subtotal: 500,
      amount_paid: 200,
    }),
  ];
  const payments: Payment[] = [
    makePayment({id: 'p1', sale_id: 's1', amount: 500, payment_date: '2026-05-10'}),
    makePayment({id: 'p2', sale_id: 's2', amount: 200, payment_date: '2026-05-12'}),
    // Unallocated advance receipt 100
    makePayment({
      id: 'p3',
      sale_id: null,
      is_advance_or_credit: true,
      amount: 100,
      payment_date: '2026-05-13',
    }),
  ];

  // Customer outstanding = 680 due - 200 cancelled sale credit - 100 unallocated credit = 380
  assert.equal(computeCustomerOutstanding({customerId: 'cust-1', sales, payments}), 380);

  const purchases: Purchase[] = [makePurchase({id: 'pur-1', grand_total: 590, amount_paid: 200})];
  assert.equal(
    computeSupplierPayable({supplierId: 'sup-1', purchases, payments: []}),
    390
  );

  const saleReturns: SaleReturn[] = [
    {
      id: 'sr-1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      return_number: 'SR-2026-27-0001',
      sale_id: 's1',
      customer_id: 'cust-1',
      customer_name: 'Acme Traders',
      return_date: '2026-05-14',
      subtotal: 100,
      tax_total: 18,
      refund_total: 118,
      refund_method: 'customer_credit',
      reason: 'Damaged item',
      created_by: 'user-1',
      created_at: '2026-05-14T10:00:00.000Z',
    },
  ];

  const kpis = computeDashboardSalesKpis({
    sales,
    saleReturns,
    payments,
    purchases,
    purchaseReturns: [],
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });

  // Confirmed sale subtotal (1000) minus return subtotal (100) = 900 revenue excl tax
  assert.equal(kpis.revenueExclTax, 900);
  // Cash collected = 500 + 200 + 100 = 800 (kept strictly separate from revenue!)
  assert.equal(kpis.cashReceived, 800);
  assert.equal(kpis.salesCount, 1);
  assert.equal(kpis.outstandingReceivables, 680);
  assert.equal(kpis.pendingPayables, 390);
});

test('financial year label resets cleanly across April and January FY boundaries', () => {
  assert.equal(getFinancialYearLabel('2026-03-31', 4), '2025-26');
  assert.equal(getFinancialYearLabel('2026-04-01', 4), '2026-27');
  assert.equal(getFinancialYearLabel('2026-02-15', 1), '2026');
});

test('Phase 3 SQL migration preserves idempotency, numeric precision, append-only triggers, and confirm_sale RPC', () => {
  const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/003_phase3_transactions.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.customers/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.suppliers/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.invoice_counters/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.sales/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.sale_items/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.purchases/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.purchase_items/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.payments/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.sale_returns/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.purchase_returns/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.audit_logs/);
  assert.match(sql, /numeric\(14,2\)/);
  assert.match(sql, /numeric\(14,3\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.confirm_sale/);
  assert.match(sql, /BEFORE UPDATE OR DELETE ON public\.payments/);
  assert.match(sql, /BEFORE UPDATE OR DELETE ON public\.audit_logs/);
});
