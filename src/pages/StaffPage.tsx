import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {
  Archive,
  CalendarCheck,
  Check,
  Edit2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {usePhase4} from '../contexts/Phase4Context';
import {useToast} from '../contexts/ToastContext';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {formatMoney} from '../lib/financeMath';
import {
  computeSalaryPreview,
  getDefaultWorkingDaysInMonth,
} from '../lib/phase4Math';
import {
  cancelDraftSalaryRecord,
  markAllPresentForDate,
  paySalaryRecord,
  saveDraftSalaryRecord,
  saveEmployee,
  toggleArchiveEmployee,
  upsertAttendanceRecord,
} from '../lib/phase4Service';
import type {
  AttendanceStatus,
  Employee,
  EmployeeStatus,
  PaymentMethod,
  PayType,
  SalaryRecord,
} from '../types/database';

type StaffTab = 'roster' | 'attendance' | 'payroll';

const PAY_METHODS: Array<{value: PaymentMethod; label: string}> = [
  {value: 'bank_transfer', label: 'Bank Transfer'},
  {value: 'upi', label: 'UPI'},
  {value: 'cash', label: 'Cash'},
  {value: 'cheque', label: 'Cheque'},
  {value: 'card', label: 'Card'},
  {value: 'other', label: 'Other'},
];

const ATTENDANCE_STATUSES: Array<{value: AttendanceStatus; label: string}> = [
  {value: 'present', label: 'Present'},
  {value: 'half_day', label: 'Half Day'},
  {value: 'paid_leave', label: 'Paid Leave'},
  {value: 'unpaid_leave', label: 'Unpaid Leave'},
  {value: 'absent', label: 'Absent'},
];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function currentMonthIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function StaffPage() {
  const {user} = useAuth();
  const {selectedBusiness} = useBusiness();
  const {categories} = useInventory();
  const {employees, attendance, salaryRecords, loading} = usePhase4();
  const {showToast} = useToast();

  const [activeTab, setActiveTab] = useState<StaffTab>('roster');

  // Roster filters & modal
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EmployeeStatus>('all');
  const [showArchived, setShowArchived] = useState(false);

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [empCode, setEmpCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [joinDate, setJoinDate] = useState(todayIso);
  const [payType, setPayType] = useState<PayType>('monthly');
  const [basePayRate, setBasePayRate] = useState('');
  const [empPayMethod, setEmpPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [bankOrUpiNote, setBankOrUpiNote] = useState('');
  const [empStatus, setEmpStatus] = useState<EmployeeStatus>('active');
  const [savingEmp, setSavingEmp] = useState(false);
  const [empError, setEmpError] = useState<string | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<Employee | null>(null);
  const [archiving, setArchiving] = useState(false);

  // Attendance tab state
  const [workDate, setWorkDate] = useState(todayIso);
  const [attendanceDraft, setAttendanceDraft] = useState<
    Record<string, {status: AttendanceStatus; hours: string; notes: string}>
  >({});
  const [savingAttId, setSavingAttId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  // Payroll tab state
  const [payMonth, setPayMonth] = useState(currentMonthIso);
  const [workingDays, setWorkingDays] = useState(() =>
    String(getDefaultWorkingDaysInMonth(currentMonthIso()))
  );
  const [draftModalOpen, setDraftModalOpen] = useState(false);
  const [draftEmployee, setDraftEmployee] = useState<Employee | null>(null);
  const [editingSalary, setEditingSalary] = useState<SalaryRecord | null>(null);
  const [bonusAmount, setBonusAmount] = useState('0');
  const [deductionsAmount, setDeductionsAmount] = useState('0');
  const [salaryMethod, setSalaryMethod] = useState<PaymentMethod>('bank_transfer');
  const [salaryNotes, setSalaryNotes] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);

  // Pay salary modal
  const [payTarget, setPayTarget] = useState<SalaryRecord | null>(null);
  const [paidDate, setPaidDate] = useState(todayIso);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [paying, setPaying] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<SalaryRecord | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    setWorkingDays(String(getDefaultWorkingDaysInMonth(payMonth)));
  }, [payMonth]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.archived_at === null && e.status === 'active'),
    [employees]
  );

  // Sync attendance draft whenever workDate or attendance collection changes
  useEffect(() => {
    const next: Record<string, {status: AttendanceStatus; hours: string; notes: string}> = {};
    for (const emp of activeEmployees) {
      const existing = attendance.find(
        (a) => a.employee_id === emp.id && a.work_date === workDate
      );
      next[emp.id] = existing
        ? {
            status: existing.status,
            hours: String(existing.hours_worked),
            notes: existing.notes ?? '',
          }
        : {
            status: 'present',
            hours: '8',
            notes: '',
          };
    }
    setAttendanceDraft(next);
  }, [activeEmployees, attendance, workDate]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (!showArchived && e.archived_at !== null) return false;
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (q) {
        const hay = `${e.employee_code} ${e.full_name} ${e.role_title} ${e.phone ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [employees, showArchived, statusFilter, search]);

  const monthSalaries = useMemo(
    () => salaryRecords.filter((sr) => sr.pay_month === payMonth),
    [salaryRecords, payMonth]
  );

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense' && c.archived_at === null),
    [categories]
  );

  if (!selectedBusiness || !user) return null;
  const symbol = selectedBusiness.currency_symbol || '₹';

  const openCreateEmployee = () => {
    const nextNum = employees.length + 1;
    setEditingEmployee(null);
    setEmpCode(`EMP-${String(nextNum).padStart(3, '0')}`);
    setFullName('');
    setRoleTitle('');
    setPhone('');
    setEmail('');
    setJoinDate(todayIso());
    setPayType('monthly');
    setBasePayRate('');
    setEmpPayMethod('bank_transfer');
    setBankOrUpiNote('');
    setEmpStatus('active');
    setEmpError(null);
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: Employee) => {
    setEditingEmployee(emp);
    setEmpCode(emp.employee_code);
    setFullName(emp.full_name);
    setRoleTitle(emp.role_title);
    setPhone(emp.phone ?? '');
    setEmail(emp.email ?? '');
    setJoinDate(emp.join_date);
    setPayType(emp.pay_type);
    setBasePayRate(String(emp.base_pay_rate));
    setEmpPayMethod(emp.payment_method);
    setBankOrUpiNote(emp.bank_or_upi_note ?? '');
    setEmpStatus(emp.status);
    setEmpError(null);
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: FormEvent) => {
    e.preventDefault();
    setEmpError(null);
    const rate = Number(basePayRate);
    if (!Number.isFinite(rate) || rate < 0) {
      setEmpError('Base pay rate must be zero or positive.');
      return;
    }

    setSavingEmp(true);
    try {
      const res = await saveEmployee({
        id: editingEmployee?.id,
        businessId: selectedBusiness.id,
        ownerId: user.uid,
        employeeCode: empCode,
        fullName,
        roleTitle,
        phone: phone.trim() || null,
        email: email.trim() || null,
        joinDate,
        payType,
        basePayRate: rate,
        paymentMethod: empPayMethod,
        bankOrUpiNote: bankOrUpiNote.trim() || null,
        status: empStatus,
        existingEmployees: employees,
      });
      if (res.error) {
        setEmpError(res.error);
        return;
      }
      showToast('success', editingEmployee ? 'Staff member updated' : 'Staff member added');
      setEmpModalOpen(false);
    } finally {
      setSavingEmp(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!archiveTarget) return;
    const willArchive = archiveTarget.archived_at === null;
    setArchiving(true);
    const res = await toggleArchiveEmployee(archiveTarget, willArchive);
    setArchiving(false);
    setArchiveTarget(null);
    if (res.error) {
      showToast('error', 'Action failed', res.error);
      return;
    }
    showToast('success', willArchive ? 'Employee archived' : 'Employee restored');
  };

  const handleSaveAttendance = async (emp: Employee) => {
    const row = attendanceDraft[emp.id];
    if (!row) return;
    const hours = Number(row.hours || 0);
    setSavingAttId(emp.id);
    try {
      const res = await upsertAttendanceRecord({
        businessId: selectedBusiness.id,
        ownerId: user.uid,
        employeeId: emp.id,
        workDate,
        status: row.status,
        hoursWorked: hours,
        notes: row.notes.trim() || null,
      });
      if (res.error) {
        showToast('error', 'Could not save attendance', res.error);
        return;
      }
      showToast('success', `Saved attendance for ${emp.full_name}`);
    } finally {
      setSavingAttId(null);
    }
  };

  const handleMarkAllPresent = async () => {
    setMarkingAll(true);
    try {
      const res = await markAllPresentForDate({
        businessId: selectedBusiness.id,
        ownerId: user.uid,
        employees,
        workDate,
      });
      if (res.error) {
        showToast('error', 'Bulk mark failed', res.error);
        return;
      }
      showToast('success', `Marked unmarked active staff present for ${workDate}`);
    } finally {
      setMarkingAll(false);
    }
  };

  const openGenerateDraft = (emp: Employee, existingDraft?: SalaryRecord | null) => {
    setDraftEmployee(emp);
    setEditingSalary(existingDraft ?? null);
    setBonusAmount(existingDraft ? String(existingDraft.bonus_amount) : '0');
    setDeductionsAmount(existingDraft ? String(existingDraft.deductions_amount) : '0');
    setSalaryMethod(existingDraft ? existingDraft.payment_method : emp.payment_method);
    setSalaryNotes(existingDraft?.notes ?? '');
    setDraftError(null);
    setDraftModalOpen(true);
  };

  const liveDraftPreview = useMemo(() => {
    if (!draftEmployee) return null;
    return computeSalaryPreview({
      employee: draftEmployee,
      payMonth,
      workingDays: Number(workingDays || 0),
      attendanceRecords: attendance,
      bonusAmount: Number(bonusAmount || 0),
      deductionsAmount: Number(deductionsAmount || 0),
    });
  }, [draftEmployee, payMonth, workingDays, attendance, bonusAmount, deductionsAmount]);

  const handleSaveSalaryDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!draftEmployee) return;
    setDraftError(null);
    setSavingDraft(true);
    try {
      const res = await saveDraftSalaryRecord({
        id: editingSalary?.id,
        businessId: selectedBusiness.id,
        ownerId: user.uid,
        employee: draftEmployee,
        payMonth,
        workingDays: Number(workingDays || 0),
        attendanceRecords: attendance,
        bonusAmount: Number(bonusAmount || 0),
        deductionsAmount: Number(deductionsAmount || 0),
        paymentMethod: salaryMethod,
        notes: salaryNotes.trim() || null,
        existingSalaryRecords: salaryRecords,
      });
      if (res.error) {
        setDraftError(res.error);
        return;
      }
      showToast('success', editingSalary ? 'Salary draft updated' : 'Salary draft created');
      setDraftModalOpen(false);
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePaySalary = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setPaying(true);
    try {
      const res = await paySalaryRecord({
        salaryRecord: payTarget,
        paidDate,
        paymentMethod: payMethod,
        referenceNo: payRef.trim() || null,
        notes: payNotes.trim() || null,
        expenseCategories,
      });
      if (res.error) {
        showToast('error', 'Payout failed', res.error);
        return;
      }
      showToast(
        'success',
        'Salary paid & posted to Expenses',
        `${payTarget.employee_name} (${payTarget.pay_month}) recorded under Salaries & Wages.`
      );
      setPayTarget(null);
    } finally {
      setPaying(false);
    }
  };

  const handleCancelDraft = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    const res = await cancelDraftSalaryRecord(cancelTarget);
    setCancelling(false);
    setCancelTarget(null);
    if (res.error) {
      showToast('error', 'Could not cancel draft', res.error);
      return;
    }
    showToast('success', 'Salary draft cancelled');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Staff, Attendance & Payroll
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage your team, daily attendance, and monthly salary disbursements synced to Expenses.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateEmployee}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          <span>Add Staff Member</span>
        </button>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Staff & Payroll views"
        className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
      >
        {(
          [
            {id: 'roster', label: `Team Roster (${activeEmployees.length})`, icon: Users},
            {id: 'attendance', label: 'Daily Attendance', icon: CalendarCheck},
            {id: 'payroll', label: 'Monthly Payroll', icon: Wallet},
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: TEAM ROSTER */}
      {activeTab === 'roster' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative min-w-56 flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, code, role…"
                  className="min-h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | EmployeeStatus)}
                className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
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

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500">Loading staff…</div>
            ) : filteredEmployees.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <UserCheck className="h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No staff members added yet
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  Add employees with monthly, daily, or hourly pay rates to mark attendance and run
                  payroll.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-4 py-3 font-medium">Code</th>
                      <th className="px-4 py-3 font-medium">Name & Role</th>
                      <th className="px-4 py-3 font-medium">Contact</th>
                      <th className="px-4 py-3 font-medium">Pay Structure</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredEmployees.map((emp) => {
                      const archived = emp.archived_at !== null;
                      return (
                        <tr key={emp.id} className={archived ? 'opacity-60' : ''}>
                          <td className="px-4 py-3 font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {emp.employee_code}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {emp.full_name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {emp.role_title} · Joined {emp.join_date}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                            <p>{emp.phone || '—'}</p>
                            <p className="text-[11px]">{emp.email || ''}</p>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatMoney(emp.base_pay_rate, symbol)}{' '}
                            <span className="font-sans text-[11px] text-slate-500 capitalize">
                              / {emp.pay_type === 'monthly' ? 'month' : emp.pay_type === 'daily' ? 'day' : 'hour'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-medium capitalize ${
                                emp.status === 'active'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {archived ? 'Archived' : emp.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditEmployee(emp)}
                                aria-label="Edit staff member"
                                className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setArchiveTarget(emp)}
                                aria-label={archived ? 'Restore staff member' : 'Archive staff member'}
                                className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                {archived ? (
                                  <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Archive className="h-3.5 w-3.5 text-rose-600" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: DAILY ATTENDANCE */}
      {activeTab === 'attendance' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Work Date
              </label>
              <input
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <button
              type="button"
              disabled={markingAll || activeEmployees.length === 0}
              onClick={() => void handleMarkAllPresent()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {markingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>Mark Unmarked Present</span>
            </button>
          </div>

          {activeEmployees.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No active staff members. Add employees in Team Roster first.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeEmployees.map((emp) => {
                const draft = attendanceDraft[emp.id] ?? {
                  status: 'present' as AttendanceStatus,
                  hours: '8',
                  notes: '',
                };
                const savedRec = attendance.find(
                  (a) => a.employee_id === emp.id && a.work_date === workDate
                );
                return (
                  <div
                    key={emp.id}
                    className="grid grid-cols-1 items-center gap-3 py-3.5 lg:grid-cols-12"
                  >
                    <div className="lg:col-span-3">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {emp.full_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {emp.employee_code} · {emp.role_title} ({emp.pay_type})
                      </p>
                    </div>

                    <div className="lg:col-span-3">
                      <select
                        value={draft.status}
                        onChange={(e) => {
                          const st = e.target.value as AttendanceStatus;
                          setAttendanceDraft((prev) => ({
                            ...prev,
                            [emp.id]: {
                              ...draft,
                              status: st,
                              hours:
                                st === 'absent' || st === 'unpaid_leave'
                                  ? '0'
                                  : st === 'half_day'
                                    ? '4'
                                    : draft.hours === '0'
                                      ? '8'
                                      : draft.hours,
                            },
                          }));
                        }}
                        className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        {ATTENDANCE_STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-2">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="24"
                        aria-label={`Hours worked for ${emp.full_name}`}
                        value={draft.hours}
                        onChange={(e) =>
                          setAttendanceDraft((prev) => ({
                            ...prev,
                            [emp.id]: {...draft, hours: e.target.value},
                          }))
                        }
                        className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>

                    <div className="lg:col-span-2">
                      <input
                        type="text"
                        maxLength={240}
                        placeholder="Note…"
                        value={draft.notes}
                        onChange={(e) =>
                          setAttendanceDraft((prev) => ({
                            ...prev,
                            [emp.id]: {...draft, notes: e.target.value},
                          }))
                        }
                        className="min-h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 lg:col-span-2">
                      {savedRec && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Saved
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={savingAttId === emp.id}
                        onClick={() => void handleSaveAttendance(emp)}
                        className="min-h-9 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        {savingAttId === emp.id ? 'Saving…' : 'Save'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: MONTHLY PAYROLL */}
      {activeTab === 'payroll' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Pay Month
                </label>
                <input
                  type="month"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Standard Working Days
                </label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={workingDays}
                  onChange={(e) => setWorkingDays(e.target.value)}
                  className="min-h-9 w-24 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
              Paying a salary atomically marks the payroll run paid and posts a single{' '}
              <strong className="font-medium text-slate-700 dark:text-slate-200">
                Salaries & Wages
              </strong>{' '}
              expense so Operating Expenses stay accurate without double counting.
            </p>
          </div>

          {/* Active Employees Ready for Payroll */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Prepare payroll for {payMonth}
            </h2>
            {activeEmployees.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">No active staff members.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {activeEmployees.map((emp) => {
                  const preview = computeSalaryPreview({
                    employee: emp,
                    payMonth,
                    workingDays: Number(workingDays || 0),
                    attendanceRecords: attendance,
                    bonusAmount: 0,
                    deductionsAmount: 0,
                  });
                  const existingRun = monthSalaries.find(
                    (sr) => sr.employee_id === emp.id && sr.status !== 'cancelled'
                  );
                  return (
                    <div
                      key={emp.id}
                      className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {emp.full_name}{' '}
                          <span className="font-mono text-xs text-slate-500">
                            ({emp.employee_code})
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {emp.pay_type} rate {formatMoney(emp.base_pay_rate, symbol)} · Present:{' '}
                          {preview.present_days} · Half: {preview.half_days} · Paid Leave:{' '}
                          {preview.paid_leave_days} · Absent/Unpaid:{' '}
                          {preview.absent_days + preview.unpaid_leave_days} · Hours:{' '}
                          {preview.hours_worked}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">Attendance Base</p>
                          <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatMoney(preview.base_amount, symbol)}
                          </p>
                        </div>

                        {existingRun ? (
                          existingRun.status === 'paid' ? (
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              Paid ({existingRun.paid_date})
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openGenerateDraft(emp, existingRun)}
                              className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              Update Draft
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => openGenerateDraft(emp, null)}
                            className="min-h-9 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            Draft Salary
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Salary Records Ledger */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Salary records ({payMonth})
              </h2>
            </div>
            {monthSalaries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No salary drafts or disbursements recorded for {payMonth} yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-4 py-3 font-medium">Employee</th>
                      <th className="px-4 py-3 text-right font-medium">Base</th>
                      <th className="px-4 py-3 text-right font-medium">Bonus</th>
                      <th className="px-4 py-3 text-right font-medium">Deductions</th>
                      <th className="px-4 py-3 text-right font-medium">Net Salary</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {monthSalaries.map((sr) => (
                      <tr key={sr.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {sr.employee_name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {sr.pay_type} · {sr.present_days}P / {sr.half_days}H /{' '}
                            {sr.absent_days + sr.unpaid_leave_days}A
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatMoney(sr.base_amount, symbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatMoney(sr.bonus_amount, symbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                          {formatMoney(sr.deductions_amount, symbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMoney(sr.net_salary, symbol)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-medium capitalize ${
                              sr.status === 'paid'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : sr.status === 'cancelled'
                                  ? 'text-slate-400 line-through'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {sr.status}
                          </span>
                          {sr.paid_date && (
                            <p className="font-mono text-[11px] text-slate-500">{sr.paid_date}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {sr.status === 'draft' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget(sr);
                                  setPaidDate(todayIso());
                                  setPayMethod(sr.payment_method);
                                  setPayRef('');
                                  setPayNotes(sr.notes ?? '');
                                }}
                                className="min-h-8 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                Pay Salary
                              </button>
                              <button
                                type="button"
                                onClick={() => setCancelTarget(sr)}
                                className="min-h-8 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : sr.status === 'paid' ? (
                            <Link
                              to="/expenses"
                              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                            >
                              View Expense →
                            </Link>
                          ) : (
                            <span className="text-xs text-slate-400">Locked</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Add/Edit Employee Modal */}
      {empModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={() => !savingEmp && setEmpModalOpen(false)} />
          <div className="relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingEmployee ? 'Edit Staff Member' : 'Add Staff Member'}
              </h2>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="mt-4 space-y-4">
              {empError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {empError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Employee Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={empCode}
                    onChange={(e) => setEmpCode(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Joining Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={joinDate}
                    onChange={(e) => setJoinDate(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Role / Title *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g., Store Cashier"
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Phone
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email
                  </label>
                  <input
                    type="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pay Type *
                  </label>
                  <select
                    value={payType}
                    onChange={(e) => setPayType(e.target.value as PayType)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="daily">Daily</option>
                    <option value="hourly">Hourly</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Base Rate ({symbol}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={basePayRate}
                    onChange={(e) => setBasePayRate(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Status
                  </label>
                  <select
                    value={empStatus}
                    onChange={(e) => setEmpStatus(e.target.value as EmployeeStatus)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Default Payout Method
                  </label>
                  <select
                    value={empPayMethod}
                    onChange={(e) => setEmpPayMethod(e.target.value as PaymentMethod)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {PAY_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    UPI / Bank Note
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={bankOrUpiNote}
                    onChange={(e) => setBankOrUpiNote(e.target.value)}
                    placeholder="Optional payout info"
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEmp}
                  className="min-h-10 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingEmp ? 'Saving…' : 'Save Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Draft Salary Modal */}
      {draftModalOpen && draftEmployee && liveDraftPreview && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={() => !savingDraft && setDraftModalOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {editingSalary ? 'Update Salary Draft' : 'Create Salary Draft'}
                </h2>
                <p className="text-xs text-slate-500">
                  {draftEmployee.full_name} · {payMonth}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSalaryDraft} className="mt-4 space-y-4">
              {draftError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {draftError}
                </div>
              )}

              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="flex justify-between">
                  <span className="text-slate-500">Payable Days / Hours</span>
                  <span className="font-mono font-medium">
                    {draftEmployee.pay_type === 'hourly'
                      ? `${liveDraftPreview.hours_worked} hrs`
                      : `${liveDraftPreview.payable_days} / ${liveDraftPreview.working_days} days`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Calculated Base Pay</span>
                  <span className="font-mono font-semibold">
                    {formatMoney(liveDraftPreview.base_amount, symbol)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Bonus ({symbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={bonusAmount}
                    onChange={(e) => setBonusAmount(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Deductions ({symbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={deductionsAmount}
                    onChange={(e) => setDeductionsAmount(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/50 px-3.5 py-2.5 text-sm font-semibold dark:border-indigo-900/50 dark:bg-indigo-950/30">
                <span>Net Salary</span>
                <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                  {formatMoney(liveDraftPreview.net_salary, symbol)}
                </span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Payment Method
                </label>
                <select
                  value={salaryMethod}
                  onChange={(e) => setSalaryMethod(e.target.value as PaymentMethod)}
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {PAY_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={salaryNotes}
                  onChange={(e) => setSalaryNotes(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDraftModalOpen(false)}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDraft}
                  className="min-h-10 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingDraft ? 'Saving…' : 'Save Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pay Salary Confirmation Modal */}
      {payTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={() => !paying && setPayTarget(null)} />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Pay Salary & Post Expense
                </h2>
                <p className="text-xs text-slate-500">
                  {payTarget.employee_name} · {payTarget.pay_month}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handlePaySalary} className="mt-4 space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5 text-sm font-semibold dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <span>Disbursement Amount</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatMoney(payTarget.net_salary, symbol)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Paid Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={paidDate}
                    onChange={(e) => setPaidDate(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Method *
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {PAY_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  UTR / Reference #
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional bank/UPI ref"
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paying}
                  className="min-h-10 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {paying ? 'Processing…' : 'Confirm & Pay'}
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
            ? `Archive ${archiveTarget?.full_name}?`
            : `Restore ${archiveTarget?.full_name}?`
        }
        description={
          archiveTarget?.archived_at === null
            ? 'Archived staff are hidden from attendance and new payroll runs while historical salary records remain intact.'
            : 'Restored staff become available for attendance and payroll runs.'
        }
        confirmLabel={archiveTarget?.archived_at === null ? 'Archive' : 'Restore'}
        destructive={archiveTarget?.archived_at === null}
        loading={archiving}
        onConfirm={() => void handleArchiveToggle()}
        onCancel={() => setArchiveTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`Cancel salary draft for ${cancelTarget?.employee_name}?`}
        description="Cancelled salary drafts are locked and do not create any expense entry."
        confirmLabel="Cancel Draft"
        destructive
        loading={cancelling}
        onConfirm={() => void handleCancelDraft()}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
