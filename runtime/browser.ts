import { spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CdpConnection, waitForDevTools } from './cdp.ts';
import { runtimeDirectory } from './paths.ts';
import { pruneCompletedDownloads } from './download-retention.ts';
import { buildEngineArguments, readDevToolsActivePort, readEngineVersion, type EngineInfo } from './engine.ts';

/**
 * Drives a real ungoogled-chromium process. Tabs, navigation, freezing and
 * downloads all go through the DevTools Protocol: the shell never embeds a
 * browser engine, it supervises one.
 */
export type TabSummary = {
  id: string;
  title: string;
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  audible: boolean;
  incognito: boolean;
  faviconUrl: string | null;
  suspended: boolean;
  isNewTab: boolean;
  loadingSince: number | null;
  inactiveSince: number | null;
};

export type DownloadSummary = {
  id: string;
  filename: string;
  url: string;
  receivedBytes: number;
  totalBytes: number;
  remainingSeconds: number | null;
  state: string;
  paused: boolean;
  savePath: string;
};

type TargetInfo = {
  targetId: string;
  type: string;
  title: string;
  url: string;
  attached?: boolean;
  browserContextId?: string;
};

type TabSession = {
  targetId: string;
  sessionId: string;
  info: TargetInfo;
  incognito: boolean;
  suspended: boolean;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  inactiveSince: number | null;
  loadingSince: number | null;
  lastActiveAt: number;
  blockedCount: number;
  requestCount: number;
  blockedDomains: Map<string, number>;
};

type AdBlockHooks = {
  enabled: boolean;
  shouldBlock(input: { url: string; sourceUrl: string; resourceType: string; tabId: string }): boolean;
};

export type LaunchRequest = {
  engine: EngineInfo;
  profileDirectory: string;
  extensionDirectories: string[];
  downloadsDirectory: string;
  incognito?: boolean;
  urls?: string[];
  /** Browser-owned new tab page served by the shell. */
  newTabUrl?: string;
  /** Loopback origin of the shell's UI, never filtered. */
  ownOrigin?: string;
  /** Old extension origins from the previous build, rewritten to the UI. */
  legacyOrigins?: string[];
  adBlock?: AdBlockHooks;
  /** Only a Windows-associated .htm/.html file may open from disk. */
  localHtmlUrl?: string | null;
  performanceMode?: boolean;
  theme?: 'dark' | 'light' | 'system';
  restoreSession?: boolean;
  /** Extra Chromium switches, used by the end-to-end verification (headless). */
  extraArgs?: string[];
  onTabClosed?: (tab: TabSummary) => void;
};

const DOWNLOAD_FINISHED_STATES = new Set(['completed', 'canceled']);

export class BrowserController {
  readonly engine: EngineInfo;
  readonly port: number;
  readonly browserVersion: string;
  private readonly connection: CdpConnection;
  private readonly child: ChildProcess;
  private readonly tabs = new Map<string, TabSession>();
  private readonly order: string[] = [];
  private readonly downloads = new Map<string, DownloadSummary & { guid: string; startedAt: number }>();
  private readonly privateContexts = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly navigationListeners = new Set<(tab: TabSummary) => void>();
  private activeTabId = '';
  private downloadsDirectory: string;
  private readonly newTabUrl: string;
  private readonly ownOrigin: string;
  private readonly legacyOrigins: string[];
  private readonly adBlockHook?: AdBlockHooks['shouldBlock'];
  private adBlockEnabled: boolean;
  private blockedSinceStart = 0;
  private requestsSinceStart = 0;
  private readonly rewriteInFlight = new Set<string>();
  private shuttingDown = false;
  private readonly onExit: () => void;
  private readonly onTabClosed?: (tab: TabSummary) => void;

  private constructor(options: {
    engine: EngineInfo;
    port: number;
    browserVersion: string;
    connection: CdpConnection;
    child: ChildProcess;
    exits: Promise<void>;
    downloadsDirectory: string;
    newTabUrl?: string;
    ownOrigin?: string;
    legacyOrigins?: string[];
    adBlock?: AdBlockHooks;
    onTabClosed?: (tab: TabSummary) => void;
  }) {
    this.engine = options.engine;
    this.port = options.port;
    this.browserVersion = options.browserVersion;
    this.connection = options.connection;
    this.child = options.child;
    this.downloadsDirectory = options.downloadsDirectory;
    this.newTabUrl = options.newTabUrl ?? '';
    this.ownOrigin = (options.ownOrigin ?? '').replace(/\/$/, '');
    this.legacyOrigins = options.legacyOrigins ?? [];
    this.adBlockHook = options.adBlock?.shouldBlock;
    this.adBlockEnabled = options.adBlock?.enabled ?? false;
    this.onTabClosed = options.onTabClosed;
    this.onExit = () => {
      if (!this.shuttingDown) this.emit();
    };
    void options.exits.then(() => {
      this.shuttingDown = true;
      this.emit();
    });
  }

