import {GoogleGenAI, type Content} from '@google/genai';
import type {Response as ExpressResponse} from 'express';
import {
  buildBusinessOverviewSnapshot,
  buildExpenseSummarySnapshot,
  buildInventorySummarySnapshot,
  buildSalesSummarySnapshot,
  buildSuggestedFollowUps,
  detectPeriodFromPrompt,
  formatBizoraContextForPrompt,
  resolveComparisonPeriods,
  resolveIntelligenceModulesForPrompt,
  sanitizeUserErrorMessage,
  type BizoraContextSnapshot,
  type IntelligenceErrorInfo,
  type IntelligenceModuleKey,
  type IntelligencePeriod,
} from './intelligenceMath.ts';
import {
  decodeFirestoreDocument,
  getFirebaseProjectConfig,
  getFirestoreDocAsUser,
  type VerifiedFirebaseCaller,
} from './serverNotifications.ts';
import type {
  Business,
  BusinessSettings,
  BusinessType,
  Category,
  CategoryType,
  DiscountType,
  EnabledModules,
  Expense,
  ExpensePaymentStatus,
  InventoryMovement,
  MovementType,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Product,
  Purchase,
  PurchaseReturn,
  PurchaseStatus,
  SalaryRecord,
  SalaryStatus,
  Sale,
  SaleItem,
  SaleReturn,
  SaleReturnItem,
  SaleStatus,
  TaxMode,
} from '../types/database.ts';

export const BIZORA_GEMINI_MODEL = 'gemini-4-hydrogen';
export const MAX_GEMINI_ATTEMPTS = 3;
export const DEFAULT_BACKOFF_BASE_MS = 800;
export const GEMINI_ATTEMPT_TIMEOUT_MS = 35_000;

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

const PAID_ONLY_GEMINI_MODELS = new Set([
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
]);

const NON_TEXT_MODEL_PATTERNS = [
  /-image$/,
  /-tts$/,
  /-live/,
  /-transcribe/,
  /^gemini-omni-/,
  /^genie-/,
  /^lyria-/,
  /^gemini-embedding/,
  /^gemini-decision/,
];

export interface GeminiClientLike {
  models: {
    get: (params: {
      model: string;
      config?: {abortSignal?: AbortSignal; httpOptions?: {timeout?: number}};
    }) => Promise<{name?: string; supportedActions?: string[]}>;
    generateContentStream: (params: {
      model: string;
      contents: Content[];
      config?: {
        systemInstruction?: string;
        abortSignal?: AbortSignal;
        httpOptions?: {timeout?: number};
      };
    }) => Promise<AsyncIterable<{text?: string}>>;
  };
}

export interface GeminiModelConfig {
  primaryModel: string;
  fallbackModel: string | null;
  fallbackCompatible: boolean;
  fallbackIncompatibilityReason: string | null;
  configError: string | null;
}

