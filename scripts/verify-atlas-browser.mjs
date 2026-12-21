import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';

export async function verifyAtlas(browser, origin, evidence) {
  const path = '/high-leverage-concepts/';
  for (const zh of [false, true]) {
    const base = origin + (zh ? '/zh-cn' : '');
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.goto(base + '/', {waitUntil:'domcontentloaded'});
      const atlasPath = new URL(base + path).pathname;
      const labsPath = new URL(base + '/labs/').pathname;
      assert.equal(await page.locator(`main a[href="${labsPath}"]`).count(), 0);
      await page.locator(`main a[href="${atlasPath}"]`).click();
      await page.waitForURL(base + path, {waitUntil:'domcontentloaded'});
      assert.equal(await page.locator(`nav.sidebar a[href="${atlasPath}"]`).count(), 1);
      assert.equal(await page.locator(`nav.sidebar a[href="${labsPath}"]`).count(), 0);
      assert.equal(await page.locator(`.atlas a[href="${labsPath}"]`).count(), 1);
      const link = id => page.locator('.atlas-nav a[href="#' + id + '"]');
      await link('questions').waitFor();
      await page.waitForSelector('.atlas-nav [aria-current]');
      const assertFit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const width of [390,1440]) for (const theme of ['light','dark']) {
        await page.setViewportSize({width, height:900});
        await page.emulateMedia({colorScheme:theme});
        await page.waitForSelector('html[data-theme="' + theme + '"]');
        await assertFit();
        const contrast = await link('questions').evaluate(element => {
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
      await page.locator('#retries summary').click();
      assert.equal(await page.locator('#retries .atlas-compare:visible').count(),3);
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
      await page.goto(base + '/search/?type=seed&q=' + encodeURIComponent(zh ? '任务持续重试' : 'vacuously true'), {waitUntil:'domcontentloaded'});
      const hits = await page.evaluate(async root => {
        const pagefind = await import(root + '/pagefind/pagefind.js');
        const results = await pagefind.search('Hitstop');
        return Promise.all(results.results.map(async result => (await result.data()).url));
      }, origin);
      assert.ok(hits.includes(new URL(base + path).pathname), 'Missing atlas Pagefind result ' + hits);
      const row = page.locator('[data-search-identity="seed:S12"]');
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
    assert.equal(await plain.locator('.atlas section:visible').count(),5);
  } finally { await plain.close(); }
}
