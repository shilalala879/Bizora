import {useEffect, useState, type FormEvent} from 'react';
import {X} from 'lucide-react';
import {formatMoney, roundMoney} from '../lib/financeMath';
import {recordPayment} from '../lib/phase3Service';
import {useToast} from '../contexts/ToastContext';
import type {PaymentMethod} from '../types/database';

interface RecordPaymentModalProps {
  open: boolean;
  businessId: string;
  ownerId: string;
  currencySymbol: string;
  direction: 'received' | 'paid';
  partyType: 'customer' | 'supplier';
  partyId: string | null;
  partyName: string;
  saleId?: string | null;
  purchaseId?: string | null;
  documentLabel?: string;
  remainingBalance?: number | null;
  allowStandaloneAdvance?: boolean;
  onClose: () => void;
  onRecorded?: () => void;
}

const PAYMENT_METHODS: Array<{value: PaymentMethod; label: string}> = [
  {value: 'cash', label: 'Cash'},
  {value: 'upi', label: 'UPI'},
  {value: 'bank_transfer', label: 'Bank Transfer'},
  {value: 'card', label: 'Card'},
  {value: 'cheque', label: 'Cheque'},
  {value: 'other', label: 'Other'},
];

function todayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function RecordPaymentModal({
  open,
  businessId,
  ownerId,
  currencySymbol,
  direction,
  partyType,
  partyId,
  partyName,
  saleId = null,
  purchaseId = null,
  documentLabel,
  remainingBalance = null,
  allowStandaloneAdvance = false,
  onClose,
  onRecorded,
}: RecordPaymentModalProps) {
  const {showToast} = useToast();
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayStr());
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [allowOverpayCredit, setAllowOverpayCredit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAmount(remainingBalance && remainingBalance > 0 ? String(roundMoney(remainingBalance)) : '');
    setPaymentDate(todayStr());
    setMethod('cash');
    setReferenceNo('');
    setNotes('');
    setAllowOverpayCredit(Boolean(allowStandaloneAdvance && !saleId && !purchaseId));
  }, [open, remainingBalance, allowStandaloneAdvance, saleId, purchaseId]);

  if (!open) return null;

  const isLinkedDoc = Boolean(saleId || purchaseId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const res = await recordPayment({
        businessId,
        ownerId,
        direction,
        partyType,
        partyId,
        partyName,
        saleId,
        purchaseId,
        amount: numAmt,
        paymentDate,
        method,
        referenceNo: referenceNo.trim() || null,
        notes: notes.trim() || null,
        allowOverpaymentAsCredit: isLinkedDoc ? allowOverpayCredit : true,
      });

      if (res.error) {
        setError(res.error);
        return;
      }

      showToast(
        'success',
        direction === 'received' ? 'Payment receipt recorded.' : 'Supplier payment recorded.'
      );
      onRecorded?.();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="bizora-modal-backdrop fixed inset-0"
        onClick={() => !saving && onClose()}
      />
      <div className="bizora-modal bizora-thin-scroll relative z-10 max-h-[92vh] w-full max-w-md overflow-y-auto p-6">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text)]">
              {direction === 'received' ? 'Record Customer Receipt' : 'Record Supplier Payment'}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {partyName}
              {documentLabel ? ` · ${documentLabel}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-[#FF5C7A]">
              {error}
            </div>
          )}

          {isLinkedDoc && remainingBalance !== null && (
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs">
              <span className="text-[var(--text-muted)]">Remaining balance</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--text)]">
                {formatMoney(remainingBalance, currencySymbol)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                Amount ({currencySymbol}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="bizora-input min-h-10 w-full px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                Payment Date *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                Method *
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                Reference / UTR #
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                maxLength={80}
                placeholder="Optional ref no."
                className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          {isLinkedDoc && partyId && (
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text-muted)]">
              <input
                type="checkbox"
                checked={allowOverpayCredit}
                onChange={(e) => setAllowOverpayCredit(e.target.checked)}
                className="mt-0.5 rounded border-[var(--border-strong)]"
              />
              <span>
                Allow excess amount as unallocated{' '}
                {partyType === 'customer' ? 'customer credit' : 'supplier advance'}.
              </span>
            </label>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={300}
              placeholder="Optional payment memo"
              className="bizora-input min-h-10 w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="bizora-btn-secondary min-h-10 px-4 py-2 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bizora-btn-primary min-h-10 px-5 py-2 text-sm"
            >
              {saving ? 'Recording…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
