-- ============================================================================
-- Bizmate Phase 1: RLS & Security Verification Script
-- Run inside a transaction (ROLLBACK at end) against a Supabase Postgres instance
-- after applying 001_phase1_init.sql.
-- ============================================================================

BEGIN;

-- Create two test users in auth.users
INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'owner_a@bizmate.test', '{"full_name":"Owner A"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'owner_b@bizmate.test', '{"full_name":"Owner B"}', 'authenticated', 'authenticated')
ON CONFLICT (id) DO NOTHING;

-- 1. Verify handle_new_user trigger auto-created both profiles
DO $$
DECLARE
  profile_count integer;
BEGIN
  SELECT count(*) INTO profile_count
  FROM public.profiles
  WHERE id IN ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');

  IF profile_count <> 2 THEN
    RAISE EXCEPTION 'Expected 2 auto-created profiles, found %', profile_count;
  END IF;
END $$;

-- 2. Act as User A (authenticated)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

-- User A inserts a business WITHOUT supplying owner_id (server defaults from auth.uid())
INSERT INTO public.businesses (id, name, business_type)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Alpha Retail', 'Retail');

INSERT INTO public.business_settings (business_id, setup_mode, sells_physical_products)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'guided', true);

-- Verify forged owner_id insert by User A claiming User B is rejected
DO $$
BEGIN
  BEGIN
    INSERT INTO public.businesses (owner_id, name, business_type)
    VALUES ('22222222-2222-2222-2222-222222222222', 'Forged Co', 'Retail');
    RAISE EXCEPTION 'Expected forged owner_id insert to fail, but it succeeded';
  EXCEPTION WHEN insufficient_privilege OR SQLSTATE '42501' THEN
    RAISE NOTICE 'PASS: Forged owner_id insert rejected cleanly';
  END;
END $$;

-- 3. Switch to User B (authenticated)
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

-- Verify User B sees 0 rows of User A's profile, businesses, and business_settings
DO $$
DECLARE
  a_profiles integer;
  a_businesses integer;
  a_settings integer;
  updated_rows integer;
BEGIN
  SELECT count(*) INTO a_profiles FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111';
  SELECT count(*) INTO a_businesses FROM public.businesses WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  SELECT count(*) INTO a_settings FROM public.business_settings WHERE business_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

  IF a_profiles <> 0 OR a_businesses <> 0 OR a_settings <> 0 THEN
    RAISE EXCEPTION 'RLS leak detected: profiles=%, businesses=%, settings=%', a_profiles, a_businesses, a_settings;
  END IF;

  UPDATE public.profiles SET full_name = 'Hacked' WHERE id = '11111111-1111-1111-1111-111111111111';
  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  IF updated_rows <> 0 THEN
    RAISE EXCEPTION 'User B modified User A profile';
  END IF;

  UPDATE public.businesses SET name = 'Hacked Co' WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  IF updated_rows <> 0 THEN
    RAISE EXCEPTION 'User B modified User A business';
  END IF;

  UPDATE public.business_settings SET default_invoice_prefix = 'HACK' WHERE business_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  IF updated_rows <> 0 THEN
    RAISE EXCEPTION 'User B modified User A business_settings';
  END IF;

  RAISE NOTICE 'PASS: User B isolated from User A profile, businesses, and business_settings';
END $$;

-- Verify User B cannot insert business_settings for User A's business
DO $$
BEGIN
  BEGIN
    INSERT INTO public.business_settings (business_id, setup_mode)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'manual');
    RAISE EXCEPTION 'Expected User B insert into User A business_settings to fail';
  EXCEPTION WHEN insufficient_privilege OR SQLSTATE '42501' THEN
    RAISE NOTICE 'PASS: Cross-tenant business_settings insert blocked';
  END;
END $$;

ROLLBACK;
