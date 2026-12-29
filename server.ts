import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import mammoth from 'mammoth';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import {
  buildSystemInstruction,
  extractCitationsFromSteps,
  extractUrlsFromText,
  MAX_TEXT_CHARS,
  shouldRecommendSearch,
  validateIncomingAttachments,
  type IncomingAttachment,
  type Mode,
  type SourceCitation,
} from './server/helpers';
import {
  classifyProviderError,
  estimateTokens,
  getGeminiModelCandidates,
  loadProviderConfigs,
  ProviderUsageManager,
  runWithProviderFailover,
  streamOpenAICompatibleChat,
  trimHistoryForBudget,
  type ProviderConfig,
  type ProviderId,
  type RequiredCapability,
} from './server/providers';
import {
  formatSearchContextBlock,
  getIndependentSearchStatus,
  runIndependentWebSearch,
} from './server/search';
import { buildDemoResponse } from './server/demo';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const usageManager = new ProviderUsageManager();
let geminiSearchQuotaCooldownUntil = 0;

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      retryOptions: { attempts: 1 },
      timeout: 25_000,
    },
  });
}

const HistoryMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(40_000),
});

const ChatBodySchema = z.object({
  message: z.string().max(24_000).default(''),
  mode: z.enum(['auto', 'search', 'research', 'study', 'coding', 'writing']).default('auto'),
  history: z.array(HistoryMessageSchema).max(24).default([]),
  attachments: z.array(z.unknown()).max(4).default([]),
  settings: z
    .object({
      language: z.string().max(40).optional(),
      responseLength: z.enum(['concise', 'balanced', 'detailed']).optional(),
      writingStyle: z
        .enum(['balanced', 'professional', 'friendly', 'simple', 'formal', 'concise'])
        .optional(),
      memories: z.array(z.string().max(300)).max(20).optional(),
      allowDemoFallback: z.boolean().optional(),
    })
    .optional(),
});

const TitleBodySchema = z.object({
  message: z.string().min(1).max(2000),
});

type GeminiContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string };

async function extractDocumentTextBlocks(
  attachments: IncomingAttachment[]
): Promise<string[]> {
  const texts: string[] = [];
  for (const file of attachments) {
    if (file.kind === 'docx' && file.dataBase64) {
      const buffer = Buffer.from(file.dataBase64, 'base64');
      const result = await mammoth.extractRawText({ buffer });
      const extracted = (result.value || '').trim().slice(0, MAX_TEXT_CHARS);
      texts.push(
        `[Uploaded Word Document: ${file.name}]\n${
          extracted || '(No readable text found in document.)'
        }\n[End of ${file.name}]`
      );
    } else if (file.kind === 'text' && typeof file.textContent === 'string') {
      texts.push(
        `[Uploaded File: ${file.name}]\n${file.textContent}\n[End of ${file.name}]`
      );
    }
  }
  return texts;
}

function buildGeminiUserContentBlocks(
  promptText: string,
  attachments: IncomingAttachment[],
  extractedDocTexts: string[]
): GeminiContentBlock[] {
  const blocks: GeminiContentBlock[] = [];
  for (const file of attachments) {
    if (file.kind === 'image' && file.dataBase64) {
      blocks.push({
        type: 'image',
        mime_type: file.mimeType,
        data: file.dataBase64,
      });
    } else if (file.kind === 'pdf' && file.dataBase64) {
      blocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: file.dataBase64,
      });
    }
  }
  for (const docText of extractedDocTexts) {
    blocks.push({ type: 'text', text: docText });
  }
  if (promptText) {
    blocks.push({ type: 'text', text: promptText });
  }
  return blocks;
}

function sendSse(res: Response, event: string, data: unknown) {
  if (!res.writableEnded) {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  }
}

function buildFallbackTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  return words.length > 48 ? `${words.slice(0, 45).trimEnd()}...` : words;
}

