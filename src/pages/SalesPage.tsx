import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ReceiptText,
  Search,
  ShoppingBag,
} from 'lucide-react';
import {useBusiness} from '../contexts/BusinessContext';
import {usePhase3} from '../contexts/Phase3Context';
import {computeRemainingBalance, formatMoney} from '../lib/financeMath';
import {SkeletonCard} from '../components/Skeleton';
import type {PaymentStatus, SaleStatus} from '../types/database';

const PAGE_SIZE = 20;

export function SalesPage() {
  const {selectedBusiness} = useBusiness();
  const {sales, loading} = usePhase3();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SaleStatus | 'all'>('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | 'all'>('all');
  const [page, setPage] = useState(1);

  const sym = selectedBusiness?.currency_symbol ?? '₹';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (paymentFilter !== 'all' && s.payment_status !== paymentFilter) return false;
      if (!q) return true;
      return (
        (s.invoice_number ?? 'draft').toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        s.sale_date.includes(q)
      );
    });
  }, [sales, search, statusFilter, paymentFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const summary = useMemo(() => {
    const confirmed = sales.filter((s) => s.status === 'confirmed');
    const invoicedTotal = confirmed.reduce((acc, s) => acc + s.grand_total, 0);
    const dueTotal = confirmed.reduce(
      (acc, s) =>
        acc + computeRemainingBalance(s.grand_total, s.amount_paid, s.credited_refund_total),
      0
    );
    const drafts = sales.filter((s) => s.status === 'draft').length;
    return {confirmedCount: confirmed.length, invoicedTotal, dueTotal, drafts};
  }, [sales]);

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Sales & Invoices
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Create draft sales, issue sequential invoices, collect payments, and handle returns.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/purchases"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ShoppingBag className="h-4 w-4" />
            Purchases
          </Link>
          <Link
            to="/sales/new"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Sale
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Confirmed Sales</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.confirmedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Invoiced Total (Incl. Tax)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(summary.invoicedTotal, sym)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Balance Due</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatMoney(summary.dueTotal, sym)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Drafts</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-700 dark:text-slate-300">
            {summary.drafts}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by invoice #, customer name, or YYYY-MM-DD…"
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as SaleStatus | 'all');
              setPage(1);
            }}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="confirmed">Confirmed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value as PaymentStatus | 'all');
              setPage(1);
            }}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All Payment States</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
          </select>
        </div>
      </div>

      {/* Table / Empty state */}
      {paged.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <ReceiptText className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            No sales found
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {search || statusFilter !== 'all' || paymentFilter !== 'all'
              ? 'Try clearing or adjusting your filters.'
              : 'Create your first sale or invoice to record revenue and deduct inventory.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((s) => {
                  const due =
                    s.status === 'confirmed'
                      ? computeRemainingBalance(
                          s.grand_total,
                          s.amount_paid,
                          s.credited_refund_total
                        )
                      : 0;
                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs">
                        <Link
                          to={`/sales/${s.id}`}
                          className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {s.invoice_number ?? 'DRAFT'}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        {s.sale_date}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-900 dark:text-slate-100">
                        {s.customer_id ? (
                          <Link
                            to={`/customers/${s.customer_id}`}
                            className="hover:text-indigo-600 hover:underline dark:hover:text-indigo-400"
                          >
                            {s.customer_name}
                          </Link>
                        ) : (
                          s.customer_name
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                            s.status === 'confirmed'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : s.status === 'cancelled'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs uppercase text-slate-600 dark:text-slate-300">
                        {s.payment_status}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(s.grand_total, sym)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        {formatMoney(due, sym)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
            {paged.map((s) => {
              const due =
                s.status === 'confirmed'
                  ? computeRemainingBalance(
                      s.grand_total,
                      s.amount_paid,
                      s.credited_refund_total
                    )
                  : 0;
              return (
                <Link key={s.id} to={`/sales/${s.id}`} className="block space-y-1.5 p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {s.invoice_number ?? 'DRAFT'}
                    </span>
                    <span className="text-[11px] uppercase text-slate-500">{s.status}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {s.customer_name}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(s.grand_total, sym)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{s.sale_date}</span>
                    <span>Due: {formatMoney(due, sym)}</span>
                  </div>
                </Link>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
              <span>
                Page {currentPage} of {totalPages} ({filtered.length} sales)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
