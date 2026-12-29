import type { AppSettings, Conversation, MemoryItem } from '../types';

const KEYS = {
  conversations: 'nexus_ai_conversations_v1',
  memories: 'nexus_ai_memories_v1',
  settings: 'nexus_ai_settings_v1',
  activeId: 'nexus_ai_active_id_v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'midnight',
  fontSize: 'normal',
  language: 'auto',
  speechLang: 'en-US',
  autoSpeak: false,
  speechRate: 1.0,
  speechPitch: 1.0,
  voiceName: '',
  responseLength: 'balanced',
  writingStyle: 'balanced',
  memoryEnabled: true,
  allowDemoFallback: true,
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadConversations(): Conversation[] {
  const data = safeRead<unknown>(KEYS.conversations, []);
  if (!Array.isArray(data)) return [];
  return data
    .filter(
      (c): c is Conversation =>
        Boolean(c && typeof c === 'object' && typeof c.id === 'string' && Array.isArray(c.messages))
    )
    .map((conv) => ({
      ...conv,
      messages: conv.messages.map((m) =>
        m.role === 'assistant' && !m.content.trim() && !m.isError
          ? {
              ...m,
              isError: true,
              content: 'This response was interrupted before completing. Click Try again to resend.',
            }
          : m
      ),
    }));
}

export function saveConversations(conversations: Conversation[]): void {
  // Strip large transient preview URLs before persisting to keep storage snappy
  const sanitized = conversations.slice(0, 100).map((conv) => ({
    ...conv,
    messages: conv.messages.map((m) => ({
      ...m,
      attachments: m.attachments?.map(({ previewUrl: _drop, ...rest }) => rest),
    })),
  }));
  safeWrite(KEYS.conversations, sanitized);
}

export function loadMemories(): MemoryItem[] {
  const data = safeRead<unknown>(KEYS.memories, []);
  if (!Array.isArray(data)) return [];
  return data.filter(
    (m): m is MemoryItem =>
      Boolean(m && typeof m === 'object' && typeof m.id === 'string' && typeof m.text === 'string')
  );
}

export function saveMemories(memories: MemoryItem[]): void {
  safeWrite(KEYS.memories, memories);
}

export function loadSettings(): AppSettings {
  const saved = safeRead<Partial<AppSettings>>(KEYS.settings, {});
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(settings: AppSettings): void {
  safeWrite(KEYS.settings, settings);
}

export function loadActiveConversationId(): string | null {
  try {
    return window.localStorage.getItem(KEYS.activeId);
  } catch {
    return null;
  }
}

export function saveActiveConversationId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(KEYS.activeId, id);
    } else {
      window.localStorage.removeItem(KEYS.activeId);
    }
  } catch {
    // ignore quota/privacy errors
  }
}

export interface NexusBackupPayload {
  version: 1;
  exportedAt: string;
  conversations: Conversation[];
  memories: MemoryItem[];
  settings: AppSettings;
}

export function exportBackupJson(
  conversations: Conversation[],
  memories: MemoryItem[],
  settings: AppSettings
): string {
  const payload: NexusBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    conversations,
    memories,
    settings,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(raw: string): NexusBackupPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<NexusBackupPayload>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.conversations)) return null;
    return {
      version: 1,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      conversations: parsed.conversations,
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    };
  } catch {
    return null;
  }
}
