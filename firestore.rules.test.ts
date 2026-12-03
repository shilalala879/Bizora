/**
 * Bizora Phase 1 & Phase 2: Firestore Security Rules Verification Suite
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules enforces global default-deny catch-all and rules_version 2', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);
});

test('firestore.rules enforces verified user identity, ID regex hardening, and server timestamps', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /isValidId\(/);
  assert.match(rules, /request\.time/);
  assert.doesNotMatch(rules, /allow\s+read\s*:\s*if\s+true/);
  assert.doesNotMatch(rules, /allow\s+write\s*:\s*if\s+true/);
  assert.doesNotMatch(rules, /allow\s+read\s*:\s*if\s+isSignedIn\(\)/);
});

test('every collection in firebase-blueprint.json is secured with strict validation and no hard deletes', () => {
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    firestore: Record<string, unknown>;
  };
  const rules = fs.readFileSync(rulesPath, 'utf8');

  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const baseCollection = collectionPath.split('/')[1];
    assert.ok(
      rules.includes(`match /${baseCollection}/`),
      `Missing match block for /${baseCollection}`
    );
  }

  assert.match(rules, /match \/profiles\/\{userId\}[\s\S]*allow list:\s*if false;/);
  assert.match(rules, /match \/businesses\/\{businessId\}[\s\S]*allow delete:\s*if false;/);
  assert.match(rules, /match \/business_settings\/\{businessId\}[\s\S]*allow delete:\s*if false;/);
  assert.match(rules, /match \/categories\/\{categoryId\}[\s\S]*allow delete:\s*if false;/);
  assert.match(rules, /match \/products\/\{productId\}[\s\S]*allow delete:\s*if false;/);
  assert.match(rules, /match \/services\/\{serviceId\}[\s\S]*allow delete:\s*if false;/);
  assert.match(rules, /match \/inventory_movements\/\{movementId\}[\s\S]*allow update:\s*if false;\s*allow delete:\s*if false;/);
});

test('products and inventory_movements enforce atomic pairing, negative stock policy, and immutable ownership', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /getAfter\(\/databases\/\$\(database\)\/documents\/inventory_movements\/\$\(incoming\(\)\.last_movement_id\)\)/);
  assert.match(rules, /getAfter\(\/databases\/\$\(database\)\/documents\/products\/\$\(incoming\(\)\.product_id\)\)/);
  assert.match(rules, /get\('allow_negative_stock', false\) == true/);
  assert.match(rules, /incoming\(\)\.owner_id\s*==\s*existing\(\)\.owner_id/);
});

test('Phase 3 collections enforce append-only ledgers, monotonic counters, and confirmed-sale immutability', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');

  for (const appendOnlyCol of [
    'payments',
    'sale_returns',
    'sale_return_items',
    'purchase_returns',
    'purchase_return_items',
    'audit_logs',
  ]) {
    const blockRegex = new RegExp(
      `match \\/${appendOnlyCol}\\/\\{[^}]+\\}[\\s\\S]*?allow update:\\s*if false;\\s*allow delete:\\s*if false;`
    );
    assert.match(rules, blockRegex, `/${appendOnlyCol} must be strictly append-only`);
  }

  assert.match(rules, /incoming\(\)\.last_seq\s*==\s*existing\(\)\.last_seq \+ 1/);
  assert.match(rules, /existing\(\)\.status\s*==\s*'confirmed'[\s\S]*affectedKeys\(\)\.hasOnly\(\[\s*'amount_paid',\s*'credited_refund_total',\s*'payment_status',\s*'updated_at'\s*\]\)/);
  assert.match(rules, /existing\(\)\.status in \['draft', 'ordered'\]\s*&& incoming\(\)\.status == 'cancelled'/);
  assert.match(rules, /incoming\(\)\.returned_quantity <= existing\(\)\.quantity/);
  assert.match(rules, /incoming\(\)\.returned_quantity <= existing\(\)\.received_quantity/);
});

test('Phase 4 collections enforce no hard deletes, salary-expense atomic pairing, and paid salary lock', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');

  for (const col of ['expenses', 'employees', 'attendance', 'salary_records']) {
    const deleteFalseRegex = new RegExp(`match \\/${col}\\/\\{[^}]+\\}[\\s\\S]*?allow delete:\\s*if false;`);
    assert.match(rules, deleteFalseRegex, `/${col} must forbid hard deletes`);
  }

  assert.match(rules, /existing\(\)\.is_salary_expense == false/);
  assert.match(rules, /existing\(\)\.status == 'draft'/);
  assert.match(
    rules,
    /getAfter\(\/databases\/\$\(database\)\/documents\/expenses\/\$\(incoming\(\)\.expense_id\)\)\.data\.is_salary_expense == true/
  );
  assert.match(
    rules,
    /getAfter\(\/databases\/\$\(database\)\/documents\/salary_records\/\$\(incoming\(\)\.salary_record_id\)\)\.data\.status == 'paid'/
  );
  assert.match(rules, /data\.hours_worked >= 0 && data\.hours_worked <= 24/);
});


