export type ProviderId = 'groq' | 'gemini' | 'openrouter';

export type ProviderStatusState =
  | 'ready'
  | 'rate_limited'
  | 'auth_error'
  | 'unavailable'
  | 'missing_key';

export type RequiredCapability = 'text' | 'image' | 'pdf' | 'google_search' | 'structured_output' | 'tool_calling';

export interface ProviderCapabilities {
  text: boolean;
  streaming: boolean;
  docText: boolean;
  image: boolean;
  pdf: boolean;
  googleSearch: boolean;
  structuredOutput: boolean;
  toolCalling: boolean;
}

export interface ProviderConfig {
  id: ProviderId;
  label: string;
  priority: number;
  baseUrl: string;
  model: string;
  apiKey: string;
  configured: boolean;
  capabilities: ProviderCapabilities;
}

export interface ProviderStatsRecord {
  id: ProviderId;
  label: string;
  priority: number;
  model: string;
  configured: boolean;
  status: ProviderStatusState;
  capabilities: ProviderCapabilities;
  requests: number;
  successes: number;
  failures: number;
  rateLimits: number;
  approxPromptTokens: number;
  approxCompletionTokens: number;
  approxTotalTokens: number;
  cooldownUntil: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
  lastUsedAt: number | null;
}

export interface ProviderSwitchEvent {
  from: ProviderId;
  to: ProviderId;
  reason: string;
  at: number;
}

export interface ProvidersSnapshot {
  activeProvider: ProviderId | null;
  activeModel: string | null;
  autoFailoverEnabled: boolean;
  failoverCount: number;
  lastSwitch: ProviderSwitchEvent | null;
  providers: ProviderStatsRecord[];
}

export interface ClassifiedProviderError {
  kind: 'rate_limit' | 'overload' | 'network' | 'auth' | 'bad_request' | 'model_not_found' | 'unknown';
  recoverable: boolean;
  retryableOnce: boolean;
  statusCode: number;
  cooldownMs: number;
  retryAfterMs: number | null;
  message: string;
}

export const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function getGeminiModelCandidates(primaryModel: string): string[] {
  const candidates = [
    primaryModel.trim() || DEFAULT_GEMINI_MODEL,
    'gemini-3.5-flash-lite',
    'gemini-helium',
    'gemini-4-hydrogen',
  ];
  return Array.from(new Set(candidates.filter(Boolean)));
}

const ALLOWED_PROVIDER_HOSTS = new Set([
  'api.groq.com',
  'openrouter.ai',
]);

export function sanitizeProviderBaseUrl(raw: string | undefined, fallback: string): string {
  const candidate = raw?.trim();
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return fallback;
    if (!ALLOWED_PROVIDER_HOSTS.has(parsed.hostname.toLowerCase())) {
      return fallback;
    }
    return candidate.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

function readCleanKey(name: string): string {
  const val = process.env[name]?.trim() || '';
  if (!val || val.startsWith('MY_')) return '';
  return val;
}

export function loadProviderConfigs(): ProviderConfig[] {
  const groqKey = readCleanKey('GROQ_API_KEY');
  const geminiKey = readCleanKey('GEMINI_API_KEY');
  const openRouterKey = readCleanKey('OPENROUTER_API_KEY');

  return [
    {
      id: 'groq',
      label: 'Groq',
      priority: 1,
      baseUrl: sanitizeProviderBaseUrl(process.env.GROQ_BASE_URL, DEFAULT_GROQ_BASE_URL),
      model: process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL,
      apiKey: groqKey,
      configured: Boolean(groqKey),
      capabilities: {
        text: true,
        streaming: true,
        docText: true,
        image: false,
        pdf: false,
        googleSearch: false,
        structuredOutput: true,
        toolCalling: true,
      },
    },
    {
      id: 'gemini',
      label: 'Gemini',
      priority: 2,
      baseUrl: 'gemini-sdk',
      model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
      apiKey: geminiKey,
      configured: Boolean(geminiKey),
      capabilities: {
        text: true,
        streaming: true,
        docText: true,
        image: true,
        pdf: true,
        googleSearch: true,
        structuredOutput: true,
        toolCalling: true,
      },
    },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      priority: 3,
      baseUrl: sanitizeProviderBaseUrl(process.env.OPENROUTER_BASE_URL, DEFAULT_OPENROUTER_BASE_URL),
      model: process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL,
      apiKey: openRouterKey,
      configured: Boolean(openRouterKey),
      capabilities: {
        text: true,
        streaming: true,
        docText: true,
        image: false,
        pdf: false,
        googleSearch: false,
        structuredOutput: false,
        toolCalling: false,
      },
    },
  ];
}

