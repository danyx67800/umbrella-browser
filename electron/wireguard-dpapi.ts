import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';

const POWERSHELL_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 512 * 1024;

const NATIVE_DPAPI_HELPER = String.raw`
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class UmbrellaWireGuardDpapi
{
    [StructLayout(LayoutKind.Sequential)]
    private struct DATA_BLOB
    {
        public int cbData;
        public IntPtr pbData;
    }

    [DllImport("crypt32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CryptProtectData(
        ref DATA_BLOB input,
        string description,
        IntPtr optionalEntropy,
        IntPtr reserved,
        IntPtr prompt,
        uint flags,
        out DATA_BLOB output);

    [DllImport("crypt32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CryptUnprotectData(
        ref DATA_BLOB input,
        out IntPtr description,
        IntPtr optionalEntropy,
        IntPtr reserved,
        IntPtr prompt,
        uint flags,
        out DATA_BLOB output);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr LocalFree(IntPtr memory);

    private static DATA_BLOB CreateBlob(byte[] value)
    {
        var blob = new DATA_BLOB { cbData = value.Length, pbData = Marshal.AllocHGlobal(value.Length) };
        if (value.Length > 0) Marshal.Copy(value, 0, blob.pbData, value.Length);
        return blob;
    }

    private static byte[] CopyOutput(DATA_BLOB output)
    {
        var result = new byte[output.cbData];
        if (output.cbData > 0) Marshal.Copy(output.pbData, result, 0, output.cbData);
        return result;
    }

    public static byte[] Protect(byte[] plaintext, string description)
    {
        var input = CreateBlob(plaintext);
        DATA_BLOB output;
        try
        {
            // The filename/description is the tunnel name expected by WireGuard.
            // LOCAL_MACHINE allows the Local System tunnel service to decrypt it.
            const uint CRYPTPROTECT_UI_FORBIDDEN = 0x1;
            const uint CRYPTPROTECT_LOCAL_MACHINE = 0x4;
            if (!CryptProtectData(ref input, description, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero,
                CRYPTPROTECT_UI_FORBIDDEN | CRYPTPROTECT_LOCAL_MACHINE, out output))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            try { return CopyOutput(output); }
            finally { LocalFree(output.pbData); }
        }
        finally
        {
            if (input.pbData != IntPtr.Zero) Marshal.FreeHGlobal(input.pbData);
        }
    }

    public static byte[] Unprotect(byte[] ciphertext, out string description)
    {
        var input = CreateBlob(ciphertext);
        DATA_BLOB output;
        IntPtr descriptionPointer = IntPtr.Zero;
        try
        {
            const uint CRYPTPROTECT_UI_FORBIDDEN = 0x1;
            if (!CryptUnprotectData(ref input, out descriptionPointer, IntPtr.Zero, IntPtr.Zero,
                IntPtr.Zero, CRYPTPROTECT_UI_FORBIDDEN, out output))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            try
            {
                description = Marshal.PtrToStringUni(descriptionPointer) ?? String.Empty;
                return CopyOutput(output);
            }
            finally { LocalFree(output.pbData); }
        }
        finally
        {
            if (descriptionPointer != IntPtr.Zero) LocalFree(descriptionPointer);
            if (input.pbData != IntPtr.Zero) Marshal.FreeHGlobal(input.pbData);
        }
    }
}
`;

function powershellScript(operation: 'protect' | 'unprotect', tunnelName: string) {
  const name = `'${tunnelName.replace(/'/g, "''")}'`;
  return `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
${NATIVE_DPAPI_HELPER}
'@
$inputText = [Console]::In.ReadToEnd()
$description = ${name}
if ('${operation}' -eq 'protect') {
    $inputBytes = [System.Text.Encoding]::UTF8.GetBytes($inputText)
    $outputBytes = [UmbrellaWireGuardDpapi]::Protect($inputBytes, $description)
} else {
    $inputBytes = [Convert]::FromBase64String($inputText)
    $actualDescription = ''
    $outputBytes = [UmbrellaWireGuardDpapi]::Unprotect($inputBytes, [ref]$actualDescription)
    if ([string]::CompareOrdinal($actualDescription, $description) -ne 0) {
        throw 'The DPAPI description does not match the WireGuard tunnel name.'
    }
}
[Console]::Out.Write([Convert]::ToBase64String($outputBytes))
`;
}

