import {doc, serverTimestamp, updateDoc, writeBatch} from 'firebase/firestore';
import {auth, db, handleFirestoreError, OperationType} from './firebase';
import type {StockNotification} from '../types/database';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sign in required before calling notification services.');
  }
  const token = await currentUser.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchNotificationHealth(): Promise<{
  ok: boolean;
  emailConfigured: boolean;
}> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return {ok: false, emailConfigured: false};
    const json = (await res.json()) as {ok?: boolean; emailConfigured?: boolean};
    return {
      ok: Boolean(json.ok),
      emailConfigured: Boolean(json.emailConfigured),
    };
  } catch {
    return {ok: false, emailConfigured: false};
  }
}

export async function getNotificationServiceHealth(): Promise<{
  ok: boolean;
  emailConfigured: boolean;
}> {
  return fetchNotificationHealth();
}

export async function requestCustomEmailVerificationCode(params: {
  businessId: string;
  email: string;
}): Promise<{
  challengeToken: string | null;
  expiresAt: string | null;
  recipientEmail: string | null;
  error: string | null;
}> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/notifications/send-verification', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      challengeToken?: string;
      expiresAt?: string;
      recipientEmail?: string;
      error?: string;
    };
    if (!res.ok || !data.challengeToken) {
      return {
        challengeToken: null,
        expiresAt: null,
        recipientEmail: null,
        error: data.error ?? `Unable to send verification code (HTTP ${res.status}).`,
      };
    }
    return {
      challengeToken: data.challengeToken,
      expiresAt: data.expiresAt ?? null,
      recipientEmail: data.recipientEmail ?? params.email.trim().toLowerCase(),
      error: null,
    };
  } catch (err) {
    return {
      challengeToken: null,
      expiresAt: null,
      recipientEmail: null,
      error: err instanceof Error ? err.message : 'Network error sending verification code.',
    };
  }
}

export async function requestNotificationEmailVerification(params: {
  businessId: string;
  email: string;
}): Promise<{challengeToken: string; expiresAt: string | null; recipientEmail: string}> {
  const result = await requestCustomEmailVerificationCode(params);
  if (result.error || !result.challengeToken) {
    throw new Error(result.error ?? 'Unable to send verification code.');
  }
  return {
    challengeToken: result.challengeToken,
    expiresAt: result.expiresAt,
    recipientEmail: result.recipientEmail ?? params.email.trim().toLowerCase(),
  };
}

export async function confirmCustomEmailVerificationCode(params: {
  businessId: string;
  email: string;
  code: string;
  challengeToken: string;
}): Promise<{verified: boolean; email: string | null; error: string | null}> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/notifications/confirm-verification', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      verified?: boolean;
      email?: string;
      error?: string;
    };
    if (!res.ok || !data.verified) {
      return {
        verified: false,
        email: null,
        error: data.error ?? `Verification failed (HTTP ${res.status}).`,
      };
    }
    return {
      verified: true,
      email: data.email ?? params.email.trim().toLowerCase(),
      error: null,
    };
  } catch (err) {
    return {
      verified: false,
      email: null,
      error: err instanceof Error ? err.message : 'Network error verifying code.',
    };
  }
}

export async function confirmNotificationEmailVerification(params: {
  businessId: string;
  email: string;
  code: string;
  challengeToken: string;
}): Promise<{verified: boolean; email: string}> {
  const result = await confirmCustomEmailVerificationCode(params);
  if (!result.verified || result.error) {
    throw new Error(result.error ?? 'Code verification failed.');
  }
  return {
    verified: true,
    email: result.email ?? params.email.trim().toLowerCase(),
  };
}

export async function sendTestNotificationEmail(params: {
  businessId: string;
}): Promise<{
  recipientEmail: string | null;
  providerMessageId: string | null;
  sentAt: string | null;
  error: string | null;
}> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/notifications/test', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      recipientEmail?: string;
      providerMessageId?: string | null;
      sentAt?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        recipientEmail: null,
        providerMessageId: null,
        sentAt: null,
        error: data.error ?? `Test email failed (HTTP ${res.status}).`,
      };
    }
    return {
      recipientEmail: data.recipientEmail ?? null,
      providerMessageId: data.providerMessageId ?? null,
      sentAt: data.sentAt ?? new Date().toISOString(),
      error: null,
    };
  } catch (err) {
    return {
      recipientEmail: null,
      providerMessageId: null,
      sentAt: null,
      error: err instanceof Error ? err.message : 'Network error sending test email.',
    };
  }
}

export async function sendTestStockNotificationEmail(params: {
  businessId: string;
}): Promise<{
  recipientEmail: string;
  providerMessageId: string | null;
  sentAt: string;
}> {
  const result = await sendTestNotificationEmail(params);
  if (result.error || !result.recipientEmail) {
    throw new Error(result.error ?? 'Test email delivery failed.');
  }
  return {
    recipientEmail: result.recipientEmail,
    providerMessageId: result.providerMessageId,
    sentAt: result.sentAt ?? new Date().toISOString(),
  };
}

export async function dispatchStockNotification(params: {
  businessId: string;
  notificationId: string;
}): Promise<{
  status: string | null;
  recipientEmail: string | null;
  reason: string | null;
  error: string | null;
}> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/notifications/dispatch', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      recipientEmail?: string | null;
      error?: string;
      reason?: string;
    };
    if (!res.ok) {
      return {
        status: null,
        recipientEmail: null,
        reason: null,
        error: data.error ?? `Dispatch failed (HTTP ${res.status}).`,
      };
    }
    return {
      status: data.status ?? null,
      recipientEmail: data.recipientEmail ?? null,
      reason: data.reason ?? null,
      error: data.error ?? null,
    };
  } catch (err) {
    return {
      status: null,
      recipientEmail: null,
      reason: null,
      error: err instanceof Error ? err.message : 'Network error dispatching stock alert.',
    };
  }
}

export async function dispatchStockNotificationEmail(params: {
  businessId: string;
  notificationId: string;
}): Promise<{
  status: string | null;
  recipientEmail: string | null;
  reason: string | null;
  error: string | null;
}> {
  return dispatchStockNotification(params);
}

export function triggerStockNotificationsInBackground(
  businessId: string,
  notificationIds: readonly string[]
): void {
  if (notificationIds.length === 0) return;
  for (const notificationId of notificationIds) {
    void dispatchStockNotification({businessId, notificationId});
  }
}

export async function markStockNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'stock_notifications', notificationId), {
      read_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stock_notifications/${notificationId}`);
  }
}

export async function markAllStockNotificationsRead(
  notifications: readonly StockNotification[]
): Promise<void> {
  const unread = notifications.filter((n) => n.read_at === null);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  for (const item of unread.slice(0, 100)) {
    batch.update(doc(db, 'stock_notifications', item.id), {
      read_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'stock_notifications');
  }
}

export async function softDeleteStockNotification(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'stock_notifications', notificationId), {
      deleted_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stock_notifications/${notificationId}`);
  }
}

export async function restoreStockNotification(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'stock_notifications', notificationId), {
      deleted_at: null,
      updated_at: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stock_notifications/${notificationId}`);
  }
}
