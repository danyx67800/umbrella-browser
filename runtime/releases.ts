import { APP_VERSION } from './paths.ts';

/**
 * Release checks for the fork. The shell is distributed as a portable folder
 * next to its ungoogled-chromium engine, so installation stays a manual step:
 * the browser reports the available release and opens its download page.
 */
export const RELEASES_API = 'https://api.github.com/repos/danyx67800/umbrella-browser/releases/latest';
export const RELEASES_PAGE = 'https://github.com/danyx67800/umbrella-browser/releases/latest';

export type UpdateStatus = 'idle' | 'checking' | 'available' | 'up-to-date' | 'error';

export type UpdateState = {
  status: UpdateStatus;
  currentVersion: string;
  availableVersion: string | null;
  releaseName: string | null;
  releaseNotes: string | null;
  releaseUrl: string;
  error: string | null;
  unsupportedReason: string | null;
};

type GithubRelease = {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
};

export function parseVersion(value: string): number[] {
  const cleaned = value.trim().replace(/^v/i, '');
  const parts = cleaned.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.some((part) => !Number.isFinite(part))) return [];
  return parts;
}

function prerelease(value: string) {
  const withoutPrefix = value.trim().replace(/^v/i, '');
  const index = withoutPrefix.indexOf('-');
  if (index < 0) return '';
  return withoutPrefix.slice(index + 1).split('+')[0];
}

export function compareVersions(left: string, right: string): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  // Same numbers: a pre-release (1.0.0-beta) is older than the release.
  const preA = prerelease(left);
  const preB = prerelease(right);
  if (preA === preB) return 0;
  if (!preA) return 1;
  if (!preB) return -1;
  return preA < preB ? -1 : 1;
}

export function releaseFromPayload(payload: unknown, currentVersion = APP_VERSION): UpdateState {
  const release = (payload ?? {}) as GithubRelease;
  const available = typeof release.tag_name === 'string' ? release.tag_name : null;
  if (!available) {
    return {
      status: 'error',
      currentVersion,
      availableVersion: null,
      releaseName: null,
      releaseNotes: null,
      releaseUrl: RELEASES_PAGE,
      error: 'La release non contiene un numero di versione.',
      unsupportedReason: null
    };
  }
  const newer = compareVersions(available, currentVersion) > 0;
  return {
    status: newer ? 'available' : 'up-to-date',
    currentVersion,
    availableVersion: available.replace(/^v/i, ''),
    releaseName: release.name ?? available,
    releaseNotes: typeof release.body === 'string' ? release.body.slice(0, 4000) : null,
    releaseUrl: release.html_url ?? RELEASES_PAGE,
    error: null,
    unsupportedReason: null
  };
}

export async function checkForUpdates(currentVersion = APP_VERSION): Promise<UpdateState> {
  const checking: UpdateState = {
    status: 'checking',
    currentVersion,
    availableVersion: null,
    releaseName: null,
    releaseNotes: null,
    releaseUrl: RELEASES_PAGE,
    error: null,
    unsupportedReason: null
  };
  try {
    const response = await fetch(RELEASES_API, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': `Umbrella/${currentVersion}` },
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) {
      return { ...checking, status: 'error', error: `GitHub ha risposto ${response.status}.` };
    }
    return releaseFromPayload(await response.json(), currentVersion);
  } catch (error) {
    return {
      ...checking,
      status: 'error',
      error: error instanceof Error ? error.message : 'Controllo aggiornamenti non riuscito.'
    };
  }
}
