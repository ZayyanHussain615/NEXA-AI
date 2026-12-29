import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoResponse } from './demo';

test('demo mode handles greeting, AI explanation, Python code, and labelled sample research', () => {
  const greet = buildDemoResponse('Hi NEXUS AI', 'auto', false);
  assert.match(greet.text, /NEXUS AI/);

  const ai = buildDemoResponse('Explain artificial intelligence', 'study', false);
  assert.match(ai.text, /Artificial Intelligence/);

  const py = buildDemoResponse('Write a simple Python program', 'coding', false);
  assert.match(py.text, /```python/);

  const research = buildDemoResponse('Research the latest AI developments', 'research', false);
  assert.match(research.text, /Not Live Search/i);
  assert.ok(research.searchNotice);
  // Ensure zero fabricated external URLs
  assert.doesNotMatch(research.text, /https?:\/\//);
});
