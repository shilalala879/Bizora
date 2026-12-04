import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  Calendar,
  FileSpreadsheet,
  PieChart,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase3} from '../contexts/Phase3Context';
import {usePhase4} from '../contexts/Phase4Context';
import {MONTHS, MODULE_CATALOG} from '../lib/businessConfig';
import {DATE_PRESETS, getDateRangeForPreset} from '../lib/dateRange';
import {computeDashboardSalesKpis} from '../lib/financeMath';
import {
  buildRevenueExpenseSeries,
  computeGstSummaryReport,
  computeProfitAndLossReport,
} from '../lib/phase4Math';
import {
  computeTotalInventoryValuation,
  formatMoney,
  formatQuantity,
  getStockStatus,
} from '../lib/inventoryMath';
import {DashboardSkeleton} from '../components/Skeleton';
import {StockStatusBadge} from '../components/StockStatusBadge';
import type {DateRangePreset} from '../types/database';

export function DashboardPage() {
  const {selectedBusiness, selectedSettings, loading, error, refreshBusinesses} = useBusiness();
  const {products, services} = useInventory();
  const {
    sales,
    saleItems,
    saleReturns,
    saleReturnItems,
    purchases,
    purchaseReturns,
    payments,
  } = usePhase3();
  const {expenses, employees, salaryRecords} = usePhase4();

  const [preset, setPreset] = useState<DateRangePreset>('this_month');
  const [customStart, setCustomStart] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });

  const dateRange = useMemo(
    () => getDateRangeForPreset(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-white p-6 dark:border-rose-900/60 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Could not load workspace data
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{error}</p>
            <button
              type="button"
              onClick={() => void refreshBusinesses()}
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!selectedBusiness) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          No active business selected
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Create a business workspace to view your financial overview.
        </p>
        <Link
          to="/onboarding?mode=new"
          className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <span>Create business</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const symbol = selectedBusiness.currency_symbol || '₹';
  const fyMonthName =
    MONTHS.find((m) => m.value === selectedBusiness.financial_year_start_month)?.label ?? 'April';
  const modules = selectedSettings?.enabled_modules;

  const activeProducts = products.filter((p) => p.archived_at === null);
  const activeServicesCount = services.filter((s) => s.archived_at === null).length;
  const activeEmployeesCount = employees.filter(
    (e) => e.archived_at === null && e.status === 'active'
  ).length;
  const inventoryValue = computeTotalInventoryValuation(activeProducts);
  const lowOrOutProducts = activeProducts
    .filter((p) => {
      const st = getStockStatus(p);
      return st === 'low' || st === 'out';
    })
    .sort((a, b) => a.current_stock - b.current_stock);

  const activeModuleLabels = modules
    ? MODULE_CATALOG.filter((m) => Boolean(modules[m.key])).map((m) => m.label)
    : [];

  const kpis = computeDashboardSalesKpis({
    sales,
    saleReturns,
    payments,
    purchases,
    purchaseReturns,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
  });

  const pnl = computeProfitAndLossReport({
    sales,
    saleItems,
    saleReturns,
    saleReturnItems,
    expenses,
    salaryRecords,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
  });

  const gstSummary = computeGstSummaryReport({
    sales,
    saleReturns,
    purchases,
    purchaseReturns,
    expenses,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
  });

  const revExpSeries = buildRevenueExpenseSeries({
    sales,
    saleReturns,
    expenses,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
  });

  const maxChartValue = revExpSeries.reduce(
    (max, pt) => Math.max(max, pt.revenue, pt.expenses),
    0
  );

  type RecentRow = {
    id: string;
    date: string;
    reference: string;
    party: string;
    type: string;
    amount: number;
    to: string | null;
    sortKey: string;
  };

  const recentTransactions: RecentRow[] = [
    ...sales
      .filter(
        (s) =>
          s.status !== 'draft' &&
          s.sale_date >= dateRange.startDate &&
          s.sale_date <= dateRange.endDate
      )
      .map((s) => ({
        id: `sale-${s.id}`,
        date: s.sale_date,
        reference: s.invoice_number ?? 'Sale',
        party: s.customer_name,
        type: s.status === 'cancelled' ? 'Sale (Cancelled)' : 'Sale Invoice',
        amount: s.grand_total,
        to: `/sales/${s.id}`,
        sortKey: s.created_at,
      })),
    ...purchases
      .filter(
        (p) =>
          p.status !== 'draft' &&
          p.purchase_date >= dateRange.startDate &&
          p.purchase_date <= dateRange.endDate
      )
      .map((p) => ({
        id: `purchase-${p.id}`,
        date: p.purchase_date,
        reference: p.purchase_number ?? 'PO',
        party: p.supplier_name,
        type: `Purchase (${p.status.replace('_', ' ')})`,
        amount: p.grand_total,
        to: `/purchases/${p.id}`,
        sortKey: p.created_at,
      })),
    ...payments
      .filter(
        (pay) => pay.payment_date >= dateRange.startDate && pay.payment_date <= dateRange.endDate
      )
      .map((pay) => ({
        id: `pay-${pay.id}`,
        date: pay.payment_date,
        reference: pay.reference_no || pay.method.toUpperCase(),
        party: pay.party_name,
        type: pay.is_refund
          ? pay.party_type === 'customer'
            ? 'Customer Refund'
            : 'Supplier Refund'
          : pay.direction === 'received'
            ? 'Customer Receipt'
            : 'Supplier Payment',
        amount: pay.amount,
        to: pay.sale_id
          ? `/sales/${pay.sale_id}`
          : pay.purchase_id
            ? `/purchases/${pay.purchase_id}`
            : null,
        sortKey: pay.created_at,
      })),
    ...saleReturns
      .filter((r) => r.return_date >= dateRange.startDate && r.return_date <= dateRange.endDate)
      .map((r) => ({
        id: `sr-${r.id}`,
        date: r.return_date,
        reference: r.return_number,
        party: r.customer_name,
        type: 'Sale Return',
        amount: r.refund_total,
        to: `/sales/${r.sale_id}`,
        sortKey: r.created_at,
      })),
    ...purchaseReturns
      .filter((r) => r.return_date >= dateRange.startDate && r.return_date <= dateRange.endDate)
      .map((r) => ({
        id: `pr-${r.id}`,
        date: r.return_date,
        reference: r.return_number,
        party: r.supplier_name,
        type: 'Purchase Return',
        amount: r.refund_total,
        to: `/purchases/${r.purchase_id}`,
        sortKey: r.created_at,
      })),
    ...expenses
      .filter(
        (exp) =>
          exp.archived_at === null &&
          exp.expense_date >= dateRange.startDate &&
          exp.expense_date <= dateRange.endDate
      )
      .map((exp) => ({
        id: `exp-${exp.id}`,
        date: exp.expense_date,
        reference: exp.reference_no || exp.category_name,
        party: exp.vendor_name || (exp.is_salary_expense ? 'Payroll disbursement' : exp.description),
        type: exp.is_salary_expense ? 'Salary Paid' : 'Expense',
        amount: exp.total_amount,
        to: exp.is_salary_expense ? '/staff' : '/expenses',
        sortKey: exp.created_at,
      })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date) || b.sortKey.localeCompare(a.sortKey))
    .slice(0, 12);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Date Filter Bar */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {selectedBusiness.name}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>{selectedBusiness.business_type}</span>
            <span aria-hidden="true">·</span>
            <span>{selectedBusiness.country}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{selectedBusiness.currency}</span>
            <span aria-hidden="true">·</span>
            <span>FY starts {fyMonthName}</span>
            {selectedBusiness.gst_registered && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  {selectedBusiness.gstin ? `GSTIN ${selectedBusiness.gstin}` : 'GST registered'}
                </span>
              </>
            )}
          </div>
          <div className="mt-3">
            <Link
              to="/intelligence"
              className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-gradient-to-r from-[#0f172a] via-indigo-700 to-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:brightness-110 dark:from-indigo-600 dark:to-cyan-600"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ask Bizora Intelligence</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-col items-start gap-2.5 sm:items-end">
          <div
            role="group"
            aria-label="Date range filter"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
          >
            {DATE_PRESETS.map((item) => {
              const active = preset === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setPreset(item.value)}
                  className={`min-h-8 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                <span>From</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                <span>To</span>
                <input
                  type="date"
                  value={customEnd}
                  min={customStart}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Calendar className="h-3.5 w-3.5" />
            <span className="tabular-nums">
              Showing range: {dateRange.label} ({dateRange.startDate} to {dateRange.endDate})
            </span>
          </p>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <section aria-label="Key metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Link to="/sales" className="block transition-colors hover:border-indigo-300">
            <MetricCard
              title="Revenue (Excl. Tax)"
              value={formatMoney(kpis.revenueExclTax, symbol)}
              emptyMessage={
                kpis.salesCount === 0
                  ? 'No confirmed sales in selected period'
                  : `Net of returns across ${kpis.salesCount} ${kpis.salesCount === 1 ? 'invoice' : 'invoices'}`
              }
              icon={TrendingUp}
              ctaLabel="Open Sales →"
            />
          </Link>
          <Link to="/sales" className="block transition-colors hover:border-indigo-300">
            <MetricCard
              title="Cash Collected"
              value={formatMoney(kpis.cashReceived, symbol)}
              emptyMessage="Net customer receipts in selected period"
              icon={Wallet}
              ctaLabel="Distinct from invoiced revenue →"
            />
          </Link>
          <Link to="/customers" className="block transition-colors hover:border-indigo-300">
            <MetricCard
              title="Customer Receivables"
              value={formatMoney(kpis.outstandingReceivables, symbol)}
              emptyMessage={
                kpis.outstandingReceivables === 0
                  ? 'All confirmed invoices settled'
                  : 'Open unpaid balance from customers'
              }
              icon={FileSpreadsheet}
              ctaLabel="View Customers →"
            />
          </Link>
          <Link to="/purchases" className="block transition-colors hover:border-indigo-300">
            <MetricCard
              title="Supplier Payables"
              value={formatMoney(kpis.pendingPayables, symbol)}
              emptyMessage={
                kpis.pendingPayables === 0
                  ? 'No pending supplier bills'
                  : 'Open balance owed to suppliers'
              }
              icon={ShoppingCart}
              ctaLabel="Open Purchases →"
            />
          </Link>
          <Link to="/reports" className="block transition-colors hover:border-indigo-300">
            <MetricCard
              title="Net Profit (Period)"
              value={formatMoney(pnl.netProfit, symbol)}
              emptyMessage={
                pnl.netMarginPercent !== null
                  ? `${pnl.netMarginPercent}% net margin · Expenses ${formatMoney(pnl.operatingExpenses, symbol)}`
                  : `Operating expenses ${formatMoney(pnl.operatingExpenses, symbol)}`
              }
              icon={Receipt}
              ctaLabel="Open P&L & Reports →"
            />
          </Link>
        </div>
      </section>

      {/* Module-specific KPI row driven strictly by business_settings.enabled_modules */}
      {(modules?.inventory ||
        modules?.gst_reports ||
        modules?.services ||
        modules?.expenses ||
        modules?.staff) && (
        <section aria-label="Module metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modules?.inventory && (
            <>
              <Link to="/inventory" className="block transition-colors hover:border-indigo-300">
                <MetricCard
                  title="Inventory value (WAC)"
                  value={formatMoney(inventoryValue, symbol)}
                  emptyMessage={
                    activeProducts.length === 0
                      ? 'No active products added yet'
                      : `${activeProducts.length} active ${activeProducts.length === 1 ? 'SKU' : 'SKUs'} valued at WAC`
                  }
                  icon={Boxes}
                  ctaLabel="View Inventory →"
                />
              </Link>
              <Link to="/inventory" className="block transition-colors hover:border-indigo-300">
                <MetricCard
                  title="Low stock alerts"
                  value={String(lowOrOutProducts.length)}
                  emptyMessage={
                    activeProducts.length === 0
                      ? 'Add products to monitor stock thresholds'
                      : lowOrOutProducts.length === 0
                        ? 'All SKUs above threshold'
                        : `${lowOrOutProducts.length} ${lowOrOutProducts.length === 1 ? 'item needs' : 'items need'} restocking`
                  }
                  icon={AlertTriangle}
                  ctaLabel="Review Low Stock →"
                />
              </Link>
            </>
          )}
          {modules?.expenses && (
            <Link to="/expenses" className="block transition-colors hover:border-indigo-300">
              <MetricCard
                title="Operating Expenses"
                value={formatMoney(pnl.operatingExpenses, symbol)}
                emptyMessage={
                  pnl.expenseEntriesCount === 0
                    ? 'No expenses logged in selected period'
                    : `${pnl.expenseEntriesCount} ${pnl.expenseEntriesCount === 1 ? 'entry' : 'entries'} · Payroll ${formatMoney(pnl.salaryExpenses, symbol)}`
                }
                icon={Receipt}
                ctaLabel="Manage Expenses →"
              />
            </Link>
          )}
          {modules?.staff && (
            <Link to="/staff" className="block transition-colors hover:border-indigo-300">
              <MetricCard
                title="Active Team"
                value={String(activeEmployeesCount)}
                emptyMessage={
                  pnl.pendingDraftPayroll > 0
                    ? `Draft payroll pending: ${formatMoney(pnl.pendingDraftPayroll, symbol)}`
                    : activeEmployeesCount === 0
                      ? 'Add staff members to track attendance & payroll'
                      : 'Active employees on roster'
                }
                icon={UserCheck}
                ctaLabel="Open Staff & Payroll →"
              />
            </Link>
          )}
          {modules?.services && (
            <Link to="/services" className="block transition-colors hover:border-indigo-300">
              <MetricCard
                title="Active services"
                value={String(activeServicesCount)}
                emptyMessage={
                  activeServicesCount === 0
                    ? 'No services configured yet'
                    : 'Services catalog ready for invoicing'
                }
                icon={ShoppingBag}
                ctaLabel="Manage Services →"
              />
            </Link>
          )}
          {modules?.gst_reports && (
            <Link to="/gst-reports" className="block transition-colors hover:border-indigo-300">
              <MetricCard
                title="Net GST Position"
                value={formatMoney(gstSummary.netGstPosition, symbol)}
                emptyMessage={
                  selectedBusiness.gst_registered
                    ? `Output ${formatMoney(gstSummary.netOutputGst, symbol)} · Input ${formatMoney(gstSummary.netInputGst, symbol)}`
                    : 'GST registration disabled in settings'
                }
                icon={FileSpreadsheet}
                ctaLabel="Open GST Summary →"
              />
            </Link>
          )}
        </section>
      )}

      {/* Low Stock Items Section (Live Phase 2) */}
      {modules?.inventory && (
        <section
          aria-label="Low stock items"
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Low stock & out-of-stock items
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Live stock balances compared against each SKU&apos;s threshold.
              </p>
            </div>
            <Link
              to="/inventory"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Open Inventory</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {lowOrOutProducts.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              {activeProducts.length === 0
                ? 'No products created yet. Add products to start tracking stock alerts.'
                : 'Every active product is currently above its low-stock threshold.'}
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {lowOrOutProducts.slice(0, 5).map((p) => {
                const st = getStockStatus(p);
                return (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <Link
                        to={`/products/${p.id}`}
                        className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                      >
                        {p.name}
                      </Link>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {p.product_code} · Threshold {formatQuantity(p.low_stock_threshold)} {p.unit}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          st === 'out'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {formatQuantity(p.current_stock)} {p.unit}
                      </span>
                      <StockStatusBadge status={st} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Charts Grid */}
      <section aria-label="Performance charts" className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Revenue vs operating expenses
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Period: {dateRange.label} · Gross Profit {formatMoney(pnl.grossProfit, symbol)}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" />
                Revenue ({formatMoney(pnl.netRevenue, symbol)})
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
                Expenses ({formatMoney(pnl.operatingExpenses, symbol)})
              </span>
              <Link
                to="/reports"
                className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Full P&amp;L →
              </Link>
            </div>
          </div>

          {revExpSeries.length === 0 ? (
            <div className="mt-6 flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
              <BarChart3 className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                No revenue or operating expenses in {dateRange.label}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Confirm a sale or log an operating expense to compare period revenue against expenses.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link
                  to="/sales/new"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Sale</span>
                </Link>
                <Link
                  to="/expenses"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Record Expense</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-6">
              <div className="flex h-56 items-end gap-2 overflow-x-auto border-b border-slate-200 pb-2 dark:border-slate-800">
                {revExpSeries.slice(-14).map((pt) => {
                  const revPct =
                    maxChartValue > 0 ? Math.max(pt.revenue > 0 ? 4 : 0, (pt.revenue / maxChartValue) * 100) : 0;
                  const expPct =
                    maxChartValue > 0 ? Math.max(pt.expenses > 0 ? 4 : 0, (pt.expenses / maxChartValue) * 100) : 0;
                  return (
                    <div
                      key={pt.key}
                      className="flex min-w-10 flex-1 flex-col items-center gap-1.5"
                      title={`${pt.key}: Revenue ${formatMoney(pt.revenue, symbol)} · Expenses ${formatMoney(pt.expenses, symbol)}`}
                    >
                      <div className="flex h-44 w-full items-end justify-center gap-1 px-1">
                        <div
                          className="w-3 rounded-t bg-indigo-600 transition-all dark:bg-indigo-500"
                          style={{height: `${revPct}%`}}
                        />
                        <div
                          className="w-3 rounded-t bg-rose-500 transition-all dark:bg-rose-400"
                          style={{height: `${expPct}%`}}
                        />
                      </div>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Expense breakdown
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Pre-tax by category · {dateRange.label}
              </p>
            </div>
            <Link
              to="/expenses"
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Manage →
            </Link>
          </div>

          {pnl.expenseBreakdown.length === 0 ? (
            <div className="mt-6 flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
              <PieChart className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                No operating expenses recorded
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Record business expenses or disburse payroll to see category allocation here.
              </p>
              <Link
                to="/expenses"
                className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Expense</span>
              </Link>
            </div>
          ) : (
            <div className="mt-5 space-y-3.5">
              {pnl.expenseBreakdown.slice(0, 6).map((item) => (
                <div key={item.categoryName} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {item.categoryName}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatMoney(item.amount, symbol)}{' '}
                      <span className="text-slate-400">({item.sharePercent}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500"
                      style={{width: `${Math.min(100, Math.max(2, item.sharePercent))}%`}}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recent Transactions & Enabled Modules */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent transactions
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Scoped to {selectedBusiness.name} · {dateRange.label}
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {recentTransactions.length}{' '}
              {recentTransactions.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Date</th>
                  <th className="py-2.5 pr-4 font-medium">Reference</th>
                  <th className="py-2.5 pr-4 font-medium">Party</th>
                  <th className="py-2.5 pr-4 font-medium">Type</th>
                  <th className="py-2.5 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        No transactions in {dateRange.label}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Confirm a sale invoice, place a purchase order, or record a payment to see
                        activity here.
                      </p>
                    </td>
                  </tr>
                ) : (
                  recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-4 font-mono text-slate-500 tabular-nums">
                        {tx.date}
                      </td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {tx.to ? (
                          <Link
                            to={tx.to}
                            className="text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            {tx.reference}
                          </Link>
                        ) : (
                          tx.reference
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-300">{tx.party}</td>
                      <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-400">{tx.type}</td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(tx.amount, symbol)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Workspace configuration
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Active modules saved in business settings ({selectedSettings?.setup_mode ?? 'manual'}{' '}
            setup).
          </p>

          <ul className="mt-4 divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {activeModuleLabels.map((label) => (
              <li
                key={label}
                className="flex items-center justify-between py-2.5 text-slate-700 dark:text-slate-300"
              >
                <span>{label}</span>
                <span className="text-xs text-slate-400 dark:text-slate-500">Enabled</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-col gap-2">
            <Link
              to="/settings"
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Customize modules & settings
            </Link>
            <Link
              to="/onboarding?mode=new"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700"
            >
              Add another business
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

function MetricCard({
  title,
  value,
  emptyMessage,
  icon: Icon,
  ctaLabel,
}: {
  title: string;
  value: string;
  emptyMessage: string;
  icon: typeof TrendingUp;
  ctaLabel: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p>
        <Icon className="h-4 w-4 text-slate-400 dark:text-slate-500" />
      </div>
      <p className="mt-3 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
        {value}
      </p>
      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">{emptyMessage}</p>
      <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">{ctaLabel}</p>
    </div>
  );
}
