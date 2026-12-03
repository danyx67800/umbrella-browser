import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const isWindows = process.platform === 'win32';
const audit = spawnSync(isWindows ? 'npm.cmd' : 'npm', ['audit', '--json'], {
  encoding: 'utf8',
  shell: isWindows,
  windowsHide: true,
  maxBuffer: 20 * 1024 * 1024
});

if (audit.error) {
  console.error('Unable to run npm audit:', audit.error.message);
  process.exitCode = 1;
} else {
  const output = (audit.stdout ?? '').trim();
  let report;

  try {
    report = JSON.parse(output);
  } catch {
    console.error('npm audit did not return valid JSON.');
    if (audit.stderr) console.error(audit.stderr.trim());
    process.exitCode = 1;
  }

  if (report) {
    writeFileSync('npm-audit.json', `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    const summary = report.metadata?.vulnerabilities ?? {};
    console.log(
      `npm audit summary: ${summary.total ?? 0} total ` +
      `(critical ${summary.critical ?? 0}, high ${summary.high ?? 0}, ` +
      `moderate ${summary.moderate ?? 0}, low ${summary.low ?? 0})`
    );

    const rank = { critical: 0, high: 1, moderate: 2, low: 3, info: 4 };
    const entries = Object.entries(report.vulnerabilities ?? {})
      .sort((a, b) => (rank[a[1].severity] ?? 5) - (rank[b[1].severity] ?? 5) || a[0].localeCompare(b[0]));

    for (const [name, vulnerability] of entries) {
      const via = (vulnerability.via ?? []).map((item) =>
        typeof item === 'string' ? item : item.title ?? item.name ?? 'advisory'
      );
      const fix = vulnerability.fixAvailable === true
        ? 'fix available'
        : vulnerability.fixAvailable === false
          ? 'no automatic fix'
          : vulnerability.fixAvailable
            ? `fix: ${vulnerability.fixAvailable.name ?? name}@${vulnerability.fixAvailable.version ?? 'compatible update'}`
            : 'fix status unknown';
      console.log(
        `- [${vulnerability.severity}] ${name} ` +
        `(${vulnerability.isDirect ? 'direct' : 'transitive'}; ${fix})` +
        (via.length ? ` — ${via.join('; ')}` : '')
      );
    }
    // This step is report-only. Vulnerabilities are recorded for review but do
    // not hide installer/test failures or silently force dependency upgrades.
    process.exitCode = audit.status === 0 || audit.status === 1 ? 0 : 1;
  }
}
