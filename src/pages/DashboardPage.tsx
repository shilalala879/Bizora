import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Plus,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase3} from '../contexts/Phase3Context';
import {usePhase4} from '../contexts/Phase4Context';
import {MONTHS} from '../lib/businessConfig';
import {getDateRangeForPreset} from '../lib/dateRange';
import {computeDashboardSalesKpis} from '../lib/financeMath';
import {computeProfitAndLossReport} from '../lib/phase4Math';
import {
  computeTotalInventoryValuation,
  formatMoney,
  formatQuantity,
  getStockStatus,
} from '../lib/inventoryMath';
import {
  DONUT_PALETTE,
  buildIncomeBreakdown,
  buildMonthlyCashflowSeries,
  computeBusinessHealthScore,
  computeOverallCashBalance,
  computePercentDelta,
  computePreviousMonthWindow,
  type DonutCategoryItem,
} from '../lib/dashboardMetrics';
import {DashboardSkeleton} from '../components/Skeleton';
import {StockStatusBadge} from '../components/StockStatusBadge';
import {BalanceCard} from '../components/dashboard/BalanceCard';
import {MetricCard} from '../components/dashboard/MetricCard';
import {CashflowChart} from '../components/dashboard/CashflowChart';
import {DonutStatCard, type StatisticRangeKey} from '../components/dashboard/DonutStatCard';
import {QuickActions} from '../components/dashboard/QuickActions';
import {InsightCard} from '../components/dashboard/InsightCard';
import {HealthScore} from '../components/dashboard/HealthScore';
import {
  TransactionsTable,
  type DashboardTransactionRow,
} from '../components/dashboard/TransactionsTable';
import type {DateRangePreset} from '../types/database';

