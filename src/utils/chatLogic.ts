import type {
  AssistantMode,
  AttachmentKind,
  Conversation,
  MemoryItem,
} from '../types';

export interface ModeMeta {
  id: AssistantMode;
  label: string;
  shortDesc: string;
  placeholder: string;
}

export const ASSISTANT_MODES: ModeMeta[] = [
  {
    id: 'auto',
    label: 'Auto',
    shortDesc: 'Smartly chooses search, reasoning, writing, or coding',
    placeholder: 'Ask NEXUS AI anything...',
  },
  {
    id: 'search',
    label: 'Search',
    shortDesc: 'Prioritizes live web sources and citations',
    placeholder: 'Search the web for news, facts, prices, or updates...',
  },
  {
    id: 'research',
    label: 'Research',
    shortDesc: 'Multi-source analysis organized into clear sections',
    placeholder: 'Enter a topic to research in depth across sources...',
  },
  {
    id: 'study',
    label: 'Study',
    shortDesc: 'Step-by-step explanations, examples, and learning',
    placeholder: 'Ask me to explain a concept, problem, or uploaded notes...',
  },
  {
    id: 'coding',
    label: 'Coding',
    shortDesc: 'Programming, architecture, APIs, and debugging',
    placeholder: 'Describe a feature to build or paste code to debug...',
  },
  {
    id: 'writing',
    label: 'Writing',
    shortDesc: 'Emails, LinkedIn posts, reports, and polished prose',
    placeholder: 'Tell me what to draft, rewrite, or summarize...',
  },
];

export const MODE_MAP: Record<AssistantMode, ModeMeta> = ASSISTANT_MODES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AssistantMode, ModeMeta>
);

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 4;

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'json', 'js', 'jsx', 'ts', 'tsx',
  'py', 'java', 'c', 'cpp', 'cc', 'h', 'hpp', 'cs', 'go', 'rs',
  'rb', 'php', 'sql', 'html', 'htm', 'css', 'scss', 'xml', 'yaml',
  'yml', 'toml', 'ini', 'sh', 'log', 'env',
]);

const IMAGE_TYPES = new Set([
  'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif',
]);

export function classifyFile(file: { name: string; type: string; size: number }): {
  ok: true;
  kind: AttachmentKind;
  mimeType: string;
} | {
  ok: false;
  error: string;
} {
  if (file.size <= 0) {
    return { ok: false, error: `"${file.name}" appears to be empty.` };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: `"${file.name}" is larger than 10 MB. Please upload a smaller file.`,
    };
  }

  const ext = file.name.includes('.')
    ? file.name.split('.').pop()!.toLowerCase()
    : '';
  const mime = (file.type || '').toLowerCase();

  if (IMAGE_TYPES.has(mime) || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
    const resolvedMime =
      mime && IMAGE_TYPES.has(mime)
        ? mime
        : ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : `image/${ext || 'png'}`;
    return { ok: true, kind: 'image', mimeType: resolvedMime };
  }

  if (mime === 'application/pdf' || ext === 'pdf') {
    return { ok: true, kind: 'pdf', mimeType: 'application/pdf' };
  }

  if (
    ext === 'docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return {
      ok: true,
      kind: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  if (mime.startsWith('text/') || TEXT_EXTENSIONS.has(ext)) {
    return { ok: true, kind: 'text', mimeType: mime || 'text/plain' };
  }

  return {
    ok: false,
    error: `Unsupported format for "${file.name}". Try images, PDF, DOCX, TXT, MD, CSV, JSON, or code files.`,
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildFallbackTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  return words.length > 48 ? `${words.slice(0, 45).trimEnd()}...` : words;
}

export function filterConversations(
  conversations: Conversation[],
  query: string
): Conversation[] {
  const q = query.trim().toLowerCase();
  if (!q) return conversations;
  return conversations.filter((conv) => {
    if (conv.title.toLowerCase().includes(q)) return true;
    return conv.messages.some((m) => m.content.toLowerCase().includes(q));
  });
}

export interface ConversationGroup {
  label: string;
  items: Conversation[];
}

export function groupConversationsByDate(
  conversations: Conversation[],
  now = Date.now()
): ConversationGroup[] {
  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - 86_400_000;
  const weekAgoMs = todayMs - 7 * 86_400_000;

  const buckets: Record<string, Conversation[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Older: [],
  };

  for (const conv of sorted) {
    if (conv.updatedAt >= todayMs) {
      buckets.Today.push(conv);
    } else if (conv.updatedAt >= yesterdayMs) {
      buckets.Yesterday.push(conv);
    } else if (conv.updatedAt >= weekAgoMs) {
      buckets['Previous 7 Days'].push(conv);
    } else {
      buckets.Older.push(conv);
    }
  }

  return Object.entries(buckets)
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}

export function formatMemoriesForPrompt(
  memories: MemoryItem[],
  enabled: boolean
): string[] {
  if (!enabled) return [];
  return memories
    .filter((m) => m.enabled && m.text.trim().length > 0)
    .slice(0, 20)
    .map((m) => `[${m.category}] ${m.text.trim()}`);
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function stripMarkdownForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]{1,3}/g, ' ')
    .replace(/\|/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}
