import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Info,
  Package,
  Search,
  SlidersHorizontal,
  TrendingDown,
} from 'lucide-react';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {
  StockMovementModal,
  type StockActionMode,
} from '../components/StockMovementModal';
import {StockStatusBadge} from '../components/StockStatusBadge';
import {
  MOVEMENT_TYPE_LABELS,
  analyzeStockVelocity,
  computeProductValuation,
  computeTotalInventoryValuation,
  formatDateTimeIST,
  formatMoney,
  formatQuantity,
  getISTDateKey,
  getStockStatus,
} from '../lib/inventoryMath';
import type {MovementType, Product} from '../types/database';

type InventoryTab =
  | 'overview'
  | 'movements'
  | 'low_stock'
  | 'valuation'
  | 'velocity'
  | 'expiry';

const MOVEMENTS_PAGE_SIZE = 15;

export function InventoryPage() {
  const {selectedBusiness, selectedSettings} = useBusiness();
  const {products, movements, loading} = useInventory();

  const [tab, setTab] = useState<InventoryTab>('overview');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'low' | 'out'>('all');

  // Movement filters
  const [movementProductId, setMovementProductId] = useState('all');
  const [movementTypeFilter, setMovementTypeFilter] = useState<'all' | MovementType>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [movementsPage, setMovementsPage] = useState(1);

  // Stock action modal
  const [modalProduct, setModalProduct] = useState<Product | null>(null);
  const [modalMode, setModalMode] = useState<StockActionMode>('add');

  const activeProducts = useMemo(
    () => products.filter((p) => p.archived_at === null),
    [products]
  );

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const filteredOverview = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts
      .filter((p) => {
        const st = getStockStatus(p);
        if (statusFilter !== 'all' && st !== statusFilter) return false;
        if (q) {
          const hay = `${p.name} ${p.product_code} ${p.barcode ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [activeProducts, search, statusFilter]);

  const lowAndOutProducts = useMemo(
    () =>
      activeProducts
        .filter((p) => {
          const st = getStockStatus(p);
          return st === 'low' || st === 'out';
        })
        .sort((a, b) => a.current_stock - b.current_stock),
    [activeProducts]
  );

  const totalValuation = useMemo(
    () => computeTotalInventoryValuation(activeProducts),
    [activeProducts]
  );

  const potentialRetailValue = useMemo(
    () =>
      activeProducts.reduce((acc, p) => {
        if (p.current_stock <= 0) return acc;
        return acc + p.current_stock * p.selling_price;
      }, 0),
    [activeProducts]
  );

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      if (movementProductId !== 'all' && m.product_id !== movementProductId) return false;
      if (movementTypeFilter !== 'all' && m.movement_type !== movementTypeFilter) return false;
      const day = getISTDateKey(m.created_at);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return true;
    });
  }, [movements, movementProductId, movementTypeFilter, dateFrom, dateTo]);

  const slowMovingDays = selectedSettings?.slow_moving_days ?? 30;
  const deadStockDays = selectedSettings?.dead_stock_days ?? 90;

  const velocityReport = useMemo(
    () => analyzeStockVelocity(activeProducts, movements, slowMovingDays, deadStockDays),
    [activeProducts, movements, slowMovingDays, deadStockDays]
  );

  const expiryEntries = useMemo(() => {
    const trackedIds = new Set(activeProducts.filter((p) => p.expiry_tracked).map((p) => p.id));
    const todayStr = new Date().toISOString().slice(0, 10);
    const soonDate = new Date();
    soonDate.setDate(soonDate.getDate() + 30);
    const soonStr = soonDate.toISOString().slice(0, 10);

    return movements
      .filter((m) => m.expiry_date && (trackedIds.has(m.product_id) || m.expiry_date))
      .map((m) => {
        const exp = m.expiry_date!;
        const state: 'expired' | 'expiring_soon' | 'valid' =
          exp < todayStr ? 'expired' : exp <= soonStr ? 'expiring_soon' : 'valid';
        return {
          movement: m,
          product: productById.get(m.product_id) ?? null,
          state,
        };
      })
      .sort((a, b) => a.movement.expiry_date!.localeCompare(b.movement.expiry_date!));
  }, [activeProducts, movements, productById]);

  if (!selectedBusiness) return null;

  const symbol = selectedBusiness.currency_symbol || '₹';
  const lowCount = activeProducts.filter((p) => getStockStatus(p) === 'low').length;
  const outCount = activeProducts.filter((p) => getStockStatus(p) === 'out').length;

  const totalMovPages = Math.max(1, Math.ceil(filteredMovements.length / MOVEMENTS_PAGE_SIZE));
  const safeMovPage = Math.min(movementsPage, totalMovPages);
  const pagedMovements = filteredMovements.slice(
    (safeMovPage - 1) * MOVEMENTS_PAGE_SIZE,
    safeMovPage * MOVEMENTS_PAGE_SIZE
  );

  const openStockAction = (product: Product, mode: StockActionMode) => {
    setModalProduct(product);
    setModalMode(mode);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Inventory
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Stock balances, Weighted Average Cost (WAC) valuation, movement ledger, and stock alerts for {selectedBusiness.name}.
          </p>
        </div>

        <Link
          to="/products"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Package className="h-4 w-4" />
          <span>Manage products</span>
        </Link>
      </div>

      {/* Summary KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active SKUs</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {activeProducts.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Inventory value (WAC)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {formatMoney(totalValuation, symbol)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Low stock</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-600 tabular-nums dark:text-amber-400">
            {lowCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Out of stock</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-600 tabular-nums dark:text-rose-400">
            {outCount}
          </p>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Inventory sections"
        className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
      >
        {(
          [
            {id: 'overview', label: 'Stock overview', icon: Boxes},
            {id: 'movements', label: `Movements (${movements.length})`, icon: History},
            {id: 'low_stock', label: `Low stock (${lowAndOutProducts.length})`, icon: AlertTriangle},
            {id: 'valuation', label: 'Valuation (WAC)', icon: TrendingDown},
            {id: 'velocity', label: 'Slow & dead stock', icon: Clock},
            {id: 'expiry', label: `Expiry (${expiryEntries.length})`, icon: CalendarClock},
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Loading inventory…
        </div>
      ) : tab === 'overview' ? (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search stock by product name, SKU, or barcode…"
                className="min-h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'ok' | 'low' | 'out')}
              aria-label="Filter stock status"
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">All status</option>
              <option value="ok">In stock</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {filteredOverview.length === 0 ? (
              <div className="p-12 text-center">
                <Boxes className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                  {activeProducts.length === 0
                    ? 'No active products to track yet'
                    : 'No products match this filter'}
                </p>
                {activeProducts.length === 0 && (
                  <Link
                    to="/products"
                    className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Go to products
                  </Link>
                )}
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="px-5 py-3 font-medium">Product</th>
                        <th className="px-4 py-3 font-medium">SKU</th>
                        <th className="px-4 py-3 text-right font-medium">Current stock</th>
                        <th className="px-4 py-3 text-right font-medium">Threshold</th>
                        <th className="px-4 py-3 text-right font-medium">WAC</th>
                        <th className="px-4 py-3 text-right font-medium">Stock value</th>
                        <th className="px-5 py-3 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredOverview.map((p) => {
                        const st = getStockStatus(p);
                        return (
                          <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="px-5 py-3.5">
                              <Link
                                to={`/products/${p.id}`}
                                className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                              >
                                {p.name}
                              </Link>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-slate-600 dark:text-slate-400">
                              {p.product_code}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <span
                                className={`font-mono font-semibold tabular-nums ${
                                  st === 'out'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : st === 'low'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {formatQuantity(p.current_stock)} {p.unit}
                              </span>
                              <div className="mt-1 flex justify-end">
                                <StockStatusBadge status={st} />
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-slate-500 tabular-nums dark:text-slate-400">
                              {formatQuantity(p.low_stock_threshold)} {p.unit}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                              {formatMoney(p.avg_cost, symbol)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                              {formatMoney(computeProductValuation(p), symbol)}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => openStockAction(p, 'add')}
                                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                <span>Stock action</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
                  {filteredOverview.map((p) => {
                    const st = getStockStatus(p);
                    return (
                      <div key={p.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              to={`/products/${p.id}`}
                              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                            >
                              {p.name}
                            </Link>
                            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                              {p.product_code} · WAC {formatMoney(p.avg_cost, symbol)}
                            </p>
                          </div>
                          <div className="text-right">
                            <span
                              className={`font-mono text-sm font-semibold tabular-nums ${
                                st === 'out'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : st === 'low'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {formatQuantity(p.current_stock)} {p.unit}
                            </span>
                            <div className="mt-1 flex justify-end">
                              <StockStatusBadge status={st} />
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                            Value: {formatMoney(computeProductValuation(p), symbol)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openStockAction(p, 'add')}
                            className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-indigo-600 dark:border-slate-700 dark:text-indigo-400"
                          >
                            Stock action
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </section>
      ) : tab === 'movements' ? (
        <section className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
            <select
              value={movementProductId}
              onChange={(e) => {
                setMovementProductId(e.target.value);
                setMovementsPage(1);
              }}
              aria-label="Filter movements by product"
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">All products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.product_code})
                </option>
              ))}
            </select>

            <select
              value={movementTypeFilter}
              onChange={(e) => {
                setMovementTypeFilter(e.target.value as 'all' | MovementType);
                setMovementsPage(1);
              }}
              aria-label="Filter by movement type"
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">All movement types</option>
              {(Object.keys(MOVEMENT_TYPE_LABELS) as MovementType[]).map((t) => (
                <option key={t} value={t}>
                  {MOVEMENT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setMovementsPage(1);
              }}
              aria-label="Movements from date"
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => {
                setDateTo(e.target.value);
                setMovementsPage(1);
              }}
              aria-label="Movements to date"
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {filteredMovements.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
                No inventory movements match the selected filters.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="px-5 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">Product</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 text-right font-medium">Qty change</th>
                        <th className="px-4 py-3 text-right font-medium">Unit cost</th>
                        <th className="px-4 py-3 font-medium">Reason</th>
                        <th className="px-5 py-3 font-medium">User</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {pagedMovements.map((m) => {
                        const prod = productById.get(m.product_id);
                        return (
                          <tr key={m.id}>
                            <td className="px-5 py-3 font-mono whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-400">
                              {formatDateTimeIST(m.created_at)}
                            </td>
                            <td className="px-4 py-3">
                              {prod ? (
                                <Link
                                  to={`/products/${prod.id}`}
                                  className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                                >
                                  {prod.name}
                                </Link>
                              ) : (
                                m.product_id
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                              {MOVEMENT_TYPE_LABELS[m.movement_type]}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                                m.quantity_change > 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {m.quantity_change > 0 ? '+' : ''}
                              {formatQuantity(m.quantity_change)} {prod?.unit ?? ''}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                              {formatMoney(m.unit_cost, symbol)}
                            </td>
                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                              {m.reason}
                            </td>
                            <td className="px-5 py-3 text-slate-600 dark:text-slate-400">
                              {m.created_by_name ?? 'Owner'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {totalMovPages > 1 && (
                  <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    <span>
                      Page {safeMovPage} of {totalMovPages} ({filteredMovements.length} entries)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeMovPage <= 1}
                        onClick={() => setMovementsPage((p) => Math.max(1, p - 1))}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-50 dark:border-slate-700"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={safeMovPage >= totalMovPages}
                        onClick={() => setMovementsPage((p) => Math.min(totalMovPages, p + 1))}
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
          </div>
        </section>
      ) : tab === 'low_stock' ? (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {lowAndOutProducts.length === 0 ? (
            <div className="p-12 text-center">
              <AlertTriangle className="mx-auto h-8 w-8 text-emerald-500" />
              <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                All active products are above their low-stock thresholds
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-5 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Current stock</th>
                    <th className="px-4 py-3 text-right font-medium">Threshold</th>
                    <th className="px-5 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {lowAndOutProducts.map((p) => {
                    const st = getStockStatus(p);
                    return (
                      <tr key={p.id}>
                        <td className="px-5 py-3.5">
                          <Link
                            to={`/products/${p.id}`}
                            className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                          >
                            {p.name}
                          </Link>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {p.product_code}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <StockStatusBadge status={st} />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatQuantity(p.current_stock)} {p.unit}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-500 tabular-nums dark:text-slate-400">
                          {formatQuantity(p.low_stock_threshold)} {p.unit}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => openStockAction(p, 'add')}
                            className="min-h-8 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            Restock
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : tab === 'valuation' ? (
        <section className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Inventory valuation method: Weighted Average Cost (WAC)
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Inbound receipts recalculate per-unit WAC; outbound reductions keep WAC unchanged. Asset value equals current positive stock × WAC.
                </p>
              </div>
              <div className="flex gap-6 text-right">
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Cost value (WAC)</p>
                  <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {formatMoney(totalValuation, symbol)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Retail value</p>
                  <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {formatMoney(potentialRetailValue, symbol)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {activeProducts.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No active products to value yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-5 py-3 font-medium">Product</th>
                      <th className="px-4 py-3 text-right font-medium">Stock</th>
                      <th className="px-4 py-3 text-right font-medium">WAC / unit</th>
                      <th className="px-4 py-3 text-right font-medium">Selling / unit</th>
                      <th className="px-5 py-3 text-right font-medium">Total WAC value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {activeProducts.map((p) => (
                      <tr key={p.id}>
                        <td className="px-5 py-3">
                          <Link
                            to={`/products/${p.id}`}
                            className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                          >
                            {p.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatQuantity(p.current_stock)} {p.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatMoney(p.avg_cost, symbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatMoney(p.selling_price, symbol)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatMoney(computeProductValuation(p), symbol)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      ) : tab === 'velocity' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Slow-moving & dead-stock watch
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Configured thresholds: slow-moving ≥{' '}
                <strong className="font-mono">{slowMovingDays}</strong> days, dead stock ≥{' '}
                <strong className="font-mono">{deadStockDays}</strong> days with stock &gt; 0.
              </p>
            </div>
            <Link
              to="/settings"
              className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Configure thresholds
            </Link>
          </div>

          {!velocityReport.hasSalesData ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
              <Info className="mx-auto h-8 w-8 text-indigo-500" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Needs sales data
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-600 dark:text-slate-400">
                No sale movements exist for {selectedBusiness.name} yet. Once Phase 3 Sales invoicing
                is connected or manual sale dispatches are recorded in Inventory, Bizora will accurately
                highlight slow-moving and dead stock here without false flags.
              </p>
            </div>
          ) : velocityReport.slowMoving.length === 0 && velocityReport.deadStock.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              No slow-moving or dead stock detected within your {slowMovingDays}/{deadStockDays}-day
              windows.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-5 py-3 font-medium">Product</th>
                      <th className="px-4 py-3 font-medium">Classification</th>
                      <th className="px-4 py-3 text-right font-medium">Days since last sale</th>
                      <th className="px-4 py-3 text-right font-medium">On hand</th>
                      <th className="px-5 py-3 text-right font-medium">Tied-up WAC value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {[...velocityReport.deadStock, ...velocityReport.slowMoving].map((item) => (
                      <tr key={item.product.id}>
                        <td className="px-5 py-3">
                          <Link
                            to={`/products/${item.product.id}`}
                            className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                          >
                            {item.product.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              item.classification === 'dead_stock'
                                ? 'font-medium text-rose-600 dark:text-rose-400'
                                : 'font-medium text-amber-600 dark:text-amber-400'
                            }
                          >
                            {item.classification === 'dead_stock' ? 'Dead stock' : 'Slow moving'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {item.daysSinceLastSale} days
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatQuantity(item.product.current_stock)} {item.product.unit}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums">
                          {formatMoney(computeProductValuation(item.product), symbol)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {expiryEntries.length === 0 ? (
            <div className="p-12 text-center">
              <CalendarClock className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                No batch expiry records yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Enable expiry tracking on products or in Workspace settings to record batch numbers and expiry dates on stock receipts.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-5 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Batch</th>
                    <th className="px-4 py-3 font-medium">Expiry date</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 text-right font-medium">Receipt qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {expiryEntries.map(({movement, product, state}) => (
                    <tr key={movement.id}>
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {product ? product.name : movement.product_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400">
                        {movement.batch_no ?? '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                        {movement.expiry_date}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            state === 'expired'
                              ? 'text-rose-600 dark:text-rose-400'
                              : state === 'expiring_soon'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {state === 'expired'
                            ? 'Expired'
                            : state === 'expiring_soon'
                              ? 'Expiring within 30d'
                              : 'Valid'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums">
                        {formatQuantity(movement.quantity_change)} {product?.unit ?? ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <StockMovementModal
        open={Boolean(modalProduct)}
        product={modalProduct}
        initialMode={modalMode}
        onClose={() => setModalProduct(null)}
      />
    </div>
  );
}
