import { readCatalog, validateCatalog } from '../domain/content/catalog.mjs';
import { watchedCollectionLoader } from './watched-collection-loader.mjs';

/** Both translation collections require the complete CLI publication verdict. */
export function translationsLoader(directory = new URL('../data/', import.meta.url), collection = 'translations') {
  return watchedCollectionLoader({
    name: `${collection}-yaml-loader`,
    directory,
    async readRecords(root) {
      const catalog = await readCatalog(root);
      const { errors } = validateCatalog(catalog);
      if (errors.length) throw new Error(errors.join('\n'));
      return catalog[collection];
    },
  });
}
