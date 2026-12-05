import {useMemo, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {ArrowLeft, CreditCard, Edit3, PackageCheck, Plus} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {usePhase3} from '../contexts/Phase3Context';
import {getStateLabel} from '../lib/businessConfig';
import {computeRemainingBalance, formatMoney} from '../lib/financeMath';
import {PartyFormModal} from '../components/PartyFormModal';
import {RecordPaymentModal} from '../components/RecordPaymentModal';

export function SupplierDetailPage() {
  const {supplierId} = useParams<{supplierId: string}>();
  const navigate = useNavigate();
  const {user} = useAuth();
  const {selectedBusiness} = useBusiness();
  const {suppliers, purchases, payments, purchaseReturns, supplierPayableById} = usePhase3();

  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);

  const supplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId) ?? null,
    [suppliers, supplierId]
  );

  const sym = selectedBusiness?.currency_symbol ?? '₹';

  const supplierPurchases = useMemo(
    () =>
      purchases
        .filter((p) => p.supplier_id === supplierId)
        .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date)),
    [purchases, supplierId]
  );

  const supplierPayments = useMemo(
    () =>
      payments
        .filter((p) => p.party_type === 'supplier' && p.party_id === supplierId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [payments, supplierId]
  );

  const supplierReturns = useMemo(
    () => purchaseReturns.filter((r) => r.supplier_id === supplierId),
    [purchaseReturns, supplierId]
  );

  if (!supplier) {
    return (
      <div className="bizora-panel p-8 text-center">
        <p className="text-sm font-medium text-[var(--text-soft)]">
          Supplier not found.
        </p>
        <Link
          to="/suppliers"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Suppliers
        </Link>
      </div>
    );
  }

  const payable = supplierPayableById[supplier.id] ?? 0;
  const openPurchaseWithDue = supplierPurchases.find(
    (p) =>
      (p.status === 'ordered' || p.status === 'partially_received' || p.status === 'received') &&
      computeRemainingBalance(p.grand_total, p.amount_paid, p.credited_refund_total) > 0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/suppliers')}
            className="bizora-btn-secondary inline-flex h-10 w-10 items-center justify-center"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
                {supplier.name}
              </h1>
              {supplier.archived_at && (
                <span className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--text-muted)]">
                  Archived
                </span>
              )}
            </div>
            <p className="font-mono text-xs text-[var(--text-muted)]">
              {supplier.supplier_code}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm font-medium"
          >
            <Edit3 className="h-4 w-4" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setPayOpen(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2 text-sm font-medium text-[#0B3B2E] transition-opacity hover:opacity-90 dark:text-[var(--accent)]"
          >
            <CreditCard className="h-4 w-4" />
            Record Payment
          </button>
          <Link
            to={`/purchases/new?supplierId=${supplier.id}`}
            className="bizora-btn-primary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" />
            New Purchase
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="bizora-panel p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Supplier Details
          </h2>
          <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Phone</dt>
              <dd className="mt-0.5 font-medium text-[var(--text)]">
                {supplier.phone || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Email</dt>
              <dd className="mt-0.5 font-medium text-[var(--text)]">
                {supplier.email || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">State</dt>
              <dd className="mt-0.5 font-medium text-[var(--text)]">
                {getStateLabel(supplier.state_code)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">GSTIN</dt>
              <dd className="mt-0.5 font-mono font-medium text-[var(--text)]">
                {supplier.gstin || '—'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-[var(--text-muted)]">Address</dt>
              <dd className="mt-0.5 font-medium text-[var(--text)]">
                {supplier.address || '—'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bizora-panel p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Derived Supplier Balance
          </p>
          <p
            className={`mt-2 font-mono text-3xl font-bold tabular-nums ${
              payable > 0
                ? 'text-[var(--negative)]'
                : payable < 0
                  ? 'text-[var(--positive)]'
                  : 'text-[var(--text)]'
            }`}
          >
            {formatMoney(Math.abs(payable), sym)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {payable > 0
              ? 'Pending payable across purchase bills'
              : payable < 0
                ? 'Advance paid to supplier'
                : 'Account settled'}
          </p>
          <div className="mt-4 border-t border-[var(--border)] pt-3 text-xs text-[var(--text-muted)]">
            <div className="flex justify-between">
              <span>Purchases</span>
              <span className="font-mono font-semibold text-[var(--text)]">
                {supplierPurchases.length}
              </span>
            </div>
            <div className="mt-1 flex justify-between">
              <span>Purchase Returns</span>
              <span className="font-mono font-semibold text-[var(--text)]">
                {supplierReturns.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="bizora-panel overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-4">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Purchase Orders & Receipts
          </h2>
        </div>
        {supplierPurchases.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[var(--text-muted)]">
            <PackageCheck className="mx-auto mb-2 h-8 w-8 text-[var(--text-faint)]" />
            No purchases recorded for this supplier yet.
          </div>
        ) : (
          <div className="bizora-thin-scroll overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5">PO #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-row)]">
                {supplierPurchases.map((p) => {
                  const due =
                    p.status === 'ordered' ||
                    p.status === 'partially_received' ||
                    p.status === 'received'
                      ? computeRemainingBalance(
                          p.grand_total,
                          p.amount_paid,
                          p.credited_refund_total
                        )
                      : 0;
                  return (
                    <tr key={p.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                      <td className="px-4 py-3 font-mono text-xs">
                        <Link
                          to={`/purchases/${p.id}`}
                          className="font-semibold text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
                        >
                          {p.purchase_number ?? 'DRAFT'}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-soft)]">
                        {p.purchase_date}
                      </td>
                      <td className="px-4 py-3 text-xs uppercase text-[var(--text-soft)]">
                        {p.status.replace('_', ' ')} · {p.payment_status}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--text)]">
                        {formatMoney(p.grand_total, sym)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--negative)]">
                        {formatMoney(due, sym)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bizora-panel overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-4">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Payment & Refund History
          </h2>
        </div>
        {supplierPayments.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-[var(--text-muted)]">
            No supplier payments recorded yet.
          </div>
        ) : (
          <div className="bizora-thin-scroll overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Notes</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-row)]">
                {supplierPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-xs text-[var(--text-soft)]">
                      {p.payment_date}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[var(--text)]">
                      {p.is_refund
                        ? 'Refund Received'
                        : p.is_advance_or_credit
                          ? 'Supplier Advance'
                          : 'Bill Payment'}
                    </td>
                    <td className="px-4 py-3 text-xs uppercase text-[var(--text-muted)]">{p.method}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">{p.notes || '—'}</td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        p.is_refund
                          ? 'text-[var(--positive)]'
                          : 'text-[var(--negative)]'
                      }`}
                    >
                      {p.is_refund ? '+' : '-'}
                      {formatMoney(p.amount, sym)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedBusiness && user && (
        <>
          <PartyFormModal
            open={editOpen}
            partyType="supplier"
            businessId={selectedBusiness.id}
            ownerId={user.uid}
            editingParty={supplier}
            existingSuppliers={suppliers}
            onClose={() => setEditOpen(false)}
          />
          <RecordPaymentModal
            open={payOpen}
            businessId={selectedBusiness.id}
            ownerId={user.uid}
            currencySymbol={sym}
            direction="paid"
            partyType="supplier"
            partyId={supplier.id}
            partyName={supplier.name}
            purchaseId={openPurchaseWithDue?.id ?? null}
            documentLabel={
              openPurchaseWithDue
                ? openPurchaseWithDue.purchase_number ?? 'Purchase Bill'
                : 'Supplier Advance'
            }
            remainingBalance={
              openPurchaseWithDue
                ? computeRemainingBalance(
                    openPurchaseWithDue.grand_total,
                    openPurchaseWithDue.amount_paid,
                    openPurchaseWithDue.credited_refund_total
                  )
                : null
            }
            allowStandaloneAdvance={!openPurchaseWithDue}
            onClose={() => setPayOpen(false)}
          />
        </>
      )}
    </div>
  );
}
