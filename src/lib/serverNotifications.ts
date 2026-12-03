import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  buildStockAlertEmail,
  buildTestEmail,
  buildVerificationCodeEmail,
} from './emailTemplates.ts';
import {
  evaluateNotificationDispatchPolicy,
  isBasicValidEmail,
} from './stockAlertMath.ts';
import type {StockNotificationType} from '../types/database.ts';

export interface FirebaseProjectConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

let cachedConfig: FirebaseProjectConfig | null = null;

export function getFirebaseProjectConfig(): FirebaseProjectConfig {
  if (cachedConfig) return cachedConfig;
  const raw = fs.readFileSync(
    new URL('../../firebase-applet-config.json', import.meta.url),
    'utf8'
  );
  const parsed = JSON.parse(raw) as Partial<FirebaseProjectConfig>;
  if (!parsed.projectId || !parsed.firestoreDatabaseId) {
    throw new Error('Missing projectId or firestoreDatabaseId in firebase-applet-config.json');
  }
  cachedConfig = {
    projectId: parsed.projectId,
    firestoreDatabaseId: parsed.firestoreDatabaseId,
  };
  return cachedConfig;
}

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env.NOTIFICATION_SIGNING_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SIGNING_SECRET;
}

export interface VerifiedFirebaseCaller {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  idToken: string;
}

let cachedCerts: {certs: Record<string, string>; expiresAt: number} | null = null;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }

  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    {signal: AbortSignal.timeout(8000)}
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${res.status}).`);
  }
  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 300;
  const certs = (await res.json()) as Record<string, string>;
  cachedCerts = {
    certs,
    expiresAt: now + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const json = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(json) as T;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId = getFirebaseProjectConfig().projectId
): Promise<VerifiedFirebaseCaller> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authentication token format.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{alg?: string; kid?: string}>(headerB64);
  const payload = decodeBase64UrlJson<{
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported authentication token algorithm.');
  }

  const certs = await fetchGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Authentication signing certificate not found.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigBuffer = Buffer.from(signatureB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (!verifier.verify(cert, sigBuffer)) {
    throw new Error('Invalid authentication token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error('Authentication token issuer mismatch.');
  }
  if (payload.aud !== expectedProjectId) {
    throw new Error('Authentication token audience mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Authentication token subject missing.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Authentication token issued-at time is invalid.');
  }
  if (payload.email_verified !== true) {
    throw new Error('Your account email must be verified to perform this action.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: payload.email_verified === true,
    idToken,
  };
}

// ----------------------------------------------------------------------------
// Firestore REST v1 helpers (uses verified caller Bearer token -> honors rules)
// ----------------------------------------------------------------------------
export type FirestoreScalarOrMap =
  | string
  | number
  | boolean
  | null
  | {[key: string]: FirestoreScalarOrMap};

type FirestoreRestValue =
  | {stringValue: string}
  | {integerValue: string}
  | {doubleValue: number}
  | {booleanValue: boolean}
  | {nullValue: null}
  | {timestampValue: string}
  | {mapValue: {fields: Record<string, FirestoreRestValue>}};

export function fromFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('mapValue' in val) {
    const fields =
      (val.mapValue as {fields?: Record<string, Record<string, unknown>>} | undefined)?.fields ??
      {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  if ('arrayValue' in val) {
    const values =
      (val.arrayValue as {values?: Record<string, unknown>[]} | undefined)?.values ?? [];
    return values.map((v) => fromFirestoreValue(v));
  }
  return undefined;
}

export function decodeFirestoreDocument(
  docJson: {fields?: Record<string, Record<string, unknown>>} | null
): Record<string, unknown> | null {
  if (!docJson?.fields) return null;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(docJson.fields)) {
    out[key] = fromFirestoreValue(val);
  }
  return out;
}

export function toFirestoreValue(value: FirestoreScalarOrMap): FirestoreRestValue {
  if (value === null) return {nullValue: null};
  if (typeof value === 'boolean') return {booleanValue: value};
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return {integerValue: String(value)};
    return {doubleValue: value};
  }
  if (typeof value === 'string') return {stringValue: value};
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return {mapValue: {fields}};
}

export function buildFirestoreCommitPayload(params: {
  projectId: string;
  firestoreDatabaseId: string;
  collectionName: string;
  docId: string;
  fields: Record<string, FirestoreScalarOrMap>;
  serverTimeFields: string[];
}): {
  writes: Array<{
    update: {name: string; fields: Record<string, FirestoreRestValue>};
    updateMask: {fieldPaths: string[]};
    updateTransforms: Array<{fieldPath: string; setToServerValue: 'REQUEST_TIME'}>;
  }>;
} {
  const docName = `projects/${params.projectId}/databases/${params.firestoreDatabaseId}/documents/${params.collectionName}/${params.docId}`;
  const encodedFields: Record<string, FirestoreRestValue> = {};
  const fieldPaths: string[] = [];

  for (const [key, val] of Object.entries(params.fields)) {
    encodedFields[key] = toFirestoreValue(val);
    fieldPaths.push(key);
  }

  return {
    writes: [
      {
        update: {
          name: docName,
          fields: encodedFields,
        },
        updateMask: {
          fieldPaths,
        },
        updateTransforms: params.serverTimeFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        })),
      },
    ],
  };
}

export async function getFirestoreDocAsUser(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<Record<string, unknown> | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(docId)) {
    throw new Error('Invalid document identifier.');
  }
  const {projectId, firestoreDatabaseId} = getFirebaseProjectConfig();
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents/${collectionName}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    headers: {Authorization: `Bearer ${idToken}`},
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Firestore read failed (${collectionName}/${docId}): HTTP ${res.status} ${errText.slice(0, 180)}`
    );
  }
  const json = (await res.json()) as {fields?: Record<string, Record<string, unknown>>};
  return decodeFirestoreDocument(json);
}

