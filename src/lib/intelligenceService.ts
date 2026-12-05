import {auth} from './firebase';
import {
  sanitizeUserErrorMessage,
  type BizoraContextSnapshot,
  type IntelligenceChatMessage,
  type IntelligenceConversation,
  type IntelligenceErrorCode,
  type IntelligenceErrorInfo,
  type IntelligenceModuleKey,
  type IntelligencePeriod,
  type IntelligencePeriodWindow,
} from './intelligenceMath';

export interface IntelligenceModelInfo {
  primaryModel: string;
  primaryAvailable: boolean | null;
  fallbackModel: string | null;
  statusMessage: string | null;
}

export interface IntelligenceOverviewResponse {
  ok: boolean;
  aiConfigured: boolean;
  modelInfo?: IntelligenceModelInfo;
  snapshot: BizoraContextSnapshot;
}

export interface IntelligenceStreamMeta {
  modulesLoaded: IntelligenceModuleKey[];
  periodWindow: IntelligencePeriodWindow;
  followUpQuestions: string[];
  dataCompleteness: BizoraContextSnapshot['dataCompleteness'];
  modelUsed?: string;
  fallbackUsed?: boolean;
}

export interface IntelligenceStreamStatus {
  phase: 'checking_model' | 'generating' | 'retrying' | 'fallback';
  model: string;
  attempt: number;
  maxAttempts: number;
  message: string;
  fallbackUsed?: boolean;
  primaryModel?: string;
}

export interface IntelligenceStreamDone {
  ok: boolean;
  modelUsed?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  attemptsMade?: number;
  generatedAtIso?: string;
}

export class IntelligenceClientError extends Error {
  readonly code: IntelligenceErrorCode;
  readonly retryable: boolean;
  readonly statusCode: number;
  readonly modelUsed?: string;

  constructor(info: IntelligenceErrorInfo & {modelUsed?: string}) {
    super(info.userMessage);
    this.name = 'IntelligenceClientError';
    this.code = info.code;
    this.retryable = info.retryable;
    this.statusCode = info.statusCode;
    this.modelUsed = info.modelUsed;
  }
}

export function normalizeClientIntelligenceError(
  err: unknown,
  fallbackStatus?: number
): IntelligenceClientError {
  if (err instanceof IntelligenceClientError) return err;
  const info = sanitizeUserErrorMessage(err, fallbackStatus);
  return new IntelligenceClientError(info);
}

