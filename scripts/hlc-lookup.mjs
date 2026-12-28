import { normalizeName } from '../src/domain/content/candidate-input.mjs';
import { version } from '../src/domain/content/lab-scenarios.mjs';
import { resourceVersion, schemaVersion } from '../src/lib/hlc-export.mjs';

// Exact matches only. Never promote a related seed, a name collision or a trial control.
export function lookup({ content, resource_version, links }, query, expectedVersion) {
  if (content.kind !== 'high-leverage-concepts' || content.schema_version !== schemaVersion ||
      content.model_version !== version) throw new Error('Unsupported resource schema or model version');
  if (resourceVersion(content) !== resource_version || (expectedVersion && resource_version !== expectedVersion)) {
    throw new Error('Resource version mismatch. Do not reuse this result.');
  }
  const key = normalizeName(query);
  if (!key) throw new Error('Enter a problem, name or ID');
  const matches = values => values.some(value => value && normalizeName(value) === key);
  const problems = content.problems.filter(p => matches([p.id, p.question, ...p.aliases]));
  const seedIds = new Set(problems.flatMap(p => p.seeds));
  const seeds = content.seeds.filter(s => seedIds.has(s.id) || matches([
    s.id, s.original, s.title, s.zh, s.question, ...s.also ?? [],
  ]));
  const matchedLabs = content.labs.filter(lab => matches([lab.id, lab.term, lab.zh]) ||
    lab.scenes.some(scene => matches([scene.question, lab.id + '/' + scene.id])));
  const candidates = content.candidates.filter(c => matches([c.id, c.term, c.guide?.zh, c.guide?.question, ...c.aliases ?? []]) ||
    seeds.some(s => s.id === c.seed) || matchedLabs.some(l => l.id === c.lab));
  const selected = content.seeds.filter(s => seeds.includes(s) || candidates.some(c => c.seed === s.id));
  const labs = content.labs.filter(l => matchedLabs.includes(l) || candidates.some(c => c.lab === l.id) ||
    selected.some(s => s.id === l.relation.seed));
  const targets = [...problems, ...candidates, ...selected].map(row => row.id);
  for (const row of [...selected, ...labs]) {
    for (const kind of ['concepts', 'primitives']) targets.push(...row[kind].map(slug => kind + '/' + slug));
    if (row.mapping?.kind === 'reuse') targets.push('concepts/' + row.mapping.concept);
  }
  for (const lab of labs) targets.push(...lab.scenes.map(scene => lab.id + '/' + scene.id));
  return {
    resource_version, schema_version: content.schema_version, model_version: content.model_version,
    source: content.source, mapping_source: content.mapping_source, scope: content.scope,
    result: problems.length || selected.length || labs.length || candidates.some(c => c.guide) ? 'checks_only' : candidates.length ? 'listed_only' : 'no_match',
    problems, candidates, seeds: selected, labs,
    links: Object.fromEntries(targets.map(id => [id, links[id]])),
  };
}
