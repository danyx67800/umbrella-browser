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
      const locations = (vulnerability.nodes ?? []).join(', ');
      const effects = (vulnerability.effects ?? []).join(', ');
      const ranges = vulnerability.range ? ` range: ${vulnerability.range};` : '';
      const nodeText = locations ? ` nodes: ${locations};` : '';
      const effectText = effects ? ` affects: ${effects};` : '';
      const advisories = (vulnerability.via ?? []).map((item) =>
        typeof item === 'string'
          ? item
          : `${item.title ?? item.name ?? 'advisory'}${item.url ? ` (${item.url})` : ''}`
      );
      console.log(
        `- [${vulnerability.severity}] ${name} ` +
        `(${vulnerability.isDirect ? 'direct' : 'transitive'}; ${fix});` +
        ranges + nodeText + effectText +
        (advisories.length ? ` advisories: ${advisories.join('; ')}` : '')
      );
    }
    // Run a second audit without development dependencies. The two reports
    // distinguish vulnerabilities in the shipped runtime tree from build tooling.
    const runtimeAudit = spawnSync(isWindows ? 'npm.cmd' : 'npm', ['audit', '--omit=dev', '--json'], {
      encoding: 'utf8',
      shell: isWindows,
      windowsHide: true,
      maxBuffer: 20 * 1024 * 1024
    });
    let runtimeReport;
    try {
      runtimeReport = JSON.parse((runtimeAudit.stdout ?? '').trim());
      writeFileSync('npm-audit-runtime.json', `${JSON.stringify(runtimeReport, null, 2)}\n`, 'utf8');
      const runtimeSummary = runtimeReport.metadata?.vulnerabilities ?? {};
      console.log(
        `Runtime-only npm audit: ${runtimeSummary.total ?? 0} total ` +
        `(critical ${runtimeSummary.critical ?? 0}, high ${runtimeSummary.high ?? 0}, ` +
        `moderate ${runtimeSummary.moderate ?? 0}, low ${runtimeSummary.low ?? 0})`
      );
      for (const [name, vulnerability] of Object.entries(runtimeReport.vulnerabilities ?? {})) {
        console.log(`- runtime [${vulnerability.severity}] ${name}: ${vulnerability.range ?? 'affected range unavailable'}`);
      }
    } catch {
      console.error('Unable to generate the runtime-only npm audit report.');
      if (runtimeAudit.stderr) console.error(runtimeAudit.stderr.trim());
      process.exitCode = 1;
    }

    // This step is report-only. Vulnerabilities are recorded for review but do
    // not hide installer/test failures or silently force dependency upgrades.
    if (audit.status !== 0 && audit.status !== 1) process.exitCode = 1;
  }
}
