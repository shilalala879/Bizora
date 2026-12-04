import Decimal from 'decimal.js';
import {getDateRangeForPreset} from './dateRange.ts';
import {computeDashboardSalesKpis, roundMoney, roundQty, toDecimal} from './financeMath.ts';
import {
  computeMargin,
  computeTotalInventoryValuation,
  getStockStatus,
} from './inventoryMath.ts';
import {computeExpenseBreakdown, computeProfitAndLossReport} from './phase4Math.ts';
import type {
  Business,
  BusinessSettings,
  Category,
  Expense,
  InventoryMovement,
  Payment,
  Product,
  Purchase,
  PurchaseReturn,
  SalaryRecord,
  Sale,
  SaleItem,
  SaleReturn,
  SaleReturnItem,
} from '../types/database.ts';

export type IntelligencePeriod =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year';

export type IntelligenceModuleKey = 'overview' | 'sales' | 'expenses' | 'inventory';

export interface IntelligencePeriodWindow {
  period: IntelligencePeriod;
  label: string;
  startDate: string;
  endDate: string;
  previousLabel: string;
  previousStartDate: string;
  previousEndDate: string;
}

export interface BusinessOverviewSnapshot {
  businessId: string;
  businessName: string;
  businessType: string;
  country: string;
  currency: string;
  currencySymbol: string;
  financialYearStartMonth: number;
  gstRegistered: boolean;
  enabledModules: string[];
  allowNegativeStock: boolean;
  slowMovingDays: number;
  deadStockDays: number;
}

export interface TopProductSalesSummary {
  productName: string;
  quantitySold: number;
  revenueExclTax: number;
  estimatedCogs: number;
  grossMarginPercent: number | null;
}

export interface SalesSummarySnapshot {
  periodLabel: string;
  startDate: string;
  endDate: string;
  previousPeriodLabel: string;
  previousStartDate: string;
  previousEndDate: string;
  confirmedSalesCount: number;
  draftSalesCount: number;
  cancelledSalesCount: number;
  grossSalesExclTax: number;
  saleReturnsExclTax: number;
  netRevenueExclTax: number;
  previousNetRevenueExclTax: number;
  revenueChangePercent: number | null;
  cogs: number;
  grossProfit: number;
  grossMarginPercent: number | null;
  netProfit: number;
  netMarginPercent: number | null;
  cashReceived: number;
  outstandingReceivables: number;
  pendingPayables: number;
  unpaidInvoicesCount: number;
  partialInvoicesCount: number;
  topSellingProducts: TopProductSalesSummary[];
}

export interface ExpenseSummarySnapshot {
  periodLabel: string;
  startDate: string;
  endDate: string;
  previousPeriodLabel: string;
  previousStartDate: string;
  previousEndDate: string;
  entriesCount: number;
  totalAmountExclTax: number;
  totalTaxAmount: number;
  totalCashIncludingTax: number;
  previousTotalExclTax: number;
  expenseChangePercent: number | null;
  salaryExpenses: number;
  nonSalaryExpenses: number;
  unpaidExpensesCount: number;
  unpaidExpensesAmount: number;
  categoryBreakdown: Array<{
    categoryName: string;
    amount: number;
    sharePercent: number;
    count: number;
  }>;
}

export interface InventoryAlertItemSummary {
  productCode: string;
  name: string;
  categoryName: string | null;
  currentStock: number;
  lowStockThreshold: number;
  unit: string;
  avgCost: number;
  sellingPrice: number;
  marginPercent: number | null;
  status: 'ok' | 'low' | 'out';
}

export interface InventorySummarySnapshot {
  activeProductsCount: number;
  archivedProductsCount: number;
  totalStockValuation: number;
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  lowMarginProductsCount: number;
  lowStockItems: InventoryAlertItemSummary[];
  outOfStockItems: InventoryAlertItemSummary[];
  lowMarginItems: InventoryAlertItemSummary[];
  movementsInPeriodCount: number;
  importsInPeriodQty: number;
  exportsInPeriodQty: number;
}

export interface BizoraContextSnapshot {
  generatedAtIso: string;
  phaseScope: 'phase1_readonly';
  periodWindow: IntelligencePeriodWindow;
  modulesLoaded: IntelligenceModuleKey[];
  overview: BusinessOverviewSnapshot;
  sales: SalesSummarySnapshot | null;
  expenses: ExpenseSummarySnapshot | null;
  inventory: InventorySummarySnapshot | null;
  dataCompleteness: {
    hasSalesData: boolean;
    hasExpenseData: boolean;
    hasInventoryData: boolean;
    missingAreas: string[];
  };
}

