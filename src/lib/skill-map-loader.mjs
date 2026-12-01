import { readSkillMaps } from '../domain/content/read-skill-maps.mjs';
import { validateSkillMapSources } from '../domain/content/validate-skill-map-references.mjs';
import { watchedCollectionLoader } from './watched-collection-loader.mjs';

export function skillMapLoader(directory = new URL('../data/skill-maps/', import.meta.url)) {
  return watchedCollectionLoader({
    name: 'skill-maps-yaml-loader',
    directory,
    async readRecords(root) {
      const result = await readSkillMaps(root);
      const errors = [...result.errors, ...validateSkillMapSources(result.records)];
      if (errors.length) throw new Error(errors.join('\n'));
      return result.records;
    },
  });
}
