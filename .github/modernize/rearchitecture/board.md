## User Input

> Workspace: C:\Users\Peros\Downloads\umbrella-browser-0.4.6-vpn-operativa. Perform assessment/design and implementation-task artifacts only for migrating Umbrella from Electron 45.4.1 + React/TypeScript (Electron WebContentsView tabs, large electron/main.ts and IPC/preload contract) to a real ungoogled-Chromium desktop browser. Determine runtime and migration boundary, propose a concrete feasible architecture, and create only evidence-backed assessment/design/implementation-task artifacts. Do not implement migration, remove/change Electron, destabilize releases, or claim feature parity without building and validating the new runtime. No ungoogled Chromium source checkout is present; determine whether build source/toolchain is unavailable, state the precise blocker, and identify the smallest implementation prototype safely buildable here. Preserve the current app untouched until viable cutover. No broad unrelated modernization. Return artifact paths and concise findings/blocker.

**Project started**: 2026-12-02T19:58:00Z
**Execution status**: Initial worker invocations returned role-charter preflight only, without [DONE] reports or task artifacts. The broader architecture/design and implementation-task workflow below remains pending. The focused Electron API map and isolated CEF probe requested later are recorded under “Electron API Mapping and Prototype Decision”; they did not modify Umbrella source.

## Tasks

### Phase: Assessment
- ⏳ t1 [architect] Map Electron runtime boundaries and evidence-backed migration constraints (worker returned preflight only; no artifact)
- ⏳ t2 [devops] Assess Chromium source/toolchain availability and smallest safe prototype (worker returned preflight only; no artifact)

### Phase: Requirements & Target Design
- ⏳ t3 [pm] Inventory current runtime/user-facing surfaces as cutover acceptance criteria [deps: t1]
- ⏳ t4 [architect] Design feasible ungoogled-Chromium browser runtime and staged cutover [deps: t1, t2, t3]
- ⏳ t5 [ux] Specify minimum browser-chrome interaction model while preserving the existing app UI [deps: t3]

### Phase: Implementation Planning
- ⏳ t6 [teamlead] Create staged implementation task breakdown and validation strategy [deps: t2, t4, t5]

### Phase: Plan Quality Gate
- ⏳ t7 [teamlead] Review plan coverage, blockers, and cutover safety [deps: t6]

⏳ [Execute + Validate phases — pending deep planning completion]

## Coordinator Verification (2026-12-02)

The migration has not been implemented. Source/toolchain preflight confirms:

- The application package targets Electron 45.4.1; `electron/main.ts` is 2,885 lines and creates web tabs with Electron `WebContentsView`.
- The existing browser shell depends on Electron APIs for windows, sessions, IPC, downloads, permissions, navigation, and native integrations; `electron/preload.ts` exposes the renderer bridge.
- Neither an ungoogled-Chromium nor Chromium source checkout exists in the workspace.
- `gn`, `ninja`, `clang`, `depot_tools`, and Visual Studio `vswhere` are not available in the current environment.
- The project has no Git metadata, so a destructive runtime cutover cannot be safely isolated or rolled back here.

These are environment blockers for building and validating a real ungoogled-Chromium runtime. Keep the current Electron application and existing release directories unchanged. A future implementation needs a pinned ungoogled-Chromium source revision and a configured Windows Chromium build environment before the native browser-shell prototype can be built; feature/UI parity remains unverified.

## Electron API Mapping and Prototype Decision

### Git baseline

- Local workspace still has no `.git`; `git rev-parse --show-toplevel` fails, so there is no local Git baseline to branch from or use for rollback.
- The remote `v0.4.11` release/tag exists as a binary/release reference, but its source snapshot is not the local 0.4.11 source (remote `main` was verified at 0.4.6). Do not treat the remote source archive as a faithful migration baseline.

### API map

- Mapped the concrete Electron usage in `electron/main.ts` and the `window.umbrella` contract in `electron/preload.ts`: navigation/history, find, downloads, context menus/printing, 67 `ipcMain.handle/on` registrations, persistent/private partitions, permissions, ad blocking/request interception, popups/SSO, extensions, and native OS integrations.
- CEF provides direct browser primitives for navigation/history, find, zoom, downloads, menus/printing, request contexts, permissions, and request interception. The host still needs to recreate tabs, UI, IPC contract, persistence, policies, and OS integration.
- WebView2 provides direct navigation/history, zoom, capture, downloads, contexts/profiles, and messaging; find needs a script/DevTools workaround, and request interception needs coverage/performance validation. It remains an Edge-based control rather than a Chromium browser shell.
- Zoom and screenshot/capture APIs are not used by current Umbrella source; they are mapped for completeness, not current migration requirements.
- High-impact unverified area in both candidates: Umbrella's Manifest V3 and Chrome Web Store extension behavior, including service workers, extension popups and requested APIs.

