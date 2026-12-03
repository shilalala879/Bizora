import {useMemo, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {useToast} from '../contexts/ToastContext';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {computeMargin, formatMoney} from '../lib/inventoryMath';
import {createService, toggleArchiveService, updateService} from '../lib/inventoryService';
import type {Service} from '../types/database';

const PAGE_SIZE = 10;

export function ServicesPage() {
  const {user} = useAuth();
  const {selectedBusiness, selectedSettings} = useBusiness();
  const {services, categories, loading} = useInventory();
  const {addToast} = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [cost, setCost] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [taxRate, setTaxRate] = useState('0');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<Service | null>(null);
  const [archiving, setArchiving] = useState(false);

  const serviceCategories = useMemo(
    () => categories.filter((c) => c.type === 'service'),
    [categories]
  );

  const categoryNameById = useMemo(() => {
    const map = new Map<string, {name: string; archived: boolean}>();
    for (const c of serviceCategories) {
      map.set(c.id, {name: c.name, archived: c.archived_at !== null});
    }
    return map;
  }, [serviceCategories]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services
      .filter((s) => {
        if (statusFilter === 'active' && s.archived_at !== null) return false;
        if (statusFilter === 'archived' && s.archived_at === null) return false;
        if (categoryFilter !== 'all' && (s.category_id ?? 'none') !== categoryFilter) {
          return false;
        }
        if (q) {
          const hay = `${s.name} ${s.description ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [services, search, categoryFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredServices.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedServices = filteredServices.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  if (!selectedBusiness || !user) return null;

  const servicesEnabled = selectedSettings?.enabled_modules.services ?? false;
  if (!servicesEnabled) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Briefcase className="mx-auto h-9 w-9 text-slate-400" />
        <h1 className="mt-3 text-lg font-semibold text-slate-900 dark:text-slate-100">
          Services module is turned off
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Enable <span className="font-medium">Services & Bookings</span> in Workspace settings for{' '}
          {selectedBusiness.name} to manage service offerings, pricing, and margins.
        </p>
        <Link
          to="/settings"
          className="mt-5 inline-flex min-h-10 items-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          Open workspace settings
        </Link>
      </div>
    );
  }

  const symbol = selectedBusiness.currency_symbol || '₹';

  const openCreateModal = () => {
    setEditingService(null);
    setName('');
    setDescription('');
    setCategoryId('');
    setCost('0');
    setSellingPrice('0');
    setTaxRate(selectedSettings?.default_tax_enabled ? '18' : '0');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (svc: Service) => {
    setEditingService(svc);
    setName(svc.name);
    setDescription(svc.description ?? '');
    setCategoryId(svc.category_id ?? '');
    setCost(String(svc.cost));
    setSellingPrice(String(svc.selling_price));
    setTaxRate(String(svc.tax_rate));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedCost = Number(cost);
    const parsedSell = Number(sellingPrice);
    const parsedTax = Number(taxRate);

    if (!name.trim()) {
      setFormError('Service name is required.');
      return;
    }
    if (!Number.isFinite(parsedCost) || parsedCost < 0 || !Number.isFinite(parsedSell) || parsedSell < 0) {
      setFormError('Cost and selling price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 100) {
      setFormError('Tax rate must be between 0 and 100%.');
      return;
    }

    setSaving(true);
    const input = {
      name: name.trim(),
      description: description.trim() || null,
      category_id: categoryId || null,
      cost: parsedCost,
      selling_price: parsedSell,
      tax_rate: parsedTax,
    };

    const result = editingService
      ? await updateService({service: editingService, input})
      : await createService({businessId: selectedBusiness.id, ownerId: user.uid, input});
    setSaving(false);

    if (result.error) {
      setFormError(result.error);
      return;
    }

    addToast({
      type: 'success',
      title: editingService ? 'Service updated' : 'Service added',
    });
    setModalOpen(false);
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    const willArchive = archiveTarget.archived_at === null;
    setArchiving(true);
    const {error} = await toggleArchiveService(archiveTarget, willArchive);
    setArchiving(false);
    setArchiveTarget(null);
    if (error) {
      addToast({type: 'error', title: 'Action failed', description: error});
      return;
    }
    addToast({
      type: 'success',
      title: willArchive ? 'Service archived' : 'Service restored',
    });
  };

  const modalMargin = computeMargin(Number(sellingPrice) || 0, Number(cost) || 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Services
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage billable services, delivery cost, tax rates, and margins for {selectedBusiness.name}.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          <span>Add service</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search services by name or description…"
            className="min-h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All categories</option>
            <option value="none">Uncategorized</option>
            {serviceCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived_at ? ' (Archived)' : ''}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'active' | 'archived' | 'all');
              setPage(1);
            }}
            aria-label="Filter by status"
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </div>
      </div>

      {/* Table / Empty state */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading services…
          </div>
        ) : filteredServices.length === 0 ? (
          <div className="p-12 text-center">
            <Briefcase className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              {services.length === 0 ? 'No services added yet' : 'No matching services'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Services are tracked independently from inventory stock and never create stock movements.
            </p>
            {services.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                <span>Add your first service</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-5 py-3 font-medium">Service</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 text-right font-medium">Cost</th>
                    <th className="px-4 py-3 text-right font-medium">Selling price</th>
                    <th className="px-4 py-3 text-right font-medium">Margin</th>
                    <th className="px-4 py-3 text-right font-medium">Tax</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pagedServices.map((svc) => {
                    const cat = svc.category_id ? categoryNameById.get(svc.category_id) : undefined;
                    const margin = computeMargin(svc.selling_price, svc.cost);
                    const isArchived = svc.archived_at !== null;
                    return (
                      <tr key={svc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3.5">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {svc.name}{' '}
                            {isArchived && (
                              <span className="ml-1 text-xs font-normal text-slate-400">
                                (Archived)
                              </span>
                            )}
                          </p>
                          {svc.description && (
                            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                              {svc.description}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                          {cat ? `${cat.name}${cat.archived ? ' (Archived)' : ''}` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                          {formatMoney(svc.cost, symbol)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                          {formatMoney(svc.selling_price, symbol)}
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right font-mono font-medium tabular-nums ${
                            margin.belowCost
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatMoney(margin.marginAmount, symbol)}
                          {margin.marginPercent !== null && (
                            <span className="ml-1 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                              ({margin.marginPercent}%)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300">
                          {svc.tax_rate}%
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!isArchived && (
                              <button
                                type="button"
                                onClick={() => openEditModal(svc)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                                <span>Edit</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(svc)}
                              className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                                isArchived
                                  ? 'border-slate-200 text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:text-emerald-400'
                                  : 'border-slate-200 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400'
                              }`}
                            >
                              {isArchived ? (
                                <>
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  <span>Restore</span>
                                </>
                              ) : (
                                <>
                                  <Archive className="h-3.5 w-3.5" />
                                  <span>Archive</span>
                                </>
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

            {/* Mobile Cards */}
            <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
              {pagedServices.map((svc) => {
                const cat = svc.category_id ? categoryNameById.get(svc.category_id) : undefined;
                const margin = computeMargin(svc.selling_price, svc.cost);
                const isArchived = svc.archived_at !== null;
                return (
                  <div key={svc.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {svc.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {cat ? `${cat.name}${cat.archived ? ' (Archived)' : ''}` : 'Uncategorized'}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatMoney(svc.selling_price, symbol)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        Cost {formatMoney(svc.cost, symbol)} · Margin{' '}
                        <span
                          className={
                            margin.belowCost
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {formatMoney(margin.marginAmount, symbol)}
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        {!isArchived && (
                          <button
                            type="button"
                            onClick={() => openEditModal(svc)}
                            className="min-h-9 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                          >
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setArchiveTarget(svc)}
                          className="min-h-9 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-rose-600 dark:border-slate-700 dark:text-rose-400"
                        >
                          {isArchived ? 'Restore' : 'Archive'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <span>
                  Page {safePage} of {totalPages} ({filteredServices.length} total)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-50 dark:border-slate-700"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-50 dark:border-slate-700"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Add/Edit Service Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <h2
                id="service-modal-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingService ? 'Edit service' : 'Add service'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="svc-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Service name
                </label>
                <input
                  id="svc-name"
                  type="text"
                  maxLength={120}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="svc-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Category (optional)
                </label>
                <select
                  id="svc-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">Uncategorized</option>
                  {serviceCategories
                    .filter((c) => c.archived_at === null || c.id === categoryId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.archived_at ? ' (Archived)' : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="svc-description"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Description (optional)
                </label>
                <textarea
                  id="svc-description"
                  rows={2}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="svc-cost"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Delivery cost ({symbol})
                  </label>
                  <input
                    id="svc-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="svc-sell"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Selling price ({symbol})
                  </label>
                  <input
                    id="svc-sell"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="svc-tax"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Tax rate (%)
                  </label>
                  <input
                    id="svc-tax"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    required
                    value={taxRate}
                    onChange={(e) => setTaxRate(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <span>
                  Estimated margin:{' '}
                  <strong className="font-mono tabular-nums">
                    {formatMoney(modalMargin.marginAmount, symbol)}
                    {modalMargin.marginPercent !== null ? ` (${modalMargin.marginPercent}%)` : ''}
                  </strong>
                </span>
              </div>

              {modalMargin.belowCost && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Selling price is lower than delivery cost (negative margin).</span>
                </div>
              )}

              {formError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{editingService ? 'Save changes' : 'Create service'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={
          archiveTarget?.archived_at === null
            ? `Archive "${archiveTarget?.name}"?`
            : `Restore "${archiveTarget?.name}"?`
        }
        description={
          archiveTarget?.archived_at === null
            ? 'Archived services are hidden from active pickers while retaining historical pricing.'
            : 'Restored services become active in your service catalog.'
        }
        confirmLabel={archiveTarget?.archived_at === null ? 'Archive' : 'Restore'}
        destructive={archiveTarget?.archived_at === null}
        loading={archiving}
        onConfirm={() => void handleConfirmArchive()}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
