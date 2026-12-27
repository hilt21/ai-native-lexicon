import { readCategories, categoryRegistry } from '../taxonomy/categories.mjs';
import { readLayers, layerRegistry } from '../taxonomy/layers.mjs';
import { readTranslations } from './read-translations.mjs';
import { validateTranslations } from './validate-translations.mjs';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLabs } from './lab-input.mjs';
import { validateAtlas } from './atlas-input.mjs';
import { validateCandidates } from './candidate-input.mjs';
import { readAtlasInputs, readCandidateInputs, readLabInputs, readConceptInputs, readPrimitiveInputs, readSpeakingCardInputs } from './read-content.mjs';
import { validateConceptReferences, validatePrimitiveReferences, validateSpeakingCardReferences } from './validate-references.mjs';
import { readSkillMaps } from './read-skill-maps.mjs';
import { validateSkillMapSources } from './validate-skill-map-references.mjs';
import { readSkillMapTranslations, validateSkillMapTranslations } from './skill-map-translations.mjs';

// This input boundary returns diagnostic records, not approval to publish a partial catalog.
export async function readCatalog(directory = new URL('../../data/', import.meta.url)) {
  const path = directory instanceof URL ? fileURLToPath(directory) : directory;
  const [concepts, primitives, speakingCards, skillMaps, translations, skillMapTranslations] = await Promise.all([
    readConceptInputs(join(path, 'concepts')),
    readPrimitiveInputs(join(path, 'primitives')),
    readSpeakingCardInputs(join(path, 'speaking-cards')),
    readSkillMaps(join(path, 'skill-maps')),
    readTranslations(join(path, 'translations')),
    readSkillMapTranslations(join(path, 'skill-map-translations')),
  ]);
  // Legacy callers may omit taxonomy; an explicitly supplied registry owns its IDs.
  const hasDirectory = (directory) => {
    try { statSync(directory); return true; }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  };
  const atlases = hasDirectory(join(path, 'high-leverage')) ? await readAtlasInputs(join(path, 'high-leverage')) : { records: [], errors: [] };
  const candidates = hasDirectory(join(path, 'hlc-candidates')) ? await readCandidateInputs(join(path, 'hlc-candidates')) : { records: [], errors: [] };
  const labs = hasDirectory(join(path, 'labs')) ? await readLabInputs(join(path, 'labs')) : { records: [], errors: [] };
  const categories = hasDirectory(join(path, 'taxonomy/categories')) ? readCategories(join(path, 'taxonomy/categories')) : {categories:categoryRegistry,errors:[]};
  const layers = hasDirectory(join(path, 'taxonomy/layers')) ? readLayers(join(path, 'taxonomy/layers')) : {layers:layerRegistry,errors:[]};
  return {
    atlases: atlases.records,
    hlcCandidates: candidates.records,
    labs: labs.records,
    categories: categories.categories,
    layers: layers.layers,
    translations: translations.records,
    skillMapTranslations: skillMapTranslations.records,
    concepts: concepts.records,
    primitives: primitives.records,
    speakingCards: speakingCards.records,
    skillMaps: skillMaps.records,
    errors: [
      ...atlases.errors.map(error => 'high-leverage/' + error),
      ...candidates.errors.map(error => 'hlc-candidates/' + error),
      ...labs.errors.map(error => 'labs/' + error),
      ...translations.errors.map((error) => `translations/${error}`),
      ...skillMapTranslations.errors.map((error) => `skill-map-translations/${error}`),
      ...categories.errors.map((error) => `taxonomy/categories/${error}`),
      ...layers.errors.map((error) => `taxonomy/layers/${error}`),
      ...concepts.errors.map((error) => `concepts/${error}`),
      ...primitives.errors.map((error) => `primitives/${error}`),
      ...speakingCards.errors.map((error) => `speaking-cards/${error}`),
      ...skillMaps.errors.map((error) => `skill-maps/${error}`),
    ],
  };
}

export function validateCatalog(catalog) {
  const concepts = validateConceptReferences(catalog.concepts);
  return {
    categoryCounts: concepts.categoryCounts,
    errors: [
      ...catalog.errors,
      ...validateAtlas(catalog),
      ...validateCandidates(catalog),
      ...validateLabs(catalog),
      ...validateTranslations(catalog.translations ?? [], catalog),
      ...validateSkillMapTranslations(catalog.skillMapTranslations ?? [], catalog.skillMaps ?? []),
      ...validateSkillMapSources(catalog.skillMaps ?? []),
      ...concepts.errors,
      ...validatePrimitiveReferences(catalog.concepts, catalog.primitives),
      ...validateSpeakingCardReferences(catalog.speakingCards.map(({ data }) => data),
        catalog.concepts.map(({ slug }) => slug), catalog.primitives.map(({ slug }) => slug)),
    ],
  };
}

export async function validateConceptDirectory(directory) {
  const result = await readConceptInputs(directory);
  const references = validateConceptReferences(result.records);
  return { ...result, categoryCounts: references.categoryCounts, errors: [...result.errors, ...references.errors] };
}

export async function validatePrimitiveDirectory(directory, concepts) {
  const result = await readPrimitiveInputs(directory);
  return { ...result, errors: [...result.errors, ...validatePrimitiveReferences(concepts, result.records)] };
}
