import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Filter, Plus, Receipt} from 'lucide-react';
import {formatMoney} from '../../lib/inventoryMath';

export interface DashboardTransactionRow {
  id: string;
  name: string;
  categoryType: 'sale' | 'purchase' | 'expense' | 'payment';
  typeLabel: string;
  date: string;
  time: string;
  amount: number;
  isOutflow?: boolean;
  status: string;
  to: string | null;
}

function getStatusBadgeClasses(status: string): string {
  const norm = status.toLowerCase();
  if (norm === 'paid' || norm === 'received' || norm === 'confirmed') {
    return 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[#0B3B2E] dark:text-[var(--positive)]';
  }
  if (norm === 'cancelled' || norm === 'unpaid' || norm === 'overdue') {
    return 'border border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-[var(--negative)]';
  }
  return 'border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]';
}

export function TransactionsTable({
  rows,
  periodLabel,
  onPeriodPresetChange,
  selectedPeriod,
  currencySymbol = '₹',
  previewMode = false,
}: {
  rows: DashboardTransactionRow[];
  periodLabel: string;
  selectedPeriod?: string;
  onPeriodPresetChange?: (preset: string) => void;
  currencySymbol?: string;
  previewMode?: boolean;
}) {
  const [typeFilter, setTypeFilter] = useState<'all' | 'sale' | 'purchase' | 'expense' | 'payment'>('all');
  const [filterOpen, setFilterOpen] = useState(false);

  const visibleRows =
    typeFilter === 'all' ? rows : rows.filter((r) => r.categoryType === typeFilter);

  return (
    <section
      aria-label="Recent Transactions"
      className="bizora-panel p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--text)]">
            Recent Transactions
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {periodLabel} · {visibleRows.length} {visibleRows.length === 1 ? 'record' : 'records'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onPeriodPresetChange ? (
            <select
              aria-label="Transactions period"
              value={selectedPeriod ?? 'this_month'}
              onChange={(e) => onPeriodPresetChange(e.target.value)}
              className="bizora-input min-h-9 px-3 py-1.5 text-xs font-medium"
            >
              <option value="today">Today</option>
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="this_year">This Year</option>
            </select>
          ) : (
            <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text)]">
              This Month
            </span>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterOpen((prev) => !prev)}
              aria-label="Filter transactions by type"
              aria-expanded={filterOpen}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                typeFilter !== 'all'
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[#0B3B2E] dark:text-[var(--accent)]'
                  : 'bizora-btn-secondary'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {typeFilter === 'all' ? 'Filter' : typeFilter}
              </span>
            </button>

            {filterOpen && (
              <div className="bizora-modal absolute right-0 z-20 mt-1.5 w-40 rounded-xl p-1">
                {(
                  [
                    {value: 'all', label: 'All types'},
                    {value: 'sale', label: 'Sales'},
                    {value: 'purchase', label: 'Purchases'},
                    {value: 'expense', label: 'Expenses'},
                    {value: 'payment', label: 'Payments'},
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setTypeFilter(opt.value);
                      setFilterOpen(false);
                    }}
                    className={`flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                      typeFilter === opt.value
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'text-[var(--text)] hover:bg-[var(--accent-soft)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <div className="bizora-empty-state mt-5 flex flex-col items-center justify-center px-6 py-10 text-center">
          <Receipt className="h-8 w-8 text-[var(--text-muted)]" />
          <p className="mt-3 text-sm font-semibold text-[var(--text)]">
            No transactions in {periodLabel}
          </p>
          <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
            Confirm a sale invoice, record a purchase order, or add an expense to populate your live ledger.
          </p>
          {!previewMode && (
            <Link
              to="/sales/new"
              className="bizora-btn-primary mt-4 inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Record First Sale</span>
            </Link>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="bizora-thin-scroll mt-4 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                  <th className="py-2.5 pr-4 font-medium">Name</th>
                  <th className="py-2.5 pr-4 font-medium">Type</th>
                  <th className="py-2.5 pr-4 font-medium">Date</th>
                  <th className="py-2.5 pr-4 font-medium">Time</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Amount</th>
                  <th className="py-2.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-row)]">
                {visibleRows.map((tx) => (
                  <tr
                    key={tx.id}
                    className="transition-colors hover:bg-[rgba(132,224,26,0.06)]"
                  >
                    <td className="py-3 pr-4 font-semibold text-[var(--text)]">
                      {tx.to && !previewMode ? (
                        <Link to={tx.to} className="hover:text-[#0B3B2E] hover:underline dark:hover:text-[var(--accent)]">
                          {tx.name}
                        </Link>
                      ) : (
                        tx.name
                      )}
                    </td>
                    <td className="py-3 pr-4 text-[var(--text-muted)]">{tx.typeLabel}</td>
                    <td className="py-3 pr-4 font-mono text-[var(--text-muted)] tabular-nums">
                      {tx.date}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[var(--text-muted)] tabular-nums">
                      {tx.time}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums text-[var(--text)]">
                      {tx.isOutflow ? '-' : ''}
                      {formatMoney(tx.amount, currencySymbol)}
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${getStatusBadgeClasses(
                          tx.status
                        )}`}
                      >
                        {tx.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Card List */}
          <div className="mt-4 space-y-2.5 md:hidden">
            {visibleRows.map((tx) => (
              <div
                key={tx.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text)]">
                      {tx.to && !previewMode ? (
                        <Link to={tx.to}>{tx.name}</Link>
                      ) : (
                        tx.name
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {tx.typeLabel}
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[var(--text)]">
                    {tx.isOutflow ? '-' : ''}
                    {formatMoney(tx.amount, currencySymbol)}
                  </p>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="font-mono tabular-nums">
                    {tx.date} · {tx.time}
                  </span>
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${getStatusBadgeClasses(
                      tx.status
                    )}`}
                  >
                    {tx.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
