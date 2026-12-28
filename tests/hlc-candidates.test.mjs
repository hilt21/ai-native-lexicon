import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stringify } from 'yaml';
import { compare, findNames, inventory, reviewBatch, runHlc } from '../scripts/hlc.mjs';
import Ajv from 'ajv/dist/2020.js';
import { readCatalog, validateCatalog } from '../src/domain/content/catalog.mjs';
import { candidateInputSchema, validateCandidates } from '../src/domain/content/candidate-input.mjs';

const catalog = await readCatalog();
const { hlcCandidates } = catalog;
const candidate = {
  id: 'HLC-900001', term: 'Fixture name', domains: ['D01'],
  sources: [{ title: 'Fixture edition', locator: 'Section 2' }],
};
const record = data => ({ slug: data.id.toLowerCase(), data });
const check = records => validateCandidates({ ...catalog, hlcCandidates: records });

test('the reviewed handoff identities, domain provenance and primary links survive growth and reorder', () => {
  assert.deepEqual(validateCatalog(catalog).errors, []);
  const imported = hlcCandidates.map(r => r.data).filter(c => c.sources.some(s => s.handoff));
  const rows = imported.map(c => [c.id, c.term, c.sources.find(s => s.handoff).handoff, c.seed, c.lab]);
  // Fingerprint of the ordered identity tuples in the reviewed v0.1 inventory; excludes later additions.
  assert.equal(rows.length, 141);
  assert.equal(createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
    'f53bc95714d0fe585c92f25012e54f696703429f1078a324c9c6dc7a94d91c1b');
  assert.deepEqual(check([record(candidate), ...hlcCandidates].reverse()), []);
  assert.deepEqual(check([...hlcCandidates, record({ ...candidate, draft: { question: 'What changed?' } })]), []);
  assert.match(check(hlcCandidates.slice(1)).join(' '), /missing handoff/i);
  assert.match(check([]).join(' '), /missing handoff/i);
});

test('the shared and portable contracts support incremental authoring without publication flags', async () => {
  const schema = JSON.parse(await readFile('schemas/hlc-candidate.schema.json','utf8'));
  const validate = new Ajv().compile(schema);
  for (const data of [candidate, ...hlcCandidates.map(r => r.data)]) {
    assert.ok(candidateInputSchema.safeParse(data).success);
    assert.ok(validate(data), JSON.stringify(validate.errors));
  }
  for (const patch of [{ id:'S01' }, { term:' ' }, { domains:[] }, { domains:['D01','D01'] },
    { sources:[] }, { sources:[{title:'test'}] }, { draft:{} }, { draft:{ boundary:' ' } },
    { accepted:true }, { reviewed:true }, { evidence_status:'verified' }, { draft: { definition: '' } }]) {
    const bad = { ...candidate, ...patch };
    assert.equal(candidateInputSchema.safeParse(bad).success, false, JSON.stringify(patch));
    assert.equal(validate(bad), false, JSON.stringify(patch));
  }
});

test('broken references, accidental remaps, alias collisions and ambiguous names are rejected', () => {
  for (const patch of [{ domains:['D99'] }, { roles:['R99'] }, { seed:'S01' }, { seed:'S99' },
    { lab:'missing' }, { lab:'hysteresis' }, { sources:[{handoff:'D01'}] },
    { aliases:[' ＨＩＴＳＴＯＰ '] }, { term:'  CoYoTe   Time ' }, { aliases:['fixture name'] },
    { term:'vacuously true' }, { term:'迟滞' }, { sources: [...candidate.sources, ...candidate.sources] },
    { aliases:['one','ONE'] }, { id:hlcCandidates[0].data.id }]) {
    assert.ok(check([...hlcCandidates,record({...candidate,...patch})]).length, JSON.stringify(patch));
  }
  assert.ok(check([...hlcCandidates,{slug:'wrong',data:candidate}]).length);
  const second = { ...candidate, id:'HLC-900002', sense:'another sense' };
  assert.ok(check([...hlcCandidates,record(candidate),record(second)]).length);
  assert.deepEqual(check([...hlcCandidates,record({...candidate,sense:'first'}),record(second)]),[]);
  assert.ok(check([...hlcCandidates,record({...candidate,sense:'Another sense'}),record(second)]).length);
  for (const patch of [{seed:'S02'}, {lab:'hysteresis'}, {domains:['D02']}, {term:'Changed'}]) {
    const records = structuredClone(hlcCandidates);
    Object.assign(records[0].data,patch);
    assert.ok(check(records).length);
  }
});

