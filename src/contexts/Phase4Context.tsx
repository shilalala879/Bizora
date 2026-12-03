import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {collection, onSnapshot, query, where} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
} from '../lib/firebase';
import {useAuth} from './AuthContext';
import {useBusiness} from './BusinessContext';
import type {
  AttendanceRecord,
  AttendanceStatus,
  Employee,
  EmployeeStatus,
  Expense,
  ExpensePaymentStatus,
  PaymentMethod,
  PayType,
  SalaryRecord,
  SalaryStatus,
} from '../types/database';

interface Phase4ContextValue {
  expenses: Expense[];
  employees: Employee[];
  attendance: AttendanceRecord[];
  salaryRecords: SalaryRecord[];
  loading: boolean;
  error: string | null;
}

const Phase4Context = createContext<Phase4ContextValue | null>(null);

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function optStr(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function mapExpense(d: Record<string, unknown>, id: string): Expense {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    expense_date: str(d.expense_date),
    category_id: optStr(d.category_id),
    category_name: str(d.category_name, 'General'),
    description: str(d.description),
    vendor_name: optStr(d.vendor_name),
    amount: num(d.amount),
    tax_amount: num(d.tax_amount),
    total_amount: num(d.total_amount),
    payment_method: (d.payment_method as PaymentMethod) ?? 'cash',
    payment_status: (d.payment_status as ExpensePaymentStatus) ?? 'paid',
    reference_no: optStr(d.reference_no),
    is_salary_expense: Boolean(d.is_salary_expense),
    salary_record_id: optStr(d.salary_record_id),
    notes: optStr(d.notes),
    archived_at: d.archived_at ? timestampToIso(d.archived_at) : null,
    created_by: str(d.created_by),
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapEmployee(d: Record<string, unknown>, id: string): Employee {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    employee_code: str(d.employee_code),
    full_name: str(d.full_name),
    role_title: str(d.role_title),
    phone: optStr(d.phone),
    email: optStr(d.email),
    join_date: str(d.join_date),
    pay_type: (d.pay_type as PayType) ?? 'monthly',
    base_pay_rate: num(d.base_pay_rate),
    payment_method: (d.payment_method as PaymentMethod) ?? 'bank_transfer',
    bank_or_upi_note: optStr(d.bank_or_upi_note),
    status: (d.status as EmployeeStatus) ?? 'active',
    archived_at: d.archived_at ? timestampToIso(d.archived_at) : null,
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapAttendance(d: Record<string, unknown>, id: string): AttendanceRecord {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    employee_id: str(d.employee_id),
    work_date: str(d.work_date),
    status: (d.status as AttendanceStatus) ?? 'present',
    hours_worked: num(d.hours_worked),
    notes: optStr(d.notes),
    marked_by: str(d.marked_by),
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapSalaryRecord(d: Record<string, unknown>, id: string): SalaryRecord {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    employee_id: str(d.employee_id),
    employee_name: str(d.employee_name),
    pay_month: str(d.pay_month),
    pay_type: (d.pay_type as PayType) ?? 'monthly',
    working_days: num(d.working_days),
    present_days: num(d.present_days),
    half_days: num(d.half_days),
    paid_leave_days: num(d.paid_leave_days),
    unpaid_leave_days: num(d.unpaid_leave_days),
    absent_days: num(d.absent_days),
    hours_worked: num(d.hours_worked),
    base_amount: num(d.base_amount),
    bonus_amount: num(d.bonus_amount),
    deductions_amount: num(d.deductions_amount),
    net_salary: num(d.net_salary),
    status: (d.status as SalaryStatus) ?? 'draft',
    paid_date: optStr(d.paid_date),
    payment_method: (d.payment_method as PaymentMethod) ?? 'bank_transfer',
    expense_id: optStr(d.expense_id),
    notes: optStr(d.notes),
    created_by: str(d.created_by),
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

export function Phase4Provider({children}: {children: ReactNode}) {
  const {user, isAuthReady} = useAuth();
  const {selectedBusiness} = useBusiness();

  const [allExpenses, setAllExpenses] = useState<Expense[]>([]);
  const [allEmployees, setAllEmployees] = useState<Employee[]>([]);
  const [allAttendance, setAllAttendance] = useState<AttendanceRecord[]>([]);
  const [allSalaries, setAllSalaries] = useState<SalaryRecord[]>([]);
  const [loadedCount, setLoadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthReady || !user) {
      setAllExpenses([]);
      setAllEmployees([]);
      setAllAttendance([]);
      setAllSalaries([]);
      setLoadedCount(isAuthReady ? 4 : 0);
      setError(null);
      return;
    }

    setError(null);
    const seen = new Set<string>();
    const markLoaded = (key: string) => {
      seen.add(key);
      setLoadedCount(seen.size);
    };

    const subscribe = <T,>(
      colName: string,
      mapper: (data: Record<string, unknown>, id: string) => T,
      setter: (items: T[]) => void,
      sorter?: (a: T, b: T) => number
    ) => {
      const q = query(collection(db, colName), where('owner_id', '==', user.uid));
      return onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => mapper(d.data() as Record<string, unknown>, d.id));
          if (sorter) items.sort(sorter);
          setter(items);
          markLoaded(colName);
        },
        (err) => {
          setError(err.message);
          markLoaded(colName);
          handleFirestoreError(err, OperationType.LIST, colName);
        }
      );
    };

    const unsubs = [
      subscribe(
        'expenses',
        mapExpense,
        setAllExpenses,
        (a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at)
      ),
      subscribe('employees', mapEmployee, setAllEmployees, (a, b) =>
        a.full_name.localeCompare(b.full_name)
      ),
      subscribe('attendance', mapAttendance, setAllAttendance, (a, b) =>
        b.work_date.localeCompare(a.work_date)
      ),
      subscribe(
        'salary_records',
        mapSalaryRecord,
        setAllSalaries,
        (a, b) => b.pay_month.localeCompare(a.pay_month) || a.employee_name.localeCompare(b.employee_name)
      ),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, isAuthReady]);

  const bizId = selectedBusiness?.id ?? null;

  const expenses = useMemo(
    () => (bizId ? allExpenses.filter((x) => x.business_id === bizId) : []),
    [allExpenses, bizId]
  );
  const employees = useMemo(
    () => (bizId ? allEmployees.filter((x) => x.business_id === bizId) : []),
    [allEmployees, bizId]
  );
  const attendance = useMemo(
    () => (bizId ? allAttendance.filter((x) => x.business_id === bizId) : []),
    [allAttendance, bizId]
  );
  const salaryRecords = useMemo(
    () => (bizId ? allSalaries.filter((x) => x.business_id === bizId) : []),
    [allSalaries, bizId]
  );

  return (
    <Phase4Context.Provider
      value={{
        expenses,
        employees,
        attendance,
        salaryRecords,
        loading: loadedCount < 4,
        error,
      }}
    >
      {children}
    </Phase4Context.Provider>
  );
}

export function usePhase4() {
  const ctx = useContext(Phase4Context);
  if (!ctx) throw new Error('usePhase4 must be used within Phase4Provider');
  return ctx;
}
