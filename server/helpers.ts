export type Mode = 'auto' | 'search' | 'research' | 'study' | 'coding' | 'writing';

export interface SourceCitation {
  title: string;
  url: string;
  domain: string;
  publishedDate?: string;
}

export interface IncomingAttachment {
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'pdf' | 'docx' | 'text';
  dataBase64?: string;
  textContent?: string;
}

const SEARCH_SIGNAL_REGEX =
  /\b(latest|current|currently|today|tonight|yesterday|this week|this month|this year|recent|recently|news|headline|breaking|price|cost|stock|market|crypto|bitcoin|weather|forecast|temperature|score|game|match|won|winner|election|release|version|changelog|update|updated|law|regulation|announcement|announced|2025|2026|2027|now|live|right now|upcoming|schedule|who is the|what happened)\b/i;

export const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_FILES_PER_MESSAGE = 4;
export const MAX_TEXT_CHARS = 120_000;

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractDomain(raw: string): string {
  try {
    const parsed = new URL(raw);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return raw;
  }
}

export function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)>"']+/gi) ?? [];
  const unique = new Set<string>();
  for (const m of matches) {
    const cleaned = m.replace(/[.,;:!?]+$/, '');
    if (isSafeHttpUrl(cleaned)) {
      unique.add(cleaned);
    }
    if (unique.size >= 10) break;
  }
  return Array.from(unique);
}

export function shouldRecommendSearch(mode: Mode, text: string): boolean {
  if (mode === 'search' || mode === 'research') return true;
  if (mode === 'coding' || mode === 'writing' || mode === 'study') {
    // Enable search only when the user clearly asks about recent/current info or includes a URL
    return SEARCH_SIGNAL_REGEX.test(text) || extractUrlsFromText(text).length > 0;
  }
  return SEARCH_SIGNAL_REGEX.test(text) || extractUrlsFromText(text).length > 0;
}

