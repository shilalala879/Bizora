import Decimal from 'decimal.js';
import {toDecimal, roundMoney, roundQty} from './financeMath';
import type {
  AttendanceRecord,
  Employee,
  Expense,
  Payment,
  PaymentMethod,
  Purchase,
  PurchaseReturn,
  SalaryRecord,
  Sale,
  SaleItem,
  SaleReturn,
  SaleReturnItem,
} from '../types/database';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

// ============================================================================
// Payroll & Attendance Calculations
// ============================================================================

export function getDefaultWorkingDaysInMonth(payMonth: string): number {
  const [yStr, mStr] = payMonth.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  let workingDays = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dayOfWeek = new Date(year, month - 1, d).getDay();
    if (dayOfWeek !== 0) workingDays += 1; // Mon-Sat standard small-business working calendar
  }
  return workingDays;
}

export interface SalaryPreviewResult {
  working_days: number;
  present_days: number;
  half_days: number;
  paid_leave_days: number;
  unpaid_leave_days: number;
  absent_days: number;
  hours_worked: number;
  payable_days: number;
  base_amount: number;
  bonus_amount: number;
  deductions_amount: number;
  net_salary: number;
}

/**
 * Computes payroll preview from an employee's pay structure and attendance records for `YYYY-MM`.
 * - monthly: if attendance is logged in the month, deducts (absent + unpaid_leave + 0.5*half_day)
 *   proportionally from working_days; if no attendance is marked yet, defaults to full monthly base.
 * - daily: pays base_pay_rate * (present + paid_leave + 0.5*half_day).
 * - hourly: pays base_pay_rate * total hours_worked in the month.
 */
export function computeSalaryPreview(params: {
  employee: Pick<Employee, 'id' | 'pay_type' | 'base_pay_rate'>;
  payMonth: string;
  workingDays: number;
  attendanceRecords: AttendanceRecord[];
  bonusAmount: number;
  deductionsAmount: number;
}): SalaryPreviewResult {
  const monthRecords = params.attendanceRecords.filter(
    (a) => a.employee_id === params.employee.id && a.work_date.startsWith(`${params.payMonth}-`)
  );

  let present = 0;
  let half = 0;
  let paidLeave = 0;
  let unpaidLeave = 0;
  let absent = 0;
  let hoursDec = new Decimal(0);

  for (const rec of monthRecords) {
    if (rec.status === 'present') present += 1;
    else if (rec.status === 'half_day') half += 1;
    else if (rec.status === 'paid_leave') paidLeave += 1;
    else if (rec.status === 'unpaid_leave') unpaidLeave += 1;
    else if (rec.status === 'absent') absent += 1;
    hoursDec = hoursDec.plus(toDecimal(Math.max(0, rec.hours_worked)));
  }

  const workingDays = Math.max(0, roundMoney(params.workingDays));
  const rate = toDecimal(Math.max(0, params.employee.base_pay_rate));
  const hoursWorked = hoursDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();

  let payableDays = 0;
  let baseDec = new Decimal(0);

  if (params.employee.pay_type === 'monthly') {
    if (workingDays > 0) {
      if (monthRecords.length === 0) {
        payableDays = workingDays;
        baseDec = rate;
      } else {
        const lostDays = new Decimal(absent)
          .plus(unpaidLeave)
          .plus(new Decimal(half).times(0.5));
        const payableDec = Decimal.max(new Decimal(0), toDecimal(workingDays).minus(lostDays));
        payableDays = payableDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
        baseDec = rate.times(payableDec).dividedBy(toDecimal(workingDays));
      }
    }
  } else if (params.employee.pay_type === 'daily') {
    const payableDec = new Decimal(present)
      .plus(paidLeave)
      .plus(new Decimal(half).times(0.5));
    payableDays = payableDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    baseDec = rate.times(payableDec);
  } else {
    // hourly
    payableDays = new Decimal(present)
      .plus(paidLeave)
      .plus(new Decimal(half).times(0.5))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber();
    baseDec = rate.times(toDecimal(hoursWorked));
  }

  const baseAmount = baseDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  const bonusAmount = Math.max(0, roundMoney(params.bonusAmount));
  const deductionsAmount = Math.max(0, roundMoney(params.deductionsAmount));
  const netSalary = Decimal.max(
    new Decimal(0),
    toDecimal(baseAmount).plus(bonusAmount).minus(deductionsAmount)
  )
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();

  return {
    working_days: workingDays,
    present_days: present,
    half_days: half,
    paid_leave_days: paidLeave,
    unpaid_leave_days: unpaidLeave,
    absent_days: absent,
    hours_worked: hoursWorked,
    payable_days: payableDays,
    base_amount: baseAmount,
    bonus_amount: bonusAmount,
    deductions_amount: deductionsAmount,
    net_salary: netSalary,
  };
}

