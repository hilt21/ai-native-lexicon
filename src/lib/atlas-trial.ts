import { blindSheet, groups, passed, shuffle, summarize } from './trial-results.mjs';

type Score = { decision: string; violation: string; counterexample: string; irrelevant: string; rationale: string };
type Run = {
  group: string; round: number; response: string; cost: number | null; seconds: number | null; score?: Score;
};
type Settings = { model: string; tools: string; context: number; budget: string; unit: string; rounds: number };

export function downloadJson(name: string, data: unknown) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:'application/json'}));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Score fixtures exercise both a reversal and a hard constraint. Never export as observations.
function sample(): Run[] {
  return ['01110','10101'].flatMap((values, i) => groups.map((group, j) => ({
    group, round: i + 1, response: '', seconds: null, cost: null,
    score: {
      decision: values[j] === '1' || (i === 1 && group === 'D') ? 'yes' : 'no',
      counterexample: ['C','D'].includes(group) ? 'yes' : 'no',
      violation: i === 1 && group === 'D' ? 'yes' : 'no',
      irrelevant: group === 'N' && i === 1 ? 'rejected' : 'unclear', rationale: 'fixture',
    },
  })));
}

export function startTrial(root: HTMLElement, cn: boolean) {
  const t = (en: string, zh: string) => cn ? zh : en;
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const setup = el<HTMLFormElement>('[data-setup]');
  const collect = el<HTMLFormElement>('[data-collect]');
  const score = el<HTMLFormElement>('[data-score]');
  const review = document.querySelector<HTMLElement>('.atlas-review')!;
  const steps = el('.trial-steps');
  const prompts: Record<string,string> = {};
  const labels: Record<string,string> = {};
  const rubric = el('[data-rubric]').textContent!;
  let settings: Settings;
  let runs: Run[] = [];
  let cursor = 0;
  let example = false;

  async function copy(button: HTMLElement, value: string) {
    const status = button.nextElementSibling!;
    try {
      await navigator.clipboard.writeText(value);
      status.textContent = t('Copied','已复制');
    } catch {
      status.textContent = t('Select the prompt to copy manually.','请手动选择题面复制');
    }
  }
  for (const row of root.querySelectorAll<HTMLElement>('[data-arm]')) {
    const button = row.querySelector<HTMLButtonElement>('[data-copy]')!;
    const prompt = Array.from(row.querySelectorAll('.trial-prompt p'), p => p.textContent!.trim()).join('\n\n');
    prompts[row.dataset.arm!] = prompt;
    labels[row.dataset.arm!] = row.querySelector('summary')!.textContent!.trim();
    button.hidden = false;
    button.onclick = () => copy(button, prompt);
  }
  const currentCopy = el('[data-copy-current]');
  currentCopy.onclick = () => copy(currentCopy, prompts[runs[cursor].group]);

  function show(phase: string, focus: HTMLElement) {
    root.querySelectorAll<HTMLElement>('[data-phase]').forEach((panel, i) => {
      panel.hidden = panel.dataset.phase !== phase;
      if (panel.hidden) steps.children[i].removeAttribute('aria-current');
      else steps.children[i].setAttribute('aria-current','step');
    });
    review.hidden = phase !== 'setup';
    el('[data-abort]').hidden = phase !== 'score' && phase !== 'collect';
    focus.focus({preventScroll:true});
    root.scrollIntoView({block:'start'});
  }

  const field = (form: HTMLFormElement, name: string) => form.elements.namedItem(name) as HTMLInputElement;
  function updateStart() {
    const count = field(setup,'rounds');
    el('[data-begin]').textContent = t('Start collection','开始录入') +
      (count.validity.valid ? ' · ' + count.valueAsNumber * groups.length + t(' answers',' 份回答') : '') + ' →';
  }
  setup.oninput = updateStart;
  for (const input of root.querySelectorAll('textarea')) input.oninput = () => input.setCustomValidity('');
  const requiredText = (input: HTMLInputElement) => {
    if (input.value.trim()) return true;
    input.setCustomValidity(t('Enter text.','请填写有效内容。'));
    return input.reportValidity();
  };
  const warnOnExit = (event: BeforeUnloadEvent) => event.preventDefault();
  setup.onsubmit = event => {
    event.preventDefault();
    const get = (name: string) => field(setup,name).value.trim();
    settings = { model: get('model'), tools: get('tools'), context: Number(get('context')),
      budget: get('budget'), unit: get('unit'), rounds: Number(get('rounds')) };
    runs = Array.from({length: settings.rounds}, (_, i) => groups.map(group => ({
      group, round: i + 1, response: '', seconds: null, cost: null,
    }))).flat();
    window.addEventListener('beforeunload', warnOnExit);
    el('[data-settings]').textContent = [settings.model, settings.tools, settings.context + ' tokens', settings.budget].join(' · ');
    el('[data-unit]').textContent = '(' + settings.unit + ')';
    cursor = 0;
    renderRun();
  };

  function renderRun() {
    const run = runs[cursor];
    const heading = el('[data-position]');
    heading.textContent = t('Round ','第 ') + run.round + ' / ' + settings.rounds + t(' · Group ',' 轮 · ') + run.group +
      ' · ' + (cursor + 1) + ' / ' + runs.length;
    el('[data-question]').textContent = prompts[run.group];
    currentCopy.nextElementSibling!.textContent = '';
    for (const key of ['response','cost','seconds'] as const) {
      field(collect,key).value = String(run[key] ?? '');
      field(collect,key).setCustomValidity('');
    }
    collect.querySelector<HTMLButtonElement>('[data-prev]')!.disabled = cursor === 0;
    collect.querySelector('[data-next]')!.textContent = cursor === runs.length - 1
      ? t('Shuffle and lock →','锁定并打乱 →') : t('Next answer →','下一份 →');
    show('collect', heading);
  }
  function saveRun() {
    const run = runs[cursor];
    run.response = field(collect,'response').value;
    for (const key of ['cost','seconds'] as const) {
      const input = field(collect,key);
      run[key] = input.value === '' ? null : input.valueAsNumber;
    }
  }
  el('[data-collect] [data-prev]').onclick = () => {
    saveRun();
    cursor--;
    renderRun();
  };
  collect.onsubmit = event => {
    event.preventDefault();
    if (!requiredText(field(collect,'response'))) return;
    saveRun();
    if (++cursor < runs.length) return renderRun();
    runs = shuffle(runs);
    collect.reset();
    cursor = 0;
    renderScore();
  };

  function renderScore() {
    const run = runs[cursor];
    const heading = el('[data-number]');
    heading.textContent = t('Answer ','答卷 ') + (cursor + 1) + ' / ' + runs.length;
    el('[data-answer]').textContent = run.response;
    score.reset();
    field(score,'rationale').setCustomValidity('');
    for (const [key, value] of Object.entries(run.score ?? {})) field(score,key).value = value;
    score.querySelector<HTMLButtonElement>('[data-prev]')!.disabled = cursor === 0;
    score.querySelector('[data-next]')!.textContent = cursor === runs.length - 1
      ? t('Reveal results →','完成评分并揭盲 →') : t('Next score →','下一份 →');
    show('score', heading);
  }
  function saveScore() {
    const get = (key: string) => field(score,key).value;
    runs[cursor].score = { decision: get('decision'), counterexample: get('counterexample'),
      violation: get('violation'), irrelevant: get('irrelevant'), rationale: get('rationale') };
  }
  el('[data-score] [data-prev]').onclick = () => {
    saveScore();
    cursor--;
    renderScore();
  };
  el('[data-blind]').onclick = () => downloadJson('blind-answers.json', { question: prompts.A, rubric, answers: blindSheet(runs) });
  score.onsubmit = event => {
    event.preventDefault();
    if (!requiredText(field(score,'rationale'))) return;
    saveScore();
    if (++cursor < runs.length) return renderScore();
    report(runs);
  };

  function report(rows: Run[]) {
    const summary = summarize(rows);
    const heading = el('[data-report-title]');
    heading.textContent = example ? t('Example only · simulated scores','示例报告 · 模拟评分') :
      t('Results for this batch','本批次结果');
    el('[data-report-meta]').textContent = (example ? t('Illustration only','仅演示计算方法') : settings.model) +
      ' · ' + summary.rounds + t(' rounds · ',' 轮 · ') + rows.length + t(' answers',' 份回答');
    summary.comparisons.forEach(({delta, paired}, i) => {
      const tile = el('.trial-comparisons').children[i];
      tile.querySelector('strong')!.textContent = (delta > 0 ? '+' : '') + Number((delta * 100).toFixed(1));
      tile.querySelector('small')!.textContent = paired.includes(1) && paired.includes(-1)
        ? t('Direction reversed across rounds','不同轮次方向相反') : t('Paired rounds: ','配对轮数 ') + paired.length;
    });
    const arms = el('.trial-arms');
    arms.replaceChildren();
    const measure = (m: { recorded: number; total: number | null }) =>
      m.recorded ? Number(m.total!.toFixed(6)) + ' (' + m.recorded + '/' + summary.rounds + ')' : '—';
    for (const id of groups) {
      const arm = summary.arms[id];
      const row = document.createElement('div');
      const title = document.createElement('b');
      title.textContent = labels[id] + ' · ' + t('Passed ','通过 ') + arm.passed + '/' + arm.total;
      const detail = document.createElement('span');
      detail.textContent = [t('Counterexamples ','反例 ') + arm.counterexamples, t('Violations ','违规 ') + arm.violations,
        t('Failed runs ','运行失败 ') + arm.failures].join(' · ');
      const cost = document.createElement('small');
      cost.textContent = [t('Prompt characters ','题面字符 ') + [...prompts[id]].length,
        t('Supervision (s) ','监督秒数 ') + measure(arm.seconds),
        t('Cost ','成本 ') + (example ? '' : settings.unit + ' ') + measure(arm.cost)].join(' · ');
      row.append(title, detail, cost);
      arms.append(row);
    }
    el('[data-control-result]').textContent = t('N · Explicitly rejected the irrelevant term ','N · 明确拒绝套用无关术语 ') +
      summary.rejected + '/' + summary.rounds + t('. Costs and times show totals (recorded/runs). A dash means unmeasured.',
        '。时间与成本显示合计（有记录的份数 / 总份数），横线代表未测量。');
    const list = el('[data-records] ol');
    list.replaceChildren();
    el<HTMLDetailsElement>('[data-records]').open = false;
    for (const key of ['records','export','disclosure']) el('[data-' + key + ']').hidden = example;
    if (!example) rows.forEach(run => {
      const li = document.createElement('li');
      li.textContent = run.group + ' · ' + t('Round ','轮次 ') + run.round + ' · ' +
        (passed(run) ? t('Pass','通过') : t('Did not pass','未通过')) + '\n' + run.response + '\n' +
        t('Rationale: ','依据　') + run.score!.rationale;
      list.append(li);
    });
    el('[data-close]').textContent = example ? t('← Back to setup','← 返回准备') : t('New trial','新试验');
    show('report',heading);
  }
  el('[data-demo]').onclick = () => { example = true; report(sample()); };
  el('[data-export]').onclick = () => {
    if (example || !runs.length) return;
    downloadJson('concept-trial.json', {
      format: 'hlc-trial/1', locale: document.documentElement.lang,
      term: root.dataset.term, control: root.dataset.control, settings, prompts, rubric,
      answers: runs.map((run, i) => ({ number: i + 1, ...run, passed: passed(run) })),
      summary: summarize(runs),
    });
    window.removeEventListener('beforeunload', warnOnExit);
  };
  function reset() {
    if (!example && !confirm(t('Discard all answers and scores in this tab?', '确定清除本批所有回答和评分吗？'))) return;
    window.removeEventListener('beforeunload', warnOnExit);
    example = false;
    runs = [];
    collect.reset();
    score.reset();
    el('[data-answer]').textContent = '';
    el('[data-settings]').textContent = '';
    el('[data-report-meta]').textContent = '';
    el('[data-records] ol').replaceChildren();
    show('setup',el('h2'));
  }
  el('[data-close]').onclick = reset;
  el('[data-abort]').onclick = reset;
  el('[data-demo]').hidden = false;
  setup.hidden = steps.hidden = false;
  updateStart();
}
