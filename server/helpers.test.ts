import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemInstruction,
  extractCitationsFromSteps,
  extractDomain,
  extractUrlsFromText,
  isSafeHttpUrl,
  mapGeminiError,
  shouldRecommendSearch,
  validateIncomingAttachments,
} from './helpers';

test('isSafeHttpUrl allows only http and https', () => {
  assert.equal(isSafeHttpUrl('https://ai.google.dev/gemini-api'), true);
  assert.equal(isSafeHttpUrl('http://example.com/path'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('not-a-url'), false);
});

test('extractDomain strips www prefix cleanly', () => {
  assert.equal(extractDomain('https://www.reuters.com/world/'), 'reuters.com');
  assert.equal(extractDomain('https://docs.python.org/3/'), 'docs.python.org');
});

test('extractUrlsFromText finds valid unique URLs and trims punctuation', () => {
  const urls = extractUrlsFromText(
    'Compare https://example.com/a, and https://example.com/b. Ignore javascript:foo(). Repeat https://example.com/a.'
  );
  assert.deepEqual(urls, ['https://example.com/a', 'https://example.com/b']);
});

test('shouldRecommendSearch triggers for search/research modes and time-sensitive queries', () => {
  assert.equal(shouldRecommendSearch('search', 'Explain photosynthesis'), true);
  assert.equal(shouldRecommendSearch('research', 'Compare EV battery chemistries'), true);
  assert.equal(shouldRecommendSearch('auto', 'What is the latest Python release?'), true);
  assert.equal(shouldRecommendSearch('auto', 'Explain recursion simply'), false);
  assert.equal(shouldRecommendSearch('coding', 'Check https://react.dev/reference'), true);
});

test('extractCitationsFromSteps deduplicates and filters unsafe URLs', () => {
  const steps = [
    {
      type: 'model_output',
      content: [
        {
          type: 'text',
          text: 'Hello',
          annotations: [
            {
              type: 'url_citation',
              url: 'https://www.bbc.com/news/tech',
              title: 'BBC Technology',
              published_date: '2026-12-20',
            },
            {
              type: 'url_citation',
              url: 'javascript:evil()',
              title: 'Bad',
            },
            {
              type: 'url_citation',
              url: 'https://www.bbc.com/news/tech',
              title: 'BBC Technology',
            },
          ],
        },
      ],
    },
  ];
  const citations = extractCitationsFromSteps(steps);
  assert.equal(citations.length, 1);
  assert.equal(citations[0].domain, 'bbc.com');
  assert.equal(citations[0].publishedDate, '2026-12-20');
});

test('validateIncomingAttachments enforces limits and MIME rules', () => {
  const valid = validateIncomingAttachments([
    { name: 'notes.txt', mimeType: 'text/plain', size: 12, kind: 'text', textContent: 'hello world!' },
  ]);
  assert.equal(valid.ok, true);
  assert.equal(valid.items.length, 1);

  const badImg = validateIncomingAttachments([
    { name: 'bad.svg', mimeType: 'image/svg+xml', size: 100, kind: 'image', dataBase64: 'abc' },
  ]);
  assert.equal(badImg.ok, false);

  const tooBig = validateIncomingAttachments([
    { name: 'huge.pdf', mimeType: 'application/pdf', size: 11 * 1024 * 1024, kind: 'pdf', dataBase64: 'abc' },
  ]);
  assert.equal(tooBig.ok, false);
});

test('buildSystemInstruction includes mode, writing style, and memories', () => {
  const inst = buildSystemInstruction({
    mode: 'research',
    responseLength: 'detailed',
    writingStyle: 'simple',
    memories: ['Prefers concise TypeScript examples'],
    currentDateIso: '2026-12-28',
  });
  assert.match(inst, /RESEARCH MODE/);
  assert.match(inst, /plain, everyday language/);
  assert.match(inst, /Prefers concise TypeScript examples/);
  assert.match(inst, /2026-12-28/);
});

test('mapGeminiError classifies rate limit and auth errors honestly', () => {
  assert.equal(mapGeminiError(new Error('429 RESOURCE_EXHAUSTED')).status, 429);
  assert.equal(mapGeminiError(new Error('API_KEY_INVALID')).status, 403);
  assert.equal(mapGeminiError(new Error('model NOT_FOUND 404')).status, 404);
});
