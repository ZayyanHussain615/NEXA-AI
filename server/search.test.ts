import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSearchContextBlock,
  normalizeSearchResults,
} from './search';

test('8. normalizeSearchResults filters unsafe URLs, deduplicates, and preserves dates', () => {
  const results = normalizeSearchResults([
    {
      url: 'https://www.reuters.com/tech/article-1',
      title: 'Latest AI News',
      snippet: 'Key developments announced today.',
      publishedDate: '2026-12-28',
    },
    {
      url: 'https://www.reuters.com/tech/article-1',
      title: 'Duplicate',
      snippet: 'Should be skipped',
    },
    {
      url: 'javascript:alert(1)',
      title: 'Unsafe',
      snippet: 'Must be filtered',
    },
  ]);

  assert.equal(results.length, 1);
  assert.equal(results[0].domain, 'reuters.com');
  assert.equal(results[0].publishedDate, '2026-12-28');

  const contextBlock = formatSearchContextBlock(results);
  assert.match(contextBlock, /https:\/\/www\.reuters\.com\/tech\/article-1/);
  assert.match(contextBlock, /2026-12-28/);
});