export function redactSecrets(input: string, secrets: string[]): string {
  let out = input;
  for (const s of secrets) {
    if (s && s.length >= 6) {
      out = out.split(s).join('[redacted]');
    }
  }
  out = out.replace(/(gsk_|sk-or-v1-|AIza)[A-Za-z0-9_\-]{10,}/g, '[redacted]');
  return out;
}

export function parseRetryAfterMs(headerValue: string | null | undefined, now = Date.now()): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.max(Math.round(seconds * 1000), 1_000), 180_000);
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const delta = parsedDate - now;
    if (delta > 0) {
      return Math.min(delta, 180_000);
    }
  }
  return null;
}

export function classifyProviderError(
  err: unknown,
  opts?: { statusCode?: number; retryAfterHeader?: string | null; secrets?: string[] }
): ClassifiedProviderError {
  const errObj = err && typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const rawStatus =
    opts?.statusCode ||
    (typeof errObj?.status === 'number' ? errObj.status : 0) ||
    (typeof errObj?.statusCode === 'number' ? errObj.statusCode : 0);

  const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = rawMsg.toLowerCase();

  let headerRetry: string | null | undefined = opts?.retryAfterHeader;
  if (!headerRetry && errObj?.headers && typeof (errObj.headers as Headers).get === 'function') {
    headerRetry = (errObj.headers as Headers).get('retry-after');
  }
  const retryAfterMs = parseRetryAfterMs(headerRetry);

  const cleanMsg = redactSecrets(rawMsg, opts?.secrets ?? []).slice(0, 240);

  if (
    rawStatus === 401 ||
    rawStatus === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('unauthorized') ||
    lower.includes('permission_denied')
  ) {
    return {
      kind: 'auth',
      recoverable: true, // allow failover to next provider, do NOT retry this key
      retryableOnce: false,
      statusCode: rawStatus || 401,
      cooldownMs: 300_000, // 5 min pause so invalid key isn't hammered
      retryAfterMs: null,
      message: 'Authentication failed. Check that the server API key is valid.',
    };
  }

  if (
    rawStatus === 429 ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too_many_requests') ||
    lower.includes('quota')
  ) {
    return {
      kind: 'rate_limit',
      recoverable: true,
      retryableOnce: false,
      statusCode: 429,
      cooldownMs: retryAfterMs ?? 60_000,
      retryAfterMs,
      message: 'Rate limit or free quota reached for this provider.',
    };
  }

  if (
    rawStatus === 502 ||
    rawStatus === 503 ||
    rawStatus === 504 ||
    rawStatus === 529 ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('service unavailable')
  ) {
    return {
      kind: 'overload',
      recoverable: true,
      retryableOnce: true,
      statusCode: rawStatus || 503,
      cooldownMs: retryAfterMs ?? 30_000,
      retryAfterMs,
      message: 'Provider is temporarily overloaded or unavailable.',
    };
  }

  if (
    rawStatus === 404 ||
    lower.includes('model_not_found') ||
    lower.includes('does not exist') ||
    lower.includes('not found')
  ) {
    return {
      kind: 'model_not_found',
      recoverable: true,
      retryableOnce: false,
      statusCode: 404,
      cooldownMs: 120_000,
      retryAfterMs: null,
      message: 'Configured model was not found on this provider account.',
    };
  }

  if (rawStatus === 400) {
    return {
      kind: 'bad_request',
      recoverable: false,
      retryableOnce: false,
      statusCode: 400,
      cooldownMs: 0,
      retryAfterMs: null,
      message: cleanMsg || 'Malformed request rejected by provider.',
    };
  }

  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return {
      kind: 'network',
      recoverable: true,
      retryableOnce: true,
      statusCode: 504,
      cooldownMs: 20_000,
      retryAfterMs: null,
      message: 'Temporary network error reaching provider.',
    };
  }

  return {
    kind: 'unknown',
    recoverable: true,
    retryableOnce: false,
    statusCode: rawStatus || 500,
    cooldownMs: 15_000,
    retryAfterMs: null,
    message: cleanMsg || 'Provider request failed.',
  };
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function trimHistoryForBudget(
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  maxMessages = 10,
  maxChars = 12_000
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const cleaned = history.filter((h) => h.content && h.content.trim().length > 0);
  const recent = cleaned.slice(-maxMessages);
  const selected: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let total = 0;

  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const item = recent[i];
    const len = item.content.length;
    if (selected.length > 0 && total + len > maxChars) {
      break;
    }
    selected.unshift({
      role: item.role,
      content: len > maxChars ? `${item.content.slice(0, maxChars)}\n...(truncated for context budget)` : item.content,
    });
    total += Math.min(len, maxChars);
  }
  return selected;
}

