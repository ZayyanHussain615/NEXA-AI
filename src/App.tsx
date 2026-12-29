import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Menu,
  PanelLeftOpen,
  Settings,
  SquarePen,
} from 'lucide-react';
import type {
  AppSettings,
  AssistantMode,
  AttachmentPayload,
  ChatMessage,
  Conversation,
  HealthStatus,
  MemoryItem,
  ProviderId,
  ProvidersSnapshot,
  RobotState,
  SourceCitation,
} from './types';
import {
  buildFallbackTitle,
  formatMemoriesForPrompt,
  generateId,
  stripMarkdownForSpeech,
} from './utils/chatLogic';
import {
  loadActiveConversationId,
  loadConversations,
  loadMemories,
  loadSettings,
  saveActiveConversationId,
  saveConversations,
  saveMemories,
  saveSettings,
} from './utils/storage';
import { Sidebar } from './components/Sidebar';
import { WelcomeScreen } from './components/WelcomeScreen';
import { MessageItem } from './components/MessageItem';
import { ChatComposer } from './components/ChatComposer';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';

const BACKDROP_URL = '/src/assets/images/nexus_night_backdrop_1798454060167.jpg';

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadConversations()
  );
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = loadActiveConversationId();
    const list = loadConversations();
    if (saved && list.some((c) => c.id === saved)) return saved;
    return null;
  });
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [mode, setMode] = useState<AssistantMode>('auto');
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentPayload[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [robotState, setRobotState] = useState<RobotState>('idle');

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [providersSnapshot, setProvidersSnapshot] = useState<ProvidersSnapshot | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  const [ttsStatus, setTtsStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [activeTtsId, setActiveTtsId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const happyTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldStickBottomRef = useRef(true);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  // Persist data to localStorage
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveMemories(memories);
  }, [memories]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveActiveConversationId(activeId);
  }, [activeId]);

  // Apply theme & Tailwind dark class cleanly
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-theme', settings.theme);
    if (settings.theme === 'daylight') {
      html.classList.remove('dark');
    } else {
      html.classList.add('dark');
    }
  }, [settings.theme]);

  // Fetch real server AI connection & provider usage status
  const checkHealth = useCallback(async () => {
    setIsCheckingHealth(true);
    try {
      const [healthRes, provRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/providers'),
      ]);
      if (healthRes.ok) {
        const data = (await healthRes.json()) as HealthStatus;
        setHealth(data);
        if (data.providersSnapshot) setProvidersSnapshot(data.providersSnapshot);
      }
      if (provRes.ok) {
        const snap = (await provRes.json()) as ProvidersSnapshot;
        setProvidersSnapshot(snap);
      }
    } catch {
      setHealth({
        configured: false,
        status: 'error',
        model: 'gemini-helium',
        searchGrounding: false,
        checkedAt: Date.now(),
        message: 'Could not reach the NEXUS AI server.',
      });
    } finally {
      setIsCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  // Robot typing reaction when user enters text while idle
  useEffect(() => {
    if (isStreaming || robotState === 'responding' || robotState === 'error') {
      return;
    }
    setRobotState(input.trim().length > 0 ? 'typing' : 'idle');
  }, [input, isStreaming, robotState]);

  // Smart auto-scroll during streaming
  useEffect(() => {
    if (shouldStickBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
    }
  }, [activeConversation?.messages, isStreaming]);

  // Cleanup timers and speech synthesis on unmount
  useEffect(() => {
    return () => {
      if (happyTimerRef.current) window.clearTimeout(happyTimerRef.current);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  const triggerRobotReaction = useCallback((next: 'responding' | 'error') => {
    if (happyTimerRef.current) window.clearTimeout(happyTimerRef.current);
    setRobotState(next);
    happyTimerRef.current = window.setTimeout(() => {
      setRobotState('idle');
    }, next === 'responding' ? 2100 : 2800);
  }, []);

  // Text-to-speech controls
  const stopSpeech = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTtsStatus('idle');
    setActiveTtsId(null);
  }, []);

  const speakMessage = useCallback(
    (msg: ChatMessage) => {
      if (!('speechSynthesis' in window) || !msg.content) return;
      window.speechSynthesis.cancel();
      const plain = stripMarkdownForSpeech(msg.content);
      if (!plain) return;
      const utter = new SpeechSynthesisUtterance(plain);
      utter.rate = settings.speechRate;
      utter.pitch = settings.speechPitch;
      if (settings.voiceName) {
        const match = window.speechSynthesis
          .getVoices()
          .find((v) => v.name === settings.voiceName);
        if (match) utter.voice = match;
      }
      utter.onend = () => {
        setTtsStatus('idle');
        setActiveTtsId(null);
      };
      utter.onerror = () => {
        setTtsStatus('idle');
        setActiveTtsId(null);
      };
      setActiveTtsId(msg.id);
      setTtsStatus('playing');
      window.speechSynthesis.speak(utter);
    },
    [settings.speechRate, settings.speechPitch, settings.voiceName]
  );

  const togglePauseSpeech = useCallback(() => {
    if (!('speechSynthesis' in window)) return;
    if (ttsStatus === 'playing') {
      window.speechSynthesis.pause();
      setTtsStatus('paused');
    } else if (ttsStatus === 'paused') {
      window.speechSynthesis.resume();
      setTtsStatus('playing');
    }
  }, [ttsStatus]);

  const handleStopGeneration = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsStreaming(false);
    setRobotState('idle');
  }, []);

  const sendMessageInternal = useCallback(
    async (opts: {
      promptText: string;
      modeOverride?: AssistantMode;
      attachmentsToSend: AttachmentPayload[];
      targetConversationId?: string | null;
      reuseHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
      appendUserBubble?: boolean;
    }) => {
      const {
        promptText,
        modeOverride,
        attachmentsToSend,
        targetConversationId,
        reuseHistory,
        appendUserBubble = true,
      } = opts;

      const trimmed = promptText.trim();
      if (!trimmed && attachmentsToSend.length === 0) return;

      const activeMode = modeOverride ?? mode;
      const now = Date.now();
      let convId = targetConversationId ?? activeId;
      let isBrandNew = false;

      if (!convId || !conversations.some((c) => c.id === convId)) {
        isBrandNew = true;
        convId = generateId('conv');
      }

      const historyForApi =
        reuseHistory ??
        (conversations
          .find((c) => c.id === convId)
          ?.messages.filter((m) => !m.isError)
          .slice(-20)
          .map((m) => ({ role: m.role, content: m.content })) ?? []);

      const userMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'user',
        content: trimmed,
        createdAt: now,
        mode: activeMode,
        attachments:
          attachmentsToSend.length > 0
            ? attachmentsToSend.map(({ dataBase64: _d, textContent: _t, ...meta }) => meta)
            : undefined,
      };

      const assistantMsgId = generateId('msg');
      const placeholderAssistant: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        mode: activeMode,
      };

      if (isBrandNew) {
        const newConv: Conversation = {
          id: convId,
          title: buildFallbackTitle(trimmed || attachmentsToSend[0]?.name || 'New Chat'),
          createdAt: now,
          updatedAt: now,
          mode: activeMode,
          messages: appendUserBubble
            ? [userMsg, placeholderAssistant]
            : [placeholderAssistant],
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveId(convId);
      } else {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  updatedAt: now,
                  mode: activeMode,
                  messages: appendUserBubble
                    ? [...c.messages, userMsg, placeholderAssistant]
                    : [...c.messages, placeholderAssistant],
                }
              : c
          )
        );
      }

      setInput('');
      setAttachments([]);
      setIsStreaming(true);
      setRobotState('thinking');
      shouldStickBottomRef.current = true;
      stopSpeech();

      // Auto-generate crisp conversation title in the background for first message
      if (isBrandNew && trimmed) {
        const capturedId = convId;
        fetch('/api/title', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: trimmed }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data: { title?: string } | null) => {
            if (data?.title) {
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === capturedId ? { ...c, title: data.title! } : c
                )
              );
            }
          })
          .catch(() => {
            // Keep fallback title cleanly
          });
      }

      const controller = new AbortController();
      abortRef.current = controller;

      const updateAssistant = (updater: (m: ChatMessage) => ChatMessage) => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  updatedAt: Date.now(),
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId ? updater(m) : m
                  ),
                }
              : c
          )
        );
      };

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            mode: activeMode,
            history: historyForApi,
            attachments: attachmentsToSend.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              size: a.size,
              kind: a.kind,
              dataBase64: a.dataBase64,
              textContent: a.textContent,
            })),
            settings: {
              language: settings.language,
              responseLength: settings.responseLength,
              writingStyle: settings.writingStyle,
              memories: formatMemoriesForPrompt(memories, settings.memoryEnabled),
              allowDemoFallback: settings.allowDemoFallback !== false,
            },
          }),
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errJson?.error || `Server error (${res.status})`);
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error('Streaming response is unavailable.');
        }

        const decoder = new TextDecoder();
        let buffer = '';
        let accumulatedText = '';
        let finalSources: SourceCitation[] = [];
        let searchUsed = false;
        let searchNotice: string | undefined;
        let encounteredError = false;

        while (true) {
          const { value: chunk, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(chunk, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const rawEvent of events) {
            const lines = rawEvent.split('\n');
            let eventType = 'message';
            let dataLine = '';
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventType = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLine += line.slice(5).trim();
              }
            }
            if (!dataLine) continue;

            let payload: Record<string, unknown> = {};
            try {
              payload = JSON.parse(dataLine);
            } catch {
              continue;
            }

            if (eventType === 'meta') {
              updateAssistant((m) => ({
                ...m,
                provider: typeof payload.provider === 'string' ? (payload.provider as ProviderId) : m.provider,
                providerLabel: typeof payload.providerLabel === 'string' ? payload.providerLabel : m.providerLabel,
                modelLabel: typeof payload.model === 'string' ? payload.model : m.modelLabel,
                isDemo: Boolean(payload.isDemo),
                failoverNotice:
                  typeof payload.failoverNotice === 'string'
                    ? payload.failoverNotice
                    : m.failoverNotice,
              }));
            } else if (eventType === 'reset') {
              // Mid-stream provider failover: clear partial output in place (zero duplicate bubbles!)
              accumulatedText = '';
              updateAssistant((m) => ({
                ...m,
                content: '',
                provider: typeof payload.provider === 'string' ? (payload.provider as ProviderId) : m.provider,
                providerLabel: typeof payload.providerLabel === 'string' ? payload.providerLabel : m.providerLabel,
                modelLabel: typeof payload.model === 'string' ? payload.model : m.modelLabel,
                isDemo: Boolean(payload.isDemo),
                failoverNotice:
                  typeof payload.failoverNotice === 'string'
                    ? payload.failoverNotice
                    : m.failoverNotice,
              }));
            } else if (eventType === 'delta' && typeof payload.text === 'string') {
              accumulatedText += payload.text;
              updateAssistant((m) => ({ ...m, content: accumulatedText }));
            } else if (eventType === 'sources' && Array.isArray(payload.sources)) {
              finalSources = payload.sources as SourceCitation[];
              updateAssistant((m) => ({
                ...m,
                sources: finalSources,
                searchUsed: true,
              }));
            } else if (eventType === 'done') {
              if (typeof payload.fullText === 'string' && payload.fullText) {
                accumulatedText = payload.fullText;
              }
              if (Array.isArray(payload.sources)) {
                finalSources = payload.sources as SourceCitation[];
              }
              searchUsed = Boolean(payload.searchUsed);
              searchNotice =
                typeof payload.searchNotice === 'string'
                  ? payload.searchNotice
                  : undefined;

              updateAssistant((m) => ({
                ...m,
                content: accumulatedText || 'No response text was returned.',
                sources: finalSources.length > 0 ? finalSources : undefined,
                searchUsed,
                searchNotice,
                isDemo: Boolean(payload.isDemo),
                provider: typeof payload.provider === 'string' ? (payload.provider as ProviderId) : m.provider,
                providerLabel: typeof payload.providerLabel === 'string' ? payload.providerLabel : m.providerLabel,
                failoverNotice:
                  typeof payload.failoverNotice === 'string'
                    ? payload.failoverNotice
                    : m.failoverNotice,
                modelLabel:
                  typeof payload.model === 'string' ? payload.model : m.modelLabel,
              }));
            } else if (eventType === 'error') {
              encounteredError = true;
              const errMsg =
                typeof payload.message === 'string'
                  ? payload.message
                  : 'Unable to complete the response right now.';
              updateAssistant((m) => ({
                ...m,
                content: errMsg,
                isError: true,
              }));
              triggerRobotReaction('error');
            }
          }
        }

        if (!encounteredError) {
          triggerRobotReaction('responding');
          if (settings.autoSpeak && accumulatedText) {
            speakMessage({
              id: assistantMsgId,
              role: 'assistant',
              content: accumulatedText,
              createdAt: Date.now(),
              mode: activeMode,
            });
          }
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          // User stopped generation intentionally
          updateAssistant((m) => ({
            ...m,
            content: m.content || 'Generation stopped.',
          }));
        } else {
          const messageText =
            err instanceof Error
              ? err.message
              : 'Network error while reaching NEXUS AI.';
          updateAssistant((m) => ({
            ...m,
            content: messageText,
            isError: true,
          }));
          triggerRobotReaction('error');
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
        // Refresh provider telemetry snapshot silently
        fetch('/api/providers')
          .then((r) => (r.ok ? r.json() : null))
          .then((snap: ProvidersSnapshot | null) => {
            if (snap) setProvidersSnapshot(snap);
          })
          .catch(() => {});
      }
    },
    [
      activeId,
      conversations,
      memories,
      mode,
      settings,
      speakMessage,
      stopSpeech,
      triggerRobotReaction,
    ]
  );

  const handleSend = () => {
    if (isStreaming) return;
    sendMessageInternal({
      promptText: input,
      attachmentsToSend: attachments,
    });
  };

  const handleSelectPrompt = (prompt: string, targetMode: AssistantMode) => {
    setMode(targetMode);
    sendMessageInternal({
      promptText: prompt,
      modeOverride: targetMode,
      attachmentsToSend: [],
      targetConversationId: activeId,
    });
  };

  const handleRegenerate = () => {
    if (!activeConversation || isStreaming) return;
    const msgs = activeConversation.messages;
    const lastUserIdx = [...msgs].map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx === -1) return;
    const lastUserMsg = msgs[lastUserIdx];
    const priorHistory = msgs
      .slice(0, lastUserIdx)
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.content }));

    // Drop trailing assistant response(s) after the last user message
    const trimmedMessages = msgs.slice(0, lastUserIdx + 1);
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? { ...c, messages: trimmedMessages }
          : c
      )
    );

    sendMessageInternal({
      promptText: lastUserMsg.content,
      modeOverride: lastUserMsg.mode,
      attachmentsToSend: [],
      targetConversationId: activeConversation.id,
      reuseHistory: priorHistory,
      appendUserBubble: false,
    });
  };

  const handleNewChat = () => {
    if (isStreaming) handleStopGeneration();
    stopSpeech();
    setActiveId(null);
    setInput('');
    setAttachments([]);
    setRobotState('idle');
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
    }
  };

  const openSettings = (tab: SettingsTab = 'general') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
    if (tab === 'connection') {
      checkHealth();
    }
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldStickBottomRef.current = distanceFromBottom < 110;
  };

  const lastAssistantId = useMemo(() => {
    if (!activeConversation) return null;
    for (let i = activeConversation.messages.length - 1; i >= 0; i -= 1) {
      if (activeConversation.messages[i].role === 'assistant') {
        return activeConversation.messages[i].id;
      }
    }
    return null;
  }, [activeConversation]);

  return (
    <div
      className={`relative flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        settings.fontSize === 'large' ? 'nexus-font-large' : ''
      }`}
    >
      {/* Subtle atmospheric night workspace backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <img
          src={BACKDROP_URL}
          alt=""
          referrerPolicy="no-referrer"
          className={`h-full w-full object-cover object-center transition-opacity duration-500 ${
            settings.theme === 'daylight'
              ? 'opacity-10'
              : activeConversation
              ? 'opacity-28'
              : 'opacity-65'
          }`}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, var(--scrim-top) 0%, var(--scrim-mid) 48%, var(--scrim-bottom) 100%)',
          }}
        />
        <div
          className="absolute -top-32 left-1/4 h-[380px] w-[520px] rounded-full blur-[120px]"
          style={{ background: 'var(--ambient-violet)' }}
        />
        <div
          className="absolute right-1/5 bottom-16 h-[320px] w-[420px] rounded-full blur-[120px]"
          style={{ background: 'var(--ambient-blue)' }}
        />
      </div>

      {/* Collapsible Sidebar / Mobile Drawer */}
      <div className="relative z-20 flex h-full shrink-0">
        <Sidebar
          conversations={conversations}
          activeId={activeId}
          isOpen={sidebarOpen}
          isMobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onToggleCollapse={() => setSidebarOpen(false)}
          onNewChat={handleNewChat}
          onSelectConversation={(id) => {
            if (isStreaming) handleStopGeneration();
            stopSpeech();
            setActiveId(id);
            const found = conversations.find((c) => c.id === id);
            if (found) setMode(found.mode);
          }}
          onRenameConversation={(id, title) =>
            setConversations((prev) =>
              prev.map((c) => (c.id === id ? { ...c, title } : c))
            )
          }
          onDeleteConversation={handleDeleteConversation}
          onOpenSettings={openSettings}
        />
      </div>

      {/* Main Workspace Column */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Clean Top Header Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 px-3 backdrop-blur-md md:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {/* Mobile drawer toggle */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] md:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Desktop reopen sidebar toggle */}
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
                className="hidden h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] md:flex cursor-pointer"
              >
                <PanelLeftOpen className="h-4.5 w-4.5" />
              </button>
            )}

            <span className="truncate font-display text-sm font-semibold text-[var(--text-primary)]">
              {activeConversation ? activeConversation.title : ''}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleNewChat}
              aria-label="New chat"
              title="New chat"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <SquarePen className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => openSettings('general')}
              aria-label="Open settings"
              title="Settings"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Welcome or Conversation Stream */}
        {activeConversation ? (
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="nexus-scroll flex-1 overflow-y-auto"
          >
            <div className="mx-auto w-full max-w-3xl pt-4 pb-8">
              {activeConversation.messages.map((msg, idx) => (
                <MessageItem
                  key={msg.id}
                  message={msg}
                  isStreaming={isStreaming && idx === activeConversation.messages.length - 1}
                  isLastAssistant={msg.id === lastAssistantId}
                  ttsStatus={ttsStatus}
                  activeTtsId={activeTtsId}
                  onSpeak={speakMessage}
                  onPauseToggle={togglePauseSpeech}
                  onStopSpeech={stopSpeech}
                  onRegenerate={handleRegenerate}
                  onRetry={handleRegenerate}
                />
              ))}
              <div ref={messagesEndRef} className="h-2" />
            </div>
          </div>
        ) : (
          <WelcomeScreen
            onSelectPrompt={handleSelectPrompt}
            onTriggerUpload={() => fileInputRef.current?.click()}
          />
        )}

        {/* Docked Bottom Composer with Robot Mascot sitting directly on its top rim */}
        <footer className="shrink-0">
          <ChatComposer
            value={input}
            onChange={setInput}
            mode={mode}
            onModeChange={setMode}
            attachments={attachments}
            onAddAttachments={(items) => setAttachments((prev) => [...prev, ...items])}
            onRemoveAttachment={(id) =>
              setAttachments((prev) => prev.filter((item) => item.id !== id))
            }
            isStreaming={isStreaming}
            robotState={robotState}
            speechLang={settings.speechLang}
            onSend={handleSend}
            onStop={handleStopGeneration}
            fileInputRef={fileInputRef}
          />
        </footer>
      </main>

      {/* Settings Dialog */}
      <SettingsModal
        isOpen={settingsOpen}
        initialTab={settingsTab}
        settings={settings}
        memories={memories}
        conversations={conversations}
        health={health}
        providersSnapshot={providersSnapshot}
        isCheckingHealth={isCheckingHealth}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        onAddMemory={(item) => setMemories((prev) => [item, ...prev])}
        onUpdateMemory={(id, patch) =>
          setMemories((prev) =>
            prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
          )
        }
        onDeleteMemory={(id) =>
          setMemories((prev) => prev.filter((m) => m.id !== id))
        }
        onClearMemories={() => setMemories([])}
        onClearAllConversations={() => {
          setConversations([]);
          setActiveId(null);
        }}
        onImportBackup={(data) => {
          setConversations(data.conversations);
          setMemories(data.memories);
          setSettings(data.settings);
          setActiveId(data.conversations[0]?.id ?? null);
        }}
        onRefreshHealth={checkHealth}
      />
    </div>
  );
}
