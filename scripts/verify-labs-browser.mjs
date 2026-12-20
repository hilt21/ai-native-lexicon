import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyLabs(browser, origin, evidence) {
  for (const zh of [false, true]) {
    const base = origin + (zh ? '/zh-cn' : '');
    const page = await browser.newPage({
      viewport: { width: zh ? 390 : 1440, height: 900 },
      colorScheme: zh ? 'dark' : 'light',
      reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const goto = async (id) => {
      await page.goto(base + '/labs/' + id + '/');
      await page.waitForSelector('[data-lab]:visible');
      assert.equal(await page.locator('.labs details li').count(), 3);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (evidence)
        await page.screenshot({
          path: join(evidence, 'lab-' + id + (zh ? '-zh' : '-en') + '.png'),
          fullPage: true,
        });
    };
    const scene = (n) => page.click('[data-scene="' + n + '"]');
    const read = (id) => page.innerText('#lab-' + id);
    await page.goto(base + '/labs/');
    assert.equal(await page.locator('.lab-index li a').count(), 5);
    await goto('progressive-disclosure');
    await scene(1);
    assert.match(await read('total'), /2,520/);
    await page.click('#lab-all');
    assert.match(await read('total'), /4,320/);
    await scene(2);
    await page.click('#lab-run');
    assert.match(await read('detail'), zh ? /无法判定/ : /unknown/);
    await goto('coyote-time');
    await page.click('#lab-jump2');
    assert.equal(await read('late'), 'A');
    await page.click('#lab-jump3');
    assert.equal(await read('late'), '—');
    await scene(1);
    assert.equal(await read('late'), 'B');
    await scene(2);
    assert.equal(await read('late'), '—');
    await goto('liveness');
    assert.match(await read('result'), /4 → 3/);
    await page.click('#lab-keep');
    assert.match(await read('result'), /4 → 4/);
    await scene(2);
    assert.match(await read('result'), /2 → 1/);
    await goto('vacuous-truth');
    await scene(2);
    await page.selectOption('#lab-ten', '1');
    assert.equal(await read('audit'), zh ? '通过' : 'Pass');
    await page.selectOption('#lab-ten', '2');
    assert.match(await read('audit'), /T10/);
    await page.click('#lab-skipTime');
    assert.match(await read('detail'), zh ? /自检报警/ : /Self-test failed/);
    await goto('hysteresis');
    assert.match(await read('detail'), /10 .*8/);
    await scene(1);
    assert.match(await read('detail'), /5 .*8/);
    await page.click('#lab-flat');
    await page.click('#lab-initial');
    assert.equal(await page.locator('#lab-strips .L').count(), 6);
    await page.goto(base + '/search/?type=lab&q=' + encodeURIComponent(zh ? '漏检' : 'Hysteresis'));
    await page.waitForSelector('[data-search-type="lab"]:visible');
    assert.equal(await page.locator('[data-search]:visible').count(), 1);
    assert.deepEqual(errors, []);
    await page.close();
  }
  const plain = await browser.newPage({ javaScriptEnabled: false });
  await plain.goto(origin + '/labs/hysteresis/');
  assert.match(await plain.innerText('.labs details'), /4 × 2 \+ 2 × 1 = 10/);
  assert.equal(await plain.isVisible('[data-lab]'), false);
  await plain.close();
}
