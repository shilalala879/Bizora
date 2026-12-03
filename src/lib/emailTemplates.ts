import type {StockNotificationType} from '../types/database.ts';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const istFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

export function formatAlertTimestampIST(isoOrDate: string | Date): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (!Number.isFinite(date.getTime())) return '—';
  return `${istFormatter.format(date)} IST`;
}

function formatQty(value: number): string {
  const rounded = Math.round((value + Number.EPSILON) * 1000) / 1000;
  return rounded.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface StockAlertEmailParams {
  notificationType: StockNotificationType;
  businessName: string;
  productId: string;
  productName: string;
  productCode: string;
  currentStock: number;
  threshold: number;
  unit: string;
  occurredAt: string | Date;
  appBaseUrl: string;
}

function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return 'https://localhost:3000';
}

function buildEmailShell(params: {
  accentHex: string;
  badgeText: string;
  badgeBgHex: string;
  badgeTextHex: string;
  headline: string;
  businessName: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  secondaryUrl?: string;
  secondaryLabel?: string;
}): string {
  const safeBusiness = escapeHtml(params.businessName);
  const safeHeadline = escapeHtml(params.headline);
  const safeBadge = escapeHtml(params.badgeText);
  const safeCtaLabel = escapeHtml(params.ctaLabel);
  const safeCtaUrl = escapeHtml(params.ctaUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeadline} | Bizora</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="height:4px;background-color:${params.accentHex};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:24px 28px 16px 28px;border-bottom:1px solid #e2e8f0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="font-size:20px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;">Bizora</span>
                    <p style="margin:2px 0 0 0;font-size:12px;color:#64748b;">Your Business. Your Intelligence. Your Growth.</p>
                  </td>
                  <td align="right" valign="top">
                    <span style="display:inline-block;padding:5px 10px;border-radius:6px;background-color:${params.badgeBgHex};color:${params.badgeTextHex};font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">
                      ${safeBadge}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <p style="margin:0 0 6px 0;font-size:12px;font-weight:600;color:#4f46e5;text-transform:uppercase;letter-spacing:0.04em;">
                ${safeBusiness}
              </p>
              <h1 style="margin:0 0 16px 0;font-size:20px;line-height:1.3;font-weight:700;color:#0f172a;">
                ${safeHeadline}
              </h1>
              ${params.bodyHtml}
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:24px;">
                <tr>
                  <td style="border-radius:8px;background-color:${params.accentHex};">
                    <a href="${safeCtaUrl}" style="display:inline-block;padding:12px 20px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">
                      ${safeCtaLabel}
                    </a>
                  </td>
                  ${
                    params.secondaryUrl && params.secondaryLabel
                      ? `<td style="padding-left:12px;">
                           <a href="${escapeHtml(params.secondaryUrl)}" style="display:inline-block;padding:12px 16px;font-size:13px;font-weight:600;color:#334155;text-decoration:none;border:1px solid #cbd5e1;border-radius:8px;">
                             ${escapeHtml(params.secondaryLabel)}
                           </a>
                         </td>`
                      : ''
                  }
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#64748b;">
              Sent automatically by <strong>Bizora</strong> inventory monitoring for ${safeBusiness}. Manage email notification settings inside Settings &rarr; Email notifications.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildStockAlertEmail(params: StockAlertEmailParams): RenderedEmail {
  const baseUrl = normalizeBaseUrl(params.appBaseUrl);
  const productUrl = `${baseUrl}/products/${encodeURIComponent(params.productId)}`;
  const inventoryUrl = `${baseUrl}/inventory`;
  const formattedTime = formatAlertTimestampIST(params.occurredAt);
  const qtyText = `${formatQty(params.currentStock)} ${params.unit}`;
  const thresholdText = `${formatQty(params.threshold)} ${params.unit}`;

  const safeProduct = escapeHtml(params.productName);
  const safeSku = escapeHtml(params.productCode);
  const safeQty = escapeHtml(qtyText);
  const safeThreshold = escapeHtml(thresholdText);
  const safeTime = escapeHtml(formattedTime);
  const safeBusiness = escapeHtml(params.businessName);

  const metricsTable = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;overflow:hidden;">
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;width:44%;">Business</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#0f172a;">${safeBusiness}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Product</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#0f172a;">${safeProduct}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Product SKU</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-family:monospace;color:#0f172a;">${safeSku}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Current Available Quantity</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:14px;font-family:monospace;font-weight:700;color:${params.notificationType === 'out_of_stock' ? '#dc2626' : '#d97706'};">${safeQty}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Low-Stock Threshold</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-family:monospace;color:#0f172a;">${safeThreshold}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;font-size:12px;color:#64748b;">Stock Update Time</td>
        <td style="padding:10px 14px;font-size:13px;color:#0f172a;">${safeTime}</td>
      </tr>
    </table>`;

  if (params.notificationType === 'out_of_stock') {
    const subject = `Out of Stock Alert – ${params.productName} | Bizora`;
    const bodyHtml = `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Your product <strong>${safeProduct}</strong> is now completely out of stock. Please review your inventory and restock it to avoid interruptions to your business.
      </p>
      ${metricsTable}`;
    const html = buildEmailShell({
      accentHex: '#dc2626',
      badgeText: 'OUT OF STOCK',
      badgeBgHex: '#fee2e2',
      badgeTextHex: '#b91c1c',
      headline: `Out of Stock Alert – ${params.productName}`,
      businessName: params.businessName,
      bodyHtml,
      ctaLabel: 'View Product & Restock',
      ctaUrl: productUrl,
      secondaryUrl: inventoryUrl,
      secondaryLabel: 'Open Inventory',
    });

    const text = [
      `OUT OF STOCK ALERT | Bizora`,
      `Business: ${params.businessName}`,
      ``,
      `Your product ${params.productName} is now completely out of stock. Please review your inventory and restock it to avoid interruptions to your business.`,
      ``,
      `Product: ${params.productName}`,
      `SKU: ${params.productCode}`,
      `Available Stock: ${qtyText}`,
      `Status: OUT OF STOCK`,
      `Low-Stock Threshold: ${thresholdText}`,
      `Updated At: ${formattedTime}`,
      ``,
      `Product Details: ${productUrl}`,
      `Inventory: ${inventoryUrl}`,
    ].join('\n');

    return {subject, html, text};
  }

  const subject = `Low Stock Alert – ${params.productName} | Bizora`;
  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
      <strong>${safeProduct}</strong> has reached or fallen below its configured low-stock threshold. We recommend reviewing your inventory and scheduling a replenishment order soon.
    </p>
    ${metricsTable}`;
  const html = buildEmailShell({
    accentHex: '#d97706',
    badgeText: 'LOW STOCK',
    badgeBgHex: '#fef3c7',
    badgeTextHex: '#b45309',
    headline: `Low Stock Alert – ${params.productName}`,
    businessName: params.businessName,
    bodyHtml,
    ctaLabel: 'Review Inventory',
    ctaUrl: inventoryUrl,
    secondaryUrl: productUrl,
    secondaryLabel: 'View Product',
  });

  const text = [
    `LOW STOCK ALERT | Bizora`,
    `Business: ${params.businessName}`,
    ``,
    `${params.productName} has reached or fallen below its low-stock threshold. Please review or replenish your stock.`,
    ``,
    `Product: ${params.productName}`,
    `SKU: ${params.productCode}`,
    `Current Available Quantity: ${qtyText}`,
    `Low-Stock Threshold: ${thresholdText}`,
    `Updated At: ${formattedTime}`,
    ``,
    `Review Inventory: ${inventoryUrl}`,
    `Product Details: ${productUrl}`,
  ].join('\n');

  return {subject, html, text};
}

export function buildVerificationCodeEmail(params: {
  businessName: string;
  recipientEmail: string;
  code: string;
  expiresMinutes: number;
}): RenderedEmail {
  const safeCode = escapeHtml(params.code);
  const safeEmail = escapeHtml(params.recipientEmail);
  const safeBusiness = escapeHtml(params.businessName);
  const subject = `Verify notification email (${params.code}) | Bizora`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#334155;">
      Enter the verification code below in <strong>Bizora Settings</strong> to verify <strong>${safeEmail}</strong> for automated stock alerts for <strong>${safeBusiness}</strong>:
    </p>
    <div style="margin:18px 0;padding:18px;border-radius:10px;background-color:#f8fafc;border:1px solid #cbd5e1;text-align:center;">
      <span style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:0.22em;color:#0f172a;">${safeCode}</span>
    </div>
    <p style="margin:0;font-size:12px;color:#64748b;">
      This code expires in ${params.expiresMinutes} minutes. If you did not request this, you can safely ignore this email.
    </p>`;
  const html = buildEmailShell({
    accentHex: '#4f46e5',
    badgeText: 'EMAIL VERIFICATION',
    badgeBgHex: '#e0e7ff',
    badgeTextHex: '#3730a3',
    headline: 'Verify Notification Email Address',
    businessName: params.businessName,
    bodyHtml,
    ctaLabel: 'Open Bizora',
    ctaUrl: 'https://bizora.app',
  });
  const text = `Bizora Email Verification\nBusiness: ${params.businessName}\nCode: ${params.code}\nExpires in ${params.expiresMinutes} minutes.`;
  return {subject, html, text};
}

export function buildTestEmail(params: {
  businessName: string;
  recipientEmail: string;
  appBaseUrl: string;
  sentAt: Date;
}): RenderedEmail {
  const baseUrl = normalizeBaseUrl(params.appBaseUrl);
  const settingsUrl = `${baseUrl}/settings`;
  const formattedTime = formatAlertTimestampIST(params.sentAt);
  const safeBusiness = escapeHtml(params.businessName);
  const safeEmail = escapeHtml(params.recipientEmail);
  const safeTime = escapeHtml(formattedTime);
  const subject = `Test Stock Notification Email – ${params.businessName} | Bizora`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#334155;">
      This is a test notification confirming that <strong>Bizora</strong> automated low-stock and out-of-stock alerts can successfully reach <strong>${safeEmail}</strong>.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;overflow:hidden;">
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;width:40%;">Business</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#0f172a;">${safeBusiness}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">Recipient</td>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">${safeEmail}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;background-color:#f8fafc;font-size:12px;color:#64748b;">Sent At</td>
        <td style="padding:10px 14px;font-size:13px;color:#0f172a;">${safeTime}</td>
      </tr>
    </table>`;

  const html = buildEmailShell({
    accentHex: '#4f46e5',
    badgeText: 'TEST EMAIL',
    badgeBgHex: '#dcfce7',
    badgeTextHex: '#15803d',
    headline: 'Bizora Email Notifications Active',
    businessName: params.businessName,
    bodyHtml,
    ctaLabel: 'Open Workspace Settings',
    ctaUrl: settingsUrl,
  });

  const text = [
    `Bizora Test Notification Email`,
    `Business: ${params.businessName}`,
    `Recipient: ${params.recipientEmail}`,
    `Sent At: ${formattedTime}`,
    ``,
    `Automated low-stock and out-of-stock alerts are configured for this address.`,
    `Settings: ${settingsUrl}`,
  ].join('\n');

  return {subject, html, text};
}
