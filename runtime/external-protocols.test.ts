import assert from 'node:assert/strict';
import test from 'node:test';
import { externalLaunchScheme, isLaunchableExternalProtocol } from './external-protocols.ts';

test('riconosce il protocollo di lancio di Roblox', () => {
  assert.equal(
    isLaunchableExternalProtocol('roblox-player:1+launchmode:play+gameinfo:abc+launchtime:1795899769519+placelauncherurl:https%3A%2F%2Fwww.roblox.com%2FGame%2FPlaceLauncher.ashx'),
    true
  );
  assert.equal(isLaunchableExternalProtocol('roblox://experiences/start?placeId=1818'), true);
  assert.equal(externalLaunchScheme('roblox-player:1+launchmode:play'), 'roblox-player');
});

test('riconosce gli altri launcher installabili', () => {
  assert.equal(isLaunchableExternalProtocol('steam://run/730'), true);
  assert.equal(isLaunchableExternalProtocol('com.epicgames.launcher://apps/Fortnite'), true);
  assert.equal(isLaunchableExternalProtocol('discord://-/channels/@me'), true);
});

test('non inoltra schemi web o pericolosi', () => {
  for (const url of [
    'https://www.roblox.com/home',
    'http://example.com',
    'mailto:test@example.com',
    'file:///C:/Windows/System32/calc.exe',
    'javascript:alert(1)',
    'data:text/html,<h1>x</h1>',
    'ms-msdt:/id',
    'unknown-app://open'
  ]) {
    assert.equal(isLaunchableExternalProtocol(url), false, url);
  }
  assert.equal(externalLaunchScheme('non è un url'), null);
});
