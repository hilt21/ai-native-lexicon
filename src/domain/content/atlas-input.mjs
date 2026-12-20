import { z } from 'zod';
import { slug, slugReferences, sourceUri, text } from './rules.mjs';

const cluster = z.string().regex(/^C[0-9]{2}$/);
const domain = z.string().regex(/^D[0-9]{2}$/);
const role = z.string().regex(/^R[0-9]{2}$/);
const seed = z.string().regex(/^S[0-9]{2}$/);
/** @template {z.ZodType} T @param {T} item */
const list = item => z.array(item).min(1);
/** @template {z.ZodType} T @param {T} item */
const refs = item => list(item).refine(ids => new Set(ids).size === ids.length, 'Duplicate reference')
  .meta({ uniqueItems: true });

const seedInput = z.strictObject({
  id: seed, original: text, title: text, zh: text, also: refs(text).optional(),
  type: z.enum(['mechanism', 'measure', 'principle', 'property', 'pitfall']),
  mapping: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('reuse'), concept: slug }),
    z.strictObject({ kind: z.literal('proposed'), category: text }),
    z.strictObject({ kind: z.literal('case-only') }),
  ]),
  domains: refs(domain), roles: refs(role), concepts: slugReferences, primitives: slugReferences,
  question: text, distinction: text, check: text, evidence: text,
  sources: refs(sourceUri.refine(url => url.startsWith('https://'))),
});

export const atlasInputSchema = z.strictObject({
  source: text, mapping_source: text,
  clusters: list(z.strictObject({ id: cluster, name: text })),
  domains: list(z.strictObject({ id: domain, cluster, name: text, candidates: refs(text) })),
  priority: z.strictObject({ P0: refs(domain), P1: refs(domain) }),
  roles: list(z.strictObject({ id: role, key: slug, name: text, question: text })),
  seeds: list(seedInput),
  labs: list(z.strictObject({
    lab: slug, seed: seed.optional(), related: z.array(seed),
    from: domain, via: refs(domain).optional(), to: domain, roles: refs(role),
  })),
  paths: list(z.strictObject({ id: slug, question: text, seeds: refs(seed) })),
  trial: z.strictObject({ term: seed, control: seed, prompt: text, specification: text, rubric: text }),
});

// Seed IDs belong to the source list. A lab may instead be an independent extension.
export function validateAtlas({ atlases = [], concepts, primitives, categories, labs = [] }) {
  const errors = [];
  for (const { slug, data } of atlases) {
    const fail = message => errors.push('high-leverage/' + slug + ': ' + message);
    if (slug !== 'atlas') fail('expected atlas.yaml');
    function unique(label, ids) {
      if (ids.length !== new Set(ids).size) fail('duplicate ' + label);
    }
    function refs(owner, kind, ids, records, key = 'id') {
      unique(owner + ' ' + kind, ids);
      for (const id of ids) {
        if (!records.some(record => record[key] === id)) fail(owner + ' unknown ' + kind + ' ' + id);
      }
    }
    for (const kind of ['clusters', 'domains', 'roles', 'seeds', 'paths'])
      unique(kind + ' ID', data[kind].map(row => row.id));
    unique('section anchor', ['questions', 'domains', 'roles', 'seeds', 'trial', ...data.paths.map(path => path.id)]);
    unique('role key', data.roles.map(row => row.key));
    unique('original term', data.seeds.map(row => row.original.toLowerCase()));
    unique('lab', data.labs.map(edge => edge.lab));
    for (const row of data.domains) refs(row.id, 'cluster', [row.cluster], data.clusters);
    refs('priorities', 'domain', [...data.priority.P0, ...data.priority.P1], data.domains);
    for (const row of data.seeds) {
      refs(row.id, 'domain', row.domains, data.domains);
      refs(row.id, 'role', row.roles, data.roles);
      const { mapping } = row;
      if (mapping.kind === 'proposed') refs(row.id, 'category', [mapping.category], categories, 'name');
      const reuse = mapping.kind === 'reuse' ? [mapping.concept] : [];
      refs(row.id, 'concept', [...reuse, ...row.concepts], concepts, 'slug');
      refs(row.id, 'primitive', row.primitives, primitives, 'slug');
    }
    for (const { lab, seed, related, from, via = [], to, roles } of data.labs) {
      refs(lab, 'lab', [lab], labs, 'slug');
      refs(lab, 'domain', [from, ...via, to], data.domains);
      refs(lab, 'role', roles, data.roles);
      refs(lab, 'seed', seed ? [seed, ...related] : related, data.seeds);
    }
    for (const path of data.paths) refs(path.id, 'seed', path.seeds, data.seeds);
    refs('trial', 'seed', [data.trial.term, data.trial.control], data.seeds);
  }
  return errors;
}