### Isolated CEF probe

- Built a WinForms/.NET 8 + CefSharp 156.0.300 prototype outside Umbrella. It checks local navigation, history availability/back, native find and zoom.
- Build passed with 0 warnings and 0 errors; all 5 smoke assertions passed and the process returned exit code 0.
- CEF logs `Check failed: observers_.empty()` during shutdown despite the successful exit. The probe disables extensions and does not validate Store/MV3, SSO, private profiles, ad blocking, downloads, or ungoogled Chromium.
- Full API matrix and probe evidence: [decision-report.md](C:/Users/Peros/.copilot/session-state/bc187593-e047-4f8a-ba27-8a4bbb14db27/files/cef-prototype/decision-report.md).

### Decision

- **CEF is not suitable as Umbrella's primary migration path.** Its extension support is selective/limited relative to the Chrome `chrome/` layer. Umbrella accepts Manifest V3 extensions from the Chrome Web Store generally, but this workspace has no concrete allowlist of required extension IDs/names. Compatibility with the general Chrome Web Store cannot be guaranteed; implementing and maintaining missing APIs/service-worker behavior would be a substantial, presently unestimable effort.
- The tested CEF subset (navigation, history, find and zoom) does not offset this blocker; the probe explicitly disabled extensions. SSO, private-profile isolation, ad blocking and the `observers_.empty()` shutdown diagnostic remain unverified and are not cleared by this decision.
- **Go/no-go: NO-GO for migrating Umbrella onto CEF as the primary runtime.** Do not begin an ungoogled-Chromium build, source checkout or toolchain installation now. Chromium remains a later option only if extension support is confirmed as a hard requirement and a separate, approved feasibility/build gate justifies its cost. A standalone external browser could be launched, but would not embed into Umbrella or preserve its integrated tabs/UI and shared profile semantics; it is not a parity migration.

## Extension Contract and Migration Scope

### User-facing promise (exact source text)

- `package.json` description: **"Chrome-compatible extensions"** (part of “...custom wallpapers, Chrome-compatible extensions and integrated ad blocking.”).
- `README.md` introduction: **"estensioni compatibili"**. Feature bullet: **"Estensioni da cartelle già estratte Manifest V3, con i limiti delle API Electron."**
- `src/components/ManagerPanel.tsx`: **"Installa dal Chrome Web Store tramite link o identificativo"**; it links to the Chrome Web Store and accepts a store URL/ID. The same panel qualifies support: **"Alcune API Chromium non sono supportate da Electron; le estensioni non sono disponibili nelle schede private."**
- `src/i18n.ts` / `electron/main.ts`: **"Per questa versione sono accettate estensioni Manifest V3."** The application downloads packages from the Chrome Web Store and loads the extension. There is no named-extension allowlist in application code.
- `UI-PREVIEW.html`: **"Aggiungi una cartella di estensione Manifest V3 già estratta e compatibile con Electron."** and **"Le API Chrome non sono tutte supportate; non tutte le estensioni del Web Store funzionano."**
- `SECURITY.md` (header still says 0.4.6) says extensions can be loaded **"solo da cartelle estratte Manifest V3"** in the normal persistent session. This is narrower/out of date versus the current Chrome Web Store install UI and handlers.
- No standalone product website is linked in the workspace, and the public GitHub repository has an empty `homepageUrl`; the README links to GitHub Releases. The product-level evidence is therefore the package metadata, README and in-app UI above.

### Coupling: medium

- The manager page is a distinct branch in `src/components/ManagerPanel.tsx`, but `src/App.tsx` owns its panel navigation, store-install request notifications and callbacks; the renderer contract lives in `electron/preload.ts`.
- `electron/main.ts` owns install-from-folder/Store, manifest validation, enable/remove, startup restoration, Store-page install bridge, and extension popup windows. `electron/storage.ts` persists installed-extension records with the browser database.
- Extensions also have a toolbar surface (`src/components/Toolbar.tsx`) and a user-configurable toolbar visibility setting (`electron/customization-settings.ts`). Removing the feature requires coordinated UI/API/state cleanup, but does not require rewriting normal navigation or tab behavior.

### Dependencies on the extension subsystem

