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
      <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Staff, Attendance & Payroll
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Manage your team, daily attendance, and monthly salary disbursements synced to Expenses.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateEmployee}
          className="bizora-btn-primary inline-flex min-h-10 items-center gap-2 px-4 py-2 text-xs"
        >
          <Plus className="h-4 w-4" />
          <span>Add Staff Member</span>
        </button>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Staff & Payroll views"
        className="bizora-card inline-flex flex-wrap gap-1 p-1"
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
                  ? 'bg-[var(--accent)] font-semibold text-[var(--accent-ink)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text)]'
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
          <div className="bizora-panel flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative min-w-56 flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-faint)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, code, role…"
                  className="bizora-input min-h-10 w-full pr-3 pl-9 text-xs"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | EmployeeStatus)}
                className="bizora-input min-h-10 px-3 text-xs"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-strong)]"
              />
              <span>Show archived</span>
            </label>
          </div>

          <section className="bizora-panel overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-sm text-[var(--text-muted)]">Loading staff…</div>
            ) : filteredEmployees.length === 0 ? (
              <div className="bizora-empty-state m-4 flex flex-col items-center justify-center px-6 py-14 text-center">
                <UserCheck className="h-8 w-8 text-[var(--text-faint)]" />
                <p className="mt-3 text-sm font-semibold text-[var(--text)]">
                  No staff members added yet
                </p>
                <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
                  Add employees with monthly, daily, or hourly pay rates to mark attendance and run
                  payroll.
                </p>
              </div>
            ) : (
              <div className="bizora-thin-scroll overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="px-4 py-3 font-medium">Code</th>
                      <th className="px-4 py-3 font-medium">Name & Role</th>
                      <th className="px-4 py-3 font-medium">Contact</th>
                      <th className="px-4 py-3 font-medium">Pay Structure</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--divider-row)]">
                    {filteredEmployees.map((emp) => {
                      const archived = emp.archived_at !== null;
                      return (
                        <tr
                          key={emp.id}
                          className={`transition-colors hover:bg-[var(--accent-soft)] ${archived ? 'opacity-60' : ''}`}
                        >
                          <td className="px-4 py-3 font-mono font-semibold text-[var(--text-soft)]">
                            {emp.employee_code}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[var(--text)]">
                              {emp.full_name}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {emp.role_title} · Joined {emp.join_date}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-[var(--text-muted)]">
                            <p>{emp.phone || '—'}</p>
                            <p className="text-[11px]">{emp.email || ''}</p>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-[var(--text)]">
                            {formatMoney(emp.base_pay_rate, symbol)}{' '}
                            <span className="font-sans text-[11px] text-[var(--text-muted)] capitalize">
                              / {emp.pay_type === 'monthly' ? 'month' : emp.pay_type === 'daily' ? 'day' : 'hour'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-medium capitalize ${
                                emp.status === 'active'
                                  ? 'text-[var(--positive)]'
                                  : 'text-[var(--text-faint)]'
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
                                className="bizora-btn-secondary inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setArchiveTarget(emp)}
                                aria-label={archived ? 'Restore staff member' : 'Archive staff member'}
                                className="bizora-btn-secondary inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg"
                              >
                                {archived ? (
                                  <RotateCcw className="h-3.5 w-3.5 text-[var(--positive)]" />
                                ) : (
                                  <Archive className="h-3.5 w-3.5 text-[var(--negative)]" />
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
        <section className="bizora-panel space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-[var(--text-muted)]">
                Work Date
              </label>
              <input
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="bizora-input min-h-10 px-3 font-mono text-xs"
              />
            </div>

            <button
              type="button"
              disabled={markingAll || activeEmployees.length === 0}
              onClick={() => void handleMarkAllPresent()}
              className="bizora-btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium disabled:opacity-50"
            >
              {markingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>Mark Unmarked Present</span>
            </button>
          </div>

          {activeEmployees.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              No active staff members. Add employees in Team Roster first.
            </p>
          ) : (
            <div className="divide-y divide-[var(--divider-row)]">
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
                      <p className="text-sm font-medium text-[var(--text)]">
                        {emp.full_name}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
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
                        className="bizora-input min-h-9 w-full px-2.5 text-xs"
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
                        className="bizora-input min-h-9 w-full px-2.5 font-mono text-xs tabular-nums"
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
                        className="bizora-input min-h-9 w-full px-2.5 text-xs"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 lg:col-span-2">
                      {savedRec && (
                        <span className="text-[11px] font-medium text-[var(--positive)]">
                          Saved
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={savingAttId === emp.id}
                        onClick={() => void handleSaveAttendance(emp)}
                        className="bizora-btn-primary min-h-9 px-3 py-1.5 text-xs disabled:opacity-60"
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
          <div className="bizora-panel flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                  Pay Month
                </label>
                <input
                  type="month"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className="bizora-input min-h-9 px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                  Standard Working Days
                </label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={workingDays}
                  onChange={(e) => setWorkingDays(e.target.value)}
                  className="bizora-input min-h-9 w-24 px-3 font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            <p className="max-w-md text-xs text-[var(--text-muted)]">
              Paying a salary atomically marks the payroll run paid and posts a single{' '}
              <strong className="font-medium text-[var(--text-soft)]">
                Salaries & Wages
              </strong>{' '}
              expense so Operating Expenses stay accurate without double counting.
            </p>
          </div>

          {/* Active Employees Ready for Payroll */}
          <section className="bizora-panel p-5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Prepare payroll for {payMonth}
            </h2>
            {activeEmployees.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--text-muted)]">No active staff members.</p>
            ) : (
              <div className="mt-3 divide-y divide-[var(--divider-row)]">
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
                        <p className="text-sm font-medium text-[var(--text)]">
                          {emp.full_name}{' '}
                          <span className="font-mono text-xs text-[var(--text-muted)]">
                            ({emp.employee_code})
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                          {emp.pay_type} rate {formatMoney(emp.base_pay_rate, symbol)} · Present:{' '}
                          {preview.present_days} · Half: {preview.half_days} · Paid Leave:{' '}
                          {preview.paid_leave_days} · Absent/Unpaid:{' '}
                          {preview.absent_days + preview.unpaid_leave_days} · Hours:{' '}
                          {preview.hours_worked}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-[11px] text-[var(--text-muted)]">Attendance Base</p>
                          <p className="font-mono text-sm font-semibold tabular-nums text-[var(--text)]">
                            {formatMoney(preview.base_amount, symbol)}
                          </p>
                        </div>

                        {existingRun ? (
                          existingRun.status === 'paid' ? (
                            <span className="text-xs font-semibold text-[var(--positive)]">
                              Paid ({existingRun.paid_date})
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openGenerateDraft(emp, existingRun)}
                              className="bizora-btn-secondary min-h-9 px-3 py-1.5 text-xs font-medium"
                            >
                              Update Draft
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => openGenerateDraft(emp, null)}
                            className="bizora-btn-primary min-h-9 px-3 py-1.5 text-xs"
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
          <section className="bizora-panel overflow-hidden">
            <div className="border-b border-[var(--border)] px-5 py-4">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Salary records ({payMonth})
              </h2>
            </div>
            {monthSalaries.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                No salary drafts or disbursements recorded for {payMonth} yet.
              </div>
            ) : (
              <div className="bizora-thin-scroll overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="px-4 py-3 font-medium">Employee</th>
                      <th className="px-4 py-3 text-right font-medium">Base</th>
                      <th className="px-4 py-3 text-right font-medium">Bonus</th>
                      <th className="px-4 py-3 text-right font-medium">Deductions</th>
                      <th className="px-4 py-3 text-right font-medium">Net Salary</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--divider-row)]">
                    {monthSalaries.map((sr) => (
                      <tr key={sr.id} className="transition-colors hover:bg-[var(--accent-soft)]">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--text)]">
                            {sr.employee_name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {sr.pay_type} · {sr.present_days}P / {sr.half_days}H /{' '}
                            {sr.absent_days + sr.unpaid_leave_days}A
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--text-soft)]">
                          {formatMoney(sr.base_amount, symbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--positive)]">
                          {formatMoney(sr.bonus_amount, symbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--negative)]">
                          {formatMoney(sr.deductions_amount, symbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[var(--text)]">
                          {formatMoney(sr.net_salary, symbol)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-medium capitalize ${
                              sr.status === 'paid'
                                ? 'text-[var(--positive)]'
                                : sr.status === 'cancelled'
                                  ? 'text-[var(--text-faint)] line-through'
                                  : 'text-amber-700 dark:text-[#FFD266]'
                            }`}
                          >
                            {sr.status}
                          </span>
                          {sr.paid_date && (
                            <p className="font-mono text-[11px] text-[var(--text-muted)]">{sr.paid_date}</p>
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
                                className="bizora-btn-primary min-h-8 px-3 py-1 text-xs"
                              >
                                Pay Salary
                              </button>
                              <button
                                type="button"
                                onClick={() => setCancelTarget(sr)}
                                className="min-h-8 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-[var(--negative)] transition-colors hover:bg-rose-500/25"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : sr.status === 'paid' ? (
                            <Link
                              to="/expenses"
                              className="text-xs font-medium text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
                            >
                              View Expense →
                            </Link>
                          ) : (
                            <span className="text-xs text-[var(--text-faint)]">Locked</span>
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
          <div className="bizora-modal-backdrop fixed inset-0" onClick={() => !savingEmp && setEmpModalOpen(false)} />
          <div className="bizora-modal bizora-thin-scroll relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
              <h2 className="text-lg font-semibold text-[var(--text)]">
                {editingEmployee ? 'Edit Staff Member' : 'Add Staff Member'}
              </h2>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="mt-4 space-y-4">
              {empError && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-[var(--negative)]">
                  {empError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Employee Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={empCode}
                    onChange={(e) => setEmpCode(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Joining Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={joinDate}
                    onChange={(e) => setJoinDate(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Role / Title *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g., Store Cashier"
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Phone
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Email
                  </label>
                  <input
                    type="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Pay Type *
                  </label>
                  <select
                    value={payType}
                    onChange={(e) => setPayType(e.target.value as PayType)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="daily">Daily</option>
                    <option value="hourly">Hourly</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Base Rate ({symbol}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={basePayRate}
                    onChange={(e) => setBasePayRate(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Status
                  </label>
                  <select
                    value={empStatus}
                    onChange={(e) => setEmpStatus(e.target.value as EmployeeStatus)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Default Payout Method
                  </label>
                  <select
                    value={empPayMethod}
                    onChange={(e) => setEmpPayMethod(e.target.value as PaymentMethod)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  >
                    {PAY_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    UPI / Bank Note
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={bankOrUpiNote}
                    onChange={(e) => setBankOrUpiNote(e.target.value)}
                    placeholder="Optional payout info"
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="bizora-btn-secondary min-h-10 px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEmp}
                  className="bizora-btn-primary min-h-10 px-5 py-2 text-sm disabled:opacity-60"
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
          <div className="bizora-modal-backdrop fixed inset-0" onClick={() => !savingDraft && setDraftModalOpen(false)} />
          <div className="bizora-modal bizora-thin-scroll relative z-10 max-h-[92vh] w-full max-w-md overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-lg font-semibold text-[var(--text)]">
                  {editingSalary ? 'Update Salary Draft' : 'Create Salary Draft'}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {draftEmployee.full_name} · {payMonth}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftModalOpen(false)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSalaryDraft} className="mt-4 space-y-4">
              {draftError && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-[var(--negative)]">
                  {draftError}
                </div>
              )}

              <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Payable Days / Hours</span>
                  <span className="font-mono font-medium text-[var(--text)]">
                    {draftEmployee.pay_type === 'hourly'
                      ? `${liveDraftPreview.hours_worked} hrs`
                      : `${liveDraftPreview.payable_days} / ${liveDraftPreview.working_days} days`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Calculated Base Pay</span>
                  <span className="font-mono font-semibold text-[var(--text)]">
                    {formatMoney(liveDraftPreview.base_amount, symbol)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Bonus ({symbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={bonusAmount}
                    onChange={(e) => setBonusAmount(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Deductions ({symbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={deductionsAmount}
                    onChange={(e) => setDeductionsAmount(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm font-semibold">
                <span className="text-[var(--text)]">Net Salary</span>
                <span className="font-mono tabular-nums text-[#0B3B2E] dark:text-[var(--accent)]">
                  {formatMoney(liveDraftPreview.net_salary, symbol)}
                </span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                  Payment Method
                </label>
                <select
                  value={salaryMethod}
                  onChange={(e) => setSalaryMethod(e.target.value as PaymentMethod)}
                  className="bizora-input min-h-10 w-full px-3 text-sm"
                >
                  {PAY_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                  Notes
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={salaryNotes}
                  onChange={(e) => setSalaryNotes(e.target.value)}
                  className="bizora-input min-h-10 w-full px-3 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={() => setDraftModalOpen(false)}
                  className="bizora-btn-secondary min-h-10 px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDraft}
                  className="bizora-btn-primary min-h-10 px-5 py-2 text-sm disabled:opacity-60"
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
          <div className="bizora-modal-backdrop fixed inset-0" onClick={() => !paying && setPayTarget(null)} />
          <div className="bizora-modal bizora-thin-scroll relative z-10 max-h-[92vh] w-full max-w-md overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="text-lg font-semibold text-[var(--text)]">
                  Pay Salary & Post Expense
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {payTarget.employee_name} · {payTarget.pay_month}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handlePaySalary} className="mt-4 space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm font-semibold">
                <span className="text-[var(--text)]">Disbursement Amount</span>
                <span className="font-mono tabular-nums text-[var(--positive)]">
                  {formatMoney(payTarget.net_salary, symbol)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Paid Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={paidDate}
                    onChange={(e) => setPaidDate(e.target.value)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                    Method *
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="bizora-input min-h-10 w-full px-3 text-sm"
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
                <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                  UTR / Reference #
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional bank/UPI ref"
                  className="bizora-input min-h-10 w-full px-3 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-soft)]">
                  Notes
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="bizora-input min-h-10 w-full px-3 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="bizora-btn-secondary min-h-10 px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paying}
                  className="bizora-btn-primary min-h-10 px-5 py-2 text-sm disabled:opacity-60"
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
