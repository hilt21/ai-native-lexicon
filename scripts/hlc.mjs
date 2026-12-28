import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';
import { readCatalog, validateCatalog } from '../src/domain/content/catalog.mjs';
import { candidateInputSchema, candidateNames, normalizeName, validateCandidates } from '../src/domain/content/candidate-input.mjs';

const defaultRoot = fileURLToPath(new URL('../src/data/', import.meta.url));
const format = 'hlc-review/1';

function knowledgeIndex(catalog) {
  const names = new Map();
  for (const type of ['concepts', 'primitives']) {
    for (const { slug, data } of catalog[type]) {
      for (const label of [data.term, data.zh, ...(data.aliases ?? [])].filter(Boolean)) {
        const key = normalizeName(label);
        if (!names.has(key)) names.set(key, new Set());
        names.get(key).add(type + '/' + slug);
      }
    }
  }
  return names;
}

export function findNames(catalog, query) {
  const key = normalizeName(query);
  if (!key) throw new Error('Enter a name or part of a name');
  const seeds = catalog.atlases.find(a => a.slug === 'atlas').data.seeds;
  const matches = [];
  for (const { data } of catalog.hlcCandidates) {
    const seed = seeds.find(s => s.id === data.seed);
    const lab = catalog.labs.find(l => l.slug === data.lab)?.data;
    const labels = candidateNames(data, seed, lab).filter(label => label.includes(key));
    if (normalizeName(data.id) === key) labels.push(key);
    if (labels.length) matches.push({ id: data.id, term: data.term, sense: data.sense, domains: data.domains, labels });
  }
  const knowledge = [...knowledgeIndex(catalog)].filter(([name]) => name.includes(key))
    .map(([name, records]) => ({ name, records: [...records] }));
  return { matches, knowledge };
}

export function inventory(catalog) {
  const atlas = catalog.atlases.find(a => a.slug === 'atlas').data;
  const names = knowledgeIndex(catalog);
  const entries = catalog.hlcCandidates.map(({ data }) => {
    const seed = atlas.seeds.find(s => s.id === data.seed);
    const lab = catalog.labs.find(l => l.slug === data.lab)?.data;
    const labels = candidateNames(data, seed, lab);
    const matches = new Set(labels.flatMap(label => [...(names.get(label) ?? [])]));
    if (seed?.mapping.kind === 'reuse') matches.delete('concepts/' + seed.mapping.concept);
    return {
      record: data,
      seedMapping: seed?.mapping,
      matchesToReview: [...matches].sort(),
    };
  });
  const last = Math.max(0, ...entries.map(e => Number(e.record.id.slice(4))));
  const count = predicate => entries.filter(e => predicate(e.record)).length;
  const summary = {
    total: entries.length, seeds: count(r => r.seed), labs: count(r => r.lab),
    withoutSeedOrLab: count(r => !r.seed && !r.lab), drafts: count(r => r.draft), guides: count(r => r.guide),
    namesToReview: entries.filter(e => e.matchesToReview.length).length,
  };
  const source = atlas.source;
  const version = createHash('sha256').update(JSON.stringify({ format, source, entries })).digest('hex');
  return { format, version, source, summary, nextId: 'HLC-' + String(last + 1).padStart(6, '0'), entries };
}

// Listing provenance is not evidence for a draft. Only include explicit guide/seed/lab references for inspection.
export function reviewBatch(catalog, ids) {
  if (!ids.length) throw new Error('Select at least one candidate ID');
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate candidate ID in batch');
  const { entries, source } = inventory(catalog);
  const seeds = catalog.atlases.find(a => a.slug === 'atlas').data.seeds;
  const fields = Object.keys(candidateInputSchema.shape.draft.unwrap().shape);
  const selected = ids.map(id => {
    const entry = entries.find(e => e.record.id === id);
    if (!entry) throw new Error('Unknown candidate ID ' + id);
    const { record } = entry;
    const seed = seeds.find(s => s.id === record.seed);
    const lab = catalog.labs.find(l => l.slug === record.lab)?.data;
    const references = [...new Set([...(record.guide?.references ?? []), ...(seed?.sources ?? []), ...(lab?.sources ?? []).map(s => s.url)])];
    return { ...entry, missing: fields.filter(key => !(record.draft ?? record.guide)?.[key]), references };
  });
  const batch = { format: 'hlc-batch/1', source, entries: selected };
  return { ...batch, version: createHash('sha256').update(JSON.stringify(batch)).digest('hex') };
}