export function normalizeModelName(raw: string | undefined | null): string {
  return (raw ?? '').trim().replace(/^models\//i, '');
}

export function isDeprecatedModel(model: string): boolean {
  const normalized = normalizeModelName(model).toLowerCase();
  return DEPRECATED_GEMINI_MODELS.has(normalized);
}

export function isTextCompatibleModel(model: string): boolean {
  const normalized = normalizeModelName(model).toLowerCase();
  if (!normalized || isDeprecatedModel(normalized)) return false;
  return !NON_TEXT_MODEL_PATTERNS.some((re) => re.test(normalized));
}

export function areGeminiModelsCompatible(
  primaryModel: string,
  fallbackModel: string
): {compatible: boolean; reason: string | null} {
  const primary = normalizeModelName(primaryModel);
  const fallback = normalizeModelName(fallbackModel);

  if (!fallback) {
    return {compatible: false, reason: null};
  }
  if (primary.toLowerCase() === fallback.toLowerCase()) {
    return {compatible: false, reason: 'Fallback model matches the primary model.'};
  }
  if (isDeprecatedModel(fallback)) {
    return {compatible: false, reason: `Deprecated model "${fallback}" cannot be used as fallback.`};
  }
  if (!isTextCompatibleModel(fallback)) {
    return {
      compatible: false,
      reason: `Fallback model "${fallback}" does not match text chat capabilities.`,
    };
  }
  // Never silently switch a free-tier configuration into a paid-only model tier
  if (
    !PAID_ONLY_GEMINI_MODELS.has(primary.toLowerCase()) &&
    PAID_ONLY_GEMINI_MODELS.has(fallback.toLowerCase())
  ) {
    return {
      compatible: false,
      reason: `Fallback model "${fallback}" requires a paid API key tier that differs from "${primary}".`,
    };
  }
  return {compatible: true, reason: null};
}

export function resolveGeminiModelConfig(
  env: Record<string, string | undefined> = process.env
): GeminiModelConfig {
  const configuredPrimary = normalizeModelName(env.GEMINI_MODEL);
  const primaryModel = configuredPrimary || BIZORA_GEMINI_MODEL;

  let configError: string | null = null;
  if (isDeprecatedModel(primaryModel) || !isTextCompatibleModel(primaryModel)) {
    configError = `Configured model "${primaryModel}" is not a supported active text model.`;
  }

  const rawFallback = normalizeModelName(env.GEMINI_FALLBACK_MODEL);
  if (!rawFallback) {
    return {
      primaryModel,
      fallbackModel: null,
      fallbackCompatible: false,
      fallbackIncompatibilityReason: null,
      configError,
    };
  }

  const compat = areGeminiModelsCompatible(primaryModel, rawFallback);
  return {
    primaryModel,
    fallbackModel: rawFallback,
    fallbackCompatible: compat.compatible,
    fallbackIncompatibilityReason: compat.reason,
    configError,
  };
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function redactSensitiveText(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
}

export function logIntelligenceEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  details?: Record<string, unknown>
): void {
  const safeDetails: Record<string, unknown> = {};
  if (details) {
    for (const [k, v] of Object.entries(details)) {
      if (typeof v === 'string') {
        safeDetails[k] = redactSensitiveText(v).slice(0, 300);
      } else {
        safeDetails[k] = v;
      }
    }
  }
  const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
  fn(`[Bizora Intelligence] ${event}`, safeDetails);
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Bizora Intelligence requires a server Gemini API key. Add GEMINI_API_KEY in the Settings > Secrets panel and restart the server.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ModelAvailabilityResult {
  model: string;
  available: boolean;
  checkedAt: string;
  transientCheckFailure?: boolean;
  errorInfo?: IntelligenceErrorInfo;
}

const MODEL_AVAILABILITY_TTL_MS = 60_000;
const modelAvailabilityCache = new Map<
  string,
  {expiresAt: number; result: ModelAvailabilityResult}
>();

export function clearModelAvailabilityCache(): void {
  modelAvailabilityCache.clear();
}

export async function checkGeminiModelAvailability(params: {
  client: GeminiClientLike;
  model: string;
  bypassCache?: boolean;
}): Promise<ModelAvailabilityResult> {
  const model = normalizeModelName(params.model);
  const nowMs = Date.now();
  if (!params.bypassCache) {
    const cached = modelAvailabilityCache.get(model);
    if (cached && cached.expiresAt > nowMs) {
      return cached.result;
    }
  }

  try {
    const meta = await params.client.models.get({model});
    const actions = Array.isArray(meta?.supportedActions) ? meta.supportedActions : [];
    const supportsTextGen =
      actions.length === 0 ||
      actions.some((a) => /generateContent|streamGenerateContent/i.test(a));

    const result: ModelAvailabilityResult = supportsTextGen
      ? {
          model,
          available: true,
          checkedAt: new Date(nowMs).toISOString(),
        }
      : {
          model,
          available: false,
          checkedAt: new Date(nowMs).toISOString(),
          errorInfo: {
            code: 'model_unavailable',
            statusCode: 404,
            retryable: false,
            userMessage: 'The configured AI model does not support conversational text responses.',
          },
        };

    modelAvailabilityCache.set(model, {
      expiresAt: nowMs + MODEL_AVAILABILITY_TTL_MS,
      result,
    });
    return result;
  } catch (err) {
    const info = classifyGeminiError(err);
    // Auth/permission/404 are definitive; transient 503/429/500/network shouldn't permanently cache unavailable
    const definitiveFailure =
      info.code === 'unauthorized' ||
      info.code === 'permission_denied' ||
      info.code === 'model_unavailable';

    const result: ModelAvailabilityResult = {
      model,
      available: !definitiveFailure,
      transientCheckFailure: !definitiveFailure,
      checkedAt: new Date(nowMs).toISOString(),
      errorInfo: info,
    };

    if (definitiveFailure) {
      modelAvailabilityCache.set(model, {
        expiresAt: nowMs + 15_000,
        result,
      });
    }

    logIntelligenceEvent('warn', 'Model availability pre-check reported an issue', {
      model,
      code: info.code,
      statusCode: info.statusCode,
      definitiveFailure,
    });

    return result;
  }
}

export async function getCachedModelHealth(): Promise<{
  configured: boolean;
  primaryModel: string;
  primaryAvailable: boolean | null;
  fallbackModel: string | null;
  fallbackCompatible: boolean;
  statusCode?: number;
}> {
  const modelConfig = resolveGeminiModelConfig();
  if (!isGeminiConfigured()) {
    return {
      configured: false,
      primaryModel: modelConfig.primaryModel,
      primaryAvailable: null,
      fallbackModel: modelConfig.fallbackModel,
      fallbackCompatible: modelConfig.fallbackCompatible,
    };
  }
  const client = createGeminiClient() as unknown as GeminiClientLike;
  const check = await checkGeminiModelAvailability({
    client,
    model: modelConfig.primaryModel,
  });
  return {
    configured: true,
    primaryModel: modelConfig.primaryModel,
    primaryAvailable: check.transientCheckFailure ? null : check.available,
    fallbackModel: modelConfig.fallbackModel,
    fallbackCompatible: modelConfig.fallbackCompatible,
    ...(check.errorInfo ? {statusCode: check.errorInfo.statusCode} : {}),
  };
}

export interface StartupGeminiVerification {
  status: 'unconfigured' | 'pending' | 'verified' | 'failed';
  verified: boolean;
  modelUsed: string;
  fallbackUsed: boolean;
  attemptsMade: number;
  statusCode?: number;
  errorCode?: string;
  errorMessage?: string;
  latencyMs?: number;
  checkedAt?: string;
}

let startupVerificationPromise: Promise<StartupGeminiVerification> | null = null;
let startupVerificationResult: StartupGeminiVerification | null = null;

export function getStartupGeminiVerificationStatus(): StartupGeminiVerification {
  if (!isGeminiConfigured()) {
    return {
      status: 'unconfigured',
      verified: false,
      modelUsed: resolveGeminiModelConfig().primaryModel,
      fallbackUsed: false,
      attemptsMade: 0,
    };
  }
  if (startupVerificationResult) {
    return startupVerificationResult;
  }
  return {
    status: 'pending',
    verified: false,
    modelUsed: resolveGeminiModelConfig().primaryModel,
    fallbackUsed: false,
    attemptsMade: 0,
  };
}

export function runStartupGeminiVerification(): Promise<StartupGeminiVerification> {
  if (startupVerificationPromise) {
    return startupVerificationPromise;
  }

  startupVerificationPromise = (async (): Promise<StartupGeminiVerification> => {
    const modelConfig = resolveGeminiModelConfig();
    if (!isGeminiConfigured()) {
      const res: StartupGeminiVerification = {
        status: 'unconfigured',
        verified: false,
        modelUsed: modelConfig.primaryModel,
        fallbackUsed: false,
        attemptsMade: 0,
      };
      startupVerificationResult = res;
      return res;
    }

    const startedAt = Date.now();
    const client = createGeminiClient() as unknown as GeminiClientLike;
    let receivedChars = 0;

    try {
      const outcome = await executeGeminiStreamWithRetry({
        client,
        modelConfig,
        contents: [{role: 'user', parts: [{text: 'Reply with a single word: OK.'}]}],
        systemInstruction: 'Respond concisely.',
        checkAvailability: true,
        maxAttempts: 2,
        baseDelayMs: 500,
        attemptTimeoutMs: 18_000,
        suppressAttemptLogs: true,
        onChunk: (chunk) => {
          receivedChars += chunk.trim().length;
        },
      });

      const verified = receivedChars > 0;
      const res: StartupGeminiVerification = {
        status: verified ? 'verified' : 'failed',
        verified,
        modelUsed: outcome.modelUsed,
        fallbackUsed: outcome.fallbackUsed,
        attemptsMade: outcome.attemptsMade,
        latencyMs: Date.now() - startedAt,
        checkedAt: new Date().toISOString(),
        ...(!verified
          ? {errorCode: 'empty_response', errorMessage: 'Model returned an empty response.'}
          : {}),
      };
      startupVerificationResult = res;
      logIntelligenceEvent('info', 'Startup Gemini verification completed', {
        status: res.status,
        modelUsed: res.modelUsed,
        fallbackUsed: res.fallbackUsed,
        attemptsMade: res.attemptsMade,
        latencyMs: res.latencyMs,
      });
      return res;
    } catch (err) {
      const execErr =
        err instanceof GeminiExecutionError
          ? err
          : new GeminiExecutionError({
              errorInfo: classifyGeminiError(err),
              modelUsed: modelConfig.primaryModel,
              attemptsMade: 1,
            });
      const res: StartupGeminiVerification = {
        status: 'failed',
        verified: false,
        modelUsed: execErr.modelUsed,
        fallbackUsed: false,
        attemptsMade: execErr.attemptsMade,
        statusCode: execErr.errorInfo.statusCode,
        errorCode: execErr.errorInfo.code,
        errorMessage: execErr.errorInfo.userMessage,
        latencyMs: Date.now() - startedAt,
        checkedAt: new Date().toISOString(),
      };
      startupVerificationResult = res;
      logIntelligenceEvent('info', 'Startup Gemini verification ended without verified stream', {
        modelUsed: res.modelUsed,
        attemptsMade: res.attemptsMade,
        statusCode: res.statusCode,
        errorCode: res.errorCode,
      });
      return res;
    }
  })();

  return startupVerificationPromise;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function optStr(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function iso(v: unknown): string {
  return typeof v === 'string' && v.length > 0 ? v : new Date().toISOString();
}

async function queryOwnerCollectionAsUser(
  collectionName: string,
  caller: VerifiedFirebaseCaller
): Promise<Array<{id: string; data: Record<string, unknown>}>> {
  const {projectId, firestoreDatabaseId} = getFirebaseProjectConfig();
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${firestoreDatabaseId}/documents:runQuery`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${caller.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{collectionId: collectionName}],
        where: {
          fieldFilter: {
            field: {fieldPath: 'owner_id'},
            op: 'EQUAL',
            value: {stringValue: caller.uid},
          },
        },
      },
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Firestore query failed (${collectionName}): HTTP ${res.status} ${errText.slice(0, 180)}`
    );
  }

  const rows = (await res.json()) as Array<{
    document?: {name?: string; fields?: Record<string, Record<string, unknown>>};
  }>;

  const docs: Array<{id: string; data: Record<string, unknown>}> = [];
  for (const row of rows) {
    if (!row.document?.fields) continue;
    const decoded = decodeFirestoreDocument(row.document);
    if (!decoded) continue;
    const nameParts = (row.document.name ?? '').split('/');
    const docId = nameParts[nameParts.length - 1] ?? '';
    const resolvedId = str(decoded.id, docId);
    if (decoded.owner_id !== caller.uid) continue;
    docs.push({id: resolvedId, data: decoded});
  }
  return docs;
}

function mapBusinessDoc(d: Record<string, unknown>, id: string): Business {
  return {
    id: str(d.id, id),
    owner_id: str(d.owner_id),
    name: str(d.name),
    business_type: (str(d.business_type, 'Retail') as BusinessType),
    country: str(d.country, 'India'),
    currency: str(d.currency, 'INR'),
    currency_symbol: str(d.currency_symbol, '₹'),
    phone: optStr(d.phone),
    email: optStr(d.email),
    address: optStr(d.address),
    financial_year_start_month: num(d.financial_year_start_month, 4),
    gst_registered: Boolean(d.gst_registered),
    gstin: optStr(d.gstin),
    state_code: optStr(d.state_code),
    logo_url: optStr(d.logo_url),
    archived_at: d.archived_at ? iso(d.archived_at) : null,
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapBusinessSettingsDoc(d: Record<string, unknown> | null, businessId: string): BusinessSettings | null {
  if (!d) return null;
  return {
    id: str(d.id, businessId),
    business_id: str(d.business_id, businessId),
    setup_mode: d.setup_mode === 'guided' ? 'guided' : 'manual',
    sells_physical_products: d.sells_physical_products !== false,
    offers_services: Boolean(d.offers_services),
    has_employees: Boolean(d.has_employees),
    enabled_modules: (d.enabled_modules as EnabledModules) ?? {
      sales: true,
      expenses: true,
      inventory: true,
      services: false,
      customers: true,
      suppliers: true,
      staff: false,
      gst_reports: false,
    },
    onboarding_answers:
      d.onboarding_answers && typeof d.onboarding_answers === 'object'
        ? (d.onboarding_answers as Record<string, unknown>)
        : {},
    default_tax_enabled: Boolean(d.default_tax_enabled),
    default_invoice_prefix: str(d.default_invoice_prefix, 'INV'),
    allow_negative_stock: Boolean(d.allow_negative_stock),
    enable_barcode: d.enable_barcode !== false,
    enable_expiry_tracking: Boolean(d.enable_expiry_tracking),
    slow_moving_days: num(d.slow_moving_days, 30),
    dead_stock_days: num(d.dead_stock_days, 90),
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapSaleDoc(d: Record<string, unknown>, id: string): Sale {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    invoice_number: optStr(d.invoice_number),
    fy_label: optStr(d.fy_label),
    customer_id: optStr(d.customer_id),
    customer_name: str(d.customer_name, 'Customer'),
    customer_state_code: optStr(d.customer_state_code),
    customer_gstin: optStr(d.customer_gstin),
    sale_date: str(d.sale_date),
    status: (str(d.status, 'draft') as SaleStatus),
    gst_applied: Boolean(d.gst_applied),
    tax_mode: (str(d.tax_mode, 'none') as TaxMode),
    invoice_discount_type: (str(d.invoice_discount_type, 'none') as DiscountType),
    invoice_discount_value: num(d.invoice_discount_value),
    subtotal: num(d.subtotal),
    discount_total: num(d.discount_total),
    tax_total: num(d.tax_total),
    cgst_total: num(d.cgst_total),
    sgst_total: num(d.sgst_total),
    igst_total: num(d.igst_total),
    grand_total: num(d.grand_total),
    amount_paid: num(d.amount_paid),
    credited_refund_total: num(d.credited_refund_total),
    payment_status: (str(d.payment_status, 'unpaid') as PaymentStatus),
    notes: optStr(d.notes),
    confirmed_at: d.confirmed_at ? iso(d.confirmed_at) : null,
    cancelled_at: d.cancelled_at ? iso(d.cancelled_at) : null,
    created_by: str(d.created_by),
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapSaleItemDoc(d: Record<string, unknown>, id: string): SaleItem {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    sale_id: str(d.sale_id),
    item_type: d.item_type === 'service' ? 'service' : 'product',
    product_id: optStr(d.product_id),
    service_id: optStr(d.service_id),
    description: str(d.description),
    unit: str(d.unit, 'pcs'),
    quantity: num(d.quantity),
    unit_price: num(d.unit_price),
    unit_cost: num(d.unit_cost),
    discount_type: (str(d.discount_type, 'none') as DiscountType),
    discount_value: num(d.discount_value),
    line_discount: num(d.line_discount),
    allocated_invoice_discount: num(d.allocated_invoice_discount),
    taxable_amount: num(d.taxable_amount),
    tax_rate: num(d.tax_rate),
    tax_inclusive: Boolean(d.tax_inclusive),
    tax_amount: num(d.tax_amount),
    cgst_amount: num(d.cgst_amount),
    sgst_amount: num(d.sgst_amount),
    igst_amount: num(d.igst_amount),
    line_total: num(d.line_total),
    returned_quantity: num(d.returned_quantity),
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapSaleReturnDoc(d: Record<string, unknown>, id: string): SaleReturn {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    return_number: str(d.return_number),
    sale_id: str(d.sale_id),
    customer_id: optStr(d.customer_id),
    customer_name: str(d.customer_name),
    return_date: str(d.return_date),
    subtotal: num(d.subtotal),
    tax_total: num(d.tax_total),
    refund_total: num(d.refund_total),
    refund_method: 'cash',
    reason: str(d.reason),
    created_by: str(d.created_by),
    created_at: iso(d.created_at),
  };
}

function mapSaleReturnItemDoc(d: Record<string, unknown>, id: string): SaleReturnItem {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    sale_return_id: str(d.sale_return_id),
    sale_item_id: str(d.sale_item_id),
    item_type: d.item_type === 'service' ? 'service' : 'product',
    product_id: optStr(d.product_id),
    service_id: optStr(d.service_id),
    description: str(d.description),
    quantity: num(d.quantity),
    unit_price: num(d.unit_price),
    tax_amount: num(d.tax_amount),
    line_total: num(d.line_total),
    restock_choice:
      d.restock_choice === 'restock' || d.restock_choice === 'damaged'
        ? d.restock_choice
        : 'none',
    created_at: iso(d.created_at),
  };
}

function mapPaymentDoc(d: Record<string, unknown>, id: string): Payment {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    direction: d.direction === 'paid' ? 'paid' : 'received',
    party_type: d.party_type === 'supplier' ? 'supplier' : 'customer',
    party_id: optStr(d.party_id),
    party_name: str(d.party_name),
    sale_id: optStr(d.sale_id),
    purchase_id: optStr(d.purchase_id),
    is_refund: Boolean(d.is_refund),
    is_advance_or_credit: Boolean(d.is_advance_or_credit),
    amount: num(d.amount),
    payment_date: str(d.payment_date),
    method: (str(d.method, 'cash') as PaymentMethod),
    reference_no: optStr(d.reference_no),
    notes: optStr(d.notes),
    created_by: str(d.created_by),
    created_at: iso(d.created_at),
  };
}

function mapPurchaseDoc(d: Record<string, unknown>, id: string): Purchase {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    purchase_number: optStr(d.purchase_number),
    fy_label: optStr(d.fy_label),
    supplier_invoice_no: optStr(d.supplier_invoice_no),
    supplier_id: str(d.supplier_id),
    supplier_name: str(d.supplier_name),
    supplier_state_code: optStr(d.supplier_state_code),
    supplier_gstin: optStr(d.supplier_gstin),
    purchase_date: str(d.purchase_date),
    status: (str(d.status, 'draft') as PurchaseStatus),
    gst_applied: Boolean(d.gst_applied),
    tax_mode: (str(d.tax_mode, 'none') as TaxMode),
    invoice_discount_type: (str(d.invoice_discount_type, 'none') as DiscountType),
    invoice_discount_value: num(d.invoice_discount_value),
    subtotal: num(d.subtotal),
    discount_total: num(d.discount_total),
    tax_total: num(d.tax_total),
    cgst_total: num(d.cgst_total),
    sgst_total: num(d.sgst_total),
    igst_total: num(d.igst_total),
    grand_total: num(d.grand_total),
    amount_paid: num(d.amount_paid),
    credited_refund_total: num(d.credited_refund_total),
    payment_status: (str(d.payment_status, 'unpaid') as PaymentStatus),
    notes: optStr(d.notes),
    ordered_at: d.ordered_at ? iso(d.ordered_at) : null,
    received_at: d.received_at ? iso(d.received_at) : null,
    cancelled_at: d.cancelled_at ? iso(d.cancelled_at) : null,
    created_by: str(d.created_by),
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapPurchaseReturnDoc(d: Record<string, unknown>, id: string): PurchaseReturn {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    return_number: str(d.return_number),
    purchase_id: str(d.purchase_id),
    supplier_id: str(d.supplier_id),
    supplier_name: str(d.supplier_name),
    return_date: str(d.return_date),
    subtotal: num(d.subtotal),
    tax_total: num(d.tax_total),
    refund_total: num(d.refund_total),
    refund_method: 'cash',
    reason: str(d.reason),
    created_by: str(d.created_by),
    created_at: iso(d.created_at),
  };
}

function mapExpenseDoc(d: Record<string, unknown>, id: string): Expense {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    expense_date: str(d.expense_date),
    category_id: optStr(d.category_id),
    category_name: str(d.category_name, 'General'),
    description: str(d.description),
    vendor_name: optStr(d.vendor_name),
    amount: num(d.amount),
    tax_amount: num(d.tax_amount),
    total_amount: num(d.total_amount),
    payment_method: (str(d.payment_method, 'cash') as PaymentMethod),
    payment_status: (str(d.payment_status, 'paid') as ExpensePaymentStatus),
    reference_no: optStr(d.reference_no),
    is_salary_expense: Boolean(d.is_salary_expense),
    salary_record_id: optStr(d.salary_record_id),
    notes: optStr(d.notes),
    archived_at: d.archived_at ? iso(d.archived_at) : null,
    created_by: str(d.created_by),
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapSalaryDoc(d: Record<string, unknown>, id: string): SalaryRecord {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    employee_id: str(d.employee_id),
    employee_name: str(d.employee_name),
    pay_month: str(d.pay_month),
    pay_type: 'monthly',
    working_days: num(d.working_days),
    present_days: num(d.present_days),
    half_days: num(d.half_days),
    paid_leave_days: num(d.paid_leave_days),
    unpaid_leave_days: num(d.unpaid_leave_days),
    absent_days: num(d.absent_days),
    hours_worked: num(d.hours_worked),
    base_amount: num(d.base_amount),
    bonus_amount: num(d.bonus_amount),
    deductions_amount: num(d.deductions_amount),
    net_salary: num(d.net_salary),
    status: (str(d.status, 'draft') as SalaryStatus),
    paid_date: optStr(d.paid_date),
    payment_method: (str(d.payment_method, 'cash') as PaymentMethod),
    expense_id: optStr(d.expense_id),
    notes: optStr(d.notes),
    created_by: str(d.created_by),
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapProductDoc(d: Record<string, unknown>, id: string): Product {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    product_code: str(d.product_code),
    name: str(d.name),
    description: optStr(d.description),
    category_id: optStr(d.category_id),
    purchase_price: num(d.purchase_price),
    selling_price: num(d.selling_price),
    avg_cost: num(d.avg_cost),
    current_stock: num(d.current_stock),
    last_movement_id: optStr(d.last_movement_id),
    unit: str(d.unit, 'pcs'),
    barcode: optStr(d.barcode),
    image_path: optStr(d.image_path),
    tax_rate: num(d.tax_rate),
    tax_inclusive: Boolean(d.tax_inclusive),
    low_stock_threshold: num(d.low_stock_threshold),
    expiry_tracked: Boolean(d.expiry_tracked),
    supplier_id: optStr(d.supplier_id),
    archived_at: d.archived_at ? iso(d.archived_at) : null,
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapCategoryDoc(d: Record<string, unknown>, id: string): Category {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    name: str(d.name),
    type: (str(d.type, 'product') as CategoryType),
    archived_at: d.archived_at ? iso(d.archived_at) : null,
    created_at: iso(d.created_at),
    updated_at: iso(d.updated_at),
  };
}

function mapMovementDoc(d: Record<string, unknown>, id: string): InventoryMovement {
  return {
    id,
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    product_id: str(d.product_id),
    product_name: optStr(d.product_name),
    unit: optStr(d.unit),
    movement_type: (str(d.movement_type, 'correction') as MovementType),
    quantity_change: num(d.quantity_change),
    quantity_in: typeof d.quantity_in === 'number' ? d.quantity_in : undefined,
    quantity_out: typeof d.quantity_out === 'number' ? d.quantity_out : undefined,
    balance_after: typeof d.balance_after === 'number' ? d.balance_after : null,
    unit_cost: num(d.unit_cost),
    total_value: typeof d.total_value === 'number' ? d.total_value : undefined,
    party_name: optStr(d.party_name),
    reference_type: optStr(d.reference_type),
    reference_id: optStr(d.reference_id),
    reason: str(d.reason),
    batch_no: optStr(d.batch_no),
    expiry_date: optStr(d.expiry_date),
    created_by: str(d.created_by),
    created_by_name: optStr(d.created_by_name),
    created_at: iso(d.created_at),
  };
}

export async function buildVerifiedIntelligenceSnapshot(params: {
  caller: VerifiedFirebaseCaller;
  businessId: string;
  period: IntelligencePeriod;
  modulesRequested: IntelligenceModuleKey[];
}): Promise<BizoraContextSnapshot> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(params.businessId)) {
    throw new Error('Invalid business identifier.');
  }

  const [bizRaw, settingsRaw] = await Promise.all([
    getFirestoreDocAsUser('businesses', params.businessId, params.caller.idToken),
    getFirestoreDocAsUser('business_settings', params.businessId, params.caller.idToken),
  ]);

  if (!bizRaw || bizRaw.owner_id !== params.caller.uid) {
    const err = new Error('Business not found or access denied.');
    (err as Error & {statusCode?: number}).statusCode = 403;
    throw err;
  }
  if (bizRaw.archived_at !== null && bizRaw.archived_at !== undefined) {
    const err = new Error('This business is archived.');
    (err as Error & {statusCode?: number}).statusCode = 400;
    throw err;
  }

  const business = mapBusinessDoc(bizRaw, params.businessId);
  const settings = mapBusinessSettingsDoc(settingsRaw, params.businessId);
  const overview = buildBusinessOverviewSnapshot({business, settings});
  const window = resolveComparisonPeriods(params.period);

  const loadSales = params.modulesRequested.includes('sales');
  const loadExpenses = params.modulesRequested.includes('expenses') || loadSales;
  const loadInventory = params.modulesRequested.includes('inventory');

  const [
    salesRows,
    saleItemRows,
    saleReturnRows,
    saleReturnItemRows,
    paymentRows,
    purchaseRows,
    purchaseReturnRows,
    expenseRows,
    salaryRows,
    productRows,
    categoryRows,
    movementRows,
  ] = await Promise.all([
    loadSales ? queryOwnerCollectionAsUser('sales', params.caller) : Promise.resolve([]),
    loadSales ? queryOwnerCollectionAsUser('sale_items', params.caller) : Promise.resolve([]),
    loadSales ? queryOwnerCollectionAsUser('sale_returns', params.caller) : Promise.resolve([]),
    loadSales ? queryOwnerCollectionAsUser('sale_return_items', params.caller) : Promise.resolve([]),
    loadSales ? queryOwnerCollectionAsUser('payments', params.caller) : Promise.resolve([]),
    loadSales ? queryOwnerCollectionAsUser('purchases', params.caller) : Promise.resolve([]),
    loadSales ? queryOwnerCollectionAsUser('purchase_returns', params.caller) : Promise.resolve([]),
    loadExpenses ? queryOwnerCollectionAsUser('expenses', params.caller) : Promise.resolve([]),
    loadSales ? queryOwnerCollectionAsUser('salary_records', params.caller) : Promise.resolve([]),
    loadInventory ? queryOwnerCollectionAsUser('products', params.caller) : Promise.resolve([]),
    loadInventory ? queryOwnerCollectionAsUser('categories', params.caller) : Promise.resolve([]),
    loadInventory
      ? queryOwnerCollectionAsUser('inventory_movements', params.caller)
      : Promise.resolve([]),
  ]);

  const filterBiz = (rows: Array<{id: string; data: Record<string, unknown>}>) =>
    rows.filter((r) => r.data.business_id === params.businessId);

  const expenses = filterBiz(expenseRows).map((r) => mapExpenseDoc(r.data, r.id));

  let salesSummary = null;
  if (loadSales) {
    salesSummary = buildSalesSummarySnapshot({
      window,
      sales: filterBiz(salesRows).map((r) => mapSaleDoc(r.data, r.id)),
      saleItems: filterBiz(saleItemRows).map((r) => mapSaleItemDoc(r.data, r.id)),
      saleReturns: filterBiz(saleReturnRows).map((r) => mapSaleReturnDoc(r.data, r.id)),
      saleReturnItems: filterBiz(saleReturnItemRows).map((r) =>
        mapSaleReturnItemDoc(r.data, r.id)
      ),
      payments: filterBiz(paymentRows).map((r) => mapPaymentDoc(r.data, r.id)),
      purchases: filterBiz(purchaseRows).map((r) => mapPurchaseDoc(r.data, r.id)),
      purchaseReturns: filterBiz(purchaseReturnRows).map((r) =>
        mapPurchaseReturnDoc(r.data, r.id)
      ),
      expenses,
      salaryRecords: filterBiz(salaryRows).map((r) => mapSalaryDoc(r.data, r.id)),
    });
  }

  let expenseSummary = null;
  if (params.modulesRequested.includes('expenses')) {
    expenseSummary = buildExpenseSummarySnapshot({window, expenses});
  }

  let inventorySummary = null;
  if (loadInventory) {
    inventorySummary = buildInventorySummarySnapshot({
      window,
      products: filterBiz(productRows).map((r) => mapProductDoc(r.data, r.id)),
      categories: filterBiz(categoryRows).map((r) => mapCategoryDoc(r.data, r.id)),
      movements: filterBiz(movementRows).map((r) => mapMovementDoc(r.data, r.id)),
    });
  }

  const hasSalesData = salesSummary ? salesSummary.confirmedSalesCount > 0 : false;
  const hasExpenseData = expenseSummary ? expenseSummary.entriesCount > 0 : false;
  const hasInventoryData = inventorySummary ? inventorySummary.activeProductsCount > 0 : false;

  const missingAreas: string[] = [];
  if (salesSummary && !hasSalesData) {
    missingAreas.push(`No confirmed sales recorded in ${window.label}.`);
  }
  if (expenseSummary && !hasExpenseData) {
    missingAreas.push(`No expenses recorded in ${window.label}.`);
  }
  if (inventorySummary && !hasInventoryData) {
    missingAreas.push('No active products recorded in inventory.');
  }

  return {
    generatedAtIso: new Date().toISOString(),
    phaseScope: 'phase1_readonly',
    periodWindow: window,
    modulesLoaded: params.modulesRequested,
    overview,
    sales: salesSummary,
    expenses: expenseSummary,
    inventory: inventorySummary,
    dataCompleteness: {
      hasSalesData,
      hasExpenseData,
      hasInventoryData,
      missingAreas,
    },
  };
}

export function buildIntelligenceSystemInstruction(snapshot: BizoraContextSnapshot): string {
  const contextJson = formatBizoraContextForPrompt(snapshot);
  return [
    'You are Bizora Intelligence ("Your Business. Understood. Your Growth. Guided."), a senior AI business consultant embedded inside Bizora.',
    'Current scope is PHASE 1 (Read-Only): You have verified read-only access ONLY to the selected business Overview, Sales & Profit/Loss summary, Expenses summary, and Inventory summary.',
    'Other modules (saved Business Goals, detailed Customer cohort profiles, Supplier payment schedules, Staff attendance analytics, Growth Strategist mode, and write/edit actions) are NOT yet connected in Phase 1.',
    '',
    'MANDATORY ACCURACY & TRUSTWORTHINESS RULES:',
    '1. NEVER invent numbers, transactions, product names, customer names, or dates. Use ONLY the verified JSON data below.',
    '2. Always cite exact figures with the business currency symbol, the exact comparison dates/periods, and explain what the numbers mean and what the owner can do next.',
    '3. Distinguish observed facts ("Observed from your records...") from likely explanations ("Possible reason...") and missing context.',
    '4. Never guarantee revenue growth or profit outcomes, and never present correlation as proven causation.',
    '5. If the records for the question are empty or insufficient, state clearly: "I don\'t have enough verified business data to give you a reliable conclusion yet." and tell the owner what to record first.',
    '6. Keep your tone practical, plain-English, structured with clear markdown headings and bullet points, and tailored to the business type.',
    '7. You are strictly read-only. Never claim to have modified, saved, or deleted any record.',
    '',
    'VERIFIED BUSINESS SNAPSHOT (READ-ONLY):',
    contextJson,
  ].join('\n');
}

export async function handleIntelligenceOverview(params: {
  caller: VerifiedFirebaseCaller;
  businessId: string;
  period: IntelligencePeriod;
}): Promise<{status: number; body: Record<string, unknown>}> {
  const snapshot = await buildVerifiedIntelligenceSnapshot({
    caller: params.caller,
    businessId: params.businessId,
    period: params.period,
    modulesRequested: ['overview', 'sales', 'expenses', 'inventory'],
  });

  const modelConfig = resolveGeminiModelConfig();
  let modelAvailable: boolean | null = null;
  let modelStatusMessage: string | null = null;

  if (isGeminiConfigured() && !modelConfig.configError) {
    const client = createGeminiClient() as unknown as GeminiClientLike;
    const avail = await checkGeminiModelAvailability({
      client,
      model: modelConfig.primaryModel,
    });
    modelAvailable = avail.transientCheckFailure ? null : avail.available;
    if (!avail.available && avail.errorInfo) {
      modelStatusMessage = avail.errorInfo.userMessage;
    }
  } else if (modelConfig.configError) {
    modelAvailable = false;
    modelStatusMessage = 'Configured AI model needs attention in server settings.';
  }

  return {
    status: 200,
    body: {
      ok: true,
      aiConfigured: isGeminiConfigured(),
      modelInfo: {
        primaryModel: modelConfig.primaryModel,
        primaryAvailable: modelAvailable,
        fallbackModel: modelConfig.fallbackCompatible ? modelConfig.fallbackModel : null,
        statusMessage: modelStatusMessage,
      },
      snapshot,
    },
  };
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export function sanitizeChatHistory(raw: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: ChatHistoryTurn[] = [];
  for (const item of raw.slice(-16)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as {role?: unknown}).role;
    const content = (item as {content?: unknown}).content;
    if ((role === 'user' || role === 'assistant') && typeof content === 'string') {
      const trimmed = content.trim().slice(0, 4000);
      if (trimmed.length > 0) {
        cleaned.push({role, content: trimmed});
      }
    }
  }
  return cleaned;
}

export function classifyGeminiError(err: unknown): IntelligenceErrorInfo {
  const info = sanitizeUserErrorMessage(err);
  if (
    info.code === 'unauthorized' ||
    info.code === 'permission_denied' ||
    info.code === 'invalid_request' ||
    info.code === 'missing_key'
  ) {
    return {...info, retryable: false};
  }
  return info;
}

export class GeminiExecutionError extends Error {
  readonly errorInfo: IntelligenceErrorInfo;
  readonly modelUsed: string;
  readonly attemptsMade: number;

  constructor(params: {
    errorInfo: IntelligenceErrorInfo;
    modelUsed: string;
    attemptsMade: number;
  }) {
    super(params.errorInfo.userMessage);
    this.errorInfo = params.errorInfo;
    this.modelUsed = params.modelUsed;
    this.attemptsMade = params.attemptsMade;
  }
}

export interface StreamStatusUpdate {
  phase: 'checking_model' | 'generating' | 'retrying' | 'fallback';
  model: string;
  attempt: number;
  maxAttempts: number;
  message: string;
  fallbackUsed?: boolean;
  primaryModel?: string;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, {once: true});
  });
}

async function runSingleModelWithRetries(params: {
  client: GeminiClientLike;
  model: string;
  contents: Content[];
  systemInstruction: string;
  maxAttempts: number;
  baseDelayMs: number;
  attemptTimeoutMs: number;
  suppressAttemptLogs?: boolean;
  signal?: AbortSignal;
  sleepFn: (ms: number, signal?: AbortSignal) => Promise<void>;
  onStatus?: (status: StreamStatusUpdate) => void;
  onChunk: (text: string) => void;
}): Promise<{attemptsMade: number; emittedChunks: boolean}> {
  let attemptsMade = 0;
  let lastErrorInfo: IntelligenceErrorInfo | null = null;

  for (let attempt = 1; attempt <= params.maxAttempts; attempt++) {
    if (params.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    attemptsMade = attempt;
    let emittedInAttempt = false;
    const attemptController = new AbortController();
    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const resetIdleTimer = () => {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        timedOut = true;
        attemptController.abort();
      }, params.attemptTimeoutMs);
    };
    resetIdleTimer();
    const onParentAbort = () => attemptController.abort();
    params.signal?.addEventListener('abort', onParentAbort, {once: true});

    try {
      const stream = await params.client.models.generateContentStream({
        model: params.model,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          abortSignal: attemptController.signal,
          httpOptions: {timeout: Math.max(params.attemptTimeoutMs * 2, 60_000)},
        },
      });

      resetIdleTimer();
      for await (const chunk of stream) {
        if (params.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (timedOut) {
          throw new Error('Request timed out');
        }
        resetIdleTimer();
        const text = chunk?.text;
        if (typeof text === 'string' && text.length > 0) {
          emittedInAttempt = true;
          params.onChunk(text);
        }
      }

      return {attemptsMade, emittedChunks: emittedInAttempt};
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' && params.signal?.aborted) {
        throw err;
      }

      const effectiveErr = timedOut ? new Error('Request timed out (ETIMEDOUT)') : err;
      const info = classifyGeminiError(effectiveErr);
      lastErrorInfo = info;

      const willRetry = info.retryable && !emittedInAttempt && attempt < params.maxAttempts;
      if (!params.suppressAttemptLogs) {
        logIntelligenceEvent(willRetry ? 'info' : 'warn', 'Gemini request attempt did not succeed', {
          model: params.model,
          attempt,
          maxAttempts: params.maxAttempts,
          code: info.code,
          statusCode: info.statusCode,
          retryable: info.retryable,
          willRetry,
          emittedInAttempt,
          timedOut,
        });
      }

      // Never retry auth/permission/invalid-request errors, and never retry after partial stream chunks
      if (!willRetry) {
        throw new GeminiExecutionError({
          errorInfo: info,
          modelUsed: params.model,
          attemptsMade,
        });
      }

      const delayMs = params.baseDelayMs * Math.pow(2, attempt - 1);
      params.onStatus?.({
        phase: 'retrying',
        model: params.model,
        attempt: attempt + 1,
        maxAttempts: params.maxAttempts,
        message:
          info.code === 'rate_limited'
            ? `Rate limit reached — retrying automatically (attempt ${attempt + 1} of ${params.maxAttempts})…`
            : info.code === 'timeout'
              ? `Response is taking longer than expected — retrying automatically (attempt ${attempt + 1} of ${params.maxAttempts})…`
              : `Temporary high demand — retrying automatically (attempt ${attempt + 1} of ${params.maxAttempts})…`,
      });

      await params.sleepFn(delayMs, params.signal);
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
      params.signal?.removeEventListener('abort', onParentAbort);
    }
  }

  throw new GeminiExecutionError({
    errorInfo:
      lastErrorInfo ?? {
        code: 'unknown_error',
        statusCode: 502,
        retryable: true,
        userMessage: 'Bizora Intelligence could not complete your request right now.',
      },
    modelUsed: params.model,
    attemptsMade,
  });
}