async function streamDemoResponse(
  res: Response,
  prompt: string,
  mode: Mode,
  hasAttachments: boolean,
  isAborted: () => boolean,
  reasonNote: string
) {
  const demo = buildDemoResponse(prompt, mode, hasAttachments);
  sendSse(res, 'reset', {
    providerLabel: 'Demo Mode',
    model: 'local-demo-samples',
    isDemo: true,
    failoverNotice: reasonNote,
  });
  sendSse(res, 'meta', {
    mode,
    providerLabel: 'Demo Mode',
    model: 'local-demo-samples',
    isDemo: true,
    searchEnabled: false,
    failoverNotice: reasonNote,
  });

  // Stream smoothly in short word chunks for natural typing feel
  const chunks = demo.text.match(/.{1,18}(\s|$)|\n+/g) ?? [demo.text];
  let built = '';
  for (const chunk of chunks) {
    if (isAborted()) break;
    built += chunk;
    sendSse(res, 'delta', { text: chunk });
    await new Promise((r) => setTimeout(r, 18));
  }

  if (!isAborted()) {
    sendSse(res, 'done', {
      fullText: built || demo.text,
      sources: [],
      searchUsed: false,
      searchNotice:
        demo.searchNotice ??
        'Local Demonstration Mode (sample response — not generated by a live AI provider).',
      providerLabel: 'Demo Mode',
      model: 'local-demo-samples',
      isDemo: true,
      failoverNotice: reasonNote,
    });
  }
}