- Directly dependent: developer-mode extension manager; install from a folder or Chrome Web Store URL/ID; persist/restore installed extensions; enable/disable/remove; toolbar icons; extension action popups; the Store-page “install” bridge/notifications.
- Not extension-dependent: built-in ad blocking is Ghostery `ElectronBlocker` wired through `electron/main.ts` and `electron/adblock-session.ts`, not a browser extension. There is no built-in password manager found in application source; `SECURITY.md` states imported browser passwords/cookies/sessions are not copied. Site permissions/privacy controls, OAuth popup handling, tabs/private sessions, bookmarks/history, downloads, settings and VPN are implemented separately.
- Current behavior already excludes extensions from private tabs/sessions. Removing the subsystem would remove optional third-party password-manager/ad-block extensions users may choose to install, but not Umbrella's own built-in features listed above.

### Product-surface classification

- **Classification: AMBIGUOUS, leaning toward a limited bonus rather than a core pillar.** Evidence for a promise: the package description says “Chrome-compatible extensions”; the README feature list includes “Estensioni da cartelle già estratte Manifest V3”; the UI has a dedicated manager and “Installa dal Chrome Web Store tramite link o identificativo.” Evidence against a pillar-level guarantee: README says “con i limiti delle API Electron”; the manager says “Alcune API Chromium non sono supportate da Electron”; the preview says “non tutte le estensioni del Web Store funzionano”; support is hidden behind developer mode, absent in private tabs, and keyboard-command management is explicitly unsupported.
- There is no required-extension allowlist in source/docs. The CRX parser tests use uBlock Origin's ID as a fixture; that is not a product requirement.
- Treat these as distinct product choices: **Model A = preserve general MV3/Chrome Web Store extension support using a Chromium browser runtime; Model B = explicitly remove the extension subsystem and accept the product-scope reduction.** The previous board text calling Model B “preserve general extension support” was incorrect and is superseded here.

### Model B removal inventory (not executed)

**Visible features that disappear:** Extensions manager/developer mode; install unpacked folder; Chrome Web Store link/ID install; Store-page install bridge/notice; extension list/search/cards and enable/remove; extension toolbar action icons/popups; extension button in the overflow menu; configurable “Estensioni” toolbar item; shortcut-management placeholder. User-installed extension functionality (including optional password-manager or third-party ad-block extensions) is lost. Built-in ad blocking, browsing, OAuth handling, private tabs, downloads and other native Umbrella features are not extensions and remain out of scope for removal.

**Product files/sections to edit or remove:**

- `src/App.tsx`: remove `extensions` panel union, install-notice state/effect/rendering, toolbar extension props, extension-panel callbacks.
- `src/components/ManagerPanel.tsx`: remove the extension panel branch, extension-only props/state/filtering, the settings link, Store/folder forms, extension cards and shortcut placeholder; retain the shared manager component for bookmarks/history/downloads/settings.
- `src/components/Toolbar.tsx`, `src/components/ToolbarPopup.tsx`, `src/components/Sidebar.tsx`: remove installed-extension toolbar icons/popups, the menu route/button, and extension panel types. Keep the remaining toolbar/overflow/sidebar features.
- `src/components/customization-options.ts` and `electron/customization-settings.ts`: remove the extension visibility option/type/default/sanitizer; update `electron/customization-settings.test.ts`. Existing saved toolbar settings should be accepted with the removed key ignored.
- `src/styles/global.css`: remove extension-manager, toolbar-extension, install-notice and extension-popup-message styles.
- `electron/preload.ts` and `src/types/global.d.ts`: remove `ExtensionInfo`, `BrowserState.extensions`, `onStoreInstallRequest`, `addExtension`, `installStoreExtension`, `setExtensionEnabled`, `removeExtension`, `openExtensionPopup`.
- `electron/storage.ts`: stop typing/exposing `Database.extensions` and `InstalledExtension`; do not automatically delete existing extension directories or user data during migration.
- `electron/main.ts`: remove extension metadata/icon helpers, startup restoration, the Store-page injection/custom-scheme handoff, and IPC handlers `extensions:add`, `extensions:install-store`, `extensions:set-enabled`, `extensions:remove`, `extensions:open-popup`. Remove only the `'extensions'` toolbar action branch; keep generic OAuth/window-open handling, normal downloads, and Ghostery ad blocking.
- Dedicated modules removable after checking imports: `electron/crx.ts`, `electron/crx-store-bridge.ts`, `electron/extension-popup-bounds.ts`.
- Documentation/metadata to revise: `README.md`, `SECURITY.md`, `UI-PREVIEW.html`, `CLAUDE_CODE_REVIEW_BRIEF.md`, `package.json` description and test script, and extension-only translation entries in `src/i18n.ts`.

**Tests to remove/update:**

