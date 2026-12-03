import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { APP_VERSION, ipcStatePath } from './paths.ts';

/**
 * The shell is also the browser's UI server. Every Umbrella page (new tab,
 * panel, settings) is served from this loopback origin, so the browser needs
 * no extension to show Umbrella's interface:
 *
 *   GET  /ui/…          built React pages and their assets
 *   GET  /ui/config.json  RPC port + per-launch token (same-origin only)
 *   POST /rpc           token-authenticated commands
 *
 * The server binds to 127.0.0.1 and rejects any request whose Origin is not
 * its own, so a website cannot drive the shell or read the token.
 */
export type IpcHandler = (method: string, params: Record<string, unknown>) => Promise<unknown> | unknown;

export type IpcServerOptions = {
  uiRoot: string;
  handler: IpcHandler;
  token?: string;
  port?: number;
};

export type IpcServer = {
  port: number;
  token: string;
  origin: string;
  close(): Promise<void>;
};

export type IpcState = {
  pid: number;
  port: number;
  token: string;
  version: string;
  startedAt: number;
};

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const UI_PREFIX = '/ui/';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

const HTML_CSP_BASE = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');

/**
 * The embedded settings live in chrome://settings. Only pages opened with
 * ?embed= may be framed, and only by a chrome:// page; everything else keeps
 * the clickjacking protection.
 */
function htmlCsp(framable: boolean) {
  return `${HTML_CSP_BASE}; frame-ancestors ${framable ? "'self' chrome:" : "'none'"}`;
}

export const DEFAULT_UI_PORT = 47821;

export function readIpcState(path = ipcStatePath()): IpcState | null {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<IpcState>;
    if (typeof parsed.port !== 'number' || typeof parsed.token !== 'string' || typeof parsed.pid !== 'number') return null;
    return {
      pid: parsed.pid,
      port: parsed.port,
      token: parsed.token,
      version: typeof parsed.version === 'string' ? parsed.version : APP_VERSION,
      startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : 0
    };
  } catch {
    return null;
  }
}

export function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readBody(request: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Payload troppo grande.'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function sendJson(response: ServerResponse, status: number, payload: unknown) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  response.end(body);
}

function normalizeOrigin(value: string | undefined) {
  return (value ?? '').replace(/\/$/, '');
}

function serveUiFile(root: string, requestPath: string, response: ServerResponse, framable = false) {
  let relative: string;
  try {
    relative = decodeURIComponent(requestPath);
  } catch {
    sendJson(response, 400, { error: 'Percorso non valido.' });
    return;
  }
  if (!relative || relative.includes('\0')) {
    sendJson(response, 404, { error: 'Not found' });
    return;
  }
  const base = resolve(root);
  const target = resolve(base, relative);
  if (target !== base && !target.startsWith(base + sep)) {
    sendJson(response, 403, { error: 'Percorso non consentito.' });
    return;
  }
  if (!existsSync(target)) {
    sendJson(response, 404, { error: 'Not found' });
    return;
  }
  let size = 0;
  try {
    const stats = statSync(target);
    if (!stats.isFile()) {
      sendJson(response, 404, { error: 'Not found' });
      return;
    }
    size = stats.size;
  } catch {
    sendJson(response, 404, { error: 'Not found' });
    return;
  }
  const extension = extname(target).toLowerCase();
  const mime = MIME_TYPES[extension] ?? 'application/octet-stream';
  const headers: Record<string, string | number> = {
    'content-type': mime,
    'content-length': size,
    'cache-control': extension === '.html' ? 'no-store' : 'public, max-age=3600',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer'
  };
  if (mime.startsWith('text/html')) {
    headers['content-security-policy'] = htmlCsp(framable);
    if (!framable) headers['x-frame-options'] = 'DENY';
  }
  response.writeHead(200, headers);
  response.end(readFileSync(target));
}

