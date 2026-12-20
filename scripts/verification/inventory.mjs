import assert from 'node:assert/strict';
import { validateCatalog } from '../../src/domain/content/catalog.mjs';
import { resolveCatalog } from '../../src/domain/content/localize-catalog.mjs';
import { resolveSkillMaps, relationIdentity } from '../../src/domain/content/skill-map-translations.mjs';
import { skillMapOverview } from '../../src/domain/content/skill-map-overview.mjs';
import { speakingGuideId } from '../../src/domain/content/speaking-guide-id.mjs';

export function createInventory(catalog) {
  const errors = validateCatalog(catalog).errors;
  assert.equal(errors.length, 0, errors.join('\n'));
  const zh = resolveCatalog(catalog, catalog.translations, 'zh-CN');
  const en = resolveCatalog(catalog, catalog.translations, 'en');
  const pages = [];
  const add = (path, eligible = true, extra = {}) => {
    for (const locale of ['en', 'zh-CN']) pages.push({ path: `${locale === 'zh-CN' ? 'zh-cn/' : ''}${path}`, root: path, locale, eligible, ...extra });
  };
  const navigationReady = zh.categories.every((r) => ['label', 'description'].every((key) => r.units[key].status === 'reviewed'));
  const sumCoverage = (records) => records.reduce((sum, record) => {
    for (const key of Object.keys(sum)) sum[key] += record.coverage[key];
    return sum;
  }, { translated: 0, total: 0, missing: 0, draft: 0, stale: 0 });
  add('', navigationReady, { coverage: sumCoverage(zh.categories) });
  add('categories/', navigationReady, { coverage: sumCoverage(zh.categories) });
  const maps = resolveSkillMaps(catalog.skillMaps, catalog.skillMapTranslations ?? [], 'zh-CN');
  const ownerTexts = (map, key, predicate = () => true) => Object.entries(map.localization.owners[key].units).filter(([path]) => predicate(path)).map(([path, unit]) => ({ owner: `${map.id}/${key}/${path}`, ...unit }));
  const taxonomyText = (map, kind, id, field) => {
    const index = map.data.taxonomy[kind].findIndex((r) => r.id === id);
    return ownerTexts(map, `map/${map.id}`, (path) => path === `taxonomy.${kind}.${index}.${field}`);
  };
  const commonMapTexts = (map) => ownerTexts(map, `map/${map.id}`, (path) => ['title', 'scope'].includes(path));
  add('concepts/'); add('search/'); add('skill-maps/', maps.every((m) => m.localization.owners[`map/${m.id}`].coreTranslated), { mapTexts: maps.flatMap((map) => ownerTexts(map, `map/${map.id}`, (path) => /^(title|summary|audience\.)/.test(path))) });
  add('about/');
  if (zh.atlases.length) add('high-leverage-concepts/', zh.atlases[0].coreTranslated, {
    atlas: { en: en.atlases[0], 'zh-CN': zh.atlases[0] }, coverage: zh.atlases[0].coverage,
  });
  add('labs/', zh.labs.every(r => r.coreTranslated));
  for (const lab of zh.labs) add('labs/' + lab.id + '/', lab.coreTranslated, {
    lab: { en: en.labs.find(r => r.id === lab.id), 'zh-CN': lab }, coverage: lab.coverage,
  });
  add('primitives/', zh.layers.every((r) => r.units.label.status === 'reviewed'), { coverage: sumCoverage(zh.layers) });
  add('speaking-card/', zh.speakingCards.every((r) => r.coreTranslated), { guides: zh.speakingCards });
  for (const kind of ['concepts', 'primitives']) {
    const english = new Map(en[kind].map((r) => [r.id, r]));
    for (const record of zh[kind]) add(`${kind}/${record.id}/`, record.coreTranslated, { kind, records: { en: english.get(record.id), 'zh-CN': record }, coverage: record.coverage });
  }
  for (const record of zh.categories) add(`categories/${record.id}/`, record.coreTranslated, { coverage: record.coverage });
  for (const map of maps) {
    const ready = map.localization.owners[`map/${map.id}`].coreTranslated;
    const tasks = [...commonMapTexts(map), ...ownerTexts(map, `map/${map.id}`, (path) => path === 'summary')];
    for (const j of map.data.journeys.filter((j) => j.status === 'active')) tasks.push(...ownerTexts(map, `journey/${j.id}`, (path) => /^(title|summary|outputs\.)/.test(path)));
    for (const item of map.data.taxonomy.layers.length ? map.data.taxonomy.layers : map.data.taxonomy.types) tasks.push(...taxonomyText(map, map.data.taxonomy.layers.length ? 'layers' : 'types', item.id, 'label'));
    add(`skill-maps/${map.id}/`, ready, { mapTexts: tasks });
    const directory = [...commonMapTexts(map), ...map.data.nodes.flatMap((n) => ownerTexts(map, `node/${n.id}`, (path) => ['title', 'summary'].includes(path)))];
    for (const kind of ['types', 'clusters']) for (const item of map.data.taxonomy[kind]) directory.push(...taxonomyText(map, kind, item.id, 'label'));
    add(`skill-maps/${map.id}/nodes/`, ready, { mapTexts: directory });
    const overview = skillMapOverview(map.data), structure = [...commonMapTexts(map)];
    for (const group of [...overview.groups, ...overview.clusters.map((c) => ({ ...c, kind: 'clusters' }))]) {
      if (group.kind) for (const field of ['label', 'description']) structure.push(...taxonomyText(map, group.kind, group.id, field));
      for (const n of group.examples) structure.push(...ownerTexts(map, `node/${n.id}`, (path) => path === 'title'));
    }
    for (const { type, edge, from, to } of overview.relationships) {
      for (const field of ['outgoing_label', 'description']) structure.push(...taxonomyText(map, 'relation_types', type.id, field));
      if (edge.note) structure.push(...ownerTexts(map, `relation/${relationIdentity(edge)}`));
      for (const n of [from, to]) structure.push(...ownerTexts(map, `node/${n.id}`, (path) => path === 'title'));
    }
    add(`skill-maps/${map.id}/overview/`, ready, { mapTexts: structure });
    for (const kind of ['nodes', 'journeys']) for (const item of map.data[kind]) {
      const owner = `${kind === 'nodes' ? 'node' : 'journey'}/${item.id}`;
      const texts = [...commonMapTexts(map), ...ownerTexts(map, owner, (path) => !path.startsWith('tags.'))];
      if (kind === 'nodes') {
        texts.push(...taxonomyText(map, 'types', item.type, 'label'));
        for (const edge of map.data.relations.filter((e) => e.from === item.id || e.to === item.id)) {
          if (edge.note) texts.push(...ownerTexts(map, `relation/${relationIdentity(edge)}`));
          texts.push(...taxonomyText(map, 'relation_types', edge.type, edge.from === item.id ? 'outgoing_label' : 'incoming_label'));
        }
      }
      add(`skill-maps/${map.id}/${kind}/${item.id}/`, ready && map.localization.owners[owner].coreTranslated, { mapTexts: texts });
    }
  }
  for (const card of catalog.speakingCards) {
    const id = speakingGuideId(card.data.number);
    pages.push({ path: `share/speaking-card/${id}/`, root: 'speaking-card/', locale: 'en', share: true, card: card.data, image: `brand/social/${id}-landscape.png` });
  }
  return { pages, coverage: {
    collections: Object.fromEntries(['concepts', 'primitives', 'categories', 'layers', 'speakingCards', 'labs', 'atlases'].map((kind) => [kind, {
      records: zh[kind].length, coreTranslated: zh[kind].filter((r) => r.coreTranslated).length, ...sumCoverage(zh[kind]),
      entries: zh[kind].map((r) => ({ id: r.id, coreTranslated: r.coreTranslated, ...r.coverage, units: Object.fromEntries(Object.entries(r.units).map(([path, u]) => [path, { status: u.status, actualLang: u.actualLang, sourceFingerprint: u.sourceFingerprint }])) })),
    }])),
    skillMaps: maps.map((map) => ({ id: map.id, translationOverlay: 'shared-prose-resolver', coverage: sumCoverage(Object.values(map.localization.owners)),
      annotations: [{ id: map.id, kind: 'map', languages: map.data.text_languages ?? {} }, ...['nodes', 'journeys'].flatMap((kind) => map.data[kind].map((r) => ({ id: r.id, kind, languages: r.text_languages ?? {} })))],
    })),
  } };
}
