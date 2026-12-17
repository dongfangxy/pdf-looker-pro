// Collects the per-suite assertion counts into paper/metrics/results.json.
//
// The paper reports these numbers, so they are measured on the machine rather than
// copied from memory: each suite is run and its own summary line is parsed. A suite that
// fails is recorded as such instead of being dropped, and a suite that skips itself (the
// encrypted sample is optional) is recorded as skipped rather than counted as passing.
//
//   node tools/collect-metrics.mjs
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);

// The 41 result groups of `npm test`: two node-side checks and the e2e-* suites. The
// desktop IPC suite is counted separately because it reports a plain "结果:" line, and the
// three packaged suites are not part of `npm test` at all.
const SUITES = [
  'test-container',
  'test-font',
  'e2e',
  'e2e-i18n',
  'e2e-resources',
  'e2e-p5',
  'e2e-settings',
  'e2e-ux',
  'e2e-tabs',
  'e2e-session-safety',
  'e2e-session-race',
  'e2e-styles',
  'e2e-viewmodes',
  'e2e-print-loupe',
  'e2e-pdfwrite',
  'e2e-pdfroundtrip',
  'e2e-rewrite',
  'e2e-pageops',
  'e2e-newdoc',
  'e2e-merge',
  'e2e-fields',
  'e2e-form-fill',
  'e2e-save-reopen',
  'e2e-form-fdf',
  'e2e-replace',
  'e2e-flatten',
  'e2e-author',
  'e2e-stamp',
  'e2e-page-edits',
  'e2e-polygons',
  'e2e-free-measure-image',
  'e2e-attachments',
  'e2e-layers',
  'e2e-saveas-metadata',
  'e2e-ocr',
  'e2e-signatures',
  'e2e-replies',
  'e2e-summary',
  'e2e-search',
  'e2e-savedsearch',
  'e2e-encrypted',
];

const IPC = ['test-desktop-ipc'];
const DESKTOP = ['e2e-electron', 'e2e-desktop', 'e2e-save'];

mkdirSync('paper/metrics', { recursive: true });

const results = [];
for (const suite of [...SUITES, ...IPC, ...DESKTOP]) {
  const started = Date.now();
  let output = '';
  try {
    const { stdout, stderr } = await run(process.execPath, [`tools/${suite}.mjs`], {
      timeout: 600_000,
      maxBuffer: 32 * 1024 * 1024,
    });
    output = `${stdout}\n${stderr}`;
  } catch (error) {
    output = `${error.stdout ?? ''}\n${error.stderr ?? ''}`;
  }
  const match = /(?:===\s*)?结果:\s*(\d+)\s*通过\s*\/\s*(\d+)\s*失败/.exec(output);
  const skipped = !match && /^\s*SKIP\b/m.test(output);
  const entry = {
    suite,
    passed: match ? Number(match[1]) : 0,
    failed: match ? Number(match[2]) : null,
    skipped,
    seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
    kind: DESKTOP.includes(suite) ? 'packaged' : IPC.includes(suite) ? 'ipc' : 'browser',
  };
  results.push(entry);
  console.log(
    `  ${suite.padEnd(22)} ${String(entry.passed).padStart(3)} passed  ${entry.failed ?? '?'} failed  ${entry.seconds}s${skipped ? '  SKIPPED' : ''}`,
  );
}

const browser = results.filter((r) => r.kind === 'browser');
const ipc = results.filter((r) => r.kind === 'ipc');
const packaged = results.filter((r) => r.kind === 'packaged');
const summary = {
  measuredAt: new Date().toISOString(),
  node: process.version,
  resultGroups: browser.filter((r) => !r.skipped).length,
  skippedSuites: results.filter((r) => r.skipped).map((r) => r.suite),
  browserAssertions: browser.reduce((sum, r) => sum + r.passed, 0),
  ipcSuites: ipc.length,
  ipcAssertions: ipc.reduce((sum, r) => sum + r.passed, 0),
  packagedSuites: packaged.length,
  packagedAssertions: packaged.reduce((sum, r) => sum + r.passed, 0),
  failures: results.reduce((sum, r) => sum + (r.failed ?? 0), 0),
  detail: results,
};

writeFileSync('paper/metrics/results.json', `${JSON.stringify(summary, null, 2)}\n`);
console.log(
  `\n  ${summary.resultGroups} result groups, ${summary.browserAssertions} assertions, ${summary.skippedSuites.length} skipped; ` +
    `${summary.ipcAssertions} IPC checks; ${summary.packagedAssertions} packaged checks; ${summary.failures} failures`,
);

// A note in the console if package.json's chain and this list disagree, so the paper's
// "all suites" claim cannot quietly become false.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const inChain = new Set(
  [...(pkg.scripts.test ?? '').matchAll(/node tools\/([a-z0-9-]+)\.mjs/g)].map((m) => m[1]),
);
const collected = new Set([...SUITES, ...IPC]);
const missing = [...inChain].filter((s) => !collected.has(s));
if (missing.length > 0) console.log(`  note: in npm test but not collected: ${missing.join(', ')}`);
const stale = [...SUITES, ...IPC].filter((s) => !inChain.has(s));
if (stale.length > 0) console.log(`  note: collected but not in npm test: ${stale.join(', ')}`);