- Remove the three extension-only suites and their script entries: `electron/crx.test.ts`, `electron/crx-store-bridge.test.ts`, `electron/extension-popup-bounds.test.ts`.
- Update (do not delete) `electron/customization-settings.test.ts` to assert the new toolbar settings shape without `extensions`.
- Keep the general `src/i18n.test.ts` and unrelated ad-block/download/navigation tests; add/update app-level regression coverage for remaining toolbar actions and settings state if such tests are introduced.
- Run the full existing test script, typecheck, production build, and a manual packaged-app smoke covering navigation, bookmarks/history, downloads, incognito, built-in ad blocking, privacy, settings and overflow actions.

### Model B effort estimate

Planning estimate only; no code has been removed. **7–10 person-days** for one developer, assuming the current dependencies/build environment work:

- 2–3 days: main/preload/state removal, Store bridge and popup cleanup, safe legacy-state handling.
- 2–3 days: manager/toolbar/menu/settings/types/CSS cleanup and public copy.
- 2–3 days: targeted updates to tests plus full regression/typecheck/build and manual flows.
- The range includes a modest buffer for stale menu routes, persisted toolbar settings, and packaged-vs-development behavior. Do not delete user extension directories automatically. The estimate excludes a Chromium runtime migration.

### Prebuilt ungoogled Chromium / Bitwarden probe (partial; no build)

- Inspected the Windows x64 release `157.0.8103.78-1.1` from the `ungoogled-chromium-windows` GitHub releases and verified the downloaded ZIP against the SHA-256 digest published by that release API. The installed Google Chrome control was `157.0.8103.39`.
- In a clean ungoogled profile, the Bitwarden Chrome Web Store listing loaded, but the page displayed **“Passa a Chrome per installare estensioni e temi”** and **“Installa Chrome”**. The Chrome control showed the ordinary listing and an “Aggiungi” action. This confirms the CWS web install flow is not integrated in the tested ungoogled build.
- The extension was not installed. The MV3 service worker, popup, content scripts/autofill, storage persistence and restart criteria were therefore **not tested**; there is no evidence to attribute a failure in those areas to ungoogled Chromium, CEF or Bitwarden.
- This was a page-level probe, not the complete 3–5 person-day spike. No Chromium source was checked out or compiled, no Umbrella files were changed, and temporary downloaded browser/profile files were removed. The current comparison below is an architecture/effort estimate, not a completed compatibility verdict.

### Extension installation options with ungoogled Chromium

The tested binary has Chromium's extension runtime, but not the Chrome Web Store's native install UX. Candidate routes for Umbrella are:

1. **CRX file from the publisher or Store update endpoint.** Umbrella could accept an extension ID or CRX, obtain the package, verify the expected extension ID/signature, then pass it to a Chromium-supported install flow. The current Electron Store bridge already fetches CRX packages, but it relies on Electron's `session.extensions.loadExtension`; that API cannot simply be carried over. Direct CRX installation support and update behavior must be validated against the chosen ungoogled build.
   - UX: could retain an ID/link-based install form, but Umbrella must own the downloader, validation, error handling, permissions UX and update checks. It is not the native Store install button and depends on a Google update endpoint remaining usable.
2. **Load unpacked.** The user downloads and extracts the extension, opens `chrome://extensions`, enables Developer mode and selects the folder. Umbrella could document or automate parts of this path, but would need to preserve the folder and coordinate browser startup.
   - UX: highest friction; exposes a developer-oriented flow, creates path/version issues, and updates are manual. Do not present it as equivalent to CWS installation.
3. **Community or publisher-hosted packages/tools.** Users can obtain CRX/unpacked builds from an extension publisher's release channel or community tooling.
   - UX: inconsistent install/update flows, no single catalog or support contract; user must verify source, ID and version. Supply-chain/tampering risk is higher, and community tools may lag or disappear.
4. **Umbrella-curated catalog.** Umbrella could maintain a vetted list of named MV3 packages and versions, with signatures/IDs, update checks and a native-looking install UI.
   - UX: best controlled experience, but it is a curated catalog, not general Chrome Web Store compatibility. It adds review, hosting/endpoint, update, rollback and security-maintenance responsibilities.

**Conclusion:** for general CWS compatibility, the current prebuilt ungoogled route fails at native Store installation. CRX/manual/curated routes are possible product designs, not verified equivalents; the CRX route in particular requires a separate install/update proof before being promised.

### Chromium security-maintenance estimate

Planning estimate for one Windows x64 release channel, after the initial build/release pipeline exists; person-days exclude machine build time. Chromium point/security updates may arrive more than once in a month, with urgent fixes outside the normal cadence.

