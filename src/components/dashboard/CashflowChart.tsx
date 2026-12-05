import {useId} from 'react';
import {Link} from 'react-router-dom';
import {BarChart3, Plus} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {formatMoney} from '../../lib/inventoryMath';
import type {MonthlyCashflowPoint} from '../../lib/dashboardMetrics';

function formatCompactYAxis(value: number): string {
  if (value === 0) return '0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 100000) {
    const lakhs = abs / 100000;
    return `${sign}${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)}L`;
  }
  if (abs >= 1000) {
    const k = abs / 1000;
    return `${sign}${Number.isInteger(k) ? k : k.toFixed(1)}K`;
  }
  return `${sign}${abs}`;
}

export function CashflowChart({
  title = 'Cashflow',
  selectedYear,
  onYearChange,
  availableYears,
  points,
  totalBalance,
  hasAnyData,
  currencySymbol = '₹',
  previewMode = false,
}: {
  title?: string;
  selectedYear: number;
  onYearChange?: (year: number) => void;
  availableYears: number[];
  points: MonthlyCashflowPoint[];
  totalBalance: number;
  hasAnyData: boolean;
  currencySymbol?: string;
  previewMode?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const incomeGradId = `bizora-inc-grad-${uid}`;
  const incomeActiveGradId = `bizora-inc-active-${uid}`;
  const expenseGradId = `bizora-exp-grad-${uid}`;

  return (
    <div className="bizora-card bizora-card-hover flex h-full flex-col justify-between p-5 sm:p-6">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--text)]">
            {title}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">Total Balance</p>
          <p className="mt-0.5 font-display text-2xl font-bold tracking-tight text-[var(--text)] tabular-nums">
            {formatMoney(totalBalance, currencySymbol)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-4 text-xs text-[var(--text)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#84E01A]" />
              <span>Income</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px] bg-[#1F4D40]" />
              <span>Expense</span>
            </span>
          </div>

          {onYearChange ? (
            <select
              aria-label="Cashflow year"
              value={selectedYear}
              onChange={(e) => onYearChange(Number(e.target.value))}
              className="bizora-input min-h-9 px-3 py-1.5 text-xs font-medium"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr === new Date().getFullYear() ? 'This Year' : String(yr)}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text)]">
              This Year
            </span>
          )}
        </div>
      </div>

      {/* Chart or Empty State */}
      {!hasAnyData ? (
        <div className="bizora-empty-state mt-6 flex h-[240px] flex-col items-center justify-center px-6 text-center">
          <BarChart3 className="h-8 w-8 text-[var(--text-muted)]" />
          <p className="mt-3 text-sm font-semibold text-[var(--text)]">
            No cashflow recorded in {selectedYear}
          </p>
          <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
            Confirm a sale payment or log a paid expense to track monthly inflows vs outflows.
          </p>
          {!previewMode && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                to="/sales/new"
                className="bizora-btn-primary inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Record Sale</span>
              </Link>
              <Link
                to="/expenses"
                className="bizora-btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#0B3B2E] dark:text-[var(--accent)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Expense</span>
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="bizora-thin-scroll mt-5 overflow-x-auto">
          <div className="h-[250px] min-w-[540px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={points}
                stackOffset="sign"
                margin={{top: 10, right: 12, left: -6, bottom: 0}}
                barGap={0}
              >
                <defs>
                  <linearGradient id={incomeGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#84E01A" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#6DC411" stopOpacity={0.78} />
                  </linearGradient>
                  <linearGradient id={incomeActiveGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#9AF02B" stopOpacity={1} />
                    <stop offset="100%" stopColor="#84E01A" stopOpacity={0.92} />
                  </linearGradient>
                  <linearGradient id={expenseGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1F4D40" stopOpacity={0.92} />
                    <stop offset="100%" stopColor="#0B3B2E" stopOpacity={0.98} />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(159, 184, 174, 0.16)"
                />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  tick={{fill: '#9FB8AE', fontSize: 11}}
                  dy={6}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactYAxis}
                  tick={{fill: '#9FB8AE', fontSize: 11}}
                  width={48}
                />
                <ReferenceLine y={0} stroke="rgba(159, 184, 174, 0.35)" strokeWidth={1} />

                <Tooltip
                  cursor={{fill: 'rgba(132, 224, 26, 0.08)'}}
                  content={({active, payload, label}) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as MonthlyCashflowPoint | undefined;
                    if (!row) return null;
                    return (
                      <div className="rounded-xl border border-[var(--border-strong)] bg-[#082A20]/95 px-3 py-2 text-xs text-white shadow-lg backdrop-blur-md">
                        <p className="font-semibold text-[#84E01A]">{label}</p>
                        <div className="mt-1 space-y-0.5 tabular-nums">
                          <p className="flex items-center justify-between gap-4">
                            <span className="text-[#CFE0D8]">Income</span>
                            <span className="font-mono font-semibold">
                              {formatMoney(row.income, currencySymbol)}
                            </span>
                          </p>
                          <p className="flex items-center justify-between gap-4">
                            <span className="text-[#CFE0D8]">Expense</span>
                            <span className="font-mono font-semibold">
                              {formatMoney(row.expenseAbs, currencySymbol)}
                            </span>
                          </p>
                        </div>
                      </div>
                    );
                  }}
                />

                <Bar
                  dataKey="income"
                  stackId="cashflow"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                  animationDuration={300}
                >
                  {points.map((entry) => (
                    <Cell
                      key={`inc-${entry.month}`}
                      fill={
                        entry.isCurrentMonth
                          ? `url(#${incomeActiveGradId})`
                          : `url(#${incomeGradId})`
                      }
                    />
                  ))}
                </Bar>
                <Bar
                  dataKey="expense"
                  stackId="cashflow"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                  animationDuration={300}
                >
                  {points.map((entry) => (
                    <Cell key={`exp-${entry.month}`} fill={`url(#${expenseGradId})`} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
