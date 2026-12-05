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
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Purchases & Stock Receipts
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Create purchase orders, receive partial or full stock (updates WAC & inventory), and
            track supplier bills.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/sales"
            className="bizora-btn-secondary inline-flex min-h-10 items-center justify-center gap-2 px-4 py-2 text-sm font-medium"
          >
            <ReceiptText className="h-4 w-4" />
            Sales
          </Link>
          <Link
            to="/purchases/new"
            className="bizora-btn-primary inline-flex min-h-10 items-center justify-center gap-2 px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" />
            New Purchase
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="bizora-card p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Active Purchase Orders
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
            {summary.activeCount}
          </p>
        </div>
        <div className="bizora-card p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Total Purchased (Inventory Asset)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
            {formatMoney(summary.totalBilled, sym)}
          </p>
        </div>
        <div className="bizora-card p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Pending Payable
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--negative)]">
            {formatMoney(summary.pendingPayable, sym)}
          </p>
        </div>
        <div className="bizora-card p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Awaiting Stock Receipt
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0B3B2E] dark:text-[var(--accent)]">
            {summary.awaitingReceipt}
          </p>
        </div>
      </div>

      <div className="bizora-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-faint)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by PO #, supplier, or supplier invoice #…"
            className="bizora-input min-h-10 w-full py-2 pr-3 pl-9 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as PurchaseStatus | 'all');
              setPage(1);
            }}
            className="bizora-input min-h-10 px-3 py-2 text-sm"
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
            className="bizora-input min-h-10 px-3 py-2 text-sm"
          >
            <option value="all">All Payment States</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
          </select>
        </div>
      </div>

      {paged.length === 0 ? (
        <div className="bizora-empty-state px-6 py-14 text-center">
          <PackageCheck className="mx-auto h-10 w-10 text-[var(--text-faint)]" />
          <h3 className="mt-3 text-base font-semibold text-[var(--text)]">
            No purchases found
          </h3>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Create a purchase order to receive stock from suppliers and update product WAC.
          </p>
        </div>
      ) : (
        <div className="bizora-panel overflow-hidden">
          <div className="bizora-thin-scroll hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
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
              <tbody className="divide-y divide-[var(--divider-row)]">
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
                      className="transition-colors hover:bg-[var(--accent-soft)]"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs">
                        <Link
                          to={`/purchases/${p.id}`}
                          className="font-semibold text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
                        >
                          {p.purchase_number ?? 'DRAFT'}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--text-soft)]">
                        {p.purchase_date}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-[var(--text)]">
                        <Link
                          to={`/suppliers/${p.supplier_id}`}
                          className="hover:text-[#0B3B2E] hover:underline dark:hover:text-[var(--accent)]"
                        >
                          {p.supplier_name}
                        </Link>
                        {p.supplier_invoice_no && (
                          <span className="block font-mono text-[11px] text-[var(--text-faint)]">
                            Bill: {p.supplier_invoice_no}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                            p.status === 'received'
                              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[#0B3B2E] dark:text-[var(--accent)]'
                              : p.status === 'partially_received'
                                ? 'border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-[#FFD266]'
                                : p.status === 'ordered'
                                  ? 'border-teal-500/35 bg-teal-500/15 text-[#0F766E] dark:text-[#5EEAD4]'
                                  : p.status === 'cancelled'
                                    ? 'border-rose-500/35 bg-rose-500/15 text-[var(--negative)]'
                                    : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {p.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs uppercase text-[var(--text-soft)]">
                        {p.payment_status}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-[var(--text)]">
                        {formatMoney(p.grand_total, sym)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[var(--negative)]">
                        {formatMoney(due, sym)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-[var(--divider-row)] md:hidden">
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
                <Link key={p.id} to={`/purchases/${p.id}`} className="block space-y-1.5 p-4 transition-colors hover:bg-[var(--accent-soft)]">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[#0B3B2E] dark:text-[var(--accent)]">
                      {p.purchase_number ?? 'DRAFT'}
                    </span>
                    <span className="text-[11px] uppercase text-[var(--text-muted)]">
                      {p.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[var(--text)]">
                      {p.supplier_name}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--text)]">
                      {formatMoney(p.grand_total, sym)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>{p.purchase_date}</span>
                    <span>Due: {formatMoney(due, sym)}</span>
                  </div>
                </Link>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3 text-xs text-[var(--text-muted)]">
              <span>
                Page {currentPage} of {totalPages} ({filtered.length} purchases)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="bizora-btn-secondary rounded-lg p-1.5"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="bizora-btn-secondary rounded-lg p-1.5"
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
