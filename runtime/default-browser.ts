import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Registers Umbrella as a browser candidate in the current user's registry and
 * reports whether Windows actually assigned HTTP and HTTPS to it. Windows keeps
 * the final decision: no browser may switch the default silently.
 */
export const PROG_ID_URL = 'UmbrellaURL';
export const PROG_ID_HTML = 'UmbrellaHTML';
export const REGISTERED_APP_NAME = 'Umbrella';
export const CAPABILITIES_KEY = 'Software\\Umbrella\\Capabilities';

export type DefaultBrowserResult = {
  registered: boolean;
  isDefault: boolean;
  settingsOpened: boolean;
  message?: string;
};

type RegCommand = { key: string; value: string | null; data?: string; type?: string };

export function registrationCommands(executablePath: string): RegCommand[] {
  const command = `"${executablePath}" "%1"`;
  const icon = `"${executablePath}",0`;
  return [
    { key: `HKCU\\Software\\Classes\\${PROG_ID_URL}`, value: null, data: 'URL:Umbrella Protocol' },
    { key: `HKCU\\Software\\Classes\\${PROG_ID_URL}`, value: 'URL Protocol', data: '' , type: 'REG_SZ' },
    { key: `HKCU\\Software\\Classes\\${PROG_ID_URL}\\DefaultIcon`, value: null, data: icon },
    { key: `HKCU\\Software\\Classes\\${PROG_ID_URL}\\shell\\open\\command`, value: null, data: command },
    { key: `HKCU\\Software\\Classes\\${PROG_ID_HTML}`, value: null, data: 'Umbrella HTML Document' },
    { key: `HKCU\\Software\\Classes\\${PROG_ID_HTML}\\DefaultIcon`, value: null, data: icon },
    { key: `HKCU\\Software\\Classes\\${PROG_ID_HTML}\\shell\\open\\command`, value: null, data: command },
    { key: `HKCU\\${CAPABILITIES_KEY}`, value: 'ApplicationName', data: 'Umbrella' },
    { key: `HKCU\\${CAPABILITIES_KEY}`, value: 'ApplicationDescription', data: 'Umbrella — browser privato basato su ungoogled-chromium' },
    { key: `HKCU\\${CAPABILITIES_KEY}`, value: 'ApplicationIcon', data: icon },
    { key: `HKCU\\${CAPABILITIES_KEY}\\URLAssociations`, value: 'http', data: PROG_ID_URL },
    { key: `HKCU\\${CAPABILITIES_KEY}\\URLAssociations`, value: 'https', data: PROG_ID_URL },
    { key: `HKCU\\${CAPABILITIES_KEY}\\FileAssociations`, value: '.htm', data: PROG_ID_HTML },
    { key: `HKCU\\${CAPABILITIES_KEY}\\FileAssociations`, value: '.html', data: PROG_ID_HTML },
    { key: 'HKCU\\Software\\RegisteredApplications', value: REGISTERED_APP_NAME, data: CAPABILITIES_KEY }
  ];
}

function regAddArgs(command: RegCommand) {
  const args = ['add', command.key];
  if (command.value === null) {
    args.push('/ve');
  } else {
    args.push('/v', command.value);
  }
  args.push('/d', command.data ?? '', '/f');
  if (command.type) args.push('/t', command.type);
  return args;
}

export async function registerBrowser(executablePath: string) {
  for (const command of registrationCommands(executablePath)) {
    await execFileAsync('reg.exe', regAddArgs(command), { windowsHide: true, timeout: 10_000 });
  }
}

async function readRegistryValue(key: string, value: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('reg.exe', ['query', key, '/v', value], { windowsHide: true, timeout: 10_000 });
    const match = /REG_SZ\s+(.+)/.exec(stdout);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

export async function checkDefaultBrowser(): Promise<boolean> {
  const http = await readRegistryValue(
    'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice',
    'ProgId'
  );
  const https = await readRegistryValue(
    'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice',
    'ProgId'
  );
  return http === PROG_ID_URL && https === PROG_ID_URL;
}

export async function openDefaultAppsSettings(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = execFile('cmd.exe', ['/c', 'start', '', `ms-settings:defaultapps?registeredAppUser=${REGISTERED_APP_NAME}`], { windowsHide: true });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });
}

export async function applyDefaultBrowserRegistration(executablePath: string): Promise<DefaultBrowserResult> {
  let registered = false;
  try {
    await registerBrowser(executablePath);
    registered = true;
  } catch (error) {
    return {
      registered: false,
      isDefault: false,
      settingsOpened: false,
      message: error instanceof Error ? error.message : 'Registrazione non riuscita.'
    };
  }
  const settingsOpened = await openDefaultAppsSettings();
  return {
    registered,
    isDefault: await checkDefaultBrowser(),
    settingsOpened,
    message: settingsOpened
      ? 'Nelle Impostazioni di Windows seleziona Umbrella per HTTP e HTTPS, poi torna qui e premi “Verifica”.'
      : 'Non è stato possibile aprire le impostazioni. Cerca Umbrella manualmente nelle app predefinite.'
  };
}