- **CEF embedder: 3–6 person-days/month** using upstream CEF binary distributions: monitor aligned Chromium/CEF releases, update binaries, adapt the Umbrella host/API integration, rebuild the app, regression-test navigation/profiles/SSO/downloads/extensions/shutdown, package and distribute. Custom CEF source patches or builds increase this estimate.
- **Ungoogled Chromium fork: 10–20 person-days/month** for a production Umbrella browser fork: track Chromium security revisions; synchronize the ungoogled and Umbrella patch sets; resolve source/API conflicts; run the full Windows Chromium build and package/sign it; test browser and extension flows; publish updates/rollback and handle emergency CVEs. This assumes an established CI/build pipeline and one Windows architecture. Initial pipeline/toolchain setup is excluded.

The ungoogled estimate is higher because Umbrella would own a Chromium-derived browser product and its update pipeline, not just update an embeddable runtime.

### Umbrella adaptation and feature-parity estimate

Ungoogled Chromium is a complete browser application, not an embedding framework. Launching it beside Umbrella is not feature parity: the user would have two applications, and Umbrella could not own the active tabs, profile or browser UI. A parity attempt requires a custom Chromium browser shell and integration work across at least these **10 feature areas**:

1. App window, title bar, toolbar, tabs and multi-window lifecycle.
2. Address/search bar, navigation/history, find, zoom, screenshots and context menus.
3. Bookmarks, history and persistent browser state.
4. Regular/private profiles, cookies, site data and isolation boundaries.
5. OAuth/login popups, permissions, external protocol handling and window-open rules.
6. Downloads, prompts, progress and file handling.
7. Extension manager, toolbar actions/popups, install/update flow and permissions.
8. Settings, theming, customization and renderer/native IPC.
9. Ghostery ad blocking and Umbrella VPN/native-service integration.
10. Installer, update channel, data migration, crash/shutdown handling and regression coverage.

Estimated effort to reach functional parity: **12–24 person-months (roughly 6–12 calendar months with a two-engineer team)** for the custom ungoogled browser shell, integration, packaging and QA. This is a high-uncertainty estimate from the current Electron/React surface and the 10 areas above; it excludes a full design rewrite and could grow if Chromium UI patches conflict with upstream. A separate-browser launcher is much cheaper but explicitly drops the unified Umbrella UI and cannot be called parity.

For comparison, **CEF: roughly 3–6 calendar months with 1–2 engineers** to adapt the existing renderer/UI and native integrations, assuming the core CEF browser APIs prove sufficient. This estimate does **not** solve general CWS/MV3 compatibility: if that is a hard acceptance criterion, CEF cannot currently be estimated to full parity because its extension support is not guaranteed.

### CEF vs ungoogled Chromium — current option comparison

| Dimension | CEF embedded in Umbrella | Ungoogled Chromium as the browser runtime |
|---|---|---|
| **Extensions** | Partial extension APIs; no guaranteed general MV3/Chrome Web Store compatibility. A local/custom extension flow may be possible, but not equivalent to the Store. | Native Chromium MV3 runtime is present, but the tested build's Store listing says to switch to Chrome to install. CRX, unpacked or curated installs need Umbrella-owned UX/update logic and further validation. |
| **Security maintenance/month** | **3–6 person-days** with upstream CEF binaries and one Windows target; more if maintaining custom CEF patches/builds. | **10–20 person-days** with an established source-build/release pipeline; more during upstream conflicts or emergency CVEs. |
| **Time to Umbrella feature parity** | **3–6 calendar months / 1–2 engineers**, conditional on CEF API adequacy. No credible full-parity estimate while general Store/MV3 support is mandatory. | **6–12 calendar months / two engineers (12–24 person-months)** for a custom browser shell and integration; external launch alone is not parity. |
| **Main trade-off** | Preserves the embedded-app architecture and much of the existing UI, but extension compatibility is the structural blocker. | Has the full Chromium browser/extension runtime, but loses native Store installation and requires substantial browser-shell ownership and recurring Chromium maintenance. |

### Current decision frame

- The previous Model B recommendation was a separate extension-removal option and is not the decision in this comparison. CEF and ungoogled Chromium are distinct runtime choices, with different extension and maintenance constraints.
- No Chromium build, source checkout or Umbrella code change is authorized or included in this comparison.
- **Decision implication:** choose CEF only if limited/uncertain extension support is acceptable; choose ungoogled Chromium only if Umbrella is prepared to own a custom browser shell and a CRX/curated installation path in place of native CWS UX. Neither option currently provides verified parity with the general “Chrome Web Store-compatible extensions” expectation.

### Electron startup optimization baseline (pre-optimization, 2026-12-02)