const CLIENT_CHAT_TIMEOUT_MS = 150_000;

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new IntelligenceClientError({
      code: 'unauthorized',
      statusCode: 401,
      retryable: false,
      userMessage: 'Your sign-in session is required. Please sign in again to continue.',
    });
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchIntelligenceOverview(params: {
  businessId: string;
  period: IntelligencePeriod;
  signal?: AbortSignal;
}): Promise<IntelligenceOverviewResponse> {
  const headers = await getBearerHeaders();
  const qs = new URLSearchParams({
    businessId: params.businessId,
    period: params.period,
  });

  let res: Response;
  try {
    res = await fetch(`/api/intelligence/overview?${qs.toString()}`, {
      method: 'GET',
      headers,
      signal: params.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw normalizeClientIntelligenceError(err);
  }

  const rawText = await res.text().catch(() => '');
  let payload: {
    error?: string;
    code?: IntelligenceErrorCode;
    retryable?: boolean;
    ok?: boolean;
    aiConfigured?: boolean;
    modelInfo?: IntelligenceModelInfo;
    snapshot?: BizoraContextSnapshot;
  } = {};

  if (rawText) {
    try {
      payload = JSON.parse(rawText) as typeof payload;
    } catch {
      payload = {};
    }
  }

  if (!res.ok || !payload.snapshot) {
    const info = sanitizeUserErrorMessage(payload.error || rawText, res.status);
    throw new IntelligenceClientError({
      code: payload.code ?? info.code,
      statusCode: res.status || info.statusCode,
      retryable: typeof payload.retryable === 'boolean' ? payload.retryable : info.retryable,
      userMessage: info.userMessage,
    });
  }

  return {
    ok: Boolean(payload.ok),
    aiConfigured: Boolean(payload.aiConfigured),
    modelInfo: payload.modelInfo,
    snapshot: payload.snapshot,
  };
}

export async function streamIntelligenceChat(params: {
  businessId: string;
  prompt: string;
  period: IntelligencePeriod;
  history: Array<{role: 'user' | 'assistant'; content: string}>;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  onMeta?: (meta: IntelligenceStreamMeta) => void;
  onStatus?: (status: IntelligenceStreamStatus) => void;
  onChunk: (textDelta: string) => void;
  onDone?: (done: IntelligenceStreamDone) => void;
}): Promise<void> {
  const headers = await getBearerHeaders();
  const timeoutMs = params.timeoutMs ?? CLIENT_CHAT_TIMEOUT_MS;
  const fetchFn = params.fetchImpl ?? fetch;

  const combinedController = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => combinedController.abort();
  params.signal?.addEventListener('abort', onExternalAbort, {once: true});

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    combinedController.abort();
  }, timeoutMs);

  let res: Response;
  try {
    res = await fetchFn('/api/intelligence/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        businessId: params.businessId,
        prompt: params.prompt,
        period: params.period,
        history: params.history,
      }),
      signal: combinedController.signal,
    });
  } catch (err) {
    clearTimeout(timeoutHandle);
    params.signal?.removeEventListener('abort', onExternalAbort);
    if (timedOut) {
      throw new IntelligenceClientError(sanitizeUserErrorMessage('Request timed out', 504));
    }
    if ((err as Error)?.name === 'AbortError' && params.signal?.aborted) {
      throw err;
    }
    throw normalizeClientIntelligenceError(err);
  }

  try {
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('text/event-stream')) {
      const rawText = await res.text().catch(() => '');
      let errPayload: {
        error?: string;
        code?: IntelligenceErrorCode;
        retryable?: boolean;
      } = {};
      if (rawText) {
        try {
          errPayload = JSON.parse(rawText) as typeof errPayload;
        } catch {
          errPayload = {};
        }
      }
      const info = sanitizeUserErrorMessage(errPayload.error || rawText, res.status);
      throw new IntelligenceClientError({
        code: errPayload.code ?? info.code,
        statusCode: res.status || info.statusCode,
        retryable:
          typeof errPayload.retryable === 'boolean' ? errPayload.retryable : info.retryable,
        userMessage: info.userMessage,
      });
    }

    if (!res.body) {
      throw new IntelligenceClientError(
        sanitizeUserErrorMessage('Streaming response body is unavailable.', 502)
      );
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const dispatchBlock = (block: string) => {
      const lines = block.split('\n');
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const rawLine of lines) {
        const line = rawLine.replace(/\r$/, '');
        if (line.startsWith('event:')) {
          eventName = line.slice('event:'.length).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice('data:'.length).trim());
        }
      }

      if (dataLines.length === 0) return;
      const rawJson = dataLines.join('\n');
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return;
      }

      if (eventName === 'meta') {
        params.onMeta?.(parsed as unknown as IntelligenceStreamMeta);
      } else if (eventName === 'status') {
        params.onStatus?.(parsed as unknown as IntelligenceStreamStatus);
      } else if (eventName === 'chunk') {
        if (typeof parsed.text === 'string') {
          params.onChunk(parsed.text);
        }
      } else if (eventName === 'error') {
        const info = sanitizeUserErrorMessage(
          typeof parsed.error === 'string' ? parsed.error : rawJson
        );
        throw new IntelligenceClientError({
          code: (parsed.code as IntelligenceErrorCode | undefined) ?? info.code,
          statusCode: info.statusCode,
          retryable:
            typeof parsed.retryable === 'boolean' ? parsed.retryable : info.retryable,
          userMessage: info.userMessage,
          modelUsed: typeof parsed.modelUsed === 'string' ? parsed.modelUsed : undefined,
        });
      } else if (eventName === 'done') {
        params.onDone?.(parsed as unknown as IntelligenceStreamDone);
      }
    };

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, {stream: true});

      let sepIdx = buffer.indexOf('\n\n');
      while (sepIdx !== -1) {
        const block = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        if (block.trim().length > 0) {
          dispatchBlock(block);
        }
        sepIdx = buffer.indexOf('\n\n');
      }
    }

    if (buffer.trim().length > 0) {
      dispatchBlock(buffer);
    }
  } catch (err) {
    if (timedOut) {
      throw new IntelligenceClientError(sanitizeUserErrorMessage('Request timed out', 504));
    }
    if ((err as Error)?.name === 'AbortError' && params.signal?.aborted) {
      throw err;
    }
    throw normalizeClientIntelligenceError(err);
  } finally {
    clearTimeout(timeoutHandle);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}

