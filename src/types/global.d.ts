import type { VpnActionResult, VpnStatus } from '../../runtime/vpn.ts';

/**
 * `window.umbrella` keeps the shape the 0.4.11 panels already use, now backed
 * by the shell's loopback RPC instead of Electron IPC.
 */
declare global {
  interface Window {
    umbrella: {
      getVpnState: () => Promise<VpnStatus | null>;
      importVpnProfile: () => Promise<VpnActionResult>;
      connectVpn: (profileId: string) => Promise<VpnActionResult>;
      disconnectVpn: () => Promise<VpnActionResult>;
      removeVpnProfile: (profileId: string) => Promise<VpnActionResult>;
      openVpnProvider: (target: 'wireguard' | 'proton') => Promise<boolean>;
    };
    UMBRELLA_RUNTIME?: { port: number; token: string; version: string; startedAt: number };
  }
}

export {};
