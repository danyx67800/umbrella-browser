import assert from 'node:assert/strict';
import test from 'node:test';
import { translate } from './i18n.ts';

test('uses the selected language and falls back to English for untranslated labels', () => {
  assert.equal(translate('de', 'Preferiti'), 'Lesezeichen');
  assert.equal(translate('de', 'Importa selezionati'), 'Import selected');
});

test('keeps Italian source text when no translation exists', () => {
  assert.equal(translate('it', 'Testo non tradotto'), 'Testo non tradotto');
});
