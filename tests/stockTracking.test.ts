/**
 * Bizora Stock Import & Export Date Tracking Verification Suite
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeMovementUpdate,
  computeProductStockSummary,
  enrichProductMovementsWithBalance,
  filterProductMovements,
  formatDateTimeIST,
  getISTDateKey,
  getMovementTone,
  getStockDateRangeForPreset,
} from '../src/lib/inventoryMath';
import type {InventoryMovement, Product} from '../src/types/database';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    product_code: 'PRD-001',
    name: 'Arabica Coffee Beans',
    description: null,
    category_id: null,
    purchase_price: 100,
    selling_price: 180,
    avg_cost: 100,
    current_stock: 120,
    last_movement_id: 'mov-4',
    unit: 'kg',
    barcode: null,
    image_path: null,
    tax_rate: 5,
    tax_inclusive: false,
    low_stock_threshold: 10,
    expiry_tracked: true,
    supplier_id: null,
    archived_at: null,
    created_at: '2026-06-01T04:30:00.000Z',
    updated_at: '2026-06-15T10:00:00.000Z',
    ...overrides,
  };
}

function makeMovement(overrides: Partial<InventoryMovement> = {}): InventoryMovement {
  return {
    id: 'mov-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    product_id: 'prod-1',
    product_name: 'Arabica Coffee Beans',
    unit: 'kg',
    movement_type: 'opening',
    quantity_change: 100,
    quantity_in: 100,
    quantity_out: 0,
    balance_after: 100,
    unit_cost: 100,
    total_value: 10000,
    party_name: null,
    reference_type: 'opening_balance',
    reference_id: null,
    reason: 'Opening stock recorded on product creation',
    batch_no: null,
    expiry_date: null,
    created_by: 'user-1',
    created_by_name: 'Nidhi',
    created_at: '2026-06-01T04:30:00.000Z',
    ...overrides,
  };
}

test('Opening 100 + Import 50 - Export 20 - Sale 10 computes balance 120, Total Imported 50, Total Exported 30, and chronological running balances', () => {
  const product = makeProduct({current_stock: 120});
  const movements: InventoryMovement[] = [
    makeMovement({
      id: 'm1',
      movement_type: 'opening',
      quantity_change: 100,
      quantity_in: 100,
      quantity_out: 0,
      balance_after: 100,
      created_at: '2026-06-01T04:30:00.000Z',
    }),
    makeMovement({
      id: 'm2',
      movement_type: 'stock_import',
      quantity_change: 50,
      quantity_in: 50,
      quantity_out: 0,
      balance_after: 150,
      unit_cost: 120,
      total_value: 6000,
      party_name: 'Coorg Estate Suppliers',
      batch_no: 'BATCH-2026-06',
      expiry_date: '2027-06-01',
      reason: 'Fresh seasonal stock import',
      created_at: '2026-06-10T06:00:00.000Z',
    }),
    makeMovement({
      id: 'm3',
      movement_type: 'stock_export',
      quantity_change: -20,
      quantity_in: 0,
      quantity_out: 20,
      balance_after: 130,
      unit_cost: 106.67,
      total_value: 2133.4,
      party_name: 'Indiranagar Cafe Branch',
      reason: 'Stock dispatched to retail branch',
      created_at: '2026-06-12T08:15:00.000Z',
    }),
    makeMovement({
      id: 'm4',
      movement_type: 'sale',
      quantity_change: -10,
      quantity_in: 0,
      quantity_out: 10,
      balance_after: 120,
      unit_cost: 106.67,
      total_value: 1066.7,
      party_name: 'Walk-in Customer',
      reference_type: 'sale',
      reference_id: 'sale-101',
      reason: 'Sale confirmed: INV-2026-27-0001',
      created_at: '2026-06-15T09:30:00.000Z',
    }),
  ];

  const summary = computeProductStockSummary(product, movements);
  assert.equal(summary.currentStock, 120);
  assert.equal(summary.openingStock, 100);
  assert.equal(summary.totalImported, 50);
  assert.equal(summary.totalExported, 30);
  assert.equal(summary.lastImportAt, '2026-06-10T06:00:00.000Z');
  assert.equal(summary.lastExportAt, '2026-06-15T09:30:00.000Z');

  // Enriched ledger returns newest first with exact running balance at each point in time
  const enriched = enrichProductMovementsWithBalance(movements);
  assert.deepEqual(
    enriched.map((m) => ({id: m.id, balance: m.running_balance, in: m.resolved_quantity_in, out: m.resolved_quantity_out})),
    [
      {id: 'm4', balance: 120, in: 0, out: 10},
      {id: 'm3', balance: 130, in: 0, out: 20},
      {id: 'm2', balance: 150, in: 50, out: 0},
      {id: 'm1', balance: 100, in: 100, out: 0},
    ]
  );
});

test('WAC updates on stock_import and stays unchanged on stock_export', () => {
  const afterImport = computeMovementUpdate({
    currentStock: 100,
    currentAvgCost: 100,
    movementType: 'stock_import',
    quantityChange: 50,
    unitCost: 130,
    allowNegativeStock: false,
  });
  assert.equal(afterImport.newStock, 150);
  assert.equal(afterImport.newAvgCost, 110);

  const afterExport = computeMovementUpdate({
    currentStock: afterImport.newStock,
    currentAvgCost: afterImport.newAvgCost,
    movementType: 'stock_export',
    quantityChange: -20,
    unitCost: 110,
    allowNegativeStock: false,
  });
  assert.equal(afterExport.newStock, 130);
  assert.equal(afterExport.newAvgCost, 110);
});

test('Asia/Kolkata IST date boundaries and formatting work accurately across UTC midnight', () => {
  // 2026-06-14T19:00:00Z = 2026-06-15 00:30:00 IST
  const utcEvening = '2026-06-14T19:00:00.000Z';
  assert.equal(getISTDateKey(utcEvening), '2026-06-15');
  const formatted = formatDateTimeIST(utcEvening);
  assert.match(formatted, /15 Jun 2026/);
  assert.match(formatted, /12:30:00\s?(am|AM)/);
});

test('Date presets, movement type groups, search, and movement tones filter accurately in IST', () => {
  const refNow = new Date('2026-06-15T10:00:00.000Z'); // 2026-06-15 15:30 IST
  assert.deepEqual(getStockDateRangeForPreset('today', '', '', refNow), {
    startDate: '2026-06-15',
    endDate: '2026-06-15',
  });
  assert.deepEqual(getStockDateRangeForPreset('yesterday', '', '', refNow), {
    startDate: '2026-06-14',
    endDate: '2026-06-14',
  });
  assert.deepEqual(getStockDateRangeForPreset('last_7_days', '', '', refNow), {
    startDate: '2026-06-09',
    endDate: '2026-06-15',
  });
  assert.deepEqual(getStockDateRangeForPreset('previous_month', '', '', refNow), {
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });

  const enriched = enrichProductMovementsWithBalance([
    makeMovement({
      id: 'm1',
      movement_type: 'opening',
      quantity_change: 100,
      created_at: '2026-05-20T05:00:00.000Z',
    }),
    makeMovement({
      id: 'm2',
      movement_type: 'stock_import',
      quantity_change: 50,
      party_name: 'Coorg Estate Suppliers',
      batch_no: 'BATCH-99',
      reason: 'Import batch 99',
      created_at: '2026-06-14T19:00:00.000Z', // 2026-06-15 IST!
    }),
    makeMovement({
      id: 'm3',
      movement_type: 'stock_export',
      quantity_change: -20,
      party_name: 'Koramangala Store',
      reason: 'Branch transfer',
      created_at: '2026-06-14T06:00:00.000Z', // 2026-06-14 IST
    }),
  ]);

  const todayOnly = filterProductMovements(enriched, {
    datePreset: 'today',
    movementFilter: 'all',
    referenceNow: refNow,
  });
  assert.deepEqual(todayOnly.map((m) => m.id), ['m2']);

  const searchSupplier = filterProductMovements(enriched, {
    datePreset: 'all',
    movementFilter: 'stock_import',
    search: 'coorg',
    referenceNow: refNow,
  });
  assert.deepEqual(searchSupplier.map((m) => m.id), ['m2']);

  assert.equal(getMovementTone({movement_type: 'stock_import', quantity_change: 10}), 'in');
  assert.equal(getMovementTone({movement_type: 'purchase_receipt', quantity_change: 10}), 'in');
  assert.equal(getMovementTone({movement_type: 'stock_export', quantity_change: -5}), 'out');
  assert.equal(getMovementTone({movement_type: 'sale', quantity_change: -5}), 'out');
  assert.equal(getMovementTone({movement_type: 'opening', quantity_change: 100}), 'neutral');
  assert.equal(getMovementTone({movement_type: 'adjustment_increase', quantity_change: 5}), 'neutral');
});

test('Legacy movements without quantity_in/quantity_out/total_value fallback cleanly during enrichment', () => {
  const legacy: InventoryMovement[] = [
    {
      id: 'legacy-1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      product_id: 'prod-1',
      movement_type: 'opening',
      quantity_change: 25,
      unit_cost: 40,
      reference_type: null,
      reference_id: null,
      reason: 'Legacy opening',
      batch_no: null,
      expiry_date: null,
      created_by: 'user-1',
      created_by_name: 'Owner',
      created_at: '2026-04-01T10:00:00.000Z',
    },
    {
      id: 'legacy-2',
      business_id: 'biz-1',
      owner_id: 'user-1',
      product_id: 'prod-1',
      movement_type: 'sale',
      quantity_change: -5,
      unit_cost: 40,
      reference_type: 'sale',
      reference_id: 's-1',
      reason: 'Legacy sale',
      batch_no: null,
      expiry_date: null,
      created_by: 'user-1',
      created_by_name: 'Owner',
      created_at: '2026-04-02T10:00:00.000Z',
    },
  ];

  const enriched = enrichProductMovementsWithBalance(legacy);
  assert.equal(enriched[0].running_balance, 20);
  assert.equal(enriched[0].resolved_quantity_out, 5);
  assert.equal(enriched[0].resolved_total_value, 200);
  assert.equal(enriched[1].running_balance, 25);
  assert.equal(enriched[1].resolved_quantity_in, 25);
});

test('Migration 005 and firestore.rules enforce stock tracking columns, server timestamps, and append-only immutability', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/005_phase5_stock_tracking.sql'),
    'utf8'
  );
  assert.match(sql, /ADD COLUMN IF NOT EXISTS product_name text/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS quantity_in numeric\(14,3\)/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS quantity_out numeric\(14,3\)/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS balance_after numeric\(14,3\)/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS total_value numeric\(14,2\)/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS party_name text/);
  assert.match(sql, /'stock_import'/);
  assert.match(sql, /'stock_export'/);
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /now\(\)/);

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /'stock_import'/);
  assert.match(rules, /'stock_export'/);
  assert.match(rules, /incoming\(\)\.balance_after/);
  assert.match(rules, /incoming\(\)\.created_at == request\.time/);
  assert.match(rules, /match \/inventory_movements\/\{movementId\}[\s\S]*allow update:\s*if false;\s*allow delete:\s*if false;/);

  const serviceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/inventoryService.ts'),
    'utf8'
  );
  assert.doesNotMatch(serviceSrc, /tx\.get\(movementRef\)/);
});