export async function commitFirestoreUpdateAsUser(params: {
  collectionName: string;
  docId: string;
  fields: Record<string, FirestoreScalarOrMap>;
  serverTimeFields: string[];
  idToken: string;
}): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(params.docId)) {
    throw new Error('Invalid document identifier.');
  }
  const {projectId, firestoreDatabaseId} = getFirebaseProjectConfig();
  const payload = buildFirestoreCommitPayload({
    projectId,
    firestoreDatabaseId,
    collectionName: params.collectionName,
    docId: params.docId,
    fields: params.fields,
    serverTimeFields: params.serverTimeFields,
  });

  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:commit`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Firestore update failed (${params.collectionName}/${params.docId}): HTTP ${res.status} ${errText.slice(0, 240)}`
    );
  }
}

// ----------------------------------------------------------------------------
// Resend Provider Integration (server-only RESEND_API_KEY)
// ----------------------------------------------------------------------------
export interface EmailSendResult {
  ok: boolean;
  providerMessageId: string | null;
  errorMessage: string | null;
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function resolveEmailFromAddress(): string {
  const configured = process.env.EMAIL_FROM?.trim();
  return configured || 'Bizora <onboarding@resend.dev>';
}

export async function sendEmailViaResend(
  params: {
    to: string;
    subject: string;
    html: string;
    text: string;
    idempotencyKey?: string;
  },
  fetchImpl: typeof fetch = fetch
): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      providerMessageId: null,
      errorMessage:
        'Email provider not configured: missing RESEND_API_KEY in server environment secrets.',
    };
  }

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
    if (params.idempotencyKey) {
      headers['Idempotency-Key'] = params.idempotencyKey.slice(0, 128);
    }

    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: resolveEmailFromAddress(),
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        providerMessageId: null,
        errorMessage: data?.message
          ? `Resend error (${res.status}): ${data.message}`
          : `Resend request failed with HTTP ${res.status}.`,
      };
    }

    return {
      ok: true,
      providerMessageId: typeof data.id === 'string' ? data.id : null,
      errorMessage: null,
    };
  } catch (err) {
    return {
      ok: false,
      providerMessageId: null,
      errorMessage:
        err instanceof Error ? err.message : 'Failed to connect to email provider.',
    };
  }
}

