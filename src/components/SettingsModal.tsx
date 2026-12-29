import { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Check,
  Database,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Sliders,
  Trash2,
  Upload,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  Conversation,
  HealthStatus,
  MemoryCategory,
  MemoryItem,
  ProvidersSnapshot,
  ProviderStatusState,
  ResponseLength,
  ThemeMode,
  WritingStyle,
} from '../types';
import { generateId } from '../utils/chatLogic';
import { exportBackupJson, parseBackupJson } from '../utils/storage';

export type SettingsTab = 'general' | 'voice' | 'memory' | 'history' | 'connection';

interface SettingsModalProps {
  isOpen: boolean;
  initialTab: SettingsTab;
  settings: AppSettings;
  memories: MemoryItem[];
  conversations: Conversation[];
  health: HealthStatus | null;
  providersSnapshot: ProvidersSnapshot | null;
  isCheckingHealth: boolean;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddMemory: (item: MemoryItem) => void;
  onUpdateMemory: (id: string, patch: Partial<MemoryItem>) => void;
  onDeleteMemory: (id: string) => void;
  onClearMemories: () => void;
  onClearAllConversations: () => void;
  onImportBackup: (data: {
    conversations: Conversation[];
    memories: MemoryItem[];
    settings: AppSettings;
  }) => void;
  onRefreshHealth: () => void;
}

const THEMES: Array<{ id: ThemeMode; label: string; desc: string; swatch: string }> = [
  { id: 'midnight', label: 'Midnight', desc: 'Deep navy & purple night', swatch: 'linear-gradient(135deg,#0b1026,#2d225c)' },
  { id: 'indigo', label: 'Violet Dusk', desc: 'Rich twilight violet', swatch: 'linear-gradient(135deg,#0e0a24,#432878)' },
  { id: 'obsidian', label: 'Obsidian', desc: 'Clean slate night', swatch: 'linear-gradient(135deg,#0a0d14,#1f293d)' },
  { id: 'daylight', label: 'Daylight', desc: 'Soft crisp light workspace', swatch: 'linear-gradient(135deg,#eef0fb,#ffffff)' },
];

const LANGUAGES = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'English', label: 'English' },
  { value: 'Spanish', label: 'Spanish' },
  { value: 'French', label: 'French' },
  { value: 'German', label: 'German' },
  { value: 'Arabic', label: 'Arabic' },
  { value: 'Urdu', label: 'Urdu' },
  { value: 'Hindi', label: 'Hindi' },
  { value: 'Portuguese', label: 'Portuguese' },
  { value: 'Japanese', label: 'Japanese' },
  { value: 'Chinese', label: 'Chinese (Simplified)' },
];

const SPEECH_LANGS = [
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'es-ES', label: 'Spanish' },
  { value: 'fr-FR', label: 'French' },
  { value: 'de-DE', label: 'German' },
  { value: 'ar-SA', label: 'Arabic' },
  { value: 'ur-PK', label: 'Urdu' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'pt-BR', label: 'Portuguese (BR)' },
  { value: 'ja-JP', label: 'Japanese' },
  { value: 'zh-CN', label: 'Chinese (Mandarin)' },
];

