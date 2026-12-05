import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluatePasswordStrength,
  validateConfirmPassword,
  validateEmail,
  validateGSTIN,
  validatePhone,
} from '../src/lib/validation.ts';
import {deriveModulesFromGuidedAnswers} from '../src/lib/businessConfig.ts';
import {getDateRangeForPreset} from '../src/lib/dateRange.ts';

test('email and password validation enforce Phase 1 security rules', () => {
  assert.equal(validateEmail('owner@bizmate.in'), null);
  assert.ok(validateEmail('invalid-email') !== null);
  assert.ok(validateEmail('') !== null);

  const weak = evaluatePasswordStrength('abc');
  assert.equal(weak.isValid, false);

  const strong = evaluatePasswordStrength('Bizmate#2026');
  assert.equal(strong.isValid, true);
  assert.equal(strong.label, 'Strong');

  assert.equal(validateConfirmPassword('Bizmate#2026', 'Bizmate#2026'), null);
  assert.ok(validateConfirmPassword('Bizmate#2026', 'Mismatch1!') !== null);
  assert.equal(validatePhone('+91 98765 43210'), null);
  assert.ok(validatePhone('12') !== null);
});

test('GSTIN is ignored when not GST registered and validated when registered', () => {
  assert.equal(validateGSTIN('INVALID', false), null);
  assert.equal(validateGSTIN('', true), null); // Optional even when registered
  assert.equal(validateGSTIN('27AAPFU0939F1ZV', true), null);
  assert.ok(validateGSTIN('BADGSTIN123', true) !== null);
});

test('guided onboarding derives enabled_modules accurately without assuming GST', () => {
  const retailNoGst = deriveModulesFromGuidedAnswers({
    businessType: 'Retail',
    sellsPhysicalProducts: true,
    offersServices: false,
    hasEmployees: true,
    gstRegistered: false,
  });

  assert.equal(retailNoGst.sales, true);
  assert.equal(retailNoGst.expenses, true);
  assert.equal(retailNoGst.inventory, true);
  assert.equal(retailNoGst.suppliers, true);
  assert.equal(retailNoGst.staff, true);
  assert.equal(retailNoGst.services, false);
  assert.equal(retailNoGst.gst_reports, false);

  const freelanceWithGst = deriveModulesFromGuidedAnswers({
    businessType: 'Freelancing',
    sellsPhysicalProducts: false,
    offersServices: true,
    hasEmployees: false,
    gstRegistered: true,
  });

  assert.equal(freelanceWithGst.services, true);
  assert.equal(freelanceWithGst.inventory, false);
  assert.equal(freelanceWithGst.staff, false);
  assert.equal(freelanceWithGst.gst_reports, true);
});

test('date range filter presets produce accurate start and end ISO dates', () => {
  const ref = new Date(2026, 3, 15); // 2026-04-15 (Wednesday)
  const today = getDateRangeForPreset('today', undefined, undefined, ref);
  assert.equal(today.startDate, '2026-04-15');
  assert.equal(today.endDate, '2026-04-15');

  const thisWeek = getDateRangeForPreset('this_week', undefined, undefined, ref);
  assert.equal(thisWeek.startDate, '2026-04-13');
  assert.equal(thisWeek.endDate, '2026-04-15');

  const thisMonth = getDateRangeForPreset('this_month', undefined, undefined, ref);
  assert.equal(thisMonth.startDate, '2026-04-01');
  assert.equal(thisMonth.endDate, '2026-04-15');

  const lastMonth = getDateRangeForPreset('last_month', undefined, undefined, ref);
  assert.equal(lastMonth.startDate, '2026-03-01');
  assert.equal(lastMonth.endDate, '2026-03-31');

  const thisYear = getDateRangeForPreset('this_year', undefined, undefined, ref);
  assert.equal(thisYear.startDate, '2026-01-01');
  assert.equal(thisYear.endDate, '2026-04-15');

  const custom = getDateRangeForPreset('custom', '2026-02-01', '2026-02-14', ref);
  assert.equal(custom.startDate, '2026-02-01');
  assert.equal(custom.endDate, '2026-02-14');
});

test('migration SQL enforces idempotency, owner_id defaults, and RLS without hard deletes', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/001_phase1_init.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.profiles/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.businesses/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.business_settings/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS/i);
  assert.match(sql, /owner_id uuid NOT NULL DEFAULT auth\.uid\(\)/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /ON auth\.users/i);
  assert.match(sql, /CREATE POLICY businesses_select_own/i);
  assert.match(sql, /CREATE POLICY businesses_insert_own/i);
  assert.match(sql, /CREATE POLICY businesses_update_own/i);
  assert.match(sql, /CREATE POLICY business_settings_select_own/i);
  assert.doesNotMatch(sql, /CREATE POLICY businesses_delete/i);
});

