import Decimal from 'decimal.js';
import {toDecimal} from './financeMath';
import {getStockStatus} from './inventoryMath';
import {computeCashFlowReport, computeProfitAndLossReport} from './phase4Math';
import type {
  Expense,
  Payment,
  Product,
  Purchase,
  PurchaseReturn,
  SalaryRecord,
  Sale,
  SaleItem,
  SaleReturn,
  SaleReturnItem,
} from '../types/database';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface MonthlyCashflowPoint {
  monthIndex: number;
  month: string;
  income: number;
  expense: number; // stored as negative for downward bar rendering
  expenseAbs: number;
  net: number;
  isCurrentMonth: boolean;
}

export interface DonutCategoryItem {
  name: string;
  amount: number;
  percent: number;
  color: string;
}

export const DONUT_PALETTE = [
  '#84E01A',
  '#1F4D40',
  '#0B3B2E',
  '#10B981',
  '#5EEAD4',
  '#F5B301',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function computePercentDelta(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return toDecimal(current)
    .minus(toDecimal(previous))
    .times(100)
    .dividedBy(toDecimal(previous))
    .toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Computes actual 12-month cashflow (Jan..Dec) from real payments and paid operating expenses.
 * Income bars are positive; Expense bars are negative so Recharts plots above/below the zero baseline.
 */
export function buildMonthlyCashflowSeries(params: {
  year: number;
  payments: Payment[];
  expenses: Expense[];
  sales: Sale[];
  referenceDate?: Date;
}): {
  points: MonthlyCashflowPoint[];
  totalIncome: number;
  totalExpense: number;
  totalBalance: number;
  hasAnyData: boolean;
} {
  const ref = params.referenceDate ?? new Date();
  const isCurrentYear = ref.getFullYear() === params.year;
  const currentMonthIdx = ref.getMonth();

  const buckets = Array.from({length: 12}, () => ({
    income: new Decimal(0),
    expense: new Decimal(0),
  }));

  const yearPrefix = `${params.year}-`;

  for (const p of params.payments) {
    if (!p.payment_date.startsWith(yearPrefix)) continue;
    const monthNum = Number(p.payment_date.slice(5, 7));
    if (monthNum < 1 || monthNum > 12) continue;
    const amt = toDecimal(p.amount);
    if (p.direction === 'received') {
      buckets[monthNum - 1].income = buckets[monthNum - 1].income.plus(amt);
    } else {
      buckets[monthNum - 1].expense = buckets[monthNum - 1].expense.plus(amt);
    }
  }

  for (const e of params.expenses) {
    if (e.archived_at !== null || e.payment_status !== 'paid') continue;
    if (!e.expense_date.startsWith(yearPrefix)) continue;
    const monthNum = Number(e.expense_date.slice(5, 7));
    if (monthNum < 1 || monthNum > 12) continue;
    buckets[monthNum - 1].expense = buckets[monthNum - 1].expense.plus(toDecimal(e.total_amount));
  }

  // Fallback for businesses recording confirmed sales directly marked paid without separate payment docs
  const paymentSaleIds = new Set(params.payments.map((p) => p.sale_id).filter(Boolean));
  for (const s of params.sales) {
    if (s.status !== 'confirmed' || s.amount_paid <= 0) continue;
    if (paymentSaleIds.has(s.id)) continue;
    if (!s.sale_date.startsWith(yearPrefix)) continue;
    const monthNum = Number(s.sale_date.slice(5, 7));
    if (monthNum < 1 || monthNum > 12) continue;
    buckets[monthNum - 1].income = buckets[monthNum - 1].income.plus(toDecimal(s.amount_paid));
  }

  let totalIncomeDec = new Decimal(0);
  let totalExpenseDec = new Decimal(0);

  const points: MonthlyCashflowPoint[] = buckets.map((b, idx) => {
    const inc = b.income.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    const expAbs = b.expense.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    totalIncomeDec = totalIncomeDec.plus(inc);
    totalExpenseDec = totalExpenseDec.plus(expAbs);
    return {
      monthIndex: idx,
      month: MONTH_NAMES[idx],
      income: inc,
      expense: expAbs > 0 ? -expAbs : 0,
      expenseAbs: expAbs,
      net: toDecimal(inc).minus(expAbs).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
      isCurrentMonth: isCurrentYear && idx === currentMonthIdx,
    };
  });

  const totalIncome = totalIncomeDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  const totalExpense = totalExpenseDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  const totalBalance = totalIncomeDec.minus(totalExpenseDec).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();

  return {
    points,
    totalIncome,
    totalExpense,
    totalBalance,
    hasAnyData: totalIncome > 0 || totalExpense > 0,
  };
}

export function buildIncomeBreakdown(params: {
  sales: Sale[];
  saleItems: SaleItem[];
  startDate: string;
  endDate: string;
}): {total: number; items: DonutCategoryItem[]} {
  const inRange = (d: string) => d >= params.startDate && d <= params.endDate;
  const confirmedSales = params.sales.filter((s) => s.status === 'confirmed' && inRange(s.sale_date));
  const saleIds = new Set(confirmedSales.map((s) => s.id));

  const byLabel = new Map<string, Decimal>();
  let totalDec = new Decimal(0);

  for (const item of params.saleItems) {
    if (!saleIds.has(item.sale_id)) continue;
    const label = item.description.trim() || (item.item_type === 'service' ? 'Services' : 'Products');
    const amt = toDecimal(item.taxable_amount);
    totalDec = totalDec.plus(amt);
    byLabel.set(label, (byLabel.get(label) ?? new Decimal(0)).plus(amt));
  }

  // Fallback if sales exist without line items hydrated
  if (totalDec.eq(0) && confirmedSales.length > 0) {
    for (const sale of confirmedSales) {
      const label = sale.customer_name || 'Sales Invoices';
      const amt = toDecimal(sale.subtotal);
      totalDec = totalDec.plus(amt);
      byLabel.set(label, (byLabel.get(label) ?? new Decimal(0)).plus(amt));
    }
  }

  const total = totalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  if (total <= 0) return {total: 0, items: []};

  const sorted = Array.from(byLabel.entries()).sort((a, b) => b[1].comparedTo(a[1]));
  const top = sorted.slice(0, 5);
  const restDec = sorted.slice(5).reduce((acc, [, v]) => acc.plus(v), new Decimal(0));

  const items: DonutCategoryItem[] = top.map(([name, val], idx) => ({
    name,
    amount: val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    percent: val.times(100).dividedBy(totalDec).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber(),
    color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
  }));

  if (restDec.gt(0)) {
    items.push({
      name: 'Other items',
      amount: restDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
      percent: restDec.times(100).dividedBy(totalDec).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber(),
      color: DONUT_PALETTE[5],
    });
  }

  return {total, items};
}

export function computePreviousMonthWindow(referenceDate: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1);
  const end = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 0);
  return {
    startDate: `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}`,
    endDate: `${end.getFullYear()}-${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}`,
  };
}

