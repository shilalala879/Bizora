import {useState} from 'react';
import {Link} from 'react-router-dom';
import {PieChart as PieChartIcon, Plus} from 'lucide-react';
import {Cell, Pie, PieChart, ResponsiveContainer, Tooltip} from 'recharts';
import type {DonutCategoryItem} from '../../lib/dashboardMetrics';
import {formatMoney} from '../../lib/inventoryMath';

export type StatisticRangeKey = 'this_month' | 'last_month' | 'this_year';

export function DonutStatCard({
  range,
  onRangeChange,
  incomeTotal,
  incomeItems,
  expenseTotal,
  expenseItems,
  currencySymbol = '₹',
  previewMode = false,
}: {
  range: StatisticRangeKey;
  onRangeChange?: (next: StatisticRangeKey) => void;
  incomeTotal: number;
  incomeItems: DonutCategoryItem[];
  expenseTotal: number;
  expenseItems: DonutCategoryItem[];
  currencySymbol?: string;
  previewMode?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<'expense' | 'income'>('expense');

  const items = activeTab === 'income' ? incomeItems : expenseItems;
  const total = activeTab === 'income' ? incomeTotal : expenseTotal;

  return (
    <div className="bizora-card bizora-card-hover flex h-full flex-col justify-between p-5 sm:p-6">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-[var(--text)]">
            Statistic
          </h2>

          {onRangeChange ? (
            <select
              aria-label="Statistic timeframe"
              value={range}
              onChange={(e) => onRangeChange(e.target.value as StatisticRangeKey)}
              className="bizora-input min-h-8 px-2.5 py-1 text-xs font-medium"
            >
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="this_year">This Year</option>
            </select>
          ) : (
            <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text)]">
              This Month
            </span>
          )}
        </div>

        {/* Income | Expense tab switch */}
        <div
          role="tablist"
          aria-label="Statistic category type"
          className="mt-4 grid grid-cols-2 border-b border-[var(--border)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'income'}
            onClick={() => setActiveTab('income')}
            className={`border-b-2 pb-2 text-xs font-semibold transition-colors ${
              activeTab === 'income'
                ? 'border-[var(--accent)] text-[var(--text)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            Income
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'expense'}
            onClick={() => setActiveTab('expense')}
            className={`border-b-2 pb-2 text-xs font-semibold transition-colors ${
              activeTab === 'expense'
                ? 'border-[var(--accent)] text-[var(--text)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            Expense
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bizora-empty-state mt-5 flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
          <PieChartIcon className="h-7 w-7 text-[var(--text-muted)]" />
          <p className="mt-2.5 text-sm font-semibold text-[var(--text)]">
            No {activeTab === 'income' ? 'income' : 'expense'} entries yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {activeTab === 'income'
              ? 'Confirm sales invoices to see product & revenue distribution.'
              : 'Log operating expenses to inspect category shares.'}
          </p>
          {!previewMode && (
            <Link
              to={activeTab === 'income' ? '/sales/new' : '/expenses'}
              className="bizora-btn-primary mt-4 inline-flex min-h-8 items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{activeTab === 'income' ? 'Create Sale' : 'Add Expense'}</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
          <div className="relative mx-auto h-[176px] w-full max-w-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={items}
                  dataKey="amount"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={54}
                  outerRadius={76}
                  paddingAngle={2}
                  stroke="none"
                  animationDuration={300}
                >
                  {items.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  content={({active, payload}) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0]?.payload as DonutCategoryItem | undefined;
                    if (!item) return null;
                    return (
                      <div className="rounded-lg border border-[var(--border-strong)] bg-[#082A20]/95 px-2.5 py-1.5 text-xs text-white shadow-md backdrop-blur-md">
                        <p className="font-semibold">{item.name}</p>
                        <p className="font-mono tabular-nums text-[#84E01A]">
                          {formatMoney(item.amount, currencySymbol)} ({item.percent}%)
                        </p>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] font-medium text-[var(--text-muted)]">
                Total
              </span>
              <span className="max-w-[96px] truncate font-display text-sm font-bold text-[var(--text)] tabular-nums">
                {formatMoney(total, currencySymbol)}
              </span>
            </div>
          </div>

          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.name} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="inline-flex min-w-10 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-white"
                    style={{
                      backgroundColor:
                        item.color === '#84E01A' || item.color === '#5EEAD4' ? '#0B3B2E' : item.color,
                    }}
                  >
                    {item.percent}%
                  </span>
                  <span className="truncate font-medium text-[var(--text)]">
                    {item.name}
                  </span>
                </div>
                <span className="shrink-0 font-mono font-semibold text-[var(--text)] tabular-nums">
                  {formatMoney(item.amount, currencySymbol)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
