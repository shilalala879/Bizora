import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {AlertTriangle, Loader2, X} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {usePhase3} from '../contexts/Phase3Context';
import {useToast} from '../contexts/ToastContext';
import {
  computeMovementUpdate,
  formatMoney,
  formatQuantity,
  roundMoney,
  subtractQuantities,
} from '../lib/inventoryMath';
import {adjustStockToCount, recordStockMovement} from '../lib/inventoryService';
import type {MovementType, Product} from '../types/database';

export type StockActionMode = 'add' | 'reduce' | 'count' | 'damaged' | 'return';

interface StockMovementModalProps {
  open: boolean;
  product: Product | null;
  initialMode?: StockActionMode;
  onClose: () => void;
  onSuccess?: () => void;
}

const ACTION_TABS: {mode: StockActionMode; label: string}[] = [
  {mode: 'add', label: 'Import / Add'},
  {mode: 'reduce', label: 'Export / Reduce'},
  {mode: 'count', label: 'Count adjust'},
  {mode: 'damaged', label: 'Damaged'},
  {mode: 'return', label: 'Return'},
];

export function StockMovementModal({
  open,
  product,
  initialMode = 'add',
  onClose,
  onSuccess,
}: StockMovementModalProps) {
  const {user, profile} = useAuth();
  const {selectedBusiness, selectedSettings} = useBusiness();
  const {suppliers, customers} = usePhase3();
  const {addToast} = useToast();

  const [mode, setMode] = useState<StockActionMode>(initialMode);
  const [returnDirection, setReturnDirection] = useState<'sale_return' | 'purchase_return'>(
    'sale_return'
  );
  const [addMovementType, setAddMovementType] = useState<
    'stock_import' | 'purchase_receipt' | 'adjustment_increase'
  >('stock_import');
  const [reduceMovementType, setReduceMovementType] = useState<
    'stock_export' | 'adjustment_decrease' | 'sale' | 'correction'
  >('stock_export');
  const [quantityInput, setQuantityInput] = useState('');
  const [countedInput, setCountedInput] = useState('');
  const [unitCostInput, setUnitCostInput] = useState('');
  const [partyName, setPartyName] = useState('');
  const [reason, setReason] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const submissionIdRef = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    if (!open || !product) return;
    setMode(initialMode);
    setAddMovementType('stock_import');
    setReduceMovementType('stock_export');
    setQuantityInput('');
    setCountedInput(String(product.current_stock));
    const defaultCost = product.avg_cost > 0 ? product.avg_cost : product.purchase_price;
    setUnitCostInput(String(defaultCost));
    setPartyName('');
    setReason('');
    setBatchNo('');
    setExpiryDate('');
    setError(null);
    submittingRef.current = false;
    submissionIdRef.current = crypto.randomUUID();
  }, [open, product, initialMode]);

  const allowNegativeStock = Boolean(selectedSettings?.allow_negative_stock);
  const showExpiryFields = Boolean(
    mode === 'add' || product?.expiry_tracked || selectedSettings?.enable_expiry_tracking
  );
  const symbol = selectedBusiness?.currency_symbol ?? '₹';

  const isSupplierContext =
    mode === 'add' || (mode === 'return' && returnDirection === 'purchase_return');
  const isCustomerContext =
    mode === 'reduce' || (mode === 'return' && returnDirection === 'sale_return');

  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.archived_at === null),
    [suppliers]
  );
  const activeCustomers = useMemo(
    () => customers.filter((c) => c.archived_at === null),
    [customers]
  );

  const preview = useMemo(() => {
    if (!product) return null;
    const parsedUnitCost = Number(unitCostInput);
    if (!Number.isFinite(parsedUnitCost) || parsedUnitCost < 0) return null;

    let movementType: MovementType = 'adjustment_increase';
    let signedQty = 0;

    if (mode === 'count') {
      const target = Number(countedInput);
      if (!Number.isFinite(target) || target < 0) return null;
      signedQty = subtractQuantities(target, product.current_stock);
      if (signedQty === 0) return null;
      movementType = signedQty > 0 ? 'adjustment_increase' : 'adjustment_decrease';
    } else {
      const qty = Number(quantityInput);
      if (!Number.isFinite(qty) || qty <= 0) return null;
      if (mode === 'add') {
        movementType = addMovementType;
        signedQty = qty;
      } else if (mode === 'reduce') {
        movementType = reduceMovementType;
        signedQty = -qty;
      } else if (mode === 'damaged') {
        movementType = 'damaged';
        signedQty = -qty;
      } else {
        movementType = returnDirection;
        signedQty = returnDirection === 'sale_return' ? qty : -qty;
      }
    }

    try {
      const result = computeMovementUpdate({
        currentStock: product.current_stock,
        currentAvgCost: product.avg_cost,
        movementType,
        quantityChange: signedQty,
        unitCost: parsedUnitCost,
        allowNegativeStock,
      });
      const totalValue = roundMoney(Math.abs(result.quantityChange) * result.unitCost);
      return {ok: true as const, result, movementType, totalValue};
    } catch (err) {
      return {
        ok: false as const,
        message: err instanceof Error ? err.message : 'Invalid stock adjustment.',
      };
    }
  }, [
    product,
    mode,
    quantityInput,
    countedInput,
    unitCostInput,
    addMovementType,
    reduceMovementType,
    returnDirection,
    allowNegativeStock,
  ]);

  if (!open || !product || !selectedBusiness || !user) return null;

  const ownerName = profile?.full_name?.trim() || user.email?.split('@')[0] || 'Owner';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);

    if (!reason.trim()) {
      setError('A reason is required for every inventory movement.');
      return;
    }

    const parsedCost = Number(unitCostInput);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setError('Enter a valid non-negative unit cost.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    let outcome: {movementId: string | null; error: string | null};

    try {
      if (mode === 'count') {
        const counted = Number(countedInput);
        if (!Number.isFinite(counted) || counted < 0) {
          setError('Counted quantity must be 0 or greater.');
          return;
        }
        outcome = await adjustStockToCount({
          businessId: selectedBusiness.id,
          ownerId: user.uid,
          ownerName,
          product,
          countedQuantity: counted,
          unitCost: parsedCost,
          reason: reason.trim(),
          batchNo: batchNo.trim() || null,
          expiryDate: expiryDate.trim() || null,
        });
      } else {
        const qty = Number(quantityInput);
        if (!Number.isFinite(qty) || qty <= 0) {
          setError('Enter a quantity greater than 0.');
          return;
        }

        let movementType: MovementType;
        let signedQty: number;
        let referenceType: string;

        if (mode === 'add') {
          movementType = addMovementType;
          signedQty = qty;
          referenceType = addMovementType === 'stock_import' ? 'stock_import' : 'manual_addition';
        } else if (mode === 'reduce') {
          movementType = reduceMovementType;
          signedQty = -qty;
          referenceType = reduceMovementType === 'stock_export' ? 'stock_export' : 'manual_reduction';
        } else if (mode === 'damaged') {
          movementType = 'damaged';
          signedQty = -qty;
          referenceType = 'damaged_writeoff';
        } else {
          movementType = returnDirection;
          signedQty = returnDirection === 'sale_return' ? qty : -qty;
          referenceType = returnDirection;
        }

        outcome = await recordStockMovement({
          movementId: submissionIdRef.current,
          businessId: selectedBusiness.id,
          ownerId: user.uid,
          ownerName,
          productId: product.id,
          movementType,
          quantityChange: signedQty,
          unitCost: parsedCost,
          reason: reason.trim(),
          partyName: partyName.trim() || null,
          referenceType,
          referenceId: null,
          batchNo: batchNo.trim() || null,
          expiryDate: expiryDate.trim() || null,
        });
      }

      if (outcome.error) {
        setError(outcome.error);
        submissionIdRef.current = crypto.randomUUID();
        return;
      }

      addToast({
        type: 'success',
        title: 'Stock movement recorded',
        description: `${product.name} updated with server timestamp.`,
      });
      onSuccess?.();
      onClose();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2
              id="stock-modal-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Stock movement · {product.name}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
              {product.product_code} · Current: {formatQuantity(product.current_stock)} {product.unit} · WAC {formatMoney(product.avg_cost, symbol)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Action tabs */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {ACTION_TABS.map((tab) => {
            const active = mode === tab.mode;
            return (
              <button
                key={tab.mode}
                type="button"
                onClick={() => {
                  setMode(tab.mode);
                  setError(null);
                  submissionIdRef.current = crypto.randomUUID();
                }}
                className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'add' && (
            <div>
              <label
                htmlFor="stock-add-type"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Import / receipt type
              </label>
              <select
                id="stock-add-type"
                value={addMovementType}
                onChange={(e) =>
                  setAddMovementType(
                    e.target.value as 'stock_import' | 'purchase_receipt' | 'adjustment_increase'
                  )
                }
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="stock_import">Stock Import (In · updates WAC)</option>
                <option value="purchase_receipt">Purchase receipt (updates WAC)</option>
                <option value="adjustment_increase">Adjustment increase (updates WAC)</option>
              </select>
            </div>
          )}

          {mode === 'reduce' && (
            <div>
              <label
                htmlFor="stock-reduce-type"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Export / reduction type
              </label>
              <select
                id="stock-reduce-type"
                value={reduceMovementType}
                onChange={(e) =>
                  setReduceMovementType(
                    e.target.value as
                      | 'stock_export'
                      | 'adjustment_decrease'
                      | 'sale'
                      | 'correction'
                  )
                }
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="stock_export">Stock Export (Out)</option>
                <option value="adjustment_decrease">Adjustment decrease</option>
                <option value="sale">Manual sale dispatch</option>
                <option value="correction">Stock correction</option>
              </select>
            </div>
          )}

          {mode === 'return' && (
            <div>
              <label
                htmlFor="stock-return-type"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Return direction
              </label>
              <select
                id="stock-return-type"
                value={returnDirection}
                onChange={(e) =>
                  setReturnDirection(e.target.value as 'sale_return' | 'purchase_return')
                }
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="sale_return">Customer sale return (+ stock)</option>
                <option value="purchase_return">Return to supplier (- stock)</option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {mode === 'count' ? (
              <div>
                <label
                  htmlFor="stock-counted-qty"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Physical counted quantity ({product.unit})
                </label>
                <input
                  id="stock-counted-qty"
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  value={countedInput}
                  onChange={(e) => setCountedInput(e.target.value)}
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="stock-qty-change"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Quantity ({product.unit})
                </label>
                <input
                  id="stock-qty-change"
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  placeholder="0"
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="stock-unit-cost"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {mode === 'add' ? `Purchase cost per ${product.unit} (${symbol})` : `Unit cost (${symbol})`}
              </label>
              <input
                id="stock-unit-cost"
                type="number"
                step="0.01"
                min="0"
                required
                value={unitCostInput}
                onChange={(e) => setUnitCostInput(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {(isSupplierContext || isCustomerContext) && (
            <div>
              <label
                htmlFor="stock-party-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isSupplierContext ? 'Supplier name (optional)' : 'Customer / recipient name (optional)'}
              </label>
              <input
                id="stock-party-name"
                type="text"
                maxLength={120}
                list={isSupplierContext ? 'bizora-suppliers-list' : 'bizora-customers-list'}
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder={
                  isSupplierContext
                    ? 'Select or type supplier name'
                    : 'Select or type customer / destination'
                }
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {isSupplierContext && activeSuppliers.length > 0 && (
                <datalist id="bizora-suppliers-list">
                  {activeSuppliers.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              )}
              {isCustomerContext && activeCustomers.length > 0 && (
                <datalist id="bizora-customers-list">
                  {activeCustomers.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="stock-reason"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Reason / notes (required)
            </label>
            <input
              id="stock-reason"
              type="text"
              maxLength={240}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                mode === 'damaged'
                  ? 'e.g., Water damage during transit'
                  : mode === 'count'
                    ? 'e.g., Monthly physical stock audit'
                    : mode === 'add'
                      ? 'e.g., Fresh stock import from supplier'
                      : 'e.g., Dispatched to branch / client order'
              }
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {showExpiryFields && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="stock-batch-no"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Batch number (optional)
                </label>
                <input
                  id="stock-batch-no"
                  type="text"
                  maxLength={64}
                  value={batchNo}
                  onChange={(e) => setBatchNo(e.target.value)}
                  placeholder="BATCH-01"
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="stock-expiry-date"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Expiry date (optional)
                </label>
                <input
                  id="stock-expiry-date"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {/* Live WAC, Total Value & Stock Preview */}
          {preview && (
            <div
              className={`rounded-lg border p-3 text-xs ${
                preview.ok
                  ? 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300'
              }`}
            >
              {preview.ok ? (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Resulting stock:{' '}
                      <strong className="font-mono tabular-nums">
                        {formatQuantity(preview.result.newStock)} {product.unit}
                      </strong>{' '}
                      ({preview.result.quantityChange > 0 ? '+' : ''}
                      {formatQuantity(preview.result.quantityChange)})
                    </span>
                    <span>
                      Projected WAC:{' '}
                      <strong className="font-mono tabular-nums">
                        {formatMoney(preview.result.newAvgCost, symbol)}
                      </strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Total value:{' '}
                      <strong className="font-mono text-slate-700 tabular-nums dark:text-slate-200">
                        {formatMoney(preview.totalValue, symbol)}
                      </strong>
                    </span>
                    <span>Timestamp recorded automatically in IST</span>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{preview.message}</span>
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (preview !== null && !preview.ok)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Confirm movement</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
