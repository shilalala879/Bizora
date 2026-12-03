import {useMemo, useState, type FormEvent} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase3} from '../contexts/Phase3Context';
import {useToast} from '../contexts/ToastContext';
import {computeRemainingBalance, formatMoney, roundQty} from '../lib/financeMath';
import {downloadSaleInvoicePdf} from '../lib/invoicePdf';
import {cancelSale, confirmSale, createSaleReturn} from '../lib/phase3Service';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {PrintableInvoice} from '../components/PrintableInvoice';
import {RecordPaymentModal} from '../components/RecordPaymentModal';
import type {PaymentMethod, SaleRefundMethod, SaleRestockChoice} from '../types/database';

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function SaleDetailPage() {
  const {saleId} = useParams<{saleId: string}>();
  const navigate = useNavigate();
  const {user, profile} = useAuth();
  const {selectedBusiness, selectedSettings} = useBusiness();
  const {movements, products} = useInventory();
  const {sales, saleItems, payments, saleReturns, auditLogs} = usePhase3();
  const {showToast} = useToast();

  const sale = useMemo(() => sales.find((s) => s.id === saleId) ?? null, [sales, saleId]);
  const items = useMemo(
    () => saleItems.filter((i) => i.sale_id === saleId),
    [saleItems, saleId]
  );
  const salePayments = useMemo(
    () => payments.filter((p) => p.sale_id === saleId),
    [payments, saleId]
  );
  const returnsForSale = useMemo(
    () => saleReturns.filter((r) => r.sale_id === saleId),
    [saleReturns, saleId]
  );
  const saleMovements = useMemo(
    () =>
      movements.filter(
        (m) =>
          (m.reference_type === 'sale' || m.reference_type === 'sale_cancellation') &&
          m.reference_id === saleId
      ),
    [movements, saleId]
  );
  const saleAudits = useMemo(
    () => auditLogs.filter((a) => a.entity_type === 'sale' && a.entity_id === saleId),
    [auditLogs, saleId]
  );

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Return modal state
  const [returnDate, setReturnDate] = useState(todayIso());
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<SaleRefundMethod>('cash');
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [restockChoices, setRestockChoices] = useState<Record<string, SaleRestockChoice>>({});

  // Cancel modal state
  const [cancelReason, setCancelReason] = useState('');
  const [cancelPayResolution, setCancelPayResolution] = useState<'refund' | 'credit_reallocate'>(
    'refund'
  );
  const [cancelRefundMethod, setCancelRefundMethod] = useState<PaymentMethod>('cash');
  const [cancelRefNo, setCancelRefNo] = useState('');

  if (!sale || !selectedBusiness) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Sale not found.</p>
        <Link
          to="/sales"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Sales
        </Link>
      </div>
    );
  }

  const sym = selectedBusiness.currency_symbol;
  const remaining = computeRemainingBalance(
    sale.grand_total,
    sale.amount_paid,
    sale.credited_refund_total
  );

  const handleConfirm = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await confirmSale({
        saleId: sale.id,
        business: selectedBusiness,
        settings: selectedSettings,
        ownerId: user.uid,
        actorName: profile?.full_name || user.email || null,
      });
      if (res.error) {
        showToast('error', res.error);
      } else {
        showToast('success', `Invoice ${res.invoiceNumber} confirmed.`);
        setConfirmOpen(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const openReturnModal = () => {
    const qtyInit: Record<string, string> = {};
    const choiceInit: Record<string, SaleRestockChoice> = {};
    for (const item of items) {
      qtyInit[item.id] = '0';
      choiceInit[item.id] = item.item_type === 'product' ? 'restock' : 'none';
    }
    setReturnQuantities(qtyInit);
    setRestockChoices(choiceInit);
    setReturnDate(todayIso());
    setReturnReason('');
    setRefundMethod(sale.amount_paid > 0 ? 'cash' : 'customer_credit');
    setReturnOpen(true);
  };

  const handleSubmitReturn = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const lines = items
      .map((item) => ({
        saleItemId: item.id,
        quantity: Number(returnQuantities[item.id] || 0),
        restockChoice: restockChoices[item.id] ?? 'none',
      }))
      .filter((l) => l.quantity > 0);

    if (lines.length === 0) {
      showToast('error', 'Enter a return quantity greater than 0 for at least one line.');
      return;
    }

    setBusy(true);
    try {
      const res = await createSaleReturn({
        saleId: sale.id,
        business: selectedBusiness,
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
        showToast('success', `Return ${res.returnNumber} processed.`);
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
      const res = await cancelSale({
        saleId: sale.id,
        businessId: selectedBusiness.id,
        ownerId: user.uid,
        actorName: profile?.full_name || user.email || null,
        reason: cancelReason,
        paymentResolution:
          sale.status === 'confirmed' && sale.amount_paid > 0
            ? cancelPayResolution === 'refund'
              ? {
                  mode: 'refund',
                  method: cancelRefundMethod,
                  referenceNo: cancelRefNo.trim() || null,
                }
              : {mode: 'credit_reallocate'}
            : undefined,
      });
      if (res.error) {
        showToast('error', res.error);
      } else {
        showToast('success', 'Sale cancelled.');
        setCancelOpen(false);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar (hidden on print) */}
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales')}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {sale.invoice_number ?? 'Draft Sale'}
            </h1>
            <p className="text-xs text-slate-500">
              {sale.customer_name} · {sale.sale_date}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {sale.status === 'draft' && (
            <>
              <Link
                to={`/sales/${sale.id}/edit`}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Edit3 className="h-4 w-4" />
                Edit Draft
              </Link>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirm & Issue
              </button>
            </>
          )}

          {sale.status === 'confirmed' && remaining > 0 && (
            <button
              type="button"
              onClick={() => setPayOpen(true)}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <CreditCard className="h-4 w-4" />
              Record Payment
            </button>
          )}

          {sale.status === 'confirmed' &&
            items.some((i) => roundQty(i.quantity - i.returned_quantity) > 0) && (
              <button
                type="button"
                onClick={openReturnModal}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <RotateCcw className="h-4 w-4" />
                Process Return
              </button>
            )}

          {sale.status !== 'cancelled' && returnsForSale.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setCancelReason('');
                setCancelPayResolution('refund');
                setCancelOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <Ban className="h-4 w-4" />
              Cancel Sale
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>

          <button
            type="button"
            onClick={() =>
              downloadSaleInvoicePdf({
                business: selectedBusiness,
                sale,
                items,
              })
            }
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-4 w-4" />
            PDF
          </button>
        </div>
      </div>

      {/* Printable Invoice */}
      <PrintableInvoice business={selectedBusiness} sale={sale} items={items} />

      {/* Ledger Sections (hidden on print) */}
      <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Payments */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Payments & Refunds
          </h2>
          {salePayments.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No payments recorded for this invoice.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {salePayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {p.is_refund ? 'Refund' : 'Receipt'} ·{' '}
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
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {p.is_refund ? '-' : '+'}
                    {formatMoney(p.amount, sym)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Returns & Stock Movements */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Returns & Linked Stock Movements
          </h2>
          {returnsForSale.length === 0 && saleMovements.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No returns or stock movements linked yet.
            </p>
          ) : (
            <div className="mt-3 space-y-3 text-xs">
              {returnsForSale.map((r) => (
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
              {saleMovements.map((m) => {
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
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Audit Trail</h2>
        {saleAudits.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Draft created — no state transitions yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {saleAudits.map((a) => (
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

      {/* Confirm Draft Dialog */}
      <ConfirmDialog
        open={confirmOpen}
        title="Confirm & Issue Invoice?"
        description="Confirming assigns a sequential invoice number, locks prices and totals, and deducts stock for physical products."
        confirmLabel="Confirm Sale"
        loading={busy}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />

      {/* Payment Modal */}
      {user && (
        <RecordPaymentModal
          open={payOpen}
          businessId={selectedBusiness.id}
          ownerId={user.uid}
          currencySymbol={sym}
          direction="received"
          partyType="customer"
          partyId={sale.customer_id}
          partyName={sale.customer_name}
          saleId={sale.id}
          documentLabel={sale.invoice_number ?? 'Confirmed Sale'}
          remainingBalance={remaining}
          onClose={() => setPayOpen(false)}
        />
      )}

      {/* Sale Return Modal */}
      {returnOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => !busy && setReturnOpen(false)}
          />
          <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Process Sale Return ({sale.invoice_number})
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
                  const maxRet = roundQty(item.quantity - item.returned_quantity);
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
                          Returnable: {maxRet} {item.unit}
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
                          Inventory Handling
                        </label>
                        {item.item_type === 'product' ? (
                          <select
                            value={restockChoices[item.id] ?? 'restock'}
                            onChange={(e) =>
                              setRestockChoices((prev) => ({
                                ...prev,
                                [item.id]: e.target.value as SaleRestockChoice,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          >
                            <option value="restock">Restock (sellable)</option>
                            <option value="damaged">Damaged (no restock)</option>
                            <option value="none">Do not restock</option>
                          </select>
                        ) : (
                          <span className="block py-1.5 text-xs text-slate-400">
                            Service (no stock)
                          </span>
                        )}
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
                    Refund / Credit Settlement *
                  </label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as SaleRefundMethod)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="customer_credit">Credit / Reduce Invoice Due</option>
                    {sale.amount_paid > 0 && (
                      <>
                        <option value="cash">Refund Cash</option>
                        <option value="upi">Refund UPI</option>
                        <option value="bank_transfer">Refund Bank Transfer</option>
                        <option value="card">Refund Card</option>
                      </>
                    )}
                    <option value="none">No Refund</option>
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
                  placeholder="e.g., Damaged in transit, customer size exchange"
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

      {/* Cancel Sale Modal (requires explicit payment handling when paid > 0) */}
      {cancelOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => !busy && setCancelOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Cancel {sale.invoice_number ?? 'Draft Sale'}?
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {sale.status === 'confirmed'
                ? 'Stock deducted by this sale will be reversed via an audit-logged correction movement.'
                : 'This draft sale will be marked cancelled.'}
            </p>

            <form onSubmit={handleSubmitCancel} className="mt-4 space-y-4">
              {sale.status === 'confirmed' && sale.amount_paid > 0 && (
                <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="font-semibold text-amber-900 dark:text-amber-300">
                    Existing Payments: {formatMoney(sale.amount_paid, sym)}
                  </p>
                  <p className="text-amber-800 dark:text-amber-400">
                    Select how to handle the collected payment so it is never silently orphaned:
                  </p>
                  <label className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                    <input
                      type="radio"
                      name="cancelPayRes"
                      checked={cancelPayResolution === 'refund'}
                      onChange={() => setCancelPayResolution('refund')}
                    />
                    Issue refund ({formatMoney(sale.amount_paid, sym)})
                  </label>
                  {sale.customer_id && (
                    <label className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                      <input
                        type="radio"
                        name="cancelPayRes"
                        checked={cancelPayResolution === 'credit_reallocate'}
                        onChange={() => setCancelPayResolution('credit_reallocate')}
                      />
                      Keep as customer credit on {sale.customer_name}&apos;s account
                    </label>
                  )}

                  {cancelPayResolution === 'refund' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <select
                        value={cancelRefundMethod}
                        onChange={(e) => setCancelRefundMethod(e.target.value as PaymentMethod)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="card">Card</option>
                        <option value="cheque">Cheque</option>
                      </select>
                      <input
                        type="text"
                        value={cancelRefNo}
                        onChange={(e) => setCancelRefNo(e.target.value)}
                        placeholder="Refund ref #"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>
              )}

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
                  placeholder="e.g., Customer cancelled order"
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
                  Keep Sale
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