function changedKeys(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter(key => !isDeepStrictEqual(before[key], after[key]));
}

export function compare(previous, current) {
  if (previous.format !== format || !Array.isArray(previous.entries)) throw new Error('Expected a prior hlc report');
  const before = new Map(previous.entries.map(e => [e.record.id, e]));
  if (before.size !== previous.entries.length) throw new Error('Duplicate ID in prior report');
  const added = [], changed = [], identityChanges = [];
  const changedFields = {};
  for (const row of current.entries) {
    const { id, term } = row.record;
    const old = before.get(id);
    if (!old) added.push(id);
    else if (old.record.term !== term) identityChanges.push(id);
    else {
      const fields = [
        ...changedKeys(old.record, row.record).filter(key => key !== 'draft'),
        ...changedKeys(old.record.draft ?? {}, row.record.draft ?? {}).map(key => 'draft.' + key),
        ...changedKeys(old, row).filter(key => key !== 'record'),
      ];
      if (fields.length) {
        changed.push(id);
        changedFields[id] = fields.sort();
      }
    }
    before.delete(id);
  }
  return { added, changed, changedFields, identityChanges, removed: [...before.keys()] };
}

// Proposals are local files outside the catalog. Only explicit add may create a new record.
export async function runHlc(args, root = defaultRoot) {
  const [command, file] = args;
  if (command === 'lookup' && (args.length === 2 || args.length === 3)) {
    const { lookup } = await import('./hlc-lookup.mjs');
    const data = await readFile(new URL('../dist/high-leverage-concepts.json', import.meta.url), 'utf8').catch(error => {
      if (error.code === 'ENOENT') throw new Error('Missing dist/high-leverage-concepts.json. Run npm run build before lookup.');
      throw error;
    });
    return lookup(JSON.parse(data), file, args[2]);
  }
  if (command !== 'batch' && !(command === 'report' && args.length === 1) &&
      !(['find', 'review', 'add', 'diff'].includes(command) && args.length === 2)) {
    throw new Error('Use lookup <name-or-id> [resource_version] | report | batch <id> ... | find <name> | diff <previous.json> | review <proposal.yaml> | add <proposal.yaml>');
  }
  const catalog = await readCatalog(root);
  const { errors } = validateCatalog(catalog);
  if (errors.length) throw new Error(errors.join('\n'));
  if (command === 'find') return findNames(catalog, file);
  if (command === 'batch') return reviewBatch(catalog, args.slice(1));
  const report = inventory(catalog);
  if (command === 'report') return report;
  const input = await readFile(file, 'utf8');
  if (command === 'diff') return compare(JSON.parse(input), report);

  const proposal = parse(input);
  const data = candidateInputSchema.parse(command === 'review' && proposal && !Object.hasOwn(proposal, 'id')
    ? { ...proposal, id: report.nextId } : proposal);
  const slug = data.id.toLowerCase();
  const next = { ...catalog, hlcCandidates: [...catalog.hlcCandidates, { slug, data }] };
  const issues = validateCandidates(next);
  if (data.id !== report.nextId) issues.push('Expected next free ID ' + report.nextId + '. Review the proposal again.');
  if (issues.length) throw new Error(issues.join('\n'));
  const result = inventory(next).entries.at(-1);
  if (command === 'add') {
    await writeFile(join(root, 'hlc-candidates', slug + '.yaml'), stringify(data), { flag: 'wx' });
  }
  return { written: command === 'add', ...result };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const result = await runHlc(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    if (result.removed?.length || result.identityChanges?.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