export async function startIpcServer(options: IpcServerOptions): Promise<IpcServer> {
  const token = options.token ?? randomBytes(32).toString('hex');
  let port = 0;
  const origin = () => `http://127.0.0.1:${port}`;

  const server: Server = createServer(async (request, response) => {
    const selfOrigin = origin();
    const requestOrigin = normalizeOrigin(request.headers.origin as string | undefined);
    // Same-origin pages send an Origin on POST; the command line client sends
    // the loopback origin explicitly. No Origin also means a local client.
    const sameOrigin = !requestOrigin || requestOrigin === selfOrigin;
    // chrome://settings may load the ?embed= pages; all other origins are rejected.
    const settingsOrigin = requestOrigin === 'chrome://settings';

    if (request.method === 'OPTIONS') {
      if (!sameOrigin) return sendJson(response, 403, { error: 'Origin non consentita.' });
      return sendJson(response, 204, {});
    }

    const url = new URL(request.url ?? '/', 'http://127.0.0.1');

    if (url.pathname === '/health') {
      if (!sameOrigin) return sendJson(response, 403, { error: 'Origin non consentita.' });
      return sendJson(response, 200, { ok: true, version: APP_VERSION });
    }

    if (url.pathname === '/ui/config.json') {
      // A page from another site must never learn the token: browsers mark
      // cross-site requests with Sec-Fetch-Site, and the JSON cannot be
      // executed because of nosniff.
      const site = String(request.headers['sec-fetch-site'] ?? '');
      if (!sameOrigin || (site && site !== 'same-origin' && site !== 'none')) {
        return sendJson(response, 403, { error: 'Accesso consentito solo alle pagine di Umbrella.' });
      }
      return sendJson(response, 200, {
        port,
        token,
        version: APP_VERSION,
        startedAt: Date.now()
      });
    }

    if (url.pathname.startsWith(UI_PREFIX)) {
      const framable = url.searchParams.has('embed');
      if (!sameOrigin && !(settingsOrigin && framable)) {
        return sendJson(response, 403, { error: 'Origin non consentita.' });
      }
      return serveUiFile(options.uiRoot, url.pathname.slice(UI_PREFIX.length), response, framable);
    }

    if (url.pathname !== '/rpc') return sendJson(response, 404, { error: 'Not found' });
    if (request.method !== 'POST') return sendJson(response, 405, { error: 'Method not allowed' });
    if (!sameOrigin) return sendJson(response, 403, { error: 'Origin non consentita.' });
    if (request.headers['x-umbrella-token'] !== token) return sendJson(response, 401, { error: 'Token non valido.' });

    try {
      const raw = await readBody(request);
      const payload = JSON.parse(raw || '{}') as { method?: unknown; params?: unknown };
      if (typeof payload.method !== 'string') return sendJson(response, 400, { error: 'Metodo mancante.' });
      const result = await options.handler(payload.method, (payload.params ?? {}) as Record<string, unknown>);
      return sendJson(response, 200, { result });
    } catch (error) {
      console.error('[Umbrella] RPC error:', error);
      return sendJson(response, 500, { error: error instanceof Error ? error.message : 'Errore interno.' });
    }
  });

  port = await new Promise<number>((resolvePort, reject) => {
    // Chromium's settings page embeds this UI from a fixed loopback origin, so
    // the port must be knowable at build time. UMBRELLA_UI_PORT=0 keeps random
    // ports for tests and development.
    const requestedPort = options.port ?? Number(process.env.UMBRELLA_UI_PORT ?? DEFAULT_UI_PORT);
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        reject(new Error(`La porta UI ${requestedPort} è occupata: chiudi l'altra istanza di Umbrella o imposta UMBRELLA_UI_PORT.`));
        return;
      }
      reject(error);
    });
    server.listen(requestedPort, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') resolvePort(address.port);
      else reject(new Error('Indirizzo IPC non disponibile.'));
    });
  });

  const state: IpcState = { pid: process.pid, port, token, version: APP_VERSION, startedAt: Date.now() };
  const statePath = ipcStatePath();
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');

  return {
    port,
    token,
    origin: origin(),
    close: async () => {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
      try {
        if (existsSync(statePath) && readIpcState(statePath)?.pid === process.pid) rmSync(statePath, { force: true });
      } catch { /* best effort */ }
    }
  };
}