function getStorageKey(uid: string, businessId: string): string {
  return `bizora:intelligence:v1:${uid}:${businessId}`;
}

export function loadIntelligenceConversations(
  uid: string | null | undefined,
  businessId: string | null | undefined
): IntelligenceConversation[] {
  if (!uid || !businessId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid, businessId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is IntelligenceConversation =>
        Boolean(c) &&
        typeof c === 'object' &&
        typeof (c as IntelligenceConversation).id === 'string' &&
        (c as IntelligenceConversation).businessId === businessId &&
        Array.isArray((c as IntelligenceConversation).messages)
    );
  } catch {
    return [];
  }
}

export function saveIntelligenceConversations(
  uid: string | null | undefined,
  businessId: string | null | undefined,
  conversations: IntelligenceConversation[]
): void {
  if (!uid || !businessId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getStorageKey(uid, businessId),
      JSON.stringify(conversations.slice(0, 30))
    );
  } catch {
    // Ignore localStorage quota failures gracefully
  }
}

export interface IntelligenceSessionState {
  activeConversationId: string | null;
  period: IntelligencePeriod;
  draftInput: string;
}

const VALID_PERIODS: ReadonlySet<string> = new Set([
  'today',
  'this_week',
  'this_month',
  'last_month',
  'this_year',
]);

function getSessionStorageKey(uid: string, businessId: string): string {
  return `bizora:intelligence:session:v1:${uid}:${businessId}`;
}

export function loadIntelligenceSessionState(
  uid: string | null | undefined,
  businessId: string | null | undefined
): IntelligenceSessionState | null {
  if (!uid || !businessId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getSessionStorageKey(uid, businessId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<IntelligenceSessionState> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      activeConversationId:
        typeof parsed.activeConversationId === 'string' ? parsed.activeConversationId : null,
      period:
        typeof parsed.period === 'string' && VALID_PERIODS.has(parsed.period)
          ? (parsed.period as IntelligencePeriod)
          : 'this_month',
      draftInput: typeof parsed.draftInput === 'string' ? parsed.draftInput : '',
    };
  } catch {
    return null;
  }
}

export function saveIntelligenceSessionState(
  uid: string | null | undefined,
  businessId: string | null | undefined,
  state: IntelligenceSessionState
): void {
  if (!uid || !businessId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getSessionStorageKey(uid, businessId),
      JSON.stringify({
        activeConversationId: state.activeConversationId,
        period: state.period,
        draftInput: state.draftInput.slice(0, 4000),
      })
    );
  } catch {
    // Ignore localStorage quota failures gracefully
  }
}

export function deriveConversationTitle(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  if (!clean) return 'New conversation';
  return clean.length > 48 ? `${clean.slice(0, 45)}…` : clean;
}

export function createEmptyConversation(businessId: string): IntelligenceConversation {
  const now = new Date().toISOString();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `conv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    businessId,
    title: 'New conversation',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function createMessageId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export type {IntelligenceChatMessage, IntelligenceConversation};