export function buildSystemInstruction(params: {
  mode: Mode;
  language?: string;
  responseLength?: 'concise' | 'balanced' | 'detailed';
  writingStyle?: 'balanced' | 'professional' | 'friendly' | 'simple' | 'formal' | 'concise';
  memories?: string[];
  currentDateIso: string;
}): string {
  const {
    mode,
    language = 'auto',
    responseLength = 'balanced',
    writingStyle = 'balanced',
    memories = [],
    currentDateIso,
  } = params;

  const baseRules = [
    `You are NEXUS AI, an intelligent, thoughtful, and dependable personal AI assistant.`,
    `Today's date is ${currentDateIso}.`,
    `Adapt your tone and structure to be clear, accurate, natural, and genuinely helpful.`,
    `Always respond in the same language the user writes in unless they explicitly request another language${
      language && language !== 'auto' ? ` (user's preferred default language: ${language})` : ''
    }.`,
    `When answering factual or current-events questions with web search results, clearly distinguish verified facts from estimates or opinions, include publication dates when available, and never fabricate URLs, sources, statistics, or dates.`,
    `If you cannot verify something or if live search does not return confirmation, say so honestly.`,
    `Use clean Markdown formatting (headings, bullet lists, tables, and fenced code blocks with language tags where appropriate).`,
  ];

  const lengthMap: Record<string, string> = {
    concise: 'Keep responses crisp and concise while preserving accuracy and key takeaways.',
    balanced: 'Match response length to the complexity of the question—concise for simple queries, thorough for complex ones.',
    detailed: 'Provide comprehensive, well-structured explanations with helpful context and examples.',
  };
  baseRules.push(lengthMap[responseLength] ?? lengthMap.balanced);

  if (writingStyle !== 'balanced') {
    const styleMap: Record<string, string> = {
      professional: 'Use a clear, polished, professional tone.',
      friendly: 'Use a warm, approachable, conversational tone.',
      simple: 'Explain concepts using plain, everyday language and clear analogies. Avoid unnecessary jargon.',
      formal: 'Use a structured, formal, precise tone suitable for executive or academic contexts.',
      concise: 'Be direct, tight, and free of filler words.',
    };
    if (styleMap[writingStyle]) {
      baseRules.push(styleMap[writingStyle]);
    }
  }

  const modeInstructions: Record<Mode, string> = {
    auto: 'AUTO MODE: Decide smoothly whether to use web search for current information, reason deeply, write, code, or explain directly.',
    search:
      'SEARCH MODE: Prioritize current real-world information using web search. Cross-check reputable, official, or primary sources. State publication dates when available, and clearly separate verified facts from commentary.',
    research: [
      'RESEARCH MODE: Act as a thorough, objective research analyst.',
      '1. Break the topic into focused sub-questions and inspect multiple authoritative sources.',
      '2. Compare findings across sources and explicitly note any disagreements, uncertainty, or gaps.',
      '3. Organize your answer cleanly with Markdown sections: **Executive Summary**, **Key Findings** (broken into clear subsections), **Conflicting Evidence & Limitations** (when relevant), and **Conclusion**.',
      '4. Include concrete dates, metrics, and careful attribution for claims grounded in sources.',
    ].join('\n'),
    study:
      'STUDY MODE: Act as an encouraging, clear tutor. Explain ideas step-by-step from first principles, give concrete real-world examples or analogies, highlight common misconceptions, and offer a brief optional check-for-understanding question at the end when helpful.',
    coding:
      'CODING MODE: Act as a senior software engineer. Provide clean, idiomatic, production-quality code in fenced Markdown blocks with the exact language identifier. When debugging, clearly explain the root cause first, show the fix, and mention edge cases or security notes when relevant.',
    writing:
      'WRITING MODE: Act as an expert editor and writer. Craft polished, audience-ready content tailored to the requested format (emails, LinkedIn posts, reports, proposals, outlines, essays, captions). Preserve clarity, rhythm, and voice.',
  };

  baseRules.push(modeInstructions[mode] ?? modeInstructions.auto);

  if (memories.length > 0) {
    baseRules.push(
      `User-approved personal preferences and context (follow naturally when relevant; never mention you read a memory list unless asked):\n${memories
        .map((m) => `- ${m}`)
        .join('\n')}`
    );
  }

  return baseRules.join('\n\n');
}

export function extractCitationsFromSteps(steps: unknown): SourceCitation[] {
  if (!Array.isArray(steps)) return [];
  const byUrl = new Map<string, SourceCitation>();

  const registerUrl = (url: unknown, title: unknown, publishedDate?: unknown) => {
    if (typeof url !== 'string' || !isSafeHttpUrl(url)) return;
    if (byUrl.has(url)) {
      const existing = byUrl.get(url)!;
      if (!existing.title || existing.title === existing.domain) {
        if (typeof title === 'string' && title.trim()) {
          existing.title = title.trim();
        }
      }
      if (!existing.publishedDate && typeof publishedDate === 'string' && publishedDate.trim()) {
        existing.publishedDate = publishedDate.trim();
      }
      return;
    }
    const domain = extractDomain(url);
    byUrl.set(url, {
      url,
      domain,
      title: typeof title === 'string' && title.trim() ? title.trim() : domain,
      ...(typeof publishedDate === 'string' && publishedDate.trim()
        ? { publishedDate: publishedDate.trim() }
        : {}),
    });
  };

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as Record<string, unknown>;

    if (s.type === 'model_output' && Array.isArray(s.content)) {
      for (const block of s.content) {
        if (!block || typeof block !== 'object') continue;
        const b = block as Record<string, unknown>;
        if (b.type === 'text' && Array.isArray(b.annotations)) {
          for (const ann of b.annotations) {
            if (!ann || typeof ann !== 'object') continue;
            const a = ann as Record<string, unknown>;
            if (a.type === 'url_citation') {
              registerUrl(a.url, a.title, a.published_date ?? a.date);
            }
          }
        }
      }
    }

    if (s.type === 'google_search_result' && Array.isArray(s.result)) {
      for (const res of s.result) {
        if (!res || typeof res !== 'object') continue;
        const r = res as Record<string, unknown>;
        if (typeof r.url === 'string') {
          registerUrl(r.url, r.title, r.published_date ?? r.date);
        }
      }
    }
  }

  return Array.from(byUrl.values()).slice(0, 14);
}

export function validateIncomingAttachments(attachments: unknown): {
  ok: boolean;
  error?: string;
  items: IncomingAttachment[];
} {
  if (attachments == null) return { ok: true, items: [] };
  if (!Array.isArray(attachments)) {
    return { ok: false, error: 'Attachments must be an array.', items: [] };
  }
  if (attachments.length > MAX_FILES_PER_MESSAGE) {
    return {
      ok: false,
      error: `You can attach up to ${MAX_FILES_PER_MESSAGE} files per message.`,
      items: [],
    };
  }

  const items: IncomingAttachment[] = [];
  for (const raw of attachments) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Invalid attachment payload.', items: [] };
    }
    const a = raw as Record<string, unknown>;
    const name = typeof a.name === 'string' ? a.name.trim().slice(0, 200) : '';
    const mimeType = typeof a.mimeType === 'string' ? a.mimeType.trim().toLowerCase() : '';
    const size = typeof a.size === 'number' && Number.isFinite(a.size) ? a.size : 0;
    const kind = a.kind;

    if (!name || size < 0 || size > MAX_FILE_BYTES) {
      return {
        ok: false,
        error: `Attachment "${name || 'file'}" exceeds the 10 MB size limit or is invalid.`,
        items: [],
      };
    }

    if (kind === 'image') {
      if (!ALLOWED_IMAGE_MIME.has(mimeType)) {
        return { ok: false, error: `Unsupported image type: ${mimeType || 'unknown'}.`, items: [] };
      }
      if (typeof a.dataBase64 !== 'string' || !a.dataBase64.length) {
        return { ok: false, error: `Image "${name}" is missing data.`, items: [] };
      }
      items.push({ name, mimeType, size, kind, dataBase64: a.dataBase64 });
    } else if (kind === 'pdf') {
      if (typeof a.dataBase64 !== 'string' || !a.dataBase64.length) {
        return { ok: false, error: `PDF "${name}" is missing data.`, items: [] };
      }
      items.push({ name, mimeType: 'application/pdf', size, kind, dataBase64: a.dataBase64 });
    } else if (kind === 'docx') {
      if (typeof a.dataBase64 !== 'string' || !a.dataBase64.length) {
        return { ok: false, error: `Word document "${name}" is missing data.`, items: [] };
      }
      items.push({ name, mimeType, size, kind, dataBase64: a.dataBase64 });
    } else if (kind === 'text') {
      if (typeof a.textContent !== 'string') {
        return { ok: false, error: `Text file "${name}" is missing readable content.`, items: [] };
      }
      items.push({
        name,
        mimeType: mimeType || 'text/plain',
        size,
        kind,
        textContent: a.textContent.slice(0, MAX_TEXT_CHARS),
      });
    } else {
      return { ok: false, error: `Unsupported file kind for "${name}".`, items: [] };
    }
  }

  return { ok: true, items };
}

export function mapGeminiError(err: unknown): { status: number; code: string; message: string } {
  const errObj = err && typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const numericStatus = typeof errObj?.status === 'number' ? errObj.status : typeof errObj?.statusCode === 'number' ? errObj.statusCode : 0;
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = rawMessage.toLowerCase();

  if (
    numericStatus === 401 ||
    numericStatus === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return {
      status: 403,
      code: 'AUTH_ERROR',
      message: 'The Gemini API key could not be authorized. Please verify it in Settings > Secrets.',
    };
  }
  if (
    numericStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('too_many_requests') ||
    lower.includes('429') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      code: 'RATE_LIMIT',
      message: 'Gemini API rate limit or quota reached. Please wait a moment and try again.',
    };
  }
  if (numericStatus === 404 || lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The requested Gemini model is currently unavailable. Please try again later.',
    };
  }
  if (lower.includes('timeout') || lower.includes('etimedout') || lower.includes('econnreset')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'The request timed out while reaching Gemini. Please retry.',
    };
  }
  return {
    status: 500,
    code: 'AI_ERROR',
    message: 'Unable to complete the response right now. Please try again.',
  };
}