export type IntelligenceErrorCode =
  | 'service_unavailable'
  | 'rate_limited'
  | 'internal_error'
  | 'unauthorized'
  | 'permission_denied'
  | 'invalid_request'
  | 'model_unavailable'
  | 'timeout'
  | 'network_error'
  | 'missing_key'
  | 'unknown_error';

export interface IntelligenceErrorInfo {
  code: IntelligenceErrorCode;
  statusCode: number;
  retryable: boolean;
  userMessage: string;
}

export function sanitizeUserErrorMessage(
  rawError: unknown,
  fallbackStatus?: number
): IntelligenceErrorInfo {
  const errObj =
    rawError && typeof rawError === 'object' ? (rawError as Record<string, unknown>) : null;
  const rawMessage =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'string'
        ? rawError
        : errObj && typeof errObj.message === 'string'
          ? errObj.message
          : '';

  const explicitStatus =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.statusCode === 'number'
        ? errObj.statusCode
        : fallbackStatus;

  let extractedCode: number | undefined = explicitStatus;
  let extractedApiStatus = '';
  let extractedApiMessage = '';

  const trimmed = rawMessage.trim();
  if (trimmed.startsWith('{') || trimmed.includes('"error"')) {
    const startIdx = trimmed.indexOf('{');
    const endIdx = trimmed.lastIndexOf('}');
    if (startIdx !== -1 && endIdx > startIdx) {
      try {
        const parsed = JSON.parse(trimmed.slice(startIdx, endIdx + 1)) as {
          error?: {code?: number; status?: string; message?: string};
          code?: number;
          status?: string;
          message?: string;
        };
        const inner = parsed.error ?? parsed;
        if (typeof inner.code === 'number') extractedCode = inner.code;
        if (typeof inner.status === 'string') extractedApiStatus = inner.status;
        if (typeof inner.message === 'string') extractedApiMessage = inner.message;
      } catch {
        // Ignore unparseable JSON fragments
      }
    }
  }

  const combined = `${rawMessage} ${extractedApiStatus} ${extractedApiMessage}`.toLowerCase();

  if (
    extractedCode === 503 ||
    combined.includes('unavailable') ||
    combined.includes('high demand') ||
    combined.includes('overloaded') ||
    combined.includes('service unavailable') ||
    combined.includes('status":503') ||
    combined.includes(' 503 ')
  ) {
    return {
      code: 'service_unavailable',
      statusCode: 503,
      retryable: true,
      userMessage:
        'Bizora Intelligence is temporarily experiencing high demand. Your message has been preserved—please click Retry in a moment.',
    };
  }

  if (
    extractedCode === 429 ||
    combined.includes('resource_exhausted') ||
    combined.includes('rate limit') ||
    combined.includes('too many requests') ||
    combined.includes('quota')
  ) {
    return {
      code: 'rate_limited',
      statusCode: 429,
      retryable: true,
      userMessage:
        'Bizora Intelligence has reached a temporary usage limit. Please wait a few seconds and click Retry.',
    };
  }

  if (
    extractedCode === 504 ||
    combined.includes('timeout') ||
    combined.includes('timed out') ||
    combined.includes('etimedout') ||
    combined.includes('deadline_exceeded')
  ) {
    return {
      code: 'timeout',
      statusCode: 504,
      retryable: true,
      userMessage:
        'The AI request timed out while waiting for a response. Your message is saved—please click Retry.',
    };
  }

  if (
    combined.includes('fetch failed') ||
    combined.includes('failed to fetch') ||
    combined.includes('networkerror') ||
    combined.includes('network error') ||
    combined.includes('econnreset') ||
    combined.includes('econnrefused') ||
    combined.includes('enotfound') ||
    combined.includes('eai_again') ||
    combined.includes('und_err_') ||
    combined.includes('socket hang up') ||
    combined.includes('connection')
  ) {
    return {
      code: 'network_error',
      statusCode: 502,
      retryable: true,
      userMessage:
        'A temporary network issue prevented reaching Bizora Intelligence. Please check your connection and click Retry.',
    };
  }

  if (
    combined.includes('api key is not configured') ||
    combined.includes('requires a server gemini api key') ||
    combined.includes('requires gemini_api_key')
  ) {
    return {
      code: 'missing_key',
      statusCode: 503,
      retryable: false,
      userMessage:
        'Bizora Intelligence is waiting for a server Gemini API key in Settings > Secrets before it can answer.',
    };
  }

  if (
    extractedCode === 401 ||
    combined.includes('unauthenticated') ||
    combined.includes('missing bearer') ||
    combined.includes('authentication') ||
    combined.includes('invalid id token') ||
    combined.includes('token expired')
  ) {
    return {
      code: 'unauthorized',
      statusCode: 401,
      retryable: false,
      userMessage:
        'Authentication could not be verified for this AI request. Please refresh or sign in again, or check your server configuration in Settings > Secrets.',
    };
  }

  if (
    extractedCode === 403 ||
    combined.includes('permission_denied') ||
    combined.includes('api_key_invalid') ||
    combined.includes('api key not valid') ||
    combined.includes('access denied') ||
    combined.includes('permission')
  ) {
    return {
      code: 'permission_denied',
      statusCode: 403,
      retryable: false,
      userMessage:
        'Permission was denied for this AI request. Please verify your workspace access and the Gemini API key in Settings > Secrets.',
    };
  }

  if (
    extractedCode === 404 ||
    combined.includes('not_found') ||
    combined.includes('model is unavailable') ||
    combined.includes('not found')
  ) {
    return {
      code: 'model_unavailable',
      statusCode: 404,
      retryable: false,
      userMessage:
        'The selected AI model is currently unavailable for this workspace configuration.',
    };
  }

  if (
    extractedCode === 400 ||
    combined.includes('invalid_argument') ||
    combined.includes('invalid request') ||
    combined.includes('prompt must be')
  ) {
    return {
      code: 'invalid_request',
      statusCode: 400,
      retryable: false,
      userMessage:
        'The request could not be processed as formatted. Please edit your question and send it again.',
    };
  }

  if (
    extractedCode === 500 ||
    extractedCode === 502 ||
    combined.includes('internal server error') ||
    combined.includes('status":"internal') ||
    combined.includes('internal error')
  ) {
    return {
      code: 'internal_error',
      statusCode: 500,
      retryable: true,
      userMessage:
        'The AI service encountered a temporary internal error. Your message has been preserved—please click Retry.',
    };
  }

  // Never allow raw JSON, stack traces, or HTML payloads to reach the UI
  const looksTechnical =
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('<') ||
    /\bat\s+\S+\s*\(/.test(trimmed) ||
    /https?:\/\//i.test(trimmed) ||
    trimmed.length > 240;

  return {
    code: 'unknown_error',
    statusCode: extractedCode ?? 502,
    retryable: true,
    userMessage:
      !trimmed || looksTechnical
        ? 'Bizora Intelligence could not complete your request right now. Please click Retry in a moment.'
        : trimmed,
  };
}

export interface IntelligenceChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  modulesUsed?: IntelligenceModuleKey[];
  period?: IntelligencePeriod;
  followUpQuestions?: string[];
  modelUsed?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  error?: string;
  errorCode?: IntelligenceErrorCode;
  retryable?: boolean;
}

