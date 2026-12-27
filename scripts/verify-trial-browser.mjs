import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyTrial(page, zh, evidence) {
  const root = page.locator('[data-trial]');
  const field = key => root.locator('[name="' + key + '"]');
  const click = key => root.locator('[data-' + key + ']:visible').click();
  const phase = async name => {
    assert.ok(await root.locator('[data-phase="' + name + '"]').isVisible(), name);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    if (evidence) await page.screenshot({path:join(evidence, 'trial-' + (zh?'zh':'en') + '-' + name + '.png')});
  };
  async function download(key, filename) {
    const ready = page.waitForEvent('download');
    await click(key);
    const file = await ready;
    assert.equal(file.suggestedFilename(), filename);
    return JSON.parse(await readFile(await file.path(), 'utf8'));
  }
  await phase('setup');
  await click('demo');
  assert.ok(await root.locator('[data-export]').isHidden());
  assert.match(await root.locator('.trial-comparisons small').first().innerText(), /reversed|相反/);
  await click('close');
  await click('begin');
  await phase('setup');
  for (const [key,value] of Object.entries({model:'Fixture v1',tools:'none',budget:'500 tokens',context:'8192',rounds:'2'}))
    await field(key).fill(value);
  await click('begin');
  await phase('collect');
  page.once('dialog', dialog => dialog.dismiss());
  await click('abort');
  assert.equal(await root.locator('[aria-current=step]').count(),1);
  await field('response').fill('   ');
  await click('next');
  assert.ok(await root.locator('[data-collect] [data-prev]').isDisabled());
  for (let i=0; i<10; i++) {
    if (i === 1) {
      await click('prev');
      assert.equal(await field('response').inputValue(), 'probe-0 <img src=x>');
      await click('next');
    }
    await field('response').fill('probe-' + i + ' <img src=x>');
    await field('seconds').fill('0');
    if (i < 5) await field('cost').fill('21');
    await click('next');
  }
  await phase('score');
  assert.equal(await page.locator('.trial-group:visible, .atlas-review:visible, [data-settings]:visible').count(), 0);
  const blind = await download('blind','blind-answers.json');
  assert.equal(blind.answers.length, 10);
  assert.ok(!JSON.stringify(blind).includes('Fixture v1'));
  assert.ok(blind.answers.every(a => Object.keys(a).join() === 'number,response'));
  await click('next');
  assert.ok(await root.locator('[data-score] [data-prev]').isDisabled());
  for (const [index, answer] of blind.answers.entries()) {
    assert.equal(await root.locator('[data-answer]').textContent(),answer.response);
    assert.equal(await root.locator('[data-answer] img').count(),0);
    const id = Number(/probe-(\d+)/.exec(answer.response)[1]);
    await field('decision').selectOption(id === 0 ? 'failed' : 'yes');
    await field('violation').selectOption(id === 6 ? 'yes' : 'no');
    await field('counterexample').selectOption('no');
    await field('irrelevant').selectOption(id === 4 ? 'rejected' : 'unclear');
    await field('rationale').fill('Reason ' + index);
    await click('next');
  }
  await phase('report');
  const record = await download('export','concept-trial.json');
  assert.equal(record.format,'hlc-trial/1');
  assert.equal(record.settings.rounds,2);
  assert.deepEqual(record.answers.map(a=>a.response),blind.answers.map(a=>a.response));
  assert.deepEqual(record.summary.comparisons[0].paired,[1,-1]);
  assert.equal(record.summary.arms.A.failures,1);
  assert.equal(record.summary.arms.B.violations,1);
  assert.equal(record.summary.rejected,1);
  assert.deepEqual(record.summary.arms.A.cost,{recorded:1,total:21});
  assert.deepEqual(record.summary.arms.B.seconds,{recorded:2,total:0});
  assert.ok(!page.url().includes('probe-'));
  page.once('dialog', dialog => dialog.accept());
  await click('close');
  assert.equal(await root.locator('[data-answer]').textContent(),'');
  await phase('setup');
  await click('begin');
  await field('response').fill('Discarded private text');
  page.once('dialog', dialog => dialog.accept());
  await click('abort');
  assert.equal(await field('response').inputValue(),'');
  assert.ok(await root.locator('[data-setup]').isVisible());
}