- Added diagnostic-only timing marks separating database load from the onboarding registry check. No startup behavior was changed for this baseline.
- Built a packaged `win-unpacked` app from the current source, then launched it twice with an isolated temporary user-data/cache profile. The first launch created fresh profile data; the second reused it. The user's installed Umbrella processes/profile were not used.
- Measurements are milliseconds; “process → main marker” is an external wall-clock approximation from process launch to the first main timing log, and includes Windows/Electron startup plus the static main import graph. The existing timer starts after imports, so this is not a pure `require()` measurement.

| Phase | First app-cold launch | Second launch |
|---|---:|---:|
| Process launch → first main marker (Electron + main import graph, approximate) | 5,586 | 252 |
| Electron ready (main timer cumulative) | 63 | 29 |
| Database load | 3 | 2 |
| `reg.exe` onboarding marker check | 36 | 32 |
| Session configuration | 16 | 9 |
| Renderer load after window creation starts | 4,998 | 65 |
| Renderer loaded → `ready-to-show` | 293 | 136 |
| Process launch → `ready-to-show` (approximate sum) | 11,043 | 563 |

- This reproduces a large first-app-launch vs warm-launch difference in the packaged build. DB and registry are only tens of milliseconds; most of the measured first-run delay is before the first main timing marker and in renderer startup.
- **Not a post-OS-boot cold-start measurement:** the shared Windows host was not rebooted. This run measures a cold app/profile launch in the current OS session; do not treat it as the requested after-boot baseline. A reboot would be required to collect that separately and was not performed.

### Startup optimization — intervention 1: onboarding registry check (2026-12-02)

- Moved the asynchronous `reg.exe` marker check off the pre-window path. The window now starts while the check runs; the `browser:get-state` IPC response waits for the check, and state pushes are deferred, so the renderer cannot briefly show the pre-marker home/onboarding state.
- Rebuilt and launched the packaged app twice with a fresh isolated profile, then the same warm profile. The real user profile and registry were not changed. The profile's `onboardingCompleted` remained `false`, confirming the normal first-run setup state. The reinstall-marker branch itself was not triggered because setting the real HKCU marker could affect another Umbrella launch in this shared environment.

| Phase | Pre-change warm baseline | Post-change warm run | Delta |
|---|---:|---:|---:|
| Process launch → first main marker (approx.) | 252 ms | 240 ms | -12 ms |
| Electron ready | 29 ms | 29 ms | 0 ms |
| Database load | 2 ms | 2 ms | 0 ms |
| Onboarding marker check elapsed after database load | 32 ms | 69 ms | +37 ms; now concurrent, not on the window-creation path |
| Session configured | 9 ms | 20 ms | +11 ms |
| Renderer load after window creation starts | 65 ms | 171 ms | +106 ms |
| Renderer loaded → `ready-to-show` | 136 ms | 167 ms | +31 ms |
| Process launch → `ready-to-show` (approx.) | 563 ms | 578 ms | +15 ms |

- The window-creation-start marker moved from 110 ms to 87 ms after the main-process timing origin (-23 ms); the registry check completed at 100 ms, after window creation had begun. This confirms it is no longer a prerequisite to creating the window.
- **Gate at that checkpoint: stop before intervention 2.** The measurable user-visible endpoint (`ready-to-show`) did not improve: the warm run was 15 ms slower, within run-to-run noise. The user later explicitly decided to keep the registry change and proceed with the neutral shell and lazy main imports; see the follow-up below. The current first profile run reached `ready-to-show` in 7,694 ms externally (2,223 ms from the main timer); this was not comparable to the prior app-cold result because OS/process caches were already warm.
- Typecheck and production build passed; `npm test` passed all 121 tests. The packaged startup run succeeded. No post-Windows-boot measurement was taken.

### Follow-up — post-boot measurement and renderer state gate (2026-12-02)

- Windows reported `LastBootUpTime = 2026-12-02 20:53:42`. The previous baseline logs were written between 21:52 and 21:53, roughly 59–60 minutes after that boot; they are not a first-launch-after-boot measurement. The post-change run also occurred later in the same OS session. **True post-boot cold-start result: pending; no reboot was performed.**
- Renderer check at that time: `src/App.tsx` called `getState()` from `useEffect`, so React did not await IPC before its first render. The old initial shell showed toolbar/sidebar plus “Avvio di Umbrella…”; data-dependent content could not appear until state arrived. In `electron/main.ts`, `browser:get-state` awaited `startupStatePromise`, so the marker wait had moved from main-window creation to the renderer's first authoritative state. This old shell was replaced by the neutral state/error shell recorded below.
- At this checkpoint, the neutral shell and lazy loading were still proposals. The user subsequently approved both; implementation and current measurements are recorded below.

### Startup optimization — neutral shell and lazy main modules (2026-12-02)