// ----------------------------------------------------------------------------
// HMAC-Signed 6-Digit Verification Challenge (stateless & restart-safe with secret)
// ----------------------------------------------------------------------------
interface VerificationChallengeClaims {
  uid: string;
  businessId: string;
  email: string;
  codeHash: string;
  exp: number;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function signHmac(data: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(data, 'utf8')
    .digest('base64url');
}

export function createEmailVerificationChallenge(params: {
  uid: string;
  businessId: string;
  email: string;
  ttlMs?: number;
}): {code: string; challengeToken: string; expiresAt: string} {
  const normalizedEmail = params.email.trim().toLowerCase();
  const code = String(crypto.randomInt(100000, 1000000));
  const exp = Date.now() + (params.ttlMs ?? 15 * 60 * 1000);

  const claims: VerificationChallengeClaims = {
    uid: params.uid,
    businessId: params.businessId,
    email: normalizedEmail,
    codeHash: sha256Hex(`${params.uid}:${params.businessId}:${normalizedEmail}:${code}`),
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = signHmac(payloadB64);

  return {
    code,
    challengeToken: `${payloadB64}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyEmailChallengeResponse(params: {
  challengeToken: string;
  uid: string;
  businessId: string;
  email: string;
  code: string;
  nowMs?: number;
}): {valid: boolean; error?: string} {
  const parts = params.challengeToken.split('.');
  if (parts.length !== 2) {
    return {valid: false, error: 'Invalid verification challenge token.'};
  }
  const [payloadB64, providedSig] = parts;
  const expectedSig = signHmac(payloadB64);

  const sigA = Buffer.from(providedSig, 'utf8');
  const sigB = Buffer.from(expectedSig, 'utf8');
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    return {valid: false, error: 'Verification challenge signature is invalid.'};
  }

  let claims: VerificationChallengeClaims;
  try {
    claims = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as VerificationChallengeClaims;
  } catch {
    return {valid: false, error: 'Verification challenge could not be decoded.'};
  }

  const now = params.nowMs ?? Date.now();
  if (claims.exp < now) {
    return {valid: false, error: 'Verification code has expired. Please request a new code.'};
  }

  const normalizedEmail = params.email.trim().toLowerCase();
  if (
    claims.uid !== params.uid ||
    claims.businessId !== params.businessId ||
    claims.email !== normalizedEmail
  ) {
    return {valid: false, error: 'Verification code does not match this email or business.'};
  }

  const cleanCode = params.code.trim();
  const submittedHash = sha256Hex(
    `${params.uid}:${params.businessId}:${normalizedEmail}:${cleanCode}`
  );
  const hashA = Buffer.from(submittedHash, 'hex');
  const hashB = Buffer.from(claims.codeHash, 'hex');
  if (hashA.length !== hashB.length || !crypto.timingSafeEqual(hashA, hashB)) {
    return {valid: false, error: 'Incorrect 6-digit verification code.'};
  }

  return {valid: true};
}

// ----------------------------------------------------------------------------
// Orchestrated Notification Actions (called from Express routes)
// ----------------------------------------------------------------------------
export function resolveAppBaseUrl(reqOriginHeader: string | undefined): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured;
  }
  if (reqOriginHeader && /^https?:\/\//i.test(reqOriginHeader)) {
    return reqOriginHeader;
  }
  return 'http://localhost:3000';
}

export async function handleSendVerificationCode(params: {
  caller: VerifiedFirebaseCaller;
  businessId: string;
  email: string;
}): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (!isBasicValidEmail(normalizedEmail)) {
    return {status: 400, body: {error: 'Enter a valid email address.'}};
  }

  const biz = await getFirestoreDocAsUser('businesses', params.businessId, params.caller.idToken);
  if (!biz || biz.owner_id !== params.caller.uid) {
    return {status: 403, body: {error: 'Business not found or access denied.'}};
  }
  if (biz.archived_at !== null) {
    return {status: 400, body: {error: 'Cannot configure alerts on an archived business.'}};
  }

  const challenge = createEmailVerificationChallenge({
    uid: params.caller.uid,
    businessId: params.businessId,
    email: normalizedEmail,
  });

  const emailContent = buildVerificationCodeEmail({
    businessName: typeof biz.name === 'string' ? biz.name : 'Your Business',
    recipientEmail: normalizedEmail,
    code: challenge.code,
    expiresMinutes: 15,
  });

  const sendResult = await sendEmailViaResend({
    to: normalizedEmail,
    subject: emailContent.subject,
    html: emailContent.html,
    text: emailContent.text,
  });

  if (!sendResult.ok) {
    return {
      status: isEmailProviderConfigured() ? 502 : 503,
      body: {error: sendResult.errorMessage ?? 'Unable to send verification email.'},
    };
  }

  return {
    status: 200,
    body: {
      challengeToken: challenge.challengeToken,
      expiresAt: challenge.expiresAt,
      recipientEmail: normalizedEmail,
      providerMessageId: sendResult.providerMessageId,
    },
  };
}

export async function handleConfirmVerificationCode(params: {
  caller: VerifiedFirebaseCaller;
  businessId: string;
  email: string;
  code: string;
  challengeToken: string;
}): Promise<{status: number; body: Record<string, unknown>}> {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (!isBasicValidEmail(normalizedEmail)) {
    return {status: 400, body: {error: 'Invalid email address.'}};
  }

  const check = verifyEmailChallengeResponse({
    challengeToken: params.challengeToken,
    uid: params.caller.uid,
    businessId: params.businessId,
    email: normalizedEmail,
    code: params.code,
  });

  if (!check.valid) {
    return {status: 400, body: {error: check.error ?? 'Verification failed.'}};
  }

  const biz = await getFirestoreDocAsUser('businesses', params.businessId, params.caller.idToken);
  if (!biz || biz.owner_id !== params.caller.uid) {
    return {status: 403, body: {error: 'Business not found or access denied.'}};
  }

  await commitFirestoreUpdateAsUser({
    collectionName: 'business_settings',
    docId: params.businessId,
    fields: {
      notification_email_mode: 'custom',
      notification_email: normalizedEmail,
      notification_email_verified: true,
    },
    serverTimeFields: ['updated_at'],
    idToken: params.caller.idToken,
  });

  return {
    status: 200,
    body: {
      verified: true,
      email: normalizedEmail,
    },
  };
}

export async function handleSendTestNotification(params: {
  caller: VerifiedFirebaseCaller;
  businessId: string;
  appBaseUrl: string;
}): Promise<{status: number; body: Record<string, unknown>}> {
  const [biz, settings] = await Promise.all([
    getFirestoreDocAsUser('businesses', params.businessId, params.caller.idToken),
    getFirestoreDocAsUser('business_settings', params.businessId, params.caller.idToken),
  ]);

  if (!biz || biz.owner_id !== params.caller.uid) {
    return {status: 403, body: {error: 'Business not found or access denied.'}};
  }
  if (!settings || settings.owner_id !== params.caller.uid) {
    return {status: 404, body: {error: 'Business settings not found.'}};
  }

  const mode = settings.notification_email_mode === 'custom' ? 'custom' : 'owner';
  let recipientEmail: string | null = null;

  if (mode === 'custom') {
    const candidate =
      typeof settings.notification_email === 'string'
        ? settings.notification_email.trim().toLowerCase()
        : '';
    if (!isBasicValidEmail(candidate)) {
      return {status: 400, body: {error: 'Enter and save a valid custom email address first.'}};
    }
    if (settings.notification_email_verified !== true) {
      return {
        status: 400,
        body: {error: 'Verify your custom notification email address before sending a test email.'},
      };
    }
    recipientEmail = candidate;
  } else {
    recipientEmail = params.caller.email?.trim().toLowerCase() ?? null;
    if (!isBasicValidEmail(recipientEmail)) {
      return {status: 400, body: {error: 'Owner account email is missing or invalid.'}};
    }
  }

  const now = new Date();
  const rendered = buildTestEmail({
    businessName: typeof biz.name === 'string' ? biz.name : 'Bizora Business',
    recipientEmail: recipientEmail!,
    appBaseUrl: params.appBaseUrl,
    sentAt: now,
  });

  const sendResult = await sendEmailViaResend({
    to: recipientEmail!,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
  });

  if (!sendResult.ok) {
    return {
      status: isEmailProviderConfigured() ? 502 : 503,
      body: {error: sendResult.errorMessage ?? 'Failed to deliver test email.'},
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      recipientEmail,
      providerMessageId: sendResult.providerMessageId,
      sentAt: now.toISOString(),
    },
  };
}

export async function handleDispatchStockNotification(params: {
  caller: VerifiedFirebaseCaller;
  businessId: string;
  notificationId: string;
  appBaseUrl: string;
}): Promise<{status: number; body: Record<string, unknown>}> {
  const [notif, biz, settings] = await Promise.all([
    getFirestoreDocAsUser('stock_notifications', params.notificationId, params.caller.idToken),
    getFirestoreDocAsUser('businesses', params.businessId, params.caller.idToken),
    getFirestoreDocAsUser('business_settings', params.businessId, params.caller.idToken),
  ]);

  if (!biz || biz.owner_id !== params.caller.uid) {
    return {status: 403, body: {error: 'Business not found or access denied.'}};
  }
  if (!notif || notif.owner_id !== params.caller.uid || notif.business_id !== params.businessId) {
    return {status: 404, body: {error: 'Stock notification record not found.'}};
  }

  if (notif.status === 'sent') {
    return {
      status: 200,
      body: {
        status: 'sent',
        alreadySent: true,
        recipientEmail: notif.recipient_email ?? null,
      },
    };
  }

  const productId = typeof notif.product_id === 'string' ? notif.product_id : '';
  const product = productId
    ? await getFirestoreDocAsUser('products', productId, params.caller.idToken)
    : null;

  if (!product || product.business_id !== params.businessId || product.owner_id !== params.caller.uid) {
    return {status: 404, body: {error: 'Referenced product not found for this business.'}};
  }

  const notificationType: StockNotificationType =
    notif.notification_type === 'out_of_stock' ? 'out_of_stock' : 'low_stock';

  const policy = evaluateNotificationDispatchPolicy({
    settings: settings as Record<string, unknown> | null,
    ownerEmail: params.caller.email,
    ownerEmailVerified: params.caller.emailVerified,
    notificationType,
  });

  if (!policy.shouldSend || !policy.recipientEmail) {
    await commitFirestoreUpdateAsUser({
      collectionName: 'stock_notifications',
      docId: params.notificationId,
      fields: {
        status: 'skipped',
        recipient_email: policy.recipientEmail,
        sent_at: null,
        error_message: policy.skipReason ? policy.skipReason.slice(0, 500) : null,
      },
      serverTimeFields: ['updated_at'],
      idToken: params.caller.idToken,
    });

    return {
      status: 200,
      body: {
        status: 'skipped',
        reason: policy.skipReason,
      },
    };
  }

  const rendered = buildStockAlertEmail({
    notificationType,
    businessName: typeof biz.name === 'string' ? biz.name : 'Your Business',
    productId,
    productName:
      typeof product.name === 'string'
        ? product.name
        : typeof notif.product_name === 'string'
          ? notif.product_name
          : 'Product',
    productCode:
      typeof product.product_code === 'string'
        ? product.product_code
        : typeof notif.product_code === 'string'
          ? notif.product_code
          : 'SKU',
    currentStock:
      typeof notif.current_stock === 'number'
        ? notif.current_stock
        : typeof product.current_stock === 'number'
          ? product.current_stock
          : 0,
    threshold:
      typeof notif.threshold === 'number'
        ? notif.threshold
        : typeof product.low_stock_threshold === 'number'
          ? product.low_stock_threshold
          : 0,
    unit:
      typeof product.unit === 'string'
        ? product.unit
        : typeof notif.unit === 'string'
          ? notif.unit
          : 'pcs',
    occurredAt: typeof notif.created_at === 'string' ? notif.created_at : new Date(),
    appBaseUrl: params.appBaseUrl,
  });

  const sendResult = await sendEmailViaResend({
    to: policy.recipientEmail,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    idempotencyKey: `bizora-alert-${params.notificationId}`,
  });

  if (sendResult.ok) {
    await commitFirestoreUpdateAsUser({
      collectionName: 'stock_notifications',
      docId: params.notificationId,
      fields: {
        status: 'sent',
        recipient_email: policy.recipientEmail,
        error_message: null,
      },
      serverTimeFields: ['sent_at', 'updated_at'],
      idToken: params.caller.idToken,
    });

    return {
      status: 200,
      body: {
        status: 'sent',
        recipientEmail: policy.recipientEmail,
        providerMessageId: sendResult.providerMessageId,
      },
    };
  }

  const errMsg = (sendResult.errorMessage ?? 'Email delivery failed.').slice(0, 500);
  await commitFirestoreUpdateAsUser({
    collectionName: 'stock_notifications',
    docId: params.notificationId,
    fields: {
      status: 'failed',
      recipient_email: policy.recipientEmail,
      sent_at: null,
      error_message: errMsg,
    },
    serverTimeFields: ['updated_at'],
    idToken: params.caller.idToken,
  });

  return {
    status: 200,
    body: {
      status: 'failed',
      recipientEmail: policy.recipientEmail,
      error: errMsg,
    },
  };
}
