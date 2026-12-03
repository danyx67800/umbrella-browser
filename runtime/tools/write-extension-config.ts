import { join } from 'node:path';
import { writeExtensionRuntimeConfig } from '../extension-config.ts';
import { APP_VERSION, installationRoot } from '../paths.ts';

/**
 * `npm run build` leaves a placeholder configuration so the pages can explain
 * that the shell has not started yet. The real port and token are written on
 * every launch.
 */
writeExtensionRuntimeConfig(join(installationRoot(), 'extension'), {
  port: 0,
  token: '',
  version: APP_VERSION,
  startedAt: 0
});
console.log('[Umbrella] extension pages built; runtime config placeholder written.');
