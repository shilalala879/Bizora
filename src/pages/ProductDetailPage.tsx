import {useMemo, useState} from 'react';
import {Link, useParams} from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Package,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase3} from '../contexts/Phase3Context';
import {StockMovementModal, type StockActionMode} from '../components/StockMovementModal';
import {StockStatusBadge} from '../components/StockStatusBadge';
import {
  MOVEMENT_TYPE_LABELS,
  computeMargin,
  computeProductStockSummary,
  computeProductValuation,
  enrichProductMovementsWithBalance,
  filterProductMovements,
  formatDateTimeIST,
  formatMoney,
  formatQuantity,
  getMovementTone,
  getStockStatus,
  sumMovementsQuantity,
  type StockDatePreset,
  type StockMovementFilterGroup,
} from '../lib/inventoryMath';
import type {InventoryMovement} from '../types/database';

const PAGE_SIZE = 15;

const DATE_PRESET_OPTIONS: {value: StockDatePreset; label: string}[] = [
  {value: 'all', label: 'All time'},
  {value: 'today', label: 'Today'},
  {value: 'yesterday', label: 'Yesterday'},
  {value: 'last_7_days', label: 'Last 7 days'},
  {value: 'last_30_days', label: 'Last 30 days'},
  {value: 'this_month', label: 'This month'},
  {value: 'previous_month', label: 'Previous month'},
  {value: 'custom', label: 'Custom date range'},
];

const MOVEMENT_FILTER_OPTIONS: {value: StockMovementFilterGroup; label: string}[] = [
  {value: 'all', label: 'All movement types'},
  {value: 'stock_import', label: 'Stock Import'},
  {value: 'stock_export', label: 'Stock Export'},
  {value: 'sales', label: 'Sales'},
  {value: 'purchases', label: 'Purchases'},
  {value: 'returns', label: 'Returns'},
  {value: 'adjustments', label: 'Adjustments'},
  {value: 'opening', label: 'Opening Stock'},
];

function getMovementBadgeClasses(
  movement: Pick<InventoryMovement, 'movement_type' | 'quantity_change'>
): string {
  if (
    movement.movement_type === 'adjustment_increase' ||
    movement.movement_type === 'adjustment_decrease' ||
    movement.movement_type === 'correction'
  ) {
    return 'border-[var(--stock-badge-adj-border)] bg-[var(--stock-badge-adj-bg)] text-[var(--stock-badge-adj-text)]';
  }
  if (movement.movement_type === 'opening') {
    return 'border-[var(--stock-badge-open-border)] bg-[var(--stock-badge-open-bg)] text-[var(--stock-badge-open-text)]';
  }
  const tone = getMovementTone(movement);
  if (tone === 'in') {
    return 'border-[var(--stock-badge-in-border)] bg-[var(--stock-badge-in-bg)] text-[var(--stock-badge-in-text)]';
  }
  if (tone === 'out') {
    return 'border-[var(--stock-badge-out-border)] bg-[var(--stock-badge-out-bg)] text-[var(--stock-badge-out-text)]';
  }
  return 'border-[var(--stock-badge-open-border)] bg-[var(--stock-badge-open-bg)] text-[var(--stock-badge-open-text)]';
}

