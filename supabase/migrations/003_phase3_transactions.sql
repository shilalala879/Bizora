-- ============================================================================
-- Bizora Phase 3: Idempotent Migration for Customers, Suppliers, Sales,
-- Purchases, Payments, Returns, Invoice Counters, Audit Logs & Atomic RPCs
-- Safe to re-run multiple times without overwriting existing data or policies.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend businesses with state_code and optional logo_url
-- ----------------------------------------------------------------------------
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS state_code text,
  ADD COLUMN IF NOT EXISTS logo_url text;

-- ----------------------------------------------------------------------------
-- 2. Customers & Suppliers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_code text NOT NULL,
  name text NOT NULL,
  phone text,
  email text,
  address text,
  state_code text,
  gstin text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_business_code_unique
  ON public.customers (business_id, upper(trim(customer_code)));
CREATE INDEX IF NOT EXISTS idx_customers_business_active
  ON public.customers (business_id) WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_code text NOT NULL,
  name text NOT NULL,
  phone text,
  email text,
  address text,
  state_code text,
  gstin text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_suppliers_business_code_unique
  ON public.suppliers (business_id, upper(trim(supplier_code)));
CREATE INDEX IF NOT EXISTS idx_suppliers_business_active
  ON public.suppliers (business_id) WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_suppliers_updated_at ON public.suppliers;
CREATE TRIGGER trg_suppliers_updated_at
  BEFORE UPDATE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Wire products.supplier_id FK idempotently now that public.suppliers exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_supplier_id_fkey'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_supplier_id_fkey
      FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Gap-Free Sequential Counters per Business, Document Type & Financial Year
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invoice_counters (
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('sale', 'purchase', 'sale_return', 'purchase_return')),
  fy_label text NOT NULL,
  last_seq integer NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, doc_type, fy_label)
);

-- ----------------------------------------------------------------------------
-- 4. Sales & Sale Items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_number text,
  fy_label text,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name text NOT NULL DEFAULT 'Walk-in Customer',
  customer_state_code text,
  customer_gstin text,
  sale_date date NOT NULL DEFAULT current_date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed', 'cancelled')),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  gst_applied boolean NOT NULL DEFAULT false,
  tax_mode text NOT NULL DEFAULT 'none' CHECK (tax_mode IN ('intra_state', 'inter_state', 'none', 'unknown_state')),
  invoice_discount_type text NOT NULL DEFAULT 'none' CHECK (invoice_discount_type IN ('none', 'percent', 'fixed')),
  invoice_discount_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (invoice_discount_value >= 0),
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  tax_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  cgst_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (cgst_total >= 0),
  sgst_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (sgst_total >= 0),
  igst_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (igst_total >= 0),
  grand_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  amount_paid numeric(14,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  credited_refund_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (credited_refund_total >= 0),
  notes text,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_business_invoice_unique
  ON public.sales (business_id, invoice_number)
  WHERE invoice_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sales_business_date ON public.sales (business_id, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_customer ON public.sales (business_id, customer_id);

DROP TRIGGER IF EXISTS trg_sales_updated_at ON public.sales;
CREATE TRIGGER trg_sales_updated_at
  BEFORE UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('product', 'service')),
  product_id uuid REFERENCES public.products(id) ON DELETE RESTRICT,
  service_id uuid REFERENCES public.services(id) ON DELETE RESTRICT,
  description text NOT NULL,
  unit text NOT NULL DEFAULT 'pcs',
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  unit_cost numeric(14,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  discount_type text NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'percent', 'fixed')),
  discount_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  line_discount numeric(14,2) NOT NULL DEFAULT 0 CHECK (line_discount >= 0),
  allocated_invoice_discount numeric(14,2) NOT NULL DEFAULT 0 CHECK (allocated_invoice_discount >= 0),
  taxable_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (taxable_amount >= 0),
  tax_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
  tax_inclusive boolean NOT NULL DEFAULT false,
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  cgst_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  igst_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  line_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
  returned_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0 AND returned_quantity <= quantity),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sale_items_exactly_one_target CHECK (
    (item_type = 'product' AND product_id IS NOT NULL AND service_id IS NULL)
    OR (item_type = 'service' AND service_id IS NOT NULL AND product_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON public.sale_items (sale_id);

DROP TRIGGER IF EXISTS trg_sale_items_updated_at ON public.sale_items;
CREATE TRIGGER trg_sale_items_updated_at
  BEFORE UPDATE ON public.sale_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Purchases & Purchase Items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  purchase_number text,
  fy_label text,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  supplier_name text NOT NULL,
  supplier_state_code text,
  supplier_gstin text,
  supplier_invoice_no text,
  purchase_date date NOT NULL DEFAULT current_date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  gst_applied boolean NOT NULL DEFAULT false,
  tax_mode text NOT NULL DEFAULT 'none' CHECK (tax_mode IN ('intra_state', 'inter_state', 'none', 'unknown_state')),
  invoice_discount_type text NOT NULL DEFAULT 'none' CHECK (invoice_discount_type IN ('none', 'percent', 'fixed')),
  invoice_discount_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (invoice_discount_value >= 0),
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  tax_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  cgst_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (cgst_total >= 0),
  sgst_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (sgst_total >= 0),
  igst_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (igst_total >= 0),
  grand_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  amount_paid numeric(14,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  credited_refund_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (credited_refund_total >= 0),
  notes text,
  ordered_at timestamptz,
  received_at timestamptz,
  cancelled_at timestamptz,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_business_number_unique
  ON public.purchases (business_id, purchase_number)
  WHERE purchase_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_purchases_business_date ON public.purchases (business_id, purchase_date DESC);
CREATE INDEX IF NOT EXISTS idx_purchases_supplier ON public.purchases (business_id, supplier_id);

DROP TRIGGER IF EXISTS trg_purchases_updated_at ON public.purchases;
CREATE TRIGGER trg_purchases_updated_at
  BEFORE UPDATE ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  description text NOT NULL,
  unit text NOT NULL DEFAULT 'pcs',
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  received_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (received_quantity >= 0 AND received_quantity <= quantity),
  returned_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0 AND returned_quantity <= received_quantity),
  unit_cost numeric(14,2) NOT NULL CHECK (unit_cost >= 0),
  discount_type text NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'percent', 'fixed')),
  discount_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  line_discount numeric(14,2) NOT NULL DEFAULT 0 CHECK (line_discount >= 0),
  allocated_invoice_discount numeric(14,2) NOT NULL DEFAULT 0 CHECK (allocated_invoice_discount >= 0),
  taxable_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (taxable_amount >= 0),
  tax_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
  tax_inclusive boolean NOT NULL DEFAULT false,
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  cgst_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  igst_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  line_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
  batch_no text,
  expiry_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON public.purchase_items (purchase_id);

