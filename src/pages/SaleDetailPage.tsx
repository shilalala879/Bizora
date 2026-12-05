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
      <div className="bizora-panel p-8 text-center">
        <p className="text-sm font-medium text-[var(--text-soft)]">Sale not found.</p>
        <Link
          to="/sales"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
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
            className="bizora-btn-secondary inline-flex h-10 w-10 items-center justify-center"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-[var(--text)]">
              {sale.invoice_number ?? 'Draft Sale'}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              {sale.customer_name} · {sale.sale_date}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {sale.status === 'draft' && (
            <>
              <Link
                to={`/sales/${sale.id}/edit`}
                className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm font-medium"
              >
                <Edit3 className="h-4 w-4" />
                Edit Draft
              </Link>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="bizora-btn-primary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm"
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
              className="bizora-btn-primary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm"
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
                className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm font-medium"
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
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-2 text-sm font-medium text-[var(--negative)] transition-colors hover:bg-rose-500/25"
            >
              <Ban className="h-4 w-4" />
              Cancel Sale
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm font-medium"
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
            className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm font-medium"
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
        <div className="bizora-panel p-5">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Payments & Refunds
          </h2>
          {salePayments.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--text-muted)]">No payments recorded for this invoice.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--divider-row)] text-xs">
              {salePayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium text-[var(--text)]">
                      {p.is_refund ? 'Refund' : 'Receipt'} ·{' '}
                      <span className="uppercase">{p.method}</span>
                    </p>
                    <p className="text-[var(--text-faint)]">
                      {p.payment_date}
                      {p.reference_no ? ` · Ref: ${p.reference_no}` : ''}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      p.is_refund
                        ? 'text-[var(--negative)]'
                        : 'text-[var(--positive)]'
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
        <div className="bizora-panel p-5">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Returns & Linked Stock Movements
          </h2>
          {returnsForSale.length === 0 && saleMovements.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              No returns or stock movements linked yet.
            </p>
          ) : (
            <div className="mt-3 space-y-3 text-xs">
              {returnsForSale.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2"
                >
                  <div>
                    <p className="font-mono font-semibold text-amber-800 dark:text-[#FFD266]">
                      {r.return_number}
                    </p>
                    <p className="text-amber-700 dark:text-[#FFD266]/85">
                      {r.return_date} · {r.reason}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-amber-800 dark:text-[#FFD266]">
                    {formatMoney(r.refund_total, sym)}
                  </span>
                </div>
              ))}
              {saleMovements.map((m) => {
                const p = products.find((prod) => prod.id === m.product_id);
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between border-b border-[var(--divider-row)] py-2 last:border-0"
                  >
                    <div>
                      <p className="font-medium text-[var(--text)]">
                        {p?.name ?? 'Product'} ({m.movement_type})
                      </p>
                      <p className="text-[var(--text-faint)]">{m.reason}</p>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        m.quantity_change < 0
                          ? 'text-[var(--negative)]'
                          : 'text-[var(--positive)]'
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
      <div className="no-print bizora-panel p-5">
        <h2 className="text-sm font-semibold text-[var(--text)]">Audit Trail</h2>
        {saleAudits.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--text-muted)]">Draft created — no state transitions yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--divider-row)] text-xs">
            {saleAudits.map((a) => (
              <li key={a.id} className="flex flex-col justify-between gap-1 py-2 sm:flex-row">
                <span className="font-medium text-[var(--text)]">{a.summary}</span>
                <span className="font-mono text-[var(--text-faint)]">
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
            className="bizora-modal-backdrop fixed inset-0"
            onClick={() => !busy && setReturnOpen(false)}
          />
          <div className="bizora-modal bizora-thin-scroll relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
              <h2 className="text-lg font-semibold text-[var(--text)]">
                Process Sale Return ({sale.invoice_number})
              </h2>
              <button
                type="button"
                onClick={() => setReturnOpen(false)}
                disabled={busy}
                className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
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
                      className="grid grid-cols-1 items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-5">
                        <p className="text-xs font-semibold text-[var(--text)]">
                          {item.description}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Returnable: {maxRet} {item.unit}
                        </p>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[10px] text-[var(--text-muted)]">Return Qty</label>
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
                          className="bizora-input w-full rounded-lg px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[10px] text-[var(--text-muted)]">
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
                            className="bizora-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                          >
                            <option value="restock">Restock (sellable)</option>
                            <option value="damaged">Damaged (no restock)</option>
                            <option value="none">Do not restock</option>
                          </select>
                        ) : (
                          <span className="block py-1.5 text-xs text-[var(--text-faint)]">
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
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Return Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Refund / Credit Settlement *
                  </label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as SaleRefundMethod)}
                    className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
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
                <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                  Return Reason *
                </label>
                <input
                  type="text"
                  required
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  maxLength={240}
                  placeholder="e.g., Damaged in transit, customer size exchange"
                  className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={() => setReturnOpen(false)}
                  disabled={busy}
                  className="bizora-btn-secondary min-h-10 px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="bizora-btn-primary min-h-10 px-5 py-2 text-sm"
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
            className="bizora-modal-backdrop fixed inset-0"
            onClick={() => !busy && setCancelOpen(false)}
          />
          <div className="bizora-modal relative z-10 w-full max-w-md p-6">
            <h2 className="text-lg font-semibold text-[var(--text)]">
              Cancel {sale.invoice_number ?? 'Draft Sale'}?
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {sale.status === 'confirmed'
                ? 'Stock deducted by this sale will be reversed via an audit-logged correction movement.'
                : 'This draft sale will be marked cancelled.'}
            </p>

            <form onSubmit={handleSubmitCancel} className="mt-4 space-y-4">
              {sale.status === 'confirmed' && sale.amount_paid > 0 && (
                <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs">
                  <p className="font-semibold text-amber-800 dark:text-[#FFD266]">
                    Existing Payments: {formatMoney(sale.amount_paid, sym)}
                  </p>
                  <p className="text-amber-700 dark:text-[#FFD266]/85">
                    Select how to handle the collected payment so it is never silently orphaned:
                  </p>
                  <label className="flex items-center gap-2 text-[var(--text)]">
                    <input
                      type="radio"
                      name="cancelPayRes"
                      checked={cancelPayResolution === 'refund'}
                      onChange={() => setCancelPayResolution('refund')}
                    />
                    Issue refund ({formatMoney(sale.amount_paid, sym)})
                  </label>
                  {sale.customer_id && (
                    <label className="flex items-center gap-2 text-[var(--text)]">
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
                        className="bizora-input rounded-lg px-2.5 py-1.5 text-xs"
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
                        className="bizora-input rounded-lg px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                  Cancellation Reason *
                </label>
                <input
                  type="text"
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  maxLength={200}
                  placeholder="e.g., Customer cancelled order"
                  className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={() => setCancelOpen(false)}
                  disabled={busy}
                  className="bizora-btn-secondary min-h-10 px-4 py-2 text-sm font-medium"
                >
                  Keep Sale
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-rose-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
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
