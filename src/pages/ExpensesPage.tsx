import {useMemo, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {
  Archive,
  Calendar,
  Download,
  Edit2,
  Loader2,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import Decimal from 'decimal.js';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase4} from '../contexts/Phase4Context';
import {useToast} from '../contexts/ToastContext';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {DATE_PRESETS, getDateRangeForPreset} from '../lib/dateRange';
import {formatMoney, roundMoney} from '../lib/financeMath';
import {computeExpenseBreakdown} from '../lib/phase4Math';
import {saveExpense, toggleArchiveExpense} from '../lib/phase4Service';
import type {
  DateRangePreset,
  Expense,
  ExpensePaymentStatus,
  PaymentMethod,
} from '../types/database';

const PAYMENT_METHODS: Array<{value: PaymentMethod; label: string}> = [
  {value: 'cash', label: 'Cash'},
  {value: 'upi', label: 'UPI'},
  {value: 'bank_transfer', label: 'Bank Transfer'},
  {value: 'card', label: 'Card'},
  {value: 'cheque', label: 'Cheque'},
  {value: 'other', label: 'Other'},
];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function ExpensesPage() {
  const {user} = useAuth();
  const {selectedBusiness} = useBusiness();
  const {categories} = useInventory();
  const {expenses, loading} = usePhase4();
  const {showToast} = useToast();

  const [preset, setPreset] = useState<DateRangePreset>('this_month');
  const [customStart, setCustomStart] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState(todayIso);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ExpensePaymentStatus>('all');
  const [showArchived, setShowArchived] = useState(false);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseDate, setExpenseDate] = useState(todayIso);
  const [categoryId, setCategoryId] = useState<string>('');
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [description, setDescription] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [amount, setAmount] = useState('');
  const [taxAmount, setTaxAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentStatus, setPaymentStatus] = useState<ExpensePaymentStatus>('paid');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<Expense | null>(null);
  const [archiving, setArchiving] = useState(false);

  const dateRange = useMemo(
    () => getDateRangeForPreset(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const expenseCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === 'expense' && c.archived_at === null)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [categories]
  );

  const categoryFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of expenseCategories) set.add(c.name);
    for (const e of expenses) {
      if (e.category_name) set.add(e.category_name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [expenseCategories, expenses]);

  const breakdown = useMemo(
    () =>
      computeExpenseBreakdown({
        expenses,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    [expenses, dateRange]
  );

  const unpaidInPeriod = useMemo(() => {
    return expenses
      .filter(
        (e) =>
          e.archived_at === null &&
          e.payment_status === 'unpaid' &&
          e.expense_date >= dateRange.startDate &&
          e.expense_date <= dateRange.endDate
      )
      .reduce((acc, e) => acc.plus(new Decimal(e.total_amount)), new Decimal(0))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber();
  }, [expenses, dateRange]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (!showArchived && e.archived_at !== null) return false;
      if (e.expense_date < dateRange.startDate || e.expense_date > dateRange.endDate) {
        return false;
      }
      if (categoryFilter !== 'all' && e.category_name !== categoryFilter) return false;
      if (statusFilter !== 'all' && e.payment_status !== statusFilter) return false;
      if (q) {
        const hay = `${e.description} ${e.category_name} ${e.vendor_name ?? ''} ${e.reference_no ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, showArchived, dateRange, categoryFilter, statusFilter, search]);

  if (!selectedBusiness || !user) return null;
  const symbol = selectedBusiness.currency_symbol || '₹';

  const openCreateModal = () => {
    setEditingExpense(null);
    setExpenseDate(todayIso());
    const firstCat = expenseCategories[0];
    setCategoryId(firstCat ? firstCat.id : '__custom');
    setCustomCategoryName(firstCat ? firstCat.name : 'General');
    setDescription('');
    setVendorName('');
    setAmount('');
    setTaxAmount('0');
    setPaymentMethod('cash');
    setPaymentStatus('paid');
    setReferenceNo('');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    if (exp.is_salary_expense) {
      showToast('info', 'Payroll expense', 'Salary disbursements are managed in Staff & Payroll.');
      return;
    }
    setEditingExpense(exp);
    setExpenseDate(exp.expense_date);
    const matchingCat = expenseCategories.find((c) => c.id === exp.category_id);
    setCategoryId(matchingCat ? matchingCat.id : '__custom');
    setCustomCategoryName(exp.category_name);
    setDescription(exp.description);
    setVendorName(exp.vendor_name ?? '');
    setAmount(String(exp.amount));
    setTaxAmount(String(exp.tax_amount));
    setPaymentMethod(exp.payment_method);
    setPaymentStatus(exp.payment_status);
    setReferenceNo(exp.reference_no ?? '');
    setNotes(exp.notes ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const amt = Number(amount);
    const tax = Number(taxAmount || 0);
    if (!Number.isFinite(amt) || amt < 0) {
      setFormError('Enter a valid non-negative expense amount.');
      return;
    }
    if (!Number.isFinite(tax) || tax < 0) {
      setFormError('Tax amount must be zero or positive.');
      return;
    }

    const selectedCat = expenseCategories.find((c) => c.id === categoryId);
    const resolvedCategoryId = selectedCat ? selectedCat.id : null;
    const resolvedCategoryName = selectedCat
      ? selectedCat.name
      : customCategoryName.trim() || 'General';

    setSaving(true);
    try {
      const res = await saveExpense({
        id: editingExpense?.id,
        businessId: selectedBusiness.id,
        ownerId: user.uid,
        expenseDate,
        categoryId: resolvedCategoryId,
        categoryName: resolvedCategoryName,
        description,
        vendorName: vendorName.trim() || null,
        amount: amt,
        taxAmount: tax,
        paymentMethod,
        paymentStatus,
        referenceNo: referenceNo.trim() || null,
        notes: notes.trim() || null,
        existingExpense: editingExpense,
      });

      if (res.error) {
        setFormError(res.error);
        return;
      }

      showToast('success', editingExpense ? 'Expense updated' : 'Expense recorded');
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    const willArchive = archiveTarget.archived_at === null;
    setArchiving(true);
    const res = await toggleArchiveExpense(archiveTarget, willArchive);
    setArchiving(false);
    setArchiveTarget(null);
    if (res.error) {
      showToast('error', 'Action failed', res.error);
      return;
    }
    showToast('success', willArchive ? 'Expense archived' : 'Expense restored');
  };

  const handleExportCsv = () => {
    const header = [
      'Date',
      'Category',
      'Description',
      'Vendor',
      'Amount (Excl. Tax)',
      'Tax',
      'Total',
      'Method',
      'Status',
      'Reference',
      'Source',
    ];
    const rows = filteredExpenses.map((e) => [
      e.expense_date,
      e.category_name,
      e.description,
      e.vendor_name ?? '',
      roundMoney(e.amount).toFixed(2),
      roundMoney(e.tax_amount).toFixed(2),
      roundMoney(e.total_amount).toFixed(2),
      e.payment_method,
      e.payment_status,
      e.reference_no ?? '',
      e.is_salary_expense ? 'Payroll' : 'Manual',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bizora-expenses-${dateRange.startDate}-to-${dateRange.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewTotal = roundMoney(
    (Number.isFinite(Number(amount)) ? Number(amount) : 0) +
      (Number.isFinite(Number(taxAmount)) ? Number(taxAmount) : 0)
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Expenses & Bills
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track operating costs, input GST on bills, and linked payroll disbursements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredExpenses.length === 0}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            <span>Record Expense</span>
          </button>
        </div>
      </div>

      {/* Period Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {DATE_PRESETS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setPreset(item.value)}
              className={`min-h-8 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                preset === item.value
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {preset === 'custom' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={customEnd}
              min={customStart}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Calendar className="h-3.5 w-3.5" />
            <span className="tabular-nums">
              {dateRange.startDate} to {dateRange.endDate}
            </span>
          </p>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Operating Expenses (Excl. Tax)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(breakdown.totalAmountExclTax, symbol)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {breakdown.count} {breakdown.count === 1 ? 'entry' : 'entries'} in period
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Input Tax on Expense Bills
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(breakdown.totalTaxAmount, symbol)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Total bills incl. tax: {formatMoney(breakdown.totalCashIncludingTax, symbol)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Paid Salaries Included
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {formatMoney(breakdown.salaryExpenses, symbol)}
          </p>
          <Link
            to="/staff"
            className="mt-1 inline-block text-xs text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Managed via Staff & Payroll →
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Unpaid Expense Bills
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {formatMoney(unpaidInPeriod, symbol)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Accrued expenses pending payout
          </p>
        </div>
      </div>

      {/* Category Breakdown */}
      {breakdown.items.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Category breakdown ({dateRange.label})
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {breakdown.items.map((item) => (
              <div
                key={item.categoryName}
                className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {item.categoryName}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(item.amount, symbol)}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-indigo-600"
                    style={{width: `${Math.min(100, item.sharePercent)}%`}}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {item.sharePercent}% · {item.count} {item.count === 1 ? 'entry' : 'entries'}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-56 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, vendor, ref…"
              className="min-h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All categories</option>
            {categoryFilterOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ExpensePaymentStatus)}
            aria-label="Filter by payment status"
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All statuses</option>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid</option>
          </select>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          <span>Show archived</span>
        </label>
      </div>

      {/* Expense Ledger Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading expenses…</div>
        ) : filteredExpenses.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <Receipt className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              No expenses found in {dateRange.label}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Record rent, utilities, software, or vendor bills here. Paid salaries from Staff &
              Payroll appear automatically.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Record Expense</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Description & Payee</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Method & Status</th>
                  <th className="px-4 py-3 text-right font-medium">Base</th>
                  <th className="px-4 py-3 text-right font-medium">Tax</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredExpenses.map((exp) => {
                  const archived = exp.archived_at !== null;
                  return (
                    <tr
                      key={exp.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                        archived ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {exp.expense_date}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {exp.description}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {exp.vendor_name || 'No vendor'}
                          {exp.reference_no ? ` · Ref ${exp.reference_no}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        <span>{exp.category_name}</span>
                        {exp.is_salary_expense && (
                          <span className="ml-2 inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            <UserCheck className="h-3 w-3" />
                            Payroll
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="capitalize text-slate-700 dark:text-slate-300">
                          {exp.payment_method.replace('_', ' ')}
                        </span>
                        <span
                          className={`ml-2 text-[11px] font-medium ${
                            exp.payment_status === 'paid'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {exp.payment_status === 'paid' ? 'Paid' : 'Unpaid'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatMoney(exp.amount, symbol)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatMoney(exp.tax_amount, symbol)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(exp.total_amount, symbol)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {exp.is_salary_expense ? (
                          <Link
                            to="/staff"
                            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            View Payroll
                          </Link>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(exp)}
                              aria-label="Edit expense"
                              className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(exp)}
                              aria-label={archived ? 'Restore expense' : 'Archive expense'}
                              className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {archived ? (
                                <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Archive className="h-3.5 w-3.5 text-rose-600" />
                              )}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={() => !saving && setModalOpen(false)} />
          <div className="relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingExpense ? 'Edit Expense' : 'Record Operating Expense'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Expense Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category *
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                    <option value="__custom">Custom / Other</option>
                  </select>
                </div>
              </div>

              {categoryId === '__custom' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={customCategoryName}
                    onChange={(e) => setCustomCategoryName(e.target.value)}
                    placeholder="e.g., Office Rent, Internet, Logistics"
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description *
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What was this expense for?"
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Vendor / Payee
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="Optional payee"
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Bill / Reference #
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="Optional bill no."
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Amount Excl. Tax ({symbol}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Input GST / Tax ({symbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={taxAmount}
                    onChange={(e) => setTaxAmount(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                <span className="text-slate-600 dark:text-slate-400">Total Bill Amount</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatMoney(previewTotal, symbol)}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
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
                    Payment Status
                  </label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as ExpensePaymentStatus)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="paid">Paid</option>
                    <option value="unpaid">Unpaid (Payable)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional internal note"
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{editingExpense ? 'Save Changes' : 'Record Expense'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={
          archiveTarget?.archived_at === null
            ? `Archive "${archiveTarget?.description}"?`
            : `Restore "${archiveTarget?.description}"?`
        }
        description={
          archiveTarget?.archived_at === null
            ? 'Archived expenses are excluded from Profit & Loss, GST input claims, and Cash Flow totals.'
            : 'Restored expenses are included back in financial totals.'
        }
        confirmLabel={archiveTarget?.archived_at === null ? 'Archive' : 'Restore'}
        destructive={archiveTarget?.archived_at === null}
        loading={archiving}
        onConfirm={() => void handleConfirmArchive()}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
