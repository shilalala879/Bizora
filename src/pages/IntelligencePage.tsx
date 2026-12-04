import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUp,
  BarChart3,
  Boxes,
  Check,
  Copy,
  Eraser,
  History,
  Loader2,
  MessageSquarePlus,
  Pencil,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useToast} from '../contexts/ToastContext';
import {formatDateTimeIST, formatMoney} from '../lib/inventoryMath';
import type {
  BizoraContextSnapshot,
  IntelligenceChatMessage,
  IntelligenceConversation,
  IntelligenceModuleKey,
  IntelligencePeriod,
} from '../lib/intelligenceMath';
import {
  createEmptyConversation,
  createMessageId,
  deriveConversationTitle,
  fetchIntelligenceOverview,
  loadIntelligenceConversations,
  normalizeClientIntelligenceError,
  saveIntelligenceConversations,
  streamIntelligenceChat,
  type IntelligenceModelInfo,
} from '../lib/intelligenceService';

const PERIOD_OPTIONS: ReadonlyArray<{value: IntelligencePeriod; label: string}> = [
  {value: 'today', label: 'Today'},
  {value: 'this_week', label: 'This week'},
  {value: 'this_month', label: 'This month'},
  {value: 'last_month', label: 'Last month'},
  {value: 'this_year', label: 'This year'},
];

const MODULE_LABELS: Record<IntelligenceModuleKey, string> = {
  overview: 'Overview',
  sales: 'Sales & P&L',
  expenses: 'Expenses',
  inventory: 'Inventory',
};

const SUGGESTED_STARTERS: ReadonlyArray<{
  category: string;
  moduleKey: IntelligenceModuleKey;
  title: string;
  prompt: string;
}> = [
  {
    category: 'Business Overview',
    moduleKey: 'overview',
    title: 'Executive performance review',
    prompt:
      'Give me an executive overview of how my business is performing this period compared to the previous period, including strengths, risks, and priority next steps.',
  },
  {
    category: 'Sales & Revenue',
    moduleKey: 'sales',
    title: 'Sales, profit & unpaid invoices',
    prompt:
      'Analyze my confirmed sales, gross and net profit margins, top-selling products, and any unpaid invoices or receivables I should follow up on.',
  },
  {
    category: 'Expenses',
    moduleKey: 'expenses',
    title: 'Cost & expense breakdown',
    prompt:
      'Break down my operating expenses by category, compare spending against the previous period, and point out where costs can be tightened.',
  },
  {
    category: 'Inventory',
    moduleKey: 'inventory',
    title: 'Stock risks & margin check',
    prompt:
      'Review my inventory valuation, out-of-stock or low-stock products, and any items with thin profit margins that need attention.',
  },
];

