import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  clampString,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeOptionalString,
} from './firebase';
import {addMoney, roundMoney} from './financeMath';
import {computeSalaryPreview} from './phase4Math';
import type {
  AttendanceRecord,
  AttendanceStatus,
  Category,
  Employee,
  EmployeeStatus,
  Expense,
  ExpensePaymentStatus,
  PaymentMethod,
  PayType,
  SalaryRecord,
} from '../types/database';

// ============================================================================
// Expenses CRUD & Archive (Salary-linked expenses are payroll-managed only)
// ============================================================================

export interface SaveExpenseInput {
  id?: string;
  businessId: string;
  ownerId: string;
  expenseDate: string;
  categoryId: string | null;
  categoryName: string;
  description: string;
  vendorName: string | null;
  amount: number;
  taxAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: ExpensePaymentStatus;
  referenceNo: string | null;
  notes: string | null;
  existingExpense?: Expense | null;
}

export async function saveExpense(
  input: SaveExpenseInput
): Promise<{id: string; error: string | null}> {
  if (input.existingExpense?.is_salary_expense) {
    return {
      id: '',
      error: 'Salary-linked expenses are managed through Staff & Payroll and cannot be edited here.',
    };
  }

  const description = clampString(input.description, 240);
  const categoryName = clampString(input.categoryName || 'General', 80);
  if (!description) return {id: '', error: 'Expense description is required.'};
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.expenseDate)) {
    return {id: '', error: 'Enter a valid expense date.'};
  }

  const amount = roundMoney(input.amount);
  const taxAmount = roundMoney(input.taxAmount);
  if (!Number.isFinite(amount) || amount < 0) {
    return {id: '', error: 'Expense amount must be zero or positive.'};
  }
  if (!Number.isFinite(taxAmount) || taxAmount < 0) {
    return {id: '', error: 'Tax amount must be zero or positive.'};
  }
  const totalAmount = addMoney(amount, taxAmount);

  const expenseId = input.id ?? crypto.randomUUID();
  const expenseRef = doc(db, 'expenses', expenseId);
  const logId = crypto.randomUUID();
  const logRef = doc(db, 'audit_logs', logId);

  try {
    const batch = writeBatch(db);
    if (input.id) {
      batch.update(expenseRef, {
        expense_date: input.expenseDate,
        category_id: input.categoryId || null,
        category_name: categoryName,
        description,
        vendor_name: sanitizeOptionalString(input.vendorName, 120),
        amount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        payment_method: input.paymentMethod,
        payment_status: input.paymentStatus,
        reference_no: sanitizeOptionalString(input.referenceNo, 80),
        notes: sanitizeOptionalString(input.notes, 300),
        updated_at: serverTimestamp(),
      });
    } else {
      batch.set(expenseRef, {
        id: expenseId,
        business_id: input.businessId,
        owner_id: input.ownerId,
        expense_date: input.expenseDate,
        category_id: input.categoryId || null,
        category_name: categoryName,
        description,
        vendor_name: sanitizeOptionalString(input.vendorName, 120),
        amount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        payment_method: input.paymentMethod,
        payment_status: input.paymentStatus,
        reference_no: sanitizeOptionalString(input.referenceNo, 80),
        is_salary_expense: false,
        salary_record_id: null,
        notes: sanitizeOptionalString(input.notes, 300),
        archived_at: null,
        created_by: input.ownerId,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    batch.set(logRef, {
      id: logId,
      business_id: input.businessId,
      owner_id: input.ownerId,
      entity_type: 'expense',
      entity_id: expenseId,
      action: input.id ? 'update' : 'create',
      old_status: input.existingExpense ? input.existingExpense.payment_status : null,
      new_status: input.paymentStatus,
      summary: clampString(
        `${input.id ? 'Updated' : 'Recorded'} expense: ${description} (${totalAmount.toFixed(2)})`,
        240
      ),
      actor_id: input.ownerId,
      created_at: serverTimestamp(),
    });

    await batch.commit();
    return {id: expenseId, error: null};
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, 'expenses');
  }
}

export async function toggleArchiveExpense(
  expense: Expense,
  archive: boolean
): Promise<{error: string | null}> {
  if (expense.is_salary_expense) {
    return {
      error: 'Salary-linked expenses cannot be archived separately from Payroll.',
    };
  }

  const expenseRef = doc(db, 'expenses', expense.id);
  const logId = crypto.randomUUID();
  const logRef = doc(db, 'audit_logs', logId);

  try {
    const batch = writeBatch(db);
    batch.update(expenseRef, {
      archived_at: archive ? serverTimestamp() : null,
      updated_at: serverTimestamp(),
    });
    batch.set(logRef, {
      id: logId,
      business_id: expense.business_id,
      owner_id: expense.owner_id,
      entity_type: 'expense',
      entity_id: expense.id,
      action: 'archive',
      old_status: expense.archived_at ? 'archived' : 'active',
      new_status: archive ? 'archived' : 'active',
      summary: clampString(
        `${archive ? 'Archived' : 'Restored'} expense: ${expense.description}`,
        240
      ),
      actor_id: expense.owner_id,
      created_at: serverTimestamp(),
    });
    await batch.commit();
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `expenses/${expense.id}`);
  }
}

