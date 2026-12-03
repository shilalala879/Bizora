/**
 * Bizora Automated Low-Stock & Out-of-Stock Email Notification Test Suite
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  classifyStockAlertState,
  evaluateNotificationDispatchPolicy,
  evaluateStockAlertTransition,
  getStockStatusBadgeLabel,
  isBasicValidEmail,
} from '../src/lib/stockAlertMath.ts';
import {
  buildStockAlertEmail,
  buildTestEmail,
  buildVerificationCodeEmail,
  formatAlertTimestampIST,
} from '../src/lib/emailTemplates.ts';
import {
  createEmailVerificationChallenge,
  sendEmailViaResend,
  verifyEmailChallengeResponse,
} from '../src/lib/serverNotifications.ts';

test('Test Scenarios A–F: Chocolate (threshold 5) triggers low_stock once, out_of_stock once, and resets on restock', () => {
  const threshold = 5;

  // Scenario A: 10 -> 6 (stays ok, no alert)
  const stepA = evaluateStockAlertTransition({
    prevStock: 10,
    newStock: 6,
    threshold,
    prevAlertState: 'ok',
  });
  assert.equal(stepA.nextAlertState, 'ok');
  assert.equal(stepA.trigger, null);

  // Scenario B: 6 -> 5 (ok -> low, triggers 1 low_stock alert)
  const stepB = evaluateStockAlertTransition({
    prevStock: 6,
    newStock: 5,
    threshold,
    prevAlertState: stepA.nextAlertState,
  });
  assert.equal(stepB.nextAlertState, 'low');
  assert.equal(stepB.trigger, 'low_stock');

  // Scenario C: 5 -> 3 (low -> low, NO duplicate low_stock alert)
  const stepC = evaluateStockAlertTransition({
    prevStock: 5,
    newStock: 3,
    threshold,
    prevAlertState: stepB.nextAlertState,
  });
  assert.equal(stepC.nextAlertState, 'low');
  assert.equal(stepC.trigger, null);

  // Scenario D: 3 -> 0 (low -> out, triggers 1 out_of_stock alert)
  const stepD = evaluateStockAlertTransition({
    prevStock: 3,
    newStock: 0,
    threshold,
    prevAlertState: stepC.nextAlertState,
  });
  assert.equal(stepD.nextAlertState, 'out');
  assert.equal(stepD.trigger, 'out_of_stock');

  // Repeated 0 -> 0 stays out with NO duplicate email
  const stepD2 = evaluateStockAlertTransition({
    prevStock: 0,
    newStock: 0,
    threshold,
    prevAlertState: stepD.nextAlertState,
  });
  assert.equal(stepD2.nextAlertState, 'out');
  assert.equal(stepD2.trigger, null);

  // Scenario E: 0 -> 10 (restock above threshold resets state to ok, no alert)
  const stepE = evaluateStockAlertTransition({
    prevStock: 0,
    newStock: 10,
    threshold,
    prevAlertState: stepD.nextAlertState,
  });
  assert.equal(stepE.nextAlertState, 'ok');
  assert.equal(stepE.trigger, null);

  // Scenario F: 10 -> 5 (fresh drop triggers a new low_stock alert)
  const stepF = evaluateStockAlertTransition({
    prevStock: 10,
    newStock: 5,
    threshold,
    prevAlertState: stepE.nextAlertState,
  });
  assert.equal(stepF.nextAlertState, 'low');
  assert.equal(stepF.trigger, 'low_stock');
});

test('Edge cases: direct ok -> out jump, partial restock out -> low, negative stock, and zero threshold', () => {
  // Direct ok -> out (10 -> 0) emits out_of_stock directly
  const directOut = evaluateStockAlertTransition({
    prevStock: 10,
    newStock: 0,
    threshold: 5,
    prevAlertState: 'ok',
  });
  assert.equal(directOut.nextAlertState, 'out');
  assert.equal(directOut.trigger, 'out_of_stock');

  // Partial restock 0 -> 3 (threshold 5) moves state to 'low' without triggering duplicate alert
  const partialRestock = evaluateStockAlertTransition({
    prevStock: 0,
    newStock: 3,
    threshold: 5,
    prevAlertState: 'out',
  });
  assert.equal(partialRestock.nextAlertState, 'low');
  assert.equal(partialRestock.trigger, null);

  // Subsequent drop 3 -> 0 triggers a new out_of_stock alert
  const backToOut = evaluateStockAlertTransition({
    prevStock: 3,
    newStock: 0,
    threshold: 5,
    prevAlertState: partialRestock.nextAlertState,
  });
  assert.equal(backToOut.nextAlertState, 'out');
  assert.equal(backToOut.trigger, 'out_of_stock');

  // Negative stock allowed setting classifies as 'out'
  assert.equal(classifyStockAlertState(-2, 5), 'out');
  assert.equal(getStockStatusBadgeLabel('ok'), 'IN STOCK');
  assert.equal(getStockStatusBadgeLabel('low'), 'LOW STOCK');
  assert.equal(getStockStatusBadgeLabel('out'), 'OUT OF STOCK');

  // Zero threshold never triggers 'low', only 'out' at <= 0
  assert.equal(classifyStockAlertState(1, 0), 'ok');
  assert.equal(classifyStockAlertState(0, 0), 'out');
});

test('Dispatch policy respects master toggle, per-type toggles, owner verification, custom email verification, and multi-business isolation', () => {
  // Disabled globally
  const disabled = evaluateNotificationDispatchPolicy({
    settings: {
      email_notifications_enabled: false,
      notification_email_mode: 'owner',
      notification_email: null,
      notification_email_verified: false,
      notify_low_stock: true,
      notify_out_of_stock: true,
    },
    ownerEmail: 'nidhikumari8781@gmail.com',
    ownerEmailVerified: true,
    notificationType: 'low_stock',
  });
  assert.equal(disabled.shouldSend, false);
  assert.match(disabled.skipReason ?? '', /disabled/i);

  // Low-stock disabled while out-of-stock remains enabled
  const lowDisabled = evaluateNotificationDispatchPolicy({
    settings: {
      email_notifications_enabled: true,
      notification_email_mode: 'owner',
      notify_low_stock: false,
      notify_out_of_stock: true,
    },
    ownerEmail: 'nidhikumari8781@gmail.com',
    ownerEmailVerified: true,
    notificationType: 'low_stock',
  });
  assert.equal(lowDisabled.shouldSend, false);

  const outAllowed = evaluateNotificationDispatchPolicy({
    settings: {
      email_notifications_enabled: true,
      notification_email_mode: 'owner',
      notify_low_stock: false,
      notify_out_of_stock: true,
    },
    ownerEmail: 'nidhikumari8781@gmail.com',
    ownerEmailVerified: true,
    notificationType: 'out_of_stock',
  });
  assert.equal(outAllowed.shouldSend, true);
  assert.equal(outAllowed.recipientEmail, 'nidhikumari8781@gmail.com');

  // Custom email unverified is blocked
  const unverifiedCustom = evaluateNotificationDispatchPolicy({
    settings: {
      email_notifications_enabled: true,
      notification_email_mode: 'custom',
      notification_email: 'alerts@store.example',
      notification_email_verified: false,
      notify_low_stock: true,
      notify_out_of_stock: true,
    },
    ownerEmail: 'nidhikumari8781@gmail.com',
    ownerEmailVerified: true,
    notificationType: 'low_stock',
  });
  assert.equal(unverifiedCustom.shouldSend, false);
  assert.match(unverifiedCustom.skipReason ?? '', /verified/i);

  // Verified custom email succeeds
  const verifiedCustom = evaluateNotificationDispatchPolicy({
    settings: {
      email_notifications_enabled: true,
      notification_email_mode: 'custom',
      notification_email: 'Alerts@Store.Example',
      notification_email_verified: true,
      notify_low_stock: true,
      notify_out_of_stock: true,
    },
    ownerEmail: 'nidhikumari8781@gmail.com',
    ownerEmailVerified: true,
    notificationType: 'out_of_stock',
  });
  assert.equal(verifiedCustom.shouldSend, true);
  assert.equal(verifiedCustom.recipientEmail, 'alerts@store.example');

  // Email validation checks
  assert.equal(isBasicValidEmail('nidhikumari8781@gmail.com'), true);
  assert.equal(isBasicValidEmail('invalid-email'), false);
  assert.equal(isBasicValidEmail(''), false);
});

test('Email templates include required subjects, exact out-of-stock copy, IST time, CTA URLs, and HTML XSS escaping', () => {
  const low = buildStockAlertEmail({
    notificationType: 'low_stock',
    businessName: 'Bizora Foods <Mumbai>',
    productId: 'prod-choc-1',
    productName: 'Chocolate',
    productCode: 'PRD-007',
    currentStock: 5,
    threshold: 5,
    unit: 'pieces',
    occurredAt: '2026-06-15T10:30:00.000Z', // 04:00:00 pm IST
    appBaseUrl: 'https://bizora.example',
  });
  assert.equal(low.subject, 'Low Stock Alert – Chocolate | Bizora');
  assert.match(low.html, /Bizora Foods &lt;Mumbai&gt;/);
  assert.doesNotMatch(low.html, /<Mumbai>/);
  assert.match(low.html, /PRD-007/);
  assert.match(low.html, /5 pieces/);
  assert.match(low.html, /IST/);
  assert.match(low.html, /https:\/\/bizora\.example\/products\/prod-choc-1/);
  assert.match(low.html, /https:\/\/bizora\.example\/inventory/);

  const out = buildStockAlertEmail({
    notificationType: 'out_of_stock',
    businessName: 'Bizora Foods',
    productId: 'prod-choc-1',
    productName: 'Chocolate',
    productCode: 'PRD-007',
    currentStock: 0,
    threshold: 5,
    unit: 'pieces',
    occurredAt: '2026-06-15T10:30:00.000Z',
    appBaseUrl: 'https://bizora.example/',
  });
  assert.equal(out.subject, 'Out of Stock Alert – Chocolate | Bizora');
  assert.match(out.html, /OUT OF STOCK/);
  assert.match(
    out.text,
    /Your product Chocolate is now completely out of stock\. Please review your inventory and restock it to avoid interruptions to your business\./
  );
  assert.match(out.html, /https:\/\/bizora\.example\/products\/prod-choc-1/);

  // XSS sanitization test
  const xss = buildStockAlertEmail({
    notificationType: 'low_stock',
    businessName: 'Store',
    productId: 'p1',
    productName: '<script>alert(1)</script>',
    productCode: 'SKU-1',
    currentStock: 1,
    threshold: 5,
    unit: 'pcs',
    occurredAt: new Date('2026-06-15T10:00:00Z'),
    appBaseUrl: 'https://bizora.example',
  });
  assert.doesNotMatch(xss.html, /<script>alert\(1\)<\/script>/);
  assert.match(xss.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

  const otpEmail = buildVerificationCodeEmail({
    businessName: 'Bizora Foods',
    recipientEmail: 'ops@bizora.example',
    code: '482910',
    expiresMinutes: 15,
  });
  assert.match(otpEmail.subject, /482910/);
  assert.match(otpEmail.html, /482910/);

  const testEmail = buildTestEmail({
    businessName: 'Bizora Foods',
    recipientEmail: 'nidhikumari8781@gmail.com',
    appBaseUrl: 'https://bizora.example',
    sentAt: new Date('2026-06-15T10:30:00.000Z'),
  });
  assert.match(testEmail.subject, /Test Stock Notification Email/);
  assert.match(testEmail.html, /nidhikumari8781@gmail\.com/);
  assert.match(formatAlertTimestampIST('2026-06-15T10:30:00.000Z'), /IST$/);
});

test('Server verification OTP challenge verifies matching token/code and rejects tampered/expired/cross-business attempts', () => {
  const challenge = createEmailVerificationChallenge({
    uid: 'uid-owner-1',
    businessId: 'biz-a',
    email: 'Custom@Store.Com',
    ttlMs: 60_000,
  });
  assert.match(challenge.code, /^\d{6}$/);

  const ok = verifyEmailChallengeResponse({
    challengeToken: challenge.challengeToken,
    uid: 'uid-owner-1',
    businessId: 'biz-a',
    email: 'custom@store.com',
    code: challenge.code,
  });
  assert.equal(ok.valid, true);

  const wrongCode = verifyEmailChallengeResponse({
    challengeToken: challenge.challengeToken,
    uid: 'uid-owner-1',
    businessId: 'biz-a',
    email: 'custom@store.com',
    code: '000000',
  });
  assert.equal(wrongCode.valid, false);

  const crossBiz = verifyEmailChallengeResponse({
    challengeToken: challenge.challengeToken,
    uid: 'uid-owner-1',
    businessId: 'biz-b',
    email: 'custom@store.com',
    code: challenge.code,
  });
  assert.equal(crossBiz.valid, false);

  const crossUser = verifyEmailChallengeResponse({
    challengeToken: challenge.challengeToken,
    uid: 'uid-attacker',
    businessId: 'biz-a',
    email: 'custom@store.com',
    code: challenge.code,
  });
  assert.equal(crossUser.valid, false);

  const expired = verifyEmailChallengeResponse({
    challengeToken: challenge.challengeToken,
    uid: 'uid-owner-1',
    businessId: 'biz-a',
    email: 'custom@store.com',
    code: challenge.code,
    nowMs: Date.now() + 120_000,
  });
  assert.equal(expired.valid, false);
  assert.match(expired.error ?? '', /expired/i);

  const tamperedToken = `${challenge.challengeToken}x`;
  const tampered = verifyEmailChallengeResponse({
    challengeToken: tamperedToken,
    uid: 'uid-owner-1',
    businessId: 'biz-a',
    email: 'custom@store.com',
    code: challenge.code,
  });
  assert.equal(tampered.valid, false);
});

test('sendEmailViaResend handles missing key, mocked 200 success with Idempotency-Key, and mocked HTTP failure safely', async () => {
  const prevKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.EMAIL_FROM;

  try {
    delete process.env.RESEND_API_KEY;
    const noKeyResult = await sendEmailViaResend({
      to: 'owner@example.com',
      subject: 'Test',
      html: '<p>Test</p>',
      text: 'Test',
    });
    assert.equal(noKeyResult.ok, false);
    assert.match(noKeyResult.errorMessage ?? '', /RESEND_API_KEY/);

    process.env.RESEND_API_KEY = 're_test_dummy_123';
    process.env.EMAIL_FROM = 'Bizora Alerts <alerts@bizora.example>';

    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};
    const okResult = await sendEmailViaResend(
      {
        to: 'owner@example.com',
        subject: 'Low Stock Alert – Chocolate | Bizora',
        html: '<p>Alert</p>',
        text: 'Alert',
        idempotencyKey: 'bizora-alert-123',
      },
      (async (_url: string | URL | Request, init?: RequestInit) => {
        capturedHeaders = (init?.headers as Record<string, string>) ?? {};
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({id: 're_msg_001'}), {
          status: 200,
          headers: {'content-type': 'application/json'},
        });
      }) as typeof fetch
    );
    assert.equal(okResult.ok, true);
    assert.equal(okResult.providerMessageId, 're_msg_001');
    assert.equal(capturedHeaders['Idempotency-Key'], 'bizora-alert-123');
    assert.equal(capturedHeaders.Authorization, 'Bearer re_test_dummy_123');
    assert.equal(capturedBody.from, 'Bizora Alerts <alerts@bizora.example>');

    const failResult = await sendEmailViaResend(
      {
        to: 'owner@example.com',
        subject: 'Fail',
        html: '<p>Fail</p>',
        text: 'Fail',
      },
      (async () =>
        new Response(JSON.stringify({message: 'Domain not verified'}), {
          status: 403,
          headers: {'content-type': 'application/json'},
        })) as typeof fetch
    );
    assert.equal(failResult.ok, false);
    assert.match(failResult.errorMessage ?? '', /Domain not verified/);
  } finally {
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;

    if (prevFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = prevFrom;
  }
});

test('Migration 006, firestore.rules, blueprint, and transaction services enforce schema, security, and client/server separation', () => {
  const root = process.cwd();
  const sql = fs.readFileSync(
    path.resolve(root, 'supabase/migrations/006_phase6_stock_notifications.sql'),
    'utf8'
  );
  assert.match(sql, /email_notifications_enabled/);
  assert.match(sql, /notification_email_mode/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.stock_notifications/);
  assert.match(sql, /alert_state/);
  assert.match(sql, /ROW LEVEL SECURITY/);

  const rules = fs.readFileSync(path.resolve(root, 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/stock_notifications\/\{notificationId\}/);
  assert.match(rules, /isValidStockNotification/);
  assert.match(rules, /notification_email_verified/);
  assert.match(rules, /existing\(\)\.status in \['pending', 'failed'\]/);

  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(root, 'firebase-blueprint.json'), 'utf8')
  ) as {entities?: Record<string, unknown>; firestore?: Record<string, unknown>};
  assert.ok(blueprint.entities?.StockNotification);
  assert.ok(blueprint.firestore?.['/stock_notifications/{notificationId}']);

  // Verify no secret keys leak into client code
  const clientFiles = [
    'src/lib/notificationService.ts',
    'src/lib/inventoryService.ts',
    'src/lib/phase3Service.ts',
    'src/pages/SettingsPage.tsx',
  ];
  for (const rel of clientFiles) {
    const content = fs.readFileSync(path.resolve(root, rel), 'utf8');
    assert.doesNotMatch(content, /RESEND_API_KEY/);
    assert.doesNotMatch(content, /VITE_RESEND/);
  }

  // Verify all product stock-changing transactions wire evaluateStockAlertTransition
  const invSvc = fs.readFileSync(path.resolve(root, 'src/lib/inventoryService.ts'), 'utf8');
  const p3Svc = fs.readFileSync(path.resolve(root, 'src/lib/phase3Service.ts'), 'utf8');
  assert.match(invSvc, /evaluateStockAlertTransition/);
  assert.match(invSvc, /triggerStockNotificationsInBackground/);
  assert.match(p3Svc, /evaluateStockAlertTransition/);
  assert.match(p3Svc, /triggerStockNotificationsInBackground/);
});

test('Soft-deleting a stock notification excludes it from dropdown and unread count, preserves delivery log & deduplication, and restores in original position on Undo', () => {
  const sampleAlerts = [
    {
      id: 'alert_3',
      created_at: '2026-12-03T10:03:00.000Z',
      read_at: null,
      deleted_at: null as string | null,
      status: 'skipped',
    },
    {
      id: 'alert_2',
      created_at: '2026-12-03T10:02:00.000Z',
      read_at: null,
      deleted_at: null as string | null,
      status: 'sent',
    },
    {
      id: 'alert_1',
      created_at: '2026-12-03T10:01:00.000Z',
      read_at: '2026-12-03T10:01:30.000Z',
      deleted_at: null as string | null,
      status: 'sent',
    },
  ];

  // Delete middle unread alert_2
  const afterDelete = sampleAlerts.map((n) =>
    n.id === 'alert_2' ? {...n, deleted_at: '2026-12-03T10:05:00.000Z'} : n
  );
  const dropdownAfterDelete = afterDelete.filter((n) => !n.deleted_at);
  const unreadAfterDelete = dropdownAfterDelete.filter((n) => n.read_at === null).length;

  assert.deepEqual(
    dropdownAfterDelete.map((n) => n.id),
    ['alert_3', 'alert_1']
  );
  assert.equal(unreadAfterDelete, 1);
  // Delivery log still preserves all 3 records including soft-deleted alert_2
  assert.equal(afterDelete.length, 3);
  assert.equal(afterDelete[1].read_at, null);

  // Undo restores alert_2 in its original position (index 1)
  const afterUndo = afterDelete.map((n) => (n.id === 'alert_2' ? {...n, deleted_at: null} : n));
  const dropdownAfterUndo = afterUndo.filter((n) => !n.deleted_at);
  const unreadAfterUndo = dropdownAfterUndo.filter((n) => n.read_at === null).length;

  assert.deepEqual(
    dropdownAfterUndo.map((n) => n.id),
    ['alert_3', 'alert_2', 'alert_1']
  );
  assert.equal(unreadAfterUndo, 2);

  // Deleting an alert does not reset product alert_state, so a further low drop (5 -> 3) does not regenerate it
  const furtherDrop = evaluateStockAlertTransition({
    prevStock: 5,
    newStock: 3,
    threshold: 5,
    prevAlertState: 'low',
  });
  assert.equal(furtherDrop.trigger, null);
  assert.equal(furtherDrop.nextAlertState, 'low');

  // Verify migration 007, firestore.rules Action 3, blueprint, AppShell, and InventoryContext contracts
  const root = process.cwd();
  const migration007 = fs.readFileSync(
    path.resolve(root, 'supabase/migrations/007_stock_notifications_soft_delete.sql'),
    'utf8'
  );
  assert.match(migration007, /ADD COLUMN IF NOT EXISTS deleted_at timestamptz/i);
  assert.match(migration007, /WHERE deleted_at IS NULL/i);
  assert.match(migration007, /owner_id = auth\.uid\(\)/);
  assert.match(migration007, /FROM public\.businesses b/);

  const rules = fs.readFileSync(path.resolve(root, 'firestore.rules'), 'utf8');
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['deleted_at', 'updated_at'\]\)/);
  assert.match(rules, /existing\(\)\.owner_id == request\.auth\.uid/);
  assert.match(rules, /isBusinessOwner\(existing\(\)\.business_id\)/);
  assert.match(rules, /match \/stock_notifications\/\{notificationId\}[\s\S]*allow delete: if false;/);

  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(root, 'firebase-blueprint.json'), 'utf8')
  ) as {entities?: {StockNotification?: {properties?: Record<string, unknown>}}};
  assert.ok(blueprint.entities?.StockNotification?.properties?.deleted_at);

  const appShell = fs.readFileSync(path.resolve(root, 'src/components/AppShell.tsx'), 'utf8');
  assert.match(appShell, /aria-label="Delete notification"/);
  assert.match(appShell, /e\.stopPropagation\(\)/);
  assert.match(appShell, /softDeleteStockNotification/);
  assert.match(appShell, /restoreStockNotification/);
  assert.match(appShell, /durationMs:\s*5000/);
  assert.match(appShell, /actionLabel:\s*'Undo'/);

  const invCtx = fs.readFileSync(path.resolve(root, 'src/contexts/InventoryContext.tsx'), 'utf8');
  assert.match(invCtx, /dropdownNotifications/);
  assert.match(invCtx, /!n\.deleted_at/);
});

