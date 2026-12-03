import {useMemo, useState, type ChangeEvent, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Eye,
  Image as ImageIcon,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase3} from '../contexts/Phase3Context';
import {useToast} from '../contexts/ToastContext';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {StockMovementModal} from '../components/StockMovementModal';
import {
  PRODUCT_UNITS,
  computeMargin,
  formatMoney,
  formatQuantity,
  getStockStatus,
} from '../lib/inventoryMath';
import {
  createProduct,
  sanitizeProductImageUrl,
  toggleArchiveProduct,
  updateProductDetails,
  uploadProductImage,
  validateProductImageFile,
} from '../lib/inventoryService';
import type {Product} from '../types/database';

type StockFilter = 'all' | 'in_stock' | 'low' | 'out' | 'archived';
type SortOption =
  | 'name_asc'
  | 'name_desc'
  | 'price_asc'
  | 'price_desc'
  | 'stock_asc'
  | 'stock_desc'
  | 'newest';

const PAGE_SIZE = 12;

function suggestNextSku(products: readonly Product[]): string {
  const num = products.length + 1;
  return `PRD-${String(num).padStart(3, '0')}`;
}

export function ProductsPage() {
  const {user, profile} = useAuth();
  const {selectedBusiness, selectedSettings} = useBusiness();
  const {products, categories, loading} = useInventory();
  const {suppliers} = usePhase3();
  const {addToast} = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('name_asc');
  const [page, setPage] = useState(1);

  // Add/Edit Product Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productCode, setProductCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [unitSelect, setUnitSelect] = useState<string>('pcs');
  const [customUnit, setCustomUnit] = useState('');
  const [barcode, setBarcode] = useState('');
  const [taxRate, setTaxRate] = useState('0');
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [expiryTracked, setExpiryTracked] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [openingStock, setOpeningStock] = useState('0');
  const [openingBatchNo, setOpeningBatchNo] = useState('');
  const [openingExpiryDate, setOpeningExpiryDate] = useState('');
  const [imagePath, setImagePath] = useState('');
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Quick Stock Modal & Archive Dialog
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [archiving, setArchiving] = useState(false);

  const productCategories = useMemo(
    () => categories.filter((c) => c.type === 'product'),
    [categories]
  );
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.archived_at === null),
    [suppliers]
  );

  const categoryMap = useMemo(() => {
    const map = new Map<string, {name: string; archived: boolean}>();
    for (const c of productCategories) {
      map.set(c.id, {name: c.name, archived: c.archived_at !== null});
    }
    return map;
  }, [productCategories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      const isArchived = p.archived_at !== null;
      if (stockFilter === 'archived') {
        if (!isArchived) return false;
      } else {
        if (isArchived) return false;
        const st = getStockStatus(p);
        if (stockFilter === 'in_stock' && st !== 'ok') return false;
        if (stockFilter === 'low' && st !== 'low') return false;
        if (stockFilter === 'out' && st !== 'out') return false;
      }

      if (categoryFilter !== 'all' && (p.category_id ?? 'none') !== categoryFilter) {
        return false;
      }

      if (q) {
        const hay = `${p.name} ${p.product_code} ${p.barcode ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      switch (sortBy) {
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'name_desc':
          return b.name.localeCompare(a.name);
        case 'price_asc':
          return a.selling_price - b.selling_price;
        case 'price_desc':
          return b.selling_price - a.selling_price;
        case 'stock_asc':
          return a.current_stock - b.current_stock;
        case 'stock_desc':
          return b.current_stock - a.current_stock;
        case 'newest':
          return b.created_at.localeCompare(a.created_at);
      }
    });
  }, [products, search, categoryFilter, stockFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedProducts = filteredProducts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  if (!selectedBusiness || !user) return null;

  const symbol = selectedBusiness.currency_symbol || '₹';
  const barcodeEnabled = selectedSettings?.enable_barcode !== false;
  const globalExpiryEnabled = Boolean(selectedSettings?.enable_expiry_tracking);
  const ownerName = profile?.full_name?.trim() || user.email?.split('@')[0] || 'Owner';

  const resetModal = () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setLocalPreviewUrl(null);
    setPendingImageFile(null);
    setImageError(null);
    setFormError(null);
  };

  const openCreateModal = () => {
    resetModal();
    setEditingProduct(null);
    setProductCode(suggestNextSku(products));
    setName('');
    setDescription('');
    setCategoryId('');
    setPurchasePrice('0');
    setSellingPrice('0');
    setUnitSelect('pcs');
    setCustomUnit('');
    setBarcode('');
    setTaxRate(selectedSettings?.default_tax_enabled ? '18' : '0');
    setTaxInclusive(false);
    setLowStockThreshold('5');
    setExpiryTracked(globalExpiryEnabled);
    setSupplierId('');
    setOpeningStock('0');
    setOpeningBatchNo('');
    setOpeningExpiryDate('');
    setImagePath('');
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    resetModal();
    setEditingProduct(product);
    setProductCode(product.product_code);
    setName(product.name);
    setDescription(product.description ?? '');
    setCategoryId(product.category_id ?? '');
    setPurchasePrice(String(product.purchase_price));
    setSellingPrice(String(product.selling_price));
    const isStandardUnit = (PRODUCT_UNITS as readonly string[]).includes(product.unit);
    setUnitSelect(isStandardUnit ? product.unit : 'custom');
    setCustomUnit(isStandardUnit ? '' : product.unit);
    setBarcode(product.barcode ?? '');
    setTaxRate(String(product.tax_rate));
    setTaxInclusive(product.tax_inclusive);
    setLowStockThreshold(String(product.low_stock_threshold));
    setExpiryTracked(product.expiry_tracked);
    setSupplierId(product.supplier_id ?? '');
    setOpeningStock('0');
    setOpeningBatchNo('');
    setOpeningExpiryDate('');
    setImagePath(product.image_path ?? '');
    setModalOpen(true);
  };

  const handleImageFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setImageError(null);
    if (!file) return;
    const err = validateProductImageFile(file);
    if (err) {
      setImageError(err);
      return;
    }
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setPendingImageFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedPurchase = Number(purchasePrice);
    const parsedSell = Number(sellingPrice);
    const parsedTax = Number(taxRate);
    const parsedThreshold = Number(lowStockThreshold);
    const parsedOpening = Number(openingStock);
    const resolvedUnit = unitSelect === 'custom' ? customUnit.trim() : unitSelect;

    if (!name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    if (!productCode.trim()) {
      setFormError('Product code is required.');
      return;
    }
    if (!resolvedUnit) {
      setFormError('Enter a unit name or choose a standard unit.');
      return;
    }
    if (
      !Number.isFinite(parsedPurchase) ||
      parsedPurchase < 0 ||
      !Number.isFinite(parsedSell) ||
      parsedSell < 0
    ) {
      setFormError('Purchase price and selling price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 100) {
      setFormError('Tax rate must be between 0 and 100%.');
      return;
    }
    if (!Number.isFinite(parsedThreshold) || parsedThreshold < 0) {
      setFormError('Low stock threshold must be 0 or greater.');
      return;
    }
    if (!editingProduct && (!Number.isFinite(parsedOpening) || parsedOpening < 0)) {
      setFormError('Opening stock must be 0 or greater.');
      return;
    }
    if (imagePath.trim() && !sanitizeProductImageUrl(imagePath)) {
      setFormError('Enter a valid https:// image URL or upload an image file.');
      return;
    }

    setSaving(true);
    let finalImagePath = sanitizeProductImageUrl(imagePath);

    if (pendingImageFile) {
      const targetId = editingProduct?.id ?? crypto.randomUUID();
      const uploadRes = await uploadProductImage(selectedBusiness.id, targetId, pendingImageFile);
      if (uploadRes.error) {
        setSaving(false);
        setFormError(
          `Image upload failed: ${uploadRes.error}. You can clear the file or paste an https:// image URL.`
        );
        return;
      }
      finalImagePath = uploadRes.url;
    }

    const input = {
      product_code: productCode.trim().toUpperCase(),
      name: name.trim(),
      description: description.trim() || null,
      category_id: categoryId || null,
      purchase_price: parsedPurchase,
      selling_price: parsedSell,
      unit: resolvedUnit,
      barcode: barcodeEnabled ? barcode.trim() || null : editingProduct?.barcode ?? null,
      image_path: finalImagePath,
      tax_rate: parsedTax,
      tax_inclusive: taxInclusive,
      low_stock_threshold: parsedThreshold,
      expiry_tracked: expiryTracked,
      supplier_id: supplierId || null,
      opening_stock: editingProduct ? undefined : parsedOpening,
      opening_batch_no: editingProduct ? undefined : openingBatchNo.trim() || null,
      opening_expiry_date: editingProduct ? undefined : openingExpiryDate.trim() || null,
    };

    const result = editingProduct
      ? await updateProductDetails({
          product: editingProduct,
          input,
          existingProducts: products,
        })
      : await createProduct({
          businessId: selectedBusiness.id,
          ownerId: user.uid,
          ownerName,
          input,
          existingProducts: products,
        });

    setSaving(false);

    if (result.error) {
      setFormError(result.error);
      return;
    }

    addToast({
      type: 'success',
      title: editingProduct ? 'Product updated' : 'Product created',
    });
    resetModal();
    setModalOpen(false);
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    const willArchive = archiveTarget.archived_at === null;
    setArchiving(true);
    const {error} = await toggleArchiveProduct(archiveTarget, willArchive);
    setArchiving(false);
    setArchiveTarget(null);
    if (error) {
      addToast({type: 'error', title: 'Action failed', description: error});
      return;
    }
    addToast({
      type: 'success',
      title: willArchive ? 'Product archived' : 'Product restored',
    });
  };

  const marginCheck = computeMargin(Number(sellingPrice) || 0, Number(purchasePrice) || 0);
  const activePreviewUrl = localPreviewUrl || sanitizeProductImageUrl(imagePath);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Products
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage SKUs, pricing, barcodes, and opening stock for {selectedBusiness.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/categories"
            className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Manage categories
          </Link>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            <span>Add product</span>
          </button>
        </div>
      </div>

      {/* Search, Filter & Sort Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by product name, SKU code, or barcode…"
            className="min-h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            {productCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived_at ? ' (Archived)' : ''}
              </option>
            ))}
          </select>

          <select
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value as StockFilter);
              setPage(1);
            }}
            aria-label="Filter by stock status"
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All active stock</option>
            <option value="in_stock">In stock</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
            <option value="archived">Archived</option>
          </select>

          <div className="flex items-center gap-1.5">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort products"
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="name_asc">Name (A–Z)</option>
              <option value="name_desc">Name (Z–A)</option>
              <option value="price_asc">Selling price (Low–High)</option>
              <option value="price_desc">Selling price (High–Low)</option>
              <option value="stock_asc">Stock (Low–High)</option>
              <option value="stock_desc">Stock (High–Low)</option>
              <option value="newest">Newest first</option>
            </select>
          </div>
        </div>
      </div>

      {/* Product Table & Mobile Cards */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading products…
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-12 text-center">
            <Package className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              {products.length === 0 ? 'No products added yet' : 'No matching products'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add your first product SKU with purchase cost, selling price, and optional opening stock.
            </p>
            {products.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                <span>Add your first product</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-5 py-3 font-medium">Product</th>
                    <th className="px-4 py-3 font-medium">SKU / Barcode</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 text-right font-medium">Cost (WAC)</th>
                    <th className="px-4 py-3 text-right font-medium">Selling price</th>
                    <th className="px-4 py-3 text-right font-medium">Stock</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pagedProducts.map((product) => {
                    const cat = product.category_id ? categoryMap.get(product.category_id) : undefined;
                    const stockStatus = getStockStatus(product);
                    const isArchived = product.archived_at !== null;
                    return (
                      <tr key={product.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                              {product.image_path ? (
                                <img
                                  src={product.image_path}
                                  alt={product.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <ImageIcon className="h-4 w-4 text-slate-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <Link
                                to={`/products/${product.id}`}
                                className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                              >
                                {product.name}
                              </Link>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Tax {product.tax_rate}%{' '}
                                {product.tax_inclusive ? '(incl.)' : '(excl.)'}
                                {product.expiry_tracked ? ' · Expiry tracked' : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-700 dark:text-slate-300">
                          <p>{product.product_code}</p>
                          {barcodeEnabled && product.barcode && (
                            <p className="text-[11px] text-slate-400">{product.barcode}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                          {cat ? `${cat.name}${cat.archived ? ' (Archived)' : ''}` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                          {formatMoney(product.avg_cost > 0 ? product.avg_cost : product.purchase_price, symbol)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                          {formatMoney(product.selling_price, symbol)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              stockStatus === 'out'
                                ? 'text-rose-600 dark:text-rose-400'
                                : stockStatus === 'low'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {formatQuantity(product.current_stock)} {product.unit}
                          </span>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isArchived
                              ? 'Archived'
                              : stockStatus === 'out'
                                ? 'Out of stock'
                                : stockStatus === 'low'
                                  ? 'Low stock'
                                  : 'In stock'}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              to={`/products/${product.id}`}
                              title="View details & movements"
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>View</span>
                            </Link>
                            {!isArchived && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setStockModalProduct(product)}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" />
                                  <span>Stock</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(product)}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                  <span>Edit</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(product)}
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

            {/* Mobile Card List */}
            <div className="divide-y divide-slate-200 lg:hidden dark:divide-slate-800">
              {pagedProducts.map((product) => {
                const cat = product.category_id ? categoryMap.get(product.category_id) : undefined;
                const stockStatus = getStockStatus(product);
                const isArchived = product.archived_at !== null;
                return (
                  <div key={product.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                          {product.image_path ? (
                            <img
                              src={product.image_path}
                              alt={product.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="h-4 w-4 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <Link
                            to={`/products/${product.id}`}
                            className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100"
                          >
                            {product.name}
                          </Link>
                          <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {product.product_code}
                            {cat ? ` · ${cat.name}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatMoney(product.selling_price, symbol)}
                        </p>
                        <p
                          className={`font-mono text-xs font-medium tabular-nums ${
                            stockStatus === 'out'
                              ? 'text-rose-600 dark:text-rose-400'
                              : stockStatus === 'low'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatQuantity(product.current_stock)} {product.unit}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/products/${product.id}`}
                        className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                      >
                        Details
                      </Link>
                      {!isArchived && (
                        <>
                          <button
                            type="button"
                            onClick={() => setStockModalProduct(product)}
                            className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-indigo-600 dark:border-slate-700 dark:text-indigo-400"
                          >
                            Adjust stock
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(product)}
                            className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                          >
                            Edit
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setArchiveTarget(product)}
                        className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-rose-600 dark:border-slate-700 dark:text-rose-400"
                      >
                        {isArchived ? 'Restore' : 'Archive'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <span>
                  Page {safePage} of {totalPages} ({filteredProducts.length} products)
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

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <h2
                id="product-modal-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingProduct ? `Edit · ${editingProduct.name}` : 'Add product'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  resetModal();
                  setModalOpen(false);
                }}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="mt-5 space-y-5">
              {/* Image Upload & Preview */}
              <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                  {activePreviewUrl ? (
                    <img
                      src={activePreviewUrl}
                      alt="Product preview"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload image (JPG/PNG/WEBP, max 2MB)</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleImageFileChange}
                        className="sr-only"
                      />
                    </label>
                    {(activePreviewUrl || pendingImageFile) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
                          setLocalPreviewUrl(null);
                          setPendingImageFile(null);
                          setImagePath('');
                          setImageError(null);
                        }}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="url"
                    maxLength={500}
                    value={imagePath}
                    onChange={(e) => setImagePath(e.target.value)}
                    placeholder="Or paste an https:// image URL (optional)"
                    className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  {imageError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{imageError}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="prd-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Product name
                  </label>
                  <input
                    id="prd-name"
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
                    htmlFor="prd-code"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Product code (SKU)
                  </label>
                  <input
                    id="prd-code"
                    type="text"
                    maxLength={40}
                    required
                    value={productCode}
                    onChange={(e) => setProductCode(e.target.value.toUpperCase())}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prd-category"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Category
                  </label>
                  <select
                    id="prd-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="">Uncategorized</option>
                    {productCategories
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
                    htmlFor="prd-unit"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Unit
                  </label>
                  <div className="mt-1 flex gap-2">
                    <select
                      id="prd-unit"
                      value={unitSelect}
                      onChange={(e) => setUnitSelect(e.target.value)}
                      className="min-h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {PRODUCT_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                      <option value="custom">Custom unit…</option>
                    </select>
                    {unitSelect === 'custom' && (
                      <input
                        type="text"
                        maxLength={32}
                        required
                        value={customUnit}
                        onChange={(e) => setCustomUnit(e.target.value)}
                        placeholder="e.g., pack"
                        aria-label="Custom unit name"
                        className="min-h-10 w-32 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="prd-purchase-price"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Purchase price ({symbol})
                  </label>
                  <input
                    id="prd-purchase-price"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prd-selling-price"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Selling price ({symbol})
                  </label>
                  <input
                    id="prd-selling-price"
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
                    htmlFor="prd-tax-rate"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Tax rate (%)
                  </label>
                  <input
                    id="prd-tax-rate"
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

                <div>
                  <label
                    htmlFor="prd-low-threshold"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Low stock threshold
                  </label>
                  <input
                    id="prd-low-threshold"
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {barcodeEnabled && (
                  <div>
                    <label
                      htmlFor="prd-barcode"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Barcode (optional)
                    </label>
                    <input
                      id="prd-barcode"
                      type="text"
                      maxLength={64}
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="EAN / UPC / QR value"
                      className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="prd-supplier"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Default supplier (optional)
                  </label>
                  <select
                    id="prd-supplier"
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="">No default supplier</option>
                    {suppliers
                      .filter((s) => s.archived_at === null || s.id === supplierId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.supplier_code})
                          {s.archived_at ? ' (Archived)' : ''}
                        </option>
                      ))}
                    {activeSuppliers.length === 0 && !supplierId && (
                      <option value="" disabled>
                        Add suppliers in Suppliers menu
                      </option>
                    )}
                  </select>
                </div>

                {!editingProduct && (
                  <div>
                    <label
                      htmlFor="prd-opening-stock"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Opening stock (optional)
                    </label>
                    <input
                      id="prd-opening-stock"
                      type="number"
                      step="0.001"
                      min="0"
                      value={openingStock}
                      onChange={(e) => setOpeningStock(e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              {!editingProduct && Number(openingStock) > 0 && (expiryTracked || globalExpiryEnabled) && (
                <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
                  <div>
                    <label
                      htmlFor="prd-open-batch"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Opening batch no (optional)
                    </label>
                    <input
                      id="prd-open-batch"
                      type="text"
                      maxLength={64}
                      value={openingBatchNo}
                      onChange={(e) => setOpeningBatchNo(e.target.value)}
                      className="mt-1 min-h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prd-open-expiry"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Opening expiry date (optional)
                    </label>
                    <input
                      id="prd-open-expiry"
                      type="date"
                      value={openingExpiryDate}
                      onChange={(e) => setOpeningExpiryDate(e.target.value)}
                      className="mt-1 min-h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="prd-description"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Description (optional)
                </label>
                <textarea
                  id="prd-description"
                  rows={2}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap gap-6">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={taxInclusive}
                    onChange={(e) => setTaxInclusive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <span>Selling price is tax inclusive</span>
                </label>

                {(globalExpiryEnabled || expiryTracked) && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={expiryTracked}
                      onChange={(e) => setExpiryTracked(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                    />
                    <span>Track batch & expiry dates</span>
                  </label>
                )}
              </div>

              {/* Non-blocking margin warning */}
              {marginCheck.belowCost && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Heads up: Selling price ({formatMoney(Number(sellingPrice) || 0, symbol)}) is
                    lower than purchase price ({formatMoney(Number(purchasePrice) || 0, symbol)}).
                    You can still save if this is intentional.
                  </span>
                </div>
              )}

              {formError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    resetModal();
                    setModalOpen(false);
                  }}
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
                  <span>{editingProduct ? 'Save product' : 'Create product'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <StockMovementModal
        open={Boolean(stockModalProduct)}
        product={stockModalProduct}
        onClose={() => setStockModalProduct(null)}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={
          archiveTarget?.archived_at === null
            ? `Archive "${archiveTarget?.name}"?`
            : `Restore "${archiveTarget?.name}"?`
        }
        description={
          archiveTarget?.archived_at === null
            ? 'Archived products are excluded from active stock lists and valuation while preserving all historical movements.'
            : 'Restoring makes this product active again and resumes stock adjustments.'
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
