import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname } from 'node:path';
import { ipcStatePath, APP_VERSION } from './paths.ts';

/**
 * Extension pages call the shell over loopback HTTP. The endpoint binds to
 * 127.0.0.1 only, checks the extension Origin and requires the random token
 * generated at launch, so another website cannot drive the browser shell.
 */
export type IpcHandler = (method: string, params: Record<string, unknown>) => Promise<unknown> | unknown;

export type IpcServerOptions = {
  allowedOrigin: string;
  handler: IpcHandler;
  token?: string;
  port?: number;
};

export type IpcServer = {
  port: number;
  token: string;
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

function readBody(request: IncomingMessage): Promise<string> {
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

function sendJson(response: ServerResponse, status: number, payload: unknown, origin: string | null) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    ...(origin ? {
      'access-control-allow-origin': origin,
      'access-control-allow-headers': 'content-type, x-umbrella-token',
      'access-control-allow-methods': 'POST, GET, OPTIONS',
      'vary': 'origin'
    } : {})
  });
  response.end(body);
}

function normalizeOrigin(value: string | undefined) {
  return (value ?? '').replace(/\/$/, '');
}

export async function startIpcServer(options: IpcServerOptions): Promise<IpcServer> {
  const token = options.token ?? randomBytes(32).toString('hex');
  const allowedOrigin = normalizeOrigin(options.allowedOrigin);

  const server: Server = createServer(async (request, response) => {
    const origin = normalizeOrigin(request.headers.origin as string | undefined);
    const sameExtension = origin === allowedOrigin;

    if (request.method === 'OPTIONS') {
      if (!sameExtension) return sendJson(response, 403, { error: 'Origin non consentita.' }, null);
      return sendJson(response, 204, {}, origin);
    }

    const url = new URL(request.url ?? '/', 'http://127.0.0.1');

    if (url.pathname === '/health') {
      if (!sameExtension) return sendJson(response, 403, { error: 'Origin non consentita.' }, null);
      return sendJson(response, 200, { ok: true, version: APP_VERSION }, origin);
    }

    if (url.pathname !== '/rpc') return sendJson(response, 404, { error: 'Not found' }, sameExtension ? origin : null);
    if (request.method !== 'POST') return sendJson(response, 405, { error: 'Method not allowed' }, sameExtension ? origin : null);
    if (!sameExtension) return sendJson(response, 403, { error: 'Origin non consentita.' }, null);
    if (request.headers['x-umbrella-token'] !== token) return sendJson(response, 401, { error: 'Token non valido.' }, origin);

    try {
      const raw = await readBody(request);
      const payload = JSON.parse(raw || '{}') as { method?: unknown; params?: unknown };
      if (typeof payload.method !== 'string') return sendJson(response, 400, { error: 'Metodo mancante.' }, origin);
      const result = await options.handler(payload.method, (payload.params ?? {}) as Record<string, unknown>);
      return sendJson(response, 200, { result }, origin);
    } catch (error) {
      console.error('[Umbrella] RPC error:', error);
      return sendJson(response, 500, { error: error instanceof Error ? error.message : 'Errore interno.' }, origin);
    }
  });

  const port = await new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') resolve(address.port);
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
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        if (existsSync(statePath) && readIpcState(statePath)?.pid === process.pid) rmSync(statePath, { force: true });
      } catch { /* best effort */ }
    }
  };
}

