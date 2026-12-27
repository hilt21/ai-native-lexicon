import test from 'node:test';
import assert from 'node:assert/strict';
import { readCatalog, validateCatalog } from '../src/domain/content/catalog.mjs';
import { resolveCatalog } from '../src/domain/content/localize-catalog.mjs';
import { translationUnits } from '../src/domain/content/translation-units.mjs';
import { plan } from '../src/labs/progressive-disclosure.mjs';
import { decide } from '../src/labs/coyote-time.mjs';
import { trace } from '../src/labs/liveness.mjs';
import { audit, probes } from '../src/labs/vacuous-truth.mjs';
import { route } from '../src/labs/hysteresis.mjs';
import { scenarios, readScene, readLocal, challengeQuery } from '../src/domain/content/lab-scenarios.mjs';

test('each counterexample points to a named scene with a matching reviewed exercise', async () => {
  const { labs } = await readCatalog();
  const expected = {
    'progressive-disclosure':'Missing evidence', 'coyote-time':'Revoked access',
    liveness:'Repeated restarts', 'vacuous-truth':'Missing timeout', hysteresis:'Slow recovery',
  };
  assert.deepEqual(labs.map(row=>row.slug).sort(),Object.keys(scenarios).sort());
  for (const { slug, data } of labs) {
    const { keys } = scenarios[slug];
    assert.equal(new Set(keys).size,data.scenes.length);
    assert.equal(data.followups.length,keys.length-1);
    const {index,valid} = readScene(slug,new URLSearchParams(challengeQuery(slug)));
    assert.ok(valid);
    assert.equal(data.scenes[index],expected[slug]);
    for (const [i, key] of keys.entries()) {
      assert.deepEqual(readScene(slug,new URLSearchParams({v:'1',scene:key})),{index:i,valid:true});
    }
  }
});

test('replay rejects version drift, malformed steps, repeated keys and impossible reading orders', () => {
  for (const query of ['v=2&scene=restart','scene=approval','v=1&scene=missing','v=1&scene=approval&scene=restart']) {
    assert.equal(readScene('liveness',new URLSearchParams(query)).valid,false);
  }
  const restore = (params, defaults) => readLocal(new URLSearchParams(params), defaults);
  for (const step of ['-1','6','1.5','','x']) assert.equal(restore({step},{step:4}),null);
  assert.equal(restore({picked:11},{picked:10}),null);
  assert.equal(restore({held:2},{held:0}),null);
  for (const order of ['11','03','abc','1201']) assert.equal(restore({order},{order:'0'}),null);
  for (const order of ['','201','10']) assert.deepEqual(restore({order,ran:'1'},{order:'0',ran:0}),{order,ran:1});
});