function renderInlineFormatting(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-indigo-700 dark:bg-slate-800 dark:text-cyan-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function SafeMarkdown({content}: {content: string}) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4
          key={`h3-${i}`}
          className="mt-3 text-sm font-semibold text-slate-900 first:mt-0 dark:text-slate-100"
        >
          {renderInlineFormatting(trimmed.slice(4))}
        </h4>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3
          key={`h2-${i}`}
          className="mt-4 font-display text-[15px] font-bold text-slate-900 first:mt-0 dark:text-white"
        >
          {renderInlineFormatting(trimmed.slice(3))}
        </h3>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h2
          key={`h1-${i}`}
          className="mt-4 font-display text-base font-bold text-slate-900 first:mt-0 dark:text-white"
        >
          {renderInlineFormatting(trimmed.slice(2))}
        </h2>
      );
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className="my-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className="my-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="my-2 text-sm leading-relaxed text-slate-700 first:mt-0 dark:text-slate-200">
        {renderInlineFormatting(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="space-y-1">{blocks}</div>;
}

export function IntelligencePage() {
  const {user} = useAuth();
  const {selectedBusiness} = useBusiness();
  const {addToast} = useToast();

  const businessId = selectedBusiness?.id ?? null;
  const uid = user?.uid ?? null;
  const currencySymbol = selectedBusiness?.currency_symbol || '₹';

  const [period, setPeriod] = useState<IntelligencePeriod>('this_month');
  const [snapshot, setSnapshot] = useState<BizoraContextSnapshot | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean>(true);
  const [modelInfo, setModelInfo] = useState<IntelligenceModelInfo | null>(null);
  const [overviewLoading, setOverviewLoading] = useState<boolean>(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [conversations, setConversations] = useState<IntelligenceConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState<boolean>(false);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string>('');

  const [input, setInput] = useState<string>('');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamingStatus, setStreamingStatus] = useState<string>(
    'Analyzing your verified business records…'
  );
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const requestInFlightRef = useRef<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Load business-scoped conversations when user or active business changes
  useEffect(() => {
    abortRef.current?.abort();
    requestInFlightRef.current = false;
    setIsStreaming(false);

    if (!uid || !businessId) {
      setConversations([]);
      setActiveConversationId(null);
      return;
    }

    const loaded = loadIntelligenceConversations(uid, businessId);
    if (loaded.length > 0) {
      setConversations(loaded);
      setActiveConversationId(loaded[0].id);
    } else {
      const fresh = createEmptyConversation(businessId);
      setConversations([fresh]);
      setActiveConversationId(fresh.id);
    }
    setEditingConvId(null);
    setMobileHistoryOpen(false);
  }, [uid, businessId]);

  // Persist conversations per owner and business
  useEffect(() => {
    if (!uid || !businessId || conversations.length === 0) return;
    saveIntelligenceConversations(uid, businessId, conversations);
  }, [uid, businessId, conversations]);

  const loadSnapshot = useCallback(async () => {
    if (!businessId) return;
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const res = await fetchIntelligenceOverview({businessId, period});
      setSnapshot(res.snapshot);
      setAiConfigured(res.aiConfigured);
      setModelInfo(res.modelInfo ?? null);
    } catch (err) {
      const clientErr = normalizeClientIntelligenceError(err);
      setOverviewError(clientErr.message);
    } finally {
      setOverviewLoading(false);
    }
  }, [businessId, period]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const activeConversation = useMemo(
    () =>
      conversations.find((c) => c.id === activeConversationId) ?? conversations[0] ?? null,
    [conversations, activeConversationId]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'});
  }, [activeConversation?.messages.length, isStreaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      requestInFlightRef.current = false;
    };
  }, []);

  const handleNewChat = () => {
    if (!businessId || isStreaming) return;
    const existingEmpty = conversations.find((c) => c.messages.length === 0);
    if (existingEmpty) {
      setActiveConversationId(existingEmpty.id);
      setMobileHistoryOpen(false);
      return;
    }
    const fresh = createEmptyConversation(businessId);
    setConversations((prev) => [fresh, ...prev]);
    setActiveConversationId(fresh.id);
    setMobileHistoryOpen(false);
  };

  const handleDeleteConversation = (convId: string) => {
    if (!businessId || isStreaming) return;
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== convId);
      if (remaining.length === 0) {
        const fresh = createEmptyConversation(businessId);
        setActiveConversationId(fresh.id);
        return [fresh];
      }
      if (activeConversationId === convId) {
        setActiveConversationId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleClearCurrentChat = () => {
    if (!activeConversation || isStreaming) return;
    const now = new Date().toISOString();
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {...c, title: 'New conversation', updatedAt: now, messages: []}
          : c
      )
    );
  };

  const handleCommitRename = (convId: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? {...c, title: trimmed.slice(0, 60)} : c))
      );
    }
    setEditingConvId(null);
    setEditingTitle('');
  };

  const sendPrompt = async (rawPrompt: string, options?: {replaceLastAssistant?: boolean}) => {
    const prompt = rawPrompt.trim();
    if (
      !prompt ||
      !businessId ||
      !activeConversation ||
      isStreaming ||
      requestInFlightRef.current
    ) {
      return;
    }

    // Synchronous lock to prevent duplicate requests from rapid clicks or Enter repeats
    requestInFlightRef.current = true;

    const convId = activeConversation.id;
    const baseMessages = options?.replaceLastAssistant
      ? activeConversation.messages.slice(0, -1)
      : activeConversation.messages;

    const historyForApi = baseMessages
      .filter((m) => !m.error && m.content.trim().length > 0)
      .slice(-14)
      .map((m) => ({role: m.role, content: m.content}));

    const now = new Date().toISOString();
    const userMsg: IntelligenceChatMessage | null = options?.replaceLastAssistant
      ? null
      : {
          id: createMessageId(),
          role: 'user',
          content: prompt,
          createdAt: now,
          period,
        };

    const assistantMsgId = createMessageId();
    const placeholderAssistant: IntelligenceChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now,
      period,
    };

    const updatedMessages = userMsg
      ? [...baseMessages, userMsg, placeholderAssistant]
      : [...baseMessages, placeholderAssistant];

    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              title:
                c.messages.length === 0 || c.title === 'New conversation'
                  ? deriveConversationTitle(prompt)
                  : c.title,
              updatedAt: now,
              messages: updatedMessages,
            }
          : c
      )
    );

    if (!options?.replaceLastAssistant) {
      setInput('');
    }
    setStreamingStatus('Checking AI availability and business records…');
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamIntelligenceChat({
        businessId,
        prompt,
        period,
        history: historyForApi,
        signal: controller.signal,
        onMeta: (meta) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            modulesUsed: meta.modulesLoaded,
                            followUpQuestions: meta.followUpQuestions,
                            modelUsed: meta.modelUsed,
                            fallbackUsed: meta.fallbackUsed,
                          }
                        : m
                    ),
                  }
                : c
            )
          );
        },
        onStatus: (statusUpdate) => {
          setStreamingStatus(statusUpdate.message);
          if (statusUpdate.fallbackUsed) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === convId
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === assistantMsgId
                          ? {
                              ...m,
                              modelUsed: statusUpdate.model,
                              fallbackUsed: true,
                            }
                          : m
                      ),
                    }
                  : c
              )
            );
          }
        },
        onChunk: (delta) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    updatedAt: new Date().toISOString(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? {...m, content: m.content + delta} : m
                    ),
                  }
                : c
            )
          );
        },
        onDone: (doneMeta) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    updatedAt: new Date().toISOString(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            createdAt: new Date().toISOString(),
                            ...(doneMeta.modelUsed ? {modelUsed: doneMeta.modelUsed} : {}),
                            ...(typeof doneMeta.fallbackUsed === 'boolean'
                              ? {fallbackUsed: doneMeta.fallbackUsed}
                              : {}),
                            ...(doneMeta.fallbackReason
                              ? {fallbackReason: doneMeta.fallbackReason}
                              : {}),
                          }
                        : m
                    ),
                  }
                : c
            )
          );
        },
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId && !m.content
                      ? {...m, content: 'Response stopped.'}
                      : m
                  ),
                }
              : c
          )
        );
      } else {
        const clientErr = normalizeClientIntelligenceError(err);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? {
                          ...m,
                          error: clientErr.message,
                          errorCode: clientErr.code,
                          retryable: clientErr.retryable,
                          ...(clientErr.modelUsed ? {modelUsed: clientErr.modelUsed} : {}),
                        }
                      : m
                  ),
                }
              : c
          )
        );
      }
    } finally {
      requestInFlightRef.current = false;
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleRegenerateLast = () => {
    if (!activeConversation || isStreaming || requestInFlightRef.current) return;
    const msgs = activeConversation.messages;
    if (msgs.length < 2) return;
    const last = msgs[msgs.length - 1];
    const prevUser = msgs[msgs.length - 2];
    if (last.role !== 'assistant' || prevUser.role !== 'user') return;
    void sendPrompt(prevUser.content, {replaceLastAssistant: true});
  };

  const handleRestoreFailedPromptToInput = (userPrompt: string) => {
    setInput(userPrompt);
    textareaRef.current?.focus();
  };

  const handleCopyMessage = async (msg: IntelligenceChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMessageId(msg.id);
      addToast({type: 'success', title: 'Copied analysis to clipboard'});
      setTimeout(() => {
        setCopiedMessageId((prev) => (prev === msg.id ? null : prev));
      }, 2000);
    } catch {
      addToast({type: 'error', title: 'Could not copy text'});
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isStreaming) {
        void sendPrompt(input);
      }
    }
  };

  if (!selectedBusiness) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
          Select a business to launch Bizora Intelligence
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Your AI advisor analyzes data strictly for the active business workspace.
        </p>
      </div>
    );
  }

  const renderHistorySidebar = () => (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 p-3 dark:border-slate-800">
        <button
          type="button"
          onClick={handleNewChat}
          disabled={isStreaming}
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#0f172a] via-indigo-700 to-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-50 dark:from-indigo-600 dark:via-blue-600 dark:to-cyan-600"
        >
          <MessageSquarePlus className="h-4 w-4" />
          <span>New chat</span>
        </button>
      </div>

      <div className="flex items-center justify-between px-3 pt-3 pb-1.5">
        <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
          Conversations
        </span>
        <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
          {conversations.length}
        </span>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {conversations.map((conv) => {
          const isActive = conv.id === activeConversation?.id;
          const isEditing = editingConvId === conv.id;
          return (
            <div
              key={conv.id}
              className={`group rounded-lg border transition-colors ${
                isActive
                  ? 'border-indigo-200 bg-indigo-50/70 dark:border-indigo-800/70 dark:bg-indigo-950/40'
                  : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              {isEditing ? (
                <div className="flex items-center gap-1 p-1.5">
                  <input
                    type="text"
                    value={editingTitle}
                    onChange={(e) => setEditingTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCommitRename(conv.id);
                      if (e.key === 'Escape') setEditingConvId(null);
                    }}
                    autoFocus
                    aria-label="Rename conversation"
                    className="min-w-0 flex-1 rounded border border-indigo-400 bg-white px-2 py-1 text-xs text-slate-900 outline-none dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleCommitRename(conv.id)}
                    aria-label="Save title"
                    className="rounded p-1 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1 px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConversationId(conv.id);
                      setMobileHistoryOpen(false);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p
                      className={`truncate text-xs font-medium ${
                        isActive
                          ? 'text-indigo-800 dark:text-indigo-200'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {conv.title}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-slate-400 dark:text-slate-500">
                      {conv.messages.length}{' '}
                      {conv.messages.length === 1 ? 'message' : 'messages'}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingConvId(conv.id);
                        setEditingTitle(conv.title);
                      }}
                      aria-label="Rename conversation"
                      className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteConversation(conv.id)}
                      disabled={isStreaming}
                      aria-label="Delete conversation"
                      className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-slate-200 p-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
          <p className="leading-snug">
            Scoped strictly to <span className="font-semibold">{selectedBusiness.name}</span>.
            Phase 1 read-only access.
          </p>
        </div>
      </div>
    </div>
  );

  const hasEmptyData =
    snapshot &&
    !snapshot.dataCompleteness.hasSalesData &&
    !snapshot.dataCompleteness.hasExpenseData &&
    !snapshot.dataCompleteness.hasInventoryData;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      {/* Top Intelligence Header */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-[#0b132b] via-[#14213d] to-[#1e1b4b] p-5 text-white shadow-sm dark:border-slate-800">
        <div className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-violet-500/15 blur-3xl" />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Bizora Intelligence</span>
              </span>
              <span className="inline-flex items-center rounded-lg border border-violet-300/25 bg-violet-400/10 px-2 py-1 text-[11px] font-medium text-violet-200">
                Phase 1 · Read-Only
              </span>
              <span className="inline-flex items-center rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-100">
                {selectedBusiness.name} · {selectedBusiness.currency}
              </span>
            </div>
            <h1 className="mt-2.5 font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
              Your Business. Understood. Your Growth. Guided.
            </h1>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              Ask questions about your verified Overview, Sales &amp; P&amp;L, Expenses, and Inventory
              for {selectedBusiness.name}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Analysis period"
              className="flex flex-wrap items-center gap-1 rounded-xl border border-white/15 bg-white/10 p-1 backdrop-blur-sm"
            >
              {PERIOD_OPTIONS.map((opt) => {
                const active = period === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPeriod(opt.value)}
                    disabled={isStreaming}
                    className={`min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-cyan-400 text-slate-950 font-semibold'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void loadSnapshot()}
              disabled={overviewLoading}
              aria-label="Refresh business snapshot"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${overviewLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 lg:hidden"
            >
              <History className="h-3.5 w-3.5" />
              <span>History</span>
            </button>
          </div>
        </div>

        {/* Live Business Snapshot Strip */}
        <div className="relative mt-4 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-4 lg:grid-cols-4">
          <SnapshotMiniCard
            label="Net Revenue"
            value={
              snapshot?.sales
                ? formatMoney(snapshot.sales.netRevenueExclTax, currencySymbol)
                : '—'
            }
            sub={
              snapshot?.sales
                ? snapshot.sales.revenueChangePercent !== null
                  ? `${snapshot.sales.revenueChangePercent >= 0 ? '+' : ''}${snapshot.sales.revenueChangePercent}% vs prior`
                  : `${snapshot.sales.confirmedSalesCount} confirmed sales`
                : overviewLoading
                  ? 'Loading…'
                  : 'No data'
            }
          />
          <SnapshotMiniCard
            label="Net Profit"
            value={
              snapshot?.sales ? formatMoney(snapshot.sales.netProfit, currencySymbol) : '—'
            }
            sub={
              snapshot?.sales?.netMarginPercent !== null && snapshot?.sales
                ? `${snapshot.sales.netMarginPercent}% net margin`
                : 'Revenue minus COGS & expenses'
            }
          />
          <SnapshotMiniCard
            label="Operating Expenses"
            value={
              snapshot?.expenses
                ? formatMoney(snapshot.expenses.totalAmountExclTax, currencySymbol)
                : '—'
            }
            sub={
              snapshot?.expenses
                ? `${snapshot.expenses.entriesCount} entries in period`
                : overviewLoading
                  ? 'Loading…'
                  : 'No data'
            }
          />
          <SnapshotMiniCard
            label="Inventory Valuation"
            value={
              snapshot?.inventory
                ? formatMoney(snapshot.inventory.totalStockValuation, currencySymbol)
                : '—'
            }
            sub={
              snapshot?.inventory
                ? `${snapshot.inventory.lowStockCount} low · ${snapshot.inventory.outOfStockCount} out`
                : overviewLoading
                  ? 'Loading…'
                  : 'No data'
            }
          />
        </div>
      </section>

      {/* Configuration or Snapshot Error Notices */}
      {!aiConfigured && (
        <div
          role="status"
          className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-semibold">Gemini API key is not configured on the server</p>
              <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                Add your server Gemini API key in <strong>Settings &gt; Secrets</strong> and restart
                the server to enable live AI responses.
              </p>
            </div>
          </div>
        </div>
      )}

      {aiConfigured && modelInfo?.primaryAvailable === false && modelInfo.statusMessage && (
        <div
          role="status"
          className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-semibold">
                Model availability notice ({modelInfo.primaryModel})
              </p>
              <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                {modelInfo.statusMessage}
                {modelInfo.fallbackModel
                  ? ` Configured compatible fallback: ${modelInfo.fallbackModel}.`
                  : ''}
              </p>
            </div>
          </div>
        </div>
      )}

      {overviewError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{overviewError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            className="rounded-lg border border-rose-300 px-2.5 py-1 font-semibold hover:bg-rose-100 dark:border-rose-800 dark:hover:bg-rose-900/50"
          >
            Retry
          </button>
        </div>
      )}

      {/* Workspace Container: History Sidebar + Conversational Workspace */}
      <div className="flex min-h-[620px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {/* Desktop Conversations Sidebar */}
        <aside className="hidden w-72 shrink-0 border-r border-slate-200 bg-slate-50/70 lg:block dark:border-slate-800 dark:bg-slate-950/40">
          {renderHistorySidebar()}
        </aside>

        {/* Mobile History Drawer */}
        {mobileHistoryOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
            <div
              className="fixed inset-0 bg-slate-950/50"
              onClick={() => setMobileHistoryOpen(false)}
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Chat history
                </span>
                <button
                  type="button"
                  onClick={() => setMobileHistoryOpen(false)}
                  aria-label="Close chat history"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderHistorySidebar()}
            </aside>
          </div>
        )}

        {/* Main Chat Pane */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Chat Top Sub-bar */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {activeConversation?.title || 'New conversation'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Period: {snapshot?.periodWindow.label ?? PERIOD_OPTIONS.find((p) => p.value === period)?.label}
              </p>
            </div>
            {activeConversation && activeConversation.messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearCurrentChat}
                disabled={isStreaming}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Clear chat</span>
              </button>
            )}
          </div>

          {/* Message Feed or Welcome Screen */}
          <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            {!activeConversation || activeConversation.messages.length === 0 ? (
              <div className="mx-auto max-w-3xl space-y-6 py-4">
                <div className="text-center">
                  <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-blue-600 to-cyan-500 text-white shadow-sm">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
                    Ask Bizora Intelligence about {selectedBusiness.name}
                  </h2>
                  <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Phase 1 connects read-only to your verified Business Overview, Sales &amp;
                    Profit/Loss, Expenses, and Inventory records. Numbers are never invented.
                  </p>
                </div>

                {hasEmptyData && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Limited records in {snapshot?.periodWindow.label}
                    </p>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">
                      Your business has no confirmed sales, expenses, or active inventory items in
                      this window yet. Add records first for deeper financial insights:
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        to="/products"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400"
                      >
                        Add Products →
                      </Link>
                      <Link
                        to="/sales/new"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400"
                      >
                        Create Sale →
                      </Link>
                      <Link
                        to="/expenses"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400"
                      >
                        Record Expense →
                      </Link>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {SUGGESTED_STARTERS.map((starter) => {
                    const Icon =
                      starter.moduleKey === 'sales'
                        ? TrendingUp
                        : starter.moduleKey === 'expenses'
                          ? Receipt
                          : starter.moduleKey === 'inventory'
                            ? Boxes
                            : BarChart3;
                    return (
                      <button
                        key={starter.category}
                        type="button"
                        onClick={() => void sendPrompt(starter.prompt)}
                        disabled={isStreaming}
                        className="group flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-indigo-400 hover:bg-indigo-50/40 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-cyan-500/60 dark:hover:bg-slate-800/60"
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-cyan-400">
                          <Icon className="h-4 w-4" />
                          <span>{starter.category}</span>
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {starter.title}
                        </p>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {starter.prompt}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-5">
                {activeConversation.messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  const isLastMessage = idx === activeConversation.messages.length - 1;
                  const showTyping = !isUser && isStreaming && isLastMessage && !msg.content && !msg.error;

                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-gradient-to-br from-[#0f172a] to-indigo-800 px-4 py-3 text-sm text-white shadow-sm dark:from-indigo-600 dark:to-blue-700">
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                          <p className="mt-1.5 text-right text-[10px] text-indigo-200/80">
                            {formatDateTimeIST(msg.createdAt)}
                          </p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-blue-600 to-cyan-500 text-white shadow-sm">
                        <Sparkles className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50/70 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              Bizora Intelligence
                            </span>
                            {msg.modulesUsed?.map((mod) => (
                              <span
                                key={mod}
                                className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/50 dark:text-cyan-300"
                              >
                                {MODULE_LABELS[mod]}
                              </span>
                            ))}
                          </div>
                          <span className="text-[10px] text-slate-400 dark:text-slate-500">
                            {formatDateTimeIST(msg.createdAt)}
                          </span>
                        </div>

                        {msg.fallbackUsed && msg.modelUsed && (
                          <div className="mb-2.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                            {msg.fallbackReason ??
                              `Primary model was temporarily unavailable; answered using compatible model (${msg.modelUsed}).`}
                          </div>
                        )}

                        {msg.error ? (
                          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                            <p className="font-medium leading-relaxed">{msg.error}</p>
                            {isLastMessage && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                {msg.retryable !== false && (
                                  <button
                                    type="button"
                                    onClick={handleRegenerateLast}
                                    disabled={isStreaming}
                                    className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/50"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Retry</span>
                                  </button>
                                )}
                                {idx > 0 &&
                                  activeConversation.messages[idx - 1]?.role === 'user' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRestoreFailedPromptToInput(
                                          activeConversation.messages[idx - 1].content
                                        )
                                      }
                                      disabled={isStreaming}
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      <Pencil className="h-3 w-3" />
                                      <span>Edit &amp; resend</span>
                                    </button>
                                  )}
                              </div>
                            )}
                          </div>
                        ) : showTyping ? (
                          <div className="flex items-center gap-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-cyan-400" />
                            <span>{streamingStatus}</span>
                          </div>
                        ) : (
                          <div>
                            <SafeMarkdown content={msg.content} />
                            {isStreaming && isLastMessage && (
                              <span className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-cyan-500 align-middle" />
                            )}
                          </div>
                        )}

                        {!msg.error && msg.content && !(isStreaming && isLastMessage) && (
                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg)}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                              {copiedMessageId === msg.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-500" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                            {isLastMessage && (
                              <button
                                type="button"
                                onClick={handleRegenerateLast}
                                disabled={isStreaming}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Regenerate</span>
                              </button>
                            )}
                          </div>
                        )}

                        {isLastMessage &&
                          !isStreaming &&
                          !msg.error &&
                          msg.followUpQuestions &&
                          msg.followUpQuestions.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {msg.followUpQuestions.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  onClick={() => void sendPrompt(q)}
                                  className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-left text-[11px] font-medium text-indigo-700 transition hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300 dark:hover:border-cyan-500/60 dark:hover:bg-slate-800"
                                >
                                  {q}
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Prompt Composer */}
          <div className="border-t border-slate-200 bg-slate-50/70 p-3 sm:px-6 sm:py-4 dark:border-slate-800 dark:bg-slate-950/50">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (input.trim() && !isStreaming) {
                  void sendPrompt(input);
                }
              }}
              className="mx-auto max-w-3xl"
            >
              <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xs focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:focus-within:border-cyan-500">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  disabled={isStreaming}
                  placeholder={`Ask about ${selectedBusiness.name}'s sales, expenses, profit, or stock…`}
                  aria-label="Ask Bizora Intelligence"
                  className="max-h-40 min-h-[38px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-slate-900 placeholder-slate-400 outline-none disabled:opacity-60 dark:text-slate-100 dark:placeholder-slate-500"
                />
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    aria-label="Stop generating"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    aria-label="Send question"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-[#0f172a] via-indigo-700 to-blue-600 text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 dark:from-indigo-600 dark:to-cyan-600"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                )}
              </div>
              <p className="mt-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
                Phase 1 read-only advisory grounded in verified Bizora records ({selectedBusiness.currency}).
                Press Enter to send, Shift+Enter for new line.
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

function SnapshotMiniCard({label, value, sub}: {label: string; value: string; sub: string}) {
  return (
    <div className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 backdrop-blur-sm">
      <p className="text-[11px] font-medium text-slate-300">{label}</p>
      <p className="mt-0.5 font-mono text-base font-semibold tracking-tight text-white tabular-nums sm:text-lg">
        {value}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-cyan-200/80">{sub}</p>
    </div>
  );
}
