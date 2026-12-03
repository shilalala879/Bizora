import type {
  BusinessSettings,
  StockAlertState,
  StockNotificationType,
} from '../types/database.ts';

const QTY_SCALE = 1000;

function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * QTY_SCALE) / QTY_SCALE;
}

export function classifyStockAlertState(
  currentStock: number,
  lowStockThreshold: number
): StockAlertState {
  const stock = roundQty(currentStock);
  const threshold = Math.max(0, roundQty(lowStockThreshold));
  if (stock <= 0) return 'out';
  if (threshold > 0 && stock <= threshold) return 'low';
  return 'ok';
}

export function getStockStatusBadgeLabel(
  state: StockAlertState
): 'IN STOCK' | 'LOW STOCK' | 'OUT OF STOCK' {
  if (state === 'out') return 'OUT OF STOCK';
  if (state === 'low') return 'LOW STOCK';
  return 'IN STOCK';
}

export interface StockAlertTransitionInput {
  prevStock: number;
  newStock: number;
  threshold: number;
  prevAlertState?: StockAlertState | null;
}

export interface StockAlertTransitionResult {
  prevAlertState: StockAlertState;
  nextAlertState: StockAlertState;
  trigger: StockNotificationType | null;
}

/**
 * State-transition engine preventing duplicate low-stock / out-of-stock emails:
 * - ok -> low: triggers 'low_stock'
 * - low -> low: no duplicate email (trigger: null)
 * - (ok | low) -> out: triggers 'out_of_stock'
 * - out -> out: no duplicate email (trigger: null)
 * - (low | out) -> ok: resets alert state to 'ok' (trigger: null)
 * - out -> low (partial restock while still <= threshold): moves to 'low' without re-alerting
 */
export function evaluateStockAlertTransition(
  input: StockAlertTransitionInput
): StockAlertTransitionResult {
  const threshold = Math.max(0, roundQty(input.threshold));
  const prevState: StockAlertState =
    input.prevAlertState === 'ok' ||
    input.prevAlertState === 'low' ||
    input.prevAlertState === 'out'
      ? input.prevAlertState
      : classifyStockAlertState(input.prevStock, threshold);

  const nextState = classifyStockAlertState(input.newStock, threshold);

  let trigger: StockNotificationType | null = null;

  if (nextState === 'out' && prevState !== 'out') {
    trigger = 'out_of_stock';
  } else if (nextState === 'low' && prevState === 'ok') {
    trigger = 'low_stock';
  }

  return {
    prevAlertState: prevState,
    nextAlertState: nextState,
    trigger,
  };
}

export function isBasicValidEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const trimmed = email.trim();
  if (trimmed.length < 3 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export interface NotificationDispatchDecision {
  shouldSend: boolean;
  recipientEmail: string | null;
  skipReason: string | null;
}

export function evaluateNotificationDispatchPolicy(params: {
  settings: Partial<
    Pick<
      BusinessSettings,
      | 'email_notifications_enabled'
      | 'notification_email_mode'
      | 'notification_email'
      | 'notification_email_verified'
      | 'notify_low_stock'
      | 'notify_out_of_stock'
    >
  > | null;
  ownerEmail: string | null | undefined;
  ownerEmailVerified: boolean;
  notificationType: StockNotificationType;
}): NotificationDispatchDecision {
  const s = params.settings;
  if (!s || !s.email_notifications_enabled) {
    return {
      shouldSend: false,
      recipientEmail: null,
      skipReason: 'Email notifications are disabled for this business.',
    };
  }

  if (params.notificationType === 'low_stock' && s.notify_low_stock === false) {
    return {
      shouldSend: false,
      recipientEmail: null,
      skipReason: 'Low-stock email alerts are disabled for this business.',
    };
  }

  if (params.notificationType === 'out_of_stock' && s.notify_out_of_stock === false) {
    return {
      shouldSend: false,
      recipientEmail: null,
      skipReason: 'Out-of-stock email alerts are disabled for this business.',
    };
  }

  const mode = s.notification_email_mode === 'custom' ? 'custom' : 'owner';
  if (mode === 'custom') {
    const customEmail = s.notification_email?.trim().toLowerCase() ?? '';
    if (!isBasicValidEmail(customEmail)) {
      return {
        shouldSend: false,
        recipientEmail: null,
        skipReason: 'Custom notification email is missing or invalid.',
      };
    }
    if (!s.notification_email_verified) {
      return {
        shouldSend: false,
        recipientEmail: customEmail,
        skipReason: 'Custom notification email has not been verified yet.',
      };
    }
    return {
      shouldSend: true,
      recipientEmail: customEmail,
      skipReason: null,
    };
  }

  const ownerEmail = params.ownerEmail?.trim().toLowerCase() ?? '';
  if (!isBasicValidEmail(ownerEmail) || !params.ownerEmailVerified) {
    return {
      shouldSend: false,
      recipientEmail: ownerEmail || null,
      skipReason: 'Owner account email is missing or unverified.',
    };
  }

  return {
    shouldSend: true,
    recipientEmail: ownerEmail,
    skipReason: null,
  };
}
