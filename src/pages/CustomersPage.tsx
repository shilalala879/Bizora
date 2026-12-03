import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {usePhase3} from '../contexts/Phase3Context';
import {useToast} from '../contexts/ToastContext';
import {getStateLabel} from '../lib/businessConfig';
import {formatMoney} from '../lib/financeMath';
import {toggleCustomerArchive} from '../lib/phase3Service';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {PartyFormModal} from '../components/PartyFormModal';
import {SkeletonCard} from '../components/Skeleton';
import type {Customer} from '../types/database';

const PAGE_SIZE = 20;

export function CustomersPage() {
  const {user} = useAuth();
  const {selectedBusiness} = useBusiness();
  const {customers, customerOutstandingById, loading} = usePhase3();
  const {showToast} = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [sortBy, setSortBy] = useState<'name' | 'code' | 'balance_desc'>('name');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Customer | null>(null);
  const [archiving, setArchiving] = useState(false);

  const sym = selectedBusiness?.currency_symbol ?? '₹';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (statusFilter === 'active' && c.archived_at !== null) return false;
      if (statusFilter === 'archived' && c.archived_at === null) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.customer_code.toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q) ||
        (c.gstin ?? '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'code') return a.customer_code.localeCompare(b.customer_code);
      if (sortBy === 'balance_desc') {
        return (customerOutstandingById[b.id] ?? 0) - (customerOutstandingById[a.id] ?? 0);
      }
      return a.name.localeCompare(b.name);
    });
  }, [customers, search, statusFilter, sortBy, customerOutstandingById]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const totalReceivable = useMemo(
    () =>
      customers
        .filter((c) => c.archived_at === null)
        .reduce((acc, c) => acc + Math.max(0, customerOutstandingById[c.id] ?? 0), 0),
    [customers, customerOutstandingById]
  );

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const willArchive = archiveTarget.archived_at === null;
      const res = await toggleCustomerArchive(archiveTarget, willArchive);
      if (res.error) {
        showToast('error', res.error);
      } else {
        showToast(
          'success',
          willArchive ? `Archived ${archiveTarget.name}.` : `Restored ${archiveTarget.name}.`
        );
        setArchiveTarget(null);
      }
    } finally {
      setArchiving(false);
    }
  };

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
            Customers
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage buyers, GST profiles, and derived outstanding balances.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCustomer(null);
            setModalOpen(true);
          }}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Add Customer
        </button>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Customers</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {customers.filter((c) => c.archived_at === null).length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open Customer Receivables
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatMoney(totalReceivable, sym)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Archived</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-700 dark:text-slate-300">
            {customers.filter((c) => c.archived_at !== null).length}
          </p>
        </div>
      </div>

      {/* Filters */}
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
            placeholder="Search by name, code, phone, email, or GSTIN…"
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'active' | 'archived' | 'all');
              setPage(1);
            }}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'code' | 'balance_desc')}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="name">Sort: Name</option>
            <option value="code">Sort: Code</option>
            <option value="balance_desc">Sort: Highest Balance</option>
          </select>
        </div>
      </div>

      {/* Table / Empty state */}
      {paged.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <Users className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            No customers found
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {search
              ? 'Try clearing or adjusting your search filters.'
              : 'Add your first customer to link sales, GST details, and payment tracking.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">State / GSTIN</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paged.map((c) => {
                  const bal = customerOutstandingById[c.id] ?? 0;
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3.5">
                        <Link
                          to={`/customers/${c.id}`}
                          className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {c.name}
                        </Link>
                        <div className="mt-0.5 flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {c.customer_code}
                          </span>
                          {c.archived_at && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                              Archived
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        <div>{c.phone || '—'}</div>
                        <div className="text-slate-400">{c.email || '—'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        <div>{getStateLabel(c.state_code)}</div>
                        <div className="font-mono text-slate-400">{c.gstin || 'No GSTIN'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            bal > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : bal < 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {formatMoney(Math.abs(bal), sym)}
                        </span>
                        <span className="block text-[10px] text-slate-400">
                          {bal > 0 ? 'Receivable' : bal < 0 ? 'Credit' : 'Settled'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCustomer(c);
                              setModalOpen(true);
                            }}
                            title="Edit customer"
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(c)}
                            title={c.archived_at ? 'Restore' : 'Archive'}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            {c.archived_at ? (
                              <ArchiveRestore className="h-4 w-4" />
                            ) : (
                              <Archive className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
            {paged.map((c) => {
              const bal = customerOutstandingById[c.id] ?? 0;
              return (
                <div key={c.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Link
                        to={`/customers/${c.id}`}
                        className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        {c.name}
                      </Link>
                      <p className="font-mono text-xs text-slate-500">{c.customer_code}</p>
                    </div>
                    <div className="text-right font-mono text-sm font-semibold tabular-nums">
                      {formatMoney(Math.abs(bal), sym)}
                      <span className="block text-[10px] font-normal text-slate-400">
                        {bal > 0 ? 'Receivable' : bal < 0 ? 'Credit' : 'Settled'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{c.phone || c.email || 'No contact'}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCustomer(c);
                          setModalOpen(true);
                        }}
                        className="font-medium text-indigo-600 dark:text-indigo-400"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setArchiveTarget(c)}
                        className="font-medium text-slate-600 dark:text-slate-400"
                      >
                        {c.archived_at ? 'Restore' : 'Archive'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
              <span>
                Page {currentPage} of {totalPages} ({filtered.length} customers)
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

      {selectedBusiness && user && (
        <PartyFormModal
          open={modalOpen}
          partyType="customer"
          businessId={selectedBusiness.id}
          ownerId={user.uid}
          editingParty={editingCustomer}
          existingCustomers={customers}
          onClose={() => setModalOpen(false)}
        />
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.archived_at ? 'Restore customer?' : 'Archive customer?'}
        description={
          archiveTarget?.archived_at
            ? `Restoring "${archiveTarget.name}" allows creating new sales for them again.`
            : `Archiving "${archiveTarget?.name}" hides them from active pickers while preserving historical invoices and ledger entries.`
        }
        confirmLabel={archiveTarget?.archived_at ? 'Restore' : 'Archive'}
        destructive={!archiveTarget?.archived_at}
        loading={archiving}
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
