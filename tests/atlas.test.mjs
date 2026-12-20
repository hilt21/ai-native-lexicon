import assert from 'node:assert/strict';
import test from 'node:test';
import { readCatalog, validateCatalog } from '../src/domain/content/catalog.mjs';
import { atlasInputSchema, validateAtlas } from '../src/domain/content/atlas-input.mjs';
import { resolveCatalog } from '../src/domain/content/localize-catalog.mjs';
import { translationUnits } from '../src/domain/content/translation-units.mjs';
import { readFile } from 'node:fs/promises';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const catalog = await readCatalog();
const atlas = catalog.atlases[0].data;

test('handoff v1.0 preserves identities, priorities, source terms and independent lab context', () => {
  assert.deepEqual(validateCatalog(catalog).errors, []);
  for (const [rows, prefix, count] of [[atlas.seeds,'S',12], [atlas.clusters,'C',10], [atlas.domains,'D',50], [atlas.roles,'R',7]]) {
    assert.deepEqual(rows.map(row => row.id), Array.from({length:count}, (_,i) => prefix + String(i+1).padStart(2,'0')));
  }
  assert.deepEqual(atlas.domains.map(d => d.cluster), [6,5,6,6,7,6,5,4,3,2].flatMap((n,i) => Array(n).fill(atlas.clusters[i].id)));
  assert.equal(atlas.domains.flatMap(d => d.candidates).length, 141);
  assert.deepEqual(atlas.priority, {P0:['D24','D25','D35','D37','D38','D26'],P1:['D18','D12','D04','D01','D05','D42']});
  assert.deepEqual(atlas.roles.map(r => r.key), ['reframe','mechanism','objective','constraint','failure-mode','verification','trade-off']);
  assert.deepEqual(atlas.seeds.map(s => s.original), ['coyote time','hitstop','impact frame','perceived latency','optimistic UI','graceful degradation','progressive disclosure','information scent','liveness','deadlock freedom','linearizability','vacuously true']);
  assert.equal(atlas.seeds[11].title, 'Vacuous Truth');
  assert.equal(atlas.seeds[6].mapping.concept, 'progressive-disclosure');
  assert.deepEqual(atlas.seeds[6].domains, ['D04','D33']);
  assert.equal(atlas.seeds.filter(s => s.mapping.kind === 'proposed').length, 8);
  assert.deepEqual(atlas.seeds[0].domains, ['D01']);
  assert.equal(atlas.labs.find(e => e.lab === 'coyote-time').to,'D02');
  assert.equal(atlas.labs.find(e => e.lab === 'hysteresis').seed, undefined);
  assert.deepEqual(new Set(atlas.paths.flatMap(p => p.seeds)), new Set(atlas.seeds.map(s => s.id)));
});

test('atlas rejects unknown fields, blank cases, repeated and broken references', () => {
  for (const mutate of [
    a => a.seeds[0].check = ' ', a => a.paths[0].seeds = [], a => a.seeds[0].domains.push('D01'),
    a => a.seeds[0].mapping.concept = 'invented', a => a.domains[0].candidates = [],
  ]) {
    const a = structuredClone(atlas);
    mutate(a);
    assert.equal(atlasInputSchema.safeParse(a).success,false);
  }
  for (const mutate of [
    a => a.clusters[0].id = 'C02', a => a.seeds[1].id = 'S01', a => a.roles[1].key = 'reframe',
    a => a.domains[0].cluster = 'C99', a => a.seeds[0].domains = ['D99'], a => a.seeds[0].roles = ['R99'],
    a => a.priority.P0.push('D01'), a => a.labs[0].related.push('S07'), a => a.paths[0].seeds = ['S99'],
    a => a.labs[0].lab = 'missing', a => a.seeds[6].mapping.concept = 'missing',
    a => a.seeds[3].mapping.category = 'missing', a => a.trial.control = a.trial.term,
  ]) {
    const data = structuredClone(atlas);
    mutate(data);
    assert.ok(validateAtlas({...catalog, atlases:[{slug:'atlas',data}]}).length);
  }
});

test('the portable atlas schema accepts the source and rejects malformed IDs', async () => {
  const ajv = new Ajv();
  addFormats(ajv);
  const validate = ajv.compile(JSON.parse(await readFile('schemas/atlas.schema.json','utf8')));
  assert.ok(validate(atlas), JSON.stringify(validate.errors));
  const data = structuredClone(atlas);
  data.roles[0].id = 'unknown';
  assert.equal(validate(data),false);
});

test('Chinese atlas binds translated vectors to their original owners', () => {
  const data = structuredClone(atlas);
  // L2 deliberately removes all overlays before running the unit suite.
  const overlay = {
    kind:'atlas', target_id:'atlas', locale:'zh-CN', schema_version:'1.0.0',
    units:translationUnits('atlas','atlas',data).map(unit => ({
      path:unit.path, source_fingerprint:unit.sourceFingerprint,
      translation:Array.isArray(unit.source) ? unit.source.map((_, i) => '测试' + i) : '测试',
      review_status:'reviewed', reviewed_at:'2026-12-20',
    })),
  };
  const zh = () => resolveCatalog({atlases:[{slug:'atlas',data}]},[overlay],'zh-CN').atlases[0];
  assert.equal(resolveCatalog(catalog, [], 'zh-CN').atlases[0].coreTranslated,false);
  assert.equal(zh().coreTranslated,true);
  assert.equal(zh().data.domains[43].name,'测试43');
  data.seeds.reverse();
  assert.equal(zh().units['seeds.question'].status,'stale');
  assert.equal(zh().data.seeds[0].question,atlas.seeds.at(-1).question);
  assert.equal(zh().coreTranslated,false);
});
