import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCatalog } from '../src/domain/content/catalog.mjs';
import { createInventory } from './verification/inventory.mjs';
import { verifyOnline } from './verification/http.mjs';
import { markdownReport, unverifiedManualChecks } from './verification/report.mjs';

// Keep the original programmatic entry points as well as the CLI.
export { createInventory, markdownReport, verifyOnline };
export { inTarget } from './verification/http.mjs';
export { cssResources, inspectHtml, walk } from './verification/rendered-html.mjs';
export { manualChecks } from './verification/report.mjs';

async function main() {
  const args = process.argv.slice(2), target = args[0];
  assert.ok(target && !target.startsWith('--'), 'Usage: npm run verify:online -- https://host/base/ [--browser]');
  assert.ok(args.slice(1).every((arg) => arg === '--browser'), 'Unknown option');
  const output = resolve(process.env.ONLINE_EVIDENCE ?? 'work/online-verification');
  await mkdir(output, { recursive: true });
  const source = { commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), dirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()) };
  let report;
  try {
    const inventory = createInventory(await readCatalog());
    report = await verifyOnline({ target, inventory, onProgress: (done, total) => { if (done % 25 === 0 || done === total) console.log(`HTTP pages ${done}/${total}`); } });
    report.source = source;
    if (args.includes('--browser')) {
      const { browserSmoke } = await import('./verify-online-browser.mjs');
      report.browser = await browserSmoke({ target: report.target, output });
    }
  } catch (error) {
    report ??= { target, source, automatedStatus: 'failed', overallAcceptance: 'pending-human-verification', pages: [], assets: [], coverage: {}, failures: [], risks: [], browser: { status: 'unverified' }, manual: unverifiedManualChecks() };
    report.failures.push({ url: target, message: error.stack }); report.automatedStatus = 'failed';
  } finally {
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    await writeFile(join(output, 'report.md'), markdownReport(report));
    console.log(`Evidence: ${output}; HTTP ${report.automatedStatus}; browser ${report.browser.status}; manual acceptance pending`);
  }
  if (report.automatedStatus !== 'passed' || args.includes('--browser') && report.browser.status !== 'passed') process.exitCode = 1;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await main();
