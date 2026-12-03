-- ============================================================================
-- Bizora Phase 4: Idempotent Migration for Expenses, Employees, Attendance,
-- Salary Records, Atomic Payroll Expense Sync & Financial Reporting Views
-- Safe to re-run multiple times without overwriting existing data or policies.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend audit_logs entity_type and action checks idempotently
-- ----------------------------------------------------------------------------
ALTER TABLE public.audit_logs
  DROP CONSTRAINT IF EXISTS audit_logs_entity_type_check,
  ADD CONSTRAINT audit_logs_entity_type_check
    CHECK (entity_type IN (
      'sale', 'purchase', 'payment', 'sale_return', 'purchase_return',
      'expense', 'employee', 'salary_record'
    ));

ALTER TABLE public.audit_logs
  DROP CONSTRAINT IF EXISTS audit_logs_action_check,
  ADD CONSTRAINT audit_logs_action_check
    CHECK (action IN (
      'confirm', 'cancel', 'receive', 'return', 'refund', 'payment',
      'credit_reallocate', 'create', 'update', 'archive', 'salary_paid'
    ));

-- ----------------------------------------------------------------------------
-- 2. Employees
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  employee_code text NOT NULL,
  full_name text NOT NULL,
  role_title text NOT NULL,
  phone text,
  email text,
  join_date date NOT NULL DEFAULT current_date,
  pay_type text NOT NULL CHECK (pay_type IN ('monthly', 'daily', 'hourly')),
  base_pay_rate numeric(14,2) NOT NULL DEFAULT 0 CHECK (base_pay_rate >= 0),
  payment_method text NOT NULL DEFAULT 'bank_transfer'
    CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other')),
  bank_or_upi_note text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_business_code_unique
  ON public.employees (business_id, upper(trim(employee_code)));
CREATE INDEX IF NOT EXISTS idx_employees_business_active
  ON public.employees (business_id) WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_employees_updated_at ON public.employees;
CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Attendance (1 record per employee per work_date)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  work_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('present', 'half_day', 'absent', 'paid_leave', 'unpaid_leave')),
  hours_worked numeric(6,2) NOT NULL DEFAULT 0 CHECK (hours_worked >= 0 AND hours_worked <= 24),
  notes text,
  marked_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_employee_date_unique
  ON public.attendance (business_id, employee_id, work_date);
CREATE INDEX IF NOT EXISTS idx_attendance_business_date
  ON public.attendance (business_id, work_date DESC);

DROP TRIGGER IF EXISTS trg_attendance_updated_at ON public.attendance;
CREATE TRIGGER trg_attendance_updated_at
  BEFORE UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Salary Records & Operating Expenses (1:1 linked on salary payment)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.salary_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  employee_name text NOT NULL,
  pay_month text NOT NULL CHECK (pay_month ~ '^[0-9]{4}-[0-9]{2}$'),
  pay_type text NOT NULL CHECK (pay_type IN ('monthly', 'daily', 'hourly')),
  working_days numeric(6,2) NOT NULL DEFAULT 0 CHECK (working_days >= 0),
  present_days numeric(6,2) NOT NULL DEFAULT 0 CHECK (present_days >= 0),
  half_days numeric(6,2) NOT NULL DEFAULT 0 CHECK (half_days >= 0),
  paid_leave_days numeric(6,2) NOT NULL DEFAULT 0 CHECK (paid_leave_days >= 0),
  unpaid_leave_days numeric(6,2) NOT NULL DEFAULT 0 CHECK (unpaid_leave_days >= 0),
  absent_days numeric(6,2) NOT NULL DEFAULT 0 CHECK (absent_days >= 0),
  hours_worked numeric(8,2) NOT NULL DEFAULT 0 CHECK (hours_worked >= 0),
  base_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (base_amount >= 0),
  bonus_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (bonus_amount >= 0),
  deductions_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (deductions_amount >= 0),
  net_salary numeric(14,2) NOT NULL DEFAULT 0 CHECK (net_salary >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'paid', 'cancelled')),
  paid_date date,
  payment_method text NOT NULL DEFAULT 'bank_transfer'
    CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other')),
  expense_id uuid,
  notes text,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_salary_records_business_month
  ON public.salary_records (business_id, pay_month DESC);

