import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyProviderError,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_BASE_URL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENROUTER_BASE_URL,
  DEFAULT_OPENROUTER_MODEL,
  parseRetryAfterMs,
  ProviderUsageManager,
  redactSecrets,
  runWithProviderFailover,
  sanitizeProviderBaseUrl,
  trimHistoryForBudget,
  type ProviderConfig,
} from './providers';

function makeMockConfigs(overrides?: Partial<Record<'groq' | 'gemini' | 'openrouter', Partial<ProviderConfig>>>): ProviderConfig[] {
  return [
    {
      id: 'groq',
      label: 'Groq',
      priority: 1,
      baseUrl: DEFAULT_GROQ_BASE_URL,
      model: DEFAULT_GROQ_MODEL,
      apiKey: 'gsk_testsecretkey12345',
      configured: true,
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
      ...(overrides?.groq ?? {}),
    },
    {
      id: 'gemini',
      label: 'Gemini',
      priority: 2,
      baseUrl: 'gemini-sdk',
      model: DEFAULT_GEMINI_MODEL,
      apiKey: 'AIzaSyTestSecretKey123456',
      configured: true,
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
      ...(overrides?.gemini ?? {}),
    },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      priority: 3,
      baseUrl: DEFAULT_OPENROUTER_BASE_URL,
      model: DEFAULT_OPENROUTER_MODEL,
      apiKey: 'sk-or-v1-testsecretkey123456',
      configured: true,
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
      ...(overrides?.openrouter ?? {}),
    },
  ];
}

test('1. Groq normal chat uses primary provider first', async () => {
  const manager = new ProviderUsageManager();
  const { eligible } = manager.getOrderedCandidates(makeMockConfigs(), ['text']);
  assert.deepEqual(eligible.map((c) => c.id), ['groq', 'gemini', 'openrouter']);

  const outcome = await runWithProviderFailover({
    candidates: eligible,
    manager,
    execute: async (cfg) => `reply from ${cfg.id}`,
  });
  assert.equal(outcome.provider.id, 'groq');
  assert.equal(outcome.result, 'reply from groq');
  assert.equal(outcome.failoverFrom, undefined);
});

test('2. Groq 429 rate limit automatically fails over to Gemini and puts Groq in cooldown', async () => {
  const manager = new ProviderUsageManager();
  const configs = makeMockConfigs();
  const { eligible } = manager.getOrderedCandidates(configs, ['text']);
  const calls: string[] = [];

  const outcome = await runWithProviderFailover({
    candidates: eligible,
    manager,
    delayFn: async () => {},
    execute: async (cfg) => {
      calls.push(cfg.id);
      if (cfg.id === 'groq') {
        const err = new Error('Rate limit exceeded') as Error & { status?: number };
        err.status = 429;
        throw err;
      }
      return `ok:${cfg.id}`;
    },
  });

  assert.deepEqual(calls, ['groq', 'gemini']);
  assert.equal(outcome.provider.id, 'gemini');
  assert.equal(outcome.failoverFrom, 'groq');

  // Next request skips cooling-down Groq automatically
  const next = manager.getOrderedCandidates(configs, ['text']);
  assert.deepEqual(next.eligible.map((c) => c.id), ['gemini', 'openrouter']);
  assert.equal(next.skippedReasons[0]?.id, 'groq');
});

test('3. Groq and Gemini failures automatically fail over to OpenRouter', async () => {
  const manager = new ProviderUsageManager();
  const configs = makeMockConfigs();
  const { eligible } = manager.getOrderedCandidates(configs, ['text']);

  const outcome = await runWithProviderFailover({
    candidates: eligible,
    manager,
    delayFn: async () => {},
    execute: async (cfg) => {
      if (cfg.id === 'groq') {
        const err = new Error('429 quota exceeded') as Error & { status?: number };
        err.status = 429;
        throw err;
      }
      if (cfg.id === 'gemini') {
        const err = new Error('503 overloaded') as Error & { status?: number };
        err.status = 503;
        throw err;
      }
      return 'openrouter answer';
    },
  });

  assert.equal(outcome.provider.id, 'openrouter');
  assert.equal(outcome.result, 'openrouter answer');
  const snap = manager.getSnapshot(configs);
  assert.equal(snap.failoverCount, 2);
});

