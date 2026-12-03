/**
 * Bizora Phase 4 Verification Tests
 * Covers: monthly/daily/hourly payroll calculations with attendance pro-ration,
 * expense pre-tax vs cash totals & category share, Profit & Loss COGS snapshot + restocked-only recovery,
 * single-counting of paid payroll via linked salary expense records, Cash Flow separation from accrual P&L,
 * GST summary (output net of returns vs input purchases + expenses), Revenue vs Expenses chart series,
 * and Phase 4 SQL migration idempotency/invariants.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRevenueExpenseSeries,
  computeCashFlowReport,
  computeExpenseBreakdown,
  computeGstSummaryReport,
  computeProfitAndLossReport,
  computeSalaryPreview,
  getDefaultWorkingDaysInMonth,
} from '../src/lib/phase4Math';
import type {
  AttendanceRecord,
  Employee,
  Expense,
  Payment,
  Purchase,
  PurchaseReturn,
  SalaryRecord,
  Sale,
  SaleItem,
  SaleReturn,
  SaleReturnItem,
} from '../src/types/database';

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    employee_code: 'EMP-001',
    full_name: 'Aarav Sharma',
    role_title: 'Store Manager',
    phone: null,
    email: null,
    join_date: '2026-01-01',
    pay_type: 'monthly',
    base_pay_rate: 26000,
    payment_method: 'bank_transfer',
    bank_or_upi_note: null,
    status: 'active',
    archived_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeAttendance(overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    id: 'att-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    employee_id: 'emp-1',
    work_date: '2026-05-02',
    status: 'present',
    hours_worked: 8,
    notes: null,
    marked_by: 'user-1',
    created_at: '2026-05-02T00:00:00.000Z',
    updated_at: '2026-05-02T00:00:00.000Z',
    ...overrides,
  };
}

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'exp-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    expense_date: '2026-05-12',
    category_id: null,
    category_name: 'Rent',
    description: 'Shop monthly rent',
    vendor_name: 'City Plaza',
    amount: 10000,
    tax_amount: 1800,
    total_amount: 11800,
    payment_method: 'bank_transfer',
    payment_status: 'paid',
    reference_no: null,
    is_salary_expense: false,
    salary_record_id: null,
    notes: null,
    archived_at: null,
    created_by: 'user-1',
    created_at: '2026-05-12T10:00:00.000Z',
    updated_at: '2026-05-12T10:00:00.000Z',
    ...overrides,
  };
}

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
    payment_status: 'paid',
    gst_applied: true,
    tax_mode: 'intra_state',
    invoice_discount_type: 'none',
    invoice_discount_value: 0,
    subtotal: 20000,
    discount_total: 0,
    tax_total: 3600,
    cgst_total: 1800,
    sgst_total: 1800,
    igst_total: 0,
    grand_total: 23600,
    amount_paid: 23600,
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

function makeSaleItem(overrides: Partial<SaleItem> = {}): SaleItem {
  return {
    id: 'si-1',
    sale_id: 'sale-1',
    business_id: 'biz-1',
    owner_id: 'user-1',
    item_type: 'product',
    product_id: 'prod-1',
    service_id: null,
    description: 'Widget A',
    unit: 'pcs',
    quantity: 10,
    unit_price: 2000,
    unit_cost: 1200,
    discount_type: 'none',
    discount_value: 0,
    line_discount: 0,
    allocated_invoice_discount: 0,
    tax_rate: 18,
    tax_inclusive: false,
    taxable_amount: 20000,
    tax_amount: 3600,
    cgst_amount: 1800,
    sgst_amount: 1800,
    igst_amount: 0,
    line_total: 23600,
    returned_quantity: 0,
    created_at: '2026-05-10T10:00:00.000Z',
    updated_at: '2026-05-10T10:00:00.000Z',
    ...overrides,
  };
}

test('computeSalaryPreview handles monthly full pay, monthly pro-rata deductions, daily, and hourly pay', () => {
  const monthlyEmp = makeEmployee({id: 'emp-m', pay_type: 'monthly', base_pay_rate: 26000});

  // 1. No attendance logged yet => full base salary + bonus - deductions
  const noAtt = computeSalaryPreview({
    employee: monthlyEmp,
    payMonth: '2026-05',
    workingDays: 26,
    attendanceRecords: [],
    bonusAmount: 1000,
    deductionsAmount: 500,
  });
  assert.equal(noAtt.base_amount, 26000);
  assert.equal(noAtt.payable_days, 26);
  assert.equal(noAtt.net_salary, 26500);

  // 2. Monthly with 1 absent + 1 unpaid_leave + 1 half_day = 2.5 lost days => 23.5/26 * 26000 = 23500
  const monthlyAtt: AttendanceRecord[] = [
    makeAttendance({id: 'a1', employee_id: 'emp-m', work_date: '2026-05-02', status: 'present'}),
    makeAttendance({id: 'a2', employee_id: 'emp-m', work_date: '2026-05-03', status: 'absent'}),
    makeAttendance({id: 'a3', employee_id: 'emp-m', work_date: '2026-05-04', status: 'unpaid_leave'}),
    makeAttendance({id: 'a4', employee_id: 'emp-m', work_date: '2026-05-05', status: 'half_day', hours_worked: 4}),
    makeAttendance({id: 'a5', employee_id: 'emp-m', work_date: '2026-05-06', status: 'paid_leave'}),
  ];
  const proRata = computeSalaryPreview({
    employee: monthlyEmp,
    payMonth: '2026-05',
    workingDays: 26,
    attendanceRecords: monthlyAtt,
    bonusAmount: 0,
    deductionsAmount: 0,
  });
  assert.equal(proRata.payable_days, 23.5);
  assert.equal(proRata.base_amount, 23500);
  assert.equal(proRata.net_salary, 23500);

  // 3. Daily employee: present (1) + paid_leave (1) + half_day (0.5) = 2.5 * 800 = 2000
  const dailyEmp = makeEmployee({id: 'emp-d', pay_type: 'daily', base_pay_rate: 800});
  const dailyRes = computeSalaryPreview({
    employee: dailyEmp,
    payMonth: '2026-05',
    workingDays: 26,
    attendanceRecords: monthlyAtt.map((a) => ({...a, employee_id: 'emp-d'})),
    bonusAmount: 200,
    deductionsAmount: 3000, // clamped to 0 net
  });
  assert.equal(dailyRes.payable_days, 2.5);
  assert.equal(dailyRes.base_amount, 2000);
  assert.equal(dailyRes.net_salary, 0);

  // 4. Hourly employee: sums hours_worked across month * hourly rate
  const hourlyEmp = makeEmployee({id: 'emp-h', pay_type: 'hourly', base_pay_rate: 150.5});
  const hourlyRes = computeSalaryPreview({
    employee: hourlyEmp,
    payMonth: '2026-05',
    workingDays: 26,
    attendanceRecords: [
      makeAttendance({id: 'h1', employee_id: 'emp-h', work_date: '2026-05-02', status: 'present', hours_worked: 8.5}),
      makeAttendance({id: 'h2', employee_id: 'emp-h', work_date: '2026-05-04', status: 'half_day', hours_worked: 4}),
      makeAttendance({id: 'h3', employee_id: 'emp-h', work_date: '2026-06-01', status: 'present', hours_worked: 8}),
    ],
    bonusAmount: 0,
    deductionsAmount: 0,
  });
  assert.equal(hourlyRes.hours_worked, 12.5);
  assert.equal(hourlyRes.base_amount, 1881.25);
  assert.equal(getDefaultWorkingDaysInMonth('2026-05'), 26); // May 2026 has 31 days and 5 Sundays
});

test('computeProfitAndLossReport enforces COGS snapshot, restocked-only COGS recovery, pre-tax expenses, and single-counted payroll', () => {
  const sales: Sale[] = [
    makeSale({id: 's1', subtotal: 20000, tax_total: 3600, grand_total: 23600}),
    // Cancelled and draft sales must be excluded
    makeSale({id: 's2', status: 'cancelled', subtotal: 9999}),
    makeSale({id: 's3', status: 'draft', subtotal: 8888}),
  ];
  const saleItems: SaleItem[] = [
    // 10 pcs @ cost 1200 = 12000 gross COGS
    makeSaleItem({id: 'si1', sale_id: 's1', quantity: 10, unit_cost: 1200}),
    makeSaleItem({id: 'si2', sale_id: 's2', quantity: 5, unit_cost: 500}),
  ];
  const saleReturns: SaleReturn[] = [
    {
      id: 'sr1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      sale_id: 's1',
      return_number: 'SR-001',
      customer_id: 'cust-1',
      customer_name: 'Acme Traders',
      return_date: '2026-05-15',
      subtotal: 4000,
      tax_total: 720,
      refund_total: 4720,
      refund_method: 'cash',
      reason: '1 restocked, 1 damaged',
      created_by: 'user-1',
      created_at: '2026-05-15T10:00:00.000Z',
    },
  ];
  const saleReturnItems: SaleReturnItem[] = [
    // 1 unit restocked => recovers 1200 COGS
    {
      id: 'sri1',
      sale_return_id: 'sr1',
      sale_item_id: 'si1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      item_type: 'product',
      product_id: 'prod-1',
      service_id: null,
      description: 'Widget A',
      quantity: 1,
      unit_price: 2000,
      tax_amount: 360,
      restock_choice: 'restock',
      line_total: 2360,
      created_at: '2026-05-15T10:00:00.000Z',
    },
    // 1 unit damaged => does NOT reduce COGS
    {
      id: 'sri2',
      sale_return_id: 'sr1',
      sale_item_id: 'si1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      item_type: 'product',
      product_id: 'prod-1',
      service_id: null,
      description: 'Widget A',
      quantity: 1,
      unit_price: 2000,
      tax_amount: 360,
      restock_choice: 'damaged',
      line_total: 2360,
      created_at: '2026-05-15T10:00:00.000Z',
    },
  ];

  const expenses: Expense[] = [
    // Rent: pre-tax 5000, tax 900, cash 5900 (P&L must use pre-tax 5000)
    makeExpense({
      id: 'exp-rent',
      category_name: 'Rent',
      amount: 5000,
      tax_amount: 900,
      total_amount: 5900,
    }),
    // Paid salary expense linked 1:1 to paid salary record
    makeExpense({
      id: 'exp-sal',
      category_name: 'Salaries & Wages',
      amount: 3000,
      tax_amount: 0,
      total_amount: 3000,
      is_salary_expense: true,
      salary_record_id: 'sal-paid',
    }),
    // Archived expense must be excluded
    makeExpense({
      id: 'exp-arch',
      amount: 9999,
      total_amount: 9999,
      archived_at: '2026-05-20T00:00:00.000Z',
    }),
  ];

  const salaryRecords: SalaryRecord[] = [
    {
      id: 'sal-paid',
      business_id: 'biz-1',
      owner_id: 'user-1',
      employee_id: 'emp-1',
      employee_name: 'Aarav Sharma',
      pay_month: '2026-05',
      pay_type: 'monthly',
      working_days: 26,
      present_days: 26,
      half_days: 0,
      paid_leave_days: 0,
      unpaid_leave_days: 0,
      absent_days: 0,
      hours_worked: 208,
      base_amount: 3000,
      bonus_amount: 0,
      deductions_amount: 0,
      net_salary: 3000,
      status: 'paid',
      paid_date: '2026-05-25',
      payment_method: 'bank_transfer',
      expense_id: 'exp-sal',
      notes: null,
      created_by: 'user-1',
      created_at: '2026-05-25T00:00:00.000Z',
      updated_at: '2026-05-25T00:00:00.000Z',
    },
    {
      id: 'sal-draft',
      business_id: 'biz-1',
      owner_id: 'user-1',
      employee_id: 'emp-2',
      employee_name: 'Neha Verma',
      pay_month: '2026-05',
      pay_type: 'monthly',
      working_days: 26,
      present_days: 26,
      half_days: 0,
      paid_leave_days: 0,
      unpaid_leave_days: 0,
      absent_days: 0,
      hours_worked: 208,
      base_amount: 4500,
      bonus_amount: 0,
      deductions_amount: 0,
      net_salary: 4500,
      status: 'draft',
      paid_date: null,
      payment_method: 'bank_transfer',
      expense_id: null,
      notes: null,
      created_by: 'user-1',
      created_at: '2026-05-26T00:00:00.000Z',
      updated_at: '2026-05-26T00:00:00.000Z',
    },
  ];

  const pnl = computeProfitAndLossReport({
    sales,
    saleItems,
    saleReturns,
    saleReturnItems,
    expenses,
    salaryRecords,
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });

  assert.equal(pnl.grossSalesExclTax, 20000);
  assert.equal(pnl.saleReturnsExclTax, 4000);
  assert.equal(pnl.netRevenue, 16000);
  assert.equal(pnl.grossCogs, 12000);
  assert.equal(pnl.restockedCogsRecovery, 1200);
  assert.equal(pnl.cogs, 10800);
  assert.equal(pnl.grossProfit, 5200);
  assert.equal(pnl.grossMarginPercent, 32.5);
  // 5000 rent + 3000 paid salary = 8000 (not double counted, draft 4500 excluded)
  assert.equal(pnl.operatingExpenses, 8000);
  assert.equal(pnl.salaryExpenses, 3000);
  assert.equal(pnl.nonSalaryExpenses, 5000);
  assert.equal(pnl.netProfit, -2800);
  assert.equal(pnl.pendingDraftPayroll, 4500);
});

test('computeCashFlowReport separates actual cash movements from unpaid bills & accrual revenue', () => {
  const payments: Payment[] = [
    {
      id: 'p1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      party_type: 'customer',
      party_id: 'cust-1',
      party_name: 'Acme Traders',
      sale_id: 's1',
      purchase_id: null,
      direction: 'received',
      is_refund: false,
      is_advance_or_credit: false,
      amount: 15000,
      payment_date: '2026-05-12',
      method: 'upi',
      reference_no: 'UPI1',
      notes: null,
      created_by: 'user-1',
      created_at: '2026-05-12T10:00:00.000Z',
    },
    {
      id: 'p2',
      business_id: 'biz-1',
      owner_id: 'user-1',
      party_type: 'supplier',
      party_id: 'sup-1',
      party_name: 'Metro Wholesale',
      sale_id: null,
      purchase_id: 'pur-1',
      direction: 'paid',
      is_refund: false,
      is_advance_or_credit: false,
      amount: 6000,
      payment_date: '2026-05-14',
      method: 'bank_transfer',
      reference_no: 'NEFT1',
      notes: null,
      created_by: 'user-1',
      created_at: '2026-05-14T10:00:00.000Z',
    },
    {
      id: 'p3',
      business_id: 'biz-1',
      owner_id: 'user-1',
      party_type: 'customer',
      party_id: 'cust-1',
      party_name: 'Acme Traders',
      sale_id: 's1',
      purchase_id: null,
      direction: 'paid',
      is_refund: true,
      is_advance_or_credit: false,
      amount: 1000,
      payment_date: '2026-05-16',
      method: 'cash',
      reference_no: null,
      notes: null,
      created_by: 'user-1',
      created_at: '2026-05-16T10:00:00.000Z',
    },
  ];
  const expenses: Expense[] = [
    // Paid expense cash outflow includes tax (total_amount)
    makeExpense({
      id: 'e1',
      payment_status: 'paid',
      payment_method: 'cash',
      amount: 2000,
      tax_amount: 360,
      total_amount: 2360,
    }),
    // Paid salary expense
    makeExpense({
      id: 'e2',
      payment_status: 'paid',
      payment_method: 'bank_transfer',
      category_name: 'Salaries & Wages',
      is_salary_expense: true,
      salary_record_id: 'sal-1',
      amount: 4000,
      tax_amount: 0,
      total_amount: 4000,
    }),
    // Unpaid expense must NOT hit cash flow
    makeExpense({
      id: 'e3',
      payment_status: 'unpaid',
      payment_method: 'cash',
      amount: 5000,
      tax_amount: 0,
      total_amount: 5000,
    }),
  ];

  const cf = computeCashFlowReport({
    payments,
    expenses,
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });

  assert.equal(cf.totalInflows, 15000);
  assert.equal(cf.supplierPayments, 6000);
  assert.equal(cf.customerRefundsPaid, 1000);
  assert.equal(cf.paidOperatingExpenses, 6360);
  assert.equal(cf.paidSalariesIncluded, 4000);
  assert.equal(cf.totalOutflows, 13360);
  assert.equal(cf.netCashFlow, 1640);
  const bankRow = cf.byMethod.find((r) => r.method === 'bank_transfer');
  assert.equal(bankRow?.outflows, 10000); // 6000 supplier + 4000 salary
});

test('computeGstSummaryReport, computeExpenseBreakdown, and buildRevenueExpenseSeries behave accurately', () => {
  const sales: Sale[] = [
    makeSale({
      id: 's1',
      sale_date: '2026-05-10',
      subtotal: 10000,
      tax_total: 1800,
      cgst_total: 900,
      sgst_total: 900,
      igst_total: 0,
    }),
  ];
  const saleReturns: SaleReturn[] = [
    {
      id: 'sr1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      sale_id: 's1',
      return_number: 'SR-001',
      customer_id: 'cust-1',
      customer_name: 'Acme',
      return_date: '2026-05-12',
      subtotal: 2000,
      tax_total: 360,
      refund_total: 2360,
      refund_method: 'cash',
      reason: 'Return',
      created_by: 'user-1',
      created_at: '2026-05-12T00:00:00.000Z',
    },
  ];
  const purchases: Purchase[] = [
    {
      id: 'pur-1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      purchase_number: 'PO-001',
      fy_label: '2026-27',
      supplier_id: 'sup-1',
      supplier_name: 'Metro',
      supplier_state_code: '27',
      supplier_gstin: null,
      supplier_invoice_no: null,
      purchase_date: '2026-05-05',
      status: 'received',
      payment_status: 'paid',
      gst_applied: true,
      tax_mode: 'intra_state',
      invoice_discount_type: 'none',
      invoice_discount_value: 0,
      subtotal: 5000,
      discount_total: 0,
      tax_total: 900,
      cgst_total: 450,
      sgst_total: 450,
      igst_total: 0,
      grand_total: 5900,
      amount_paid: 5900,
      credited_refund_total: 0,
      notes: null,
      ordered_at: '2026-05-04T00:00:00.000Z',
      received_at: '2026-05-05T00:00:00.000Z',
      cancelled_at: null,
      created_by: 'user-1',
      created_at: '2026-05-05T00:00:00.000Z',
      updated_at: '2026-05-05T00:00:00.000Z',
    },
  ];
  const purchaseReturns: PurchaseReturn[] = [
    {
      id: 'pr1',
      business_id: 'biz-1',
      owner_id: 'user-1',
      purchase_id: 'pur-1',
      return_number: 'PR-001',
      supplier_id: 'sup-1',
      supplier_name: 'Metro',
      return_date: '2026-05-07',
      subtotal: 1000,
      tax_total: 180,
      refund_total: 1180,
      refund_method: 'cash',
      reason: 'Defect',
      created_by: 'user-1',
      created_at: '2026-05-07T00:00:00.000Z',
    },
  ];
  const expenses: Expense[] = [
    makeExpense({
      id: 'e1',
      expense_date: '2026-05-12',
      category_name: 'Utilities',
      amount: 1000,
      tax_amount: 180,
      total_amount: 1180,
    }),
  ];

  const gst = computeGstSummaryReport({
    sales,
    saleReturns,
    purchases,
    purchaseReturns,
    expenses,
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });
  assert.equal(gst.netOutputGst, 1440); // 1800 - 360
  assert.equal(gst.netInputGst, 900); // 900 - 180 + 180
  assert.equal(gst.netGstPosition, 540);
  assert.equal(gst.taxableSalesTotal, 8000);
  assert.equal(gst.taxablePurchasesTotal, 4000);

  const breakdown = computeExpenseBreakdown({
    expenses,
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });
  assert.equal(breakdown.totalAmountExclTax, 1000);
  assert.equal(breakdown.items[0]?.sharePercent, 100);

  const dailySeries = buildRevenueExpenseSeries({
    sales,
    saleReturns,
    expenses,
    startDate: '2026-05-01',
    endDate: '2026-05-31',
  });
  assert.equal(dailySeries.length, 2); // 05-10 and 05-12
  assert.equal(dailySeries[0]?.revenue, 10000);
  assert.equal(dailySeries[1]?.revenue, 0); // -2000 clamped at 0 on return day
  assert.equal(dailySeries[1]?.expenses, 1000);
});

test('Phase 4 SQL migration 004 defines idempotent tables, constraints, RLS, and pay_salary_record RPC', () => {
  const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/004_phase4_finance_hr.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  for (const tbl of ['employees', 'attendance', 'salary_records', 'expenses']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}`), `Missing ${tbl}`);
    assert.match(
      sql,
      new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY`),
      `Missing RLS on ${tbl}`
    );
  }
  assert.match(sql, /CONSTRAINT expenses_salary_link_check CHECK/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.pay_salary_record/);
});
