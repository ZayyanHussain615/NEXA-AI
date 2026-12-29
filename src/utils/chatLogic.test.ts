import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackTitle,
  classifyFile,
  filterConversations,
  formatFileSize,
  formatMemoriesForPrompt,
  groupConversationsByDate,
  isSafeHttpUrl,
  stripMarkdownForSpeech,
} from './chatLogic';
import type { Conversation, MemoryItem } from '../types';

test('classifyFile accepts images, PDFs, DOCX, and code/text files', () => {
  assert.deepEqual(
    classifyFile({ name: 'photo.png', type: 'image/png', size: 1200 }),
    { ok: true, kind: 'image', mimeType: 'image/png' }
  );
  assert.deepEqual(
    classifyFile({ name: 'report.pdf', type: 'application/pdf', size: 5000 }),
    { ok: true, kind: 'pdf', mimeType: 'application/pdf' }
  );
  assert.equal(
    classifyFile({ name: 'draft.docx', type: '', size: 4000 }).ok,
    true
  );
  assert.deepEqual(
    classifyFile({ name: 'index.ts', type: '', size: 300 }),
    { ok: true, kind: 'text', mimeType: 'text/plain' }
  );
  assert.equal(
    classifyFile({ name: 'virus.exe', type: 'application/octet-stream', size: 500 }).ok,
    false
  );
  assert.equal(
    classifyFile({ name: 'huge.pdf', type: 'application/pdf', size: 12 * 1024 * 1024 }).ok,
    false
  );
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
});

test('buildFallbackTitle truncates neatly', () => {
  assert.equal(
    buildFallbackTitle('Explain quantum entanglement in very simple everyday language please'),
    'Explain quantum entanglement in very simple'
  );
  assert.equal(buildFallbackTitle('   '), 'New Conversation');
});

test('filterConversations searches title and message body', () => {
  const convs: Conversation[] = [
    {
      id: '1',
      title: 'React Hooks Guide',
      createdAt: 100,
      updatedAt: 100,
      mode: 'coding',
      messages: [{ id: 'm1', role: 'user', content: 'Explain useMemo', createdAt: 100, mode: 'coding' }],
    },
    {
      id: '2',
      title: 'Trip Planning',
      createdAt: 200,
      updatedAt: 200,
      mode: 'auto',
      messages: [{ id: 'm2', role: 'user', content: 'Best cafes in Tokyo', createdAt: 200, mode: 'auto' }],
    },
  ];
  assert.equal(filterConversations(convs, 'tokyo').length, 1);
  assert.equal(filterConversations(convs, 'react').length, 1);
  assert.equal(filterConversations(convs, 'nonexistent').length, 0);
});

test('groupConversationsByDate buckets correctly', () => {
  const now = new Date('2026-12-28T15:00:00Z').getTime();
  const convs: Conversation[] = [
    { id: '1', title: 'Now', createdAt: now, updatedAt: now - 1000, mode: 'auto', messages: [] },
    { id: '2', title: 'Yesterday', createdAt: now, updatedAt: now - 28 * 3600 * 1000, mode: 'auto', messages: [] },
    { id: '3', title: 'Last month', createdAt: now, updatedAt: now - 20 * 86400 * 1000, mode: 'auto', messages: [] },
  ];
  const groups = groupConversationsByDate(convs, now);
  assert.deepEqual(groups.map((g) => g.label), ['Today', 'Yesterday', 'Older']);
});

test('formatMemoriesForPrompt respects master toggle and enabled flags', () => {
  const items: MemoryItem[] = [
    { id: '1', text: 'Uses TypeScript', category: 'preference', enabled: true, updatedAt: 1 },
    { id: '2', text: 'Secret disabled', category: 'context', enabled: false, updatedAt: 2 },
  ];
  assert.deepEqual(formatMemoriesForPrompt(items, false), []);
  assert.deepEqual(formatMemoriesForPrompt(items, true), ['[preference] Uses TypeScript']);
});

test('isSafeHttpUrl and stripMarkdownForSpeech work safely', () => {
  assert.equal(isSafeHttpUrl('https://example.com'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  const spoken = stripMarkdownForSpeech('## Hello\nCheck [docs](https://a.com).\n```js\nconst x=1\n```');
  assert.match(spoken, /Hello Check docs/);
  assert.doesNotMatch(spoken, /const x=1/);
});
