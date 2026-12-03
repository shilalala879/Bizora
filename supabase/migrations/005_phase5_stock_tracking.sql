-- ============================================================================
-- Bizora Stock Import & Export Date Tracking (Idempotent Migration 005)
-- Enhances public.inventory_movements with product_name, unit, quantity_in,
-- quantity_out, balance_after, total_value, party_name, created_by_name,
-- stock_import / stock_export movement types, and backward-compatible RPC.
-- ============================================================================

-- 1. Add missing columns safely (never overwrite or drop existing columns)
ALTER TABLE public.inventory_movements
  ADD COLUMN IF NOT EXISTS product_name text,
  ADD COLUMN IF NOT EXISTS unit text,
  ADD COLUMN IF NOT EXISTS quantity_in numeric(14,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quantity_out numeric(14,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS balance_after numeric(14,3),
  ADD COLUMN IF NOT EXISTS total_value numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS party_name text,
  ADD COLUMN IF NOT EXISTS created_by_name text;

-- 2. Expand movement_type constraint cleanly to include stock_import & stock_export
ALTER TABLE public.inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_type_check;

ALTER TABLE public.inventory_movements
  ADD CONSTRAINT inventory_movements_type_check
  CHECK (
    movement_type IN (
      'opening',
      'stock_import',
      'stock_export',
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

-- 3. Non-negative constraints on quantity_in, quantity_out, total_value
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'inventory_movements_qty_in_out_check'
      AND conrelid = 'public.inventory_movements'::regclass
  ) THEN
    ALTER TABLE public.inventory_movements
      ADD CONSTRAINT inventory_movements_qty_in_out_check
      CHECK (quantity_in >= 0 AND quantity_out >= 0 AND total_value >= 0);
  END IF;
END $$;

-- 4. Update atomic stock movement RPC while keeping backward-compatible default params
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
  p_expiry_date date DEFAULT NULL,
  p_party_name text DEFAULT NULL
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
  v_qty_in numeric(14,3);
  v_qty_out numeric(14,3);
  v_total_val numeric(14,2);
  v_actor_name text;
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

  -- Resolve actor display name from profiles
  SELECT nullif(trim(coalesce(full_name, email)), '')
    INTO v_actor_name
  FROM public.profiles
  WHERE id = v_uid;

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
  IF p_quantity_change > 0 AND p_movement_type IN (
    'opening',
    'stock_import',
    'purchase_receipt',
    'adjustment_increase',
    'sale_return',
    'correction'
  ) THEN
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

  v_qty_in := CASE WHEN p_quantity_change > 0 THEN round(p_quantity_change::numeric, 3) ELSE 0 END;
  v_qty_out := CASE WHEN p_quantity_change < 0 THEN round(abs(p_quantity_change)::numeric, 3) ELSE 0 END;
  v_total_val := round((abs(p_quantity_change) * p_unit_cost)::numeric, 2);

  UPDATE public.products
  SET current_stock = v_new_stock,
      avg_cost = coalesce(v_new_avg, 0)
  WHERE id = v_product.id;

  INSERT INTO public.inventory_movements (
    business_id,
    product_id,
    product_name,
    unit,
    movement_type,
    quantity_change,
    quantity_in,
    quantity_out,
    balance_after,
    unit_cost,
    total_value,
    party_name,
    reference_type,
    reference_id,
    reason,
    batch_no,
    expiry_date,
    created_by,
    created_by_name,
    created_at
  )
  VALUES (
    p_business_id,
    p_product_id,
    v_product.name,
    v_product.unit,
    p_movement_type,
    round(p_quantity_change::numeric, 3),
    v_qty_in,
    v_qty_out,
    v_new_stock,
    round(p_unit_cost::numeric, 2),
    v_total_val,
    nullif(trim(coalesce(p_party_name, '')), ''),
    p_reference_type,
    p_reference_id,
    trim(p_reason),
    nullif(trim(coalesce(p_batch_no, '')), ''),
    p_expiry_date,
    v_uid,
    v_actor_name,
    now()
  )
  RETURNING * INTO v_movement;

  RETURN v_movement;
END;
$$;
