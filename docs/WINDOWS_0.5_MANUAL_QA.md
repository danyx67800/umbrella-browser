# Umbrella 0.5 — Windows manual QA

Use this checklist on a Windows 10/11 x64 test account or a separate Windows profile. Do not use the everyday Umbrella profile for migration tests.

## Before testing

- [ ] Download the Windows artifacts from the GitHub Actions run linked in the PR.
- [ ] Verify the archive contains both `Umbrella Setup 0.5.0-dev.1.exe` and `Umbrella-0.5.0-dev.1-portable.exe`.
- [ ] Record the artifact SHA-256 from the Actions artifact metadata before sharing the files.
- [ ] Make a backup of the current Umbrella data directory.
- [ ] Keep one copy of a legacy plaintext VPN profile in a safe test folder for migration tests.
- [ ] Use a non-production WireGuard profile you are allowed to test. Never commit or attach a real `.conf` file.

## Installer and portable build

- [ ] Install using NSIS in a fresh Windows user profile.
- [ ] Launch Umbrella and confirm the window appears without startup errors.
- [ ] Close and relaunch; verify the app opens normally.
- [ ] Install the portable build in a separate folder and confirm it launches without NSIS installation.
- [ ] Confirm the installer and portable build show version 0.5.0-dev.1.
- [ ] Uninstall the NSIS build and check that user data is not removed without an explicit user data deletion choice.
- [ ] Check Windows SmartScreen / unsigned-binary messaging. This CI build is not code-signed.

## Existing browser functionality

- [ ] Navigate to HTTPS and HTTP pages, use back/forward/reload/stop, and test the address bar with a search query.
- [ ] Open, close, duplicate, reorder and restore tabs; verify normal and incognito tabs remain isolated.
- [ ] Verify tab context menus, favicons, site audio indicators and Ctrl+F.
- [ ] Download a file, pause/resume/cancel it, reveal it in Explorer, and open the downloads history.
- [ ] Test bookmarks, history search/removal/clear, and persistence after a full app restart.
- [ ] Test extensions: install, enable/disable, open their popup and remove them.
- [ ] Test AdBlock globally and per-site, including a site exclusion and reload.
- [ ] Test language, theme, accent, home-page customization and sidebar/toolbar visibility.
- [ ] Test external links, mailto / allowed protocol handoff, and Windows default-browser registration without forcing UserChoice.
- [ ] Test import from at least one Chromium browser and Firefox using a disposable profile.
- [ ] Export a backup, import it into a clean test profile, and compare bookmarks, history, shortcuts and settings.
- [ ] Verify app updates detect a test release and do not install until the user requests restart.

## VPN and encrypted profile migration

- [ ] With WireGuard installed, import a test `.conf` profile.
- [ ] Confirm a `.conf.enc` file is stored under the VPN profiles directory and the original profile is not copied there in plaintext.
- [ ] Restart Umbrella and confirm the profile remains visible and can be selected.
- [ ] Connect and confirm the Windows UAC prompt appears and the official WireGuard tunnel service starts.
- [ ] Confirm the UI distinguishes an active adapter from a recent peer handshake.
- [ ] Confirm the public IP is shown only when a recent handshake is verified.
- [ ] During connection, confirm `vpn/active/UmbrellaVPN.conf.dpapi` exists and does not contain a plaintext `PrivateKey` string; confirm no new `UmbrellaVPN.conf` is written.
- [ ] Disconnect and confirm Windows reports the service stopped before the DPAPI working file, any legacy plaintext working file and active metadata are removed.
- [ ] Try a profile without a default IPv4 or IPv6 route and verify the corresponding warning appears.
- [ ] Create a legacy test profile using the old plaintext `.conf` + JSON format, launch Umbrella and confirm it migrates to `.conf.enc` only after successful decrypt/read verification.
- [ ] Simulate a missing/unavailable WireGuard service query in a test environment and confirm Umbrella does not delete the DPAPI working config when status is unknown.
- [ ] Simulate an interrupted start/stop transition and confirm the DPAPI file is retained until Windows reports `STOPPED`.
- [ ] Verify the .conf.dpapi file is accepted by the installed official WireGuard Windows client and the tunnel starts successfully; the unit test round-trip alone does not replace this runtime check.
- [ ] Export a backup containing a VPN profile; verify the backup is encrypted and contains no plaintext `PrivateKey`.
- [ ] Restore the backup to another test profile and confirm the restored VPN config is stored encrypted.
- [ ] Remove a VPN profile and confirm both encrypted and legacy copies are removed only when it is safe to do so.

## Security and regression pass

- [ ] Verify a remote website cannot call Umbrella preload APIs or privileged IPC channels.
- [ ] Verify external top-level navigation in the app UI and toolbar popup is blocked without blocking normal navigation inside the browser's page views.
- [ ] Verify VPN, downloads, AdBlock and menu popups can invoke only their intended IPC actions.
- [ ] Confirm no VPN config, browser profile, user backup or other private data appears in Actions artifacts or repository commits.
- [ ] Review the Windows Event Viewer and application logs after install, launch, connect/disconnect and uninstall.
- [ ] Repeat the basic smoke test after upgrading from the current stable Umbrella version while preserving existing user data.

## Release decision

Do not publish stable 0.5.0 until all critical checks above pass on a real Windows 10/11 machine, the data migration is verified, and any failures are fixed and re-tested. The CI build is unsigned and must not be presented as a signed public release.
