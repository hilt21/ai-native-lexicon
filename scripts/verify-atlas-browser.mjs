import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { readCatalog } from '../src/domain/content/catalog.mjs';
import { resolveCatalog } from '../src/domain/content/localize-catalog.mjs';
import { verifyTrial } from './verify-trial-browser.mjs';

export async function verifyAtlas(browser, origin, evidence) {
  const path = '/high-leverage-concepts/';
  const catalog = await readCatalog();
  const candidates = catalog.hlcCandidates.map(entry => entry.data);
  for (const zh of [false, true]) {
    const base = origin + (zh ? '/zh-cn' : '');
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    await page.addInitScript(() => addEventListener('pageshow', event => { window.wasRestored = event.persisted; }));
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.goto(base + '/', {waitUntil:'domcontentloaded'});
      const atlasPath = new URL(base + path).pathname;
      const labsPath = new URL(base + '/labs/').pathname;
      assert.equal(await page.locator(`main a[href="${labsPath}"]`).count(), 0);
      await page.locator(`main a[href="${atlasPath}"]`).click();
      await page.waitForURL(base + path, {waitUntil:'domcontentloaded'});
      const dataPath = new URL(origin + '/high-leverage-concepts.json').pathname;
      assert.equal(await page.locator('head link[rel=alternate][type="application/json"]').getAttribute('href'), dataPath);
      assert.equal(await page.locator('#candidates a[type="application/json"]').getAttribute('href'), dataPath);
      assert.equal(await page.locator(`nav.sidebar a[href="${atlasPath}"]`).count(), 1);
      assert.equal(await page.locator(`nav.sidebar a[href="${labsPath}"]`).count(), 0);
      assert.equal(await page.locator(`.atlas a[href="${labsPath}"]`).count(), 1);
      const link = id => page.locator('.atlas-nav a[href="#' + id + '"]');
      await link('questions').waitFor();
      await page.waitForSelector('.atlas-nav [aria-current]');
      const assertFit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const rows = page.locator('.candidate:visible');
      const allIds = await rows.evaluateAll(entries => entries.map(entry=>entry.id).sort());
      assert.deepEqual(allIds, candidates.map(c=>c.id).sort());
      for (const width of [320,390,1440]) for (const theme of ['light','dark']) {
        await page.setViewportSize({width, height:900});
        await page.emulateMedia({colorScheme:theme});
        await page.waitForSelector('html[data-theme="' + theme + '"]');
        await assertFit();
        const dataLink = await page.locator('#candidates a[type="application/json"]').boundingBox();
        assert.ok(dataLink && dataLink.y + dataLink.height < 840, 'Data link should precede the long result list');
        const contrast = await link('candidates').evaluate(element => {
          const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(v => Number(v) / 255)
            .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
            .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
          const style = getComputedStyle(element);
          const a = luminance(style.color), b = luminance(style.backgroundColor);
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        });
        assert.ok(contrast >= 4.5, 'Selected navigation contrast ' + contrast);
        if (evidence) await page.screenshot({path:join(evidence,'atlas-'+(zh?'zh':'en')+'-'+theme+'-'+width+'.png')});
      }
      const kind = name => page.locator(`.candidate-kinds [value="${name}"]`);
      const query = page.locator('.candidate-fields input');
      const area = page.locator('.candidate-fields [name=area]');
      const role = page.locator('.candidate-fields [name=role]');
      for (const [key, expected] of [['seed', candidates.filter(c=>c.seed)], ['only', candidates.filter(c=>!c.seed && !c.lab && !c.guide)], ['guide', candidates.filter(c=>c.guide)], ['lab', candidates.filter(c=>c.lab)]]) {
        await kind(key).click();
        assert.deepEqual(await rows.evaluateAll(entries=>entries.map(entry=>entry.id).sort()),expected.map(c=>c.id).sort());
      }
      await kind('guide').click();
      const guides = resolveCatalog(catalog, catalog.translations, zh ? 'zh-CN' : 'en').guides;
      for (const { id, units, data, coreTranslated } of guides) {
        if (zh) assert.ok(coreTranslated, 'Missing reviewed guide translation: ' + id);
        const row = page.locator('#' + id.toUpperCase());
        const texts = await row.locator('.candidate-question, .candidate-detail p').evaluateAll(nodes =>
          nodes.map(n => [n.lang, n.textContent.trim()]));
        assert.deepEqual(texts, Object.values(units).map(u => [u.actualLang, u.text]), id);
        assert.deepEqual(await row.locator('a[href^="https:"]').evaluateAll(nodes => nodes.map(n => n.getAttribute('href'))), data.references);
      }
      await query.fill(zh ? 'Redundancy' : '冗余');
      await page.locator('#HLC-000066 > summary').click();
      await page.locator('#HLC-000066 a[href="#HLC-000067"]').click();
      await page.waitForSelector('#HLC-000067:target[open]');
      assert.equal(await query.inputValue(), '');
      await kind('lab').click();
      await area.selectOption('D38');
      await role.selectOption('R07');
      await query.fill(zh?'迟滞':'  ＨＹＳＴＥＲＥＳＩＳ  ');
      const hysteresis = page.locator('#HLC-000120');
      assert.equal(await rows.count(),1);
      assert.equal(await hysteresis.locator('a[href="#S06"]').count(),0);
      await hysteresis.locator(':scope > summary').focus();
      await page.keyboard.press('Enter');
      assert.ok(await hysteresis.locator('.candidate-decision').isVisible());
      assert.ok((await hysteresis.locator('.candidate-decision a').getAttribute('href')).endsWith('?v=1&scene=slow-recovery'));
      await hysteresis.locator('.atlas-return').click();
      await page.waitForSelector('#HLC-000120:target[open]');
      const entryUrl = page.url();
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('#HLC-000120:target[open]');
      assert.equal(await area.inputValue(),'D38');
      assert.equal(await role.inputValue(),'R07');
      assert.equal(await rows.count(),1);
      await hysteresis.locator('.candidate-lab').click();
      await page.waitForSelector('[data-lab]:visible');
      await page.evaluate(() => history.back());
      await page.waitForURL(entryUrl, {waitUntil:'commit'});
      await page.waitForFunction(() => window.wasRestored !== undefined);
      assert.equal(await page.evaluate(() => window.wasRestored),true, 'candidate BFCache return');
      assert.equal(await rows.count(),1);
      const language = page.locator('lexicon-language-select select:visible').first();
      await language.selectOption({label: zh ? 'English' : '简体中文'});
      await page.waitForURL(origin + (zh ? '' : '/zh-cn') + path + new URL(entryUrl).search + '#HLC-000120', {waitUntil:'commit'});
      await page.waitForSelector('#HLC-000120:target[open]');
      assert.equal(new URL(page.url()).search,new URL(entryUrl).search);
      assert.equal(await rows.count(),1);
      await page.goto(entryUrl,{waitUntil:'domcontentloaded'});
      await query.fill('no-such-candidate');
      assert.equal(await rows.count(),0);
      assert.ok(await page.locator('.candidate-empty').isVisible());
      await page.locator('#candidates [data-clear]').click();
      assert.ok(await query.evaluate(input=>input===document.activeElement));
      assert.equal(await rows.count(),candidates.length);
      await query.fill('vacuously true');
      assert.ok(await page.locator('#HLC-000062').isVisible());
      for (const phrase of ['任务一直重试','重试不停','keeps retrying']) {
        await query.fill(phrase);
        assert.deepEqual(await rows.evaluateAll(entries=>entries.map(entry=>entry.dataset.seed).sort()), ['S09','S10','S12']);
        assert.ok(await page.locator('.candidate-problem a[href="#retries"]').isVisible());
      }
      await link('domains').click();
      await page.locator('#D44 a[href="#HLC-000120"]').click();
      await page.waitForSelector('#HLC-000120:target[open]');
      assert.equal(await query.inputValue(),'');
      await link('questions').click();
      await page.waitForSelector('#questions:visible');
      await page.locator('#retries summary').click();
      assert.equal(await page.locator('#retries .atlas-compare:visible').count(),3);
      assert.equal(await page.locator('.retry-receipts span').count(),10);
      assert.match(await page.innerText('.retry-receipts .missing'),/T10/);
      await page.locator('#retries summary').click();
      await page.locator('[data-verdict] [value=accept]').click();
      assert.match(await page.innerText('.retry-evidence'),/9\/10.*7\/10[\s\S]*10\/10.*0\/10/);
      assert.equal(await page.locator('#navigation a[href="#S08"]').count(),1);
      await link('domains').focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('#domains:visible');
      assert.equal(await page.locator('.atlas-domain').count(),50);
      for (const id of ['D04','D33']) assert.equal(await page.locator('#'+id+' a[href="#S07"]').count(),1);
      assert.equal(await page.locator('#D44 a[href$="/labs/hysteresis/"]').count(),1);
      await page.locator('#D04 a[href="#S07"]').click();
      await page.waitForSelector('#S07:visible');
      await page.reload({waitUntil:'domcontentloaded'});
      assert.equal(await page.locator('#S07 a[href$="/concepts/progressive-disclosure/"]').count(),1);
      await page.locator('#S07 a[href$="/labs/progressive-disclosure/"]').click();
      await page.waitForSelector('[data-lab]:visible');
      await page.evaluate(() => history.back());
      await page.waitForURL(base + path + '#S07', {waitUntil:'commit'});
      await page.waitForSelector('#S07:visible');
      for (const id of ['roles','seeds','domains','trial']) {
        await page.setViewportSize({width:320,height:840});
        await link(id).click();
        await page.waitForSelector('#'+id+':visible');
        await assertFit();
      }
      const prompts = await page.locator('.trial-prompt').allTextContents();
      assert.equal(prompts.length,5);
      assert.deepEqual(prompts.map(text => text.includes('Vacuous Truth')), [false,true,false,true,false]);
      assert.ok(prompts[4].includes('Hitstop'));
      assert.ok(prompts[3].includes(prompts[2].slice(prompts[0].length).trim()));
      await page.fill('textarea[name=reason]', 'test <note>');
      await page.locator('.atlas-review form button').click();
      const waiting = page.waitForEvent('download');
      await page.locator('[data-download]').click();
      const download = await waiting;
      assert.equal(download.suggestedFilename(), 'concept-review.json');
      assert.deepEqual(JSON.parse(await readFile(await download.path(), 'utf8')), [
        {item:'S01', decision:'keep', reason:'test <note>', evidence:'', terminology:''},
      ]);
      await page.locator('.atlas-review li button').click();
      assert.ok(await page.locator('[data-download]').isDisabled());
      await verifyTrial(page, zh, evidence);
      await page.goto(base + '/search/?type=seed&q=' + encodeURIComponent(zh ? '任务持续重试' : 'vacuously true'), {waitUntil:'domcontentloaded'});
      const hits = await page.evaluate(async root => {
        const pagefind = await import(root + '/pagefind/pagefind.js');
        const results = await pagefind.search('Hitstop');
        return Promise.all(results.results.map(async result => (await result.data()).url));
      }, origin);
      assert.ok(hits.includes(new URL(base + path).pathname), 'Missing atlas Pagefind result ' + hits);
      const row = page.locator('[data-search-identity="seed:S12"]');
      for (const alias of ['任务一直重试', '重试不停']) {
        await page.locator('#concept-search').fill(alias);
        const ids = await page.locator('[data-search-identity]:visible').evaluateAll(rows => rows.map(r => r.dataset.searchIdentity).sort());
        assert.deepEqual(ids, ['seed:S09','seed:S10','seed:S12']);
        assert.equal(await row.locator('[data-match-context]').getAttribute('lang'), 'zh-CN');
      }
      await row.click();
      await page.waitForSelector('#S12:visible');
      assert.equal(new URL(page.url()).hash, '#S12');
      await page.setViewportSize({width:1440,height:900});
      const select = page.locator('lexicon-language-select select:visible').first();
      await select.selectOption({label: zh ? 'English' : '简体中文'});
      await page.waitForURL(origin + (zh ? '' : '/zh-cn') + path + '#S12', {waitUntil:'commit'});
      await page.waitForSelector('#S12:visible');
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  const plain = await browser.newPage({javaScriptEnabled:false});
  try {
    await plain.goto(origin+path, {waitUntil:'domcontentloaded'});
    assert.equal(await plain.locator('.atlas-seed:visible').count(),12);
    assert.equal(await plain.locator('.atlas section:visible').count(),6);
    assert.equal(await plain.locator('.candidate:visible').count(),candidates.length);
    assert.equal(await plain.locator('.candidate-controls:visible').count(),0);
  } finally { await plain.close(); }
}