DROP TRIGGER IF EXISTS trg_purchase_items_updated_at ON public.purchase_items;
CREATE TRIGGER trg_purchase_items_updated_at
  BEFORE UPDATE ON public.purchase_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Append-only Payments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('received', 'paid')),
  party_type text NOT NULL CHECK (party_type IN ('customer', 'supplier')),
  party_id uuid,
  party_name text NOT NULL,
  sale_id uuid REFERENCES public.sales(id) ON DELETE RESTRICT,
  purchase_id uuid REFERENCES public.purchases(id) ON DELETE RESTRICT,
  is_refund boolean NOT NULL DEFAULT false,
  is_advance_or_credit boolean NOT NULL DEFAULT false,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_date date NOT NULL DEFAULT current_date,
  method text NOT NULL CHECK (method IN ('cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other')),
  reference_no text,
  notes text,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_business_date ON public.payments (business_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_payments_sale ON public.payments (sale_id) WHERE sale_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_purchase ON public.payments (purchase_id) WHERE purchase_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is append-only; updates and deletes are forbidden', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_immutable ON public.payments;
CREATE TRIGGER trg_payments_immutable
  BEFORE UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

-- ----------------------------------------------------------------------------
-- 7. Sale Returns & Purchase Returns (Append-only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sale_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  return_number text NOT NULL,
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  return_date date NOT NULL DEFAULT current_date,
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  tax_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  refund_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (refund_total >= 0),
  refund_method text NOT NULL CHECK (refund_method IN ('cash', 'upi', 'bank_transfer', 'card', 'cheque', 'customer_credit', 'none')),
  reason text NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sale_return_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sale_return_id uuid NOT NULL REFERENCES public.sale_returns(id) ON DELETE CASCADE,
  sale_item_id uuid NOT NULL REFERENCES public.sale_items(id) ON DELETE RESTRICT,
  item_type text NOT NULL CHECK (item_type IN ('product', 'service')),
  product_id uuid REFERENCES public.products(id) ON DELETE RESTRICT,
  service_id uuid REFERENCES public.services(id) ON DELETE RESTRICT,
  description text NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  line_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
  restock_choice text NOT NULL CHECK (restock_choice IN ('restock', 'damaged', 'none')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  return_number text NOT NULL,
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE RESTRICT,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  supplier_name text NOT NULL,
  return_date date NOT NULL DEFAULT current_date,
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  tax_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  refund_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (refund_total >= 0),
  refund_method text NOT NULL CHECK (refund_method IN ('cash', 'upi', 'bank_transfer', 'card', 'cheque', 'supplier_credit', 'none')),
  reason text NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_return_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  purchase_return_id uuid NOT NULL REFERENCES public.purchase_returns(id) ON DELETE CASCADE,
  purchase_item_id uuid NOT NULL REFERENCES public.purchase_items(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  description text NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(14,2) NOT NULL CHECK (unit_cost >= 0),
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  line_total numeric(14,2) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
  restock_choice text NOT NULL CHECK (restock_choice IN ('return_to_supplier', 'none')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. Audit Logs (Append-only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('sale', 'purchase', 'payment', 'sale_return', 'purchase_return')),
  entity_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('confirm', 'cancel', 'receive', 'return', 'refund', 'payment', 'credit_reallocate')),
  old_status text,
  new_status text,
  summary text NOT NULL,
  actor_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_business_entity
  ON public.audit_logs (business_id, entity_type, entity_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

-- ----------------------------------------------------------------------------
-- 9. Row Level Security Policies (Phase 3)
-- ----------------------------------------------------------------------------
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'customers', 'suppliers', 'invoice_counters', 'sales', 'sale_items',
    'purchases', 'purchase_items', 'payments', 'sale_returns',
    'sale_return_items', 'purchase_returns', 'purchase_return_items', 'audit_logs'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_select_own ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_select_own ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = %I.business_id AND b.owner_id = auth.uid()))',
      t, t, t
    );
  END LOOP;
END $$;

-- Payments & audit_logs: INSERT/SELECT only, no UPDATE or DELETE policy
DROP POLICY IF EXISTS payments_insert_own ON public.payments;
CREATE POLICY payments_insert_own ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = payments.business_id AND b.owner_id = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 10. Atomic Transactional RPCs (SECURITY DEFINER, fixed search_path)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_sale(p_sale_id uuid)
RETURNS public.sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_sale public.sales%ROWTYPE;
  v_biz public.businesses%ROWTYPE;
  v_line record;
  v_fy_label text;
  v_seq integer;
  v_prefix text;
  v_invoice_no text;
  v_fy_year integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO v_sale FROM public.sales s WHERE s.id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found' USING ERRCODE = '42501';
  END IF;

  SELECT b.* INTO v_biz FROM public.businesses b
  WHERE b.id = v_sale.business_id AND b.owner_id = v_uid AND b.archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  IF v_sale.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft sales can be confirmed' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(default_invoice_prefix, 'INV') INTO v_prefix
  FROM public.business_settings WHERE business_id = v_biz.id;

  -- Derive FY label from sale_date and business financial_year_start_month
  v_fy_year := extract(year FROM v_sale.sale_date)::integer;
  IF extract(month FROM v_sale.sale_date)::integer < v_biz.financial_year_start_month THEN
    v_fy_year := v_fy_year - 1;
  END IF;
  IF v_biz.financial_year_start_month = 1 THEN
    v_fy_label := v_fy_year::text;
  ELSE
    v_fy_label := v_fy_year::text || '-' || right((v_fy_year + 1)::text, 2);
  END IF;

  INSERT INTO public.invoice_counters (business_id, doc_type, fy_label, last_seq)
  VALUES (v_biz.id, 'sale', v_fy_label, 1)
  ON CONFLICT (business_id, doc_type, fy_label)
  DO UPDATE SET last_seq = public.invoice_counters.last_seq + 1, updated_at = now()
  RETURNING last_seq INTO v_seq;

  v_invoice_no := v_prefix || '-' || v_fy_label || '-' || lpad(v_seq::text, 4, '0');

  -- Deduct stock for product lines via Phase 2 atomic RPC (services create no movements)
  FOR v_line IN
    SELECT product_id, sum(quantity) AS total_qty, max(unit_cost) AS cost_snap
    FROM public.sale_items
    WHERE sale_id = p_sale_id AND item_type = 'product'
    GROUP BY product_id
  LOOP
    PERFORM public.record_stock_movement(
      v_biz.id,
      v_line.product_id,
      'sale',
      -(v_line.total_qty),
      v_line.cost_snap,
      'Sale confirmed: ' || v_invoice_no,
      'sale',
      p_sale_id
    );
  END LOOP;

  UPDATE public.sales
  SET status = 'confirmed',
      invoice_number = v_invoice_no,
      fy_label = v_fy_label,
      confirmed_at = now()
  WHERE id = p_sale_id
  RETURNING * INTO v_sale;

  INSERT INTO public.audit_logs (business_id, entity_type, entity_id, action, old_status, new_status, summary, actor_id)
  VALUES (v_biz.id, 'sale', p_sale_id, 'confirm', 'draft', 'confirmed', 'Confirmed sale ' || v_invoice_no, v_uid);

  RETURN v_sale;
END;
$$;