- Kept the asynchronous `reg.exe` check off the window-creation path. The renderer now starts with an explicit neutral shell and does not infer `onboardingCompleted`; it transitions only when the authoritative `browser:get-state` response arrives. A 10-second timeout replaces the shell with a retryable error instead of leaving an indefinite wait.
- The helper tests cover loading → authoritative state (including `onboardingCompleted: false`), timeout, and ignoring a late response. A fresh isolated profile uses the default `onboardingCompleted: false`; no real user profile or registry key was changed. The actual onboarding UI was not manually completed or visually captured.
- The database is **still synchronously loaded before `createWindow()`**. In the packaged runs it took 19 ms on the first profile launch and 3 ms on the warm launch. The shell therefore does not strictly precede database loading; this remains a small but explicit gap against the earlier “show before DB and marker” criterion.
- Deferred `electron-updater` and Discord RPC until after `ready-to-show`; Ghostery remains deferred to navigation/fallback; import, backup, and CRX modules load from their IPC/action paths. Main output now has separate dynamic chunks for backup, browser import, CRX/store bridge, Discord presence, update assets, and updates. The static main bundle is 173.65 kB (previous build: 209.26 kB); the renderer bundle remains a single 909.91 kB JS file, so renderer code splitting was not part of this intervention.
- A first runtime attempt using `electron-builder --dir` exposed that this staging target has no `app-update.yml`, causing the updater check to log `ENOENT`. This was a staging configuration issue, not the installable app path. Re-tested the NSIS `win-unpacked` output, which contains `app-update.yml`; updater initialization completed with no runtime error.

| Packaged NSIS staging run | Fresh isolated profile | Warm isolated profile |
|---|---:|---:|
| External process launch → `ready-to-show` (approx.; 100 ms log polling) | 1,381 ms | 568 ms |
| Main startup timer → `ready-to-show` | 423 ms | 380 ms |
| Updater module loaded | 743 ms | 704 ms |
| Updater load relative to `ready-to-show` | +320 ms | +324 ms |

- Compared with the prior post-registry warm measurement (578 ms external), the latest warm result is 568 ms (−10 ms / ~1.7%), which is within measurement noise and **not a demonstrated perceptible gain**. The first fresh-profile result is not used as a cold-start delta because it ran in an already active Windows session and is not a post-boot measurement.
- Verification: `npm run typecheck` passed; `npm test` passed all 123 tests; `npm run build` passed; an isolated NSIS staging package was built and launched twice. The packaged logs confirm the updater module starts after `ready-to-show`; no updater/runtime errors appeared in the NSIS staging run.
- **Stop point at that checkpoint:** the approved shell and lazy-loading changes were implemented, but warm end-to-end startup did not measurably improve. Do not start further startup optimizations. The user has since supplied the cold process-start measurements below; causal attribution remains pending.

### Cold-start data acquired — antivirus / SmartScreen attribution is next

- **Decision:** warm startup is noise and does not justify another optimization. Cold process-start timing is acquired: process → first main marker was 5,586 ms cold vs 252 ms warm; renderer load was 4,998 ms cold vs 65 ms warm. No asynchronous DB work: **closed; do not touch**. The previously measured DB work (19 ms first isolated profile, 3 ms warm) is not a credible explanation for the multi-second gap.
- These values are process-start measurements, not timestamps from Windows boot. They localize a cold-only delay but do not by themselves prove that Umbrella source code is or is not the cause, nor distinguish Defender scanning from image mapping, disk I/O, Electron startup, or renderer work.
- For the next same-start capture, collect the Windows boot trace and app process timeline, then correlate: boot → Umbrella process creation; process → shell first paint; shell → authoritative state; state → interactive. Existing main diagnostics provide `window ready to show` but not exact renderer first paint, state-resolution, or interactive markers. Those boundaries need a renderer trace/measurement method; no source instrumentation was added in this phase.
- The last observed Windows boot time was 2026-12-02 20:53:42; the earlier runtime run was around 22:15, so it was not immediately after boot. No new reboot or trace has been initiated.

#### Existing Defender log check (read-only; not causal evidence)

- The enabled `Microsoft-Windows-Windows Defender/Operational` channel contained 8 events from 21:45–22:05 around the earlier 21:52–21:53 cold-run log window. There were no event messages naming `Umbrella.exe`, `Electron.exe`, or `app.asar`.
- Events included a cloud security-intelligence retrieval (ID 2010 at 21:50:54), Endpoint Protection health reports (IDs 1150/1151 at 21:53:55), and two Defender diagnostic/rollback configuration updates (ID 5007 at 21:53:56). These are temporally nearby but do not identify a scan of Umbrella or provide scan duration; they neither confirm nor refute the hypothesis.
- `Microsoft-Windows-SmartScreen/Debug` is disabled, so this log cannot currently provide SmartScreen event correlation.

