import type {
  BusinessType,
  CategoryType,
  InventoryMovement,
  MovementType,
  Product,
} from '../types/database';

/**
 * Decimal-safe scaling helpers:
 * - Money is rounded to 2 decimal places (100 minor units).
 * - Quantities are rounded to 3 decimal places (1000 milli-units).
 * Integer-scaled arithmetic avoids IEEE-754 drift (e.g., 0.1 + 0.2).
 */
const MONEY_SCALE = 100;
const QTY_SCALE = 1000;

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * MONEY_SCALE) / MONEY_SCALE;
}

export function roundQuantity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * QTY_SCALE) / QTY_SCALE;
}

export function addQuantities(a: number, b: number): number {
  const scaledA = Math.round(a * QTY_SCALE);
  const scaledB = Math.round(b * QTY_SCALE);
  return (scaledA + scaledB) / QTY_SCALE;
}

export function subtractQuantities(a: number, b: number): number {
  const scaledA = Math.round(a * QTY_SCALE);
  const scaledB = Math.round(b * QTY_SCALE);
  return (scaledA - scaledB) / QTY_SCALE;
}

export function formatMoney(amount: number, symbol = '₹'): string {
  const safe = roundMoney(amount);
  const absFormatted = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-${symbol}${absFormatted}` : `${symbol}${absFormatted}`;
}

export function formatQuantity(qty: number): string {
  const safe = roundQuantity(qty);
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

export const PRODUCT_UNITS = [
  'pcs',
  'kg',
  'g',
  'litre',
  'ml',
  'box',
  'dozen',
] as const;

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
  opening: 'Opening Stock',
  stock_import: 'Import',
  stock_export: 'Export',
  purchase_receipt: 'Purchase',
  sale: 'Sale',
  sale_return: 'Return (Sale)',
  purchase_return: 'Return (Purchase)',
  adjustment_increase: 'Adjustment (+)',
  adjustment_decrease: 'Adjustment (-)',
  damaged: 'Damaged / Write-off',
  correction: 'Correction',
};

export type StockStatus = 'ok' | 'low' | 'out';

export function getStockStatus(product: Pick<Product, 'current_stock' | 'low_stock_threshold'>): StockStatus {
  const stock = roundQuantity(product.current_stock);
  if (stock <= 0) return 'out';
  if (product.low_stock_threshold > 0 && stock <= roundQuantity(product.low_stock_threshold)) {
    return 'low';
  }
  return 'ok';
}

export function computeMargin(sellingPrice: number, costPrice: number): {
  marginAmount: number;
  marginPercent: number | null;
  belowCost: boolean;
} {
  const sell = roundMoney(sellingPrice);
  const cost = roundMoney(costPrice);
  const marginAmount = roundMoney(sell - cost);
  const marginPercent = sell > 0 ? roundMoney((marginAmount / sell) * 100) : null;
  return {
    marginAmount,
    marginPercent,
    belowCost: sell < cost,
  };
}

export interface MovementComputationInput {
  currentStock: number;
  currentAvgCost: number;
  movementType: MovementType;
  quantityChange: number;
  unitCost: number;
  allowNegativeStock: boolean;
}

export interface MovementComputationResult {
  newStock: number;
  newAvgCost: number;
  quantityChange: number;
  unitCost: number;
}

const INBOUND_WAC_TYPES = new Set<MovementType>([
  'opening',
  'stock_import',
  'purchase_receipt',
  'adjustment_increase',
  'sale_return',
  'correction',
]);

/**
 * Weighted Average Cost (WAC) valuation rule:
 * - Positive inbound receipts recalculate WAC:
 *     If starting stock <= 0 -> new WAC = incoming unitCost
 *     Otherwise -> new WAC = ((currentStock * currentAvgCost) + (qtyChange * unitCost)) / newStock
 * - Outbound movements (sale, purchase_return, adjustment_decrease, damaged, negative correction)
 *   reduce quantity while preserving the existing per-unit WAC.
 */
export function computeMovementUpdate(
  input: MovementComputationInput
): MovementComputationResult {
  const qtyChange = roundQuantity(input.quantityChange);
  const unitCost = roundMoney(input.unitCost);
  const prevStock = roundQuantity(input.currentStock);
  const prevAvg = roundMoney(input.currentAvgCost);

  if (qtyChange === 0) {
    throw new Error('Quantity change cannot be zero.');
  }
  if (unitCost < 0) {
    throw new Error('Unit cost cannot be negative.');
  }

  const newStock = addQuantities(prevStock, qtyChange);

  if (newStock < 0 && !input.allowNegativeStock) {
    throw new Error(
      `Insufficient stock. Available: ${formatQuantity(prevStock)}, requested change: ${formatQuantity(qtyChange)}.`
    );
  }

  let newAvgCost = prevAvg;
  if (qtyChange > 0 && INBOUND_WAC_TYPES.has(input.movementType)) {
    if (prevStock <= 0 || newStock <= 0) {
      newAvgCost = unitCost;
    } else {
      const totalValueMilli =
        Math.round(prevStock * QTY_SCALE) * Math.round(prevAvg * MONEY_SCALE) +
        Math.round(qtyChange * QTY_SCALE) * Math.round(unitCost * MONEY_SCALE);
      const denominatorMilli = Math.round(newStock * QTY_SCALE);
      const newAvgCents = Math.round(totalValueMilli / denominatorMilli);
      newAvgCost = newAvgCents / MONEY_SCALE;
    }
  }

  return {
    newStock,
    newAvgCost: Math.max(0, roundMoney(newAvgCost)),
    quantityChange: qtyChange,
    unitCost,
  };
}

export function computeWacOnReceipt(
  currentStock: number,
  currentAvgCost: number,
  incomingQty: number,
  incomingUnitCost: number
): number {
  if (roundQuantity(incomingQty) <= 0) {
    return Math.max(0, roundMoney(currentAvgCost));
  }
  return computeMovementUpdate({
    currentStock,
    currentAvgCost,
    movementType: 'purchase_receipt',
    quantityChange: incomingQty,
    unitCost: incomingUnitCost,
    allowNegativeStock: true,
  }).newAvgCost;
}

/**
 * Product inventory valuation using Weighted Average Cost (WAC).
 * Negative stock contributes 0 to positive asset valuation unless viewed individually.
 */
export function computeProductValuation(
  product: Pick<Product, 'current_stock' | 'avg_cost'>
): number {
  const stock = roundQuantity(product.current_stock);
  const avg = roundMoney(product.avg_cost);
  if (stock <= 0 || avg <= 0) return 0;
  return roundMoney(stock * avg);
}

export function computeTotalInventoryValuation(
  products: readonly Pick<Product, 'current_stock' | 'avg_cost' | 'archived_at'>[]
): number {
  let total = 0;
  for (const product of products) {
    if (product.archived_at !== null) continue;
    total = roundMoney(total + computeProductValuation(product));
  }
  return total;
}

export function sumMovementsQuantity(
  movements: readonly Pick<InventoryMovement, 'quantity_change'>[]
): number {
  let totalMilli = 0;
  for (const m of movements) {
    totalMilli += Math.round(roundQuantity(m.quantity_change) * QTY_SCALE);
  }
  return totalMilli / QTY_SCALE;
}

export const BUSINESS_TIME_ZONE = 'Asia/Kolkata';

const istDatePartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const istDateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const istDateOnlyFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

export function getISTDateKey(isoOrDate: string | Date): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = istDatePartsFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  return year && month && day ? `${year}-${month}-${day}` : '';
}

export function formatDateTimeIST(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (!Number.isFinite(date.getTime())) return '—';
  return istDateTimeFormatter.format(date);
}

export function formatDateOnlyIST(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (!Number.isFinite(date.getTime())) return '—';
  return istDateOnlyFormatter.format(date);
}

function shiftCalendarDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

export type StockDatePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'previous_month'
  | 'custom';

export function getStockDateRangeForPreset(
  preset: StockDatePreset,
  customStart?: string,
  customEnd?: string,
  referenceNow: Date = new Date()
): {startDate: string | null; endDate: string | null} {
  const todayKey = getISTDateKey(referenceNow);
  if (preset === 'all') {
    return {startDate: null, endDate: null};
  }
  if (preset === 'today') {
    return {startDate: todayKey, endDate: todayKey};
  }
  if (preset === 'yesterday') {
    const yest = shiftCalendarDateKey(todayKey, -1);
    return {startDate: yest, endDate: yest};
  }
  if (preset === 'last_7_days') {
    return {startDate: shiftCalendarDateKey(todayKey, -6), endDate: todayKey};
  }
  if (preset === 'last_30_days') {
    return {startDate: shiftCalendarDateKey(todayKey, -29), endDate: todayKey};
  }
  if (preset === 'this_month') {
    const [y, m] = todayKey.split('-');
    return {startDate: `${y}-${m}-01`, endDate: todayKey};
  }
  if (preset === 'previous_month') {
    const [y, m] = todayKey.split('-').map(Number);
    const prevLast = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
    const prevFirst = `${prevLast.slice(0, 7)}-01`;
    return {startDate: prevFirst, endDate: prevLast};
  }
  return {
    startDate: customStart && customStart.trim() ? customStart.trim() : null,
    endDate: customEnd && customEnd.trim() ? customEnd.trim() : null,
  };
}

export type MovementTone = 'in' | 'out' | 'neutral';

export function getMovementTone(
  movement: Pick<InventoryMovement, 'movement_type' | 'quantity_change'>
): MovementTone {
  if (
    movement.movement_type === 'opening' ||
    movement.movement_type === 'adjustment_increase' ||
    movement.movement_type === 'adjustment_decrease' ||
    movement.movement_type === 'correction'
  ) {
    return 'neutral';
  }
  if (movement.quantity_change > 0) return 'in';
  if (movement.quantity_change < 0) return 'out';
  return 'neutral';
}

export type StockMovementFilterGroup =
  | 'all'
  | 'stock_import'
  | 'stock_export'
  | 'sales'
  | 'purchases'
  | 'returns'
  | 'adjustments'
  | 'opening';

export interface EnrichedProductMovement extends InventoryMovement {
  resolved_quantity_in: number;
  resolved_quantity_out: number;
  running_balance: number;
  resolved_total_value: number;
  ist_date_key: string;
  formatted_ist_datetime: string;
}

export function enrichProductMovementsWithBalance(
  movements: readonly InventoryMovement[]
): EnrichedProductMovement[] {
  const chronological = [...movements].sort((a, b) => {
    const ta = Date.parse(a.created_at);
    const tb = Date.parse(b.created_at);
    const cmp = (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
    if (cmp !== 0) return cmp;
    return a.id.localeCompare(b.id);
  });

  let runningBalance = 0;
  const enrichedChronological: EnrichedProductMovement[] = chronological.map((m) => {
    const qtyChange = roundQuantity(m.quantity_change);
    runningBalance = addQuantities(runningBalance, qtyChange);
    const qtyIn =
      typeof m.quantity_in === 'number'
        ? roundQuantity(m.quantity_in)
        : qtyChange > 0
          ? qtyChange
          : 0;
    const qtyOut =
      typeof m.quantity_out === 'number'
        ? roundQuantity(m.quantity_out)
        : qtyChange < 0
          ? roundQuantity(Math.abs(qtyChange))
          : 0;
    const totalVal =
      typeof m.total_value === 'number'
        ? roundMoney(m.total_value)
        : roundMoney(Math.abs(qtyChange) * roundMoney(m.unit_cost));

    return {
      ...m,
      resolved_quantity_in: qtyIn,
      resolved_quantity_out: qtyOut,
      running_balance: runningBalance,
      resolved_total_value: totalVal,
      ist_date_key: getISTDateKey(m.created_at),
      formatted_ist_datetime: formatDateTimeIST(m.created_at),
    };
  });

  return enrichedChronological.reverse();
}

export interface ProductStockSummary {
  currentStock: number;
  openingStock: number;
  totalImported: number;
  totalExported: number;
  lastImportAt: string | null;
  lastExportAt: string | null;
}

export function computeProductStockSummary(
  product: Pick<Product, 'current_stock'>,
  movements: readonly InventoryMovement[]
): ProductStockSummary {
  let openingMilli = 0;
  let importedMilli = 0;
  let exportedMilli = 0;
  let lastImportMs = -Infinity;
  let lastImportAt: string | null = null;
  let lastExportMs = -Infinity;
  let lastExportAt: string | null = null;

  for (const m of movements) {
    const qty = roundQuantity(m.quantity_change);
    const ts = Date.parse(m.created_at);

    if (m.movement_type === 'opening') {
      openingMilli += Math.round(qty * QTY_SCALE);
      continue;
    }

    if (qty > 0) {
      importedMilli += Math.round(qty * QTY_SCALE);
      if (Number.isFinite(ts) && ts >= lastImportMs) {
        lastImportMs = ts;
        lastImportAt = m.created_at;
      }
    } else if (qty < 0) {
      exportedMilli += Math.round(Math.abs(qty) * QTY_SCALE);
      if (Number.isFinite(ts) && ts >= lastExportMs) {
        lastExportMs = ts;
        lastExportAt = m.created_at;
      }
    }
  }

  return {
    currentStock: roundQuantity(product.current_stock),
    openingStock: openingMilli / QTY_SCALE,
    totalImported: importedMilli / QTY_SCALE,
    totalExported: exportedMilli / QTY_SCALE,
    lastImportAt,
    lastExportAt,
  };
}

export function matchesMovementFilterGroup(
  movementType: MovementType,
  group: StockMovementFilterGroup
): boolean {
  switch (group) {
    case 'all':
      return true;
    case 'stock_import':
      return movementType === 'stock_import';
    case 'stock_export':
      return movementType === 'stock_export';
    case 'sales':
      return movementType === 'sale';
    case 'purchases':
      return movementType === 'purchase_receipt';
    case 'returns':
      return movementType === 'sale_return' || movementType === 'purchase_return';
    case 'adjustments':
      return (
        movementType === 'adjustment_increase' ||
        movementType === 'adjustment_decrease' ||
        movementType === 'correction' ||
        movementType === 'damaged'
      );
    case 'opening':
      return movementType === 'opening';
  }
}

export function filterProductMovements(
  movements: readonly EnrichedProductMovement[],
  options: {
    datePreset: StockDatePreset;
    customStart?: string;
    customEnd?: string;
    movementFilter: StockMovementFilterGroup;
    search?: string;
    referenceNow?: Date;
  }
): EnrichedProductMovement[] {
  const {startDate, endDate} = getStockDateRangeForPreset(
    options.datePreset,
    options.customStart,
    options.customEnd,
    options.referenceNow
  );
  const queryText = (options.search ?? '').trim().toLowerCase();

  return movements.filter((m) => {
    if (!matchesMovementFilterGroup(m.movement_type, options.movementFilter)) {
      return false;
    }
    if (startDate && (!m.ist_date_key || m.ist_date_key < startDate)) {
      return false;
    }
    if (endDate && (!m.ist_date_key || m.ist_date_key > endDate)) {
      return false;
    }
    if (queryText) {
      const haystack = [
        m.reason,
        m.party_name ?? '',
        m.batch_no ?? '',
        m.created_by_name ?? '',
        m.product_name ?? '',
        m.reference_id ?? '',
        MOVEMENT_TYPE_LABELS[m.movement_type] ?? m.movement_type,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(queryText)) {
        return false;
      }
    }
    return true;
  });
}

export interface VelocityItem {
  product: Product;
  daysSinceLastSale: number;
  lastSaleDate: string | null;
  classification: 'slow_moving' | 'dead_stock';
}

export interface StockVelocityReport {
  hasSalesData: boolean;
  totalSaleMovements: number;
  slowMoving: VelocityItem[];
  deadStock: VelocityItem[];
}

export function analyzeStockVelocity(
  products: readonly Product[],
  movements: readonly InventoryMovement[],
  slowMovingDays: number,
  deadStockDays: number,
  referenceNow: Date = new Date()
): StockVelocityReport {
  const saleMovements = movements.filter((m) => m.movement_type === 'sale');
  if (saleMovements.length === 0) {
    return {
      hasSalesData: false,
      totalSaleMovements: 0,
      slowMoving: [],
      deadStock: [],
    };
  }

  const lastSaleByProduct = new Map<string, number>();
  for (const m of saleMovements) {
    const ts = Date.parse(m.created_at);
    if (!Number.isFinite(ts)) continue;
    const prev = lastSaleByProduct.get(m.product_id);
    if (prev === undefined || ts > prev) {
      lastSaleByProduct.set(m.product_id, ts);
    }
  }

  const nowMs = referenceNow.getTime();
  const slowMoving: VelocityItem[] = [];
  const deadStock: VelocityItem[] = [];
  const msPerDay = 86_400_000;

  for (const product of products) {
    if (product.archived_at !== null || roundQuantity(product.current_stock) <= 0) {
      continue;
    }
    const lastSaleMs = lastSaleByProduct.get(product.id);
    const baselineMs = lastSaleMs ?? Date.parse(product.created_at);
    if (!Number.isFinite(baselineMs)) continue;

    const daysSinceLastSale = Math.max(0, Math.floor((nowMs - baselineMs) / msPerDay));
    const lastSaleDate = lastSaleMs ? new Date(lastSaleMs).toISOString() : null;

    if (daysSinceLastSale >= deadStockDays) {
      deadStock.push({
        product,
        daysSinceLastSale,
        lastSaleDate,
        classification: 'dead_stock',
      });
    } else if (daysSinceLastSale >= slowMovingDays) {
      slowMoving.push({
        product,
        daysSinceLastSale,
        lastSaleDate,
        classification: 'slow_moving',
      });
    }
  }

  slowMoving.sort((a, b) => b.daysSinceLastSale - a.daysSinceLastSale);
  deadStock.sort((a, b) => b.daysSinceLastSale - a.daysSinceLastSale);

  return {
    hasSalesData: true,
    totalSaleMovements: saleMovements.length,
    slowMoving,
    deadStock,
  };
}

export const STARTER_CATEGORIES_BY_TYPE: Record<
  BusinessType,
  Record<CategoryType, readonly string[]>
> = {
  Retail: {
    product: ['Electronics', 'Apparel', 'Groceries', 'Home & Kitchen', 'Accessories'],
    service: ['Gift Wrapping', 'Installation', 'Alterations', 'Delivery'],
    expense: ['Rent', 'Utilities', 'Packaging', 'Staff Wages', 'Transport'],
  },
  Wholesale: {
    product: ['Bulk Goods', 'Fast-Moving Consumer Goods', 'Packaging Material', 'Raw Stock'],
    service: ['Bulk Freight', 'Custom Labelling', 'Pallet Handling'],
    expense: ['Warehouse Rent', 'Freight & Logistics', 'Loading Wages', 'Utilities'],
  },
  Manufacturing: {
    product: ['Raw Materials', 'Work in Progress', 'Finished Goods', 'Spare Parts'],
    service: ['Custom Fabrication', 'Assembly', 'Quality Testing', 'Maintenance'],
    expense: ['Factory Rent', 'Power & Fuel', 'Machine Maintenance', 'Direct Labor'],
  },
  'Restaurant and Food Business': {
    product: ['Beverages', 'Fresh Ingredients', 'Dry Pantry', 'Packaging & Takeaway'],
    service: ['Catering', 'Event Setup', 'Home Delivery'],
    expense: ['Kitchen Supplies', 'Gas & Electricity', 'Rent', 'Staff Wages'],
  },
  'Online Store / E-commerce': {
    product: ['Bestsellers', 'Seasonal Collection', 'Bundles', 'Shipping Supplies'],
    service: ['Express Shipping', 'Extended Warranty', 'Personalization'],
    expense: ['Marketplace Fees', 'Ad Spend', 'Courier Charges', 'Packaging'],
  },
  'Service-Based Business': {
    product: ['Consumables', 'Parts & Spares', 'Retail Add-ons'],
    service: ['Consulting', 'Maintenance & Support', 'On-Site Visit', 'Retainer'],
    expense: ['Office Rent', 'Software Subscriptions', 'Travel', 'Contractor Fees'],
  },
  Freelancing: {
    product: ['Templates & Kits', 'Hardware Accessories'],
    service: ['Design & Strategy', 'Development', 'Advisory', 'Hourly Support'],
    expense: ['Software & Cloud', 'Internet & Phone', 'Workspace', 'Marketing'],
  },
  'Home-Based Business': {
    product: ['Handmade Goods', 'Ingredients & Supplies', 'Gift Boxes'],
    service: ['Custom Orders', 'Workshops', 'Local Delivery'],
    expense: ['Materials', 'Packaging', 'Local Courier', 'Utilities'],
  },
  'Small Business': {
    product: ['General Merchandise', 'Fast Moving Items', 'Supplies'],
    service: ['Standard Service', 'Custom Job', 'Support'],
    expense: ['Rent', 'Utilities', 'Supplies', 'Transport'],
  },
  Other: {
    product: ['General Inventory', 'Supplies', 'Accessories'],
    service: ['Core Service', 'Consultation', 'Support'],
    expense: ['Operations', 'Rent & Utilities', 'Miscellaneous'],
  },
};
