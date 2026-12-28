import assert from 'node:assert/strict';
import test from 'node:test';
import { readCatalog, validateCatalog } from '../src/domain/content/catalog.mjs';
import { buildHlc, resourceVersion } from '../src/lib/hlc-export.mjs';
import { translationUnits } from '../src/domain/content/translation-units.mjs';
import { resolveCatalog } from '../src/domain/content/localize-catalog.mjs';
import { guideFields, candidateInputSchema } from '../src/domain/content/candidate-input.mjs';
import { lookup } from '../scripts/hlc-lookup.mjs';

const catalog = await readCatalog();
assert.deepEqual(validateCatalog(catalog).errors, []);
const input = {
  atlas: catalog.atlases[0].data,
  candidates: catalog.hlcCandidates.map(row => row.data),
  labs: new Map(catalog.labs.map(row => [row.slug, row.data])),
};
const publish = (data, base = '') => JSON.parse(JSON.stringify(buildHlc(data,
  (path, locale) => base + (locale === 'en' ? '' : '/zh-cn') + path)));
const resource = publish(input);
const { content, resource_version } = resource;

test('HLC content version follows public data, independent of base, file order and private drafts', () => {
  const changed = structuredClone(input);
  changed.candidates.reverse();
  changed.candidates[0].draft = { question: 'never publish' };
  const underBase = publish(changed, '/test');
  assert.deepEqual(underBase.content, content);
  assert.equal(underBase.resource_version, resource_version);
  assert.equal(resourceVersion(content), resource_version);
  assert.equal(underBase.links.S09['zh-CN'], '/test/zh-cn/high-leverage-concepts/#S09');
  changed.candidates[0].aliases = ['additional public alias'];
  assert.notEqual(publish(changed).resource_version, resource_version);
  const updated = structuredClone(input);
  updated.labs.get('hysteresis').scope += ' Additional scope.';
  assert.notEqual(publish(updated).resource_version, resource_version);
});

test('published guides expose checks by ID, question and Chinese name without promoting private revisions', () => {
  const guides = input.candidates.filter(row => row.guide);
  assert.ok(guides.some(row => !row.seed && !row.lab));
  for (const row of guides) {
    const { guide } = row;
    for (const query of [row.id, guide.zh, guide.question]) {
      const result = lookup(resource, query);
      assert.equal(result.result, 'checks_only');
      assert.deepEqual(result.candidates.find(c => c.id === row.id)?.guide, guide);
      assert.equal(result.scope.evidence_verification, null);
    }
    assert.ok(!candidateInputSchema.safeParse({ ...row, guide: { ...guide, boundary: '' } }).success);
    assert.ok(!candidateInputSchema.safeParse({ ...row, guide: { ...guide, references: ['javascript:alert(1)'] } }).success);
  }
  const revision = structuredClone(input);
  const row = revision.candidates.find(c => c.guide);
  row.draft = { question: 'Private revision' };
  assert.equal(publish(revision).resource_version, resource_version);
  row.guide.question = 'Published revision';
  assert.notEqual(publish(revision).resource_version, resource_version);
});

test('guide translations use the shared resolver and fall back independently on source changes', () => {
  const data = structuredClone(catalog);
  const owner = data.hlcCandidates.find(row => row.data.guide);
  const overlay = {
    schema_version: '1.0.0', locale: 'zh-CN', kind: 'hlc-guide', target_id: owner.slug,
    units: translationUnits('hlc-guide', owner.slug, owner.data.guide).map(unit => ({
      path: unit.path, translation: '测试译文', source_fingerprint: unit.sourceFingerprint,
      review_status: 'reviewed', reviewed_at: '2026-12-28',
    })),
  };
  const resolve = overlays => resolveCatalog(data, overlays, 'zh-CN').guides;
  const guides = resolve([]);
  assert.equal(guides.length, data.hlcCandidates.filter(row => row.data.guide).length);
  for (const guide of guides) {
    assert.deepEqual(Object.keys(guide.units), guideFields);
    assert.equal(guide.coverage.missing, guideFields.length);
    assert.deepEqual(guide.data, guide.canonical);
  }
  assert.ok(resolve([overlay]).find(g => g.id === owner.slug).coreTranslated);
  owner.data.guide.check = 'Changed check';
  const changed = resolve([overlay]).find(g => g.id === owner.slug);
  assert.equal(changed.units.check.status, 'stale');
  assert.equal(changed.data.check, 'Changed check');
  assert.equal(changed.units.boundary.actualLang, 'zh-CN');
});

