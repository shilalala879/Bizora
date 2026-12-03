import {useEffect, useState, type FormEvent} from 'react';
import {X} from 'lucide-react';
import {extractStateCodeFromGstin, INDIAN_STATES} from '../lib/businessConfig';
import {validateEmail, validatePhone} from '../lib/validation';
import {saveCustomer, saveSupplier} from '../lib/phase3Service';
import {useToast} from '../contexts/ToastContext';
import type {Customer, Supplier} from '../types/database';

interface PartyFormModalProps {
  open: boolean;
  partyType: 'customer' | 'supplier';
  businessId: string;
  ownerId: string;
  editingParty?: Customer | Supplier | null;
  existingCustomers?: Customer[];
  existingSuppliers?: Supplier[];
  onClose: () => void;
  onSaved?: (savedId: string, savedName: string) => void;
}

export function PartyFormModal({
  open,
  partyType,
  businessId,
  ownerId,
  editingParty = null,
  existingCustomers = [],
  existingSuppliers = [],
  onClose,
  onSaved,
}: PartyFormModalProps) {
  const {showToast} = useToast();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [gstin, setGstin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingParty) {
      setCode(
        partyType === 'customer'
          ? (editingParty as Customer).customer_code
          : (editingParty as Supplier).supplier_code
      );
      setName(editingParty.name);
      setPhone(editingParty.phone ?? '');
      setEmail(editingParty.email ?? '');
      setAddress(editingParty.address ?? '');
      setStateCode(editingParty.state_code ?? '');
      setGstin(editingParty.gstin ?? '');
    } else {
      const prefix = partyType === 'customer' ? 'CUST' : 'SUP';
      const count =
        (partyType === 'customer' ? existingCustomers.length : existingSuppliers.length) + 1;
      setCode(`${prefix}-${String(count).padStart(3, '0')}`);
      setName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setStateCode('');
      setGstin('');
    }
  }, [open, editingParty, partyType, existingCustomers.length, existingSuppliers.length]);

  if (!open) return null;

  const handleGstinChange = (value: string) => {
    const upper = value.toUpperCase();
    setGstin(upper);
    const derived = extractStateCodeFromGstin(upper);
    if (derived && !stateCode) {
      setStateCode(derived);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!code.trim()) {
      setError(`${partyType === 'customer' ? 'Customer' : 'Supplier'} code is required.`);
      return;
    }
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    if (email.trim()) {
      const emailErr = validateEmail(email);
      if (emailErr) {
        setError(emailErr);
        return;
      }
    }
    if (phone.trim()) {
      const phoneErr = validatePhone(phone);
      if (phoneErr) {
        setError(phoneErr);
        return;
      }
    }

    setSaving(true);
    try {
      const result =
        partyType === 'customer'
          ? await saveCustomer({
              id: editingParty?.id,
              businessId,
              ownerId,
              customerCode: code.trim(),
              name: name.trim(),
              phone: phone.trim() || null,
              email: email.trim() || null,
              address: address.trim() || null,
              stateCode: stateCode.trim() || null,
              gstin: gstin.trim() || null,
              existingCustomers,
            })
          : await saveSupplier({
              id: editingParty?.id,
              businessId,
              ownerId,
              supplierCode: code.trim(),
              name: name.trim(),
              phone: phone.trim() || null,
              email: email.trim() || null,
              address: address.trim() || null,
              stateCode: stateCode.trim() || null,
              gstin: gstin.trim() || null,
              existingSuppliers,
            });

      if (result.error) {
        setError(result.error);
        return;
      }

      showToast(
        'success',
        `${partyType === 'customer' ? 'Customer' : 'Supplier'} ${editingParty ? 'updated' : 'added'}.`
      );
      onSaved?.(result.id, name.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const label = partyType === 'customer' ? 'Customer' : 'Supplier';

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
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {editingParty ? `Edit ${label}` : `Add ${label}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {label} Code *
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={40}
                required
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full / Business Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                required
                placeholder={`Enter ${partyType} name`}
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Phone
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                maxLength={32}
                placeholder="+91 98765 43210"
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={254}
                placeholder="billing@example.com"
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                State (for GST split)
              </label>
              <select
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="">Not specified</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                GSTIN (optional)
              </label>
              <input
                type="text"
                value={gstin}
                onChange={(e) => handleGstinChange(e.target.value)}
                maxLength={15}
                placeholder="27AAPFU0939F1ZV"
                className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Billing / Street Address
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              maxLength={300}
              placeholder="Street, city, postal code"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
              {saving ? 'Saving…' : editingParty ? `Update ${label}` : `Create ${label}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