export function supportsRequiredCapabilities(
  caps: ProviderCapabilities,
  required: RequiredCapability[]
): boolean {
  for (const req of required) {
    if (req === 'image' && !caps.image) return false;
    if (req === 'pdf' && !caps.pdf) return false;
    if (req === 'google_search' && !caps.googleSearch) return false;
    if (req === 'structured_output' && !caps.structuredOutput) return false;
    if (req === 'tool_calling' && !caps.toolCalling) return false;
  }
  return true;
}

export class ProviderUsageManager {
  private records = new Map<ProviderId, ProviderStatsRecord>();
  private activeProvider: ProviderId | null = null;
  private activeModel: string | null = null;
  private failoverCount = 0;
  private lastSwitch: ProviderSwitchEvent | null = null;

  syncConfigs(configs: ProviderConfig[]) {
    for (const cfg of configs) {
      const existing = this.records.get(cfg.id);
      if (existing) {
        existing.model = cfg.model;
        existing.configured = cfg.configured;
        existing.priority = cfg.priority;
        existing.capabilities = cfg.capabilities;
        if (!cfg.configured) {
          existing.status = 'missing_key';
          existing.cooldownUntil = null;
        } else if (existing.status === 'missing_key') {
          existing.status = 'ready';
        }
      } else {
        this.records.set(cfg.id, {
          id: cfg.id,
          label: cfg.label,
          priority: cfg.priority,
          model: cfg.model,
          configured: cfg.configured,
          status: cfg.configured ? 'ready' : 'missing_key',
          capabilities: cfg.capabilities,
          requests: 0,
          successes: 0,
          failures: 0,
          rateLimits: 0,
          approxPromptTokens: 0,
          approxCompletionTokens: 0,
          approxTotalTokens: 0,
          cooldownUntil: null,
          lastError: null,
          lastErrorAt: null,
          lastUsedAt: null,
        });
      }
    }
  }

  getOrderedCandidates(
    configs: ProviderConfig[],
    required: RequiredCapability[],
    now = Date.now()
  ): {
    eligible: ProviderConfig[];
    skippedReasons: Array<{ id: ProviderId; reason: string }>;
  } {
    this.syncConfigs(configs);
    const ordered = [...configs].sort((a, b) => a.priority - b.priority);
    const eligible: ProviderConfig[] = [];
    const skippedReasons: Array<{ id: ProviderId; reason: string }> = [];

    for (const cfg of ordered) {
      const rec = this.records.get(cfg.id)!;
      if (!cfg.configured) {
        skippedReasons.push({ id: cfg.id, reason: `${cfg.label} API key is not configured.` });
        continue;
      }
      if (!supportsRequiredCapabilities(cfg.capabilities, required)) {
        skippedReasons.push({
          id: cfg.id,
          reason: `${cfg.label} (${cfg.model}) does not support the required feature.`,
        });
        continue;
      }
      if (rec.status === 'auth_error') {
        if (rec.cooldownUntil && now < rec.cooldownUntil) {
          skippedReasons.push({
            id: cfg.id,
            reason: `${cfg.label} authentication failed earlier; paused temporarily.`,
          });
          continue;
        }
        // Cooldown expired: allow one re-check
        rec.status = 'ready';
        rec.cooldownUntil = null;
      }
      if (rec.cooldownUntil && now < rec.cooldownUntil) {
        const secs = Math.max(1, Math.ceil((rec.cooldownUntil - now) / 1000));
        skippedReasons.push({
          id: cfg.id,
          reason: `${cfg.label} is cooling down after a limit/error (${secs}s left).`,
        });
        continue;
      }
      if (rec.cooldownUntil && now >= rec.cooldownUntil) {
        rec.cooldownUntil = null;
        if (rec.status === 'rate_limited' || rec.status === 'unavailable') {
          rec.status = 'ready';
        }
      }
      eligible.push(cfg);
    }

    return { eligible, skippedReasons };
  }