export async function executeGeminiStreamWithRetry(params: {
  client: GeminiClientLike;
  modelConfig: GeminiModelConfig;
  contents: Content[];
  systemInstruction: string;
  signal?: AbortSignal;
  maxAttempts?: number;
  baseDelayMs?: number;
  attemptTimeoutMs?: number;
  suppressAttemptLogs?: boolean;
  checkAvailability?: boolean;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  onStatus?: (status: StreamStatusUpdate) => void;
  onChunk: (text: string) => void;
}): Promise<{
  modelUsed: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  attemptsMade: number;
}> {
  const maxAttempts = Math.min(Math.max(params.maxAttempts ?? MAX_GEMINI_ATTEMPTS, 1), 3);
  const baseDelayMs = params.baseDelayMs ?? DEFAULT_BACKOFF_BASE_MS;
  const attemptTimeoutMs = params.attemptTimeoutMs ?? GEMINI_ATTEMPT_TIMEOUT_MS;
  const sleepFn = params.sleepFn ?? defaultSleep;
  const checkAvailability = params.checkAvailability !== false;

  if (params.modelConfig.configError) {
    throw new GeminiExecutionError({
      errorInfo: {
        code: 'model_unavailable',
        statusCode: 400,
        retryable: false,
        userMessage: params.modelConfig.configError,
      },
      modelUsed: params.modelConfig.primaryModel,
      attemptsMade: 0,
    });
  }

  logIntelligenceEvent('info', 'Selected primary Gemini model', {
    model: params.modelConfig.primaryModel,
    fallbackConfigured: Boolean(params.modelConfig.fallbackModel),
    fallbackCompatible: params.modelConfig.fallbackCompatible,
  });

  if (params.modelConfig.fallbackModel && !params.modelConfig.fallbackCompatible) {
    logIntelligenceEvent('warn', 'Configured fallback model rejected due to compatibility rules', {
      primaryModel: params.modelConfig.primaryModel,
      fallbackModel: params.modelConfig.fallbackModel,
      reason: params.modelConfig.fallbackIncompatibilityReason,
    });
  }

  let skipPrimaryDueToUnavailable = false;
  let precheckError: IntelligenceErrorInfo | null = null;

  if (checkAvailability) {
    params.onStatus?.({
      phase: 'checking_model',
      model: params.modelConfig.primaryModel,
      attempt: 1,
      maxAttempts,
      message: 'Checking AI model availability…',
    });

    const avail = await checkGeminiModelAvailability({
      client: params.client,
      model: params.modelConfig.primaryModel,
    });

    if (!avail.available && avail.errorInfo) {
      if (
        avail.errorInfo.code === 'unauthorized' ||
        avail.errorInfo.code === 'permission_denied'
      ) {
        throw new GeminiExecutionError({
          errorInfo: avail.errorInfo,
          modelUsed: params.modelConfig.primaryModel,
          attemptsMade: 0,
        });
      }
      skipPrimaryDueToUnavailable = true;
      precheckError = avail.errorInfo;
    }
  }

  let primaryError: GeminiExecutionError | null = null;

  if (!skipPrimaryDueToUnavailable) {
    params.onStatus?.({
      phase: 'generating',
      model: params.modelConfig.primaryModel,
      attempt: 1,
      maxAttempts,
      message: 'Analyzing your verified business records…',
    });

    try {
      const result = await runSingleModelWithRetries({
        client: params.client,
        model: params.modelConfig.primaryModel,
        contents: params.contents,
        systemInstruction: params.systemInstruction,
        maxAttempts,
        baseDelayMs,
        attemptTimeoutMs,
        suppressAttemptLogs: params.suppressAttemptLogs,
        signal: params.signal,
        sleepFn,
        onStatus: params.onStatus,
        onChunk: params.onChunk,
      });

      return {
        modelUsed: params.modelConfig.primaryModel,
        fallbackUsed: false,
        attemptsMade: result.attemptsMade,
      };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' && params.signal?.aborted) {
        throw err;
      }
      primaryError =
        err instanceof GeminiExecutionError
          ? err
          : new GeminiExecutionError({
              errorInfo: classifyGeminiError(err),
              modelUsed: params.modelConfig.primaryModel,
              attemptsMade: 1,
            });
    }
  } else {
    primaryError = new GeminiExecutionError({
      errorInfo:
        precheckError ?? {
          code: 'model_unavailable',
          statusCode: 404,
          retryable: false,
          userMessage: 'The primary AI model is currently unavailable.',
        },
      modelUsed: params.modelConfig.primaryModel,
      attemptsMade: 0,
    });
  }

  // Evaluate explicit, compatible fallback for unavailability, capacity, rate-limit, timeout, or 500 errors
  const eligibleForFallback =
    primaryError.errorInfo.code === 'model_unavailable' ||
    primaryError.errorInfo.code === 'service_unavailable' ||
    primaryError.errorInfo.code === 'rate_limited' ||
    primaryError.errorInfo.code === 'timeout' ||
    primaryError.errorInfo.code === 'internal_error';

  if (
    eligibleForFallback &&
    params.modelConfig.fallbackModel &&
    params.modelConfig.fallbackCompatible
  ) {
    const fallbackModel = params.modelConfig.fallbackModel;
    if (checkAvailability) {
      const fbAvail = await checkGeminiModelAvailability({
        client: params.client,
        model: fallbackModel,
      });
      if (!fbAvail.available) {
        logIntelligenceEvent('warn', 'Compatible fallback model is also unavailable', {
          fallbackModel,
          code: fbAvail.errorInfo?.code,
        });
        throw primaryError;
      }
    }

    const fallbackReason = `Primary model (${params.modelConfig.primaryModel}) was temporarily unavailable; switched to configured compatible model (${fallbackModel}).`;
    logIntelligenceEvent('warn', 'Activating compatible fallback Gemini model', {
      primaryModel: params.modelConfig.primaryModel,
      fallbackModel,
      triggerCode: primaryError.errorInfo.code,
    });

    params.onStatus?.({
      phase: 'fallback',
      model: fallbackModel,
      attempt: 1,
      maxAttempts,
      fallbackUsed: true,
      primaryModel: params.modelConfig.primaryModel,
      message: `Switching to configured compatible model (${fallbackModel})…`,
    });

    const fbResult = await runSingleModelWithRetries({
      client: params.client,
      model: fallbackModel,
      contents: params.contents,
      systemInstruction: params.systemInstruction,
      maxAttempts,
      baseDelayMs,
      attemptTimeoutMs,
      suppressAttemptLogs: params.suppressAttemptLogs,
      signal: params.signal,
      sleepFn,
      onStatus: params.onStatus,
      onChunk: params.onChunk,
    });

    return {
      modelUsed: fallbackModel,
      fallbackUsed: true,
      fallbackReason,
      attemptsMade: primaryError.attemptsMade + fbResult.attemptsMade,
    };
  }

  throw primaryError;
}

