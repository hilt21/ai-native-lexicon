import { z } from 'zod';
import { slug, slugReferences, sourceUri, text } from './rules.mjs';

export const labInputSchema = z.strictObject({
  term: text,
  zh: text,
  order: z.number().int().positive(),
  question: text,
  transfer: text,
  mechanism: text,
  example: text,
  boundary: text,
  scope: text,
  scenes: z.array(text).length(3),
  concepts: slugReferences,
  primitives: slugReferences,
  next: slug.optional(),
  sources: z
    .array(z.strictObject({ label: text, url: sourceUri.refine((url) => url.startsWith('https://')) }))
    .min(1),
});

export function validateLabs({ labs = [], concepts, primitives }) {
  const errors = [],
    orders = new Set();
  const engines = new Set([
    'progressive-disclosure',
    'coyote-time',
    'liveness',
    'vacuous-truth',
    'hysteresis',
  ]);
  for (const { slug, data } of labs) {
    const fail = (message) => errors.push('labs/' + slug + ': ' + message);
    if (!engines.has(slug)) fail('no registered experiment');
    if (orders.has(data.order)) fail('duplicate order');
    orders.add(data.order);
    if (data.next && (slug === data.next || !labs.some((r) => r.slug === data.next)))
      fail('invalid next lab ' + data.next);
    for (const [kind, records] of Object.entries({ concepts, primitives })) {
      for (const id of data[kind])
        if (!records.some((r) => r.slug === id)) fail('missing ' + kind + '/' + id);
    }
  }
  return errors;
}
