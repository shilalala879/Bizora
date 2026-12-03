-- ============================================================================
-- Bizora Phase 2: Idempotent Migration for Categories, Products, Services &
-- Inventory Movements (with Single-Source-of-Truth Stock & WAC RPC)
-- Safe to re-run multiple times without overwriting existing data or policies.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend business_settings with Phase 2 inventory & product policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS allow_negative_stock boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS enable_barcode boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enable_expiry_tracking boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS slow_moving_days integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS dead_stock_days integer NOT NULL DEFAULT 90;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'business_settings_slow_moving_days_check'
      AND conrelid = 'public.business_settings'::regclass
  ) THEN
    ALTER TABLE public.business_settings
      ADD CONSTRAINT business_settings_slow_moving_days_check
      CHECK (slow_moving_days BETWEEN 1 AND 3650);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'business_settings_dead_stock_days_check'
      AND conrelid = 'public.business_settings'::regclass
  ) THEN
    ALTER TABLE public.business_settings
      ADD CONSTRAINT business_settings_dead_stock_days_check
      CHECK (dead_stock_days BETWEEN 1 AND 3650);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Categories table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'categories_type_check'
      AND conrelid = 'public.categories'::regclass
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_type_check
      CHECK (type IN ('product', 'service', 'expense'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_business_type_name_unique
  ON public.categories (business_id, type, lower(trim(name)));

CREATE INDEX IF NOT EXISTS idx_categories_business_type
  ON public.categories (business_id, type)
  WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Products table
-- Single source of truth for current_stock & avg_cost:
--   Maintained atomically ONLY via public.record_stock_movement(...) with FOR UPDATE
--   row locking so current_stock always equals SUM(quantity_change) in
--   public.inventory_movements and Weighted Average Cost (WAC) stays exact.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_code text NOT NULL,
  name text NOT NULL,
  description text,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  purchase_price numeric(14,2) NOT NULL DEFAULT 0,
  selling_price numeric(14,2) NOT NULL DEFAULT 0,
  avg_cost numeric(14,2) NOT NULL DEFAULT 0,
  current_stock numeric(14,3) NOT NULL DEFAULT 0,
  unit text NOT NULL DEFAULT 'pcs',
  barcode text,
  image_path text,
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  tax_inclusive boolean NOT NULL DEFAULT false,
  low_stock_threshold numeric(14,3) NOT NULL DEFAULT 0,
  expiry_tracked boolean NOT NULL DEFAULT false,
  supplier_id uuid,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_prices_non_negative_check'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_prices_non_negative_check
      CHECK (purchase_price >= 0 AND selling_price >= 0 AND avg_cost >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_tax_rate_check'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_tax_rate_check
      CHECK (tax_rate BETWEEN 0 AND 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_threshold_non_negative_check'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_threshold_non_negative_check
      CHECK (low_stock_threshold >= 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_business_code_unique
  ON public.products (business_id, upper(trim(product_code)));

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_business_barcode_unique
  ON public.products (business_id, trim(barcode))
  WHERE barcode IS NOT NULL AND trim(barcode) <> '';

CREATE INDEX IF NOT EXISTS idx_products_business_category
  ON public.products (business_id, category_id);

CREATE INDEX IF NOT EXISTS idx_products_business_active
  ON public.products (business_id)
  WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Services table (never linked to inventory movements)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  cost numeric(14,2) NOT NULL DEFAULT 0,
  selling_price numeric(14,2) NOT NULL DEFAULT 0,
  tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'services_prices_non_negative_check'
      AND conrelid = 'public.services'::regclass
  ) THEN
    ALTER TABLE public.services
      ADD CONSTRAINT services_prices_non_negative_check
      CHECK (cost >= 0 AND selling_price >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'services_tax_rate_check'
      AND conrelid = 'public.services'::regclass
  ) THEN
    ALTER TABLE public.services
      ADD CONSTRAINT services_tax_rate_check
      CHECK (tax_rate BETWEEN 0 AND 100);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_services_business_active
  ON public.services (business_id)
  WHERE archived_at IS NULL;

DROP TRIGGER IF EXISTS trg_services_updated_at ON public.services;
CREATE TRIGGER trg_services_updated_at
  BEFORE UPDATE ON public.services
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Inventory Movements table (append-only ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  movement_type text NOT NULL,
  quantity_change numeric(14,3) NOT NULL,
  unit_cost numeric(14,2) NOT NULL DEFAULT 0,
  reference_type text,
  reference_id uuid,
  reason text NOT NULL,
  batch_no text,
  expiry_date date,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'inventory_movements_type_check'
      AND conrelid = 'public.inventory_movements'::regclass
  ) THEN
    ALTER TABLE public.inventory_movements
      ADD CONSTRAINT inventory_movements_type_check
      CHECK (
        movement_type IN (
          'opening',
          'purchase_receipt',
          'sale',
          'sale_return',
          'purchase_return',
          'adjustment_increase',
          'adjustment_decrease',
          'damaged',
          'correction'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'inventory_movements_nonzero_qty_check'
      AND conrelid = 'public.inventory_movements'::regclass
  ) THEN
    ALTER TABLE public.inventory_movements
      ADD CONSTRAINT inventory_movements_nonzero_qty_check
      CHECK (quantity_change <> 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'inventory_movements_unit_cost_check'
      AND conrelid = 'public.inventory_movements'::regclass
  ) THEN
    ALTER TABLE public.inventory_movements
      ADD CONSTRAINT inventory_movements_unit_cost_check
      CHECK (unit_cost >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_inventory_movements_business_created
  ON public.inventory_movements (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_created
  ON public.inventory_movements (product_id, created_at DESC);

-- Prevent updates or deletes on append-only inventory_movements
CREATE OR REPLACE FUNCTION public.prevent_inventory_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'inventory_movements is append-only; updates and deletes are forbidden'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_movements_immutable ON public.inventory_movements;
CREATE TRIGGER trg_inventory_movements_immutable
  BEFORE UPDATE OR DELETE ON public.inventory_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_inventory_movement_mutation();

-- ----------------------------------------------------------------------------
-- 6. Atomic Stock Movement RPC (SECURITY DEFINER + FOR UPDATE lock)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_stock_movement(
  p_business_id uuid,
  p_product_id uuid,
  p_movement_type text,
  p_quantity_change numeric(14,3),
  p_unit_cost numeric(14,2),
  p_reason text,
  p_reference_type text DEFAULT NULL,
  p_reference_id uuid DEFAULT NULL,
  p_batch_no text DEFAULT NULL,
  p_expiry_date date DEFAULT NULL
)
RETURNS public.inventory_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_allow_negative boolean := false;
  v_product public.products%ROWTYPE;
  v_new_stock numeric(14,3);
  v_new_avg numeric(14,2);
  v_movement public.inventory_movements%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_quantity_change = 0 THEN
    RAISE EXCEPTION 'quantity_change cannot be zero' USING ERRCODE = '22023';
  END IF;

  IF p_unit_cost < 0 THEN
    RAISE EXCEPTION 'unit_cost cannot be negative' USING ERRCODE = '22023';
  END IF;

  IF trim(coalesce(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'reason is required' USING ERRCODE = '22023';
  END IF;

  -- Verify active business ownership and load negative stock flag
  SELECT bs.allow_negative_stock
    INTO v_allow_negative
  FROM public.businesses b
  JOIN public.business_settings bs ON bs.business_id = b.id
  WHERE b.id = p_business_id
    AND b.owner_id = v_uid
    AND b.archived_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found or access denied' USING ERRCODE = '42501';
  END IF;

  -- Lock product row to serialize concurrent stock updates
  SELECT *
    INTO v_product
  FROM public.products
  WHERE id = p_product_id
    AND business_id = p_business_id
    AND archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active product not found in this business' USING ERRCODE = '42501';
  END IF;

  v_new_stock := round((v_product.current_stock + p_quantity_change)::numeric, 3);

  IF v_new_stock < 0 AND NOT v_allow_negative THEN
    RAISE EXCEPTION 'Insufficient stock: negative stock is disabled for this business'
      USING ERRCODE = '23514';
  END IF;

  -- Weighted Average Cost (WAC) update
  IF p_quantity_change > 0 AND p_movement_type IN ('opening', 'purchase_receipt', 'adjustment_increase', 'sale_return', 'correction') THEN
    IF v_product.current_stock <= 0 THEN
      v_new_avg := round(p_unit_cost::numeric, 2);
    ELSE
      v_new_avg := round(
        ((v_product.current_stock * v_product.avg_cost) + (p_quantity_change * p_unit_cost))
        / NULLIF(v_new_stock, 0),
        2
      );
    END IF;
  ELSE
    v_new_avg := v_product.avg_cost;
  END IF;

  UPDATE public.products
  SET current_stock = v_new_stock,
      avg_cost = coalesce(v_new_avg, 0)
  WHERE id = v_product.id;

  INSERT INTO public.inventory_movements (
    business_id,
    product_id,
    movement_type,
    quantity_change,
    unit_cost,
    reference_type,
    reference_id,
    reason,
    batch_no,
    expiry_date,
    created_by
  )
  VALUES (
    p_business_id,
    p_product_id,
    p_movement_type,
    round(p_quantity_change::numeric, 3),
    round(p_unit_cost::numeric, 2),
    p_reference_type,
    p_reference_id,
    trim(p_reason),
    nullif(trim(coalesce(p_batch_no, '')), ''),
    p_expiry_date,
    v_uid
  )
  RETURNING * INTO v_movement;

  RETURN v_movement;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. Row Level Security Policies (Phase 2)
-- ----------------------------------------------------------------------------
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

-- Categories RLS
DROP POLICY IF EXISTS categories_select_own ON public.categories;
CREATE POLICY categories_select_own ON public.categories
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = categories.business_id AND b.owner_id = auth.uid()));

DROP POLICY IF EXISTS categories_insert_own ON public.categories;
CREATE POLICY categories_insert_own ON public.categories
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = categories.business_id AND b.owner_id = auth.uid()));

DROP POLICY IF EXISTS categories_update_own ON public.categories;
CREATE POLICY categories_update_own ON public.categories
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = categories.business_id AND b.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = categories.business_id AND b.owner_id = auth.uid()));

-- Products RLS
DROP POLICY IF EXISTS products_select_own ON public.products;
CREATE POLICY products_select_own ON public.products
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = products.business_id AND b.owner_id = auth.uid()));

DROP POLICY IF EXISTS products_insert_own ON public.products;
CREATE POLICY products_insert_own ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = products.business_id AND b.owner_id = auth.uid()));