test('review highlights knowledge matches without changing their acceptance status', () => {
  assert.ok(findNames(catalog, '  Vacuously   True ').matches.some(r => r.id === 'HLC-000062'));
  assert.ok(findNames(catalog, '迟滞').matches.some(r => r.id === 'HLC-000120'));
  assert.deepEqual(findNames(catalog, 'hlc-000120').matches.map(r => r.term), ['Hysteresis']);
  assert.ok(findNames(catalog, 'Planning').knowledge.some(r => r.records.includes('concepts/planning')));
  const report = inventory(catalog);
  const find = id => report.entries.find(e => e.record.id === id);
  assert.equal(find('HLC-000010').seedMapping.concept, 'progressive-disclosure');
  assert.ok(!find('HLC-000010').matchesToReview.includes('concepts/progressive-disclosure'));
  assert.ok(find('HLC-000089').matchesToReview.includes('concepts/planning'));
  assert.ok(find('HLC-000061').matchesToReview.includes('primitives/invariant'));
  assert.equal(find('HLC-000120').record.seed, undefined);
  assert.equal(find('HLC-000120').record.lab, 'hysteresis');
  const edited = structuredClone(report);
  edited.entries.pop();
  edited.entries[0].record.term = 'Reassigned';
  edited.entries[1].record.draft = { ...edited.entries[1].record.draft, question: 'Why?' };
  const result = compare(report, edited);
  assert.deepEqual(result.identityChanges, [report.entries[0].record.id]);
  assert.deepEqual(result.changed, [report.entries[1].record.id]);
  assert.deepEqual(result.changedFields, { [report.entries[1].record.id]: ['draft.question'] });
  assert.deepEqual(result.removed, [report.entries.at(-1).record.id]);
});

test('draft batches separate registration from supporting material and detect changed review inputs', () => {
  const input = structuredClone(catalog);
  input.hlcCandidates.push(record({...candidate,draft:{question:'Which trace?'}}));
  const ids = [candidate.id, 'HLC-000002', 'HLC-000120', 'HLC-000089'];
  const before = reviewBatch(input,ids);
  assert.deepEqual(before.entries.map(e=>e.record.id),ids);
  const [partial,seed,lab,collision] = before.entries;
  assert.deepEqual(partial.missing,['definition','distinction','check','boundary']);
  assert.deepEqual(partial.references,[]);
  assert.equal(seed.seedMapping.kind,'case-only');
  assert.ok(seed.references.includes(input.atlases[0].data.seeds.find(s=>s.id==='S02').sources[0]));
  assert.ok(lab.references.length);
  assert.ok(collision.matchesToReview.includes('concepts/planning'));
  assert.throws(()=>reviewBatch(input,[]),/at least one/);
  assert.throws(()=>reviewBatch(input,[candidate.id,candidate.id]),/Duplicate/);
  assert.throws(()=>reviewBatch(input,['HLC-000000']),/Unknown/);
  input.hlcCandidates[0].data.draft = {question:'Outside the batch'};
  assert.equal(reviewBatch(input,ids).version,before.version);
  input.hlcCandidates.at(-1).data.draft.check = 'Look again';
  const after = reviewBatch(input,ids);
  assert.notEqual(after.version,before.version);
  input.atlases[0].data.seeds.find(s=>s.id==='S02').sources.push('https://example.org/other');
  assert.notEqual(reviewBatch(input,ids).version,after.version);
});

test('review is read-only and explicit add is exclusive, validated and independent of the atlas', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'hlc-intake-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const root = join(dir, 'data');
  await cp(new URL('../src/data/', import.meta.url), root, {recursive:true});
  const before = inventory(catalog);
  const file = join(dir, 'proposal.yaml');
  const target = join(root, 'hlc-candidates', before.nextId.toLowerCase() + '.yaml');
  const propose = patch => writeFile(file, stringify({...candidate, id:undefined, ...patch}));
  const review = () => runHlc(['review',file],root);
  const add = () => runHlc(['add',file],root);
  await propose({});
  const draft = await review();
  assert.equal(draft.written,false);
  assert.equal(draft.record.id,before.nextId);
  await assert.rejects(add);
  await propose({id:before.nextId,domains:['D99']});
  await assert.rejects(add,/unknown domain/);
  await assert.rejects(readFile(target),{code:'ENOENT'});
  await propose({id:before.nextId});
  assert.equal((await add()).written,true);
  await assert.rejects(add,/duplicate ID/);
  const after = await readCatalog(root);
  assert.deepEqual(validateCatalog(after).errors,[]);
  assert.deepEqual(after.atlases, catalog.atlases);
  assert.deepEqual(after.concepts, catalog.concepts);
  const report = inventory(after);
  assert.notEqual(report.version,before.version);
  assert.deepEqual(compare(before,report),{ added:[before.nextId], removed:[], changed:[], changedFields:{}, identityChanges:[] });
});