  static async launch(request: LaunchRequest): Promise<BrowserController> {
    mkdirSync(request.profileDirectory, { recursive: true });
    mkdirSync(request.downloadsDirectory, { recursive: true });

    // Chromium leaves this file behind when it closes. Reading it before the
    // new process rewrites it pointed the shell at a dead port, which looked
    // like a browser crash and left the UI offline.
    const portFile = join(request.profileDirectory, 'DevToolsActivePort');
    rmSync(portFile, { force: true });

    const logPath = join(runtimeDirectory(), 'engine.log');
    mkdirSync(dirname(logPath), { recursive: true });
    appendFileSync(logPath, `\n[${new Date().toISOString()}] ${request.engine.binaryPath}\n`, 'utf8');
    const logFd = openSync(logPath, 'a');

    const args = buildEngineArguments({
      binaryPath: request.engine.binaryPath,
      profileDirectory: request.profileDirectory,
      extensionDirectories: request.extensionDirectories,
      remoteDebuggingPort: 0,
      urls: request.urls,
      localHtmlUrl: request.localHtmlUrl,
      incognito: request.incognito,
      performanceMode: request.performanceMode,
      theme: request.theme,
      extraArgs: [
        ...(request.restoreSession && !(request.urls?.length) ? ['--restore-last-session'] : []),
        ...(request.extraArgs ?? [])
      ]
    });

    const child = spawn(request.engine.binaryPath, args, {
      stdio: ['ignore', logFd, logFd],
      windowsHide: false,
      detached: false
    });
    closeSync(logFd);

    const exits = new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
      child.once('error', () => resolve());
    });

    try {
      const port = await waitForDevToolsPort(portFile, child, exits);
      const expectedPath = readDevToolsActivePort(portFile)?.webSocketPath;
      const devtools = await waitForDevTools(port, 30_000, expectedPath);
      const connection = await CdpConnection.connect(devtools.webSocketDebuggerUrl);
      const version = await connection.send<{ product: string }>('Browser.getVersion').catch(() => ({ product: devtools.browser }));
      const browserVersion = /(\d+\.\d+\.\d+\.\d+)/.exec(version.product ?? '')?.[1] ?? devtools.browser;

      const controller = new BrowserController({
        engine: { ...request.engine, version: browserVersion },
        port,
        browserVersion,
        connection,
        child,
        exits,
        downloadsDirectory: request.downloadsDirectory,
        newTabUrl: request.newTabUrl,
        ownOrigin: request.ownOrigin,
        legacyOrigins: request.legacyOrigins,
        adBlock: request.adBlock,
        onTabClosed: request.onTabClosed
      });

      await controller.prepare(request.downloadsDirectory);
      return controller;
    } catch (error) {
      // Never leave a half-started browser holding the profile: the next run
      // would be locked out until the user closed it by hand.
      try { child.kill(); } catch { /* already gone */ }
      await new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) return resolve();
        const timer = setTimeout(resolve, 3000);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
      });
      const tail = engineLogTail(logPath);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${message}${tail ? `\nUltime righe di Chromium (${logPath}):\n${tail}` : ''}`);
    }
  }

  private async prepare(downloadsDirectory: string) {
    this.connection.onEvent((event) => this.handleEvent(event));
    await this.connection.send('Target.setDiscoverTargets', { discover: true });
    await this.connection.send('Page.enable').catch(() => ({}));
    await this.connection.send('Runtime.enable').catch(() => ({}));
    await this.connection.send('Browser.setDownloadBehavior', {
      behavior: 'default',
      downloadPath: downloadsDirectory,
      eventsEnabled: true
    }).catch(() => ({}));

    const existing = await this.connection.send<{ targetInfos: TargetInfo[] }>('Target.getTargets');
    for (const info of existing.targetInfos) {
      if (info.type !== 'page' || info.url.startsWith('devtools://')) continue;
      await this.trackTarget(info);
    }
    this.emit();
  }

  private handleEvent(event: { method: string; params: Record<string, unknown>; sessionId?: string }) {
    switch (event.method) {
      case 'Fetch.requestPaused': {
        void this.handlePausedRequest(event);
        return;
      }
      case 'Target.targetCreated':
      case 'Target.targetInfoChanged': {
        const info = (event.params.targetInfo ?? {}) as TargetInfo;
        if (info.type !== 'page' || info.url.startsWith('devtools://')) return;
        const session = this.tabs.get(info.targetId);
        if (session) {
          session.info = { ...session.info, ...info };
          this.maybeRewriteNewTab(session);
          this.emit();
        } else {
          void this.trackTarget(info);
        }
        return;
      }
      case 'Target.targetDestroyed': {
        const targetId = String(event.params.targetId ?? '');
        const session = this.tabs.get(targetId);
        if (!session) return;
        this.tabs.delete(targetId);
        const index = this.order.indexOf(targetId);
        if (index >= 0) this.order.splice(index, 1);
        if (this.activeTabId === targetId) this.activeTabId = this.order[0] ?? '';
        this.onTabClosed?.(this.toSummary(session));
        this.emit();
        return;
      }
      case 'Target.attachedToTarget': {
        const sessionId = String(event.params.sessionId ?? '');
        const info = (event.params.targetInfo ?? {}) as TargetInfo;
        const session = this.tabs.get(info.targetId);
        if (session && sessionId) session.sessionId = sessionId;
        return;
      }
      case 'Page.frameStartedLoading': {
        const session = this.bySession(event.sessionId);
        if (session) { session.loading = true; session.loadingSince = Date.now(); session.suspended = false; this.emit(); }
        return;
      }
      case 'Page.frameStoppedLoading': {
        const session = this.bySession(event.sessionId);
        if (session) { session.loading = false; session.loadingSince = null; void this.refreshNavigationState(session); this.emit(); }
        return;
      }
      case 'Page.frameNavigated': {
        const session = this.bySession(event.sessionId);
        const frame = event.params.frame as { url?: string; parentId?: string } | undefined;
        if (session && frame && !frame.parentId && frame.url) {
          session.info.url = frame.url;
          session.suspended = false;
          void this.refreshNavigationState(session);
          this.maybeRewriteNewTab(session);
          this.emit();
          for (const listener of this.navigationListeners) {
            try { listener(this.toSummary(session)); } catch { /* listener errors stay local */ }
          }
        }
        return;
      }
      case 'Page.javascriptDialogOpening': {
        // Page domain interception pauses dialogs: answer them so the page keeps
        // working instead of freezing on an invisible prompt.
        if (!event.sessionId) return;
        void this.connection.send('Page.handleJavaScriptDialog', { accept: true }, event.sessionId).catch(() => ({}));
        return;
      }
      case 'Browser.downloadWillBegin': {
        const guid = String(event.params.guid ?? '');
        if (!guid) return;
        const filename = String(event.params.suggestedFilename ?? 'download');
        this.downloads.set(guid, {
          guid,
          id: guid,
          filename,
          url: String(event.params.url ?? ''),
          receivedBytes: 0,
          totalBytes: 0,
          remainingSeconds: null,
          state: 'inProgress',
          paused: false,
          savePath: join(this.downloadsDirectory, filename),
          startedAt: Date.now()
        });
        this.emit();
        return;
      }
      case 'Browser.downloadProgress': {
        const guid = String(event.params.guid ?? '');
        const download = this.downloads.get(guid);
        if (!download) return;
        download.state = String(event.params.state ?? download.state);
        download.receivedBytes = Number(event.params.receivedBytes ?? download.receivedBytes);
        download.totalBytes = Number(event.params.totalBytes ?? download.totalBytes);
        download.remainingSeconds = download.totalBytes > 0 && download.receivedBytes > 0 && download.state === 'inProgress'
          ? Math.max(0, Math.round(((Date.now() - download.startedAt) / download.receivedBytes) * (download.totalBytes - download.receivedBytes) / 1000))
          : download.state === 'inProgress' ? null : 0;
        if (DOWNLOAD_FINISHED_STATES.has(download.state)) download.paused = false;
        this.emit();
        return;
      }
      default:
        return;
    }
  }

  private bySession(sessionId?: string) {
    if (!sessionId) return null;
    for (const session of this.tabs.values()) {
      if (session.sessionId === sessionId) return session;
    }
    return null;
  }

  private async trackTarget(info: TargetInfo) {
    if (this.tabs.has(info.targetId)) return;
    let sessionId = '';
    try {
      const attached = await this.connection.send<{ sessionId: string }>('Target.attachToTarget', { targetId: info.targetId, flatten: true });
      sessionId = attached.sessionId;
      await this.connection.send('Page.enable', {}, sessionId).catch(() => ({}));
      await this.connection.send('Runtime.enable', {}, sessionId).catch(() => ({}));
    } catch {
      sessionId = '';
    }
    const incognito = Boolean(info.browserContextId && this.privateContexts.has(info.browserContextId));
    const session: TabSession = {
      targetId: info.targetId,
      sessionId,
      info,
      incognito,
      suspended: false,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      inactiveSince: null,
      loadingSince: null,
      lastActiveAt: 0,
      blockedCount: 0,
      requestCount: 0,
      blockedDomains: new Map()
    };
    this.tabs.set(info.targetId, session);
    if (!this.order.includes(info.targetId)) this.order.push(info.targetId);
    if (!this.activeTabId) this.activeTabId = info.targetId;
    await this.refreshNavigationState(session);
    await this.configureAdBlock(session);
    this.maybeRewriteNewTab(session);
    this.emit();
  }

  private async configureAdBlock(session: TabSession) {
    if (!this.adBlockEnabled || !this.adBlockHook || !session.sessionId) return;
    await this.connection.send('Fetch.enable', {
      patterns: [
        { urlPattern: 'http://*/*', requestStage: 'Request' },
        { urlPattern: 'https://*/*', requestStage: 'Request' }
      ]
    }, session.sessionId).catch(() => ({}));
  }

  /**
   * Every HTTP(S) request pauses here. The shell decides, this method only
   * answers the protocol; a failure always resumes the request so a page can
   * never hang behind the filter engine.
   */
  private async handlePausedRequest(event: { params: Record<string, unknown>; sessionId?: string }) {
    const sessionId = event.sessionId;
    const requestId = String(event.params.requestId ?? '');
    if (!sessionId || !requestId) return;
    const request = (event.params.request ?? {}) as { url?: string };
    const url = String(request.url ?? '');
    const resourceType = String(event.params.resourceType ?? 'Other');
    const session = this.bySession(sessionId);
    const pass = () => this.connection.send('Fetch.continueRequest', { requestId }, sessionId).catch(() => ({}));
    if (!session || !/^https?:/i.test(url) || !this.adBlockEnabled || !this.adBlockHook) {
      await pass();
      return;
    }
    if (this.ownOrigin && url.startsWith(`${this.ownOrigin}/`)) {
      await pass();
      return;
    }
    session.requestCount += 1;
    this.requestsSinceStart += 1;
    let blocked = false;
    try {
      blocked = this.adBlockHook({ url, sourceUrl: session.info.url, resourceType, tabId: session.targetId });
    } catch {
      blocked = false;
    }
    if (!blocked) {
      await pass();
      return;
    }
    session.blockedCount += 1;
    this.blockedSinceStart += 1;
    const hostname = hostnameOf(url);
    if (hostname) session.blockedDomains.set(hostname, (session.blockedDomains.get(hostname) ?? 0) + 1);
    await this.connection.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sessionId).catch(() => ({}));
  }

  private maybeRewriteNewTab(session: TabSession) {
    const url = session.info.url;
    if (!this.newTabUrl || !session.sessionId) return;
    const nativeNewTab = url === 'chrome://newtab/' || url === 'chrome://newtab';
    const legacyOrigin = this.legacyOrigins.find((origin) => url.startsWith(`${origin}/`));
    if (!nativeNewTab && !legacyOrigin) return;
    if (this.rewriteInFlight.has(session.targetId)) return;
    // The 0.4.11 build kept its pages in an extension. Restored tabs and the
    // old new tab must land on the pages Umbrella serves now.
    let target = this.newTabUrl;
    if (legacyOrigin && url.includes('/pages/panel.html')) {
      const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
      target = `${this.ownOrigin}/ui/panel.html${hash}`;
    }
    this.rewriteInFlight.add(session.targetId);
    void this.connection.send('Page.navigate', { url: target }, session.sessionId)
      .catch(() => ({}))
      .finally(() => {
        const timer = setTimeout(() => this.rewriteInFlight.delete(session.targetId), 4000);
        timer.unref?.();
      });
  }

  async setAdBlockEnabled(enabled: boolean) {
    if (this.adBlockEnabled === enabled) return;
    this.adBlockEnabled = enabled;
    for (const session of this.tabs.values()) {
      if (!session.sessionId) continue;
      if (enabled) await this.configureAdBlock(session);
      else await this.connection.send('Fetch.disable', {}, session.sessionId).catch(() => ({}));
    }
    this.emit();
  }

  adBlockStats(tabId: string) {
    const session = this.tabs.get(tabId);
    if (!session) return { blocked: 0, requests: 0, topDomains: [] as { domain: string; count: number }[] };
    return {
      blocked: session.blockedCount,
      requests: session.requestCount,
      topDomains: [...session.blockedDomains.entries()]
        .sort((left, right) => right[1] - left[1])
        .slice(0, 5)
        .map(([domain, count]) => ({ domain, count }))
    };
  }

  adBlockTotals() {
    return { blocked: this.blockedSinceStart, requests: this.requestsSinceStart };
  }

  /**
   * Chromium's own permission store, set through the protocol. The old build
   * used contentSettings from the extension; this is the browser-native path.
   */
  async setPermission(origin: string, permission: string, allowed: boolean | null) {
    const names: Record<string, string[]> = {
      media: ['videoCapture', 'audioCapture'],
      geolocation: ['geolocation'],
      notifications: ['notifications'],
      'clipboard-read': ['clipboardReadWrite'],
      midiSysex: ['midiSysex']
    };
    const types = names[permission];
    if (!types) return false;
    const setting = allowed === null ? 'prompt' : allowed ? 'granted' : 'denied';
    try {
      for (const name of types) {
        await this.connection.send('Browser.setPermission', { permission: { name }, setting, origin });
      }
      return true;
    } catch {
      return false;
    }
  }

  private async refreshNavigationState(session: TabSession) {
    if (!session.sessionId) return;
    try {
      const history = await this.connection.send<{ currentIndex: number; entries: unknown[] }>('Page.getNavigationHistory', {}, session.sessionId);
      session.canGoBack = history.currentIndex > 0;
      session.canGoForward = history.currentIndex < history.entries.length - 1;
    } catch { /* target closed */ }
  }

  private toSummary(session: TabSession): TabSummary {
    const url = session.info.url ?? '';
    return {
      id: session.targetId,
      title: session.info.title || (url && url !== 'about:blank' ? url : 'Nuova scheda'),
      url,
      loading: session.loading,
      canGoBack: session.canGoBack,
      canGoForward: session.canGoForward,
      audible: false,
      incognito: session.incognito,
      faviconUrl: null,
      suspended: session.suspended,
      isNewTab: this.isNewTabUrl(url),
      loadingSince: session.loadingSince,
      inactiveSince: session.inactiveSince
    };
  }

  listTabs(): TabSummary[] {
    return this.order
      .map((id) => this.tabs.get(id))
      .filter((session): session is TabSession => Boolean(session))
      .map((session) => this.toSummary(session));
  }

  getActiveTabId() {
    return this.activeTabId;
  }

  getActiveTab(): TabSummary | null {
    const session = this.tabs.get(this.activeTabId);
    return session ? this.toSummary(session) : null;
  }

  async activateTab(id: string) {
    const session = this.tabs.get(id);
    if (!session) return false;
    await this.connection.send('Target.activateTarget', { targetId: id });
    this.activeTabId = id;
    session.inactiveSince = null;
    session.lastActiveAt = Date.now();
    if (session.suspended) await this.resumeTab(id);
    this.emit();
    return true;
  }

  async openTab(url: string, options: { incognito?: boolean } = {}) {
    let browserContextId: string | undefined;
    if (options.incognito) {
      const context = await this.connection.send<{ browserContextId: string }>('Target.createBrowserContext', {
        disposeOnDetach: false,
        proxyServer: undefined
      });
      browserContextId = context.browserContextId;
      this.privateContexts.add(browserContextId);
      await this.connection.send('Browser.setDownloadBehavior', {
        behavior: 'deny',
        browserContextId,
        eventsEnabled: false
      }).catch(() => ({}));
    }
    const created = await this.connection.send<{ targetId: string }>('Target.createTarget', {
      url,
      ...(browserContextId ? { browserContextId } : {})
    });
    const info = (await this.connection.send<{ targetInfos: TargetInfo[] }>('Target.getTargets'))
      .targetInfos.find((target) => target.targetId === created.targetId);
    if (info) await this.trackTarget({ ...info, browserContextId });
    this.activeTabId = created.targetId;
    const session = this.tabs.get(created.targetId);
    if (session) { session.lastActiveAt = Date.now(); session.inactiveSince = null; }
    this.emit();
    return created.targetId;
  }

  async navigate(id: string, url: string) {
    const session = this.tabs.get(id);
    if (!session?.sessionId) return false;
    await this.connection.send('Page.navigate', { url }, session.sessionId);
    return true;
  }

  async closeTab(id: string) {
    const session = this.tabs.get(id);
    if (!session) return false;
    const closed = { ...session };
    if (session.incognito && session.info.browserContextId) {
      await this.closePrivateContext(session.info.browserContextId);
      return true;
    }
    await this.connection.send('Target.closeTarget', { targetId: id }).catch(() => ({}));
    this.onTabClosed?.(this.toSummary(closed));
    return true;
  }

  /** Closing the last tab of a private context drops its cookies and storage. */
  async closePrivateContext(browserContextId: string) {
    const targets = [...this.tabs.values()].filter((session) => session.info.browserContextId === browserContextId);
    await this.connection.send('Target.disposeBrowserContext', { browserContextId }).catch(() => ({}));
    for (const session of targets) {
      this.tabs.delete(session.targetId);
      const index = this.order.indexOf(session.targetId);
      if (index >= 0) this.order.splice(index, 1);
      this.onTabClosed?.(this.toSummary(session));
    }
    this.privateContexts.delete(browserContextId);
    if (!this.tabs.has(this.activeTabId)) this.activeTabId = this.order[0] ?? '';
    this.emit();
  }

  async freezeTab(id: string) {
    const session = this.tabs.get(id);
    if (!session?.sessionId || session.suspended || session.loading) return false;
    await this.connection.send('Page.setWebLifecycleState', { state: 'frozen' }, session.sessionId);
    session.suspended = true;
    session.inactiveSince = null;
    this.emit();
    return true;
  }

  async resumeTab(id: string) {
    const session = this.tabs.get(id);
    if (!session?.sessionId) return false;
    await this.connection.send('Page.setWebLifecycleState', { state: 'active' }, session.sessionId).catch(() => ({}));
    session.suspended = false;
    session.inactiveSince = null;
    this.emit();
    return true;
  }

  markInactiveTabs() {
    const now = Date.now();
    for (const session of this.tabs.values()) {
      if (session.targetId === this.activeTabId) { session.inactiveSince = null; continue; }
      if (session.inactiveSince === null) session.inactiveSince = now;
    }
  }

  async reloadTab(id: string) {
    const session = this.tabs.get(id);
    if (!session?.sessionId) return false;
    if (session.suspended) await this.resumeTab(id);
    await this.connection.send('Page.reload', {}, session.sessionId);
    return true;
  }

  async goBack(id: string) {
    const session = this.tabs.get(id);
    if (!session?.sessionId || !session.canGoBack) return false;
    const history = await this.connection.send<{ currentIndex: number; entries: { id: number }[] }>('Page.getNavigationHistory', {}, session.sessionId);
    const entry = history.entries[history.currentIndex - 1];
    if (!entry) return false;
    await this.connection.send('Page.navigateToHistoryEntry', { entryId: entry.id }, session.sessionId);
    return true;
  }

  async goForward(id: string) {
    const session = this.tabs.get(id);
    if (!session?.sessionId || !session.canGoForward) return false;
    const history = await this.connection.send<{ currentIndex: number; entries: { id: number }[] }>('Page.getNavigationHistory', {}, session.sessionId);
    const entry = history.entries[history.currentIndex + 1];
    if (!entry) return false;
    await this.connection.send('Page.navigateToHistoryEntry', { entryId: entry.id }, session.sessionId);
    return true;
  }

  async stopTab(id: string) {
    const session = this.tabs.get(id);
    if (!session?.sessionId) return false;
    await this.connection.send('Page.stopLoading', {}, session.sessionId).catch(() => ({}));
    return true;
  }

  listDownloads(): DownloadSummary[] {
    pruneCompletedDownloads(this.downloads, (download) => download.state === 'inProgress' ? 'progressing' : download.state);
    return [...this.downloads.values()]
      .sort((left, right) => right.startedAt - left.startedAt)
      .map(({ guid: _guid, startedAt: _startedAt, ...download }) => download);
  }

  async cancelDownload(id: string) {
    if (!this.downloads.has(id)) return false;
    await this.connection.send('Browser.cancelDownload', { guid: id }).catch(() => ({}));
    return true;
  }

  /** Heap usage per tab, used by the tab suspension panel. */
  async tabMemory(): Promise<{ totalMb: number; tabs: { id: string; title: string; incognito: boolean; suspended: boolean; memoryMb: number }[] }> {
    const tabs: { id: string; title: string; incognito: boolean; suspended: boolean; memoryMb: number }[] = [];
    for (const session of this.tabs.values()) {
      let memoryMb = 0;
      if (session.sessionId && !session.suspended) {
        try {
          const counters = await this.connection.send<{ jsHeapUsedSize: number }>('Runtime.getHeapUsage', {}, session.sessionId);
          memoryMb = Math.round(counters.jsHeapUsedSize / (1024 * 1024) * 10) / 10;
        } catch { /* not available for this target */ }
      }
      tabs.push({ id: session.targetId, title: session.info.title || session.info.url, incognito: session.incognito, suspended: session.suspended, memoryMb });
    }
    return { totalMb: Math.round(tabs.reduce((total, tab) => total + tab.memoryMb, 0) * 10) / 10, tabs };
  }

  /** Cache and cookies, through the protocol commands Chromium exposes. */
  async clearBrowsingData() {
    let cleared = false;
    for (const session of this.tabs.values()) {
      if (session.incognito || !session.sessionId) continue;
      await this.connection.send('Network.enable', {}, session.sessionId).catch(() => ({}));
      await this.connection.send('Network.clearBrowserCache', {}, session.sessionId).then(() => { cleared = true; }).catch(() => ({}));
    }
    await this.connection.send('Storage.clearCookies', {}).then(() => { cleared = true; }).catch(() => ({}));
    return cleared;
  }

  async shutdown() {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    try { await this.connection.send('Browser.close'); } catch { /* already gone */ }
    this.connection.close();
    await new Promise<void>((resolve) => {
      if (this.child.exitCode !== null || this.child.signalCode !== null) return resolve();
      const timer = setTimeout(() => {
        try { this.child.kill(); } catch { /* already exited */ }
        resolve();
      }, 5000);
      this.child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
  }

  onStateChange(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Main-frame navigations, used to keep Umbrella's own history database. */
  onNavigation(listener: (tab: TabSummary) => void) {
    this.navigationListeners.add(listener);
    return () => this.navigationListeners.delete(listener);
  }

  private emit() {
    for (const listener of this.listeners) {
      try { listener(); } catch { /* a listener must not break the controller */ }
    }
  }

  async faviconFor(url: string): Promise<string | null> {
    return url ? null : null;
  }

  private isNewTabUrl(url: string) {
    return !url
      || url === 'about:blank'
      || url === 'chrome://newtab/'
      || url === 'chrome://newtab'
      || Boolean(this.newTabUrl && url.startsWith(this.newTabUrl));
  }
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

function engineLogTail(path: string, lines = 15) {
  try {
    return readFileSync(path, 'utf8').trimEnd().split(/\r?\n/).slice(-lines).join('\n');
  } catch {
    return '';
  }
}

async function waitForDevToolsPort(portFile: string, child: ChildProcess, exits: Promise<void>, timeoutMs = 45_000): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  let exited = false;
  void exits.then(() => { exited = true; });
  while (Date.now() < deadline) {
    if (exited) throw new Error('Il browser si è chiuso prima di esporre la porta di debug. Se Umbrella è già aperto, chiudi la sua finestra e riprova; altrimenti controlla il percorso del motore ungoogled-chromium.');
    const parsed = existsSync(portFile) ? readDevToolsActivePort(portFile) : null;
    if (parsed) return parsed.port;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  try { child.kill(); } catch { /* already gone */ }
  throw new Error(`Il browser non ha scritto ${portFile}. Verifica che il motore sia un build ungoogled-chromium avviabile.`);
}

export async function engineVersionLabel(engine: EngineInfo) {
  return engine.version ?? await readEngineVersion(engine.binaryPath) ?? 'sconosciuta';
}