// ============================================================================
// Canonical Accounting Reports (docs/accounting-definitions.md)
// ============================================================================

export interface ExpenseCategoryBreakdownItem {
  categoryName: string;
  amount: number; // pre-tax operating expense base
  taxAmount: number;
  totalAmount: number;
  count: number;
  sharePercent: number;
}

export interface ProfitAndLossReport {
  grossSalesExclTax: number;
  saleReturnsExclTax: number;
  netRevenue: number;
  grossCogs: number;
  restockedCogsRecovery: number;
  cogs: number;
  grossProfit: number;
  grossMarginPercent: number | null;
  operatingExpenses: number;
  salaryExpenses: number;
  nonSalaryExpenses: number;
  netProfit: number;
  netMarginPercent: number | null;
  confirmedSalesCount: number;
  expenseEntriesCount: number;
  pendingDraftPayroll: number;
  expenseBreakdown: ExpenseCategoryBreakdownItem[];
}

export function computeExpenseBreakdown(params: {
  expenses: Expense[];
  startDate: string;
  endDate: string;
}): {
  totalAmountExclTax: number;
  totalTaxAmount: number;
  totalCashIncludingTax: number;
  salaryExpenses: number;
  nonSalaryExpenses: number;
  items: ExpenseCategoryBreakdownItem[];
  count: number;
} {
  const inRange = (d: string) => d >= params.startDate && d <= params.endDate;
  const active = params.expenses.filter((e) => e.archived_at === null && inRange(e.expense_date));

  let totalExcl = new Decimal(0);
  let totalTax = new Decimal(0);
  let totalIncl = new Decimal(0);
  let salaryDec = new Decimal(0);
  let nonSalaryDec = new Decimal(0);

  const byCat = new Map<
    string,
    {amount: Decimal; tax: Decimal; total: Decimal; count: number}
  >();

  for (const exp of active) {
    const amt = toDecimal(exp.amount);
    const tax = toDecimal(exp.tax_amount);
    const tot = toDecimal(exp.total_amount);

    totalExcl = totalExcl.plus(amt);
    totalTax = totalTax.plus(tax);
    totalIncl = totalIncl.plus(tot);
    if (exp.is_salary_expense) salaryDec = salaryDec.plus(amt);
    else nonSalaryDec = nonSalaryDec.plus(amt);

    const key = exp.category_name.trim() || 'Uncategorized';
    const existing = byCat.get(key) ?? {
      amount: new Decimal(0),
      tax: new Decimal(0),
      total: new Decimal(0),
      count: 0,
    };
    existing.amount = existing.amount.plus(amt);
    existing.tax = existing.tax.plus(tax);
    existing.total = existing.total.plus(tot);
    existing.count += 1;
    byCat.set(key, existing);
  }

  const totalExclRounded = totalExcl.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const items: ExpenseCategoryBreakdownItem[] = Array.from(byCat.entries())
    .map(([categoryName, agg]) => {
      const amount = agg.amount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
      const sharePercent = totalExclRounded.gt(0)
        ? agg.amount
            .times(100)
            .dividedBy(totalExclRounded)
            .toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
            .toNumber()
        : 0;
      return {
        categoryName,
        amount,
        taxAmount: agg.tax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        totalAmount: agg.total.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        count: agg.count,
        sharePercent,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return {
    totalAmountExclTax: totalExclRounded.toNumber(),
    totalTaxAmount: totalTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    totalCashIncludingTax: totalIncl.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    salaryExpenses: salaryDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    nonSalaryExpenses: nonSalaryDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    items,
    count: active.length,
  };
}

export function computeProfitAndLossReport(params: {
  sales: Sale[];
  saleItems: SaleItem[];
  saleReturns: SaleReturn[];
  saleReturnItems: SaleReturnItem[];
  expenses: Expense[];
  salaryRecords?: SalaryRecord[];
  startDate: string;
  endDate: string;
}): ProfitAndLossReport {
  const inRange = (d: string) => d >= params.startDate && d <= params.endDate;

  const confirmedSales = params.sales.filter(
    (s) => s.status === 'confirmed' && inRange(s.sale_date)
  );
  const returnsInPeriod = params.saleReturns.filter((r) => inRange(r.return_date));

  const grossSalesDec = confirmedSales.reduce(
    (acc, s) => acc.plus(toDecimal(s.subtotal)),
    new Decimal(0)
  );
  const saleReturnsDec = returnsInPeriod.reduce(
    (acc, r) => acc.plus(toDecimal(r.subtotal)),
    new Decimal(0)
  );
  const netRevenueDec = grossSalesDec.minus(saleReturnsDec);

  // COGS: historical unit_cost snapshot on sold items minus restocked return items
  const confirmedSaleIds = new Set(confirmedSales.map((s) => s.id));
  const saleItemById = new Map(params.saleItems.map((si) => [si.id, si]));
  const returnIds = new Set(returnsInPeriod.map((r) => r.id));

  let grossCogsDec = new Decimal(0);
  for (const item of params.saleItems) {
    if (!confirmedSaleIds.has(item.sale_id)) continue;
    const qty = toDecimal(roundQty(item.quantity));
    const cost = toDecimal(roundMoney(item.unit_cost));
    grossCogsDec = grossCogsDec.plus(qty.times(cost).toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
  }

  let restockedCogsRecoveryDec = new Decimal(0);
  for (const rItem of params.saleReturnItems) {
    if (!returnIds.has(rItem.sale_return_id)) continue;
    if (rItem.restock_choice !== 'restock') continue;
    const origLine = saleItemById.get(rItem.sale_item_id);
    const histCost = origLine ? toDecimal(roundMoney(origLine.unit_cost)) : new Decimal(0);
    const qty = toDecimal(roundQty(rItem.quantity));
    restockedCogsRecoveryDec = restockedCogsRecoveryDec.plus(
      qty.times(histCost).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    );
  }

  const cogsDec = Decimal.max(new Decimal(0), grossCogsDec.minus(restockedCogsRecoveryDec));
  const grossProfitDec = netRevenueDec.minus(cogsDec);

  const expenseAgg = computeExpenseBreakdown({
    expenses: params.expenses,
    startDate: params.startDate,
    endDate: params.endDate,
  });

  const opExpDec = toDecimal(expenseAgg.totalAmountExclTax);
  const netProfitDec = grossProfitDec.minus(opExpDec);

  const netRevRounded = netRevenueDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const grossMarginPercent = netRevRounded.gt(0)
    ? grossProfitDec
        .times(100)
        .dividedBy(netRevRounded)
        .toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
        .toNumber()
    : null;
  const netMarginPercent = netRevRounded.gt(0)
    ? netProfitDec
        .times(100)
        .dividedBy(netRevRounded)
        .toDecimalPlaces(1, Decimal.ROUND_HALF_UP)
        .toNumber()
    : null;

  const pendingDraftPayroll = (params.salaryRecords ?? [])
    .filter((sr) => sr.status === 'draft')
    .reduce((acc, sr) => acc.plus(toDecimal(sr.net_salary)), new Decimal(0))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();

  return {
    grossSalesExclTax: grossSalesDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    saleReturnsExclTax: saleReturnsDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    netRevenue: netRevRounded.toNumber(),
    grossCogs: grossCogsDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    restockedCogsRecovery: restockedCogsRecoveryDec
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber(),
    cogs: cogsDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    grossProfit: grossProfitDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    grossMarginPercent,
    operatingExpenses: opExpDec.toNumber(),
    salaryExpenses: expenseAgg.salaryExpenses,
    nonSalaryExpenses: expenseAgg.nonSalaryExpenses,
    netProfit: netProfitDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    netMarginPercent,
    confirmedSalesCount: confirmedSales.length,
    expenseEntriesCount: expenseAgg.count,
    pendingDraftPayroll,
    expenseBreakdown: expenseAgg.items,
  };
}

export interface CashFlowMethodRow {
  method: PaymentMethod;
  inflows: number;
  outflows: number;
  net: number;
}

export interface CashFlowReport {
  customerReceipts: number;
  supplierRefundsReceived: number;
  totalInflows: number;
  supplierPayments: number;
  customerRefundsPaid: number;
  paidOperatingExpenses: number;
  paidSalariesIncluded: number;
  totalOutflows: number;
  netCashFlow: number;
  byMethod: CashFlowMethodRow[];
}

export function computeCashFlowReport(params: {
  payments: Payment[];
  expenses: Expense[];
  startDate: string;
  endDate: string;
}): CashFlowReport {
  const inRange = (d: string) => d >= params.startDate && d <= params.endDate;

  let customerReceipts = new Decimal(0);
  let supplierRefundsReceived = new Decimal(0);
  let supplierPayments = new Decimal(0);
  let customerRefundsPaid = new Decimal(0);
  let paidOperatingExpenses = new Decimal(0);
  let paidSalariesIncluded = new Decimal(0);

  const methodMap = new Map<PaymentMethod, {inflows: Decimal; outflows: Decimal}>();
  const ensureMethod = (m: PaymentMethod) => {
    if (!methodMap.has(m)) {
      methodMap.set(m, {inflows: new Decimal(0), outflows: new Decimal(0)});
    }
    return methodMap.get(m)!;
  };

  for (const p of params.payments) {
    if (!inRange(p.payment_date)) continue;
    const amt = toDecimal(p.amount);
    const bucket = ensureMethod(p.method);

    if (p.direction === 'received') {
      bucket.inflows = bucket.inflows.plus(amt);
      if (p.party_type === 'customer' && !p.is_refund) {
        customerReceipts = customerReceipts.plus(amt);
      } else if (p.party_type === 'supplier' && p.is_refund) {
        supplierRefundsReceived = supplierRefundsReceived.plus(amt);
      }
    } else {
      bucket.outflows = bucket.outflows.plus(amt);
      if (p.party_type === 'supplier' && !p.is_refund) {
        supplierPayments = supplierPayments.plus(amt);
      } else if (p.party_type === 'customer' && p.is_refund) {
        customerRefundsPaid = customerRefundsPaid.plus(amt);
      }
    }
  }

  for (const e of params.expenses) {
    if (e.archived_at !== null || e.payment_status !== 'paid' || !inRange(e.expense_date)) continue;
    const cashOut = toDecimal(e.total_amount);
    paidOperatingExpenses = paidOperatingExpenses.plus(cashOut);
    if (e.is_salary_expense) {
      paidSalariesIncluded = paidSalariesIncluded.plus(cashOut);
    }
    const bucket = ensureMethod(e.payment_method);
    bucket.outflows = bucket.outflows.plus(cashOut);
  }

  const totalInflows = customerReceipts.plus(supplierRefundsReceived);
  const totalOutflows = supplierPayments.plus(customerRefundsPaid).plus(paidOperatingExpenses);
  const netCashFlow = totalInflows.minus(totalOutflows);

  const ALL_METHODS: PaymentMethod[] = ['cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other'];
  const byMethod: CashFlowMethodRow[] = ALL_METHODS.map((m) => {
    const row = methodMap.get(m);
    const inflows = row ? row.inflows.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber() : 0;
    const outflows = row ? row.outflows.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber() : 0;
    return {
      method: m,
      inflows,
      outflows,
      net: roundMoney(inflows - outflows),
    };
  }).filter((r) => r.inflows > 0 || r.outflows > 0);

  return {
    customerReceipts: customerReceipts.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    supplierRefundsReceived: supplierRefundsReceived
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber(),
    totalInflows: totalInflows.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    supplierPayments: supplierPayments.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    customerRefundsPaid: customerRefundsPaid.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    paidOperatingExpenses: paidOperatingExpenses
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber(),
    paidSalariesIncluded: paidSalariesIncluded.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    totalOutflows: totalOutflows.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    netCashFlow: netCashFlow.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    byMethod,
  };
}

export interface GstSummaryReport {
  outputTaxGross: number;
  outputCgst: number;
  outputSgst: number;
  outputIgst: number;
  saleReturnTax: number;
  netOutputGst: number;
  inputPurchaseTaxGross: number;
  inputPurchaseCgst: number;
  inputPurchaseSgst: number;
  inputPurchaseIgst: number;
  purchaseReturnTax: number;
  inputExpenseTax: number;
  netInputGst: number;
  netGstPosition: number; // positive => payable; negative => input tax credit
  taxableSalesTotal: number;
  taxablePurchasesTotal: number;
}

export function computeGstSummaryReport(params: {
  sales: Sale[];
  saleReturns: SaleReturn[];
  purchases: Purchase[];
  purchaseReturns: PurchaseReturn[];
  expenses: Expense[];
  startDate: string;
  endDate: string;
}): GstSummaryReport {
  const inRange = (d: string) => d >= params.startDate && d <= params.endDate;

  const salesInPeriod = params.sales.filter(
    (s) => s.status === 'confirmed' && inRange(s.sale_date)
  );
  const saleReturnsInPeriod = params.saleReturns.filter((r) => inRange(r.return_date));

  const purchasesInPeriod = params.purchases.filter(
    (p) =>
      (p.status === 'received' || p.status === 'partially_received') &&
      inRange(p.purchase_date)
  );
  const purchaseReturnsInPeriod = params.purchaseReturns.filter((r) => inRange(r.return_date));
  const expensesInPeriod = params.expenses.filter(
    (e) => e.archived_at === null && inRange(e.expense_date)
  );

  const sumField = <T>(list: T[], pick: (row: T) => number) =>
    list.reduce((acc, row) => acc.plus(toDecimal(pick(row))), new Decimal(0));

  const outGross = sumField(salesInPeriod, (s) => s.tax_total);
  const outCgst = sumField(salesInPeriod, (s) => s.cgst_total);
  const outSgst = sumField(salesInPeriod, (s) => s.sgst_total);
  const outIgst = sumField(salesInPeriod, (s) => s.igst_total);
  const saleReturnTax = sumField(saleReturnsInPeriod, (r) => r.tax_total);
  const netOutputGst = Decimal.max(new Decimal(0), outGross.minus(saleReturnTax));

  const inPurGross = sumField(purchasesInPeriod, (p) => p.tax_total);
  const inPurCgst = sumField(purchasesInPeriod, (p) => p.cgst_total);
  const inPurSgst = sumField(purchasesInPeriod, (p) => p.sgst_total);
  const inPurIgst = sumField(purchasesInPeriod, (p) => p.igst_total);
  const purchaseReturnTax = sumField(purchaseReturnsInPeriod, (r) => r.tax_total);
  const inputExpenseTax = sumField(expensesInPeriod, (e) => e.tax_amount);

  const netInputGst = Decimal.max(
    new Decimal(0),
    inPurGross.minus(purchaseReturnTax).plus(inputExpenseTax)
  );
  const netGstPosition = netOutputGst.minus(netInputGst);

  return {
    outputTaxGross: outGross.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    outputCgst: outCgst.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    outputSgst: outSgst.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    outputIgst: outIgst.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    saleReturnTax: saleReturnTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    netOutputGst: netOutputGst.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    inputPurchaseTaxGross: inPurGross.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    inputPurchaseCgst: inPurCgst.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    inputPurchaseSgst: inPurSgst.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    inputPurchaseIgst: inPurIgst.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    purchaseReturnTax: purchaseReturnTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    inputExpenseTax: inputExpenseTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    netInputGst: netInputGst.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    netGstPosition: netGstPosition.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    taxableSalesTotal: sumField(salesInPeriod, (s) => s.subtotal)
      .minus(sumField(saleReturnsInPeriod, (r) => r.subtotal))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber(),
    taxablePurchasesTotal: sumField(purchasesInPeriod, (p) => p.subtotal)
      .minus(sumField(purchaseReturnsInPeriod, (r) => r.subtotal))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber(),
  };
}

export interface RevenueExpensePoint {
  key: string;
  label: string;
  revenue: number;
  expenses: number;
}

/**
 * Builds chronological chart buckets (by day if <= 35 days, otherwise by YYYY-MM month)
 * comparing accrual net sales revenue vs pre-tax operating expenses.
 */
export function buildRevenueExpenseSeries(params: {
  sales: Sale[];
  saleReturns: SaleReturn[];
  expenses: Expense[];
  startDate: string;
  endDate: string;
}): RevenueExpensePoint[] {
  const startMs = Date.parse(params.startDate);
  const endMs = Date.parse(params.endDate);
  const daySpan =
    Number.isFinite(startMs) && Number.isFinite(endMs)
      ? Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1)
      : 31;
  const byMonth = daySpan > 35;
  const inRange = (d: string) => d >= params.startDate && d <= params.endDate;

  const map = new Map<string, {revenue: Decimal; expenses: Decimal}>();
  const addRev = (dateStr: string, delta: Decimal) => {
    const key = byMonth ? dateStr.slice(0, 7) : dateStr;
    const row = map.get(key) ?? {revenue: new Decimal(0), expenses: new Decimal(0)};
    row.revenue = row.revenue.plus(delta);
    map.set(key, row);
  };
  const addExp = (dateStr: string, delta: Decimal) => {
    const key = byMonth ? dateStr.slice(0, 7) : dateStr;
    const row = map.get(key) ?? {revenue: new Decimal(0), expenses: new Decimal(0)};
    row.expenses = row.expenses.plus(delta);
    map.set(key, row);
  };

  for (const s of params.sales) {
    if (s.status === 'confirmed' && inRange(s.sale_date)) {
      addRev(s.sale_date, toDecimal(s.subtotal));
    }
  }
  for (const r of params.saleReturns) {
    if (inRange(r.return_date)) {
      addRev(r.return_date, toDecimal(r.subtotal).negated());
    }
  }
  for (const e of params.expenses) {
    if (e.archived_at === null && inRange(e.expense_date)) {
      addExp(e.expense_date, toDecimal(e.amount));
    }
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => ({
      key,
      label: byMonth ? key : key.slice(5), // MM-DD or YYYY-MM
      revenue: Decimal.max(new Decimal(0), val.revenue)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toNumber(),
      expenses: val.expenses.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    }));
}
