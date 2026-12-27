import assert from 'node:assert/strict';
import { join } from 'node:path';
import { scenarios } from '../src/domain/content/lab-scenarios.mjs';
import { resourceVersion } from '../src/lib/hlc-export.mjs';

async function verifyPublishedExamples(page, origin, zh) {
  const url = new URL(origin + '/high-leverage-concepts.json');
  const response = await page.request.get(url.href);
  assert.ok(response.ok());
  const { content, resource_version, links } = await response.json();
  assert.equal(resourceVersion(content), resource_version);
  const read = id => page.innerText('#lab-' + id);
  for (const lab of content.labs) {
    for (const { id, params, expected, question } of lab.scenes) {
      const href = links[lab.id + '/' + id][zh ? 'zh-CN' : 'en'];
      await page.goto(url.origin + href);
      await page.waitForSelector('[data-lab]:visible');
      assert.equal(await page.locator('head link[rel=alternate][type="application/json"]').getAttribute('href'), url.pathname);
      assert.equal(await read('notice'), '', href);
      assert.equal(await page.locator('[data-scene][aria-pressed=true]').getAttribute('data-scene'),
        String(scenarios[lab.id].keys.indexOf(id)));
      if (!zh) assert.equal(await page.innerText('.lab-question:visible'), question);
      const controls = await page.locator('.lab-desk input, .lab-desk select').evaluateAll(nodes =>
        nodes.map(n => [n.id.slice(4), n.type === 'checkbox' ? String(+n.checked) : n.value]));
      for (const [key, value] of controls) assert.equal(value, String(params[key]), href + ' ' + key);
      switch (lab.id) {
        case 'hysteresis':
          assert.ok((await read('detail')).endsWith((zh ? '单阈值 ' : 'Single ') + expected.single.total +
            (zh ? ' · 双阈值 ' : ' · Dual ') + expected.dual.total), href);
          break;
        case 'liveness':
          assert.ok((await read('result')).endsWith(expected.original.value + ' → ' + expected.revised.value), href);
          break;
        case 'coyote-time':
          assert.equal(await read('late'), expected.opened);
          break;
        case 'progressive-disclosure':
          assert.ok((await read('total')).includes(expected.total.toLocaleString('en-US')));
          assert.match(await read('detail'), expected.status === 'missing' ? /unknown|无法判定/ : /user_id/);
          break;
        case 'vacuous-truth': {
          const labels = { late: zh ? 'T10 超时' : 'T10 late', coverage: zh ? '覆盖失败' : 'Coverage failed' };
          assert.equal(await read('raw'), expected.time_check_passed ? (zh ? '通过' : 'Pass') : labels.late);
          assert.equal(await read('audit'), labels[expected.outcome]);
          assert.ok((await read('count')).includes((zh ? '实查 ' : 'scanned ') + expected.scanned));
          break;
        }
        default: assert.fail('Unverified experiment ' + lab.id);
      }
    }
  }
}

async function verifyReplay(page, base, zh) {
  const prompt = () => page.innerText('.lab-question:visible');
  const readout = async () => [
    await prompt(),
    await page.innerText('.lab-report'),
    await page.locator('.lab-desk input, .lab-desk select').evaluateAll(inputs =>
      inputs.map(input=>input.type === 'checkbox' ? input.checked : input.value)),
  ];
  const reload = async () => {
    const before = await readout();
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-lab]:visible');
    assert.deepEqual(await readout(),before);
  };
  for (const [id, model] of Object.entries(scenarios)) {
    await page.goto(base+'/labs/'+id+'/');
    const seen = new Set();
    for (const [index, key] of model.keys.entries()) {
      await page.click('[data-scene="'+index+'"]');
      const url = new URL(page.url());
      assert.equal(url.searchParams.get('scene'),key);
      assert.equal(url.searchParams.get('v'),'1');
      seen.add(await prompt());
      if (id==='liveness') assert.match(await page.innerText('#lab-result'), (zh ? [/尝试次数/,/等待秒数/,/实际写入次数/] : [/attempts/,/seconds waited/,/writes/])[index]);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(seen.size,3);
    await page.click('#lab-challenge');
    assert.equal(new URL(page.url()).searchParams.get('scene'),model.challenge);
    switch (id) {
      case 'hysteresis':
        assert.match(await page.innerText('#lab-detail'), /5 .*8/);
        await page.locator('#lab-cost').press('ArrowRight');
        await page.locator('#lab-p1').press('ArrowDown');
        await page.click('#lab-prev');
        break;
      case 'liveness':
        await page.click('[data-scene="2"]');
        await page.click('#lab-known');
        await page.click('#lab-prev');
        break;
      case 'coyote-time':
        assert.equal(await page.inputValue('#lab-offset'),'20');
        assert.equal(await page.innerText('#lab-late'),'—');
        await page.click('#lab-hold');
        break;
      case 'progressive-disclosure':
        await page.click('#lab-m2');
        await page.click('#lab-run');
        break;
      case 'vacuous-truth':
        await page.click('#lab-skipIds');
        await page.click('#lab-job8');
        break;
    }
    await reload();
    assert.equal(await page.innerText('#lab-notice'),'');
  }
  await page.goto(base+'/labs/liveness/?v=3&scene=lost-receipt');
  await page.waitForSelector('[data-lab]:visible');
  assert.match(await page.innerText('#lab-notice'),zh ? /版本/ : /version/);
  await page.goto(base+'/labs/hysteresis/?v=1&scene=slow-recovery&hi=60&lo=75');
  await page.waitForSelector('[data-lab]:visible');
  assert.match(await page.innerText('#lab-notice'),zh ? /参数/ : /settings/);
  assert.match(await page.innerText('#lab-detail'), /5 .*8/);
  await page.goto(base+'/labs/liveness/?from=retries&q=private');
  await page.click('[data-scene="2"]');
  await page.click('#lab-known');
  const receipt = page.url();
  assert.equal(new URL(receipt).searchParams.has('q'),false);
  await page.click('[data-scene="1"]');
  await page.goBack();
  assert.equal(page.url(),receipt);
  assert.ok(await page.isChecked('#lab-known'));
  assert.equal(await page.locator('[data-origin]:visible').getAttribute('href'),new URL(base+'/high-leverage-concepts/#retries').pathname+'#retries');
  await page.click('[data-origin]:visible');
  await page.waitForSelector('#retries:target');
}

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
    await verifyReplay(page,base,zh);
    await verifyPublishedExamples(page,origin,zh);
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
