import {useMemo, useState, type FormEvent} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  ClipboardCheck,
  CreditCard,
  Edit3,
  PackageCheck,
  RotateCcw,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase3} from '../contexts/Phase3Context';
import {useToast} from '../contexts/ToastContext';
import {computeRemainingBalance, formatMoney, roundQty} from '../lib/financeMath';
import {getStateLabel} from '../lib/businessConfig';
import {
  cancelPurchase,
  createPurchaseReturn,
  markPurchaseOrdered,
  receivePurchase,
} from '../lib/phase3Service';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {RecordPaymentModal} from '../components/RecordPaymentModal';
import type {PurchaseRefundMethod, PurchaseRestockChoice} from '../types/database';

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function PurchaseDetailPage() {
  const {purchaseId} = useParams<{purchaseId: string}>();
  const navigate = useNavigate();
  const {user, profile} = useAuth();
  const {selectedBusiness, selectedSettings} = useBusiness();
  const {movements, products} = useInventory();
  const {purchases, purchaseItems, payments, purchaseReturns, auditLogs} = usePhase3();
  const {showToast} = useToast();

  const purchase = useMemo(
    () => purchases.find((p) => p.id === purchaseId) ?? null,
    [purchases, purchaseId]
  );
  const items = useMemo(
    () => purchaseItems.filter((i) => i.purchase_id === purchaseId),
    [purchaseItems, purchaseId]
  );
  const purchasePayments = useMemo(
    () => payments.filter((p) => p.purchase_id === purchaseId),
    [payments, purchaseId]
  );
  const returnsForPurchase = useMemo(
    () => purchaseReturns.filter((r) => r.purchase_id === purchaseId),
    [purchaseReturns, purchaseId]
  );
  const purchaseMovements = useMemo(() => {
    const returnIdSet = new Set(returnsForPurchase.map((r) => r.id));
    return movements.filter(
      (m) =>
        (m.reference_type === 'purchase' && m.reference_id === purchaseId) ||
        (m.reference_type === 'purchase_return' && m.reference_id !== null && returnIdSet.has(m.reference_id))
    );
  }, [movements, purchaseId, returnsForPurchase]);
  const purchaseAudits = useMemo(
    () => auditLogs.filter((a) => a.entity_type === 'purchase' && a.entity_id === purchaseId),
    [auditLogs, purchaseId]
  );

  const [orderConfirmOpen, setOrderConfirmOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Receive Stock modal state
  const [receiveSupplierInvoiceNo, setReceiveSupplierInvoiceNo] = useState('');
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, string>>({});
  const [receiveBatches, setReceiveBatches] = useState<Record<string, string>>({});
  const [receiveExpiries, setReceiveExpiries] = useState<Record<string, string>>({});

  // Purchase Return modal state
  const [returnDate, setReturnDate] = useState(todayIso());
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<PurchaseRefundMethod>('supplier_credit');
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [restockChoices, setRestockChoices] = useState<Record<string, PurchaseRestockChoice>>({});

  // Cancel modal state
  const [cancelReason, setCancelReason] = useState('');

  if (!purchase || !selectedBusiness) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Purchase not found.</p>
        <Link
          to="/purchases"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Purchases
        </Link>
      </div>
    );
  }

  const sym = selectedBusiness.currency_symbol;
  const remaining = computeRemainingBalance(
    purchase.grand_total,
    purchase.amount_paid,
    purchase.credited_refund_total
  );
  const hasReceivableRemaining = items.some(
    (i) => roundQty(i.quantity - i.received_quantity) > 0
  );
  const hasReturnableReceived = items.some(
    (i) => roundQty(i.received_quantity - i.returned_quantity) > 0
  );

  const canPlaceOrder = purchase.status === 'draft';
  const canReceive =
    (purchase.status === 'draft' ||
      purchase.status === 'ordered' ||
      purchase.status === 'partially_received') &&
    hasReceivableRemaining;
  const canPay =
    (purchase.status === 'ordered' ||
      purchase.status === 'partially_received' ||
      purchase.status === 'received') &&
    remaining > 0;
  const canReturn =
    (purchase.status === 'partially_received' || purchase.status === 'received') &&
    hasReturnableReceived;
  const canCancel = purchase.status === 'draft' || purchase.status === 'ordered';

  const handleMarkOrdered = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await markPurchaseOrdered({
        purchaseId: purchase.id,
        business: selectedBusiness,
        ownerId: user.uid,
      });
      if (res.error) {
        showToast('error', res.error);
      } else {
        showToast('success', `Purchase order ${res.purchaseNumber} placed.`);
        setOrderConfirmOpen(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const openReceiveModal = () => {
    const qtyInit: Record<string, string> = {};
    const batchInit: Record<string, string> = {};
    const expInit: Record<string, string> = {};
    for (const item of items) {
      const rem = roundQty(item.quantity - item.received_quantity);
      qtyInit[item.id] = rem > 0 ? String(rem) : '0';
      batchInit[item.id] = item.batch_no ?? '';
      expInit[item.id] = item.expiry_date ?? '';
    }
    setReceiveQuantities(qtyInit);
    setReceiveBatches(batchInit);
    setReceiveExpiries(expInit);
    setReceiveSupplierInvoiceNo(purchase.supplier_invoice_no ?? '');
    setReceiveOpen(true);
  };

  const handleSubmitReceive = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const lines = items
      .map((item) => ({
        purchaseItemId: item.id,
        receiveQty: Number(receiveQuantities[item.id] || 0),
        batchNo: receiveBatches[item.id]?.trim() || null,
        expiryDate: receiveExpiries[item.id]?.trim() || null,
      }))
      .filter((l) => l.receiveQty > 0);

    if (lines.length === 0) {
      showToast('error', 'Enter a received quantity greater than 0 for at least one line.');
      return;
    }

    setBusy(true);
    try {
      const res = await receivePurchase({
        purchaseId: purchase.id,
        business: selectedBusiness,
        ownerId: user.uid,
        actorName: profile?.full_name || user.email || null,
        supplierInvoiceNo: receiveSupplierInvoiceNo.trim() || null,
        lines,
      });
      if (res.error) {
        showToast('error', res.error);
      } else {
        showToast('success', 'Stock received and weighted average cost updated.');
        setReceiveOpen(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const openReturnModal = () => {
    const qtyInit: Record<string, string> = {};
    const choiceInit: Record<string, PurchaseRestockChoice> = {};
    for (const item of items) {
      qtyInit[item.id] = '0';
      choiceInit[item.id] = 'return_to_supplier';
    }
    setReturnQuantities(qtyInit);
    setRestockChoices(choiceInit);
    setReturnDate(todayIso());
    setReturnReason('');
    setRefundMethod(purchase.amount_paid > 0 ? 'cash' : 'supplier_credit');
    setReturnOpen(true);
  };

  const handleSubmitReturn = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const lines = items
      .map((item) => ({
        purchaseItemId: item.id,
        quantity: Number(returnQuantities[item.id] || 0),
        restockChoice: restockChoices[item.id] ?? 'return_to_supplier',
      }))
      .filter((l) => l.quantity > 0);

    if (lines.length === 0) {
      showToast('error', 'Enter a return quantity greater than 0 for at least one line.');
      return;
    }

    setBusy(true);
    try {
      const res = await createPurchaseReturn({
        purchaseId: purchase.id,
        business: selectedBusiness,
        settings: selectedSettings,
        ownerId: user.uid,
        actorName: profile?.full_name || user.email || null,
        returnDate,
        refundMethod,
        reason: returnReason,
        lines,
      });
      if (res.error) {
        showToast('error', res.error);
      } else {
        showToast('success', `Purchase return ${res.returnNumber} recorded.`);
        setReturnOpen(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      const res = await cancelPurchase({
        purchaseId: purchase.id,
        businessId: selectedBusiness.id,
        ownerId: user.uid,
        reason: cancelReason,
      });
      if (res.error) {
        showToast('error', res.error);
      } else {
        showToast('success', 'Purchase order cancelled.');
        setCancelOpen(false);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/purchases')}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {purchase.purchase_number ?? 'Draft Purchase'}
            </h1>
            <p className="text-xs text-slate-500">
              {purchase.supplier_name} · {purchase.purchase_date}
              {purchase.supplier_invoice_no ? ` · Bill #${purchase.supplier_invoice_no}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {purchase.status === 'draft' && (
            <Link
              to={`/purchases/${purchase.id}/edit`}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Edit3 className="h-4 w-4" />
              Edit Draft
            </Link>
          )}

          {canPlaceOrder && (
            <button
              type="button"
              onClick={() => setOrderConfirmOpen(true)}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300"
            >
              <ClipboardCheck className="h-4 w-4" />
              Place Order
            </button>
          )}

          {canReceive && (
            <button
              type="button"
              onClick={openReceiveModal}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <PackageCheck className="h-4 w-4" />
              Receive Stock
            </button>
          )}

          {canPay && (
            <button
              type="button"
              onClick={() => setPayOpen(true)}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700"
            >
              <CreditCard className="h-4 w-4" />
              Record Payment
            </button>
          )}

          {canReturn && (
            <button
              type="button"
              onClick={openReturnModal}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RotateCcw className="h-4 w-4" />
              Purchase Return
            </button>
          )}

          {canCancel && (
            <button
              type="button"
              onClick={() => {
                setCancelReason('');
                setCancelOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <Ban className="h-4 w-4" />
              Cancel PO
            </button>
          )}
        </div>
      </div>

      {/* Purchase Summary Document Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row dark:border-slate-800">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Supplier</p>
            <Link
              to={`/suppliers/${purchase.supplier_id}`}
              className="text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
            >
              {purchase.supplier_name}
            </Link>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>State: {getStateLabel(purchase.supplier_state_code)}</span>
              {purchase.supplier_gstin && (
                <span className="font-mono">GSTIN: {purchase.supplier_gstin}</span>
              )}
              {purchase.supplier_invoice_no && (
                <span className="font-mono">Vendor Bill: {purchase.supplier_invoice_no}</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-start gap-4 text-xs sm:text-right">
            <div>
              <p className="text-slate-400">Order Status</p>
              <span
                className={`mt-1 inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                  purchase.status === 'received'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : purchase.status === 'partially_received'
                      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                      : purchase.status === 'ordered'
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                        : purchase.status === 'cancelled'
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {purchase.status.replace('_', ' ')}
              </span>
            </div>
            <div>
              <p className="text-slate-400">Payment</p>
              <span
                className={`mt-1 inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                  purchase.payment_status === 'paid'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : purchase.payment_status === 'partial'
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {purchase.payment_status}
              </span>
            </div>
          </div>
        </div>

        {purchase.gst_applied && purchase.tax_mode === 'unknown_state' && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            Business or supplier state code is not set. Total GST is tracked without CGST/SGST vs
            IGST split.
          </div>
        )}

        {/* Line Items Table */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/70 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5 text-right">Ordered</th>
                <th className="px-3 py-2.5 text-right">Received</th>
                <th className="px-3 py-2.5 text-right">Returned</th>
                <th className="px-3 py-2.5 text-right">Unit Cost</th>
                <th className="px-3 py-2.5 text-right">Taxable</th>
                {purchase.gst_applied && <th className="px-3 py-2.5 text-right">GST</th>}
                <th className="px-3 py-2.5 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-3">
                    <Link
                      to={`/products/${item.product_id}`}
                      className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                    >
                      {item.description}
                    </Link>
                    {(item.batch_no || item.expiry_date) && (
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                        {item.batch_no ? `Batch: ${item.batch_no}` : ''}
                        {item.batch_no && item.expiry_date ? ' · ' : ''}
                        {item.expiry_date ? `Exp: ${item.expiry_date}` : ''}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {item.quantity} {item.unit}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {item.received_quantity} {item.unit}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {item.returned_quantity} {item.unit}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatMoney(item.unit_cost, sym)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatMoney(item.taxable_amount, sym)}
                  </td>
                  {purchase.gst_applied && (
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatMoney(item.tax_amount, sym)} ({item.tax_rate}%)
                    </td>
                  )}
                  <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(item.line_total, sym)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals Breakdown */}
        <div className="mt-6 flex flex-col justify-between gap-6 border-t border-slate-200 pt-5 sm:flex-row dark:border-slate-800">
          <div className="max-w-md text-xs text-slate-500 dark:text-slate-400">
            {purchase.notes && (
              <div>
                <p className="font-semibold text-slate-700 dark:text-slate-300">Notes</p>
                <p className="mt-1">{purchase.notes}</p>
              </div>
            )}
            <p className="mt-2">
              Inventory Asset Rule: Stock receipts increase inventory value (WAC) and never count as
              operating expenses.
            </p>
          </div>

          <div className="w-full space-y-2 text-xs sm:w-80">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Subtotal (Excl. Tax)</span>
              <span className="font-mono tabular-nums">{formatMoney(purchase.subtotal, sym)}</span>
            </div>
            {purchase.discount_total > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Discounts</span>
                <span className="font-mono tabular-nums">
                  -{formatMoney(purchase.discount_total, sym)}
                </span>
              </div>
            )}
            {purchase.gst_applied && purchase.tax_mode === 'intra_state' && (
              <>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>CGST</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(purchase.cgst_total, sym)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>SGST</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(purchase.sgst_total, sym)}
                  </span>
                </div>
              </>
            )}
            {purchase.gst_applied && purchase.tax_mode === 'inter_state' && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>IGST</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(purchase.igst_total, sym)}
                </span>
              </div>
            )}
            {purchase.gst_applied &&
              purchase.tax_mode === 'unknown_state' &&
              purchase.tax_total > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>GST</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(purchase.tax_total, sym)}
                  </span>
                </div>
              )}

            <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <span>Grand Total</span>
              <span className="font-mono tabular-nums">{formatMoney(purchase.grand_total, sym)}</span>
            </div>

            {purchase.credited_refund_total > 0 && (
              <div className="flex justify-between text-amber-700 dark:text-amber-400">
                <span>Purchase Returns Credit</span>
                <span className="font-mono tabular-nums">
                  -{formatMoney(purchase.credited_refund_total, sym)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Paid to Supplier</span>
              <span className="font-mono tabular-nums">
                {formatMoney(purchase.amount_paid, sym)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <span>Balance Payable</span>
              <span className="font-mono tabular-nums">{formatMoney(remaining, sym)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Ledger Sections */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Supplier Payments & Refunds
          </h2>
          {purchasePayments.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No payments recorded for this purchase.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {purchasePayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {p.is_refund ? 'Supplier Refund' : 'Payment'} ·{' '}
                      <span className="uppercase">{p.method}</span>
                    </p>
                    <p className="text-slate-400">
                      {p.payment_date}
                      {p.reference_no ? ` · Ref: ${p.reference_no}` : ''}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      p.is_refund
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {p.is_refund ? '+' : '-'}
                    {formatMoney(p.amount, sym)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Returns & Stock Receipts
          </h2>
          {returnsForPurchase.length === 0 && purchaseMovements.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No stock receipts or purchase returns recorded yet.
            </p>
          ) : (
            <div className="mt-3 space-y-3 text-xs">
              {returnsForPurchase.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 dark:border-amber-900/50 dark:bg-amber-950/30"
                >
                  <div>
                    <p className="font-mono font-semibold text-amber-900 dark:text-amber-300">
                      {r.return_number}
                    </p>
                    <p className="text-amber-800/80 dark:text-amber-400">
                      {r.return_date} · {r.reason}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-amber-900 dark:text-amber-200">
                    {formatMoney(r.refund_total, sym)}
                  </span>
                </div>
              ))}
              {purchaseMovements.map((m) => {
                const p = products.find((prod) => prod.id === m.product_id);
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between border-b border-slate-100 py-2 last:border-0 dark:border-slate-800"
                  >
                    <div>
                      <p className="font-medium text-slate-800 dark:text-slate-200">
                        {p?.name ?? 'Product'} ({m.movement_type})
                      </p>
                      <p className="text-slate-400">{m.reason}</p>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        m.quantity_change < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Audit Log */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Audit Trail</h2>
        {purchaseAudits.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Draft created — no state transitions yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {purchaseAudits.map((a) => (
              <li key={a.id} className="flex flex-col justify-between gap-1 py-2 sm:flex-row">
                <span className="font-medium text-slate-800 dark:text-slate-200">{a.summary}</span>
                <span className="font-mono text-slate-400">
                  {new Date(a.created_at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Place Order Confirm Dialog */}
      <ConfirmDialog
        open={orderConfirmOpen}
        title="Place Purchase Order?"
        description="Assigns a sequential PO number and marks the order as placed. Inventory stock will NOT increase until you receive the goods."
        confirmLabel="Place Order"
        loading={busy}
        onConfirm={() => void handleMarkOrdered()}
        onCancel={() => setOrderConfirmOpen(false)}
      />

      {/* Payment Modal */}
      {user && (
        <RecordPaymentModal
          open={payOpen}
          businessId={selectedBusiness.id}
          ownerId={user.uid}
          currencySymbol={sym}
          direction="paid"
          partyType="supplier"
          partyId={purchase.supplier_id}
          partyName={purchase.supplier_name}
          purchaseId={purchase.id}
          documentLabel={purchase.purchase_number ?? 'Purchase Order'}
          remainingBalance={remaining}
          onClose={() => setPayOpen(false)}
        />
      )}

      {/* Receive Stock Modal */}
      {receiveOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => !busy && setReceiveOpen(false)}
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Receive Stock ({purchase.purchase_number ?? 'PO'})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Partial or full receipt updates product stock and Weighted Average Cost.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiveOpen(false)}
                disabled={busy}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitReceive} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Supplier Invoice / Delivery Challan #
                </label>
                <input
                  type="text"
                  value={receiveSupplierInvoiceNo}
                  onChange={(e) => setReceiveSupplierInvoiceNo(e.target.value)}
                  maxLength={64}
                  placeholder="Optional supplier bill #"
                  className="min-h-10 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="space-y-2.5">
                {items.map((item) => {
                  const maxRem = roundQty(item.quantity - item.received_quantity);
                  if (maxRem <= 0) return null;
                  return (
                    <div
                      key={item.id}
                      className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-12 dark:border-slate-800"
                    >
                      <div className="sm:col-span-4">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.description}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Remaining: {maxRem} {item.unit}
                        </p>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[10px] text-slate-500">
                          Receive Now
                        </label>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          max={maxRem}
                          value={receiveQuantities[item.id] ?? '0'}
                          onChange={(e) =>
                            setReceiveQuantities((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[10px] text-slate-500">Batch #</label>
                        <input
                          type="text"
                          value={receiveBatches[item.id] ?? ''}
                          onChange={(e) =>
                            setReceiveBatches((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          maxLength={64}
                          placeholder="Opt"
                          className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[10px] text-slate-500">Expiry</label>
                        <input
                          type="date"
                          value={receiveExpiries[item.id] ?? ''}
                          onChange={(e) =>
                            setReceiveExpiries((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setReceiveOpen(false)}
                  disabled={busy}
                  className="min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {busy ? 'Receiving…' : 'Confirm Stock Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Purchase Return Modal */}
      {returnOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => !busy && setReturnOpen(false)}
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Purchase Return ({purchase.purchase_number})
              </h2>
              <button
                type="button"
                onClick={() => setReturnOpen(false)}
                disabled={busy}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitReturn} className="mt-4 space-y-4">
              <div className="space-y-2">
                {items.map((item) => {
                  const maxRet = roundQty(item.received_quantity - item.returned_quantity);
                  if (maxRet <= 0) return null;
                  return (
                    <div
                      key={item.id}
                      className="grid grid-cols-1 items-center gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-12 dark:border-slate-800"
                    >
                      <div className="sm:col-span-5">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.description}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Returnable (received): {maxRet} {item.unit}
                        </p>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[10px] text-slate-500">Return Qty</label>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          max={maxRet}
                          value={returnQuantities[item.id] ?? '0'}
                          onChange={(e) =>
                            setReturnQuantities((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[10px] text-slate-500">
                          Stock Impact
                        </label>
                        <select
                          value={restockChoices[item.id] ?? 'return_to_supplier'}
                          onChange={(e) =>
                            setRestockChoices((prev) => ({
                              ...prev,
                              [item.id]: e.target.value as PurchaseRestockChoice,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="return_to_supplier">Deduct stock & ship back</option>
                          <option value="none">Credit only (no stock change)</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Return Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Supplier Settlement *
                  </label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as PurchaseRefundMethod)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="supplier_credit">Supplier Credit / Reduce Payable</option>
                    {purchase.amount_paid > 0 && (
                      <>
                        <option value="cash">Refund Received in Cash</option>
                        <option value="upi">Refund Received via UPI</option>
                        <option value="bank_transfer">Refund Received via Bank Transfer</option>
                        <option value="cheque">Refund Received via Cheque</option>
                      </>
                    )}
                    <option value="none">No Financial Adjustment</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Return Reason *
                </label>
                <input
                  type="text"
                  required
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  maxLength={240}
                  placeholder="e.g., Defective batch or wrong SKU supplied"
                  className="min-h-10 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setReturnOpen(false)}
                  disabled={busy}
                  className="min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {busy ? 'Processing…' : 'Confirm Return'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Purchase Modal */}
      {cancelOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => !busy && setCancelOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Cancel {purchase.purchase_number ?? 'Draft Purchase'}?
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              No stock has been received yet, so cancelling safely closes this purchase order.
            </p>
            <form onSubmit={handleSubmitCancel} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Cancellation Reason *
                </label>
                <input
                  type="text"
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  maxLength={200}
                  placeholder="e.g., Supplier out of stock"
                  className="min-h-10 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCancelOpen(false)}
                  disabled={busy}
                  className="min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700 dark:text-slate-200"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-rose-600 px-5 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {busy ? 'Cancelling…' : 'Confirm Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
