import {useMemo, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {ArrowLeft, CreditCard, Edit3, Plus, ReceiptText} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {usePhase3} from '../contexts/Phase3Context';
import {getStateLabel} from '../lib/businessConfig';
import {computeRemainingBalance, formatMoney} from '../lib/financeMath';
import {PartyFormModal} from '../components/PartyFormModal';
import {RecordPaymentModal} from '../components/RecordPaymentModal';

export function CustomerDetailPage() {
  const {customerId} = useParams<{customerId: string}>();
  const navigate = useNavigate();
  const {user} = useAuth();
  const {selectedBusiness} = useBusiness();
  const {customers, sales, payments, saleReturns, customerOutstandingById} = usePhase3();

  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);

  const customer = useMemo(
    () => customers.find((c) => c.id === customerId) ?? null,
    [customers, customerId]
  );

  const sym = selectedBusiness?.currency_symbol ?? '₹';

  const customerSales = useMemo(
    () =>
      sales
        .filter((s) => s.customer_id === customerId)
        .sort((a, b) => b.sale_date.localeCompare(a.sale_date)),
    [sales, customerId]
  );

  const customerPayments = useMemo(
    () =>
      payments
        .filter((p) => p.party_type === 'customer' && p.party_id === customerId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [payments, customerId]
  );

  const customerReturns = useMemo(
    () => saleReturns.filter((r) => r.customer_id === customerId),
    [saleReturns, customerId]
  );

  if (!customer) {
    return (
      <div className="bizora-panel p-8 text-center">
        <p className="text-sm font-medium text-[var(--text-soft)]">
          Customer not found.
        </p>
        <Link
          to="/customers"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Customers
        </Link>
      </div>
    );
  }

  const outstanding = customerOutstandingById[customer.id] ?? 0;
  const openSaleWithDue = customerSales.find(
    (s) =>
      s.status === 'confirmed' &&
      computeRemainingBalance(s.grand_total, s.amount_paid, s.credited_refund_total) > 0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/customers')}
            className="bizora-btn-secondary inline-flex h-10 w-10 items-center justify-center"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
                {customer.name}
              </h1>
              {customer.archived_at && (
                <span className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--text-muted)]">
                  Archived
                </span>
              )}
            </div>
            <p className="font-mono text-xs text-[var(--text-muted)]">
              {customer.customer_code}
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
            to={`/sales/new?customerId=${customer.id}`}
            className="bizora-btn-primary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" />
            New Sale
          </Link>
        </div>
      </div>

      {/* Info & Derived Balance */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="bizora-panel p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Customer Details
          </h2>
          <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Phone</dt>
              <dd className="mt-0.5 font-medium text-[var(--text)]">
                {customer.phone || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Email</dt>
              <dd className="mt-0.5 font-medium text-[var(--text)]">
                {customer.email || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">State</dt>
              <dd className="mt-0.5 font-medium text-[var(--text)]">
                {getStateLabel(customer.state_code)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">GSTIN</dt>
              <dd className="mt-0.5 font-mono font-medium text-[var(--text)]">
                {customer.gstin || '—'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-[var(--text-muted)]">Address</dt>
              <dd className="mt-0.5 font-medium text-[var(--text)]">
                {customer.address || '—'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bizora-panel p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Derived Account Balance
          </p>
          <p
            className={`mt-2 font-mono text-3xl font-bold tabular-nums ${
              outstanding > 0
                ? 'text-amber-700 dark:text-[#FFD266]'
                : outstanding < 0
                  ? 'text-[var(--positive)]'
                  : 'text-[var(--text)]'
            }`}
          >
            {formatMoney(Math.abs(outstanding), sym)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {outstanding > 0
              ? 'Outstanding receivable from confirmed invoices'
              : outstanding < 0
                ? 'Customer credit / advance available'
                : 'Account fully settled'}
          </p>
          <div className="mt-4 border-t border-[var(--border)] pt-3 text-xs text-[var(--text-muted)]">
            <div className="flex justify-between">
              <span>Invoices</span>
              <span className="font-mono font-semibold text-[var(--text)]">
                {customerSales.length}
              </span>
            </div>
            <div className="mt-1 flex justify-between">
              <span>Returns</span>
              <span className="font-mono font-semibold text-[var(--text)]">
                {customerReturns.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bizora-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Sales & Invoices
          </h2>
        </div>
        {customerSales.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[var(--text-muted)]">
            <ReceiptText className="mx-auto mb-2 h-8 w-8 text-[var(--text-faint)]" />
            No sales recorded for this customer yet.
          </div>
        ) : (
          <div className="bizora-thin-scroll overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Invoice #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-row)]">
                {customerSales.map((s) => {
                  const due =
                    s.status === 'confirmed'
                      ? computeRemainingBalance(
                          s.grand_total,
                          s.amount_paid,
                          s.credited_refund_total
                        )
                      : 0;
                  return (
                    <tr key={s.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                      <td className="px-4 py-3 font-mono text-xs">
                        <Link
                          to={`/sales/${s.id}`}
                          className="font-semibold text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
                        >
                          {s.invoice_number ?? 'DRAFT'}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-soft)]">
                        {s.sale_date}
                      </td>
                      <td className="px-4 py-3 text-xs uppercase text-[var(--text-soft)]">
                        {s.status} · {s.payment_status}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--text)]">
                        {formatMoney(s.grand_total, sym)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-[#FFD266]">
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

      {/* Payment Ledger */}
      <div className="bizora-panel overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-4">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Payment & Refund History
          </h2>
        </div>
        {customerPayments.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-[var(--text-muted)]">
            No payments recorded yet.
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
                {customerPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-xs text-[var(--text-soft)]">
                      {p.payment_date}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[var(--text)]">
                      {p.is_refund
                        ? 'Refund Paid'
                        : p.is_advance_or_credit
                          ? 'Credit / Advance'
                          : 'Invoice Receipt'}
                    </td>
                    <td className="px-4 py-3 text-xs uppercase text-[var(--text-muted)]">{p.method}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">{p.notes || '—'}</td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        p.is_refund
                          ? 'text-[var(--negative)]'
                          : 'text-[var(--positive)]'
                      }`}
                    >
                      {p.is_refund ? '-' : '+'}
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
            partyType="customer"
            businessId={selectedBusiness.id}
            ownerId={user.uid}
            editingParty={customer}
            existingCustomers={customers}
            onClose={() => setEditOpen(false)}
          />
          <RecordPaymentModal
            open={payOpen}
            businessId={selectedBusiness.id}
            ownerId={user.uid}
            currencySymbol={sym}
            direction="received"
            partyType="customer"
            partyId={customer.id}
            partyName={customer.name}
            saleId={openSaleWithDue?.id ?? null}
            documentLabel={
              openSaleWithDue
                ? openSaleWithDue.invoice_number ?? 'Confirmed Invoice'
                : 'Customer Advance / Credit'
            }
            remainingBalance={
              openSaleWithDue
                ? computeRemainingBalance(
                    openSaleWithDue.grand_total,
                    openSaleWithDue.amount_paid,
                    openSaleWithDue.credited_refund_total
                  )
                : null
            }
            allowStandaloneAdvance={!openSaleWithDue}
            onClose={() => setPayOpen(false)}
          />
        </>
      )}
    </div>
  );
}