// ============================================================================
// Employees CRUD & Archive
// ============================================================================

export interface SaveEmployeeInput {
  id?: string;
  businessId: string;
  ownerId: string;
  employeeCode: string;
  fullName: string;
  roleTitle: string;
  phone: string | null;
  email: string | null;
  joinDate: string;
  payType: PayType;
  basePayRate: number;
  paymentMethod: PaymentMethod;
  bankOrUpiNote: string | null;
  status: EmployeeStatus;
  existingEmployees: Employee[];
}

export async function saveEmployee(
  input: SaveEmployeeInput
): Promise<{id: string; error: string | null}> {
  const code = clampString(input.employeeCode.toUpperCase(), 40);
  const fullName = clampString(input.fullName, 120);
  const roleTitle = clampString(input.roleTitle, 80);

  if (!code) return {id: '', error: 'Employee code is required.'};
  if (!fullName) return {id: '', error: 'Full name is required.'};
  if (!roleTitle) return {id: '', error: 'Role / title is required.'};
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.joinDate)) {
    return {id: '', error: 'Enter a valid joining date.'};
  }

  const basePayRate = roundMoney(input.basePayRate);
  if (!Number.isFinite(basePayRate) || basePayRate < 0) {
    return {id: '', error: 'Base pay rate must be zero or positive.'};
  }

  const dup = input.existingEmployees.find(
    (e) =>
      e.business_id === input.businessId &&
      e.id !== input.id &&
      e.employee_code.trim().toUpperCase() === code
  );
  if (dup) {
    return {id: '', error: `Employee code "${code}" already exists in this business.`};
  }

  const employeeId = input.id ?? crypto.randomUUID();
  const empRef = doc(db, 'employees', employeeId);
  const logId = crypto.randomUUID();
  const logRef = doc(db, 'audit_logs', logId);

  try {
    const batch = writeBatch(db);
    if (input.id) {
      batch.update(empRef, {
        employee_code: code,
        full_name: fullName,
        role_title: roleTitle,
        phone: sanitizeOptionalString(input.phone, 32),
        email: sanitizeOptionalString(input.email, 254),
        join_date: input.joinDate,
        pay_type: input.payType,
        base_pay_rate: basePayRate,
        payment_method: input.paymentMethod,
        bank_or_upi_note: sanitizeOptionalString(input.bankOrUpiNote, 120),
        status: input.status,
        updated_at: serverTimestamp(),
      });
    } else {
      batch.set(empRef, {
        id: employeeId,
        business_id: input.businessId,
        owner_id: input.ownerId,
        employee_code: code,
        full_name: fullName,
        role_title: roleTitle,
        phone: sanitizeOptionalString(input.phone, 32),
        email: sanitizeOptionalString(input.email, 254),
        join_date: input.joinDate,
        pay_type: input.payType,
        base_pay_rate: basePayRate,
        payment_method: input.paymentMethod,
        bank_or_upi_note: sanitizeOptionalString(input.bankOrUpiNote, 120),
        status: input.status,
        archived_at: null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    batch.set(logRef, {
      id: logId,
      business_id: input.businessId,
      owner_id: input.ownerId,
      entity_type: 'employee',
      entity_id: employeeId,
      action: input.id ? 'update' : 'create',
      old_status: null,
      new_status: input.status,
      summary: clampString(
        `${input.id ? 'Updated' : 'Added'} staff member ${fullName} (${code})`,
        240
      ),
      actor_id: input.ownerId,
      created_at: serverTimestamp(),
    });

    await batch.commit();
    return {id: employeeId, error: null};
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, 'employees');
  }
}

export async function toggleArchiveEmployee(
  employee: Employee,
  archive: boolean
): Promise<{error: string | null}> {
  const empRef = doc(db, 'employees', employee.id);
  const logId = crypto.randomUUID();
  const logRef = doc(db, 'audit_logs', logId);
  try {
    const batch = writeBatch(db);
    batch.update(empRef, {
      archived_at: archive ? serverTimestamp() : null,
      updated_at: serverTimestamp(),
    });
    batch.set(logRef, {
      id: logId,
      business_id: employee.business_id,
      owner_id: employee.owner_id,
      entity_type: 'employee',
      entity_id: employee.id,
      action: 'archive',
      old_status: employee.archived_at ? 'archived' : employee.status,
      new_status: archive ? 'archived' : employee.status,
      summary: clampString(
        `${archive ? 'Archived' : 'Restored'} staff member ${employee.full_name}`,
        240
      ),
      actor_id: employee.owner_id,
      created_at: serverTimestamp(),
    });
    await batch.commit();
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employees/${employee.id}`);
  }
}

// ============================================================================
// Attendance Upsert (1 deterministic record per employee per work_date)
// ============================================================================

function buildAttendanceId(businessId: string, employeeId: string, workDate: string): string {
  const safeBiz = businessId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 38);
  const safeEmp = employeeId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 38);
  const safeDate = workDate.replace(/[^0-9-]/g, '').slice(0, 10);
  return `${safeBiz}__${safeEmp}__${safeDate}`;
}

export async function upsertAttendanceRecord(params: {
  businessId: string;
  ownerId: string;
  employeeId: string;
  workDate: string;
  status: AttendanceStatus;
  hoursWorked: number;
  notes: string | null;
}): Promise<{error: string | null}> {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(params.workDate)) {
    return {error: 'Invalid work date.'};
  }
  const hours = roundMoney(params.hoursWorked);
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) {
    return {error: 'Hours worked must be between 0 and 24.'};
  }

  const attendanceId = buildAttendanceId(params.businessId, params.employeeId, params.workDate);
  const ref = doc(db, 'attendance', attendanceId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        tx.update(ref, {
          status: params.status,
          hours_worked: hours,
          notes: sanitizeOptionalString(params.notes, 240),
          marked_by: params.ownerId,
          updated_at: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          id: attendanceId,
          business_id: params.businessId,
          owner_id: params.ownerId,
          employee_id: params.employeeId,
          work_date: params.workDate,
          status: params.status,
          hours_worked: hours,
          notes: sanitizeOptionalString(params.notes, 240),
          marked_by: params.ownerId,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      }
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `attendance/${attendanceId}`);
  }
}

export async function markAllPresentForDate(params: {
  businessId: string;
  ownerId: string;
  employees: Employee[];
  workDate: string;
  defaultHours?: number;
}): Promise<{count: number; error: string | null}> {
  const active = params.employees.filter(
    (e) => e.archived_at === null && e.status === 'active'
  );
  if (active.length === 0) return {count: 0, error: 'No active staff members to mark.'};

  const hours = Math.min(24, Math.max(0, roundMoney(params.defaultHours ?? 8)));
  try {
    for (const emp of active) {
      const attendanceId = buildAttendanceId(params.businessId, emp.id, params.workDate);
      const ref = doc(db, 'attendance', attendanceId);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await upsertAttendanceRecord({
          businessId: params.businessId,
          ownerId: params.ownerId,
          employeeId: emp.id,
          workDate: params.workDate,
          status: 'present',
          hoursWorked: hours,
          notes: null,
        });
      }
    }
    return {count: active.length, error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'attendance');
  }
}

// ============================================================================
// Payroll: Draft Salary Runs & Atomic Pay -> Linked Expense Transaction
// ============================================================================

export interface SaveDraftSalaryInput {
  id?: string;
  businessId: string;
  ownerId: string;
  employee: Employee;
  payMonth: string;
  workingDays: number;
  attendanceRecords: AttendanceRecord[];
  bonusAmount: number;
  deductionsAmount: number;
  paymentMethod: PaymentMethod;
  notes: string | null;
  existingSalaryRecords: SalaryRecord[];
}

export async function saveDraftSalaryRecord(
  input: SaveDraftSalaryInput
): Promise<{id: string; error: string | null}> {
  if (!/^[0-9]{4}-[0-9]{2}$/.test(input.payMonth)) {
    return {id: '', error: 'Pay month must be formatted YYYY-MM.'};
  }

  const conflicting = input.existingSalaryRecords.find(
    (sr) =>
      sr.business_id === input.businessId &&
      sr.employee_id === input.employee.id &&
      sr.pay_month === input.payMonth &&
      sr.status !== 'cancelled' &&
      sr.id !== input.id
  );
  if (conflicting) {
    return {
      id: '',
      error: `A ${conflicting.status} salary record already exists for ${input.employee.full_name} in ${input.payMonth}.`,
    };
  }

  const preview = computeSalaryPreview({
    employee: input.employee,
    payMonth: input.payMonth,
    workingDays: input.workingDays,
    attendanceRecords: input.attendanceRecords,
    bonusAmount: input.bonusAmount,
    deductionsAmount: input.deductionsAmount,
  });

  const salaryId = input.id ?? crypto.randomUUID();
  const salaryRef = doc(db, 'salary_records', salaryId);
  const logId = crypto.randomUUID();
  const logRef = doc(db, 'audit_logs', logId);

  try {
    const batch = writeBatch(db);
    if (input.id) {
      batch.update(salaryRef, {
        employee_name: clampString(input.employee.full_name, 120),
        pay_type: input.employee.pay_type,
        working_days: preview.working_days,
        present_days: preview.present_days,
        half_days: preview.half_days,
        paid_leave_days: preview.paid_leave_days,
        unpaid_leave_days: preview.unpaid_leave_days,
        absent_days: preview.absent_days,
        hours_worked: preview.hours_worked,
        base_amount: preview.base_amount,
        bonus_amount: preview.bonus_amount,
        deductions_amount: preview.deductions_amount,
        net_salary: preview.net_salary,
        payment_method: input.paymentMethod,
        notes: sanitizeOptionalString(input.notes, 300),
        updated_at: serverTimestamp(),
      });
    } else {
      batch.set(salaryRef, {
        id: salaryId,
        business_id: input.businessId,
        owner_id: input.ownerId,
        employee_id: input.employee.id,
        employee_name: clampString(input.employee.full_name, 120),
        pay_month: input.payMonth,
        pay_type: input.employee.pay_type,
        working_days: preview.working_days,
        present_days: preview.present_days,
        half_days: preview.half_days,
        paid_leave_days: preview.paid_leave_days,
        unpaid_leave_days: preview.unpaid_leave_days,
        absent_days: preview.absent_days,
        hours_worked: preview.hours_worked,
        base_amount: preview.base_amount,
        bonus_amount: preview.bonus_amount,
        deductions_amount: preview.deductions_amount,
        net_salary: preview.net_salary,
        status: 'draft',
        paid_date: null,
        payment_method: input.paymentMethod,
        expense_id: null,
        notes: sanitizeOptionalString(input.notes, 300),
        created_by: input.ownerId,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    batch.set(logRef, {
      id: logId,
      business_id: input.businessId,
      owner_id: input.ownerId,
      entity_type: 'salary_record',
      entity_id: salaryId,
      action: input.id ? 'update' : 'create',
      old_status: input.id ? 'draft' : null,
      new_status: 'draft',
      summary: clampString(
        `${input.id ? 'Updated' : 'Drafted'} salary for ${input.employee.full_name} (${input.payMonth}): ${preview.net_salary.toFixed(2)}`,
        240
      ),
      actor_id: input.ownerId,
      created_at: serverTimestamp(),
    });

    await batch.commit();
    return {id: salaryId, error: null};
  } catch (err) {
    handleFirestoreError(
      err,
      input.id ? OperationType.UPDATE : OperationType.CREATE,
      'salary_records'
    );
  }
}

export async function paySalaryRecord(params: {
  salaryRecord: SalaryRecord;
  paidDate: string;
  paymentMethod: PaymentMethod;
  referenceNo?: string | null;
  notes?: string | null;
  expenseCategories: Category[];
}): Promise<{expenseId: string; error: string | null}> {
  if (params.salaryRecord.status !== 'draft') {
    return {expenseId: '', error: 'Only draft salary records can be paid.'};
  }
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(params.paidDate)) {
    return {expenseId: '', error: 'Enter a valid payout date.'};
  }

  const salaryCategory = params.expenseCategories.find(
    (c) =>
      c.business_id === params.salaryRecord.business_id &&
      c.type === 'expense' &&
      c.archived_at === null &&
      ['salaries & wages', 'staff wages', 'salaries', 'payroll'].includes(
        c.name.trim().toLowerCase()
      )
  );

  const expenseId = crypto.randomUUID();
  const salaryRef = doc(db, 'salary_records', params.salaryRecord.id);
  const expenseRef = doc(db, 'expenses', expenseId);
  const logId = crypto.randomUUID();
  const logRef = doc(db, 'audit_logs', logId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(salaryRef);
      if (!snap.exists()) {
        throw new Error('Salary record not found.');
      }
      const data = snap.data();
      if (data.status !== 'draft') {
        throw new Error(`Salary record is already ${data.status}.`);
      }

      const netAmount = roundMoney(Number(data.net_salary) || 0);
      const sanitizedNotes = sanitizeOptionalString(
        params.notes ?? params.salaryRecord.notes,
        300
      );

      tx.update(salaryRef, {
        status: 'paid',
        paid_date: params.paidDate,
        payment_method: params.paymentMethod,
        expense_id: expenseId,
        notes: sanitizedNotes,
        updated_at: serverTimestamp(),
      });

      tx.set(expenseRef, {
        id: expenseId,
        business_id: params.salaryRecord.business_id,
        owner_id: params.salaryRecord.owner_id,
        expense_date: params.paidDate,
        category_id: salaryCategory?.id ?? null,
        category_name: 'Salaries & Wages',
        description: clampString(
          `Salary - ${params.salaryRecord.employee_name} (${params.salaryRecord.pay_month})`,
          240
        ),
        vendor_name: clampString(params.salaryRecord.employee_name, 120),
        amount: netAmount,
        tax_amount: 0,
        total_amount: netAmount,
        payment_method: params.paymentMethod,
        payment_status: 'paid',
        reference_no: sanitizeOptionalString(params.referenceNo ?? null, 80),
        is_salary_expense: true,
        salary_record_id: params.salaryRecord.id,
        notes: sanitizedNotes,
        archived_at: null,
        created_by: params.salaryRecord.owner_id,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });

      tx.set(logRef, {
        id: logId,
        business_id: params.salaryRecord.business_id,
        owner_id: params.salaryRecord.owner_id,
        entity_type: 'salary_record',
        entity_id: params.salaryRecord.id,
        action: 'salary_paid',
        old_status: 'draft',
        new_status: 'paid',
        summary: clampString(
          `Paid salary ${netAmount.toFixed(2)} for ${params.salaryRecord.employee_name} (${params.salaryRecord.pay_month})`,
          240
        ),
        actor_id: params.salaryRecord.owner_id,
        created_at: serverTimestamp(),
      });
    });

    return {expenseId, error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission-denied')) {
      return {expenseId: '', error: err.message};
    }
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `salary_records/${params.salaryRecord.id}`
    );
  }
}

export async function cancelDraftSalaryRecord(
  salaryRecord: SalaryRecord
): Promise<{error: string | null}> {
  if (salaryRecord.status !== 'draft') {
    return {error: 'Only draft salary records can be cancelled.'};
  }
  const salaryRef = doc(db, 'salary_records', salaryRecord.id);
  const logId = crypto.randomUUID();
  const logRef = doc(db, 'audit_logs', logId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(salaryRef);
      if (!snap.exists()) throw new Error('Salary record not found.');
      if (snap.data().status !== 'draft') {
        throw new Error('Only draft salary records can be cancelled.');
      }

      tx.update(salaryRef, {
        status: 'cancelled',
        notes: salaryRecord.notes,
        updated_at: serverTimestamp(),
      });

      tx.set(logRef, {
        id: logId,
        business_id: salaryRecord.business_id,
        owner_id: salaryRecord.owner_id,
        entity_type: 'salary_record',
        entity_id: salaryRecord.id,
        action: 'cancel',
        old_status: 'draft',
        new_status: 'cancelled',
        summary: clampString(
          `Cancelled draft salary for ${salaryRecord.employee_name} (${salaryRecord.pay_month})`,
          240
        ),
        actor_id: salaryRecord.owner_id,
        created_at: serverTimestamp(),
      });
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `salary_records/${salaryRecord.id}`);
  }
}
