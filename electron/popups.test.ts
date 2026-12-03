import assert from 'node:assert/strict';
import test from 'node:test';
import { isBlankPopupUrl, isKnownAuthPopupUrl, shouldOpenInPopup } from './popups.ts';

test('riconosce i popup di accesso con Google', () => {
  assert.equal(isKnownAuthPopupUrl('https://accounts.google.com/o/oauth2/v2/auth?client_id=x'), true);
  assert.equal(isKnownAuthPopupUrl('https://accounts.google.com/v3/signin/identifier'), true);
  assert.equal(isKnownAuthPopupUrl('https://accounts.google.it/o/oauth2/auth'), true);
  assert.equal(isKnownAuthPopupUrl('https://gsi.google.com/gsi/select'), true);
  assert.equal(isKnownAuthPopupUrl('http://accounts.google.com/signin'), false);
  assert.equal(isKnownAuthPopupUrl('https://accounts.google.com.evil.test/signin'), false);
});

test('riconosce gli altri provider di accesso', () => {
  assert.equal(isKnownAuthPopupUrl('https://appleid.apple.com/auth/authorize'), true);
  assert.equal(isKnownAuthPopupUrl('https://login.microsoftonline.com/common/oauth2/v2.0/authorize'), true);
  assert.equal(isKnownAuthPopupUrl('https://www.facebook.com/v19.0/dialog/oauth?client_id=1'), true);
  assert.equal(isKnownAuthPopupUrl('https://www.facebook.com/some-page'), false);
});

test('mantiene in popup gli endpoint OAuth HTTPS ospitati dal sito che avvia il login', () => {
  assert.equal(shouldOpenInPopup('https://auth.example.com/oauth2/authorize?client_id=abc&redirect_uri=https%3A%2F%2Fapp.example.com', 'foreground-tab'), true);
  assert.equal(shouldOpenInPopup('https://example.com/auth/google', 'foreground-tab'), true);
  assert.equal(shouldOpenInPopup('https://example.com/account/help', 'foreground-tab'), false);
  assert.equal(shouldOpenInPopup('http://example.com/oauth/authorize?client_id=abc', 'foreground-tab'), false);
});

test('window.open diventa un popup, i link restano schede', () => {
  assert.equal(shouldOpenInPopup('https://example.com/pagina', 'new-window'), true);
  assert.equal(shouldOpenInPopup('about:blank', 'new-window'), true);
  assert.equal(shouldOpenInPopup('https://example.com/pagina', 'foreground-tab'), false);
  assert.equal(shouldOpenInPopup('https://accounts.google.com/o/oauth2/auth', 'foreground-tab'), true);
});

// Electron 45 reports a plain window.open('about:blank') as 'foreground-tab',
// so the blank-popup rule cannot depend on the disposition.
test('il popup vuoto resta un popup anche come scheda in primo piano', () => {
  assert.equal(shouldOpenInPopup('about:blank', 'foreground-tab'), true);
  assert.equal(shouldOpenInPopup('', 'foreground-tab'), true);
});

test('riconosce i popup vuoti usati per il post di un form', () => {
  assert.equal(isBlankPopupUrl('about:blank'), true);
  assert.equal(isBlankPopupUrl(''), true);
  assert.equal(isBlankPopupUrl(' '), false);
  assert.equal(isBlankPopupUrl('https://example.com'), false);
});
