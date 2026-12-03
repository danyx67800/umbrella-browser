import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error('npm_execpath is missing. Run this script through an npm script.');
  process.exitCode = 1;
}

const runNpm = (args) => spawnSync(process.execPath, [npmCli, ...args], {
  encoding: 'utf8',
  shell: false,
  windowsHide: true,
  maxBuffer: 20 * 1024 * 1024
});

const audit = npmCli ? runNpm(['audit', '--json']) : null;

if (!audit) {
  // The missing npm_execpath error was already reported above.
} else if (audit.error) {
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
    const runtimeAudit = runNpm(['audit', '--omit=dev', '--json']);
    let runtimeReport;
    try {
      if (runtimeAudit.error) throw runtimeAudit.error;
      runtimeReport = JSON.parse((runtimeAudit.stdout ?? '').trim());
      writeFileSync('npm-audit-runtime.json', `${JSON.stringify(runtimeReport, null, 2)}\n`, 'utf8');
      const runtimeSummary = runtimeReport.metadata?.vulnerabilities;
      if (!runtimeSummary || !Number.isInteger(runtimeSummary.total)) {
        throw new Error('npm audit did not return runtime vulnerability metadata.');
      }
      console.log(
        `Runtime-only npm audit: ${runtimeSummary.total} total ` +
        `(critical ${runtimeSummary.critical ?? 0}, high ${runtimeSummary.high ?? 0}, ` +
        `moderate ${runtimeSummary.moderate ?? 0}, low ${runtimeSummary.low ?? 0})`
      );
      for (const [name, vulnerability] of Object.entries(runtimeReport.vulnerabilities ?? {})) {
        console.log(`- runtime [${vulnerability.severity}] ${name}: ${vulnerability.range ?? 'affected range unavailable'}`);
      }
      if (runtimeAudit.status !== 0) {
        console.error('The production/runtime dependency audit did not complete successfully.');
        if (runtimeAudit.stderr) console.error(runtimeAudit.stderr.trim());
        process.exitCode = 1;
      }
      if (runtimeSummary.total > 0) {
        console.error('Production/runtime dependencies contain known advisories. Fix them before accepting this build.');
        process.exitCode = 1;
      }
    } catch (error) {
      console.error('Unable to generate a complete runtime-only npm audit report:', error instanceof Error ? error.message : error);
      if (runtimeAudit.stderr) console.error(runtimeAudit.stderr.trim());
      process.exitCode = 1;
    }

    // This step is report-only. Vulnerabilities are recorded for review but do
    // not hide installer/test failures or silently force dependency upgrades.
    if (audit.status !== 0 && audit.status !== 1) process.exitCode = 1;
  }
}