test('retry discovery returns checks and scoped references, excluding unrelated controls', () => {
  const result = lookup(resource, '任务一直重试', resource_version);
  assert.equal(result.result, 'checks_only');
  assert.deepEqual(result.problems.map(p => p.id), ['retries']);
  assert.deepEqual(result.seeds.map(s => s.id), ['S09','S10','S12']);
  assert.ok(result.seeds.every(s => s.check && s.distinction && s.evidence && s.sources.length));
  assert.equal(result.seeds.find(s => s.id === 'S09').mapping.kind, 'proposed');
  assert.equal(result.links['concepts/retry'].en, '/concepts/retry/');
  assert.equal(result.scope.evidence_verification, null);
  assert.equal(result.links.S02, undefined);
  assert.equal(lookup(resource, 'Hitstop').labs.length, 0);
  assert.equal(lookup(resource, 'S07').seeds[0].mapping.kind, 'reuse');
  assert.equal(lookup(resource, 'Planning').result, 'listed_only');
  assert.equal(lookup(resource, 'Planning').links['concepts/planning'], undefined);
  assert.equal(lookup(resource, 'no-such-term').result, 'no_match');
  assert.throws(() => lookup(resource, '   '), /Enter/);
});

test('every published lab question and replay ID leads back to the owning experiment', () => {
  for (const lab of content.labs) for (const scene of lab.scenes) {
    const id = lab.id + '/' + scene.id;
    for (const query of [scene.question, id]) {
      const result = lookup(resource, query);
      assert.equal(result.result, 'checks_only', query);
      assert.deepEqual(result.labs.map(l => l.id), [lab.id]);
      assert.deepEqual(result.links[id], resource.links[id]);
    }
  }
});

test('Hysteresis is an independent extension and lower switching frequency can cost more', () => {
  const result = lookup(resource, '迟滞');
  assert.deepEqual(result.seeds, []);
  const [lab] = result.labs;
  assert.equal(lab.relation.seed, undefined);
  assert.deepEqual(lab.relation.related, ['S06']);
  assert.deepEqual(lab.scenes.map(s => [s.expected.single.total, s.expected.dual.total]), [[10,8],[5,8],[15,15]]);
  const { single, dual } = lab.scenes.find(s => s.id === lab.challenge).expected;
  assert.ok(dual.switches < single.switches && dual.intervals > single.intervals && dual.total > single.total);
  assert.deepEqual(lookup(resource, 'hlc-000120'), result);
});

test('scenes specify unique replay links and separate missing evidence, time and delivery', () => {
  for (const lab of content.labs) {
    assert.ok(lab.scenes.some(s => s.id === lab.challenge));
    assert.equal(new Set(lab.scenes.map(s => s.id)).size, 3);
    for (const scene of lab.scenes) {
      const url = new URL(resource.links[lab.id + '/' + scene.id].en, 'https://example.org');
      assert.equal(url.searchParams.get('scene'), scene.id);
      assert.equal(url.searchParams.get('v'), content.model_version);
      for (const [k, v] of Object.entries(scene.params)) assert.equal(url.searchParams.get(k), String(v));
    }
  }
  const get = id => content.labs.find(l => l.id === id).scenes.map(s => s.expected);
  const [empty, missing, full] = get('vacuous-truth');
  assert.equal(empty.scanned, 0);
  assert.ok(empty.time_check_passed && missing.time_check_passed);
  assert.deepEqual(missing.missing, ['T10']);
  assert.equal(missing.outcome, 'coverage');
  assert.deepEqual([full.admitted, full.on_time, full.delivered], [10, 9, 7]);
  assert.equal(get('coyote-time')[2].opened, '—');
  assert.equal(get('progressive-disclosure')[2].status, 'missing');
  assert.equal(get('liveness')[0].revised.status, 'failed');
  assert.equal(get('liveness')[2].revised.value, 1);
});

test('incompatible or modified snapshots cannot silently stand in for a requested version', () => {
  assert.throws(() => lookup(resource, 'retries', 'old'), /mismatch/);
  const changed = structuredClone(resource);
  changed.content.labs[0].scenes[0].params = {};
  assert.throws(() => lookup(changed, 'retries'), /mismatch/);
  for (const field of ['schema_version', 'model_version']) {
    const altered = { ...content, [field]: 'future' };
    assert.throws(() => lookup({ content: altered, resource_version: resourceVersion(altered) }, 'S09'), /Unsupported/);
  }
});
