import assert from 'node:assert/strict';
import { inspectHtml, cssResources } from './rendered-html.mjs';
import { unverifiedManualChecks } from './report.mjs';

export function inTarget(href, target) {
  const u = new URL(href), root = new URL(target);
  return ['http:', 'https:'].includes(u.protocol) && u.origin === root.origin && u.pathname.startsWith(root.pathname);
}
function mimeFor(url) {
  const path = new URL(url).pathname;
  if (path.endsWith('.css')) return /text\/css/i;
  if (/\.m?js$/.test(path)) return /(?:java|ecma)script/i;
  if (/\.png$/.test(path)) return /^image\/png/i;
  if (/\.webp$/.test(path)) return /^image\/webp/i;
  if (/\.svg$/.test(path)) return /^image\/svg\+xml/i;
  if (/\.woff2?$/.test(path)) return /font|woff|octet-stream/i;
  return /^(?!text\/html).+/i;
}
async function pool(items, concurrency, run) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, async () => { while (index < items.length) await run(items[index++]); }));
}

export async function verifyOnline({ target, inventory, concurrency = 4, timeout = 15000, maxAssets = 1000, fetchImpl = fetch, onProgress = () => {} }) {
  const root = new URL(target);
  assert.ok(['http:', 'https:'].includes(root.protocol) && !root.username && !root.password && !root.search && !root.hash, 'Target must be a plain HTTP(S) base URL');
  if (!root.pathname.endsWith('/')) root.pathname += '/';
  target = root.href;
  assert.ok(Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 8);
  const report = { target, startedAt: new Date().toISOString(), automatedStatus: 'running', overallAcceptance: 'pending-human-verification', pages: [], assets: [], failures: [], risks: ['Fixed social image URLs may retain platform caches; HTTP success does not prove refresh.'], coverage: inventory.coverage, browser: { status: 'unverified' }, manual: unverifiedManualChecks() };
  const candidates = new Set();
  const addAsset = (value, parent) => {
    if (!value || /^(data:|blob:|#)/.test(value)) return;
    try {
      const url = new URL(value, parent); url.hash = '';
      if (url.origin !== root.origin) { report.risks.push(`External asset not fetched: ${url.href}`); return; }
      if (!inTarget(url.href, target)) { report.failures.push({ url: url.href, message: 'asset outside deployment base', parent }); return; }
      if (candidates.size >= maxAssets && !candidates.has(url.href)) { report.failures.push({ url: url.href, message: 'asset traversal limit exceeded' }); return; }
      candidates.add(url.href);
    } catch { report.failures.push({ url: parent, message: `invalid asset URL: ${value}` }); }
  };
  const request = async (url, html = false) => {
    const result = { url, checkedAt: new Date().toISOString(), redirects: [] };
    try {
      let current = url, response;
      assert.ok(inTarget(current, target), `URL outside target: ${current}`);
      for (let hop = 0; hop <= 5; hop++) {
        response = await fetchImpl(current, { redirect: 'manual', signal: AbortSignal.timeout(timeout) });
        result.status = response.status; result.finalUrl = current;
        result.headers = Object.fromEntries(['content-type', 'cache-control', 'etag', 'last-modified', 'age'].map((name) => [name, response.headers.get(name)]));
        if (![301, 302, 303, 307, 308].includes(response.status)) break;
        const location = response.headers.get('location');
        assert.ok(location, 'Redirect has no Location');
        const next = new URL(location, current).href;
        result.redirects.push({ from: current, to: next, status: response.status });
        await response.body?.cancel();
        assert.ok(inTarget(next, target), `Redirect outside target: ${next}`);
        assert.ok(hop < 5, 'Too many redirects'); current = next;
      }
      assert.equal(response.status, 200, `HTTP ${response.status}`);
      const type = response.headers.get('content-type') ?? '';
      assert.ok((html ? /text\/html/i : mimeFor(url)).test(type), `Unexpected MIME ${type}`);
      const bytes = new Uint8Array(await response.arrayBuffer()); result.bytes = bytes.length;
      assert.ok(bytes.length, 'Empty response');
      const source = new TextDecoder().decode(bytes);
      if (!html) assert.ok(!/^\s*(<!doctype html|<html)/i.test(source), 'HTML body masquerades as asset');
      if (new URL(url).pathname.endsWith('.png')) {
        assert.deepEqual([...bytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'Invalid PNG signature');
        const view = new DataView(bytes.buffer); result.dimensions = [view.getUint32(16), view.getUint32(20)];
        if (/\/brand\/social\/(default|.*-landscape)\.png$/.test(new URL(url).pathname)) assert.deepEqual(result.dimensions, [1200, 630], 'Wrong social image dimensions');
      }
      result.passed = true; return { result, source };
    } catch (error) { result.passed = false; result.error = error.message; report.failures.push({ url, message: error.message }); return { result }; }
  };
  await pool(inventory.pages, concurrency, async (expected) => {
    const url = new URL(expected.path, target).href;
    const { result, source } = await request(url, true);
    if (source !== undefined) {
      const observed = inspectHtml(source, expected, target);
      Object.assign(result, { metadata: observed.metadata, coverage: observed.coverage, failures: observed.failures, risks: observed.risks });
      result.passed = observed.failures.length === 0;
      report.failures.push(...observed.failures.map((message) => ({ url, message })));
      for (const value of observed.resources) addAsset(value, result.finalUrl);
    }
    report.pages.push(result); onProgress(report.pages.length, inventory.pages.length);
  });
  const checked = new Set();
  while ([...candidates].some((url) => !checked.has(url))) {
    await pool([...candidates].filter((url) => !checked.has(url)), concurrency, async (url) => {
      checked.add(url); const { result, source } = await request(url);
      report.assets.push(result);
      if (source !== undefined && /text\/css/i.test(result.headers['content-type'] ?? '')) for (const value of cssResources(source)) addAsset(value, result.finalUrl);
    });
  }
  report.pages.sort((a, b) => a.url.localeCompare(b.url)); report.assets.sort((a, b) => a.url.localeCompare(b.url));
  report.risks = [...new Set(report.risks)];
  report.finishedAt = new Date().toISOString(); report.automatedStatus = report.failures.length ? 'failed' : 'passed';
  return report;
}