function writeSseEvent(res: ExpressResponse, event: string, data: Record<string, unknown>): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function handleIntelligenceChatStream(params: {
  caller: VerifiedFirebaseCaller;
  businessId: string;
  prompt: string;
  period?: IntelligencePeriod;
  history: ChatHistoryTurn[];
  res: ExpressResponse;
}): Promise<void> {
  const cleanPrompt = params.prompt.trim();
  if (!cleanPrompt || cleanPrompt.length > 4000) {
    const errInfo = sanitizeUserErrorMessage({status: 400, message: 'Prompt must be valid.'});
    params.res.status(400).json({
      error: errInfo.userMessage,
      code: errInfo.code,
      retryable: false,
    });
    return;
  }

  if (!isGeminiConfigured()) {
    const errInfo = sanitizeUserErrorMessage('Requires GEMINI_API_KEY');
    params.res.status(503).json({
      error: errInfo.userMessage,
      code: errInfo.code,
      retryable: false,
    });
    return;
  }

  let snapshot: BizoraContextSnapshot;
  try {
    const resolvedPeriod = detectPeriodFromPrompt(cleanPrompt, params.period ?? 'this_month');
    const modulesRequested = resolveIntelligenceModulesForPrompt(cleanPrompt);
    snapshot = await buildVerifiedIntelligenceSnapshot({
      caller: params.caller,
      businessId: params.businessId,
      period: resolvedPeriod,
      modulesRequested,
    });
  } catch (err) {
    const status = (err as Error & {statusCode?: number}).statusCode ?? 500;
    const errInfo = sanitizeUserErrorMessage(err, status);
    logIntelligenceEvent('error', 'Failed to load verified business context', {
      statusCode: status,
      code: errInfo.code,
      rawError: err instanceof Error ? err.message : String(err),
    });
    params.res.status(status).json({
      error: errInfo.userMessage,
      code: errInfo.code,
      retryable: status >= 500,
    });
    return;
  }

  const ai = createGeminiClient() as unknown as GeminiClientLike;
  const modelConfig = resolveGeminiModelConfig();
  const systemInstruction = buildIntelligenceSystemInstruction(snapshot);
  const followUpQuestions = buildSuggestedFollowUps(snapshot);

  const contents: Content[] = [
    ...params.history.map((turn) => ({
      role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: [{text: turn.content}],
    })),
    {
      role: 'user',
      parts: [{text: cleanPrompt}],
    },
  ];

  const streamAbort = new AbortController();
  params.res.on('close', () => {
    if (!params.res.writableEnded) {
      streamAbort.abort();
    }
  });

  params.res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  params.res.setHeader('Cache-Control', 'no-cache, no-transform');
  params.res.setHeader('Connection', 'keep-alive');
  params.res.flushHeaders?.();

  writeSseEvent(params.res, 'meta', {
    modulesLoaded: snapshot.modulesLoaded,
    periodWindow: snapshot.periodWindow,
    followUpQuestions,
    dataCompleteness: snapshot.dataCompleteness,
    modelUsed: modelConfig.primaryModel,
    fallbackUsed: false,
  });

  try {
    const result = await executeGeminiStreamWithRetry({
      client: ai,
      modelConfig,
      contents,
      systemInstruction,
      signal: streamAbort.signal,
      onStatus: (statusUpdate) => {
        writeSseEvent(params.res, 'status', statusUpdate as unknown as Record<string, unknown>);
      },
      onChunk: (text) => {
        writeSseEvent(params.res, 'chunk', {text});
      },
    });

    writeSseEvent(params.res, 'done', {
      ok: true,
      modelUsed: result.modelUsed,
      fallbackUsed: result.fallbackUsed,
      ...(result.fallbackReason ? {fallbackReason: result.fallbackReason} : {}),
      attemptsMade: result.attemptsMade,
      generatedAtIso: new Date().toISOString(),
    });
    params.res.end();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' && streamAbort.signal.aborted) {
      params.res.end();
      return;
    }

    const execErr =
      err instanceof GeminiExecutionError
        ? err
        : new GeminiExecutionError({
            errorInfo: classifyGeminiError(err),
            modelUsed: modelConfig.primaryModel,
            attemptsMade: 1,
          });

    logIntelligenceEvent('error', 'Bizora Intelligence chat request failed after handling', {
      modelUsed: execErr.modelUsed,
      attemptsMade: execErr.attemptsMade,
      code: execErr.errorInfo.code,
      statusCode: execErr.errorInfo.statusCode,
      retryable: execErr.errorInfo.retryable,
    });

    writeSseEvent(params.res, 'error', {
      error: execErr.errorInfo.userMessage,
      code: execErr.errorInfo.code,
      retryable: execErr.errorInfo.retryable,
      modelUsed: execErr.modelUsed,
    });
    params.res.end();
  }
}
