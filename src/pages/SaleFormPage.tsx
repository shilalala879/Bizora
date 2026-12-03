import {useEffect, useMemo, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {ArrowLeft, CheckCircle2, Plus, Save, Trash2, UserPlus} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase3} from '../contexts/Phase3Context';
import {useToast} from '../contexts/ToastContext';
import {computeDocumentTotals, formatMoney} from '../lib/financeMath';
import {confirmSale, saveSaleDraft, type SaleDraftLineInput} from '../lib/phase3Service';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {PartyFormModal} from '../components/PartyFormModal';
import type {DiscountType, PaymentMethod} from '../types/database';

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

interface EditableLine extends SaleDraftLineInput {
  key: string;
}

export function SaleFormPage() {
  const {saleId} = useParams<{saleId: string}>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {user, profile} = useAuth();
  const {selectedBusiness, selectedSettings} = useBusiness();
  const {products, services} = useInventory();
  const {customers, sales, saleItems} = usePhase3();
  const {showToast} = useToast();

  const existingSale = useMemo(
    () => (saleId ? sales.find((s) => s.id === saleId) ?? null : null),
    [saleId, sales]
  );
  const existingSaleItems = useMemo(
    () => (saleId ? saleItems.filter((i) => i.sale_id === saleId) : []),
    [saleId, saleItems]
  );

  const [customerId, setCustomerId] = useState<string>('');
  const [saleDate, setSaleDate] = useState<string>(todayIso());
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<DiscountType>('none');
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState<string>('0');
  const [notes, setNotes] = useState<string>('');
  const [lines, setLines] = useState<EditableLine[]>([]);

  // Optional immediate payment when confirming
  const [collectPaymentNow, setCollectPaymentNow] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentRef, setPaymentRef] = useState('');

  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [confirmPromptOpen, setConfirmPromptOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  const activeProducts = useMemo(
    () => products.filter((p) => p.archived_at === null),
    [products]
  );
  const activeServices = useMemo(
    () => services.filter((s) => s.archived_at === null),
    [services]
  );
  const activeCustomers = useMemo(
    () => customers.filter((c) => c.archived_at === null),
    [customers]
  );

  useEffect(() => {
    if (initialized) return;
    if (saleId && existingSale) {
      setCustomerId(existingSale.customer_id ?? '');
      setSaleDate(existingSale.sale_date);
      setInvoiceDiscountType(existingSale.invoice_discount_type);
      setInvoiceDiscountValue(String(existingSale.invoice_discount_value));
      setNotes(existingSale.notes ?? '');
      setLines(
        existingSaleItems.map((it) => ({
          key: it.id,
          id: it.id,
          item_type: it.item_type,
          product_id: it.product_id,
          service_id: it.service_id,
          description: it.description,
          unit: it.unit,
          quantity: it.quantity,
          unit_price: it.unit_price,
          unit_cost: it.unit_cost,
          discount_type: it.discount_type,
          discount_value: it.discount_value,
          tax_rate: it.tax_rate,
          tax_inclusive: it.tax_inclusive,
        }))
      );
      setInitialized(true);
    } else if (!saleId) {
      const preCustomer = searchParams.get('customerId');
      if (preCustomer) setCustomerId(preCustomer);
      setInitialized(true);
    }
  }, [saleId, existingSale, existingSaleItems, searchParams, initialized]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) ?? null,
    [customers, customerId]
  );

  const gstRegistered = Boolean(selectedBusiness?.gst_registered);
  const sym = selectedBusiness?.currency_symbol ?? '₹';

  const totals = useMemo(() => {
    return computeDocumentTotals({
      lines: lines.map((l) => ({
        quantity: l.quantity,
        unit_price: l.unit_price,
        discount_type: l.discount_type,
        discount_value: l.discount_value,
        tax_rate: l.tax_rate,
        tax_inclusive: l.tax_inclusive,
      })),
      gstRegistered,
      businessStateCode: selectedBusiness?.state_code ?? null,
      partyStateCode: selectedCustomer?.state_code ?? null,
      invoiceDiscountType,
      invoiceDiscountValue: Number(invoiceDiscountValue) || 0,
    });
  }, [
    lines,
    gstRegistered,
    selectedBusiness?.state_code,
    selectedCustomer?.state_code,
    invoiceDiscountType,
    invoiceDiscountValue,
  ]);

  if (saleId && existingSale && existingSale.status !== 'draft') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
          Confirmed or cancelled invoices cannot be edited.
        </p>
        <Link
          to={`/sales/${existingSale.id}`}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          View Invoice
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
        item_type: 'product',
        product_id: prod.id,
        service_id: null,
        description: prod.name,
        unit: prod.unit,
        quantity: 1,
        unit_price: prod.selling_price,
        unit_cost: prod.avg_cost > 0 ? prod.avg_cost : prod.purchase_price,
        discount_type: 'none',
        discount_value: 0,
        tax_rate: gstRegistered ? prod.tax_rate : 0,
        tax_inclusive: gstRegistered ? prod.tax_inclusive : false,
      },
    ]);
  };

  const addServiceLine = (serviceId: string) => {
    const svc = activeServices.find((s) => s.id === serviceId);
    if (!svc) return;
    setLines((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        item_type: 'service',
        product_id: null,
        service_id: svc.id,
        description: svc.name,
        unit: 'job',
        quantity: 1,
        unit_price: svc.selling_price,
        unit_cost: svc.cost,
        discount_type: 'none',
        discount_value: 0,
        tax_rate: gstRegistered ? svc.tax_rate : 0,
        tax_inclusive: false,
      },
    ]);
  };

  const updateLine = (key: string, patch: Partial<EditableLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? {...l, ...patch} : l)));
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const validateBeforeSave = (): string | null => {
    if (lines.length === 0) return 'Add at least one product or service line.';
    for (const l of lines) {
      if (!Number.isFinite(l.quantity) || l.quantity <= 0) {
        return `Quantity must be greater than 0 for "${l.description}".`;
      }
      if (!Number.isFinite(l.unit_price) || l.unit_price < 0) {
        return `Rate cannot be negative for "${l.description}".`;
      }
    }
    return null;
  };

  const handleSaveDraft = async (): Promise<string | null> => {
    setError(null);
    const valErr = validateBeforeSave();
    if (valErr) {
      setError(valErr);
      return null;
    }
    if (!selectedBusiness || !user) return null;

    setSaving(true);
    try {
      const res = await saveSaleDraft({
        saleId: existingSale?.id,
        business: selectedBusiness,
        ownerId: user.uid,
        customer: selectedCustomer,
        saleDate,
        invoiceDiscountType,
        invoiceDiscountValue: Number(invoiceDiscountValue) || 0,
        notes: notes.trim() || null,
        lines,
        existingItems: existingSaleItems,
      });
      if (res.error) {
        setError(res.error);
        return null;
      }
      return res.saleId;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraftOnly = async () => {
    const id = await handleSaveDraft();
    if (id) {
      showToast('success', 'Sale draft saved.');
      navigate(`/sales/${id}`);
    }
  };

  const handleConfirmAndIssue = async () => {
    if (!selectedBusiness || !user) return;
    setConfirmPromptOpen(false);
    setError(null);

    if (collectPaymentNow) {
      const amt = Number(paymentAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        setError('Enter a valid initial payment amount greater than 0.');
        return;
      }
      if (amt > totals.grand_total) {
        setError(
          `Initial payment (${amt.toFixed(2)}) cannot exceed grand total (${totals.grand_total.toFixed(2)}).`
        );
        return;
      }
    }

    const savedId = await handleSaveDraft();
    if (!savedId) return;

    setSaving(true);
    try {
      const res = await confirmSale({
        saleId: savedId,
        business: selectedBusiness,
        settings: selectedSettings,
        ownerId: user.uid,
        actorName: profile?.full_name || user.email || null,
        initialPayment: collectPaymentNow
          ? {
              amount: Number(paymentAmount),
              method: paymentMethod,
              paymentDate: saleDate,
              referenceNo: paymentRef.trim() || null,
            }
          : null,
      });

      if (res.error) {
        setError(res.error);
        showToast('error', res.error);
        if (!saleId) {
          // Draft was saved — navigate to edit route so subsequent confirm doesn't create duplicate draft
          navigate(`/sales/${savedId}/edit`, {replace: true});
        }
        return;
      }

      showToast('success', `Invoice ${res.invoiceNumber} confirmed & stock updated.`);
      navigate(`/sales/${savedId}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales')}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {saleId ? 'Edit Draft Sale' : 'New Sale / Invoice'}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {gstRegistered
                ? 'GST calculation enabled (rounded half-up to 2 decimals per line).'
                : 'Non-GST business: taxes are disabled automatically.'}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Customer & Date Header */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="sm:col-span-2">
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Customer
            </label>
            <button
              type="button"
              onClick={() => setQuickCustomerOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Quick-Add Customer
            </button>
          </div>
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Walk-in Customer</option>
            {activeCustomers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.customer_code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Sale Date *
          </label>
          <input
            type="date"
            value={saleDate}
            onChange={(e) => setSaleDate(e.target.value)}
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Add Item Picker Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Line Items</h2>
          <div className="flex flex-wrap gap-2">
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) addProductLine(e.target.value);
              }}
              className="min-h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">+ Add Product…</option>
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.current_stock} {p.unit} · {formatMoney(p.selling_price, sym)})
                </option>
              ))}
            </select>

            <select
              value=""
              onChange={(e) => {
                if (e.target.value) addServiceLine(e.target.value);
              }}
              className="min-h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">+ Add Service…</option>
              {activeServices.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({formatMoney(s.selling_price, sym)})
                </option>
              ))}
            </select>
          </div>
        </div>

        {lines.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500 dark:border-slate-800">
            <Plus className="mx-auto mb-1.5 h-6 w-6 text-slate-400" />
            Select a product or service above to add lines to this invoice.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-3 py-2.5">Description</th>
                  <th className="w-24 px-2 py-2.5 text-right">Qty</th>
                  <th className="w-28 px-2 py-2.5 text-right">Rate</th>
                  <th className="w-36 px-2 py-2.5">Line Discount</th>
                  {gstRegistered && <th className="w-28 px-2 py-2.5">Tax %</th>}
                  <th className="w-28 px-3 py-2.5 text-right">Line Total</th>
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {lines.map((line, idx) => {
                  const computed = totals.lines[idx];
                  const prod =
                    line.item_type === 'product'
                      ? products.find((p) => p.id === line.product_id)
                      : null;
                  const lowStockWarn =
                    prod &&
                    !selectedSettings?.allow_negative_stock &&
                    line.quantity > prod.current_stock;

                  return (
                    <tr key={line.key} className="align-top">
                      <td className="px-3 py-3">
                        <input
                          type="text"
                          value={line.description}
                          onChange={(e) => updateLine(line.key, {description: e.target.value})}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                          <span className="uppercase">{line.item_type}</span>
                          {prod && (
                            <span
                              className={
                                lowStockWarn
                                  ? 'font-semibold text-rose-600 dark:text-rose-400'
                                  : ''
                              }
                            >
                              · Stock: {prod.current_stock} {prod.unit}
                            </span>
                          )}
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
                          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </td>
                      <td className="px-2 py-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.unit_price}
                          onChange={(e) =>
                            updateLine(line.key, {unit_price: Number(e.target.value) || 0})
                          }
                          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
                            className="rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
                              className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
                              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                            <label className="flex items-center gap-1 text-[10px] text-slate-500">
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
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(computed?.line_total ?? 0, sym)}
                        {gstRegistered && computed && computed.tax_amount > 0 && (
                          <span className="block text-[10px] font-normal text-slate-400">
                            Tax: {formatMoney(computed.tax_amount, sym)}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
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

      {/* Totals, Invoice Discount, Initial Payment & Notes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Invoice-Level Discount (allocated proportionally across lines)
            </label>
            <div className="flex gap-2">
              <select
                value={invoiceDiscountType}
                onChange={(e) => setInvoiceDiscountType(e.target.value as DiscountType)}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="none">No invoice discount</option>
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
                  className="min-h-10 w-36 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Invoice Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              placeholder="Terms, delivery note, or thank-you message"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={collectPaymentNow}
                onChange={(e) => {
                  setCollectPaymentNow(e.target.checked);
                  if (e.target.checked && !paymentAmount) {
                    setPaymentAmount(String(totals.grand_total));
                  }
                }}
                className="rounded border-slate-300 text-indigo-600"
              />
              Record partial or full payment upon confirmation
            </label>
            {collectPaymentNow && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">
                    Amount ({sym})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="min-h-9 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="min-h-9 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="card">Card</option>
                    <option value="cheque">Cheque</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Ref #</label>
                  <input
                    type="text"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    className="min-h-9 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-2.5 text-sm">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Calculated Summary
            </h2>
            {gstRegistered && totals.tax_mode === 'unknown_state' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                Business or customer state code is missing. GST is summed without CGST/SGST vs IGST
                split until both state codes are set.
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Subtotal (Excl. Tax)</span>
              <span className="font-mono tabular-nums">{formatMoney(totals.subtotal, sym)}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Total Discounts</span>
              <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                -{formatMoney(totals.discount_total, sym)}
              </span>
            </div>
            {gstRegistered && totals.tax_mode === 'intra_state' && (
              <>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>CGST</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.cgst_total, sym)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>SGST</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.sgst_total, sym)}
                  </span>
                </div>
              </>
            )}
            {gstRegistered && totals.tax_mode === 'inter_state' && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>IGST</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(totals.igst_total, sym)}
                </span>
              </div>
            )}
            {gstRegistered && totals.tax_mode === 'unknown_state' && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Total GST</span>
                <span className="font-mono tabular-nums">{formatMoney(totals.tax_total, sym)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-100 pt-3 text-lg font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <span>Grand Total</span>
              <span className="font-mono tabular-nums">{formatMoney(totals.grand_total, sym)}</span>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDraftOnly}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Save className="h-4 w-4" />
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                const valErr = validateBeforeSave();
                if (valErr) {
                  setError(valErr);
                  return;
                }
                setConfirmPromptOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              Confirm & Issue Invoice
            </button>
          </div>
        </div>
      </div>

      {selectedBusiness && user && (
        <PartyFormModal
          open={quickCustomerOpen}
          partyType="customer"
          businessId={selectedBusiness.id}
          ownerId={user.uid}
          existingCustomers={customers}
          onClose={() => setQuickCustomerOpen(false)}
          onSaved={(savedId) => setCustomerId(savedId)}
        />
      )}

      <ConfirmDialog
        open={confirmPromptOpen}
        title="Confirm & Issue Invoice?"
        description={`Confirming generates a sequential invoice number, locks prices and totals (${formatMoney(
          totals.grand_total,
          sym
        )}), and deducts physical product stock.`}
        confirmLabel="Confirm & Issue"
        loading={saving}
        onConfirm={handleConfirmAndIssue}
        onCancel={() => setConfirmPromptOpen(false)}
      />
    </div>
  );
}