DROP POLICY IF EXISTS products_update_own ON public.products;
CREATE POLICY products_update_own ON public.products
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = products.business_id AND b.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = products.business_id AND b.owner_id = auth.uid()));

-- Services RLS
DROP POLICY IF EXISTS services_select_own ON public.services;
CREATE POLICY services_select_own ON public.services
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = services.business_id AND b.owner_id = auth.uid()));

DROP POLICY IF EXISTS services_insert_own ON public.services;
CREATE POLICY services_insert_own ON public.services
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = services.business_id AND b.owner_id = auth.uid()));

DROP POLICY IF EXISTS services_update_own ON public.services;
CREATE POLICY services_update_own ON public.services
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = services.business_id AND b.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = services.business_id AND b.owner_id = auth.uid()));

-- Inventory Movements RLS (SELECT + INSERT only, no UPDATE or DELETE)
DROP POLICY IF EXISTS inventory_movements_select_own ON public.inventory_movements;
CREATE POLICY inventory_movements_select_own ON public.inventory_movements
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = inventory_movements.business_id AND b.owner_id = auth.uid()));

DROP POLICY IF EXISTS inventory_movements_insert_own ON public.inventory_movements;
CREATE POLICY inventory_movements_insert_own ON public.inventory_movements
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = inventory_movements.business_id AND b.owner_id = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 8. Storage bucket & policies for product images (jpg/png/webp, 2 MB max)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'product-images',
      'product-images',
      false,
      2097152,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO UPDATE
      SET public = EXCLUDED.public,
          file_size_limit = EXCLUDED.file_size_limit,
          allowed_mime_types = EXCLUDED.allowed_mime_types;

    DROP POLICY IF EXISTS product_images_owner_select ON storage.objects;
    CREATE POLICY product_images_owner_select
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'product-images'
        AND EXISTS (
          SELECT 1 FROM public.businesses b
          WHERE b.id::text = (storage.foldername(name))[1]
            AND b.owner_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS product_images_owner_insert ON storage.objects;
    CREATE POLICY product_images_owner_insert
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'product-images'
        AND EXISTS (
          SELECT 1 FROM public.businesses b
          WHERE b.id::text = (storage.foldername(name))[1]
            AND b.owner_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS product_images_owner_delete ON storage.objects;
    CREATE POLICY product_images_owner_delete
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'product-images'
        AND EXISTS (
          SELECT 1 FROM public.businesses b
          WHERE b.id::text = (storage.foldername(name))[1]
            AND b.owner_id = auth.uid()
        )
      );
  END IF;
END $$;
