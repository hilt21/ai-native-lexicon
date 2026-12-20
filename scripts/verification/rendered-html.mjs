import { parse } from 'parse5';

export function walk(node, visit, inheritedLang = '') {
  const attrs = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
  const lang = attrs.lang ?? inheritedLang;
  visit(node, attrs, lang);
  for (const child of node.childNodes ?? []) walk(child, visit, lang);
}
const text = (node) => node.value ?? (node.childNodes ?? []).map(text).join('');
const normal = (value) => String(value).replace(/\s+/g, ' ').trim();
function localizedText(node, inheritedLang) {
  const languages = new Set();
  walk(node, (child, _attrs, lang) => {
    if (child.nodeName === '#text' && normal(child.value)) languages.add(lang);
  }, inheritedLang);
  return { text: normal(text(node)), lang: languages.size === 1 ? [...languages][0] : null };
}

export function inspectHtml(source, expected, target) {
  const document = parse(source), metadata = {}, canonicals = [], alternates = [], resources = [], definitions = [], summaries = [], coverages = [], languageTexts = [];
  let htmlLang;
  walk(document, (node, a, lang) => {
    if (node.tagName === 'html') htmlLang = a.lang;
    if (node.tagName === 'meta') (metadata[a.property ?? a.name] ??= []).push(a.content ?? '');
    if (node.tagName === 'link' && a.rel === 'canonical') canonicals.push(a.href);
    if (node.tagName === 'link' && a.rel === 'alternate' && a.hreflang) alternates.push({ lang: a.hreflang, url: a.href });
    if (node.tagName === 'link' && /^(stylesheet|icon|preload|modulepreload)$/.test(a.rel)) resources.push(a.href);
    if (['img', 'script', 'source'].includes(node.tagName) && a.src) resources.push(a.src);
    if (a.srcset) resources.push(...a.srcset.split(',').map((part) => part.trim().split(/\s+/)[0]));
    if (a.style) resources.push(...cssResources(a.style));
    if (node.tagName === 'style') resources.push(...cssResources(text(node)));
    if ('data-definition-body' in a) definitions.push(localizedText(node, lang));
    if ((a.class ?? '').split(' ').includes('concept-deck')) summaries.push(localizedText(node, lang));
    if ('data-translation-coverage' in a) coverages.push(Object.fromEntries(['translated', 'total', 'missing', 'draft', 'stale'].map((key) => [key, Number(a[`data-${key}`])])));
    if (['p', 'span', 'li', 'div', 'h1', 'h2', 'h3', 'a', 'strong', 'option'].includes(node.tagName)) languageTexts.push(localizedText(node, lang));
  });
  const failures = [], risks = [];
  const check = (condition, message) => { if (!condition) failures.push(message); };
  const url = (path) => new URL(path, target).href;
  const canonical = url(expected.share ? expected.root : `${expected.locale === 'zh-CN' && expected.eligible ? 'zh-cn/' : ''}${expected.root}`);
  check(htmlLang === expected.locale, `html lang: expected ${expected.locale}, received ${htmlLang}`);
  check(canonicals.length === 1 && canonicals[0] === canonical, `canonical: expected ${canonical}, received ${canonicals}`);
  const noindex = (metadata.robots ?? []).some((r) => r.toLowerCase().split(/[\s,]+/).includes('noindex'));
  check(noindex === Boolean(expected.share || (expected.locale === 'zh-CN' && !expected.eligible)), 'robots eligibility differs from expected publication policy');
  if (!expected.share) {
    const wanted = [{ lang: 'en', url: url(expected.root) }, { lang: 'x-default', url: url(expected.root) }];
    if (expected.eligible) wanted.push({ lang: 'zh-CN', url: url(`zh-cn/${expected.root}`) });
    const signature = (items) => items.map((a) => `${a.lang}:${a.url}`).sort().join('\n');
    check(signature(alternates) === signature(wanted), 'hreflang targets differ from resolver eligibility');
  }
  if (expected.locale === 'zh-CN' && expected.coverage) check(coverages.length === 1 && Object.keys(expected.coverage).every((key) => coverages[0][key] === expected.coverage[key]), 'translation coverage counters differ from resolver');
  const application = expected.lab ?? expected.atlas;
  if (application) {
    for (const [path, unit] of Object.entries(application[expected.locale].units)) {
      for (const value of [unit.text].flat()) check(languageTexts.some(item => item.lang === unit.actualLang && item.text === normal(value)), 'application text/language differs for ' + path);
    }
  }
  const record = expected.records?.[expected.locale];
  if (record) {
    check(summaries.length === 1 && summaries[0].text === normal(record.data.summary) && summaries[0].lang === record.units.summary.actualLang, 'summary text/language differs from resolver');
    const wanted = expected.kind === 'concepts' ? [{ text: record.data.definition, textLang: record.units.definition.actualLang }] : record.definitions;
    check(definitions.length === wanted.length && wanted.every((d, i) => definitions[i]?.text === normal(d.text) && definitions[i]?.lang === d.textLang), 'definition text/language differs from resolver');
    for (const [path, unit] of Object.entries(record.units)) {
      if (path.startsWith('definitions.')) continue; // Inline definition names include punctuation; bodies are compared above.
      for (const value of [unit.text].flat()) check(languageTexts.some((item) => item.lang === unit.actualLang && item.text === normal(value)), `missing localized text/language for ${path}`);
    }
  }
  if (expected.locale === 'zh-CN' && expected.mapTexts) for (const unit of expected.mapTexts) check(languageTexts.some((item) => item.lang === unit.actualLang && (item.text === normal(unit.text) || item.text === `— ${normal(unit.text)}`)), `map ${unit.owner} text/language differs from resolver`);
  if (expected.locale === 'zh-CN' && expected.guides) for (const guide of expected.guides) {
    for (const [path, unit] of Object.entries(guide.units)) {
      if (path === 'title') continue; // Resource icon contributes accessible text to the heading.
      for (const value of [unit.text].flat()) check(languageTexts.some((item) => item.text === normal(value) && item.lang === unit.actualLang), `guide ${guide.id}/${path} text/language differs from resolver`);
    }
  }
  const image = url(expected.image ?? 'brand/social/default.png');
  for (const key of ['og:image', 'twitter:image']) check(metadata[key]?.length === 1 && metadata[key][0] === image, `${key}: expected absolute image ${image}`);
  resources.push(...(metadata['og:image'] ?? []), ...(metadata['twitter:image'] ?? []));
  check(metadata['og:url']?.length === 1 && metadata['og:url'][0] === (expected.share ? url(expected.path) : canonical), 'og:url does not match the publication contract');
  check(metadata['og:image:width']?.[0] === '1200' && metadata['og:image:height']?.[0] === '630', 'missing social image dimensions');
  check(metadata['twitter:card']?.[0] === 'summary_large_image', 'missing large Twitter card');
  check(Boolean(metadata['og:title']?.[0] && metadata['og:description']?.[0]), 'missing social title/description');
  if (expected.share) {
    check(metadata['og:title']?.[0] === `${expected.card.title} | AI Native Lexicon` && metadata['og:description']?.[0] === expected.card.coreIdea, 'single-card social content differs from canonical guide');
    risks.push('share canonical targets guide while og:url identifies the card; platform behavior unverified');
  }
  const description = metadata['og:description']?.[0] ?? '';
  if (expected.locale === 'en' && /\p{Script=Han}/u.test(description) || expected.locale === 'zh-CN' && description && !/\p{Script=Han}/u.test(description)) risks.push('social description language differs from route locale (heuristic; editorial review required)');
  return { failures, risks, resources, metadata, canonical: canonicals, coverage: coverages };
}

export function cssResources(source) {
  return [...source.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}