  recordAttempt(id: ProviderId, model: string, now = Date.now()) {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.requests += 1;
    rec.model = model;
    rec.lastUsedAt = now;
  }

  recordSuccess(
    id: ProviderId,
    model: string,
    tokens: { prompt: number; completion: number },
    now = Date.now()
  ) {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.successes += 1;
    rec.status = 'ready';
    rec.cooldownUntil = null;
    rec.lastError = null;
    rec.lastUsedAt = now;
    rec.approxPromptTokens += tokens.prompt;
    rec.approxCompletionTokens += tokens.completion;
    rec.approxTotalTokens = rec.approxPromptTokens + rec.approxCompletionTokens;
    this.activeProvider = id;
    this.activeModel = model;
  }

  recordFailure(id: ProviderId, classified: ClassifiedProviderError, now = Date.now()) {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.failures += 1;
    rec.lastError = classified.message;
    rec.lastErrorAt = now;

    if (classified.kind === 'rate_limit') {
      rec.rateLimits += 1;
      rec.status = 'rate_limited';
      rec.cooldownUntil = now + classified.cooldownMs;
    } else if (classified.kind === 'auth') {
      rec.status = 'auth_error';
      rec.cooldownUntil = now + classified.cooldownMs;
    } else if (
      classified.kind === 'overload' ||
      classified.kind === 'network' ||
      classified.kind === 'model_not_found'
    ) {
      rec.status = 'unavailable';
      rec.cooldownUntil = now + classified.cooldownMs;
    }
  }

  recordFailover(from: ProviderId, to: ProviderId, reason: string, now = Date.now()) {
    this.failoverCount += 1;
    this.lastSwitch = { from, to, reason, at: now };
  }

  getSnapshot(configs: ProviderConfig[], now = Date.now()): ProvidersSnapshot {
    this.syncConfigs(configs);
    const providers = [...this.records.values()]
      .sort((a, b) => a.priority - b.priority)
      .map((rec) => {
        const clone = { ...rec };
        if (clone.cooldownUntil && now >= clone.cooldownUntil) {
          clone.cooldownUntil = null;
          if (clone.status === 'rate_limited' || clone.status === 'unavailable') {
            clone.status = clone.configured ? 'ready' : 'missing_key';
          }
        }
        return clone;
      });

    return {
      activeProvider: this.activeProvider,
      activeModel: this.activeModel,
      autoFailoverEnabled: true,
      failoverCount: this.failoverCount,
      lastSwitch: this.lastSwitch,
      providers,
    };
  }
}

