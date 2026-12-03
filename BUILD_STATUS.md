# Build status — Umbrella Browser

## Current source state

- Product version in `package.json`: **0.5.0-dev.1** (development build; not a stable release).
- Active development branch: `development/umbrella-0.5`.
- Target stable release: **0.5.0**, not yet published; the current package version is a development pre-release.
- Product target: Windows 10/11 x64.
- Runtime architecture: Electron + Chromium `WebContentsView`, React and TypeScript.

## Verified baseline before 0.5 work

The CI run for the merge commit that synchronized the 0.4.11 source to `main` completed successfully on Windows:

- `npm ci`: passed.
- `npm run typecheck`: passed.
- `npm test`: passed.
- `npm run build`: passed.

This verifies the baseline commit, not the current 0.5 development branch.

## 0.5 work in progress

- [x] Create isolated development branch.
- [x] Add unit-testable IPC trust checks.
- [x] Apply trusted-window and main-frame checks to IPC handlers and listeners.
- [x] Restrict the toolbar popup to the channels it actually uses.
- [x] Distinguish an active WireGuard adapter from a recent peer handshake.
- [x] Store new VPN profiles encrypted with Windows OS-backed protection.
- [x] Add guarded migration for legacy plaintext profiles.
- [x] Route VPN backup export and restore through the profile manager.
- [x] Remove stale plaintext tunnel working files after Windows confirms the service has stopped.
- [x] Preserve temporary VPN files when the Windows service state is unknown.
- [x] Replace the plaintext WireGuard working file with WireGuard-native, machine-scoped DPAPI .conf.dpapi.
- [x] Verify the DPAPI round-trip before writing the temporary tunnel file.
- [x] Refuse to start a new tunnel if stale active config files cannot be removed.
- [x] Build the NSIS installer and portable package on Windows.
- [x] Upload Windows packages and dependency audit reports as separate CI artifacts.
- [x] Confirm the latest full Windows CI: npm ci, typecheck, unit tests, dependency audits, NSIS/portable packaging and artifact upload all pass.
- [x] Confirm the production/runtime dependency audit reports zero advisories.
- [ ] Review high/critical build-tool advisories and apply compatible fixes where available.
- [ ] Verify encrypted profile migration and tunnel lifecycle on Windows 10/11.
- [ ] Verify NSIS and portable packages.
- [ ] Complete an end-to-end pass of all existing browser features.

## Known limitations and release notes

- The active WireGuard service now receives a temporary .conf.dpapi file produced with native WireGuard-compatible DPAPI machine protection. No plaintext temporary tunnel config is written by Umbrella. Cleanup after power loss, forced termination or a Windows crash still needs manual runtime verification.
- No dedicated VPN kill switch is implemented.
- The latest npm audit report for the reviewed lockfile reports 7 vulnerable packages in the development/build dependency tree (1 high `tar`, 6 moderate Electron Builder/`minimatch`) and 0 in the production/runtime tree. The `cross-spawn` override is already applied. Do not force incompatible major overrides; track the upstream Electron Builder support for `tar` 8 and ESM `minimatch` 11.
- End-to-end GUI tests are not yet part of CI.
- Windows installer signing still requires a certificate or signing identity; see [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).
- The historical Git tag `v0.4.11` resolves to the older 0.4.6 source snapshot even though `main` now contains the synchronized 0.4.11 source. Do not move or rewrite a published tag silently; create the next release tag from the reviewed release commit.

## Windows manual QA

The step-by-step Windows 10/11 release checklist is maintained in [docs/WINDOWS_0.5_MANUAL_QA.md](docs/WINDOWS_0.5_MANUAL_QA.md). It uses a separate test profile and covers installation, existing browser flows, VPN encryption/migration, IPC boundaries, backup/restore and update behavior.

- [ ] Complete the manual checklist on a real Windows 10/11 machine.
- [ ] Verify upgrade from the current stable release with existing user data.

## Release gate

Do not publish 0.5.0 until the current branch passes CI, the Windows installer and portable packages are tested, data/profile migration is verified, and the manual regression checklist covers the existing navigation, tabs, downloads, extensions, AdBlock, VPN, import, backup and updater flows.
