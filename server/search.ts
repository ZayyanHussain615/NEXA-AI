import { extractDomain, isSafeHttpUrl, type SourceCitation } from './helpers';

export type SearchEngineId = 'tavily' | 'brave' | 'serper' | 'none';

export interface SearchResultItem extends SourceCitation {
  snippet: string;
}

export interface SearchStatusInfo {
  available: boolean;
  engine: SearchEngineId;
  label: string;
}

export interface WebSearchResponse {
  ok: boolean;
  engine: SearchEngineId;
  results: SearchResultItem[];
  error?: string;
}

function readEnv(name: string): string {
  const val = process.env[name]?.trim() || '';
  if (!val || val.startsWith('MY_')) return '';
  return val;
}

export function getIndependentSearchStatus(): SearchStatusInfo {
  if (readEnv('TAVILY_API_KEY')) {
    return { available: true, engine: 'tavily', label: 'Tavily Web Search' };
  }
  if (readEnv('BRAVE_SEARCH_API_KEY')) {
    return { available: true, engine: 'brave', label: 'Brave Web Search' };
  }
  if (readEnv('SERPER_API_KEY')) {
    return { available: true, engine: 'serper', label: 'Serper Web Search' };
  }
  return { available: false, engine: 'none', label: 'Not configured' };
}

export function normalizeSearchResults(
  rawItems: Array<{
    url?: unknown;
    title?: unknown;
    snippet?: unknown;
    publishedDate?: unknown;
  }>,
  maxItems = 8
): SearchResultItem[] {
  const byUrl = new Map<string, SearchResultItem>();
  for (const item of rawItems) {
    if (typeof item.url !== 'string' || !isSafeHttpUrl(item.url)) continue;
    const url = item.url.trim();
    if (byUrl.has(url)) continue;
    const domain = extractDomain(url);
    const title =
      typeof item.title === 'string' && item.title.trim()
        ? item.title.trim().slice(0, 180)
        : domain;
    const snippet =
      typeof item.snippet === 'string' ? item.snippet.trim().slice(0, 420) : '';
    const publishedDate =
      typeof item.publishedDate === 'string' && item.publishedDate.trim()
        ? item.publishedDate.trim().slice(0, 40)
        : undefined;
    byUrl.set(url, {
      url,
      domain,
      title,
      snippet,
      ...(publishedDate ? { publishedDate } : {}),
    });
    if (byUrl.size >= maxItems) break;
  }
  return Array.from(byUrl.values());
}

export function formatSearchContextBlock(results: SearchResultItem[]): string {
  if (results.length === 0) return '';
  const lines = results.map((r, i) => {
    const datePart = r.publishedDate ? ` (${r.publishedDate})` : '';
    return `[${i + 1}] ${r.title}${datePart}\nURL: ${r.url}\nSnippet: ${r.snippet || 'No snippet available.'}`;
  });
  return [
    'Live Web Search Results (cite only these verified URLs; do not invent sources or statistics):',
    ...lines,
  ].join('\n\n');
}

export async function runIndependentWebSearch(
  query: string,
  maxResults = 6,
  fetchImpl: typeof fetch = fetch
): Promise<WebSearchResponse> {
  const cleanQuery = query.trim().slice(0, 400);
  if (!cleanQuery) {
    return { ok: false, engine: 'none', results: [], error: 'Empty search query.' };
  }

  const tavilyKey = readEnv('TAVILY_API_KEY');
  const braveKey = readEnv('BRAVE_SEARCH_API_KEY');
  const serperKey = readEnv('SERPER_API_KEY');

  if (tavilyKey) {
    try {
      const res = await fetchImpl('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          api_key: tavilyKey,
          query: cleanQuery,
          max_results: maxResults,
          search_depth: 'basic',
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          engine: 'tavily',
          results: [],
          error: `Web search returned HTTP ${res.status}.`,
        };
      }
      const data = (await res.json()) as {
        results?: Array<{
          url?: string;
          title?: string;
          content?: string;
          published_date?: string;
        }>;
      };
      const results = normalizeSearchResults(
        (data.results ?? []).map((r) => ({
          url: r.url,
          title: r.title,
          snippet: r.content,
          publishedDate: r.published_date,
        })),
        maxResults
      );
      return { ok: true, engine: 'tavily', results };
    } catch {
      return {
        ok: false,
        engine: 'tavily',
        results: [],
        error: 'Unable to reach Tavily web search.',
      };
    }
  }

  if (braveKey) {
    try {
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.searchParams.set('q', cleanQuery);
      url.searchParams.set('count', String(maxResults));
      const res = await fetchImpl(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Subscription-Token': braveKey,
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        return {
          ok: false,
          engine: 'brave',
          results: [],
          error: `Web search returned HTTP ${res.status}.`,
        };
      }
      const data = (await res.json()) as {
        web?: {
          results?: Array<{
            url?: string;
            title?: string;
            description?: string;
            age?: string;
          }>;
        };
      };
      const results = normalizeSearchResults(
        (data.web?.results ?? []).map((r) => ({
          url: r.url,
          title: r.title,
          snippet: r.description,
          publishedDate: r.age,
        })),
        maxResults
      );
      return { ok: true, engine: 'brave', results };
    } catch {
      return {
        ok: false,
        engine: 'brave',
        results: [],
        error: 'Unable to reach Brave web search.',
      };
    }
  }

  if (serperKey) {
    try {
      const res = await fetchImpl('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': serperKey,
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ q: cleanQuery, num: maxResults }),
      });
      if (!res.ok) {
        return {
          ok: false,
          engine: 'serper',
          results: [],
          error: `Web search returned HTTP ${res.status}.`,
        };
      }
      const data = (await res.json()) as {
        organic?: Array<{
          link?: string;
          title?: string;
          snippet?: string;
          date?: string;
        }>;
      };
      const results = normalizeSearchResults(
        (data.organic ?? []).map((r) => ({
          url: r.link,
          title: r.title,
          snippet: r.snippet,
          publishedDate: r.date,
        })),
        maxResults
      );
      return { ok: true, engine: 'serper', results };
    } catch {
      return {
        ok: false,
        engine: 'serper',
        results: [],
        error: 'Unable to reach Serper web search.',
      };
    }
  }

  return {
    ok: false,
    engine: 'none',
    results: [],
    error: 'No independent search API key is configured.',
  };
}
