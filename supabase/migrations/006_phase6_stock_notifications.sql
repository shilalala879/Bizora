-- ============================================================================
-- Bizora Phase 6: Automated Low-Stock & Out-of-Stock Email Notifications
-- Safe, idempotent migration matching live Firestore schemas & rules
-- ============================================================================

ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS email_notifications_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notification_email_mode text NOT NULL DEFAULT 'owner'
    CHECK (notification_email_mode IN ('owner', 'custom')),
  ADD COLUMN IF NOT EXISTS notification_email text,
  ADD COLUMN IF NOT EXISTS notification_email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notify_low_stock boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_out_of_stock boolean NOT NULL DEFAULT true;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS alert_state text NOT NULL DEFAULT 'ok'
    CHECK (alert_state IN ('ok', 'low', 'out'));

CREATE TABLE IF NOT EXISTS public.stock_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_name text NOT NULL,
  product_code text NOT NULL,
  unit text NOT NULL DEFAULT 'pcs',
  movement_id uuid REFERENCES public.inventory_movements(id) ON DELETE SET NULL,
  notification_type text NOT NULL CHECK (notification_type IN ('low_stock', 'out_of_stock')),
  recipient_email text,
  current_stock numeric(14,3) NOT NULL DEFAULT 0,
  threshold numeric(14,3) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  sent_at timestamptz,
  error_message text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_notifications_business_created
  ON public.stock_notifications (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_notifications_product_created
  ON public.stock_notifications (product_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_notifications_movement_dedupe
  ON public.stock_notifications (movement_id, notification_type)
  WHERE movement_id IS NOT NULL;

ALTER TABLE public.stock_notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'stock_notifications' AND policyname = 'stock_notifications_select_owner'
  ) THEN
    CREATE POLICY stock_notifications_select_owner ON public.stock_notifications
      FOR SELECT USING (owner_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'stock_notifications' AND policyname = 'stock_notifications_insert_owner'
  ) THEN
    CREATE POLICY stock_notifications_insert_owner ON public.stock_notifications
      FOR INSERT WITH CHECK (owner_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'stock_notifications' AND policyname = 'stock_notifications_update_owner'
  ) THEN
    CREATE POLICY stock_notifications_update_owner ON public.stock_notifications
      FOR UPDATE USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
  END IF;
END $$;