function runPowerShell(input: string, script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const stdin = child.stdin;
    const stdoutStream = child.stdout;
    const stderrStream = child.stderr;
    if (!stdin || !stdoutStream || !stderrStream) {
      child.kill();
      reject(new Error('Impossibile inizializzare i canali DPAPI di WireGuard.'));
      return;
    }

    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let outputBytes = 0;
    let timedOut = false;
    let outputTooLarge = false;
    let settled = false;

    const finish = (error?: Error, value?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value ?? '');
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, POWERSHELL_TIMEOUT_MS);
    timer.unref?.();

    child.on('error', (error) => finish(new Error(`Impossibile avviare la protezione DPAPI di WireGuard: ${error.message}`)));
    stdoutStream.on('data', (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_OUTPUT_BYTES) {
        outputTooLarge = true;
        child.kill();
        return;
      }
      stdout.push(Buffer.from(chunk));
    });
    stderrStream.on('data', (chunk: Buffer) => {
      if (Buffer.concat(stderr).length < 16 * 1024) stderr.push(Buffer.from(chunk));
    });
    child.on('close', (code) => {
      if (timedOut) return finish(new Error('La protezione DPAPI di WireGuard ha superato il tempo massimo.'));
      if (outputTooLarge) return finish(new Error('La risposta DPAPI di WireGuard supera il limite consentito.'));
      if (code !== 0) {
        const detail = Buffer.concat(stderr).toString('utf8').trim().slice(0, 1200);
        return finish(new Error(detail || `Operazione DPAPI di WireGuard fallita (codice ${code}).`));
      }
      finish(undefined, Buffer.concat(stdout).toString('utf8').trim());
    });

    stdin.on('error', (error) => {
      if (!settled) child.kill();
      finish(new Error(`Impossibile inviare il profilo al processo DPAPI: ${error.message}`));
    });
    stdin.end(input, 'utf8');
  });
}

/**
 * Produces the native WireGuard Windows .conf.dpapi format.
 * The DPAPI description is the tunnel name and machine scope lets the
 * Local System tunnel service decrypt the protected configuration.
 */
export async function protectWireGuardConfig(config: string, tunnelName: string): Promise<Buffer> {
  if (process.platform !== 'win32') throw new Error('La protezione DPAPI nativa di WireGuard è disponibile solo su Windows.');
  if (typeof config !== 'string' || Buffer.byteLength(config, 'utf8') < 1 || Buffer.byteLength(config, 'utf8') > 128 * 1024) {
    throw new Error('La configurazione WireGuard è vuota o supera il limite di 128 KB.');
  }
  if (!/^[A-Za-z0-9._-]{1,48}$/.test(tunnelName)) throw new Error('Nome del tunnel WireGuard non valido.');
  const result = await runPowerShell(config, powershellScript('protect', tunnelName));
  const encrypted = Buffer.from(result, 'base64');
  if (encrypted.length < 16) throw new Error('WireGuard ha restituito un file DPAPI non valido.');
  return encrypted;
}

export async function unprotectWireGuardConfig(encrypted: Buffer, tunnelName: string): Promise<string> {
  if (process.platform !== 'win32') throw new Error('La protezione DPAPI nativa di WireGuard è disponibile solo su Windows.');
  if (!Buffer.isBuffer(encrypted) || encrypted.length < 16 || encrypted.length > 256 * 1024) {
    throw new Error('Il file WireGuard .conf.dpapi non è valido.');
  }
  if (!/^[A-Za-z0-9._-]{1,48}$/.test(tunnelName)) throw new Error('Nome del tunnel WireGuard non valido.');
  const result = await runPowerShell(encrypted.toString('base64'), powershellScript('unprotect', tunnelName));
  const plaintext = Buffer.from(result, 'base64');
  if (plaintext.length < 1 || plaintext.length > 128 * 1024) throw new Error('La configurazione WireGuard decifrata non è valida.');
  return plaintext.toString('utf8');
}

export type WireGuardTunnelConfigProtector = {
  protect(config: string, tunnelName: string): Promise<Buffer>;
  unprotect(encrypted: Buffer, tunnelName: string): Promise<string>;
};

export const nativeWireGuardTunnelConfigProtector: WireGuardTunnelConfigProtector = {
  protect: protectWireGuardConfig,
  unprotect: unprotectWireGuardConfig
};

/** Write a native WireGuard .conf.dpapi file and verify its plaintext round-trip before saving it. */
export async function writeWireGuardDpapiConfig(
  targetPath: string,
  config: string,
  tunnelName: string,
  protector: WireGuardTunnelConfigProtector = nativeWireGuardTunnelConfigProtector
) {
  const encrypted = await protector.protect(config, tunnelName);
  const roundTrip = await protector.unprotect(encrypted, tunnelName);
  if (roundTrip !== config) throw new Error('Verifica del file DPAPI WireGuard non riuscita.');
  await fs.writeFile(targetPath, encrypted, { mode: 0o600, flag: 'wx' });
}