test('4. All providers unavailable throws clear aggregated error without fake output', async () => {
  const manager = new ProviderUsageManager();
  const configs = makeMockConfigs();
  const { eligible } = manager.getOrderedCandidates(configs, ['text']);

  await assert.rejects(
    () =>
      runWithProviderFailover({
        candidates: eligible,
        manager,
        delayFn: async () => {},
        execute: async (cfg) => {
          const err = new Error(`${cfg.id} down`) as Error & { status?: number };
          err.status = 503;
          throw err;
        },
      }),
    /All AI providers failed/
  );
});

test('5. Missing API keys are skipped cleanly', () => {
  const manager = new ProviderUsageManager();
  const configs = makeMockConfigs({
    groq: { configured: false, apiKey: '' },
    openrouter: { configured: false, apiKey: '' },
  });
  const { eligible, skippedReasons } = manager.getOrderedCandidates(configs, ['text']);
  assert.deepEqual(eligible.map((c) => c.id), ['gemini']);
  assert.equal(skippedReasons.length, 2);
});

test('6. Invalid API key (401) is not retried indefinitely and immediately fails over', async () => {
  const manager = new ProviderUsageManager();
  const configs = makeMockConfigs();
  const { eligible } = manager.getOrderedCandidates(configs, ['text']);
  const attempts: string[] = [];

  const outcome = await runWithProviderFailover({
    candidates: eligible,
    manager,
    delayFn: async () => {},
    execute: async (cfg) => {
      attempts.push(cfg.id);
      if (cfg.id === 'groq') {
        const err = new Error('Invalid API key gsk_testsecretkey12345') as Error & { status?: number };
        err.status = 401;
        throw err;
      }
      return 'gemini rescued';
    },
  });

  // Groq tried exactly ONCE (no retries on 401!)
  assert.deepEqual(attempts, ['groq', 'gemini']);
  assert.equal(outcome.provider.id, 'gemini');
  const snap = manager.getSnapshot(configs);
  const groqRec = snap.providers.find((p) => p.id === 'groq')!;
  assert.equal(groqRec.status, 'auth_error');
  assert.equal(groqRec.lastError?.includes('gsk_'), false);
});

test('7. Conversation context trimmer keeps recent turns within free-tier budget', () => {
  const history = Array.from({ length: 16 }, (_, idx) => ({
    role: idx % 2 === 0 ? ('user' as const) : ('assistant' as const),
    content: `Message ${idx + 1} content`,
  }));
  const trimmed = trimHistoryForBudget(history, 6, 5000);
  assert.equal(trimmed.length, 6);
  assert.equal(trimmed[0].content, 'Message 11 content');
  assert.equal(trimmed[5].content, 'Message 16 content');
});

test('9. Image and PDF capability routing selects Gemini only', () => {
  const manager = new ProviderUsageManager();
  const configs = makeMockConfigs();
  const imgResult = manager.getOrderedCandidates(configs, ['image']);
  assert.deepEqual(imgResult.eligible.map((c) => c.id), ['gemini']);

  const pdfResult = manager.getOrderedCandidates(configs, ['pdf']);
  assert.deepEqual(pdfResult.eligible.map((c) => c.id), ['gemini']);
});

test('Retry-After parsing, SSRF URL allowlist, and secret redaction', () => {
  assert.equal(parseRetryAfterMs('15'), 15_000);
  assert.equal(sanitizeProviderBaseUrl('https://169.254.169.254/v1', DEFAULT_GROQ_BASE_URL), DEFAULT_GROQ_BASE_URL);
  assert.equal(sanitizeProviderBaseUrl('http://api.groq.com/openai/v1', DEFAULT_GROQ_BASE_URL), DEFAULT_GROQ_BASE_URL);
  assert.equal(sanitizeProviderBaseUrl('https://api.groq.com/openai/v1/', DEFAULT_GROQ_BASE_URL), 'https://api.groq.com/openai/v1');

  const redacted = redactSecrets('Failed with key gsk_abc123456789xyz', ['gsk_abc123456789xyz']);
  assert.equal(redacted.includes('gsk_abc123456789xyz'), false);

  const classified = classifyProviderError(new Error('400 malformed JSON'), { statusCode: 400 });
  assert.equal(classified.recoverable, false);
});