export function SettingsModal({
  isOpen,
  initialTab,
  settings,
  memories,
  conversations,
  health,
  providersSnapshot,
  isCheckingHealth,
  onClose,
  onUpdateSettings,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onClearMemories,
  onClearAllConversations,
  onImportBackup,
  onRefreshHealth,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [newMemText, setNewMemText] = useState('');
  const [newMemCategory, setNewMemCategory] = useState<MemoryCategory>('preference');
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState('');
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [confirmClearMems, setConfirmClearMems] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setConfirmClearChats(false);
      setConfirmClearMems(false);
      setImportNotice(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newMemText.trim();
    if (!text) return;
    onAddMemory({
      id: generateId('mem'),
      text,
      category: newMemCategory,
      enabled: true,
      updatedAt: Date.now(),
    });
    setNewMemText('');
  };

  const handleTestVoice = () => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(
      'Hello! I am NEXUS AI, your personal assistant.'
    );
    utter.rate = settings.speechRate;
    utter.pitch = settings.speechPitch;
    if (settings.voiceName) {
      const match = voices.find((v) => v.name === settings.voiceName);
      if (match) utter.voice = match;
    }
    window.speechSynthesis.speak(utter);
  };

  const handleExport = () => {
    const json = exportBackupJson(conversations, memories, settings);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      if (!parsed) {
        setImportNotice('That file is not a valid NEXUS AI backup.');
        return;
      }
      onImportBackup({
        conversations: parsed.conversations,
        memories: parsed.memories,
        settings: parsed.settings,
      });
      setImportNotice(`Imported ${parsed.conversations.length} conversation(s).`);
    } catch {
      setImportNotice('Could not read the selected file.');
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'general', label: 'Appearance & AI', icon: <Sliders className="h-4 w-4" /> },
    { id: 'voice', label: 'Voice', icon: <Volume2 className="h-4 w-4" /> },
    { id: 'memory', label: 'Memory', icon: <Brain className="h-4 w-4" /> },
    { id: 'history', label: 'History & Data', icon: <Database className="h-4 w-4" /> },
    { id: 'connection', label: 'Providers', icon: <Wifi className="h-4 w-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={onClose}
    >
      <div
        className="flex h-[84vh] max-h-[660px] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-2xl md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Tab Navigation */}
        <nav className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-3 md:w-52 md:flex-col md:border-r md:border-b-0">
          <div className="hidden px-2.5 pb-2 pt-1 font-display text-sm font-semibold text-[var(--text-primary)] md:block">
            Settings
          </div>
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Right Panel */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
            <h2 className="font-display text-base font-semibold">
              {tabs.find((t) => t.id === tab)?.label}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="nexus-scroll flex-1 overflow-y-auto px-5 py-5 space-y-6 text-sm">
            {tab === 'general' && (
              <>
                <div>
                  <h3 className="mb-2.5 text-xs font-semibold text-[var(--text-secondary)]">
                    Theme
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {THEMES.map((t) => {
                      const active = settings.theme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onUpdateSettings({ theme: t.id })}
                          className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <span
                            className="h-9 w-9 shrink-0 rounded-lg border border-white/15"
                            style={{ background: t.swatch }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--text-primary)]">
                              {t.label}
                            </div>
                            <div className="text-xs text-[var(--text-muted)]">{t.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                      Text Size
                    </label>
                    <select
                      value={settings.fontSize}
                      onChange={(e) =>
                        onUpdateSettings({
                          fontSize: e.target.value as 'normal' | 'large',
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                    >
                      <option value="normal">Standard</option>
                      <option value="large">Large</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                      Preferred Language
                    </label>
                    <select
                      value={settings.language}
                      onChange={(e) => onUpdateSettings({ language: e.target.value })}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.value} value={l.value}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                      Response Length
                    </label>
                    <select
                      value={settings.responseLength}
                      onChange={(e) =>
                        onUpdateSettings({
                          responseLength: e.target.value as ResponseLength,
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                    >
                      <option value="concise">Concise</option>
                      <option value="balanced">Balanced (adapts to question)</option>
                      <option value="detailed">Detailed</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                      Default Writing Style
                    </label>
                    <select
                      value={settings.writingStyle}
                      onChange={(e) =>
                        onUpdateSettings({
                          writingStyle: e.target.value as WritingStyle,
                        })
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                    >
                      <option value="balanced">Balanced</option>
                      <option value="professional">Professional</option>
                      <option value="friendly">Friendly</option>
                      <option value="simple">Simple & easy to read</option>
                      <option value="formal">Formal</option>
                      <option value="concise">Concise</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {tab === 'voice' && (
              <div className="space-y-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    Speech Recognition Language
                  </label>
                  <select
                    value={settings.speechLang}
                    onChange={(e) => onUpdateSettings({ speechLang: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                  >
                    {SPEECH_LANGS.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">
                      Auto-read AI responses
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      Automatically speak each answer aloud after generation completes.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoSpeak}
                    onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                    className="h-4 w-4 accent-indigo-500"
                  />
                </label>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    Voice
                  </label>
                  <select
                    value={settings.voiceName}
                    onChange={(e) => onUpdateSettings({ voiceName: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                  >
                    <option value="">System default voice</option>
                    {voices.map((v) => (
                      <option key={`${v.name}-${v.lang}`} value={v.name}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      Speaking Rate
                    </span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      {settings.speechRate.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.7"
                    max="1.5"
                    step="0.1"
                    value={settings.speechRate}
                    onChange={(e) =>
                      onUpdateSettings({ speechRate: Number(e.target.value) })
                    }
                    className="w-full accent-indigo-500"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleTestVoice}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-primary)]/28 cursor-pointer"
                >
                  <Volume2 className="h-4 w-4" />
                  Test Voice
                </button>
              </div>
            )}

            {tab === 'memory' && (
              <div className="space-y-4">
                <label className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">
                      Use personal memory in responses
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      Only preferences you explicitly add below are shared with NEXUS AI. Sensitive details are never saved automatically.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.memoryEnabled}
                    onChange={(e) => onUpdateSettings({ memoryEnabled: e.target.checked })}
                    className="h-4 w-4 accent-indigo-500"
                  />
                </label>

                <form onSubmit={handleAddMemory} className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={newMemCategory}
                    onChange={(e) => setNewMemCategory(e.target.value as MemoryCategory)}
                    aria-label="Memory category"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="preference">Preference</option>
                    <option value="context">Context</option>
                    <option value="goal">Goal</option>
                    <option value="language">Language</option>
                  </select>
                  <input
                    type="text"
                    value={newMemText}
                    onChange={(e) => setNewMemText(e.target.value)}
                    placeholder="e.g., Prefer TypeScript examples with concise comments"
                    aria-label="New memory note"
                    className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-medium text-white hover:brightness-110 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </form>

                {memories.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
                    No saved preferences yet. Add one above to personalize how NEXUS AI responds.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {memories.map((mem) => (
                      <div
                        key={mem.id}
                        className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                      >
                        <input
                          type="checkbox"
                          checked={mem.enabled}
                          onChange={(e) =>
                            onUpdateMemory(mem.id, { enabled: e.target.checked })
                          }
                          aria-label={`Enable memory '${mem.text}'`}
                          className="mt-1 h-4 w-4 accent-indigo-500"
                        />
                        <div className="min-w-0 flex-1">
                          {editingMemId === mem.id ? (
                            <form
                              className="flex gap-2"
                              onSubmit={(e) => {
                                e.preventDefault();
                                const trimmed = editingMemText.trim();
                                if (trimmed) {
                                  onUpdateMemory(mem.id, {
                                    text: trimmed,
                                    updatedAt: Date.now(),
                                  });
                                }
                                setEditingMemId(null);
                              }}
                            >
                              <input
                                type="text"
                                value={editingMemText}
                                onChange={(e) => setEditingMemText(e.target.value)}
                                autoFocus
                                className="flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none"
                              />
                              <button
                                type="submit"
                                aria-label="Save memory"
                                className="rounded-lg p-1.5 text-sky-400 hover:bg-white/10 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </form>
                          ) : (
                            <>
                              <div className="text-[11px] capitalize text-[var(--text-muted)]">
                                {mem.category}
                              </div>
                              <div className="text-xs leading-relaxed text-[var(--text-primary)]">
                                {mem.text}
                              </div>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemId(mem.id);
                              setEditingMemText(mem.text);
                            }}
                            aria-label="Edit memory"
                            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMemory(mem.id)}
                            aria-label="Delete memory"
                            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <div className="pt-2">
                      {confirmClearMems ? (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-rose-300">Clear all saved memories?</span>
                          <button
                            type="button"
                            onClick={() => {
                              onClearMemories();
                              setConfirmClearMems(false);
                            }}
                            className="rounded-lg bg-rose-500/25 px-3 py-1.5 font-medium text-rose-200 cursor-pointer"
                          >
                            Confirm clear
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearMems(false)}
                            className="rounded-lg px-2.5 py-1.5 text-[var(--text-muted)] hover:bg-white/10 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearMems(true)}
                          className="text-xs text-rose-300 hover:underline cursor-pointer"
                        >
                          Clear all memories
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'history' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                  <div className="text-xs text-[var(--text-muted)]">Stored locally in this browser</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                      {conversations.length}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      saved {conversations.length === 1 ? 'conversation' : 'conversations'} ·{' '}
                      {memories.length} {memories.length === 1 ? 'memory' : 'memories'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    Export backup (JSON)
                  </button>

                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    Import backup
                  </button>
                </div>

                {importNotice && (
                  <p className="text-xs text-[var(--accent-secondary)]">{importNotice}</p>
                )}

                <div className="border-t border-[var(--border-subtle)] pt-4">
                  {confirmClearChats ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-rose-300">
                        Delete all {conversations.length} saved conversations permanently?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllConversations();
                          setConfirmClearChats(false);
                        }}
                        className="rounded-lg bg-rose-500/25 px-3 py-1.5 font-medium text-rose-200 hover:bg-rose-500/35 cursor-pointer"
                      >
                        Yes, delete all
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearChats(false)}
                        className="rounded-lg px-2.5 py-1.5 text-[var(--text-muted)] hover:bg-white/10 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearChats(true)}
                      disabled={conversations.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear all conversations
                    </button>
                  )}
                </div>
              </div>
            )}

            {tab === 'connection' && (() => {
              const snap = providersSnapshot ?? health?.providersSnapshot ?? null;
              const statusLabel: Record<ProviderStatusState, string> = {
                ready: 'Connected',
                rate_limited: 'Rate limited',
                auth_error: 'Auth error',
                unavailable: 'Unavailable',
                missing_key: 'Not configured',
              };
              const statusTone: Record<ProviderStatusState, string> = {
                ready: 'text-sky-300',
                rate_limited: 'text-amber-300',
                auth_error: 'text-rose-300',
                unavailable: 'text-amber-300',
                missing_key: 'text-[var(--text-muted)]',
              };

              const activeRec = snap?.providers.find((p) => p.id === snap.activeProvider) ?? null;

              return (
                <div className="space-y-4">
                  {/* Summary Bar */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                            health?.configured
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {health?.configured ? (
                            <Wifi className="h-5 w-5" />
                          ) : (
                            <WifiOff className="h-5 w-5" />
                          )}
                        </div>
                        <div>
                          <div className="font-display font-semibold text-[var(--text-primary)]">
                            {snap?.autoFailoverEnabled !== false
                              ? 'Automatic failover enabled'
                              : 'Failover disabled'}
                          </div>
                          <div className="text-xs text-[var(--text-muted)]">
                            {health?.message || 'Checking server providers...'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={onRefreshHealth}
                        disabled={isCheckingHealth}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${isCheckingHealth ? 'animate-spin' : ''}`}
                        />
                        Refresh
                      </button>
                    </div>

                    <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-3.5 text-xs sm:grid-cols-3">
                      <div>
                        <dt className="text-[var(--text-muted)]">Active Provider</dt>
                        <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                          {activeRec ? activeRec.label : 'Auto-select on next turn'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--text-muted)]">Current Model</dt>
                        <dd className="mt-0.5 truncate font-mono text-[var(--text-primary)]">
                          {snap?.activeModel || health?.model || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--text-muted)]">Web Search</dt>
                        <dd className="mt-0.5 text-[var(--text-primary)]">
                          {health?.searchEngine || 'Not configured'}
                        </dd>
                      </div>
                    </dl>

                    {snap && snap.lastSwitch && (
                      <p className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-xs text-amber-300/90">
                        Last failover: {snap.lastSwitch.from} → {snap.lastSwitch.to} ({snap.lastSwitch.reason}) ·{' '}
                        <span className="tabular-nums">{snap.failoverCount}</span> total{' '}
                        {snap.failoverCount === 1 ? 'switch' : 'switches'}
                      </p>
                    )}
                  </div>

                  {/* Individual Provider Priority List */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-[var(--text-secondary)]">
                      Provider Priority Order
                    </div>
                    {(snap?.providers ?? []).map((prov) => {
                      const cooldownSecs =
                        prov.cooldownUntil && prov.cooldownUntil > Date.now()
                          ? Math.ceil((prov.cooldownUntil - Date.now()) / 1000)
                          : 0;
                      const capList = [
                        prov.capabilities.text ? 'Text' : null,
                        prov.capabilities.docText ? 'Docs' : null,
                        prov.capabilities.image ? 'Images' : null,
                        prov.capabilities.pdf ? 'PDF' : null,
                        prov.capabilities.googleSearch ? 'Web Search' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <div
                          key={prov.id}
                          data-testid={`provider-row-${prov.id}`}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                                {prov.priority}.
                              </span>
                              <span className="font-display text-sm font-semibold text-[var(--text-primary)]">
                                {prov.label}
                              </span>
                              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                              <span className="text-[var(--text-muted)]">
                                {prov.priority === 1 ? 'Primary' : `Fallback ${prov.priority - 1}`}
                              </span>
                            </div>
                            <span className={`text-xs font-medium ${statusTone[prov.status]}`}>
                              {statusLabel[prov.status]}
                              {cooldownSecs > 0 ? ` (${cooldownSecs}s)` : ''}
                            </span>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                            <span className="font-mono text-[var(--text-secondary)]">
                              {prov.model}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{capList}</span>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-[var(--text-muted)]">
                            <span>{prov.requests} req</span>
                            <span>{prov.successes} ok</span>
                            <span>{prov.failures} failed</span>
                            <span>{prov.rateLimits} rate limits</span>
                            <span>~{prov.approxTotalTokens} tokens</span>
                          </div>

                          {prov.lastError && (
                            <p className="mt-2 text-xs text-amber-300/90">
                              Last error: {prov.lastError}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <label className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        Allow labelled Demo Mode fallback
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                        If every live AI provider fails or is unconfigured, reply using clearly marked offline sample responses instead of blocking the chat. Live AI is always tried first.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.allowDemoFallback !== false}
                      onChange={(e) =>
                        onUpdateSettings({ allowDemoFallback: e.target.checked })
                      }
                      className="h-4 w-4 shrink-0 accent-indigo-500"
                    />
                  </label>

                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                    Configure server keys (<span className="font-mono">GROQ_API_KEY</span>, <span className="font-mono">GEMINI_API_KEY</span>, <span className="font-mono">OPENROUTER_API_KEY</span>) and optional web search (<span className="font-mono">TAVILY_API_KEY</span>, <span className="font-mono">BRAVE_SEARCH_API_KEY</span>, or <span className="font-mono">SERPER_API_KEY</span>) in Settings &gt; Secrets. API keys are never sent to the browser.
                  </p>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
