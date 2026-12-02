/**
 * Live Supabase Phase 1 RLS & Multi-User Verification Script
 * Usage:
 *   VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... npx tsx scripts/test-supabase-rls.ts
 */
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.error(
    'Skipping live Supabase RLS test: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not set.'
  );
  process.exit(1);
}

async function run() {
  const clientA = createClient(url!, anonKey!);
  const clientB = createClient(url!, anonKey!);

  const suffix = Date.now();
  const emailA = `bizmate.usera.${suffix}@example.com`;
  const emailB = `bizmate.userb.${suffix}@example.com`;
  const password = 'Bizmate#Test2026';

  const signUpA = await clientA.auth.signUp({
    email: emailA,
    password,
    options: {data: {full_name: 'User A'}},
  });
  assert.ifError(signUpA.error);
  const userAId = signUpA.data.user?.id;
  assert.ok(userAId, 'User A ID must exist');

  const signUpB = await clientB.auth.signUp({
    email: emailB,
    password,
    options: {data: {full_name: 'User B'}},
  });
  assert.ifError(signUpB.error);
  const userBId = signUpB.data.user?.id;
  assert.ok(userBId, 'User B ID must exist');

  // 1. User A creates a business without supplying owner_id
  const {data: bizA, error: bizAErr} = await clientA
    .from('businesses')
    .insert({name: 'User A Store', business_type: 'Retail'})
    .select('*')
    .single();
  assert.ifError(bizAErr);
  assert.equal(bizA.owner_id, userAId, 'Server must default owner_id from auth.uid()');

  // 2. User A attempts forged owner_id claiming User B -> must be rejected
  const {error: forgedErr} = await clientA.from('businesses').insert({
    owner_id: userBId,
    name: 'Forged Store',
    business_type: 'Retail',
  });
  assert.ok(forgedErr, 'Forged owner_id insert must be rejected by RLS/trigger');

  // 3. User B tries to read User A's profile, business, and settings -> 0 rows
  const {data: bReadsAProfile} = await clientB
    .from('profiles')
    .select('*')
    .eq('id', userAId);
  assert.equal(bReadsAProfile?.length ?? 0, 0);

  const {data: bReadsABiz} = await clientB
    .from('businesses')
    .select('*')
    .eq('id', bizA.id);
  assert.equal(bReadsABiz?.length ?? 0, 0);

  const {data: bReadsASettings} = await clientB
    .from('business_settings')
    .select('*')
    .eq('business_id', bizA.id);
  assert.equal(bReadsASettings?.length ?? 0, 0);

  console.log('PASS: Live Supabase Phase 1 RLS & owner_id enforcement verified.');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
