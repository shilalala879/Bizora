import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  PackageCheck,
  Plus,
  ReceiptText,
  Search,
} from 'lucide-react';
import {useBusiness} from '../contexts/BusinessContext';
import {usePhase3} from '../contexts/Phase3Context';
import {computeRemainingBalance, formatMoney} from '../lib/financeMath';
import {SkeletonCard} from '../components/Skeleton';
import type {PaymentStatus, PurchaseStatus} from '../types/database';

const PAGE_SIZE = 20;

export function PurchasesPage() {
  const {selectedBusiness} = useBusiness();
  const {purchases, loading} = usePhase3();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PurchaseStatus | 'all'>('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | 'all'>('all');
  const [page, setPage] = useState(1);

  const sym = selectedBusiness?.currency_symbol ?? '₹';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (paymentFilter !== 'all' && p.payment_status !== paymentFilter) return false;
      if (!q) return true;
      return (
        (p.purchase_number ?? 'draft').toLowerCase().includes(q) ||
        p.supplier_name.toLowerCase().includes(q) ||
        (p.supplier_invoice_no ?? '').toLowerCase().includes(q) ||
        p.purchase_date.includes(q)
      );
    });
  }, [purchases, search, statusFilter, paymentFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const summary = useMemo(() => {
    const active = purchases.filter(
      (p) =>
        p.status === 'ordered' ||
        p.status === 'partially_received' ||
        p.status === 'received'
    );
    const totalBilled = active.reduce((acc, p) => acc + p.grand_total, 0);
    const pendingPayable = active.reduce(
      (acc, p) =>
        acc + computeRemainingBalance(p.grand_total, p.amount_paid, p.credited_refund_total),
      0
    );
    const awaitingReceipt = purchases.filter(
      (p) => p.status === 'ordered' || p.status === 'partially_received'
    ).length;
    return {activeCount: active.length, totalBilled, pendingPayable, awaitingReceipt};
  }, [purchases]);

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
            Purchases & Stock Receipts
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Create purchase orders, receive partial or full stock (updates WAC & inventory), and
            track supplier bills.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/sales"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ReceiptText className="h-4 w-4" />
            Sales
          </Link>
          <Link
            to="/purchases/new"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Purchase
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Purchase Orders
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.activeCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Purchased (Inventory Asset)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(summary.totalBilled, sym)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending Payable
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {formatMoney(summary.pendingPayable, sym)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Awaiting Stock Receipt
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
            {summary.awaitingReceipt}
          </p>
        </div>
      </div>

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
            placeholder="Search by PO #, supplier, or supplier invoice #…"
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as PurchaseStatus | 'all');
              setPage(1);
            }}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="ordered">Ordered</option>
            <option value="partially_received">Partially Received</option>
            <option value="received">Received</option>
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

      {paged.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <PackageCheck className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            No purchases found
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Create a purchase order to receive stock from suppliers and update product WAC.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">PO #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((p) => {
                  const due =
                    p.status === 'ordered' ||
                    p.status === 'partially_received' ||
                    p.status === 'received'
                      ? computeRemainingBalance(
                          p.grand_total,
                          p.amount_paid,
                          p.credited_refund_total
                        )
                      : 0;
                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs">
                        <Link
                          to={`/purchases/${p.id}`}
                          className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {p.purchase_number ?? 'DRAFT'}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        {p.purchase_date}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-900 dark:text-slate-100">
                        <Link
                          to={`/suppliers/${p.supplier_id}`}
                          className="hover:text-indigo-600 hover:underline dark:hover:text-indigo-400"
                        >
                          {p.supplier_name}
                        </Link>
                        {p.supplier_invoice_no && (
                          <span className="block font-mono text-[11px] text-slate-400">
                            Bill: {p.supplier_invoice_no}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                            p.status === 'received'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : p.status === 'partially_received'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                : p.status === 'ordered'
                                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                  : p.status === 'cancelled'
                                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {p.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs uppercase text-slate-600 dark:text-slate-300">
                        {p.payment_status}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(p.grand_total, sym)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                        {formatMoney(due, sym)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
            {paged.map((p) => {
              const due =
                p.status === 'ordered' ||
                p.status === 'partially_received' ||
                p.status === 'received'
                  ? computeRemainingBalance(
                      p.grand_total,
                      p.amount_paid,
                      p.credited_refund_total
                    )
                  : 0;
              return (
                <Link key={p.id} to={`/purchases/${p.id}`} className="block space-y-1.5 p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {p.purchase_number ?? 'DRAFT'}
                    </span>
                    <span className="text-[11px] uppercase text-slate-500">
                      {p.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {p.supplier_name}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(p.grand_total, sym)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{p.purchase_date}</span>
                    <span>Due: {formatMoney(due, sym)}</span>
                  </div>
                </Link>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
              <span>
                Page {currentPage} of {totalPages} ({filtered.length} purchases)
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
