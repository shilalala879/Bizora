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
  Receipt,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {useBusiness} from '../contexts/BusinessContext';
import {MONTHS, MODULE_CATALOG, formatCurrencyZero} from '../lib/businessConfig';
import {DATE_PRESETS, getDateRangeForPreset} from '../lib/dateRange';
import {DashboardSkeleton} from '../components/Skeleton';
import type {DateRangePreset} from '../types/database';

export function DashboardPage() {
  const {selectedBusiness, selectedSettings, loading, error, refreshBusinesses} = useBusiness();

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
  const zeroAmount = formatCurrencyZero(symbol);
  const fyMonthName =
    MONTHS.find((m) => m.value === selectedBusiness.financial_year_start_month)?.label ?? 'April';
  const modules = selectedSettings?.enabled_modules;

  const activeModuleLabels = modules
    ? MODULE_CATALOG.filter((m) => Boolean(modules[m.key])).map((m) => m.label)
    : [];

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
          <MetricCard
            title="Revenue"
            value={zeroAmount}
            emptyMessage="No sales recorded yet"
            icon={TrendingUp}
            ctaLabel="Not yet connected (Phase 2)"
          />
          <MetricCard
            title="Expenses"
            value={zeroAmount}
            emptyMessage="No expenses recorded yet"
            icon={Receipt}
            ctaLabel="Not yet connected (Phase 2)"
          />
          <MetricCard
            title="Net profit"
            value={zeroAmount}
            emptyMessage="No transactions in selected period"
            icon={Wallet}
            ctaLabel="Awaiting Phase 2 ledger"
          />
          <MetricCard
            title="Sales count"
            value="0"
            emptyMessage="No sales recorded yet"
            icon={ShoppingBag}
            ctaLabel="Not yet connected (Phase 2)"
          />
          <MetricCard
            title="Outstanding payments"
            value={zeroAmount}
            emptyMessage="No unpaid invoices"
            icon={FileSpreadsheet}
            ctaLabel="Not yet connected (Phase 2)"
          />
        </div>
      </section>

      {/* Module-specific KPI row driven strictly by business_settings.enabled_modules */}
      {(modules?.inventory || modules?.gst_reports) && (
        <section aria-label="Module metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modules?.inventory && (
            <>
              <MetricCard
                title="Inventory value"
                value={zeroAmount}
                emptyMessage="No inventory items added yet"
                icon={Boxes}
                ctaLabel="Inventory module · Phase 2"
              />
              <MetricCard
                title="Low stock alerts"
                value="0"
                emptyMessage="No stock thresholds configured"
                icon={AlertTriangle}
                ctaLabel="Inventory module · Phase 2"
              />
            </>
          )}
          {modules?.gst_reports && (
            <MetricCard
              title="GST tax summary"
              value={zeroAmount}
              emptyMessage={
                selectedBusiness.gst_registered
                  ? 'No taxable invoices recorded yet'
                  : 'GST registration disabled'
              }
              icon={FileSpreadsheet}
              ctaLabel="Tax reports · Phase 2"
            />
          )}
        </section>
      )}

      {/* Charts Grid */}
      <section aria-label="Performance charts" className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Revenue vs expenses
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Period: {dateRange.label}
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Sales & expenses not yet connected
            </span>
          </div>

          <div className="mt-6 flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
            <BarChart3 className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              No cashflow chart data for {dateRange.label}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Once Sales and Expenses are enabled in Phase 2, daily and monthly trends for{' '}
              {selectedBusiness.name} will render here automatically.
            </p>
            <Link
              to="/settings"
              className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span>Review business settings</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Expense breakdown
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              By category · {dateRange.label}
            </p>
          </div>

          <div className="mt-6 flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
            <PieChart className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              No expense categories yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Category totals will appear here when expense entries are recorded.
            </p>
          </div>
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
            <span className="text-xs text-slate-500 dark:text-slate-400">0 entries</span>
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
              <tbody>
                <tr>
                  <td colSpan={5} className="py-10 text-center">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      No sales or expenses recorded yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Transaction ledger modules are scheduled for Phase 2.
                    </p>
                  </td>
                </tr>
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
