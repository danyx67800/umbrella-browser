import assert from 'node:assert/strict';
import test from 'node:test';
import { browserUserAgent } from './user-agent.ts';

const ELECTRON_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) umbrella/0.4.8 Chrome/140.0.7339.0 Electron/45.4.1 Safari/537.36';

test('rimuove i token Electron e del prodotto', () => {
  assert.equal(
    browserUserAgent(ELECTRON_UA, 'umbrella'),
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.0 Safari/537.36'
  );
});

test('non tocca un user agent già pulito', () => {
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  assert.equal(browserUserAgent(chrome, 'umbrella'), chrome);
});

test('non lascia spazi doppi', () => {
  assert.equal(browserUserAgent('a   Electron/45.0.0  b', 'umbrella'), 'a b');
});
