-- ============================================================================
-- Bizora: Soft delete support for in-app Stock alerts dropdown
-- Additive, idempotent migration. Does not alter existing rows or break
-- delivery log history or duplicate-alert suppression.
-- ============================================================================

ALTER TABLE public.stock_notifications
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_stock_notifications_business_active_created
  ON public.stock_notifications (business_id, created_at DESC)
  WHERE deleted_at IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'stock_notifications'
      AND policyname = 'stock_notifications_update_owner'
  ) THEN
    DROP POLICY stock_notifications_update_owner ON public.stock_notifications;
  END IF;

  CREATE POLICY stock_notifications_update_owner ON public.stock_notifications
    FOR UPDATE
    USING (
      owner_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.businesses b
        WHERE b.id = stock_notifications.business_id
          AND b.owner_id = auth.uid()
      )
    )
    WITH CHECK (
      owner_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.businesses b
        WHERE b.id = stock_notifications.business_id
          AND b.owner_id = auth.uid()
      )
    );
END $$;