test('dashboardMetrics computes live cashflow buckets, breakdowns, and empty health score accurately', async () => {
  const {
    buildIncomeBreakdown,
    buildMonthlyCashflowSeries,
    computeBusinessHealthScore,
    computePercentDelta,
  } = await import('../src/lib/dashboardMetrics.ts');

  assert.equal(computePercentDelta(120, 100), 20);
  assert.equal(computePercentDelta(80, 100), -20);
  assert.equal(computePercentDelta(100, 0), null);

  const emptySeries = buildMonthlyCashflowSeries({
    year: 2026,
    payments: [],
    expenses: [],
    sales: [],
  });
  assert.equal(emptySeries.hasAnyData, false);
  assert.equal(emptySeries.points.length, 12);
  assert.equal(emptySeries.totalBalance, 0);

  const populatedSeries = buildMonthlyCashflowSeries({
    year: 2026,
    payments: [
      {
        id: 'p1',
        business_id: 'b1',
        owner_id: 'u1',
        sale_id: 's1',
        purchase_id: null,
        party_type: 'customer',
        party_id: 'c1',
        party_name: 'Mehta Store',
        direction: 'received',
        is_refund: false,
        is_advance_or_credit: false,
        amount: 25000,
        payment_date: '2026-04-10',
        method: 'upi',
        reference_no: null,
        notes: null,
        created_by: 'u1',
        created_at: '2026-04-10T10:00:00Z',
      },
    ],
    expenses: [
      {
        id: 'e1',
        business_id: 'b1',
        owner_id: 'u1',
        category_id: null,
        category_name: 'Rent',
        vendor_name: 'Landlord',
        expense_date: '2026-04-05',
        description: 'Shop rent',
        amount: 10000,
        tax_amount: 0,
        total_amount: 10000,
        payment_status: 'paid',
        payment_method: 'bank_transfer',
        reference_no: null,
        is_salary_expense: false,
        salary_record_id: null,
        notes: null,
        archived_at: null,
        created_by: 'u1',
        created_at: '2026-04-05T09:00:00Z',
        updated_at: '2026-04-05T09:00:00Z',
      },
    ],
    sales: [],
  });
  assert.equal(populatedSeries.hasAnyData, true);
  assert.equal(populatedSeries.points[3].month, 'Apr');
  assert.equal(populatedSeries.points[3].income, 25000);
  assert.equal(populatedSeries.points[3].expense, -10000);
  assert.equal(populatedSeries.totalBalance, 15000);

  const income = buildIncomeBreakdown({
    sales: [
      {
        id: 's1',
        business_id: 'b1',
        owner_id: 'u1',
        invoice_number: 'INV-1',
        fy_label: 'FY26-27',
        customer_id: 'c1',
        customer_name: 'Mehta Store',
        customer_state_code: null,
        customer_gstin: null,
        sale_date: '2026-04-10',
        status: 'confirmed',
        payment_status: 'paid',
        gst_applied: false,
        tax_mode: 'none',
        invoice_discount_type: 'none',
        invoice_discount_value: 0,
        subtotal: 25000,
        discount_total: 0,
        tax_total: 0,
        cgst_total: 0,
        sgst_total: 0,
        igst_total: 0,
        grand_total: 25000,
        amount_paid: 25000,
        credited_refund_total: 0,
        notes: null,
        confirmed_at: '2026-04-10T10:00:00Z',
        cancelled_at: null,
        created_by: 'u1',
        created_at: '2026-04-10T10:00:00Z',
        updated_at: '2026-04-10T10:00:00Z',
      },
    ],
    saleItems: [],
    startDate: '2026-04-01',
    endDate: '2026-04-30',
  });
  assert.equal(income.total, 25000);
  assert.equal(income.items.length, 1);

  const emptyHealth = computeBusinessHealthScore({
    products: [],
    sales: [],
    saleItems: [],
    saleReturns: [],
    saleReturnItems: [],
    purchases: [],
    purchaseReturns: [],
    expenses: [],
    salaryRecords: [],
    startDate: '2026-04-01',
    endDate: '2026-04-30',
  });
  assert.equal(emptyHealth.hasData, false);
  assert.equal(emptyHealth.score, null);
});
