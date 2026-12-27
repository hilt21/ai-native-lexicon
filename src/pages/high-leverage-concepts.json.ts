import { getCollection } from 'astro:content';
import { buildHlc } from '../lib/hlc-export.mjs';
import { localePath } from '../lib/routes';

export const prerender = true;

export async function GET() {
  const [atlases, candidates, labs] = await Promise.all([
    getCollection('atlases'), getCollection('hlcCandidates'), getCollection('labs'),
  ]);
  return Response.json(buildHlc({
    atlas: atlases.find(row => row.id === 'atlas')!.data,
    candidates: candidates.map(row => row.data),
    labs: new Map(labs.map(row => [row.id, row.data])),
  }, localePath));
}
