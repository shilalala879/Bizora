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
      <div className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        Loading product details…
      </div>
    );
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Package className="mx-auto h-8 w-8 text-slate-400" />
        <h1 className="mt-3 text-lg font-semibold text-slate-900 dark:text-slate-100">
          Product not found
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          This product may belong to another business workspace or does not exist.
        </p>
        <Link
          to="/products"
          className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to products</span>
        </Link>
      </div>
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/products"
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to products</span>
        </Link>

        {!isArchived && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openMovementModal('add')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <ArrowDownLeft className="h-4 w-4" />
              <span>Import stock</span>
            </button>
            <button
              type="button"
              onClick={() => openMovementModal('reduce')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowUpRight className="h-4 w-4" />
              <span>Export stock</span>
            </button>
            <button
              type="button"
              onClick={() => openMovementModal('count')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Adjust</span>
            </button>
          </div>
        )}
      </div>

      {/* Product Summary Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
            {product.image_path ? (
              <img
                src={product.image_path}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon className="h-8 w-8 text-slate-400" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {product.name}
              </h1>
              {isArchived && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                  Archived
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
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
                      className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      {supplier.name}
                    </Link>
                  </span>
                </>
              )}
            </div>

            {product.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300">{product.description}</p>
            )}
          </div>
        </div>

        {/* Key Stock & Cost Metrics */}
        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Current stock</p>
            <p
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                stockStatus === 'out'
                  ? 'text-rose-600 dark:text-rose-400'
                  : stockStatus === 'low'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {formatQuantity(product.current_stock)} {product.unit}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Threshold: {formatQuantity(product.low_stock_threshold)} {product.unit} ·{' '}
              {stockStatus === 'out'
                ? 'Out of stock'
                : stockStatus === 'low'
                  ? 'Low stock'
                  : 'In stock'}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Weighted Average Cost</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {formatMoney(product.avg_cost, symbol)}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              Valuation: {formatMoney(valuation, symbol)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Selling price</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {formatMoney(product.selling_price, symbol)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Tax {product.tax_rate}% {product.tax_inclusive ? 'inclusive' : 'exclusive'}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Unit margin (vs purchase)</p>
            <p
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                margin.belowCost
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {formatMoney(margin.marginAmount, symbol)}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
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
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Current Stock
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {formatQuantity(stockSummary.currentStock)} {product.unit}
            </p>
            {stockSummary.openingStock > 0 && (
              <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                Opening: {formatQuantity(stockSummary.openingStock)} {product.unit}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Total Stock Imported
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
              +{formatQuantity(stockSummary.totalImported)} {product.unit}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Excludes opening stock
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Total Stock Exported
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-rose-600 tabular-nums dark:text-rose-400">
              -{formatQuantity(stockSummary.totalExported)} {product.unit}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Sales, exports &amp; write-offs
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Last Import Date (IST)
            </p>
            <p className="mt-1 font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100">
              {stockSummary.lastImportAt ? formatDateTimeIST(stockSummary.lastImportAt) : 'No imports yet'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Last Export Date (IST)
            </p>
            <p className="mt-1 font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100">
              {stockSummary.lastExportAt ? formatDateTimeIST(stockSummary.lastExportAt) : 'No exports yet'}
            </p>
          </div>
        </section>
      )}

      {/* Movement History */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Stock movement ledger
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Append-only movement history (Asia/Kolkata IST) · Ledger sum:{' '}
              <span className="font-mono tabular-nums">
                {formatQuantity(movementSum)} {product.unit}
              </span>
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {filteredMovements.length === productMovements.length
              ? `${productMovements.length} entries`
              : `${filteredMovements.length} of ${productMovements.length} entries`}
          </span>
        </div>

        {/* Filters & Search */}
        <div className="border-b border-slate-200 px-6 py-3.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search reason, supplier/customer, batch, user…"
                aria-label="Search stock movements"
                className="min-h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <select
              value={datePreset}
              onChange={(e) => {
                setDatePreset(e.target.value as StockDatePreset);
                setPage(1);
              }}
              aria-label="Filter by date range"
              className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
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
              className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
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
                className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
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
                  className="text-[11px] text-slate-500 dark:text-slate-400"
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
                  className="min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="ledger-date-to"
                  className="text-[11px] text-slate-500 dark:text-slate-400"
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
                  className="min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                />
              </div>
            </div>
          )}
        </div>

        {productMovements.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No stock movements recorded for this product yet.
          </div>
        ) : filteredMovements.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No stock movements match the selected date, type, or search filters.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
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
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pagedMovements.map((m) => {
                    const tone = getMovementTone(m);
                    const unitLabel = m.unit || product.unit;
                    const badgeClasses =
                      tone === 'in'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : tone === 'out'
                          ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';

                    return (
                      <tr key={m.id}>
                        <td className="px-5 py-3 font-mono whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-400">
                          {m.formatted_ist_datetime}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${badgeClasses}`}
                          >
                            {MOVEMENT_TYPE_LABELS[m.movement_type]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap text-emerald-600 tabular-nums dark:text-emerald-400">
                          {m.resolved_quantity_in > 0
                            ? `+${formatQuantity(m.resolved_quantity_in)} ${unitLabel}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap text-rose-600 tabular-nums dark:text-rose-400">
                          {m.resolved_quantity_out > 0
                            ? `-${formatQuantity(m.resolved_quantity_out)} ${unitLabel}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold whitespace-nowrap text-slate-900 tabular-nums dark:text-slate-100">
                          {formatQuantity(m.running_balance)} {unitLabel}
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap text-slate-700 tabular-nums dark:text-slate-300">
                          <div>{formatMoney(m.unit_cost, symbol)}</div>
                          {m.resolved_total_value > 0 && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Val: {formatMoney(m.resolved_total_value, symbol)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          <div>{m.reason}</div>
                          {m.party_name && (
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              Party: {m.party_name}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono whitespace-nowrap text-slate-500 dark:text-slate-400">
                          {m.batch_no || m.expiry_date
                            ? `${m.batch_no ?? '—'}${m.expiry_date ? ` (${m.expiry_date})` : ''}`
                            : '—'}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-slate-600 dark:text-slate-400">
                          {m.created_by_name ?? 'Owner'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
              {pagedMovements.map((m) => {
                const tone = getMovementTone(m);
                const unitLabel = m.unit || product.unit;
                const badgeClasses =
                  tone === 'in'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : tone === 'out'
                      ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
                      : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';

                return (
                  <div key={m.id} className="space-y-2 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${badgeClasses}`}
                      >
                        {MOVEMENT_TYPE_LABELS[m.movement_type]}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {m.formatted_ist_datetime}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                      <div>
                        {m.resolved_quantity_in > 0 ? (
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            In: +{formatQuantity(m.resolved_quantity_in)} {unitLabel}
                          </span>
                        ) : (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            Out: -{formatQuantity(m.resolved_quantity_out)} {unitLabel}
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        Bal: {formatQuantity(m.running_balance)} {unitLabel}
                      </div>
                    </div>

                    <p className="text-slate-700 dark:text-slate-300">{m.reason}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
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
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Batch: {m.batch_no ?? '—'}
                        {m.expiry_date ? ` · Exp: ${m.expiry_date}` : ''}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <span>
                  Page {safePage} of {totalPages}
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

      <StockMovementModal
        open={stockModalOpen}
        product={product}
        initialMode={stockModalMode}
        onClose={() => setStockModalOpen(false)}
      />
    </div>
  );
}
