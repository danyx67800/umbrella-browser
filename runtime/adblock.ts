import { FiltersEngine, makeRequest, type RequestType } from '@ghostery/adblocker';

/**
 * Ad blocking lives in the browser process, not in an extension. Umbrella
 * compiles EasyList/EasyPrivacy once (`npm run adblock:build`), ships the
 * serialized engine and matches every HTTP(S) request the engine allows us to
 * see through the DevTools protocol.
 */
export type AdBlockRequest = {
  url: string;
  sourceUrl: string;
  /** DevTools protocol resource type, e.g. `Script` or `XHR`. */
  resourceType: string;
};

export type FilterDecision = { blocked: boolean; filter: string | null };

const REQUEST_TYPES: Record<string, RequestType> = {
  Document: 'main_frame',
  document: 'main_frame',
  main_frame: 'main_frame',
  Stylesheet: 'stylesheet',
  stylesheet: 'stylesheet',
  Image: 'image',
  image: 'image',
  Media: 'media',
  media: 'media',
  Font: 'font',
  font: 'font',
  Script: 'script',
  script: 'script',
  XHR: 'xmlhttprequest',
  Fetch: 'xmlhttprequest',
  xhr: 'xmlhttprequest',
  WebSocket: 'websocket',
  websocket: 'websocket',
  Ping: 'ping',
  ping: 'ping',
  CSPViolationReport: 'csp_report',
  Prefetch: 'other',
  EventSource: 'other',
  Manifest: 'other',
  SignedExchange: 'other',
  Preflight: 'other',
  TextTrack: 'other',
  Other: 'other'
};

export function adBlockRequestType(resourceType: string): RequestType {
  return REQUEST_TYPES[resourceType] ?? 'other';
}

/** Build the engine from raw filter lists (build time only). */
export function buildFilterEngine(lists: string[]): FiltersEngine {
  return FiltersEngine.parse(lists.join('\n'));
}

export function serializeFilterEngine(engine: FiltersEngine): Uint8Array {
  return engine.serialize();
}

export type LoadedFilterEngine = {
  engine: FiltersEngine;
  match(request: AdBlockRequest): FilterDecision;
};

/**
 * A malformed or missing engine must never block the browser: matching errors
 * fall back to "allow" so pages keep loading.
 */
export function loadFilterEngine(serialized: Uint8Array): LoadedFilterEngine {
  const engine = FiltersEngine.deserialize(serialized);
  return {
    engine,
    match(request) {
      try {
        const result = engine.match(makeRequest({
          url: request.url,
          sourceUrl: request.sourceUrl,
          type: adBlockRequestType(request.resourceType)
        }));
        return {
          blocked: result.match === true,
          filter: result.match && result.filter ? result.filter.toString() : null
        };
      } catch {
        return { blocked: false, filter: null };
      }
    }
  };
}