export function ProductDetailPage() {
  const {productId} = useParams<{productId: string}>();
  const {selectedBusiness} = useBusiness();
  const {products, categories, movements, loading} = useInventory();
  const {suppliers} = usePhase3();

  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockModalMode, setStockModalMode] = useState<StockActionMode>('add');
  const [datePreset, setDatePreset] = useState<StockDatePreset>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [movementFilter, setMovementFilter] = useState<StockMovementFilterGroup>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const product = useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [products, productId]
  );

  const productMovements = useMemo(
    () => movements.filter((m) => m.product_id === productId),
    [movements, productId]
  );

  const enrichedMovements = useMemo(
    () => enrichProductMovementsWithBalance(productMovements),
    [productMovements]
  );

  const filteredMovements = useMemo(
    () =>
      filterProductMovements(enrichedMovements, {
        datePreset,
        customStart: customStartDate,
        customEnd: customEndDate,
        movementFilter,
        search: searchQuery,
      }),
    [enrichedMovements, datePreset, customStartDate, customEndDate, movementFilter, searchQuery]
  );

  const stockSummary = useMemo(
    () =>
      product
        ? computeProductStockSummary(product, productMovements)
        : null,
    [product, productMovements]
  );

  const category = useMemo(() => {
    if (!product?.category_id) return null;
    return categories.find((c) => c.id === product.category_id) ?? null;
  }, [categories, product]);

  const supplier = useMemo(() => {
    if (!product?.supplier_id) return null;
    return suppliers.find((s) => s.id === product.supplier_id) ?? null;
  }, [suppliers, product]);

  if (!selectedBusiness) return null;

  if (loading) {
    return (
      <>
        <StockPageBackdrop />
        <div className="bizora-stock-panel mx-auto max-w-5xl p-8 text-center text-sm text-[var(--text-muted)]">
          Loading product details…
        </div>
      </>
    );
  }

  if (!product) {
    return (
      <>
        <StockPageBackdrop />
        <div className="bizora-stock-panel mx-auto max-w-xl p-8 text-center">
          <Package className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <h1 className="mt-3 text-lg font-semibold text-[#0F1F1A] dark:text-white">
            Product not found
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            This product may belong to another business workspace or does not exist.
          </p>
          <Link
            to="/products"
            className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to products</span>
          </Link>
        </div>
      </>
    );
  }

  const symbol = selectedBusiness.currency_symbol || '₹';
  const stockStatus = getStockStatus(product);
  const valuation = computeProductValuation(product);
  const margin = computeMargin(product.selling_price, product.purchase_price);
  const movementSum = sumMovementsQuantity(productMovements);
  const isArchived = product.archived_at !== null;
  const hasActiveFilters =
    datePreset !== 'all' || movementFilter !== 'all' || searchQuery.trim().length > 0;

  const totalPages = Math.max(1, Math.ceil(filteredMovements.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedMovements = filteredMovements.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const openMovementModal = (initial: StockActionMode) => {
    setStockModalMode(initial);
    setStockModalOpen(true);
  };

  const resetFilters = () => {
    setDatePreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setMovementFilter('all');
    setSearchQuery('');
    setPage(1);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <StockPageBackdrop />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/products"
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[#0B3B2E] dark:hover:text-[#84E01A]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to products</span>
        </Link>

        {!isArchived && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openMovementModal('add')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] shadow-xs transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#84E01A]"
            >
              <ArrowDownLeft className="h-4 w-4" />
              <span>Import stock</span>
            </button>
            <button
              type="button"
              onClick={() => openMovementModal('reduce')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3.5 py-2 text-xs font-semibold text-[#0F1F1A] transition-colors hover:border-[#84E01A]/45 hover:bg-[var(--glass-hover-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#84E01A] dark:text-white"
            >
              <ArrowUpRight className="h-4 w-4" />
              <span>Export stock</span>
            </button>
            <button
              type="button"
              onClick={() => openMovementModal('count')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3.5 py-2 text-xs font-medium text-[#0F1F1A] transition-colors hover:border-[#84E01A]/45 hover:bg-[var(--glass-hover-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#84E01A] dark:text-white"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Adjust</span>
            </button>
          </div>
        )}
      </div>

      {/* Product Summary Card */}
      <section className="bizora-stock-panel p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--stock-divider)] bg-[#F8FAF9] dark:bg-white/5">
            {product.image_path ? (
              <img
                src={product.image_path}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon className="h-8 w-8 text-[var(--text-muted)]" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-[#0F1F1A] dark:text-white">
                {product.name}
              </h1>
              <StockStatusBadge status={stockStatus} archived={isArchived} />
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
              <span className="font-mono">SKU: {product.product_code}</span>
              {product.barcode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">Barcode: {product.barcode}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                Category:{' '}
                {category
                  ? `${category.name}${category.archived_at ? ' (Archived)' : ''}`
                  : 'Uncategorized'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Unit: {product.unit}</span>
              {supplier && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Supplier:{' '}
                    <Link
                      to={`/suppliers/${supplier.id}`}
                      className="font-semibold text-[#0B3B2E] hover:underline dark:text-[#84E01A]"
                    >
                      {supplier.name}
                    </Link>
                  </span>
                </>
              )}
            </div>

            {product.description && (
              <p className="text-sm text-[#0F1F1A]/85 dark:text-[#CFE0D8]">{product.description}</p>
            )}
          </div>
        </div>

        {/* Key Stock & Cost Metrics */}
        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[var(--stock-divider)] pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <div
            className={
              !isArchived && stockStatus === 'out'
                ? 'bizora-stock-glow-out rounded-xl border border-[#FF5C7A]/35 p-3 -m-3 sm:m-0'
                : !isArchived && stockStatus === 'low'
                  ? 'bizora-stock-glow-low rounded-xl border border-[#F59E0B]/35 p-3 -m-3 sm:m-0'
                  : ''
            }
          >
            <p className="text-xs text-[var(--text-muted)]">Current stock</p>
            <p
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                stockStatus === 'out'
                  ? 'text-[var(--stock-out-text)]'
                  : stockStatus === 'low'
                    ? 'text-[#B45309] dark:text-[#F59E0B]'
                    : 'text-[var(--stock-in-text)]'
              }`}
            >
              {formatQuantity(product.current_stock)} {product.unit}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
              <span>
                Threshold: {formatQuantity(product.low_stock_threshold)} {product.unit}
              </span>
              <StockStatusBadge status={stockStatus} archived={isArchived} />
            </div>
          </div>

          <div>
            <p className="text-xs text-[var(--text-muted)]">Weighted Average Cost</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#0F1F1A] tabular-nums dark:text-white">
              {formatMoney(product.avg_cost, symbol)}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              Valuation: {formatMoney(valuation, symbol)}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--text-muted)]">Selling price</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#0F1F1A] tabular-nums dark:text-white">
              {formatMoney(product.selling_price, symbol)}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Tax {product.tax_rate}% {product.tax_inclusive ? 'inclusive' : 'exclusive'}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--text-muted)]">Unit margin (vs purchase)</p>
            <p
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                margin.belowCost
                  ? 'text-[var(--stock-out-text)]'
                  : 'text-[#0F1F1A] dark:text-white'
              }`}
            >
              {formatMoney(margin.marginAmount, symbol)}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              Purchase: {formatMoney(product.purchase_price, symbol)}
              {margin.marginPercent !== null ? ` · ${margin.marginPercent}%` : ''}
            </p>
          </div>
        </div>
      </section>

      {/* Stock History Summary */}
      {stockSummary && (
        <section
          aria-label="Stock history summary"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="bizora-stock-card px-4 py-3.5">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Current Stock
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-[#0F1F1A] tabular-nums dark:text-white">
              {formatQuantity(stockSummary.currentStock)} {product.unit}
            </p>
            {stockSummary.openingStock > 0 && (
              <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                Opening: {formatQuantity(stockSummary.openingStock)} {product.unit}
              </p>
            )}
          </div>

          <div className="bizora-stock-card px-4 py-3.5">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Total Stock Imported
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-[var(--stock-in-text)] tabular-nums">
              +{formatQuantity(stockSummary.totalImported)} {product.unit}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Excludes opening stock
            </p>
          </div>

          <div className="bizora-stock-card px-4 py-3.5">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Total Stock Exported
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-[var(--stock-out-text)] tabular-nums">
              -{formatQuantity(stockSummary.totalExported)} {product.unit}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Sales, exports &amp; write-offs
            </p>
          </div>

          <div className="bizora-stock-card px-4 py-3.5">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Last Import Date (IST)
            </p>
            <p className="mt-1 font-mono text-xs font-medium text-[#0F1F1A] tabular-nums dark:text-white">
              {stockSummary.lastImportAt ? formatDateTimeIST(stockSummary.lastImportAt) : 'No imports yet'}
            </p>
          </div>

          <div className="bizora-stock-card px-4 py-3.5">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Last Export Date (IST)
            </p>
            <p className="mt-1 font-mono text-xs font-medium text-[#0F1F1A] tabular-nums dark:text-white">
              {stockSummary.lastExportAt ? formatDateTimeIST(stockSummary.lastExportAt) : 'No exports yet'}
            </p>
          </div>
        </section>
      )}

      {/* Movement History */}
      <section className="bizora-stock-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--stock-divider)] px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-base font-semibold text-[#0F1F1A] dark:text-white">
              Stock movement ledger
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Append-only movement history (Asia/Kolkata IST) · Ledger sum:{' '}
              <span className="font-mono tabular-nums">
                {formatQuantity(movementSum)} {product.unit}
              </span>
            </p>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            {filteredMovements.length === productMovements.length
              ? `${productMovements.length} entries`
              : `${filteredMovements.length} of ${productMovements.length} entries`}
          </span>
        </div>

        {/* Filters & Search */}
        <div className="border-b border-[var(--stock-divider)] px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:min-w-[220px] sm:flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--stock-placeholder)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search reason, supplier/customer, batch, user…"
                aria-label="Search stock movements"
                className="min-h-9 w-full rounded-xl border border-[var(--stock-input-border)] bg-[var(--stock-input-bg)] pr-3 pl-8 text-xs text-[#0F1F1A] placeholder:text-[var(--stock-placeholder)] transition-colors focus:border-[#84E01A] focus:outline-none focus:ring-2 focus:ring-[#84E01A] dark:text-white"
              />
            </div>

            <select
              value={datePreset}
              onChange={(e) => {
                setDatePreset(e.target.value as StockDatePreset);
                setPage(1);
              }}
              aria-label="Filter by date range"
              className="bizora-stock-select min-h-9 max-w-full rounded-xl border border-[var(--stock-input-border)] bg-[var(--stock-input-bg)] px-3 text-xs text-[#0F1F1A] transition-colors focus:border-[#84E01A] focus:outline-none focus:ring-2 focus:ring-[#84E01A] dark:text-white"
            >
              {DATE_PRESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={movementFilter}
              onChange={(e) => {
                setMovementFilter(e.target.value as StockMovementFilterGroup);
                setPage(1);
              }}
              aria-label="Filter by movement type"
              className="bizora-stock-select min-h-9 max-w-full rounded-xl border border-[var(--stock-input-border)] bg-[var(--stock-input-bg)] px-3 text-xs text-[#0F1F1A] transition-colors focus:border-[#84E01A] focus:outline-none focus:ring-2 focus:ring-[#84E01A] dark:text-white"
            >
              {MOVEMENT_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-9 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3 text-xs font-medium text-[#0F1F1A] transition-colors hover:border-[#84E01A]/45 hover:bg-[var(--glass-hover-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#84E01A] dark:text-white"
              >
                Reset
              </button>
            )}
          </div>

          {datePreset === 'custom' && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="ledger-date-from"
                  className="text-[11px] text-[var(--text-muted)]"
                >
                  From
                </label>
                <input
                  id="ledger-date-from"
                  type="date"
                  value={customStartDate}
                  onChange={(e) => {
                    setCustomStartDate(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-9 rounded-xl border border-[var(--stock-input-border)] bg-[var(--stock-input-bg)] px-2.5 font-mono text-xs text-[#0F1F1A] focus:border-[#84E01A] focus:outline-none focus:ring-2 focus:ring-[#84E01A] dark:text-white dark:[color-scheme:dark]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="ledger-date-to"
                  className="text-[11px] text-[var(--text-muted)]"
                >
                  To
                </label>
                <input
                  id="ledger-date-to"
                  type="date"
                  value={customEndDate}
                  min={customStartDate || undefined}
                  onChange={(e) => {
                    setCustomEndDate(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-9 rounded-xl border border-[var(--stock-input-border)] bg-[var(--stock-input-bg)] px-2.5 font-mono text-xs text-[#0F1F1A] focus:border-[#84E01A] focus:outline-none focus:ring-2 focus:ring-[#84E01A] dark:text-white dark:[color-scheme:dark]"
                />
              </div>
            </div>
          )}
        </div>

        {productMovements.length === 0 ? (
          <div className="p-10 text-center text-xs text-[var(--text-muted)]">
            No stock movements recorded for this product yet.
          </div>
        ) : filteredMovements.length === 0 ? (
          <div className="p-10 text-center text-xs text-[var(--text-muted)]">
            No stock movements match the selected date, type, or search filters.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--stock-divider)] bg-[var(--stock-thead-bg)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="px-5 py-3 font-medium">Date &amp; Time</th>
                    <th className="px-4 py-3 font-medium">Movement Type</th>
                    <th className="px-4 py-3 text-right font-medium">Quantity In</th>
                    <th className="px-4 py-3 text-right font-medium">Quantity Out</th>
                    <th className="px-4 py-3 text-right font-medium">Balance</th>
                    <th className="px-4 py-3 text-right font-medium">Unit Cost</th>
                    <th className="px-4 py-3 font-medium">Reason</th>
                    <th className="px-4 py-3 font-medium">Batch / Expiry</th>
                    <th className="px-5 py-3 font-medium">Recorded By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--stock-row-divider)]">
                  {pagedMovements.map((m) => {
                    const unitLabel = m.unit || product.unit;
                    const badgeClasses = getMovementBadgeClasses(m);

                    return (
                      <tr key={m.id} className="transition-colors hover:bg-[var(--stock-row-hover)]">
                        <td className="px-5 py-3 font-mono whitespace-nowrap text-[var(--text-muted)] tabular-nums">
                          {m.formatted_ist_datetime}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${badgeClasses}`}
                          >
                            {MOVEMENT_TYPE_LABELS[m.movement_type]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap text-[var(--stock-in-text)] tabular-nums">
                          {m.resolved_quantity_in > 0
                            ? `+${formatQuantity(m.resolved_quantity_in)} ${unitLabel}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap text-[var(--stock-out-text)] tabular-nums">
                          {m.resolved_quantity_out > 0
                            ? `-${formatQuantity(m.resolved_quantity_out)} ${unitLabel}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap text-[#0F1F1A] tabular-nums dark:text-white">
                          {formatQuantity(m.running_balance)} {unitLabel}
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap text-[#0F1F1A]/90 tabular-nums dark:text-[#ECF5F1]">
                          <div>{formatMoney(m.unit_cost, symbol)}</div>
                          {m.resolved_total_value > 0 && (
                            <div className="text-[10px] text-[var(--text-muted)]">
                              Val: {formatMoney(m.resolved_total_value, symbol)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[#0F1F1A]/90 dark:text-[#ECF5F1]">
                          <div>{m.reason}</div>
                          {m.party_name && (
                            <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                              Party: {m.party_name}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono whitespace-nowrap text-[var(--text-muted)]">
                          {m.batch_no || m.expiry_date
                            ? `${m.batch_no ?? '—'}${m.expiry_date ? ` (${m.expiry_date})` : ''}`
                            : '—'}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-[var(--text-muted)]">
                          {m.created_by_name ?? 'Owner'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="divide-y divide-[var(--stock-row-divider)] md:hidden">
              {pagedMovements.map((m) => {
                const unitLabel = m.unit || product.unit;
                const badgeClasses = getMovementBadgeClasses(m);

                return (
                  <div
                    key={m.id}
                    className="space-y-2 p-4 text-xs transition-colors hover:bg-[var(--stock-row-hover)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${badgeClasses}`}
                      >
                        {MOVEMENT_TYPE_LABELS[m.movement_type]}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        {m.formatted_ist_datetime}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                      <div>
                        {m.resolved_quantity_in > 0 ? (
                          <span className="font-semibold text-[var(--stock-in-text)]">
                            In: +{formatQuantity(m.resolved_quantity_in)} {unitLabel}
                          </span>
                        ) : (
                          <span className="font-semibold text-[var(--stock-out-text)]">
                            Out: -{formatQuantity(m.resolved_quantity_out)} {unitLabel}
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-[#0F1F1A] dark:text-white">
                        Bal: {formatQuantity(m.running_balance)} {unitLabel}
                      </div>
                    </div>

                    <p className="text-[#0F1F1A]/90 dark:text-[#ECF5F1]">{m.reason}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>
                        Cost: {formatMoney(m.unit_cost, symbol)}
                        {m.resolved_total_value > 0
                          ? ` (${formatMoney(m.resolved_total_value, symbol)})`
                          : ''}
                        {m.party_name ? ` · ${m.party_name}` : ''}
                      </span>
                      <span>By: {m.created_by_name ?? 'Owner'}</span>
                    </div>

                    {(m.batch_no || m.expiry_date) && (
                      <p className="font-mono text-[11px] text-[var(--text-muted)]">
                        Batch: {m.batch_no ?? '—'}
                        {m.expiry_date ? ` · Exp: ${m.expiry_date}` : ''}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-[var(--stock-divider)] px-5 py-3 text-xs text-[var(--text-muted)]">
                <span>
                  Page {safePage} of {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg)] px-2.5 py-1 text-[#0F1F1A] transition-colors hover:border-[#84E01A]/45 hover:bg-[var(--glass-hover-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#84E01A] disabled:opacity-45 dark:text-white"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg)] px-2.5 py-1 text-[#0F1F1A] transition-colors hover:border-[#84E01A]/45 hover:bg-[var(--glass-hover-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#84E01A] disabled:opacity-45 dark:text-white"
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

      <StockMovementModal
        open={stockModalOpen}
        product={product}
        initialMode={stockModalMode}
        onClose={() => setStockModalOpen(false)}
      />
    </div>
  );
}

function StockPageBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="bizora-stock-backdrop no-print pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      <div className="bizora-intel-grid absolute inset-0 hidden dark:block" />
      <div className="bizora-stock-glow-drift absolute inset-0 hidden dark:block" />
    </div>
  );
}
