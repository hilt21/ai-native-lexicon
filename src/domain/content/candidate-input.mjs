import { z } from 'zod';
import { slug } from './rules.mjs';

const text = z.string().trim().regex(/\S/);
const domain = z.string().regex(/^D[0-9]{2}$/);
const unique = schema => z.array(schema).min(1)
  .refine(values => new Set(values).size === values.length, 'Duplicate value')
  .meta({ uniqueItems: true });
const source = z.union([
  z.strictObject({ handoff: domain }),
  z.strictObject({ title: text, locator: text }),
]);
const prose = z.strictObject({
  question: text, definition: text, distinction: text, check: text, boundary: text,
});
export const guideFields = Object.keys(prose.shape);
const guide = prose.extend({
  zh: text,
  series: slug.optional(),
  references: unique(z.string().regex(/^https:\/\/[^\s]+$/).refine(value => URL.canParse(value))),
});
const draft = prose.partial().refine(value => Object.keys(value).length > 0, 'Omit empty drafts').meta({ minProperties: 1 });

export const candidateInputSchema = z.strictObject({
  id: z.string().regex(/^HLC-(?!000000$)[0-9]{6}$/),
  term: text,
  domains: unique(domain),
  sources: z.array(source).min(1),
  aliases: unique(text).optional(),
  sense: text.optional(),
  seed: z.string().regex(/^S[0-9]{2}$/).optional(),
  lab: slug.optional(),
  roles: unique(z.string().regex(/^R[0-9]{2}$/)).optional(),
  draft: draft.optional(),
  guide: guide.optional(),
});

export const normalizeName = value => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

export const problemAliases = id => id === 'retries' ? ['任务一直重试', '重试不停'] : [];

// Reserve original spellings (e.g. "vacuously true") and known localized labels as well.
export function candidateNames(data, seed, experiment) {
  const names = [data.term, data.guide?.zh, seed?.original, seed?.zh, ...seed?.also ?? [], experiment?.zh].filter(Boolean);
  return [...new Set(names.map(normalizeName)), ...(data.aliases ?? []).map(normalizeName)];
}

// The atlas is the fixed import manifest. New discoveries have their own sources.
export function validateCandidates({ hlcCandidates = [], atlases = [], labs = [] }) {
  const atlas = atlases.find(entry => entry.slug === 'atlas')?.data;
  if (!atlas) return hlcCandidates.length ? ['hlc-candidates: missing high-leverage/atlas'] : [];
  const errors = [];
  const names = new Map();
  const ids = new Set();
  const domains = new Map(atlas.domains.map(row => [row.id, row]));
  const remaining = new Set(atlas.domains.flatMap(d => d.candidates.map(term => d.id + '/' + term)));
  const seeds = new Map(atlas.seeds.map(s => [s.id, s]));
  const experiments = new Map(atlas.labs.map(edge => [edge.lab, edge]));
  const labData = new Map(labs.map(row => [row.slug, row.data]));
  const assigned = new Set();
  for (const { slug, data } of hlcCandidates) {
    const { id, term, sense, seed, lab } = data;
    const fail = message => errors.push('hlc-candidates/' + slug + ': ' + message);
    if (slug !== id.toLowerCase()) fail('filename must match ' + id);
    if (ids.has(id)) fail('duplicate ID ' + id);
    ids.add(id);
    for (const d of data.domains) if (!domains.has(d)) fail('unknown domain ' + d);
    for (const r of data.roles ?? []) if (!atlas.roles.some(row => row.id === r)) fail('unknown role ' + r);
    const seen = new Set();
    for (const item of data.sources) {
      if (item.handoff) {
        const key = item.handoff + '/' + term;
        if (!data.domains.includes(item.handoff) || !remaining.delete(key)) fail('invalid or duplicate handoff ' + key);
      } else {
        const key = JSON.stringify([item.title, item.locator]);
        if (seen.has(key)) fail('duplicate source ' + key);
        seen.add(key);
      }
    }
    for (const key of [seed, lab].filter(Boolean)) {
      if (assigned.has(key)) fail('duplicate primary link ' + key);
      assigned.add(key);
    }
    if (seed && seeds.get(seed)?.title !== term) fail('unknown or mismatched seed ' + seed);
    if (data.guide && seed && data.guide.zh !== seeds.get(seed)?.zh) fail('guide name must match seed ' + seed);
    if (data.guide && lab) fail('use the primary lab for the application guide');
    if (lab && (!experiments.has(lab) || experiments.get(lab).seed !== seed ||
      labData.get(lab)?.term !== term)) fail('unknown or mismatched lab ' + lab);

    // A shared name needs a distinct, explicit sense on every owner, including aliases.
    const meaning = normalizeName(sense ?? '');
    for (const key of candidateNames(data, seeds.get(seed), labData.get(lab))) {
      const owners = names.get(key) ?? new Map();
      const conflict = meaning ? owners.get('') ?? owners.get(meaning) : owners.values().next().value;
      if (conflict) fail('ambiguous name "' + key + '" with ' + conflict);
      owners.set(meaning, id);
      names.set(key, owners);
    }
  }
  for (const key of remaining) errors.push('hlc-candidates: missing handoff ' + key);
  return errors;
}
