import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { findAssociatedHtmlFileUrl, isAllowedAssociatedHtmlNavigation } from './html-file-associations.ts';

test('resolves only existing HTML files from command-line arguments', () => {
  const directory = mkdtempSync(join(tmpdir(), 'umbrella-file-association-'));
  try {
    const html = join(directory, 'page with spaces.html');
    const text = join(directory, 'notes.txt');
    writeFileSync(html, '<html></html>');
    writeFileSync(text, 'not a page');

    assert.equal(findAssociatedHtmlFileUrl(['--open', text, html]), pathToFileURL(html).href);
    assert.equal(findAssociatedHtmlFileUrl([text]), null);
    assert.equal(findAssociatedHtmlFileUrl([join(directory, 'missing.htm')]), null);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('allows only the associated local HTML document, not another file or remote file URL', () => {
  const allowed = 'file:///C:/Users/test/page.html';
  assert.equal(isAllowedAssociatedHtmlNavigation(allowed, 'file:///C:/Users/test/page.html#section'), true);
  assert.equal(isAllowedAssociatedHtmlNavigation(allowed, 'file:///C:/Users/test/other.html'), false);
  assert.equal(isAllowedAssociatedHtmlNavigation(allowed, 'https://example.com/'), false);
  assert.equal(isAllowedAssociatedHtmlNavigation(null, 'file:///C:/Users/test/page.html'), false);
});