export interface IntelligenceConversation {
  id: string;
  businessId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: IntelligenceChatMessage[];
}

function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return toISODate(dt);
}

function computePercentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return toDecimal(current)
    .minus(toDecimal(previous))
    .times(100)
    .dividedBy(toDecimal(previous))
    .toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
    .toNumber();
}

export function resolveComparisonPeriods(
  period: IntelligencePeriod,
  referenceDate: Date = new Date()
): IntelligencePeriodWindow {
  const cur = getDateRangeForPreset(period, undefined, undefined, referenceDate);

  switch (period) {
    case 'today': {
      const yesterday = addDaysIso(cur.startDate, -1);
      return {
        period,
        label: cur.label,
        startDate: cur.startDate,
        endDate: cur.endDate,
        previousLabel: `Yesterday (${yesterday})`,
        previousStartDate: yesterday,
        previousEndDate: yesterday,
      };
    }

    case 'this_week': {
      const prevStart = addDaysIso(cur.startDate, -7);
      const prevEnd = addDaysIso(cur.endDate, -7);
      return {
        period,
        label: `This week (${cur.label})`,
        startDate: cur.startDate,
        endDate: cur.endDate,
        previousLabel: `Previous week (${prevStart} – ${prevEnd})`,
        previousStartDate: prevStart,
        previousEndDate: prevEnd,
      };
    }

    case 'this_month': {
      const prevMonthRef = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth() - 1,
        1
      );
      const lastDayPrevMonth = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        0
      ).getDate();
      const clampedDay = Math.min(referenceDate.getDate(), lastDayPrevMonth);
      const prevStart = `${prevMonthRef.getFullYear()}-${String(prevMonthRef.getMonth() + 1).padStart(2, '0')}-01`;
      const prevEnd = `${prevMonthRef.getFullYear()}-${String(prevMonthRef.getMonth() + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
      return {
        period,
        label: `This month (${cur.label})`,
        startDate: cur.startDate,
        endDate: cur.endDate,
        previousLabel: `Last month comparable MTD (${prevStart} – ${prevEnd})`,
        previousStartDate: prevStart,
        previousEndDate: prevEnd,
      };
    }

    case 'last_month': {
      const twoMonthsAgoStart = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth() - 2,
        1
      );
      const twoMonthsAgoEnd = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth() - 1,
        0
      );
      const prevStart = toISODate(twoMonthsAgoStart);
      const prevEnd = toISODate(twoMonthsAgoEnd);
      return {
        period,
        label: `Last month (${cur.label})`,
        startDate: cur.startDate,
        endDate: cur.endDate,
        previousLabel: `Prior month (${prevStart} – ${prevEnd})`,
        previousStartDate: prevStart,
        previousEndDate: prevEnd,
      };
    }

    case 'this_year': {
      const prevYear = referenceDate.getFullYear() - 1;
      const prevStart = `${prevYear}-01-01`;
      const prevEnd = `${prevYear}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}-${String(referenceDate.getDate()).padStart(2, '0')}`;
      return {
        period,
        label: `This year (${cur.label})`,
        startDate: cur.startDate,
        endDate: cur.endDate,
        previousLabel: `Last year comparable YTD (${prevStart} – ${prevEnd})`,
        previousStartDate: prevStart,
        previousEndDate: prevEnd,
      };
    }
  }
}

export function resolveIntelligenceModulesForPrompt(prompt: string): IntelligenceModuleKey[] {
  const q = prompt.toLowerCase();
  const modules = new Set<IntelligenceModuleKey>(['overview']);

  const broadAnalysis =
    /\b(overview|overall|analyze|analysis|report|summary|health|perform|doing|improve|wrong|grow|strategy|profit|margin|cash|loss|compare|everything|all)\b/.test(
      q
    );

  if (broadAnalysis) {
    return ['overview', 'sales', 'expenses', 'inventory'];
  }

  if (
    /\b(sale|sales|revenue|income|invoice|sell|selling|sold|customer|receivable|overdue|unpaid|discount|return|refund|best\s*sell|top\s*product|cash\s*in)\b/.test(
      q
    )
  ) {
    modules.add('sales');
  }

  if (
    /\b(expense|expenses|spend|spending|cost|costs|bill|bills|salary|salaries|payroll|rent|overhead|burn|outflow)\b/.test(
      q
    )
  ) {
    modules.add('expenses');
  }

  if (
    /\b(inventory|stock|product|products|sku|low\s*stock|out\s*of\s*stock|restock|reorder|valuation|margin|slow|movement|import|export|unit)\b/.test(
      q
    )
  ) {
    modules.add('inventory');
  }

  // Default to loading sales + expenses + inventory if only generic question asked
  if (modules.size === 1) {
    return ['overview', 'sales', 'expenses', 'inventory'];
  }

  return Array.from(modules);
}

export function detectPeriodFromPrompt(
  prompt: string,
  fallback: IntelligencePeriod = 'this_month'
): IntelligencePeriod {
  const q = prompt.toLowerCase();
  if (/\b(today|daily)\b/.test(q)) return 'today';
  if (/\b(this week|weekly)\b/.test(q)) return 'this_week';
  if (/\b(last month|previous month)\b/.test(q)) return 'last_month';
  if (/\b(this year|yearly|annual|ytd)\b/.test(q)) return 'this_year';
  if (/\b(this month|monthly|mtd)\b/.test(q)) return 'this_month';
  return fallback;
}

export function buildBusinessOverviewSnapshot(params: {
  business: Business;
  settings: BusinessSettings | null;
}): BusinessOverviewSnapshot {
  const enabledModules: string[] = [];
  const rawModules = params.settings?.enabled_modules;
  if (rawModules) {
    for (const [key, enabled] of Object.entries(rawModules)) {
      if (enabled) enabledModules.push(key);
    }
  }
  return {
    businessId: params.business.id,
    businessName: params.business.name,
    businessType: params.business.business_type,
    country: params.business.country,
    currency: params.business.currency,
    currencySymbol: params.business.currency_symbol || '₹',
    financialYearStartMonth: params.business.financial_year_start_month || 4,
    gstRegistered: Boolean(params.business.gst_registered),
    enabledModules,
    allowNegativeStock: Boolean(params.settings?.allow_negative_stock),
    slowMovingDays: params.settings?.slow_moving_days ?? 30,
    deadStockDays: params.settings?.dead_stock_days ?? 90,
  };
}

export function buildSalesSummarySnapshot(params: {
  window: IntelligencePeriodWindow;
  sales: Sale[];
  saleItems: SaleItem[];
  saleReturns: SaleReturn[];
  saleReturnItems: SaleReturnItem[];
  payments: Payment[];
  purchases: Purchase[];
  purchaseReturns: PurchaseReturn[];
  expenses: Expense[];
  salaryRecords: SalaryRecord[];
}): SalesSummarySnapshot {
  const curKpis = computeDashboardSalesKpis({
    sales: params.sales,
    saleReturns: params.saleReturns,
    payments: params.payments,
    purchases: params.purchases,
    purchaseReturns: params.purchaseReturns,
    startDate: params.window.startDate,
    endDate: params.window.endDate,
  });

  const curPnl = computeProfitAndLossReport({
    sales: params.sales,
    saleItems: params.saleItems,
    saleReturns: params.saleReturns,
    saleReturnItems: params.saleReturnItems,
    expenses: params.expenses,
    salaryRecords: params.salaryRecords,
    startDate: params.window.startDate,
    endDate: params.window.endDate,
  });

  const prevPnl = computeProfitAndLossReport({
    sales: params.sales,
    saleItems: params.saleItems,
    saleReturns: params.saleReturns,
    saleReturnItems: params.saleReturnItems,
    expenses: params.expenses,
    salaryRecords: params.salaryRecords,
    startDate: params.window.previousStartDate,
    endDate: params.window.previousEndDate,
  });

  const inRange = (d: string) =>
    d >= params.window.startDate && d <= params.window.endDate;

  const confirmedSalesInPeriod = params.sales.filter(
    (s) => s.status === 'confirmed' && inRange(s.sale_date)
  );
  const confirmedIds = new Set(confirmedSalesInPeriod.map((s) => s.id));
  const draftSalesCount = params.sales.filter(
    (s) => s.status === 'draft' && inRange(s.sale_date)
  ).length;
  const cancelledSalesCount = params.sales.filter(
    (s) => s.status === 'cancelled' && inRange(s.sale_date)
  ).length;

  const unpaidInvoicesCount = params.sales.filter(
    (s) => s.status === 'confirmed' && s.payment_status === 'unpaid'
  ).length;
  const partialInvoicesCount = params.sales.filter(
    (s) => s.status === 'confirmed' && s.payment_status === 'partial'
  ).length;

  // Aggregate top-selling items without customer PII
  const productAgg = new Map<
    string,
    {qty: Decimal; revenue: Decimal; cogs: Decimal}
  >();
  for (const line of params.saleItems) {
    if (!confirmedIds.has(line.sale_id)) continue;
    const key = line.description.trim() || 'Item';
    const existing = productAgg.get(key) ?? {
      qty: new Decimal(0),
      revenue: new Decimal(0),
      cogs: new Decimal(0),
    };
    const qty = toDecimal(roundQty(line.quantity));
    const rev = toDecimal(roundMoney(line.taxable_amount));
    const cogs = qty.times(toDecimal(roundMoney(line.unit_cost)));
    existing.qty = existing.qty.plus(qty);
    existing.revenue = existing.revenue.plus(rev);
    existing.cogs = existing.cogs.plus(cogs);
    productAgg.set(key, existing);
  }

  const topSellingProducts: TopProductSalesSummary[] = Array.from(productAgg.entries())
    .map(([productName, agg]) => {
      const revenueExclTax = agg.revenue.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
      const estimatedCogs = agg.cogs.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
      const grossMarginPercent =
        revenueExclTax > 0
          ? agg.revenue
              .minus(agg.cogs)
              .times(100)
              .dividedBy(agg.revenue)
              .toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
              .toNumber()
          : null;
      return {
        productName,
        quantitySold: agg.qty.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber(),
        revenueExclTax,
        estimatedCogs,
        grossMarginPercent,
      };
    })
    .sort((a, b) => b.revenueExclTax - a.revenueExclTax)
    .slice(0, 8);

  return {
    periodLabel: params.window.label,
    startDate: params.window.startDate,
    endDate: params.window.endDate,
    previousPeriodLabel: params.window.previousLabel,
    previousStartDate: params.window.previousStartDate,
    previousEndDate: params.window.previousEndDate,
    confirmedSalesCount: curPnl.confirmedSalesCount,
    draftSalesCount,
    cancelledSalesCount,
    grossSalesExclTax: curPnl.grossSalesExclTax,
    saleReturnsExclTax: curPnl.saleReturnsExclTax,
    netRevenueExclTax: curPnl.netRevenue,
    previousNetRevenueExclTax: prevPnl.netRevenue,
    revenueChangePercent: computePercentChange(curPnl.netRevenue, prevPnl.netRevenue),
    cogs: curPnl.cogs,
    grossProfit: curPnl.grossProfit,
    grossMarginPercent: curPnl.grossMarginPercent,
    netProfit: curPnl.netProfit,
    netMarginPercent: curPnl.netMarginPercent,
    cashReceived: curKpis.cashReceived,
    outstandingReceivables: curKpis.outstandingReceivables,
    pendingPayables: curKpis.pendingPayables,
    unpaidInvoicesCount,
    partialInvoicesCount,
    topSellingProducts,
  };
}

export function buildExpenseSummarySnapshot(params: {
  window: IntelligencePeriodWindow;
  expenses: Expense[];
}): ExpenseSummarySnapshot {
  const cur = computeExpenseBreakdown({
    expenses: params.expenses,
    startDate: params.window.startDate,
    endDate: params.window.endDate,
  });
  const prev = computeExpenseBreakdown({
    expenses: params.expenses,
    startDate: params.window.previousStartDate,
    endDate: params.window.previousEndDate,
  });

  const unpaid = params.expenses.filter(
    (e) => e.archived_at === null && e.payment_status === 'unpaid'
  );
  const unpaidAmount = unpaid
    .reduce((acc, e) => acc.plus(toDecimal(e.total_amount)), new Decimal(0))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();

  return {
    periodLabel: params.window.label,
    startDate: params.window.startDate,
    endDate: params.window.endDate,
    previousPeriodLabel: params.window.previousLabel,
    previousStartDate: params.window.previousStartDate,
    previousEndDate: params.window.previousEndDate,
    entriesCount: cur.count,
    totalAmountExclTax: cur.totalAmountExclTax,
    totalTaxAmount: cur.totalTaxAmount,
    totalCashIncludingTax: cur.totalCashIncludingTax,
    previousTotalExclTax: prev.totalAmountExclTax,
    expenseChangePercent: computePercentChange(cur.totalAmountExclTax, prev.totalAmountExclTax),
    salaryExpenses: cur.salaryExpenses,
    nonSalaryExpenses: cur.nonSalaryExpenses,
    unpaidExpensesCount: unpaid.length,
    unpaidExpensesAmount: unpaidAmount,
    categoryBreakdown: cur.items.slice(0, 10).map((item) => ({
      categoryName: item.categoryName,
      amount: item.amount,
      sharePercent: item.sharePercent,
      count: item.count,
    })),
  };
}

export function buildInventorySummarySnapshot(params: {
  window: IntelligencePeriodWindow;
  products: Product[];
  categories: Category[];
  movements: InventoryMovement[];
}): InventorySummarySnapshot {
  const categoryById = new Map(params.categories.map((c) => [c.id, c.name]));
  const active = params.products.filter((p) => p.archived_at === null);
  const archivedCount = params.products.length - active.length;
  const valuation = computeTotalInventoryValuation(active);

  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  const lowItems: InventoryAlertItemSummary[] = [];
  const outItems: InventoryAlertItemSummary[] = [];
  const lowMarginItems: InventoryAlertItemSummary[] = [];

  for (const p of active) {
    const status = getStockStatus(p);
    const effectiveCost = p.avg_cost > 0 ? p.avg_cost : p.purchase_price;
    const margin = computeMargin(p.selling_price, effectiveCost);
    const summary: InventoryAlertItemSummary = {
      productCode: p.product_code,
      name: p.name,
      categoryName: p.category_id ? categoryById.get(p.category_id) ?? null : null,
      currentStock: roundQty(p.current_stock),
      lowStockThreshold: roundQty(p.low_stock_threshold),
      unit: p.unit,
      avgCost: roundMoney(effectiveCost),
      sellingPrice: roundMoney(p.selling_price),
      marginPercent: margin.marginPercent,
      status,
    };

    if (status === 'out') {
      outOfStockCount += 1;
      outItems.push(summary);
    } else if (status === 'low') {
      lowStockCount += 1;
      lowItems.push(summary);
    } else {
      inStockCount += 1;
    }

    if (margin.belowCost || (margin.marginPercent !== null && margin.marginPercent < 15)) {
      lowMarginItems.push(summary);
    }
  }

  lowItems.sort((a, b) => a.currentStock - b.currentStock);
  outItems.sort((a, b) => a.name.localeCompare(b.name));
  lowMarginItems.sort((a, b) => (a.marginPercent ?? 0) - (b.marginPercent ?? 0));

  let movementsInPeriodCount = 0;
  let importsDec = new Decimal(0);
  let exportsDec = new Decimal(0);

  for (const m of params.movements) {
    const datePart = m.created_at.slice(0, 10);
    if (datePart >= params.window.startDate && datePart <= params.window.endDate) {
      movementsInPeriodCount += 1;
      if (m.quantity_change > 0) {
        importsDec = importsDec.plus(toDecimal(m.quantity_change));
      } else if (m.quantity_change < 0) {
        exportsDec = exportsDec.plus(toDecimal(Math.abs(m.quantity_change)));
      }
    }
  }

  return {
    activeProductsCount: active.length,
    archivedProductsCount: archivedCount,
    totalStockValuation: valuation,
    inStockCount,
    lowStockCount,
    outOfStockCount,
    lowMarginProductsCount: lowMarginItems.length,
    lowStockItems: lowItems.slice(0, 12),
    outOfStockItems: outItems.slice(0, 12),
    lowMarginItems: lowMarginItems.slice(0, 10),
    movementsInPeriodCount,
    importsInPeriodQty: importsDec.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber(),
    exportsInPeriodQty: exportsDec.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber(),
  };
}

export function buildSuggestedFollowUps(snapshot: BizoraContextSnapshot): string[] {
  const suggestions: string[] = [];
  if (snapshot.inventory && snapshot.inventory.outOfStockCount > 0) {
    suggestions.push('Which out-of-stock products should I restock first?');
  } else if (snapshot.inventory && snapshot.inventory.lowStockCount > 0) {
    suggestions.push('Which low-stock items are closest to running out?');
  }
  if (snapshot.sales && snapshot.sales.outstandingReceivables > 0) {
    suggestions.push('Explain my unpaid invoices and cash flow gap');
  }
  if (snapshot.expenses && snapshot.expenses.entriesCount > 0) {
    suggestions.push('Which expense categories are taking the biggest share?');
  }
  if (snapshot.sales && snapshot.sales.confirmedSalesCount > 0) {
    suggestions.push('Which products are generating the most profit?');
  }
  if (suggestions.length < 3) {
    suggestions.push('What 3 actions should I focus on next week?');
  }
  return suggestions.slice(0, 3);
}

export function formatBizoraContextForPrompt(snapshot: BizoraContextSnapshot): string {
  const payload = {
    generatedAtIso: snapshot.generatedAtIso,
    phaseScope: 'Phase 1 Read-Only (Business Overview, Sales & P&L, Expenses, Inventory)',
    periodWindow: snapshot.periodWindow,
    dataCompleteness: snapshot.dataCompleteness,
    overview: snapshot.overview,
    ...(snapshot.sales ? {salesAndProfitSummary: snapshot.sales} : {}),
    ...(snapshot.expenses ? {expenseSummary: snapshot.expenses} : {}),
    ...(snapshot.inventory ? {inventorySummary: snapshot.inventory} : {}),
  };
  return JSON.stringify(payload, null, 2);
}
