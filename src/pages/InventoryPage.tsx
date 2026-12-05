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
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Inventory
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Stock balances, Weighted Average Cost (WAC) valuation, movement ledger, and stock alerts for {selectedBusiness.name}.
          </p>
        </div>

        <Link
          to="/products"
          className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-xs font-medium"
        >
          <Package className="h-4 w-4" />
          <span>Manage products</span>
        </Link>
      </div>

      {/* Summary KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bizora-card bizora-card-hover p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Active SKUs</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[var(--text)] tabular-nums">
            {activeProducts.length}
          </p>
        </div>
        <div className="bizora-card bizora-card-hover p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Inventory value (WAC)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[var(--text)] tabular-nums">
            {formatMoney(totalValuation, symbol)}
          </p>
        </div>
        <div
          className={`bizora-card bizora-card-hover p-5 ${
            lowCount > 0 ? 'bizora-stock-glow-low border-amber-500/35' : ''
          }`}
        >
          <p className="text-xs font-medium text-[var(--text-muted)]">Low stock</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[var(--warning)] tabular-nums">
            {lowCount}
          </p>
        </div>
        <div
          className={`bizora-card bizora-card-hover p-5 ${
            outCount > 0 ? 'bizora-stock-glow-out border-rose-500/35' : ''
          }`}
        >
          <p className="text-xs font-medium text-[var(--text-muted)]">Out of stock</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[var(--negative)] tabular-nums">
            {outCount}
          </p>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Inventory sections"
        className="bizora-card flex flex-wrap gap-1 p-1.5"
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
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] shadow-sm'
                  : 'text-[var(--text-soft)] hover:bg-[var(--accent-soft)] hover:text-[var(--text)]'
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
        <div className="bizora-panel p-10 text-center text-sm text-[var(--text-muted)]">
          Loading inventory…
        </div>
      ) : tab === 'overview' ? (
        <section className="space-y-4">
          <div className="bizora-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-faint)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search stock by product name, SKU, or barcode…"
                className="bizora-input min-h-10 w-full pr-3 pl-9 text-sm"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'ok' | 'low' | 'out')}
              aria-label="Filter stock status"
              className="bizora-input min-h-10 px-3 text-xs"
            >
              <option value="all">All status</option>
              <option value="ok">In stock</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
            </select>
          </div>

          <div className="bizora-panel overflow-hidden">
            {filteredOverview.length === 0 ? (
              <div className="p-12 text-center">
                <Boxes className="mx-auto h-8 w-8 text-[var(--text-faint)]" />
                <p className="mt-3 text-sm font-medium text-[var(--text)]">
                  {activeProducts.length === 0
                    ? 'No active products to track yet'
                    : 'No products match this filter'}
                </p>
                {activeProducts.length === 0 && (
                  <Link
                    to="/products"
                    className="bizora-btn-primary mt-4 inline-flex min-h-10 items-center px-4 py-2 text-xs"
                  >
                    Go to products
                  </Link>
                )}
              </div>
            ) : (
              <>
                <div className="bizora-thin-scroll hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]">
                        <th className="px-5 py-3 font-medium">Product</th>
                        <th className="px-4 py-3 font-medium">SKU</th>
                        <th className="px-4 py-3 text-right font-medium">Current stock</th>
                        <th className="px-4 py-3 text-right font-medium">Threshold</th>
                        <th className="px-4 py-3 text-right font-medium">WAC</th>
                        <th className="px-4 py-3 text-right font-medium">Stock value</th>
                        <th className="px-5 py-3 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--divider-row)]">
                      {filteredOverview.map((p) => {
                        const st = getStockStatus(p);
                        return (
                          <tr key={p.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                            <td className="px-5 py-3.5">
                              <Link
                                to={`/products/${p.id}`}
                                className="font-medium text-[var(--text)] hover:text-[#0B3B2E] dark:hover:text-[var(--accent)]"
                              >
                                {p.name}
                              </Link>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[var(--text-muted)]">
                              {p.product_code}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <span
                                className={`font-mono font-semibold tabular-nums ${
                                  st === 'out'
                                    ? 'text-[var(--negative)]'
                                    : st === 'low'
                                      ? 'text-[var(--warning)]'
                                      : 'text-[var(--positive)]'
                                }`}
                              >
                                {formatQuantity(p.current_stock)} {p.unit}
                              </span>
                              <div className="mt-1 flex justify-end">
                                <StockStatusBadge status={st} />
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                              {formatQuantity(p.low_stock_threshold)} {p.unit}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono text-[var(--text-soft)] tabular-nums">
                              {formatMoney(p.avg_cost, symbol)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-mono font-medium text-[var(--text)] tabular-nums">
                              {formatMoney(computeProductValuation(p), symbol)}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => openStockAction(p, 'add')}
                                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[#0B3B2E] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] dark:text-[var(--accent)] dark:hover:text-[#0B3B2E]"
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
                <div className="divide-y divide-[var(--divider-row)] md:hidden">
                  {filteredOverview.map((p) => {
                    const st = getStockStatus(p);
                    return (
                      <div key={p.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              to={`/products/${p.id}`}
                              className="text-sm font-semibold text-[var(--text)]"
                            >
                              {p.name}
                            </Link>
                            <p className="font-mono text-xs text-[var(--text-muted)]">
                              {p.product_code} · WAC {formatMoney(p.avg_cost, symbol)}
                            </p>
                          </div>
                          <div className="text-right">
                            <span
                              className={`font-mono text-sm font-semibold tabular-nums ${
                                st === 'out'
                                  ? 'text-[var(--negative)]'
                                  : st === 'low'
                                    ? 'text-[var(--warning)]'
                                    : 'text-[var(--positive)]'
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
                          <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                            Value: {formatMoney(computeProductValuation(p), symbol)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openStockAction(p, 'add')}
                            className="min-h-9 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 text-xs font-medium text-[#0B3B2E] dark:text-[var(--accent)]"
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
          <div className="bizora-panel grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={movementProductId}
              onChange={(e) => {
                setMovementProductId(e.target.value);
                setMovementsPage(1);
              }}
              aria-label="Filter movements by product"
              className="bizora-input min-h-10 px-3 text-xs"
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
              className="bizora-input min-h-10 px-3 text-xs"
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
              className="bizora-input min-h-10 px-3 font-mono text-xs"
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
              className="bizora-input min-h-10 px-3 font-mono text-xs"
            />
          </div>

          <div className="bizora-panel overflow-hidden">
            {filteredMovements.length === 0 ? (
              <div className="p-12 text-center text-xs text-[var(--text-muted)]">
                No inventory movements match the selected filters.
              </div>
            ) : (
              <>
                <div className="bizora-thin-scroll overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]">
                        <th className="px-5 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">Product</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 text-right font-medium">Qty change</th>
                        <th className="px-4 py-3 text-right font-medium">Unit cost</th>
                        <th className="px-4 py-3 font-medium">Reason</th>
                        <th className="px-5 py-3 font-medium">User</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--divider-row)]">
                      {pagedMovements.map((m) => {
                        const prod = productById.get(m.product_id);
                        return (
                          <tr key={m.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                            <td className="px-5 py-3 font-mono whitespace-nowrap text-[var(--text-muted)] tabular-nums">
                              {formatDateTimeIST(m.created_at)}
                            </td>
                            <td className="px-4 py-3">
                              {prod ? (
                                <Link
                                  to={`/products/${prod.id}`}
                                  className="font-medium text-[var(--text)] hover:text-[#0B3B2E] dark:hover:text-[var(--accent)]"
                                >
                                  {prod.name}
                                </Link>
                              ) : (
                                m.product_id
                              )}
                            </td>
                            <td className="px-4 py-3 text-[var(--text-soft)]">
                              {MOVEMENT_TYPE_LABELS[m.movement_type]}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                                m.quantity_change > 0
                                  ? 'text-[var(--positive)]'
                                  : 'text-[var(--negative)]'
                              }`}
                            >
                              {m.quantity_change > 0 ? '+' : ''}
                              {formatQuantity(m.quantity_change)} {prod?.unit ?? ''}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-[var(--text-soft)] tabular-nums">
                              {formatMoney(m.unit_cost, symbol)}
                            </td>
                            <td className="px-4 py-3 text-[var(--text-soft)]">
                              {m.reason}
                            </td>
                            <td className="px-5 py-3 text-[var(--text-muted)]">
                              {m.created_by_name ?? 'Owner'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {totalMovPages > 1 && (
                  <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-3 text-xs text-[var(--text-muted)]">
                    <span>
                      Page {safeMovPage} of {totalMovPages} ({filteredMovements.length} entries)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeMovPage <= 1}
                        onClick={() => setMovementsPage((p) => Math.max(1, p - 1))}
                        className="bizora-btn-secondary inline-flex min-h-8 items-center gap-1 px-2.5 py-1"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={safeMovPage >= totalMovPages}
                        onClick={() => setMovementsPage((p) => Math.min(totalMovPages, p + 1))}
                        className="bizora-btn-secondary inline-flex min-h-8 items-center gap-1 px-2.5 py-1"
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
        <section className="bizora-panel overflow-hidden">
          {lowAndOutProducts.length === 0 ? (
            <div className="p-12 text-center">
              <AlertTriangle className="mx-auto h-8 w-8 text-[var(--positive)]" />
              <p className="mt-3 text-sm font-medium text-[var(--text)]">
                All active products are above their low-stock thresholds
              </p>
            </div>
          ) : (
            <div className="bizora-thin-scroll overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]">
                    <th className="px-5 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Current stock</th>
                    <th className="px-4 py-3 text-right font-medium">Threshold</th>
                    <th className="px-5 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-row)]">
                  {lowAndOutProducts.map((p) => {
                    const st = getStockStatus(p);
                    return (
                      <tr key={p.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                        <td className="px-5 py-3.5">
                          <Link
                            to={`/products/${p.id}`}
                            className="font-medium text-[var(--text)] hover:text-[#0B3B2E] dark:hover:text-[var(--accent)]"
                          >
                            {p.name}
                          </Link>
                          <p className="font-mono text-[11px] text-[var(--text-muted)]">
                            {p.product_code}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <StockStatusBadge status={st} />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-[var(--text)] tabular-nums">
                          {formatQuantity(p.current_stock)} {p.unit}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                          {formatQuantity(p.low_stock_threshold)} {p.unit}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => openStockAction(p, 'add')}
                            className="bizora-btn-primary min-h-8 px-3 py-1 text-xs"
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
          <div className="bizora-panel p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">
                  Inventory valuation method: Weighted Average Cost (WAC)
                </h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Inbound receipts recalculate per-unit WAC; outbound reductions keep WAC unchanged. Asset value equals current positive stock × WAC.
                </p>
              </div>
              <div className="flex gap-6 text-right">
                <div>
                  <p className="text-[11px] text-[var(--text-muted)]">Cost value (WAC)</p>
                  <p className="font-mono text-lg font-semibold text-[var(--text)] tabular-nums">
                    {formatMoney(totalValuation, symbol)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--text-muted)]">Retail value</p>
                  <p className="font-mono text-lg font-semibold text-[var(--text)] tabular-nums">
                    {formatMoney(potentialRetailValue, symbol)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="bizora-panel overflow-hidden">
            {activeProducts.length === 0 ? (
              <div className="p-10 text-center text-xs text-[var(--text-muted)]">
                No active products to value yet.
              </div>
            ) : (
              <div className="bizora-thin-scroll overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]">
                      <th className="px-5 py-3 font-medium">Product</th>
                      <th className="px-4 py-3 text-right font-medium">Stock</th>
                      <th className="px-4 py-3 text-right font-medium">WAC / unit</th>
                      <th className="px-4 py-3 text-right font-medium">Selling / unit</th>
                      <th className="px-5 py-3 text-right font-medium">Total WAC value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--divider-row)]">
                    {activeProducts.map((p) => (
                      <tr key={p.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                        <td className="px-5 py-3">
                          <Link
                            to={`/products/${p.id}`}
                            className="font-medium text-[var(--text)] hover:text-[#0B3B2E] dark:hover:text-[var(--accent)]"
                          >
                            {p.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[var(--text-soft)] tabular-nums">
                          {formatQuantity(p.current_stock)} {p.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[var(--text-soft)] tabular-nums">
                          {formatMoney(p.avg_cost, symbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[var(--text-soft)] tabular-nums">
                          {formatMoney(p.selling_price, symbol)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-semibold text-[var(--text)] tabular-nums">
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
          <div className="bizora-panel flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">
                Slow-moving & dead-stock watch
              </h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Configured thresholds: slow-moving ≥{' '}
                <strong className="font-mono text-[var(--text)]">{slowMovingDays}</strong> days, dead stock ≥{' '}
                <strong className="font-mono text-[var(--text)]">{deadStockDays}</strong> days with stock &gt; 0.
              </p>
            </div>
            <Link
              to="/settings"
              className="bizora-btn-secondary inline-flex min-h-9 items-center px-3 py-1.5 text-xs font-medium"
            >
              Configure thresholds
            </Link>
          </div>

          {!velocityReport.hasSalesData ? (
            <div className="bizora-empty-state p-12 text-center">
              <Info className="mx-auto h-8 w-8 text-[#0B3B2E] dark:text-[var(--accent)]" />
              <h3 className="mt-3 text-sm font-semibold text-[var(--text)]">
                Needs sales data
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--text-muted)]">
                No sale movements exist for {selectedBusiness.name} yet. Once Phase 3 Sales invoicing
                is connected or manual sale dispatches are recorded in Inventory, Bizora will accurately
                highlight slow-moving and dead stock here without false flags.
              </p>
            </div>
          ) : velocityReport.slowMoving.length === 0 && velocityReport.deadStock.length === 0 ? (
            <div className="bizora-panel p-10 text-center text-xs text-[var(--text-muted)]">
              No slow-moving or dead stock detected within your {slowMovingDays}/{deadStockDays}-day
              windows.
            </div>
          ) : (
            <div className="bizora-panel overflow-hidden">
              <div className="bizora-thin-scroll overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]">
                      <th className="px-5 py-3 font-medium">Product</th>
                      <th className="px-4 py-3 font-medium">Classification</th>
                      <th className="px-4 py-3 text-right font-medium">Days since last sale</th>
                      <th className="px-4 py-3 text-right font-medium">On hand</th>
                      <th className="px-5 py-3 text-right font-medium">Tied-up WAC value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--divider-row)]">
                    {[...velocityReport.deadStock, ...velocityReport.slowMoving].map((item) => (
                      <tr key={item.product.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                        <td className="px-5 py-3">
                          <Link
                            to={`/products/${item.product.id}`}
                            className="font-medium text-[var(--text)] hover:text-[#0B3B2E] dark:hover:text-[var(--accent)]"
                          >
                            {item.product.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              item.classification === 'dead_stock'
                                ? 'font-medium text-[var(--negative)]'
                                : 'font-medium text-[var(--warning)]'
                            }
                          >
                            {item.classification === 'dead_stock' ? 'Dead stock' : 'Slow moving'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[var(--text-soft)] tabular-nums">
                          {item.daysSinceLastSale} days
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[var(--text-soft)] tabular-nums">
                          {formatQuantity(item.product.current_stock)} {item.product.unit}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-semibold text-[var(--text)] tabular-nums">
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
        <section className="bizora-panel overflow-hidden">
          {expiryEntries.length === 0 ? (
            <div className="p-12 text-center">
              <CalendarClock className="mx-auto h-8 w-8 text-[var(--text-faint)]" />
              <p className="mt-3 text-sm font-medium text-[var(--text)]">
                No batch expiry records yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Enable expiry tracking on products or in Workspace settings to record batch numbers and expiry dates on stock receipts.
              </p>
            </div>
          ) : (
            <div className="bizora-thin-scroll overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]">
                    <th className="px-5 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">Batch</th>
                    <th className="px-4 py-3 font-medium">Expiry date</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 text-right font-medium">Receipt qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-row)]">
                  {expiryEntries.map(({movement, product, state}) => (
                    <tr key={movement.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                      <td className="px-5 py-3 font-medium text-[var(--text)]">
                        {product ? product.name : movement.product_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-[var(--text-muted)]">
                        {movement.batch_no ?? '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-[var(--text-soft)] tabular-nums">
                        {movement.expiry_date}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            state === 'expired'
                              ? 'text-[var(--negative)]'
                              : state === 'expiring_soon'
                                ? 'text-[var(--warning)]'
                                : 'text-[var(--positive)]'
                          }`}
                        >
                          {state === 'expired'
                            ? 'Expired'
                            : state === 'expiring_soon'
                              ? 'Expiring within 30d'
                              : 'Valid'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-[var(--text)] tabular-nums">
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
