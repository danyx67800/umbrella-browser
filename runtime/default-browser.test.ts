import assert from 'node:assert/strict';
import test from 'node:test';
import { CAPABILITIES_KEY, PROG_ID_HTML, PROG_ID_URL, registrationCommands } from './default-browser.ts';

test('registration writes both ProgIDs with the shell command', () => {
  const commands = registrationCommands('C:\\Apps\\Umbrella\\Umbrella.exe');
  const values = commands.map((command) => `${command.key}|${command.value ?? ''}|${command.data ?? ''}`);
  assert.ok(values.some((value) => value.startsWith(`HKCU\\Software\\Classes\\${PROG_ID_URL}\\shell\\open\\command`)));
  assert.ok(values.some((value) => value.includes('"C:\\Apps\\Umbrella\\Umbrella.exe" "%1"')));
  assert.ok(values.some((value) => value === `HKCU\\Software\\Classes\\${PROG_ID_URL}|URL Protocol|`));
  assert.ok(values.some((value) => value.startsWith(`HKCU\\Software\\Classes\\${PROG_ID_HTML}\\DefaultIcon`)));
});

test('registration exposes HTTP, HTTPS, .htm and .html through Capabilities', () => {
  const commands = registrationCommands('Umbrella.exe');
  const key = `HKCU\\${CAPABILITIES_KEY}`;
  const pairs = commands.map((command) => `${command.key}|${command.value}|${command.data}`);
  assert.ok(pairs.includes(`${key}\\URLAssociations|http|${PROG_ID_URL}`));
  assert.ok(pairs.includes(`${key}\\URLAssociations|https|${PROG_ID_URL}`));
  assert.ok(pairs.includes(`${key}\\FileAssociations|.htm|${PROG_ID_HTML}`));
  assert.ok(pairs.includes(`${key}\\FileAssociations|.html|${PROG_ID_HTML}`));
  assert.ok(pairs.includes(`HKCU\\Software\\RegisteredApplications|Umbrella|${CAPABILITIES_KEY}`));
});
