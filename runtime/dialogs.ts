import { spawn } from 'node:child_process';

/**
 * Native file pickers. The old Electron build used `dialog.showOpenDialog`;
 * a browser shell has no window toolkit, so Windows' own common dialogs are
 * invoked through PowerShell with the STA apartment the dialogs require.
 */
export type FileDialogOptions = {
  title?: string;
  kind: 'open' | 'folder' | 'save';
  filters?: { name: string; extensions: string[] }[];
  defaultName?: string;
  defaultPath?: string;
};

export type FileDialogResult = { path: string | null; error: string | null };

function escapePowerShell(value: string) {
  return value.replace(/'/g, "''");
}

export function buildDialogScript(options: FileDialogOptions): string {
  const title = escapePowerShell(options.title ?? 'Umbrella');
  const filter = options.filters?.length
    ? options.filters
      .map((entry) => `${escapePowerShell(entry.name)}|${entry.extensions.map((extension) => `*.${extension.replace(/^\./, '')}`).join(';')}`)
      .join('|')
    : 'Tutti i file|*.*';
  const defaultName = escapePowerShell(options.defaultName ?? '');
  const defaultPath = escapePowerShell(options.defaultPath ?? '');

  if (options.kind === 'folder') {
    return [
      'Add-Type -AssemblyName System.Windows.Forms | Out-Null',
      '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
      `$dialog.Description = '${title}'`,
      'if (Test-Path -LiteralPath $env:UMBRELLA_DEFAULT_PATH) { $dialog.SelectedPath = $env:UMBRELLA_DEFAULT_PATH }',
      "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }"
    ].join('; ');
  }

  const type = options.kind === 'save' ? 'SaveFileDialog' : 'OpenFileDialog';
  return [
    'Add-Type -AssemblyName System.Windows.Forms | Out-Null',
    `$dialog = New-Object System.Windows.Forms.${type}`,
    `$dialog.Title = '${title}'`,
    `$dialog.Filter = '${filter}'`,
    `$dialog.FileName = '${defaultName}'`,
    'if (Test-Path -LiteralPath $env:UMBRELLA_DEFAULT_PATH) { $dialog.InitialDirectory = $env:UMBRELLA_DEFAULT_PATH }',
    'if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.FileName) }'
  ].join('; ');
}

export async function pickPath(options: FileDialogOptions): Promise<FileDialogResult> {
  if (process.platform !== 'win32') {
    return { path: null, error: 'Le finestre di dialogo native sono disponibili solo su Windows.' };
  }
  const script = buildDialogScript(options);
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      windowsHide: true,
      env: { ...process.env, UMBRELLA_DEFAULT_PATH: options.defaultPath ?? '' }
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on('error', (error) => resolve({ path: null, error: error.message }));
    child.on('close', () => {
      const path = stdout.trim();
      if (path) resolve({ path, error: null });
      else if (stderr.trim()) resolve({ path: null, error: stderr.trim().slice(0, 300) });
      else resolve({ path: null, error: null });
    });
  });
}

/** `shell.openPath` replacement: hand a file, folder or URL to Windows. */
export function openWithSystem(target: string, reveal = false) {
  if (process.platform !== 'win32') {
    spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  const args = reveal ? ['/select,', target] : [target];
  spawn('explorer.exe', args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

export function openInBrowser(url: string) {
  if (process.platform === 'win32') {
    // Only http(s) URLs are ever forwarded here; the browser resolves them.
    spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return;
  }
  spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}