function buildHealthPayload() {
  const configs = loadProviderConfigs();
  const snapshot = usageManager.getSnapshot(configs);
  const search = getIndependentSearchStatus();
  const anyConfigured = configs.some((c) => c.configured);
  const geminiCfg = configs.find((c) => c.id === 'gemini');
  const activeOrFirst =
    snapshot.providers.find((p) => p.id === snapshot.activeProvider) ??
    snapshot.providers.find((p) => p.configured && p.status === 'ready') ??
    snapshot.providers.find((p) => p.configured) ??
    null;

  const searchCooldownActive = Date.now() < geminiSearchQuotaCooldownUntil;
  const searchGrounding =
    search.available || (Boolean(geminiCfg?.configured) && !searchCooldownActive);

  let message: string;
  if (!anyConfigured) {
    message =
      'No AI provider keys configured. Local Demo Mode is available as fallback.';
  } else {
    const names = configs
      .filter((c) => c.configured)
      .map((c) => c.label)
      .join(', ');
    message = `Ready with ${names}. Automatic failover and Demo Mode fallback enabled.`;
  }

  return {
    configured: anyConfigured,
    status: anyConfigured ? 'connected' : 'missing_key',
    model: activeOrFirst?.model ?? configs[1].model,
    activeProvider: snapshot.activeProvider ?? activeOrFirst?.id ?? null,
    searchGrounding,
    searchEngine: search.available
      ? search.label
      : geminiCfg?.configured
      ? searchCooldownActive
        ? 'Gemini Search paused (quota)'
        : 'Gemini Google Search (when needed)'
      : 'Not configured',
    checkedAt: Date.now(),
    message,
    providersSnapshot: snapshot,
    independentSearch: search,
  };
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json(buildHealthPayload());
  });

  app.get('/api/providers', (_req: Request, res: Response) => {
    const configs = loadProviderConfigs();
    res.status(200).json({
      ...usageManager.getSnapshot(configs),
      independentSearch: getIndependentSearchStatus(),
      geminiSearchPaused: Date.now() < geminiSearchQuotaCooldownUntil,
      checkedAt: Date.now(),
    });
  });

  app.post('/api/title', async (req: Request, res: Response) => {
    const parsed = TitleBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid title request.' });
      return;
    }
    const fallback = buildFallbackTitle(parsed.data.message);
    const configs = loadProviderConfigs();
    const { eligible } = usageManager.getOrderedCandidates(configs, ['text']);
    if (eligible.length === 0) {
      res.json({ title: fallback });
      return;
    }

    const prompt = `Write a concise 3 to 5 word conversation title (no quotes, no trailing punctuation, title case) for:\n\n${parsed.data.message.slice(0, 450)}`;

    try {
      const outcome = await runWithProviderFailover({
        candidates: eligible,
        manager: usageManager,
        secrets: configs.map((c) => c.apiKey),
        execute: async (cfg) => {
          if (cfg.id === 'gemini') {
            const ai = createGeminiClient(cfg.apiKey);
            const interaction = await ai.interactions.create(
              {
                model: cfg.model,
                input: prompt,
                generation_config: { thinking_level: 'minimal' },
                store: false,
              },
              {
                retries: { strategy: 'none' },
                timeout_ms: 8_000,
              }
            );
            const text = (interaction.output_text || '').trim();
            if (!text) throw new Error('Empty title');
            return {
              text,
              promptTokens: estimateTokens(prompt),
              completionTokens: estimateTokens(text),
            };
          }
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 8000);
          try {
            return await streamOpenAICompatibleChat({
              cfg,
              messages: [{ role: 'user', content: prompt }],
              signal: controller.signal,
              onDelta: () => {},
            });
          } finally {
            clearTimeout(timeoutId);
          }
        },
      });
      usageManager.recordSuccess(outcome.provider.id, outcome.provider.model, {
        prompt: outcome.result.promptTokens,
        completion: outcome.result.completionTokens,
      });
      const candidate = outcome.result.text
        .replace(/["'`]/g, '')
        .replace(/[.!?]+$/, '')
        .trim()
        .slice(0, 64);
      res.json({ title: candidate || fallback });
    } catch {
      res.json({ title: fallback });
    }
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const parsed = ChatBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }

    const { message, mode, history, attachments: rawAttachments, settings } = parsed.data;
    const allowDemoFallback = settings?.allowDemoFallback !== false;

    const attachmentValidation = validateIncomingAttachments(rawAttachments);
    if (!attachmentValidation.ok) {
      res.status(400).json({ error: attachmentValidation.error });
      return;
    }

    if (!message.trim() && attachmentValidation.items.length === 0) {
      res.status(400).json({ error: 'Please enter a message or attach a file.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let aborted = false;
    const upstreamController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
        upstreamController.abort();
      }
    });

    const configs = loadProviderConfigs();
    const secrets = configs.map((c) => c.apiKey).filter(Boolean);
    const hasImage = attachmentValidation.items.some((a) => a.kind === 'image');
    const hasPdf = attachmentValidation.items.some((a) => a.kind === 'pdf');
    const hasAttachments = attachmentValidation.items.length > 0;
    const requiredCapabilities: RequiredCapability[] = ['text'];
    if (hasImage) requiredCapabilities.push('image');
    if (hasPdf) requiredCapabilities.push('pdf');

    const basePrompt =
      message.trim() ||
      (hasAttachments
        ? 'Please analyze and summarize the attached file(s) clearly.'
        : '');

    const { eligible, skippedReasons } = usageManager.getOrderedCandidates(
      configs,
      requiredCapabilities
    );

    if (eligible.length === 0) {
      if (allowDemoFallback) {
        await streamDemoResponse(
          res,
          basePrompt,
          mode as Mode,
          hasAttachments,
          () => aborted,
          'Demo fallback (live providers unavailable)'
        );
        res.end();
        return;
      }

      const reasonText = skippedReasons.map((r) => r.reason).join(' ');
      sendSse(res, 'error', {
        code: 'NO_ELIGIBLE_PROVIDER',
        message:
          hasImage || hasPdf
            ? `Image and PDF attachments require a vision-capable provider (Gemini). ${reasonText}`
            : `All configured AI providers are temporarily unavailable. ${reasonText}`,
      });
      res.end();
      return;
    }

    try {
      const extractedDocTexts = await extractDocumentTextBlocks(attachmentValidation.items);

      // Step 1: Independent real web search when explicitly configured
      const wantsSearch = shouldRecommendSearch(mode as Mode, basePrompt);
      const independentSearchStatus = getIndependentSearchStatus();
      let independentCitations: SourceCitation[] = [];
      let searchContextBlock = '';
      let independentSearchError: string | undefined;

      if (wantsSearch && independentSearchStatus.available) {
        const searchRes = await runIndependentWebSearch(basePrompt, 6);
        if (searchRes.ok && searchRes.results.length > 0) {
          independentCitations = searchRes.results.map(({ snippet: _s, ...cite }) => cite);
          searchContextBlock = formatSearchContextBlock(searchRes.results);
        } else if (!searchRes.ok) {
          independentSearchError = searchRes.error;
        }
      }

      const trimmedHistory = trimHistoryForBudget(history, 10, 12_000);
      const urlsInPrompt = extractUrlsFromText(basePrompt);

      const baseSystemInstruction = buildSystemInstruction({
        mode: mode as Mode,
        language: settings?.language,
        responseLength: settings?.responseLength,
        writingStyle: settings?.writingStyle,
        memories: settings?.memories ?? [],
        currentDateIso: new Date().toISOString().slice(0, 10),
      });

      const systemInstruction = searchContextBlock
        ? `${baseSystemInstruction}\n\n${searchContextBlock}`
        : baseSystemInstruction;

      let emittedAnyText = false;
      let activeFailoverNote: string | undefined;

      const outcome = await runWithProviderFailover({
        candidates: eligible,
        manager: usageManager,
        secrets,
        onSwitch: (from: ProviderConfig, to: ProviderConfig) => {
          activeFailoverNote = `Switched from ${from.label} to ${to.label}`;
          if (emittedAnyText) {
            sendSse(res, 'reset', {
              provider: to.id,
              providerLabel: to.label,
              model: to.model,
              failoverNotice: activeFailoverNote,
            });
            emittedAnyText = false;
          }
        },
        execute: async (cfg) => {
          if (aborted) throw new Error('Request cancelled by user.');

          if (cfg.id === 'gemini') {
            const ai = createGeminiClient(cfg.apiKey);
            const userBlocks = buildGeminiUserContentBlocks(
              basePrompt,
              attachmentValidation.items,
              extractedDocTexts
            );

            const conversationSteps = trimmedHistory.map((h) => ({
              type: h.role === 'user' ? ('user_input' as const) : ('model_output' as const),
              content: [{ type: 'text' as const, text: h.content }],
            }));

            const modelCandidates = getGeminiModelCandidates(cfg.model);
            let lastGeminiErr: unknown = null;
            let searchSkippedDueToQuota = false;

            for (const candidateModel of modelCandidates) {
              if (aborted) throw new Error('Request cancelled by user.');

              const canTryGeminiSearch =
                wantsSearch &&
                independentCitations.length === 0 &&
                Date.now() >= geminiSearchQuotaCooldownUntil;

              const searchAttempts = canTryGeminiSearch ? [true, false] : [false];

              for (const withSearchTool of searchAttempts) {
                if (aborted) throw new Error('Request cancelled by user.');

                const tools: Array<{ type: 'google_search' } | { type: 'url_context' }> = [];
                if (withSearchTool) tools.push({ type: 'google_search' });
                if (urlsInPrompt.length > 0 && withSearchTool) {
                  tools.push({ type: 'url_context' });
                }

                const noteParts: string[] = [];
                if (activeFailoverNote) noteParts.push(activeFailoverNote);
                if (candidateModel !== cfg.model) {
                  noteParts.push(`Model fallback: ${candidateModel}`);
                }

                sendSse(res, 'meta', {
                  mode,
                  provider: cfg.id,
                  providerLabel: cfg.label,
                  model: candidateModel,
                  searchEnabled: withSearchTool || independentCitations.length > 0,
                  failoverNotice: noteParts.length ? noteParts.join(' · ') : undefined,
                });

                try {
                  const reqTimeoutMs = withSearchTool ? 10_000 : 25_000;
                  const combinedSignal =
                    typeof AbortSignal.any === 'function'
                      ? AbortSignal.any([upstreamController.signal, AbortSignal.timeout(reqTimeoutMs)])
                      : upstreamController.signal;

                  const stream = await ai.interactions.create(
                    {
                      model: candidateModel,
                      input: [
                        ...conversationSteps,
                        { type: 'user_input' as const, content: userBlocks },
                      ] as never,
                      system_instruction: systemInstruction,
                      ...(tools.length > 0 ? { tools } : {}),
                      ...(mode === 'research' && candidateModel !== 'gemini-3.5-flash-lite'
                        ? { generation_config: { thinking_level: 'high' as const } }
                        : {}),
                      stream: true,
                      store: false,
                    },
                    {
                      retries: { strategy: 'none' },
                      timeout_ms: reqTimeoutMs,
                      fetchOptions: { signal: combinedSignal },
                    }
                  );

                  let fullText = '';
                  const collectedSources = new Map<string, SourceCitation>();
                  for (const c of independentCitations) {
                    collectedSources.set(c.url, c);
                  }
                  let observedSearchStep = independentCitations.length > 0;

                  const mergeSources = (next: SourceCitation[]) => {
                    for (const s of next) {
                      if (!collectedSources.has(s.url)) collectedSources.set(s.url, s);
                    }
                  };

                  for await (const event of stream) {
                    if (aborted) break;

                    if (event.event_type === 'step.start' || event.event_type === 'step.stop') {
                      const stepObj = (event as unknown as { step?: { type?: string } }).step;
                      if (
                        stepObj?.type === 'google_search_call' ||
                        stepObj?.type === 'google_search_result'
                      ) {
                        observedSearchStep = true;
                      }
                      if (stepObj) mergeSources(extractCitationsFromSteps([stepObj]));
                    } else if (
                      event.event_type === 'step.delta' &&
                      event.delta &&
                      event.delta.type === 'text' &&
                      event.delta.text
                    ) {
                      fullText += event.delta.text;
                      emittedAnyText = true;
                      sendSse(res, 'delta', { text: event.delta.text });
                    } else if (event.event_type === 'interaction.completed') {
                      const steps = event.interaction?.steps ?? [];
                      for (const st of steps) {
                        if (
                          st.type === 'google_search_call' ||
                          st.type === 'google_search_result'
                        ) {
                          observedSearchStep = true;
                        }
                      }
                      mergeSources(extractCitationsFromSteps(steps));
                      if (!fullText) {
                        const fallbackChunks: string[] = [];
                        for (const st of steps) {
                          if (st.type === 'model_output' && Array.isArray(st.content)) {
                            for (const block of st.content) {
                              if (block.type === 'text' && typeof block.text === 'string') {
                                fallbackChunks.push(block.text);
                              }
                            }
                          }
                        }
                        const joined = fallbackChunks.join('');
                        if (joined) {
                          fullText = joined;
                          emittedAnyText = true;
                          sendSse(res, 'delta', { text: fullText });
                        }
                      }
                    }
                  }

                  if (!aborted && !fullText.trim()) {
                    throw new Error('Gemini returned an empty response.');
                  }

                  const promptEst =
                    estimateTokens(systemInstruction) +
                    estimateTokens(trimmedHistory.map((h) => h.content).join('\n')) +
                    estimateTokens(extractedDocTexts.join('\n')) +
                    estimateTokens(basePrompt);

                  const actualSearchUsed = observedSearchStep || collectedSources.size > 0;

                  return {
                    text: fullText,
                    sources: Array.from(collectedSources.values()),
                    searchUsed: actualSearchUsed,
                    searchFallbackNoWeb: wantsSearch && !actualSearchUsed && (searchSkippedDueToQuota || Date.now() < geminiSearchQuotaCooldownUntil),
                    usedModel: candidateModel,
                    promptTokens: promptEst,
                    completionTokens: estimateTokens(fullText),
                  };
                } catch (err) {
                  lastGeminiErr = err;
                  const classified = classifyProviderError(err, { secrets });

                  // If live search tool specifically hit free-tier quota, pause search tool
                  // and immediately retry THIS model without search for a fast real AI reply!
                  if (withSearchTool && (classified.kind === 'rate_limit' || classified.kind === 'overload')) {
                    geminiSearchQuotaCooldownUntil = Date.now() + 5 * 60_000;
                    searchSkippedDueToQuota = true;
                    continue;
                  }

                  if (classified.kind === 'auth') {
                    throw err; // never retry invalid key across models
                  }

                  if (emittedAnyText) {
                    sendSse(res, 'reset', {
                      provider: cfg.id,
                      providerLabel: cfg.label,
                      model: candidateModel,
                    });
                    emittedAnyText = false;
                  }
                  // Try next Gemini model candidate on 503/429/404
                  break;
                }
              }
            }

            throw lastGeminiErr ?? new Error('All Gemini models are temporarily unavailable.');
          }

          // OpenAI-compatible path: Groq (primary) or OpenRouter (fallback 2)
          sendSse(res, 'meta', {
            mode,
            provider: cfg.id,
            providerLabel: cfg.label,
            model: cfg.model,
            searchEnabled: independentCitations.length > 0,
            failoverNotice: activeFailoverNote,
          });

          const docCombined =
            extractedDocTexts.length > 0
              ? `${extractedDocTexts.join('\n\n')}\n\n${basePrompt}`
              : basePrompt;

          const oaiMessages = [
            { role: 'system' as const, content: systemInstruction },
            ...trimmedHistory.map((h) => ({
              role: h.role as 'user' | 'assistant',
              content: h.content,
            })),
            { role: 'user' as const, content: docCombined },
          ];

          const resObj = await streamOpenAICompatibleChat({
            cfg,
            messages: oaiMessages,
            signal: upstreamController.signal,
            onDelta: (chunk) => {
              if (!aborted) {
                emittedAnyText = true;
                sendSse(res, 'delta', { text: chunk });
              }
            },
          });

          return {
            text: resObj.text,
            sources: independentCitations,
            searchUsed: independentCitations.length > 0,
            searchFallbackNoWeb: wantsSearch && independentCitations.length === 0,
            usedModel: cfg.model,
            promptTokens: resObj.promptTokens,
            completionTokens: resObj.completionTokens,
          };
        },
      });

      if (!aborted) {
        const finalModel = outcome.result.usedModel || outcome.provider.model;
        usageManager.recordSuccess(outcome.provider.id, finalModel, {
          prompt: outcome.result.promptTokens,
          completion: outcome.result.completionTokens,
        });

        let searchNotice: string | undefined;
        if (wantsSearch && !outcome.result.searchUsed) {
          if (independentSearchError) {
            searchNotice = `Live web search could not be reached (${independentSearchError}). Answer generated without live web results.`;
          } else if (outcome.result.searchFallbackNoWeb) {
            searchNotice =
              'Live web search is currently unavailable on this free tier (no independent search key set and search quota paused). Verify current details independently.';
          } else if (mode === 'search' || mode === 'research') {
            searchNotice =
              'Live web search returned no cited pages for this query. Verify time-sensitive details independently.';
          }
        }

        if (outcome.result.sources.length > 0) {
          sendSse(res, 'sources', { sources: outcome.result.sources });
        }

        sendSse(res, 'done', {
          fullText: outcome.result.text,
          sources: outcome.result.sources,
          searchUsed: outcome.result.searchUsed,
          searchNotice,
          provider: outcome.provider.id as ProviderId,
          providerLabel: outcome.provider.label,
          model: finalModel,
          failoverFrom: outcome.failoverFrom,
          failoverNotice: activeFailoverNote,
          isDemo: false,
        });
      }
      res.end();
    } catch (err) {
      if (!aborted) {
        if (allowDemoFallback) {
          await streamDemoResponse(
            res,
            basePrompt,
            mode as Mode,
            hasAttachments,
            () => aborted,
            'Demo fallback (live providers unavailable)'
          );
        } else {
          const messageText =
            err instanceof Error ? err.message : 'Unable to complete the response right now.';
          sendSse(res, 'error', { code: 'PROVIDERS_UNAVAILABLE', message: messageText });
        }
      }
      res.end();
    }
  });

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    const configured = loadProviderConfigs()
      .filter((c) => c.configured)
      .map((c) => `${c.label} (${c.model})`);
    console.log(
      `NEXUS AI server running on http://localhost:${PORT} · providers: ${
        configured.length ? configured.join(' -> ') : 'none (Demo Mode fallback ready)'
      }`
    );
  });
}

createServer().catch((err) => {
  console.error('Failed to start NEXUS AI server:', err);
  process.exit(1);
});