export async function runWithProviderFailover<T>(params: {
  candidates: ProviderConfig[];
  manager: ProviderUsageManager;
  execute: (
    cfg: ProviderConfig,
    attempt: number
  ) => Promise<T>;
  onSwitch?: (from: ProviderConfig, to: ProviderConfig, error: ClassifiedProviderError) => void;
  delayFn?: (ms: number) => Promise<void>;
  secrets?: string[];
}): Promise<{ result: T; provider: ProviderConfig; failoverFrom?: ProviderId; failoverReason?: string }> {
  const {
    candidates,
    manager,
    execute,
    onSwitch,
    delayFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    secrets = [],
  } = params;

  const errors: Array<{ provider: string; error: ClassifiedProviderError }> = [];
  let lastFailedProvider: { cfg: ProviderConfig; error: ClassifiedProviderError } | null = null;

  for (const cfg of candidates) {
    if (lastFailedProvider) {
      manager.recordFailover(
        lastFailedProvider.cfg.id,
        cfg.id,
        lastFailedProvider.error.message
      );
      onSwitch?.(lastFailedProvider.cfg, cfg, lastFailedProvider.error);
    }

    let attempt = 0;
    while (attempt <= 1) {
      manager.recordAttempt(cfg.id, cfg.model);
      try {
        const result = await execute(cfg, attempt);
        return {
          result,
          provider: cfg,
          ...(lastFailedProvider
            ? {
                failoverFrom: lastFailedProvider.cfg.id,
                failoverReason: lastFailedProvider.error.message,
              }
            : {}),
        };
      } catch (err) {
        const classified = classifyProviderError(err, { secrets });
        if (classified.retryableOnce && attempt === 0) {
          attempt += 1;
          await delayFn(450 + Math.floor(Math.random() * 250));
          continue;
        }
        manager.recordFailure(cfg.id, classified);
        errors.push({ provider: cfg.label, error: classified });
        lastFailedProvider = { cfg, error: classified };
        if (!classified.recoverable) {
          throw new Error(classified.message);
        }
        break;
      }
    }
  }

  const summary =
    errors.length > 0
      ? errors.map((e) => `${e.provider}: ${e.error.message}`).join(' · ')
      : 'No configured AI provider is currently available.';
  throw new Error(`All AI providers failed. ${summary}`);
}

export interface OpenAICompatibleMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export async function streamOpenAICompatibleChat(params: {
  cfg: ProviderConfig;
  messages: OpenAICompatibleMessage[];
  signal: AbortSignal;
  onDelta: (text: string) => void;
  fetchImpl?: typeof fetch;
}): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  const { cfg, messages, signal, onDelta, fetchImpl = fetch } = params;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${cfg.apiKey}`,
  };
  if (cfg.id === 'openrouter') {
    headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
    headers['X-Title'] = 'NEXUS AI';
  }

  const res = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: cfg.model,
      messages,
      stream: true,
    }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const retryAfter = res.headers.get('retry-after');
    let parsedMsg = `HTTP ${res.status}`;
    try {
      const json = JSON.parse(bodyText) as { error?: { message?: string } | string };
      if (typeof json?.error === 'string') parsedMsg = json.error;
      else if (json?.error?.message) parsedMsg = json.error.message;
    } catch {
      if (bodyText.trim()) parsedMsg = bodyText.trim().slice(0, 200);
    }
    const err = new Error(parsedMsg) as Error & { status?: number; retryAfter?: string | null };
    err.status = res.status;
    err.retryAfter = retryAfter;
    const classified = classifyProviderError(err, {
      statusCode: res.status,
      retryAfterHeader: retryAfter,
      secrets: [cfg.apiKey],
    });
    const wrapped = new Error(classified.message) as Error & {
      status?: number;
      headers?: Headers;
    };
    wrapped.status = res.status;
    wrapped.headers = res.headers;
    throw wrapped;
  }

  if (!res.body) {
    throw new Error('Provider returned an empty stream.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let promptTokens = 0;
  let completionTokens = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') continue;

      try {
        const chunk = JSON.parse(dataStr) as {
          choices?: Array<{
            delta?: { content?: string };
            message?: { content?: string };
          }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          error?: { message?: string };
        };
        if (chunk.error?.message) {
          throw new Error(chunk.error.message);
        }
        const deltaText =
          chunk.choices?.[0]?.delta?.content ??
          chunk.choices?.[0]?.message?.content ??
          '';
        if (deltaText) {
          fullText += deltaText;
          onDelta(deltaText);
        }
        if (chunk.usage?.prompt_tokens) promptTokens = chunk.usage.prompt_tokens;
        if (chunk.usage?.completion_tokens) completionTokens = chunk.usage.completion_tokens;
      } catch (parseErr) {
        if (parseErr instanceof Error && !parseErr.message.includes('JSON')) {
          throw parseErr;
        }
      }
    }
  }

  if (!fullText.trim()) {
    throw new Error('Provider returned an empty response.');
  }

  const promptSource = messages.map((m) => m.content).join('\n');
  return {
    text: fullText,
    promptTokens: promptTokens || estimateTokens(promptSource),
    completionTokens: completionTokens || estimateTokens(fullText),
  };
}
