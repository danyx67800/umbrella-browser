import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildEngineArguments, engineCandidates, findEngine, parseDevToolsActivePort } from './engine.ts';

test('buildEngineArguments uses a dedicated profile and a loopback DevTools port', () => {
  const args = buildEngineArguments({
    binaryPath: 'chrome.exe',
    profileDirectory: 'C\\Umbrella\\profile',
    extensionDirectories: ['C\\Umbrella\\extension', 'C:\\ext'],
    remoteDebuggingPort: 0,
    urls: ['https://example.com']
  });
  assert.ok(args.includes('--user-data-dir=C\\Umbrella\\profile'));
  assert.ok(args.includes('--profile-directory=Default'));
  assert.ok(args.includes('--remote-debugging-port=0'));
  assert.ok(args.includes('--remote-allow-origins=*'));
  assert.ok(args.includes('--load-extension=C\\Umbrella\\extension,C:\\ext'));
  assert.ok(args.includes('--disable-extensions-except=C\\Umbrella\\extension,C:\\ext'));
  assert.deepEqual(args.slice(-1), ['https://example.com']);
});

test('buildEngineArguments never forwards dangerous or local schemes', () => {
  const args = buildEngineArguments({
    binaryPath: 'chrome.exe',
    profileDirectory: 'profile',
    remoteDebuggingPort: null,
    urls: ['javascript:alert(1)', 'file:///C:/secret.txt', 'data:text/html,x', 'https://ok.example', '']
  });
  assert.ok(!args.some((arg) => arg.startsWith('javascript:')));
  assert.ok(!args.some((arg) => arg.startsWith('file:')));
  assert.ok(!args.some((arg) => arg.startsWith('data:')));
  assert.ok(args.includes('https://ok.example'));
  assert.ok(!args.some((arg) => arg.startsWith('--remote-debugging-port')));
});

test('buildEngineArguments appends only the Windows-associated local HTML document', () => {
  const args = buildEngineArguments({
    binaryPath: 'chrome.exe',
    profileDirectory: 'profile',
    remoteDebuggingPort: 0,
    urls: ['file:///C:/secret.txt', 'https://example.com'],
    localHtmlUrl: 'file:///C:/docs/page.html'
  });
  assert.ok(args.includes('file:///C:/docs/page.html'));
  assert.ok(!args.includes('file:///C:/secret.txt'));
  assert.ok(args.includes('https://example.com'));
});

test('buildEngineArguments starts a private window and applies performance flags', () => {
  const args = buildEngineArguments({
    binaryPath: 'chrome.exe',
    profileDirectory: 'profile',
    remoteDebuggingPort: 0,
    incognito: true,
    performanceMode: true,
    theme: 'dark'
  });
  assert.ok(args.includes('--incognito'));
  assert.ok(args.includes('--renderer-process-limit=4'));
  assert.ok(args.includes('--force-dark-mode'));
});

test('parseDevToolsActivePort reads the file Chromium writes', () => {
  assert.deepEqual(parseDevToolsActivePort('51234\n/devtools/browser/abc-123\n'), {
    port: 51234,
    webSocketPath: '/devtools/browser/abc-123'
  });
  assert.equal(parseDevToolsActivePort('not-a-port\n/devtools/browser/x'), null);
  assert.equal(parseDevToolsActivePort('0\n/devtools/browser/x'), null);
  assert.equal(parseDevToolsActivePort('1234\n'), null);
});

test('engineCandidates resolves environment, bundled folders and PATH in order', () => {
  const candidates = engineCandidates({
    configuredPath: 'C:\\custom\\chrome.exe',
    bundledDirectories: ['C:\\Umbrella\\engine', 'C:\\Umbrella\\engine'],
    env: { UMBRELLA_CHROMIUM: 'D:\\ungoogled\\chromium', PATH: 'C:\\Windows' }
  });
  assert.equal(candidates[0], 'C:\\custom\\chrome.exe');
  assert.ok(candidates.includes(join('D:\\ungoogled\\chromium', 'chrome.exe')));
  assert.ok(candidates.includes(join('C:\\Umbrella\\engine', 'chrome.exe')));
  assert.equal(new Set(candidates).size, candidates.length);
});

test('findEngine returns an existing executable only', () => {
  const directory = mkdtempSync(join(tmpdir(), 'umbrella-engine-'));
  mkdirSync(join(directory, 'chrome.exe'), { recursive: true });
  assert.equal(findEngine({ bundledDirectories: [directory], env: { PATH: '' } }), null, 'a directory is not an engine');
  rmSync(join(directory, 'chrome.exe'), { recursive: true, force: true });
  writeFileSync(join(directory, 'chrome.exe'), 'fake');
  assert.equal(findEngine({ bundledDirectories: [directory], env: { PATH: '' } }), join(directory, 'chrome.exe'));
});
