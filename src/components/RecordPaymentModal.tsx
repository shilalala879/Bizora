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
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
        onClick={() => !saving && onClose()}
      />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {direction === 'received' ? 'Record Customer Receipt' : 'Record Supplier Payment'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {partyName}
              {documentLabel ? ` · ${documentLabel}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          {isLinkedDoc && remainingBalance !== null && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
              <span className="text-slate-600 dark:text-slate-400">Remaining balance</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(remainingBalance, currencySymbol)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Amount ({currencySymbol}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Payment Date *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Method *
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reference / UTR #
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                maxLength={80}
                placeholder="Optional ref no."
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {isLinkedDoc && partyId && (
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <input
                type="checkbox"
                checked={allowOverpayCredit}
                onChange={(e) => setAllowOverpayCredit(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                Allow excess amount as unallocated{' '}
                {partyType === 'customer' ? 'customer credit' : 'supplier advance'}.
              </span>
            </label>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={300}
              placeholder="Optional payment memo"
              className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-10 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? 'Recording…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