function formatTimeIST(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (!Number.isFinite(parsed.getTime())) return '—';
  return parsed.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function DashboardPage() {
  const {selectedBusiness, selectedSettings, loading, error, refreshBusinesses} = useBusiness();
  const {products} = useInventory();
  const {
    sales,
    saleItems,
    saleReturns,
    saleReturnItems,
    purchases,
    purchaseReturns,
    payments,
  } = usePhase3();
  const {expenses, salaryRecords} = usePhase4();

  const currentYear = new Date().getFullYear();
  const [cashflowYear, setCashflowYear] = useState<number>(currentYear);
  const [statRange, setStatRange] = useState<StatisticRangeKey>('this_month');
  const [txPreset, setTxPreset] = useState<DateRangePreset>('this_month');

  const thisMonthRange = useMemo(() => getDateRangeForPreset('this_month'), []);
  const prevMonthRange = useMemo(() => computePreviousMonthWindow(), []);
  const statDateRange = useMemo(() => getDateRangeForPreset(statRange), [statRange]);
  const txRange = useMemo(() => getDateRangeForPreset(txPreset), [txPreset]);

  const cashflowSeries = useMemo(
    () =>
      buildMonthlyCashflowSeries({
        year: cashflowYear,
        payments,
        expenses,
        sales,
      }),
    [cashflowYear, payments, expenses, sales]
  );

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="bizora-card mx-auto max-w-xl border border-rose-500/35 p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--negative)]" />
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text)]">
              Could not load workspace data
            </h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">{error}</p>
            <button
              type="button"
              onClick={() => void refreshBusinesses()}
              className="bizora-btn-primary mt-4 inline-flex min-h-10 items-center gap-2 px-4 py-2 text-xs"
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
      <div className="bizora-card mx-auto max-w-xl p-8 text-center">
        <h2 className="font-display text-lg font-semibold text-[var(--text)]">
          No active business selected
        </h2>
        <p className="mt-1.5 text-sm text-[var(--text-muted)]">
          Create a business workspace to view your financial overview.
        </p>
        <Link
          to="/onboarding?mode=new"
          className="bizora-btn-primary mt-5 inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm"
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
  const inventoryValue = computeTotalInventoryValuation(activeProducts);
  const lowOrOutProducts = activeProducts
    .filter((p) => {
      const st = getStockStatus(p);
      return st === 'low' || st === 'out';
    })
    .sort((a, b) => a.current_stock - b.current_stock);
  const outOfStockCount = lowOrOutProducts.filter((p) => getStockStatus(p) === 'out').length;
  const lowStockCount = lowOrOutProducts.length - outOfStockCount;

  const confirmedSalesCount = sales.filter((s) => s.status === 'confirmed').length;
  const overallCashBalance = computeOverallCashBalance({payments, expenses});

  const currentMonthKpis = computeDashboardSalesKpis({
    sales,
    saleReturns,
    payments,
    purchases,
    purchaseReturns,
    startDate: thisMonthRange.startDate,
    endDate: thisMonthRange.endDate,
  });

  const currentMonthPnl = computeProfitAndLossReport({
    sales,
    saleItems,
    saleReturns,
    saleReturnItems,
    expenses,
    salaryRecords,
    startDate: thisMonthRange.startDate,
    endDate: thisMonthRange.endDate,
  });

  const prevMonthPnl = computeProfitAndLossReport({
    sales,
    saleItems,
    saleReturns,
    saleReturnItems,
    expenses,
    salaryRecords,
    startDate: prevMonthRange.startDate,
    endDate: prevMonthRange.endDate,
  });

  const revDelta = computePercentDelta(currentMonthPnl.netRevenue, prevMonthPnl.netRevenue);
  const expDelta = computePercentDelta(
    currentMonthPnl.operatingExpenses,
    prevMonthPnl.operatingExpenses
  );
  const profitDelta = computePercentDelta(currentMonthPnl.netProfit, prevMonthPnl.netProfit);

  // Statistic Donut Breakdown (Income & Expense)
  const statPnl = computeProfitAndLossReport({
    sales,
    saleItems,
    saleReturns,
    saleReturnItems,
    expenses,
    salaryRecords,
    startDate: statDateRange.startDate,
    endDate: statDateRange.endDate,
  });

  const incomeBreakdown = buildIncomeBreakdown({
    sales,
    saleItems,
    startDate: statDateRange.startDate,
    endDate: statDateRange.endDate,
  });

  const expenseDonutItems: DonutCategoryItem[] = (() => {
    const raw = statPnl.expenseBreakdown;
    if (raw.length === 0) return [];
    const top = raw.slice(0, 5).map((item, idx) => ({
      name: item.categoryName,
      amount: item.amount,
      percent: item.sharePercent,
      color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
    }));
    const rest = raw.slice(5);
    if (rest.length > 0) {
      const restAmt = rest.reduce((acc, i) => acc + i.amount, 0);
      const restPct = Number(rest.reduce((acc, i) => acc + i.sharePercent, 0).toFixed(1));
      top.push({
        name: 'Other expenses',
        amount: restAmt,
        percent: restPct,
        color: DONUT_PALETTE[5],
      });
    }
    return top;
  })();

  const healthAssessment = computeBusinessHealthScore({
    products,
    sales,
    saleItems,
    saleReturns,
    saleReturnItems,
    purchases,
    purchaseReturns,
    expenses,
    salaryRecords,
    startDate: thisMonthRange.startDate,
    endDate: thisMonthRange.endDate,
  });

  // Recent transactions normalized for TransactionsTable
  const recentTransactions: (DashboardTransactionRow & {sortKey: string})[] = [
    ...sales
      .filter(
        (s) =>
          s.status !== 'draft' &&
          s.sale_date >= txRange.startDate &&
          s.sale_date <= txRange.endDate
      )
      .map((s) => ({
        id: `sale-${s.id}`,
        name: s.customer_name || s.invoice_number || 'Sale Invoice',
        categoryType: 'sale' as const,
        typeLabel: s.invoice_number ? `Sale · ${s.invoice_number}` : 'Sale Invoice',
        date: s.sale_date,
        time: formatTimeIST(s.created_at),
        amount: s.grand_total,
        isOutflow: false,
        status: s.status === 'cancelled' ? 'cancelled' : s.payment_status,
        to: `/sales/${s.id}`,
        sortKey: s.created_at,
      })),
    ...purchases
      .filter(
        (p) =>
          p.status !== 'draft' &&
          p.purchase_date >= txRange.startDate &&
          p.purchase_date <= txRange.endDate
      )
      .map((p) => ({
        id: `purchase-${p.id}`,
        name: p.supplier_name || p.purchase_number || 'Purchase Order',
        categoryType: 'purchase' as const,
        typeLabel: p.purchase_number ? `Purchase · ${p.purchase_number}` : 'Purchase Order',
        date: p.purchase_date,
        time: formatTimeIST(p.created_at),
        amount: p.grand_total,
        isOutflow: true,
        status: p.payment_status,
        to: `/purchases/${p.id}`,
        sortKey: p.created_at,
      })),
    ...payments
      .filter((pay) => pay.payment_date >= txRange.startDate && pay.payment_date <= txRange.endDate)
      .map((pay) => ({
        id: `pay-${pay.id}`,
        name: pay.party_name || pay.reference_no || 'Payment',
        categoryType: 'payment' as const,
        typeLabel: pay.is_refund
          ? pay.party_type === 'customer'
            ? 'Customer Refund'
            : 'Supplier Refund'
          : pay.direction === 'received'
            ? `Receipt · ${pay.method.toUpperCase()}`
            : `Payout · ${pay.method.toUpperCase()}`,
        date: pay.payment_date,
        time: formatTimeIST(pay.created_at),
        amount: pay.amount,
        isOutflow: pay.direction !== 'received',
        status: pay.direction === 'received' ? 'received' : 'paid',
        to: pay.sale_id
          ? `/sales/${pay.sale_id}`
          : pay.purchase_id
            ? `/purchases/${pay.purchase_id}`
            : null,
        sortKey: pay.created_at,
      })),
    ...expenses
      .filter(
        (exp) =>
          exp.archived_at === null &&
          exp.expense_date >= txRange.startDate &&
          exp.expense_date <= txRange.endDate
      )
      .map((exp) => ({
        id: `exp-${exp.id}`,
        name: exp.vendor_name || (exp.is_salary_expense ? 'Payroll disbursement' : exp.description),
        categoryType: 'expense' as const,
        typeLabel: exp.is_salary_expense ? 'Salary Paid' : exp.category_name,
        date: exp.expense_date,
        time: formatTimeIST(exp.created_at),
        amount: exp.total_amount,
        isOutflow: true,
        status: exp.payment_status,
        to: exp.is_salary_expense ? '/staff' : '/expenses',
        sortKey: exp.created_at,
      })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date) || b.sortKey.localeCompare(a.sortKey))
    .slice(0, 15);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Row 1: Hero Balance Card + 3 Live KPI Cards */}
      <section aria-label="Key metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BalanceCard
          businessName={selectedBusiness.name}
          cashBalance={overallCashBalance}
          inventoryValuation={inventoryValue}
          currencySymbol={symbol}
          financialYearLabel={`FY starts ${fyMonthName}`}
          invoiceCount={confirmedSalesCount}
        />

        <Link to="/sales" className="block">
          <MetricCard
            title="Total Revenue"
            value={formatMoney(currentMonthPnl.netRevenue, symbol)}
            changePercent={revDelta}
            comparisonText={
              prevMonthPnl.netRevenue > 0
                ? `Last month ${formatMoney(prevMonthPnl.netRevenue, symbol)}`
                : `This month · ${currentMonthKpis.salesCount} ${currentMonthKpis.salesCount === 1 ? 'invoice' : 'invoices'}`
            }
            icon={TrendingUp}
          />
        </Link>

        <Link to="/expenses" className="block">
          <MetricCard
            title="Total Expenses"
            value={formatMoney(currentMonthPnl.operatingExpenses, symbol)}
            changePercent={expDelta}
            invertTrendColor
            comparisonText={
              prevMonthPnl.operatingExpenses > 0
                ? `Last month ${formatMoney(prevMonthPnl.operatingExpenses, symbol)}`
                : `This month · ${currentMonthPnl.expenseEntriesCount} ${currentMonthPnl.expenseEntriesCount === 1 ? 'entry' : 'entries'}`
            }
            icon={Receipt}
          />
        </Link>

        <Link to="/reports" className="block">
          <MetricCard
            title="Net Profit"
            value={formatMoney(currentMonthPnl.netProfit, symbol)}
            changePercent={profitDelta}
            comparisonText={
              prevMonthPnl.netProfit !== 0
                ? `Last month ${formatMoney(prevMonthPnl.netProfit, symbol)}`
                : currentMonthPnl.netMarginPercent !== null
                  ? `${currentMonthPnl.netMarginPercent}% net margin this month`
                  : 'This month net result'
            }
            icon={Wallet}
          />
        </Link>
      </section>

      {/* Row 2: 12-Month Bidirectional Cashflow Chart + Income/Expense Donut */}
      <section aria-label="Cashflow and category statistics" className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <CashflowChart
            selectedYear={cashflowYear}
            onYearChange={setCashflowYear}
            availableYears={[currentYear, currentYear - 1]}
            points={cashflowSeries.points}
            totalBalance={cashflowSeries.totalBalance}
            hasAnyData={cashflowSeries.hasAnyData}
            currencySymbol={symbol}
          />
        </div>

        <div>
          <DonutStatCard
            range={statRange}
            onRangeChange={setStatRange}
            incomeTotal={incomeBreakdown.total}
            incomeItems={incomeBreakdown.items}
            expenseTotal={statPnl.operatingExpenses}
            expenseItems={expenseDonutItems}
            currencySymbol={symbol}
          />
        </div>
      </section>

      {/* Quick Action Centre */}
      <QuickActions />

      {/* Bento Intelligence & Operations Row */}
      <section aria-label="Operational alerts and intelligence" className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Low Stock Card */}
        <div className="bizora-card bizora-card-hover flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-[#0B3B2E] dark:text-[var(--accent)]">
                  <Boxes className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="font-display text-sm font-semibold text-[var(--text)]">
                    Low Stock Alerts
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {modules?.inventory === false
                      ? 'Inventory module disabled'
                      : `${lowOrOutProducts.length} ${lowOrOutProducts.length === 1 ? 'item needs' : 'items need'} attention`}
                  </p>
                </div>
              </div>
              <Link
                to="/inventory"
                className="text-xs font-semibold text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
              >
                Inventory →
              </Link>
            </div>

            {activeProducts.length === 0 ? (
              <div className="bizora-empty-state mt-4 p-4 text-center">
                <p className="text-xs font-medium text-[var(--text)]">
                  No products tracked yet
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Add SKUs with low-stock thresholds to monitor live inventory health.
                </p>
                <Link
                  to="/products"
                  className="bizora-btn-primary mt-3 inline-flex min-h-8 items-center gap-1 px-3 py-1 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Product</span>
                </Link>
              </div>
            ) : lowOrOutProducts.length === 0 ? (
              <div className="mt-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-xs text-[#0B3B2E] dark:text-[var(--accent)]">
                All {activeProducts.length} active {activeProducts.length === 1 ? 'SKU is' : 'SKUs are'} stocked above threshold.
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-[var(--divider-row)]">
                {lowOrOutProducts.slice(0, 4).map((p) => {
                  const st = getStockStatus(p);
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0">
                        <Link
                          to={`/products/${p.id}`}
                          className="block truncate font-semibold text-[var(--text)] hover:text-[#0B3B2E] hover:underline dark:hover:text-[var(--accent)]"
                        >
                          {p.name}
                        </Link>
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">
                          {p.product_code} · Min {formatQuantity(p.low_stock_threshold)} {p.unit}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            st === 'out' ? 'text-[var(--negative)]' : 'text-[var(--warning)]'
                          }`}
                        >
                          {formatQuantity(p.current_stock)} {p.unit}
                        </span>
                        <StockStatusBadge status={st} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3 text-[11px] text-[var(--text-muted)]">
            <span>{activeProducts.length} active SKUs</span>
            <span className="font-mono tabular-nums">
              WAC {formatMoney(inventoryValue, symbol)}
            </span>
          </div>
        </div>

        <InsightCard
          businessName={selectedBusiness.name}
          currencySymbol={symbol}
          netRevenue={currentMonthPnl.netRevenue}
          operatingExpenses={currentMonthPnl.operatingExpenses}
          lowStockCount={lowStockCount}
          outOfStockCount={outOfStockCount}
          outstandingReceivables={currentMonthKpis.outstandingReceivables}
          confirmedSalesCount={currentMonthKpis.salesCount}
        />

        <HealthScore assessment={healthAssessment} />
      </section>

      {/* Row 3: Full-Width Recent Transactions Table */}
      <TransactionsTable
        rows={recentTransactions}
        periodLabel={txRange.label}
        selectedPeriod={txPreset}
        onPeriodPresetChange={(next) => setTxPreset(next as DateRangePreset)}
        currencySymbol={symbol}
      />
    </div>
  );
}