test('labs resolve both languages, reject broken links and fall back on changed scenarios', async () => {
  const catalog = await readCatalog();
  const lab = catalog.labs.find((r) => r.slug === 'liveness');
  const empty = resolveCatalog(catalog, [], 'zh-CN').labs;
  assert.ok(empty.every((r) => !r.coreTranslated && r.units.scenes.status === 'missing'));
  // An isolated overlay lets the same regression run in the no-translations L2 fixture.
  const overlay = {
    kind: 'lab',
    target_id: lab.slug,
    schema_version: '1.0.0',
    locale: 'zh-CN',
    units: translationUnits('lab', lab.slug, lab.data).map((u) => ({
      path: u.path,
      translation: Array.isArray(u.source) ? u.source.map((_,i) => ['一','二','三'][i]) : '测试',
      source_fingerprint: u.sourceFingerprint,
      review_status: 'reviewed',
      reviewed_at: '2026-12-20',
    })),
  };
  const zh = () => resolveCatalog(catalog, [overlay], 'zh-CN').labs;
  assert.equal(zh().find((r) => r.id === lab.slug).coreTranslated, true);
  const original = lab.data.check;
  lab.data.check += ' Test edit.';
  const edited = zh().find(r => r.id === lab.slug);
  assert.equal(edited.units.check.status, 'stale');
  assert.equal(edited.data.check, lab.data.check);
  assert.equal(edited.units.principle.status, 'reviewed');
  assert.equal(edited.units.followups.status, 'reviewed');
  lab.data.check = original;
  lab.data.scenes.reverse();
  const revised = zh().find((r) => r.id === lab.slug);
  assert.equal(revised.units.scenes.status, 'stale');
  assert.equal(revised.units.followups.status, 'stale');
  assert.equal(revised.coreTranslated, false);
  assert.deepEqual(revised.data.scenes, lab.data.scenes);
  lab.data.concepts = ['no-such-concept'];
  lab.data.next = lab.slug;
  assert.match(validateCatalog(catalog).errors.join(' '), /missing concepts/);
  assert.match(validateCatalog(catalog).errors.join(' '), /invalid next/);
});
test('reading cost does not authorize a call or establish compatibility', () => {
  assert.deepEqual(
    [[0], [1, 0], [0, 1, 2]].map((p) => plan(p).total),
    [1320, 2520, 4320],
  );
  assert.equal(plan([1, 0]).first, 1);
  assert.equal(plan([1]).status, 'external');
  assert.equal(plan([0], false).status, 'rules');
  assert.equal(plan([0], true, false).status, 'missing');
});
test('a recoverable late press excludes the deadline and loses to invalidation', () => {
  assert.deepEqual(
    [-1, 0, 99, 100, 101].map((v) => decide(v, 100).eligible),
    [false, true, true, false, false],
  );
  assert.equal(decide(0, 0).eligible, false);
  assert.equal(decide(20, 100, 1).opened, 'B');
  for (const event of [2, 3, 4, 5]) {
    assert.equal(decide(19, 100, event).opened, 'A');
    assert.equal(decide(20, 100, event).opened, '—');
  }
});
test('budgets survive restart, cancellation wins ties, uncertain writes are never blindly retried', () => {
  assert.deepEqual(
    trace(0).map((s) => s.value),
    [0, 1, 2, 3, 3, 3],
  );
  assert.equal(trace(0, { keep: false })[5].value, 5);
  assert.equal(trace(1, { reply: 20, deadline: 20 })[5].status, 'cancelled');
  assert.equal(trace(1, { reply: 20 })[5].status, 'done');
  assert.equal(trace(1, { cancel: false })[5].status, 'waiting');
  assert.equal(trace(2, {}, false)[5].value, 2);
  assert.equal(trace(2)[5].status, 'failed');
  assert.equal(trace(2, { known: true })[5].value, 1);
  assert.equal(trace(2, { known: true, effect: false })[5].value, 1);
});
test('coverage, vacuity, timeout, rejection and zero delivery remain distinguishable', () => {
  assert.equal(audit(0).pass, true);
  assert.deepEqual(
    [0, 1, 2, 3].map((f) => audit(f).unique),
    [0, 9, 10, 9],
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((f) => audit(f).outcome),
    ['coverage', 'coverage', 'late', 'coverage'],
  );
  assert.equal(audit(2, 0, 60).outcome, 'pass');
  assert.equal(audit(2, 0, 61).outcome, 'late');
  assert.equal(audit(2, 1).outcome, 'empty');
  assert.equal(audit(2, 2).outcome, 'rejected');
  assert.equal(audit(2, 3).outcome, 'pass');
  assert.ok(audit(2, 3).tasks.every((t) => t.status === 'failed'));
  assert.deepEqual(probes(true, false), [2]);
  assert.deepEqual(probes(false, true), [0, 1, 3]);
});
test('hysteresis preserves state within the band and reverses the trade-off on slow recovery', () => {
  assert.deepEqual(route([70, 80, 70, 60]).states, ['N', 'L', 'L', 'N']);
  for (const [values, expected] of [
    [
      [75, 81, 78, 82, 79, 59],
      [10, 8],
    ],
    [
      [85, 72, 71, 70, 69, 68],
      [5, 8],
    ],
  ]) {
    assert.deepEqual(
      [null, 60].map((lo) => route(values, 80, lo).total),
      expected,
    );
  }
});
