import assert from 'node:assert/strict';
import test from 'node:test';
import { compareVersions, releaseFromPayload } from './releases.ts';

test('compareVersions orders dotted versions', () => {
  assert.equal(compareVersions('0.4.10', '0.4.11'), -1);
  assert.equal(compareVersions('v0.4.11', '0.4.11'), 0);
  assert.equal(compareVersions('0.5.0', '0.4.11'), 1);
  assert.equal(compareVersions('0.4', '0.4.0'), 0);
  assert.equal(compareVersions('1.0.0-beta', '1.0.0'), -1);
});

test('releaseFromPayload marks a newer release as available', () => {
  const state = releaseFromPayload({
    tag_name: 'v0.5.0',
    name: 'Umbrella 0.5.0',
    body: 'Novità',
    html_url: 'https://github.com/x/y/releases/tag/v0.5.0'
  }, '0.4.11');
  assert.equal(state.status, 'available');
  assert.equal(state.availableVersion, '0.5.0');
  assert.equal(state.releaseUrl, 'https://github.com/x/y/releases/tag/v0.5.0');
});

test('releaseFromPayload reports the current version as up to date', () => {
  const state = releaseFromPayload({ tag_name: 'v0.4.11' }, '0.4.11');
  assert.equal(state.status, 'up-to-date');
  assert.equal(state.availableVersion, '0.4.11');
});

test('releaseFromPayload surfaces a malformed release', () => {
  const state = releaseFromPayload({}, '0.4.11');
  assert.equal(state.status, 'error');
  assert.ok(state.error);
});
