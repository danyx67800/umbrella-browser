import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { preserveCorruptDatabase } from './database-recovery.ts';

test('preserves a corrupt database before a later save replaces the original', () => {
  const directory = mkdtempSync(join(tmpdir(), 'umbrella-database-'));
  try {
    const databasePath = join(directory, 'browser-data.json');
    writeFileSync(databasePath, '{"bookmarks":', 'utf8');

    const backupPath = preserveCorruptDatabase(databasePath, 123);
    writeFileSync(databasePath, '{"bookmarks":[]}', 'utf8');

    assert.equal(readFileSync(backupPath, 'utf8'), '{"bookmarks":');
    assert.equal(readFileSync(databasePath, 'utf8'), '{"bookmarks":[]}');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('does not overwrite an existing recovery copy', () => {
  const directory = mkdtempSync(join(tmpdir(), 'umbrella-database-'));
  try {
    const databasePath = join(directory, 'browser-data.json');
    writeFileSync(databasePath, 'broken', 'utf8');
    const backupPath = preserveCorruptDatabase(databasePath, 123);

    assert.throws(() => preserveCorruptDatabase(databasePath, 123));
    assert.equal(readFileSync(backupPath, 'utf8'), 'broken');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
