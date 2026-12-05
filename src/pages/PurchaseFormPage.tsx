import {useEffect, useMemo, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {ArrowLeft, ClipboardCheck, Plus, Save, Trash2, UserPlus} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase3} from '../contexts/Phase3Context';
import {useToast} from '../contexts/ToastContext';
import {computeDocumentTotals, formatMoney} from '../lib/financeMath';
import {
  markPurchaseOrdered,
  savePurchaseDraft,
  type PurchaseDraftLineInput,
} from '../lib/phase3Service';
import {PartyFormModal} from '../components/PartyFormModal';
import type {DiscountType} from '../types/database';

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

interface EditablePurchaseLine extends PurchaseDraftLineInput {
  key: string;
}

export function PurchaseFormPage() {
  const {purchaseId} = useParams<{purchaseId: string}>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {user} = useAuth();
  const {selectedBusiness} = useBusiness();
  const {products} = useInventory();
  const {suppliers, purchases, purchaseItems} = usePhase3();
  const {showToast} = useToast();

  const existingPurchase = useMemo(
    () => (purchaseId ? purchases.find((p) => p.id === purchaseId) ?? null : null),
    [purchaseId, purchases]
  );
  const existingPurchaseItems = useMemo(
    () => (purchaseId ? purchaseItems.filter((i) => i.purchase_id === purchaseId) : []),
    [purchaseId, purchaseItems]
  );

  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIso());
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<DiscountType>('none');
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<EditablePurchaseLine[]>([]);

  const [quickSupplierOpen, setQuickSupplierOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  const activeProducts = useMemo(
    () => products.filter((p) => p.archived_at === null),
    [products]
  );
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.archived_at === null),
    [suppliers]
  );

  useEffect(() => {
    if (initialized) return;
    if (purchaseId && existingPurchase) {
      setSupplierId(existingPurchase.supplier_id);
      setSupplierInvoiceNo(existingPurchase.supplier_invoice_no ?? '');
      setPurchaseDate(existingPurchase.purchase_date);
      setInvoiceDiscountType(existingPurchase.invoice_discount_type);
      setInvoiceDiscountValue(String(existingPurchase.invoice_discount_value));
      setNotes(existingPurchase.notes ?? '');
      setLines(
        existingPurchaseItems.map((it) => ({
          key: it.id,
          id: it.id,
          product_id: it.product_id,
          description: it.description,
          unit: it.unit,
          quantity: it.quantity,
          unit_cost: it.unit_cost,
          discount_type: it.discount_type,
          discount_value: it.discount_value,
          tax_rate: it.tax_rate,
          tax_inclusive: it.tax_inclusive,
          batch_no: it.batch_no,
          expiry_date: it.expiry_date,
        }))
      );
      setInitialized(true);
    } else if (!purchaseId) {
      const preSup = searchParams.get('supplierId');
      if (preSup) setSupplierId(preSup);
      setInitialized(true);
    }
  }, [purchaseId, existingPurchase, existingPurchaseItems, searchParams, initialized]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId) ?? null,
    [suppliers, supplierId]
  );

  const gstRegistered = Boolean(selectedBusiness?.gst_registered);
  const sym = selectedBusiness?.currency_symbol ?? '₹';

  const totals = useMemo(() => {
    return computeDocumentTotals({
      lines: lines.map((l) => ({
        quantity: l.quantity,
        unit_price: l.unit_cost,
        discount_type: l.discount_type,
        discount_value: l.discount_value,
        tax_rate: l.tax_rate,
        tax_inclusive: l.tax_inclusive,
      })),
      gstRegistered,
      businessStateCode: selectedBusiness?.state_code ?? null,
      partyStateCode: selectedSupplier?.state_code ?? null,
      invoiceDiscountType,
      invoiceDiscountValue: Number(invoiceDiscountValue) || 0,
    });
  }, [
    lines,
    gstRegistered,
    selectedBusiness?.state_code,
    selectedSupplier?.state_code,
    invoiceDiscountType,
    invoiceDiscountValue,
  ]);

  if (purchaseId && existingPurchase && existingPurchase.status !== 'draft') {
    return (
      <div className="bizora-panel p-8 text-center">
        <p className="text-sm font-medium text-[var(--text)]">
          Only draft purchases can be edited. Use the purchase detail page to receive stock or
          record payments.
        </p>
        <Link
          to={`/purchases/${existingPurchase.id}`}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
        >
          View Purchase
        </Link>
      </div>
    );
  }

  const addProductLine = (productId: string) => {
    const prod = activeProducts.find((p) => p.id === productId);
    if (!prod) return;
    setLines((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        product_id: prod.id,
        description: prod.name,
        unit: prod.unit,
        quantity: 1,
        unit_cost: prod.purchase_price > 0 ? prod.purchase_price : prod.avg_cost,
        discount_type: 'none',
        discount_value: 0,
        tax_rate: gstRegistered ? prod.tax_rate : 0,
        tax_inclusive: gstRegistered ? prod.tax_inclusive : false,
        batch_no: null,
        expiry_date: null,
      },
    ]);
  };

  const updateLine = (key: string, patch: Partial<EditablePurchaseLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? {...l, ...patch} : l)));
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const validateAndSave = async (): Promise<string | null> => {
    setError(null);
    if (!selectedSupplier) {
      setError('Select a supplier before saving.');
      return null;
    }
    if (lines.length === 0) {
      setError('Add at least one product line.');
      return null;
    }
    for (const l of lines) {
      if (!Number.isFinite(l.quantity) || l.quantity <= 0) {
        setError(`Quantity must be greater than 0 for "${l.description}".`);
        return null;
      }
      if (!Number.isFinite(l.unit_cost) || l.unit_cost < 0) {
        setError(`Unit cost cannot be negative for "${l.description}".`);
        return null;
      }
    }
    if (!selectedBusiness || !user) return null;

    setSaving(true);
    try {
      const res = await savePurchaseDraft({
        purchaseId: existingPurchase?.id,
        business: selectedBusiness,
        ownerId: user.uid,
        supplier: selectedSupplier,
        supplierInvoiceNo: supplierInvoiceNo.trim() || null,
        purchaseDate,
        invoiceDiscountType,
        invoiceDiscountValue: Number(invoiceDiscountValue) || 0,
        notes: notes.trim() || null,
        lines,
        existingItems: existingPurchaseItems,
      });
      if (res.error) {
        setError(res.error);
        return null;
      }
      return res.purchaseId;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async () => {
    const id = await validateAndSave();
    if (id) {
      showToast('success', 'Purchase draft saved (no stock added yet).');
      navigate(`/purchases/${id}`);
    }
  };

  const handleSaveAndOrder = async () => {
    if (!selectedBusiness || !user) return;
    const id = await validateAndSave();
    if (!id) return;

    setSaving(true);
    try {
      const res = await markPurchaseOrdered({
        purchaseId: id,
        business: selectedBusiness,
        ownerId: user.uid,
      });
      if (res.error) {
        setError(res.error);
        showToast('error', res.error);
        navigate(`/purchases/${id}`, {replace: true});
        return;
      }
      showToast('success', `Purchase order ${res.purchaseNumber} placed.`);
      navigate(`/purchases/${id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/purchases')}
          className="bizora-btn-secondary inline-flex h-10 w-10 items-center justify-center"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            {purchaseId ? 'Edit Draft Purchase' : 'New Purchase Order'}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Draft & Ordered purchases do not affect stock until goods are received. Purchases are
            recorded as inventory asset (not expenses).
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm font-medium text-[var(--negative)]">
          {error}
        </div>
      )}

      <div className="bizora-panel grid grid-cols-1 gap-4 p-5 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs font-medium text-[var(--text-soft)]">
              Supplier *
            </label>
            <button
              type="button"
              onClick={() => setQuickSupplierOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Quick-Add Supplier
            </button>
          </div>
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
          >
            <option value="">Select supplier…</option>
            {activeSuppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.supplier_code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
            Supplier Bill / Invoice #
          </label>
          <input
            type="text"
            value={supplierInvoiceNo}
            onChange={(e) => setSupplierInvoiceNo(e.target.value)}
            maxLength={64}
            placeholder="Optional vendor bill #"
            className="bizora-input min-h-10 w-full px-3 py-2 font-mono text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
            Purchase Date *
          </label>
          <input
            type="date"
            value={purchaseDate}
            onChange={(e) => setPurchaseDate(e.target.value)}
            className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="bizora-panel p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Purchase Lines
          </h2>
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) addProductLine(e.target.value);
            }}
            className="bizora-input min-h-10 px-3 py-2 text-sm"
          >
            <option value="">+ Add Product…</option>
            {activeProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.product_code} · Cost {formatMoney(p.purchase_price, sym)})
              </option>
            ))}
          </select>
        </div>

        {lines.length === 0 ? (
          <div className="bizora-empty-state mt-4 rounded-xl py-10 text-center text-sm text-[var(--text-muted)]">
            <Plus className="mx-auto mb-1.5 h-6 w-6 text-[var(--text-faint)]" />
            Select a product above to add purchase line items.
          </div>
        ) : (
          <div className="bizora-thin-scroll mt-4 overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="px-3 py-2.5">Product</th>
                  <th className="w-24 px-2 py-2.5 text-right">Order Qty</th>
                  <th className="w-28 px-2 py-2.5 text-right">Unit Cost</th>
                  <th className="w-36 px-2 py-2.5">Discount</th>
                  {gstRegistered && <th className="w-28 px-2 py-2.5">Tax %</th>}
                  <th className="w-28 px-3 py-2.5 text-right">Line Total</th>
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-row)]">
                {lines.map((line, idx) => {
                  const computed = totals.lines[idx];
                  return (
                    <tr key={line.key} className="align-top">
                      <td className="px-3 py-3">
                        <input
                          type="text"
                          value={line.description}
                          onChange={(e) => updateLine(line.key, {description: e.target.value})}
                          className="bizora-input w-full rounded-lg px-2.5 py-1.5 text-xs font-medium"
                        />
                        <div className="mt-1.5 flex gap-2">
                          <input
                            type="text"
                            value={line.batch_no ?? ''}
                            onChange={(e) =>
                              updateLine(line.key, {batch_no: e.target.value || null})
                            }
                            placeholder="Batch # (opt)"
                            className="bizora-input w-28 rounded px-2 py-1 text-[11px]"
                          />
                          <input
                            type="date"
                            value={line.expiry_date ?? ''}
                            onChange={(e) =>
                              updateLine(line.key, {expiry_date: e.target.value || null})
                            }
                            title="Expiry date (optional)"
                            className="bizora-input rounded px-2 py-1 text-[11px]"
                          />
                        </div>
                      </td>
                      <td className="px-2 py-3">
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.key, {quantity: Number(e.target.value) || 0})
                          }
                          className="bizora-input w-full rounded-lg px-2 py-1.5 text-right font-mono tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.unit_cost}
                          onChange={(e) =>
                            updateLine(line.key, {unit_cost: Number(e.target.value) || 0})
                          }
                          className="bizora-input w-full rounded-lg px-2 py-1.5 text-right font-mono tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex gap-1">
                          <select
                            value={line.discount_type}
                            onChange={(e) =>
                              updateLine(line.key, {
                                discount_type: e.target.value as DiscountType,
                              })
                            }
                            className="bizora-input rounded-lg px-1.5 py-1.5 text-xs"
                          >
                            <option value="none">None</option>
                            <option value="percent">%</option>
                            <option value="fixed">{sym}</option>
                          </select>
                          {line.discount_type !== 'none' && (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={line.discount_value}
                              onChange={(e) =>
                                updateLine(line.key, {
                                  discount_value: Number(e.target.value) || 0,
                                })
                              }
                              className="bizora-input w-16 rounded-lg px-2 py-1.5 text-right font-mono tabular-nums"
                            />
                          )}
                        </div>
                      </td>
                      {gstRegistered && (
                        <td className="px-2 py-3">
                          <div className="space-y-1">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              value={line.tax_rate}
                              onChange={(e) =>
                                updateLine(line.key, {tax_rate: Number(e.target.value) || 0})
                              }
                              className="bizora-input w-full rounded-lg px-2 py-1.5 text-right font-mono tabular-nums"
                            />
                            <label className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                              <input
                                type="checkbox"
                                checked={line.tax_inclusive}
                                onChange={(e) =>
                                  updateLine(line.key, {tax_inclusive: e.target.checked})
                                }
                              />
                              Incl.
                            </label>
                          </div>
                        </td>
                      )}
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[var(--text)]">
                        {formatMoney(computed?.line_total ?? 0, sym)}
                      </td>
                      <td className="px-2 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          className="rounded-lg p-1.5 text-[var(--text-faint)] transition-colors hover:bg-rose-500/15 hover:text-[var(--negative)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="bizora-panel space-y-4 p-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
              Bill-Level Discount
            </label>
            <div className="flex gap-2">
              <select
                value={invoiceDiscountType}
                onChange={(e) => setInvoiceDiscountType(e.target.value as DiscountType)}
                className="bizora-input min-h-10 px-3 py-2 text-sm"
              >
                <option value="none">No discount</option>
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed ({sym})</option>
              </select>
              {invoiceDiscountType !== 'none' && (
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={invoiceDiscountValue}
                  onChange={(e) => setInvoiceDiscountValue(e.target.value)}
                  className="bizora-input min-h-10 w-36 px-3 py-2 font-mono text-sm tabular-nums"
                />
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
              Purchase Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              placeholder="Delivery instructions or supplier notes"
              className="bizora-input w-full px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="bizora-panel flex flex-col justify-between p-5">
          <div className="space-y-2 text-sm">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Purchase Summary
            </h2>
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Subtotal (Excl. Tax)</span>
              <span className="font-mono tabular-nums">{formatMoney(totals.subtotal, sym)}</span>
            </div>
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Discounts</span>
              <span className="font-mono tabular-nums text-[var(--positive)]">
                -{formatMoney(totals.discount_total, sym)}
              </span>
            </div>
            {gstRegistered && totals.tax_total > 0 && (
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>
                  {totals.tax_mode === 'intra_state'
                    ? 'CGST + SGST'
                    : totals.tax_mode === 'inter_state'
                      ? 'IGST'
                      : 'GST'}
                </span>
                <span className="font-mono tabular-nums">{formatMoney(totals.tax_total, sym)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-[var(--border)] pt-3 text-lg font-bold text-[var(--text)]">
              <span>Grand Total</span>
              <span className="font-mono tabular-nums">{formatMoney(totals.grand_total, sym)}</span>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDraft}
              className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm font-medium"
            >
              <Save className="h-4 w-4" />
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveAndOrder}
              className="bizora-btn-primary inline-flex min-h-10 items-center gap-2 px-5 py-2 text-sm"
            >
              <ClipboardCheck className="h-4 w-4" />
              Place Purchase Order
            </button>
          </div>
        </div>
      </div>

      {selectedBusiness && user && (
        <PartyFormModal
          open={quickSupplierOpen}
          partyType="supplier"
          businessId={selectedBusiness.id}
          ownerId={user.uid}
          existingSuppliers={suppliers}
          onClose={() => setQuickSupplierOpen(false)}
          onSaved={(savedId) => setSupplierId(savedId)}
        />
      )}
    </div>
  );
}
