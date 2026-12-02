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
