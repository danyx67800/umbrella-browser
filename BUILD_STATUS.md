# Build status — Umbrella Browser

## Current source state

- Product version in `package.json`: **0.5.0-dev.1** (development build; not a stable release).
- Active development branch: `development/umbrella-0.5`.
- Target release: **0.5.0**, not yet versioned or published.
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
- [x] Upload NSIS and portable packages as a downloadable CI artifact.
- [x] Generate a full npm audit report and a second report excluding development dependencies; attach both to the CI artifact.
- [ ] Review high/critical build-tool advisories and apply compatible fixes where available.
- [ ] Run the full CI suite on the latest development branch.
- [ ] Verify encrypted profile migration and tunnel lifecycle on Windows 10/11.
- [ ] Verify NSIS and portable packages.
- [ ] Complete an end-to-end pass of all existing browser features.

## Known limitations and release notes

- The active WireGuard service still requires a temporary plaintext working configuration in `vpn/active`. It is removed during normal disconnect. Cleanup after power loss, forced termination or a Windows crash still requires runtime verification.
- No dedicated VPN kill switch is implemented.
- End-to-end GUI tests are not yet part of CI.
- Windows installer signing still requires a certificate or signing identity; see [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).
- The historical Git tag `v0.4.11` resolves to the older 0.4.6 source snapshot even though `main` now contains the synchronized 0.4.11 source. Do not move or rewrite a published tag silently; create the next release tag from the reviewed release commit.

## Release gate

Do not publish 0.5.0 until the current branch passes CI, the Windows installer and portable packages are tested, data/profile migration is verified, and the manual regression checklist covers the existing navigation, tabs, downloads, extensions, AdBlock, VPN, import, backup and updater flows.