### Antivirus / SmartScreen measurement protocol — prepared, not run

- Tool check on this host: `wpr.exe` is available with `GeneralProfile`, `DiskIO`, and `FileIO`; `wpa.exe` was not found on PATH or its standard Windows Performance Toolkit path. `New-MpPerformanceRecording` and `Get-MpPerformanceReport` are available. `Microsoft-Windows-Windows Defender/Operational` is enabled; `Microsoft-Windows-SmartScreen/Debug` exists but is disabled. The current shell is not elevated. WPR's `GeneralProfile` details include Microsoft-Antimalware AMFilter/Engine/RTP providers plus kernel process/disk stacks. No trace, log configuration change, install, or reboot was performed.
- **Prossima ripresa — Strada A: installare WPT e ottenere elevazione** per analizzare la traccia WPR con WPA e configurare la raccolta WPR elevata. Nessuna ottimizzazione è avviata; DB async è chiuso.
- When a reboot and elevated collection are authorized:
  1. Save traces locally. In an elevated PowerShell before reboot, configure WPR boot autologging with `wpr -addboot GeneralProfile -addboot DiskIO -addboot FileIO -filemode`. This host's `wpr -help boottrace` documents `-addboot` / `-stopboot`; the command has **not** been run.
  2. After sign-in, launch the same packaged build/profile with `UMBRELLA_STARTUP_DIAGNOSTICS=1`; WPR captures process/image/file/disk activity and the Defender providers from boot through the app launch. Record exact process creation from ETW and note shell paint, authoritative-state, and interactive timestamps from a renderer trace.
  3. Once interactive, stop/merge the WPR boot trace with `wpr -stopboot C:\Traces\Umbrella-Cold.etl "Umbrella cold startup"` and export the Defender Operational channel with `wevtutil epl Microsoft-Windows-Windows Defender/Operational C:\Traces\Defender-Operational.evtx`; filter events to the measured startup interval. Preserve traces locally; do not upload them.
  4. Analyze in WPA (not currently installed/found): correlate `Electron.exe`/`app.asar` image and file reads, `MsMpEng.exe` CPU/I/O, and Microsoft-Antimalware provider events against the ~5.3-second process-to-first-marker interval and renderer load. Confirm antivirus only if scan work overlaps a substantial part of that interval. A `NotSigned` status alone is not evidence of a scan.
- `New-MpPerformanceRecording` / `Get-MpPerformanceReport` provide Defender's dedicated scan breakdown and require elevation; use them only if WPR's built-in Defender providers are insufficient and after checking ETW-session compatibility. They were not run. SmartScreen-specific correlation would additionally require its currently disabled Debug channel to be enabled before an authorized test; that configuration was not changed.
- Microsoft references: [WPR command-line options](https://learn.microsoft.com/en-us/windows-hardware/test/wpt/wpr-command-line-options), [Defender Performance Analyzer](https://learn.microsoft.com/en-us/defender-endpoint/performance-analyzer-reference), and [SmartScreen overview](https://learn.microsoft.com/en-us/windows/security/operating-system-security/virus-and-threat-protection/microsoft-defender-smartscreen/). Microsoft documents that Defender Performance Analyzer requires elevated privileges. SmartScreen's downloaded-file reputation checks and Defender real-time scanning are distinct hypotheses; the SmartScreen Debug channel is currently disabled.

### Conditional decisions after the trace

- **If confirmed:** estimate signing only; do not obtain a certificate or sign now. Rough engineering setup: OV signing pipeline, protected key access, timestamping, signed-artifact verification, and release smoke test ~1–2 person-days; EV workflow ~2–4 person-days because of stricter identity/key-custody or signing-service integration. Issuance lead time and annual certificate cost require a CA quote. The benefit is publisher identity/reputation and potentially fewer SmartScreen warnings; signing does not disable Defender real-time scanning and is not assumed to remove the 5 seconds. Compare OV/EV only against evidence that the delay is reputation/scanning-related.
- **If not confirmed:** report the measured WPR interval where the time accumulates. Current evidence's largest measured subphase is renderer load (4,998 ms cold vs 65 ms warm); if Defender is not active over the gap, the next investigation is process/image-load and renderer disk/CPU timing in WPA—not DB async. No follow-on optimization is authorized before that trace is reviewed.
- **No optimization started:** DB async remains closed; signing, Defender exclusions, code changes, and performance changes are all out of scope until the same-start evidence is available.
