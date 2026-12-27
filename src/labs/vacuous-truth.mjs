import { receipts, snapshot, timely, name } from './batch.mjs';

export function audit(filter = 2, batch = 0, last = null, skipTime = false, skipIds = false) {
  const accepted = batch === 1 || batch === 2 ? [] : receipts;
  const tasks = accepted.length
    ? snapshot(last).map((r) => (batch === 3 ? { id: r.id, status: 'failed', end: 1 } : r))
    : [];
  const rows =
    filter === 0
      ? tasks.filter((r) => r.status === 'accepted')
      : filter === 1
        ? tasks.filter((r) => r.end !== null)
        : filter === 3 && tasks.length
          ? [...tasks.slice(0, 9), tasks[8]]
          : tasks;
  const count = (id) => rows.filter((r) => r.id === id).length;
  const complete = accepted.length === rows.length && accepted.every((id) => count(id) === 1);
  const pass = skipTime || rows.every(timely);
  const outcome =
    batch === 1
      ? 'empty'
      : batch === 2
        ? 'rejected'
        : !skipIds && !complete
          ? 'coverage'
          : pass
            ? 'pass'
            : 'late';
  return { tasks, rows, count, complete, outcome, pass, unique: new Set(rows.map((r) => r.id)).size };
}
export function probes(skipTime, skipIds) {
  return ['coverage', 'coverage', 'late', 'coverage'].flatMap((expected, i) =>
    audit(i, 0, null, skipTime, skipIds).outcome === expected ? [] : [i],
  );
}
export function examples(t) {
  return [0, 1, 2].map((i) => {
    const a = audit(i);
    return [
      a.rows.length +
        '/10 ' +
        t('scanned', '实查') +
        ' · ' +
        (a.pass ? t('Pass', '通过') : t('Late', '超时')),
      [
        t('All IDs missing', '整批漏查'),
        t('T10 missing', '漏查 T10'),
        t('9/10 on time · compare T10 at 60 and 61 s', '9/10 按时终止 · 对比 T10 在 60 秒和 61 秒完成'),
      ][i],
    ];
  });
}
export function mount({ i, restore, save, t, stage, side, get, number, write, result, select, check }) {
  const filters = [
    t('Status still accepted', '当前为已接收'),
    t('Finished only', '仅看有终态的行'),
    t('All receipts', '按接单 ID 全查'),
    t('Duplicate T09 for T10', '用 T09 替换 T10'),
  ];
  side.innerHTML =
    select('batch', t('Submissions', '接单批次'), [
      t('Accept all ten', '接收全部十项'),
      t('None expected', '预期零提交'),
      t('Reject all', '全部拒绝'),
      t('All fail at 1 s', '全部立即失败'),
    ]) +
    select('scan', t('Scan', '扫描条件'), filters, i) +
    select('ten', t('T10 outcome', 'T10 结果'), [t('Waiting', '仍在等待'), '60 s', '61 s']) +
    check('skipTime', t('Skip time check', '跳过超时比较')) +
    check('skipIds', t('Skip identity check', '跳过 ID 核对'));
  const words = {
    delivered: t('Done', '完成'),
    waiting: t('Wait', '等待'),
    failed: t('Fail', '失败'),
    cancelled: t('Cancel', '取消'),
    empty: t('No sample', '无样本'),
    rejected: t('Admission failed', '入口失败'),
    pass: t('Pass', '通过'),
    late: t('T10 late', 'T10 超时'),
    coverage: t('Coverage failed', '覆盖失败'),
  };
  stage.innerHTML = `<b>${t('Task audit at 61 s · deadline 60 s', '第 61 秒核对 · 时限 60 秒')}</b><div id="lab-count"></div><div class="lab-matrix">${receipts.map((id) => `<button type="button" id="lab-job${id}"></button>`).join('')}</div><small id="lab-inspect"></small><div class="lab-line">${t('Time alone', '只查超时')}<strong id="lab-raw"></strong></div><div class="lab-line">${t('Audit result', '检查器报告')}<strong id="lab-audit"></strong></div>`;
  let { picked } = restore({picked: 10});
  function render() {
    save({picked});
    const b = number('batch'),
      f = number('scan'),
      last = [null, 60, 61][number('ten')],
      st = get('skipTime').checked,
      si = get('skipIds').checked;
    const a = audit(f, b, last, st, si),
      correct = audit(f, b, last);
    const n = a.tasks.length;
    get('ten').disabled = b !== 0;
    get('scan').disabled = !n;
    write(
      'count',
      t('Accepted ', '接收 ') +
        n +
        '/' +
        (b === 1 ? 0 : 10) +
        t(' · scanned ', ' · 实查 ') +
        a.rows.length +
        t(' · unique IDs ', ' · 唯一标识 ') +
        a.unique,
    );
    for (const id of receipts) {
      const item = get('job' + id),
        row = a.tasks[id - 1];
      item.disabled = !row;
      item.setAttribute('aria-pressed', String(!!row && picked === id));
      item.innerHTML = name(id) + '<br>' + (row ? words[row.status] + '<br>×' + a.count(id) : '—');
      item.classList.toggle('issue', !!row && (a.count(id) !== 1 || !timely(row)));
    }
    const chosen = a.tasks[picked - 1];
    write(
      'inspect',
      chosen
        ? name(picked) +
            ' · ' +
            (chosen.end === null ? words.waiting + ' > 60 s' : chosen.end + ' s') +
            t(' · scanned ', ' · 扫描次数 ') +
            a.count(picked)
        : words[correct.outcome],
    );
    write('raw', a.pass ? words.pass : words.late);
    write('audit', words[a.outcome]);
    const failed = probes(st, si);
    const detail = !n
      ? words.empty
      : !a.complete
        ? f === 0
          ? t('No records scanned', '整批漏查')
          : f === 3
            ? t('Duplicate T09, missing T10', '重复 T09，缺少 T10')
            : t('Missing: ', '漏查 ') +
              receipts
                .filter((id) => !a.count(id))
                .map(name)
                .join(', ')
        : a.tasks.filter(timely).length +
          '/10 ' +
          t('on time', '按时终止') +
          ' · ' +
          a.tasks.filter((r) => r.status === 'delivered').length +
          '/10 ' +
          t('delivered', '有效交付');
    result(
      t('Expected: ', '正确结论为') + words[correct.outcome] + ' · ' + detail,
      failed.length
        ? t('Self-test failed. Missed cases: ', '自检报警，漏掉的负例为') +
            failed.map((j) => filters[j]).join(' / ')
        : t(
            'All four negative tests caught. Switch off a check to challenge the report.',
            '四项负例均已识别。尝试跳过一项检查。',
          ),
    );
  }
  receipts.forEach(
    (id) =>
      (get('job' + id).onclick = () => {
        picked = id;
        render();
      }),
  );
  side.oninput = () => {
    picked = 10;
    render();
  };
  render();
}
