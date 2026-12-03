/**
 * Bizora Phase 2 Verification Tests
 * Covers: WAC stock math, decimal precision, stock parity, negative stock rules,
 * inventory valuation, velocity/dead-stock detection, and SQL schema parity.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  addQuantities,
  analyzeStockVelocity,
  computeMargin,
  computeMovementUpdate,
  computeProductValuation,
  computeTotalInventoryValuation,
  getStockStatus,
  roundMoney,
  sumMovementsQuantity,
} from '../src/lib/inventoryMath';
import type {InventoryMovement, Product} from '../src/types/database';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    product_code: 'PRD-001',
    name: 'Test Item',
    description: null,
    category_id: null,
    purchase_price: 100,
    selling_price: 150,
    avg_cost: 0,
    current_stock: 0,
    last_movement_id: null,
    unit: 'pcs',
    barcode: null,
    image_path: null,
    tax_rate: 18,
    tax_inclusive: false,
    low_stock_threshold: 5,
    expiry_tracked: false,
    supplier_id: null,
    archived_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeMovement(overrides: Partial<InventoryMovement> = {}): InventoryMovement {
  return {
    id: 'mov-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    product_id: 'prod-1',
    movement_type: 'opening',
    quantity_change: 10,
    unit_cost: 100,
    reference_type: null,
    reference_id: null,
    reason: 'Initial stock',
    batch_no: null,
    expiry_date: null,
    created_by: 'user-1',
    created_by_name: 'Owner',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('Weighted Average Cost (WAC) updates accurately across inbound receipts and preserves WAC on outbound movements', () => {
  // 1. Opening 10 units @ 100.00
  const m1 = computeMovementUpdate({
    currentStock: 0,
    currentAvgCost: 0,
    movementType: 'opening',
    quantityChange: 10,
    unitCost: 100,
    allowNegativeStock: false,
  });
  assert.equal(m1.newStock, 10);
  assert.equal(m1.newAvgCost, 100);

  // 2. Purchase receipt 10 units @ 140.00 -> WAC = (10*100 + 10*140) / 20 = 120.00
  const m2 = computeMovementUpdate({
    currentStock: m1.newStock,
    currentAvgCost: m1.newAvgCost,
    movementType: 'purchase_receipt',
    quantityChange: 10,
    unitCost: 140,
    allowNegativeStock: false,
  });
  assert.equal(m2.newStock, 20);
  assert.equal(m2.newAvgCost, 120);

  // 3. Sale / damaged reduction of 5 units -> Stock = 15, WAC stays 120.00
  const m3 = computeMovementUpdate({
    currentStock: m2.newStock,
    currentAvgCost: m2.newAvgCost,
    movementType: 'sale',
    quantityChange: -5,
    unitCost: 120,
    allowNegativeStock: false,
  });
  assert.equal(m3.newStock, 15);
  assert.equal(m3.newAvgCost, 120);

  // 4. Subsequent receipt 5 units @ 160.00 -> WAC = (15*120 + 5*160) / 20 = 130.00
  const m4 = computeMovementUpdate({
    currentStock: m3.newStock,
    currentAvgCost: m3.newAvgCost,
    movementType: 'purchase_receipt',
    quantityChange: 5,
    unitCost: 160,
    allowNegativeStock: false,
  });
  assert.equal(m4.newStock, 20);
  assert.equal(m4.newAvgCost, 130);

  // Verify stock parity with sum of movements
  const ledgerSum = sumMovementsQuantity([
    {quantity_change: m1.quantityChange},
    {quantity_change: m2.quantityChange},
    {quantity_change: m3.quantityChange},
    {quantity_change: m4.quantityChange},
  ]);
  assert.equal(ledgerSum, m4.newStock);
});

test('negative stock is rejected by default and permitted only when allowNegativeStock is true', () => {
  assert.throws(
    () =>
      computeMovementUpdate({
        currentStock: 3,
        currentAvgCost: 50,
        movementType: 'damaged',
        quantityChange: -5,
        unitCost: 50,
        allowNegativeStock: false,
      }),
    /Insufficient stock/
  );

  const allowed = computeMovementUpdate({
    currentStock: 3,
    currentAvgCost: 50,
    movementType: 'sale',
    quantityChange: -5,
    unitCost: 50,
    allowNegativeStock: true,
  });
  assert.equal(allowed.newStock, -2);
  assert.equal(allowed.newAvgCost, 50);

  // Receiving stock while negative resets WAC cleanly to incoming unit cost
  const replenished = computeMovementUpdate({
    currentStock: allowed.newStock,
    currentAvgCost: allowed.newAvgCost,
    movementType: 'purchase_receipt',
    quantityChange: 10,
    unitCost: 75,
    allowNegativeStock: true,
  });
  assert.equal(replenished.newStock, 8);
  assert.equal(replenished.newAvgCost, 75);
});

test('decimal precision handles milli-units and currency without IEEE-754 drift', () => {
  assert.equal(addQuantities(0.1, 0.2), 0.3);
  assert.equal(addQuantities(1.255, 2.745), 4);
  assert.equal(roundMoney(19.995), 20);
  const val = computeProductValuation(makeProduct({current_stock: 0.3, avg_cost: 100}));
  assert.equal(val, 30);
});

test('total inventory valuation excludes archived and zero/negative stock products', () => {
  const total = computeTotalInventoryValuation([
    makeProduct({id: 'p1', current_stock: 10, avg_cost: 50, archived_at: null}),
    makeProduct({id: 'p2', current_stock: 0, avg_cost: 50, archived_at: null}),
    makeProduct({id: 'p3', current_stock: 5, avg_cost: 100, archived_at: '2026-02-01T00:00:00Z'}),
    makeProduct({id: 'p4', current_stock: -2, avg_cost: 100, archived_at: null}),
  ]);
  assert.equal(total, 500);
});

test('stock status, margins, and slow/dead-stock reporting behave accurately', () => {
  assert.equal(getStockStatus(makeProduct({current_stock: 0, low_stock_threshold: 5})), 'out');
  assert.equal(getStockStatus(makeProduct({current_stock: 5, low_stock_threshold: 5})), 'low');
  assert.equal(getStockStatus(makeProduct({current_stock: 6, low_stock_threshold: 5})), 'ok');

  const marginLoss = computeMargin(80, 100);
  assert.equal(marginLoss.belowCost, true);
  assert.equal(marginLoss.marginAmount, -20);

  // Without sales movements -> returns hasSalesData: false ("Needs sales data")
  const p = makeProduct({id: 'p-1', current_stock: 10, created_at: '2025-01-01T00:00:00.000Z'});
  const noSales = analyzeStockVelocity([p], [makeMovement({movement_type: 'opening'})], 30, 90);
  assert.equal(noSales.hasSalesData, false);
  assert.equal(noSales.deadStock.length, 0);

  // With sale movements -> classifies slow vs dead accurately
  const pSlow = makeProduct({id: 'p-slow', current_stock: 10});
  const pDead = makeProduct({id: 'p-dead', current_stock: 10});
  const refNow = new Date('2026-06-01T00:00:00.000Z');
  const report = analyzeStockVelocity(
    [pSlow, pDead],
    [
      makeMovement({
        id: 's1',
        product_id: 'p-slow',
        movement_type: 'sale',
        quantity_change: -1,
        created_at: '2026-04-15T00:00:00.000Z', // 47 days ago -> slow
      }),
      makeMovement({
        id: 's2',
        product_id: 'p-dead',
        movement_type: 'sale',
        quantity_change: -1,
        created_at: '2026-01-01T00:00:00.000Z', // 151 days ago -> dead
      }),
    ],
    30,
    90,
    refNow
  );
  assert.equal(report.hasSalesData, true);
  assert.equal(report.slowMoving.length, 1);
  assert.equal(report.slowMoving[0].product.id, 'p-slow');
  assert.equal(report.deadStock.length, 1);
  assert.equal(report.deadStock[0].product.id, 'p-dead');
});

test('Phase 2 SQL migration contains idempotent numeric(14,2)/(14,3) definitions, append-only trigger, and FOR UPDATE RPC', () => {
  const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/002_phase2_inventory.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.categories/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.products/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.services/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.inventory_movements/);
  assert.match(sql, /numeric\(14,2\)/);
  assert.match(sql, /numeric\(14,3\)/);
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.record_stock_movement/);
  assert.match(sql, /BEFORE UPDATE OR DELETE ON public\.inventory_movements/);
});
