import { translationsLoader } from './lib/translations-loader.mjs';
import { translationInputSchema } from './domain/content/translation-input.mjs';
import { skillMapTranslationInputSchema } from './domain/content/skill-map-translations.mjs';
import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { categories, conceptStatuses } from './domain/content/concept-input.mjs';
import { conceptSchema } from './lib/concept-schema.mjs';
import { yamlContentLoader } from './lib/yaml-content-loader.mjs';
import { speakingCardSchema } from './lib/speaking-card-schema.mjs';
import { primitiveSchema } from './lib/primitive-schema.mjs';
import { skillMapLoader } from './lib/skill-map-loader.mjs';
import { skillMapSchema } from './domain/content/skill-map-input.mjs';

export { categories, conceptStatuses, conceptSchema };

import { labInputSchema } from './domain/content/lab-input.mjs';
import { atlasInputSchema } from './domain/content/atlas-input.mjs';
import { candidateInputSchema } from './domain/content/candidate-input.mjs';
const hlcCandidates = defineCollection({ loader: yamlContentLoader('hlc-candidates'), schema: candidateInputSchema });
const atlases = defineCollection({ loader: yamlContentLoader('high-leverage'), schema: atlasInputSchema });
const labs = defineCollection({ loader: yamlContentLoader('labs'), schema: labInputSchema });
const primitives = defineCollection({
  loader: yamlContentLoader('primitives'),
  schema: primitiveSchema,
});

const concepts = defineCollection({
  loader: yamlContentLoader('concepts'),
  schema: conceptSchema,
});

const docs = defineCollection({ loader: docsLoader(), schema: docsSchema() });

const speakingCards = defineCollection({
  loader: yamlContentLoader('speaking-cards'),
  schema: speakingCardSchema,
});

const skillMaps = defineCollection({ loader: skillMapLoader(), schema: skillMapSchema });
const translations = defineCollection({ loader: translationsLoader(), schema: translationInputSchema });
const skillMapTranslations = defineCollection({ loader: translationsLoader(undefined, 'skillMapTranslations'), schema: skillMapTranslationInputSchema });
export const collections = { atlases, hlcCandidates, labs, concepts, primitives, speakingCards, skillMaps, translations, skillMapTranslations, docs };

export type Category = (typeof categories)[number];
