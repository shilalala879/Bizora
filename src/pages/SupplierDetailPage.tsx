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
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
          Supplier not found.
        </p>
        <Link
          to="/suppliers"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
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
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {supplier.name}
              </h1>
              {supplier.archived_at && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                  Archived
                </span>
              )}
            </div>
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {supplier.supplier_code}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Edit3 className="h-4 w-4" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setPayOpen(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300"
          >
            <CreditCard className="h-4 w-4" />
            Record Payment
          </button>
          <Link
            to={`/purchases/new?supplierId=${supplier.id}`}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Purchase
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Supplier Details
          </h2>
          <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Phone</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {supplier.phone || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Email</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {supplier.email || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">State</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {getStateLabel(supplier.state_code)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">GSTIN</dt>
              <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                {supplier.gstin || '—'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Address</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {supplier.address || '—'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Derived Supplier Balance
          </p>
          <p
            className={`mt-2 font-mono text-3xl font-bold tabular-nums ${
              payable > 0
                ? 'text-rose-600 dark:text-rose-400'
                : payable < 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatMoney(Math.abs(payable), sym)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {payable > 0
              ? 'Pending payable across purchase bills'
              : payable < 0
                ? 'Advance paid to supplier'
                : 'Account settled'}
          </p>
          <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800">
            <div className="flex justify-between">
              <span>Purchases</span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {supplierPurchases.length}
              </span>
            </div>
            <div className="mt-1 flex justify-between">
              <span>Purchase Returns</span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {supplierReturns.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Purchase Orders & Receipts
          </h2>
        </div>
        {supplierPurchases.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <PackageCheck className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
            No purchases recorded for this supplier yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-2.5">PO #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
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
                    <tr key={p.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-xs">
                        <Link
                          to={`/purchases/${p.id}`}
                          className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {p.purchase_number ?? 'DRAFT'}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {p.purchase_date}
                      </td>
                      <td className="px-4 py-3 text-xs uppercase text-slate-600 dark:text-slate-300">
                        {p.status.replace('_', ' ')} · {p.payment_status}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(p.grand_total, sym)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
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

      <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Payment & Refund History
          </h2>
        </div>
        {supplierPayments.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No supplier payments recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Notes</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {supplierPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {p.payment_date}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                      {p.is_refund
                        ? 'Refund Received'
                        : p.is_advance_or_credit
                          ? 'Supplier Advance'
                          : 'Bill Payment'}
                    </td>
                    <td className="px-4 py-3 text-xs uppercase text-slate-500">{p.method}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{p.notes || '—'}</td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        p.is_refund
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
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