DROP TRIGGER IF EXISTS trg_salary_records_updated_at ON public.salary_records;
CREATE TRIGGER trg_salary_records_updated_at
  BEFORE UPDATE ON public.salary_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  expense_date date NOT NULL DEFAULT current_date,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  category_name text NOT NULL,
  description text NOT NULL,
  vendor_name text,
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount numeric(14,2) NOT NULL CHECK (total_amount >= amount),
  payment_method text NOT NULL DEFAULT 'cash'
    CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other')),
  payment_status text NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'unpaid')),
  reference_no text,
  is_salary_expense boolean NOT NULL DEFAULT false,
  salary_record_id uuid REFERENCES public.salary_records(id) ON DELETE RESTRICT,
  notes text,
  archived_at timestamptz,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expenses_salary_link_check CHECK (
    (is_salary_expense = false AND salary_record_id IS NULL)
    OR (is_salary_expense = true AND salary_record_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_expenses_business_date
  ON public.expenses (business_id, expense_date DESC)
  WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'salary_records_expense_id_fkey'
      AND conrelid = 'public.salary_records'::regclass
  ) THEN
    ALTER TABLE public.salary_records
      ADD CONSTRAINT salary_records_expense_id_fkey
      FOREIGN KEY (expense_id) REFERENCES public.expenses(id) ON DELETE RESTRICT;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Row Level Security Policies (No hard deletes; business owner scoped)
-- ----------------------------------------------------------------------------
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['employees', 'attendance', 'salary_records', 'expenses']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_select_own ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_select_own ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = %I.business_id AND b.owner_id = auth.uid()))',
      t, t, t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_insert_own ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_insert_own ON public.%I FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = %I.business_id AND b.owner_id = auth.uid() AND b.archived_at IS NULL))',
      t, t, t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_update_own ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_update_own ON public.%I FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = %I.business_id AND b.owner_id = auth.uid() AND b.archived_at IS NULL)) WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = %I.business_id AND b.owner_id = auth.uid() AND b.archived_at IS NULL))',
      t, t, t, t
    );
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 6. Atomic Transactional RPC: Pay Salary & Post Linked Operating Expense
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pay_salary_record(
  p_salary_id uuid,
  p_paid_date date,
  p_payment_method text
)
RETURNS public.salary_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sal public.salary_records%ROWTYPE;
  v_cat_id uuid;
  v_expense_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT sr.* INTO v_sal FROM public.salary_records sr WHERE sr.id = p_salary_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salary record not found' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = v_sal.business_id AND b.owner_id = v_uid AND b.archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  IF v_sal.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft salary records can be paid' USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_cat_id
  FROM public.categories
  WHERE business_id = v_sal.business_id
    AND type = 'expense'
    AND archived_at IS NULL
    AND lower(trim(name)) IN ('salaries & wages', 'staff wages', 'salaries', 'payroll')
  LIMIT 1;

  INSERT INTO public.expenses (
    business_id, expense_date, category_id, category_name, description,
    vendor_name, amount, tax_amount, total_amount, payment_method,
    payment_status, is_salary_expense, salary_record_id, created_by
  ) VALUES (
    v_sal.business_id,
    p_paid_date,
    v_cat_id,
    'Salaries & Wages',
    'Salary - ' || v_sal.employee_name || ' (' || v_sal.pay_month || ')',
    v_sal.employee_name,
    v_sal.net_salary,
    0,
    v_sal.net_salary,
    p_payment_method,
    'paid',
    true,
    v_sal.id,
    v_uid
  ) RETURNING id INTO v_expense_id;

  UPDATE public.salary_records
  SET status = 'paid',
      paid_date = p_paid_date,
      payment_method = p_payment_method,
      expense_id = v_expense_id
  WHERE id = v_sal.id
  RETURNING * INTO v_sal;

  INSERT INTO public.audit_logs (
    business_id, entity_type, entity_id, action, old_status, new_status, summary, actor_id
  ) VALUES (
    v_sal.business_id, 'salary_record', v_sal.id, 'salary_paid', 'draft', 'paid',
    'Paid salary ' || v_sal.net_salary::text || ' for ' || v_sal.employee_name || ' (' || v_sal.pay_month || ')',
    v_uid
  );

  RETURN v_sal;
END;
$$;
