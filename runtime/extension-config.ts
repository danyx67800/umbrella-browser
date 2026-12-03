import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * The extension pages learn where the shell listens from a small generated
 * script inside the extension folder. The token is random per launch, so a
 * page from another origin cannot reach the loopback RPC endpoint.
 */
export const RUNTIME_CONFIG_FILE = 'runtime-config.json';

export type ExtensionRuntimeConfig = {
  port: number;
  token: string;
  version: string;
  startedAt: number;
};

export function runtimeConfigPath(extensionDirectory: string) {
  return join(extensionDirectory, 'pages', RUNTIME_CONFIG_FILE);
}

export function writeExtensionRuntimeConfig(extensionDirectory: string, config: ExtensionRuntimeConfig) {
  const path = runtimeConfigPath(extensionDirectory);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(config, null, 2), 'utf8');
  return path;
}
