# Umbrella VPN — WireGuard (Windows)

Umbrella includes a small manager for WireGuard tunnels. It does not operate its own VPN servers and does not proxy traffic through public/open proxies. To use it without a subscription, import a WireGuard configuration from a provider with a free plan, such as Proton VPN Free.

## First-time setup

1. Install the official WireGuard for Windows client: <https://www.wireguard.com/install/>.
2. Create or sign in to a free Proton VPN account: <https://protonvpn.com/free-vpn>.
3. In the Proton account, open **Downloads → WireGuard configuration**, generate a configuration for a server available on the Free plan, and download the `.conf` file. Proton explains this process in its support guide: <https://protonvpn.com/support/wireguard-configurations>.
4. Open Umbrella → VPN → **Importa configurazione** and select that `.conf` file.
5. Select the imported profile and choose **Connetti VPN**. Confirm the Windows administrator prompt so WireGuard can create its tunnel service.

You can import more than one profile and select among the profiles stored on the device. Country names are shown only when they can be inferred from the imported filename or server endpoint; Umbrella does not invent a server location.

## Important scope and privacy notes

- This is a real WireGuard tunnel managed by the official WireGuard for Windows client. It is an **operating-system VPN**: a full-tunnel profile routes Windows network traffic, not only traffic from Umbrella.
- Connecting or disconnecting requires administrator approval through the standard Windows elevation prompt.
- Profiles stored by Umbrella are encrypted using Windows OS-backed protection through Electron `safeStorage` (DPAPI). Older plaintext profiles are migrated after the encrypted replacement has been verified; the original is removed only after that succeeds.
- To install the WireGuard tunnel service, Umbrella creates a working `.conf` file under the app's `vpn/active` directory. This temporary working file contains the private key while the tunnel is active and is removed when you disconnect. Do not share the app's VPN data directory or copy the working file.
- If Umbrella exits unexpectedly, the next VPN status check removes a leftover working file only after Windows confirms that the WireGuard service is stopped. If the service state cannot be verified, Umbrella keeps the file so it cannot disrupt a tunnel that may still be active.
- Umbrella distinguishes the running service/adapter from a verified peer connection. The verified state requires a recent WireGuard peer handshake; if the adapter is active without a recent handshake, the panel shows a warning and keeps the disconnect action available. The public IP is fetched from an external IP-check endpoint only after a recent peer handshake; if that endpoint is unavailable, the IP card may remain blank.
- A dedicated kill switch is not included. Do not treat Umbrella VPN as a kill-switch-protected connection. A profile that does not route both `0.0.0.0/0` and `::/0` is flagged because IPv6 traffic may not use the tunnel.
- Proton VPN Free has its own server, device, and feature limits. Umbrella does not bypass those limits or provide its own server network.

## Unsupported environments

The integrated WireGuard service management is currently implemented for Windows. On other operating systems the panel reports that the feature is not supported rather than pretending to connect.
