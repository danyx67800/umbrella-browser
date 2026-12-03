import assert from 'node:assert/strict';
import test from 'node:test';
import { getHttpOrigin, requestOriginFor } from './request-origin.ts';

test('attributes a main-frame request to its destination origin', () => {
  assert.equal(requestOriginFor({
    resourceType: 'mainFrame',
    url: 'https://site-b.example/page',
    initiatorOrigin: 'https://site-a.example'
  }, 'https://site-a.example'), 'https://site-b.example');
});

test('uses the initiating document before the tab’s previous URL during navigation', () => {
  assert.equal(requestOriginFor({
    resourceType: 'script',
    url: 'https://cdn.example/app.js',
    initiatorOrigin: 'https://site-b.example'
  }, 'https://site-a.example'), 'https://site-b.example');
});

test('falls back to the tab URL and excludes private tabs', () => {
  const details = { resourceType: 'image', url: 'https://cdn.example/image.png' };
  assert.equal(requestOriginFor(details, 'https://site-a.example/path'), 'https://site-a.example');
  assert.equal(requestOriginFor(details, 'https://site-a.example/path', true), null);
});

test('accepts only HTTP and HTTPS origins', () => {
  assert.equal(getHttpOrigin('https://site.example/path'), 'https://site.example');
  assert.equal(getHttpOrigin('file:///C:/page.html'), null);
});