export function computeOverallCashBalance(params: {
  payments: Payment[];
  expenses: Expense[];
}): number {
  const report = computeCashFlowReport({
    payments: params.payments,
    expenses: params.expenses,
    startDate: '1970-01-01',
    endDate: '2999-12-31',
  });
  return report.netCashFlow;
}

export interface BusinessHealthAssessment {
  hasData: boolean;
  score: number | null;
  statusLabel: string;
  summary: string;
  factors: Array<{label: string; value: string}>;
}

export function computeBusinessHealthScore(params: {
  products: Product[];
  sales: Sale[];
  saleItems: SaleItem[];
  saleReturns: SaleReturn[];
  saleReturnItems: SaleReturnItem[];
  purchases: Purchase[];
  purchaseReturns: PurchaseReturn[];
  expenses: Expense[];
  salaryRecords: SalaryRecord[];
  startDate: string;
  endDate: string;
}): BusinessHealthAssessment {
  const activeProducts = params.products.filter((p) => p.archived_at === null);
  const pnl = computeProfitAndLossReport({
    sales: params.sales,
    saleItems: params.saleItems,
    saleReturns: params.saleReturns,
    saleReturnItems: params.saleReturnItems,
    expenses: params.expenses,
    salaryRecords: params.salaryRecords,
    startDate: params.startDate,
    endDate: params.endDate,
  });

  const confirmedSalesAll = params.sales.filter((s) => s.status === 'confirmed');
  const hasFinancialActivity =
    pnl.confirmedSalesCount > 0 || pnl.expenseEntriesCount > 0 || confirmedSalesAll.length > 0;
  const hasAnyData = hasFinancialActivity || activeProducts.length > 0;

  if (!hasAnyData) {
    return {
      hasData: false,
      score: null,
      statusLabel: 'Waiting for data',
      summary: 'Record products, sales, or expenses to compute your live Business Health Score.',
      factors: [],
    };
  }

  let points = 0;
  let maxPoints = 0;
  const factors: Array<{label: string; value: string}> = [];

  // 1. Margin / Profitability (up to 40 pts when sales exist)
  if (pnl.confirmedSalesCount > 0 && pnl.netMarginPercent !== null) {
    maxPoints += 40;
    if (pnl.netMarginPercent >= 20) points += 40;
    else if (pnl.netMarginPercent >= 10) points += 32;
    else if (pnl.netMarginPercent >= 0) points += 22;
    else points += 8;
    factors.push({label: 'Net Margin', value: `${pnl.netMarginPercent}%`});
  }

  // 2. Invoice Collection Rate (up to 30 pts when confirmed sales exist)
  if (confirmedSalesAll.length > 0) {
    maxPoints += 30;
    const totalBilled = confirmedSalesAll.reduce((acc, s) => acc.plus(toDecimal(s.grand_total)), new Decimal(0));
    const totalPaid = confirmedSalesAll.reduce((acc, s) => acc.plus(toDecimal(s.amount_paid)), new Decimal(0));
    const collectionPct = totalBilled.gt(0)
      ? totalPaid.times(100).dividedBy(totalBilled).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()
      : 100;
    points += Math.round((Math.min(100, collectionPct) / 100) * 30);
    factors.push({label: 'Collections', value: `${Math.min(100, collectionPct)}%`});
  }

  // 3. Stock Health Ratio (up to 30 pts when active products exist)
  if (activeProducts.length > 0) {
    maxPoints += 30;
    const healthyCount = activeProducts.filter((p) => getStockStatus(p) === 'ok').length;
    const healthyPct = Math.round((healthyCount / activeProducts.length) * 100);
    points += Math.round((healthyPct / 100) * 30);
    factors.push({label: 'Healthy Stock', value: `${healthyCount}/${activeProducts.length} SKUs`});
  }

  const normalizedScore = maxPoints > 0 ? Math.min(100, Math.round((points / maxPoints) * 100)) : 0;
  const statusLabel =
    normalizedScore >= 80
      ? 'Strong'
      : normalizedScore >= 55
        ? 'Steady'
        : 'Needs Attention';

  const summary =
    normalizedScore >= 80
      ? 'Margins, collections, and stock levels are well balanced across active records.'
      : normalizedScore >= 55
        ? 'Core operations are healthy with room to tighten collections or restock low SKUs.'
        : 'Review low/out-of-stock SKUs, unpaid invoices, or expense ratios to improve stability.';

  return {
    hasData: true,
    score: normalizedScore,
    statusLabel,
    summary,
    factors,
  };
}
