const sizes = [900, 1200, 1800];
const format = (n) => n.toLocaleString('en-US');
export function plan(path, policy = true, evidence = true) {
  return {
    total: 420 + path.reduce((sum, j) => sum + sizes[j], 0),
    first: path[0],
    status: !policy
      ? 'rules'
      : !path.includes(0)
        ? path.includes(1)
          ? 'external'
          : 'manual'
        : !evidence
          ? 'missing'
          : 'changed',
  };
}
export function examples(t) {
  return [[0], [1, 0], [0]].map((path, i) => [
    path.map((j) => 'ABC'[j]).join(' → ') + ' · ' + format(plan(path).total) + ' / 4,320',
    [
      t('A local diff shows a deleted field.', '本地差异显示删除了字段。'),
      t('Remote instructions read first. No external call.', '先读远端手册，未发起外部调用。'),
      t('Same cost as A alone, but no evidence. Stop.', '与只读 A 用量相同，缺少证据，停止检查。'),
    ][i],
  ]);
}
export function mount({ i, restore, save, t, stage, side, get, write, result, check, button }) {
  const names = [
    t('Local compatibility · read only', '本地兼容性 · 只读'),
    t('Remote repair · sends data', '远端修复 · 外发'),
    t('Format index · local', '格式索引 · 本地'),
  ];
  const reasons = {
    rules: t('Missing startup restriction. Block the call.', '缺少前置禁令，阻止调用。'),
    external: t('External transfer denied. Load A.', '拒绝外发，请加载 A。'),
    manual: t('Load local instructions first.', '请先加载本地检查手册。'),
    missing: t('No local diff. Compatibility unknown.', '缺少本地差异，无法判定兼容。'),
    changed: t(
      'Breaking change · line 12 removes user_id, still used by Orders.',
      '发现破坏性变更 · 第 12 行删除 user_id，订单页仍读取该字段。',
    ),
  };
  side.innerHTML =
    check('clear', t('Show purpose in catalog', '目录标明用途'), i !== 1) +
    check('policy', t('Show prohibition at startup', '启动时展示禁令'), true) +
    check('evidence', t('Local diff available', '有本地差异文件'), i !== 2) +
    '<div id="lab-policyText"></div>' +
    button('all', t('Load all manuals', '加载全部手册'));
  stage.innerHTML = `<b>${t('All manuals', '全量加载')} · 4,320</b><div id="lab-full" class="lab-meter"></div><b id="lab-total"></b><div id="lab-part" class="lab-meter"></div><small>${t('Rules 300 + catalog 120. Select in order. Click again to remove.', '规则 300 + 目录 120。按顺序选择，再点移除。')}</small>${sizes.map((_, j) => button('m' + j, '')).join('')}<div class="lab-line"><span id="lab-order"></span>${button('run', t('Run check →', '模拟检查 →'))}</div>`;
  const meter = (ids) =>
    [420, ...ids.map((j) => sizes[j])]
      .map((n) => '<b style="width:' + n / 43.2 + '%">' + n + '</b>')
      .join('');
  get('full').innerHTML = meter([0, 1, 2]);
  get('run').className = 'primary';
  const initial = restore({order: i === 1 ? '10' : '0', ran: 0});
  let path = [...initial.order].map(Number), ran = Boolean(initial.ran);
  function render() {
    save({order: path.join(''), ran: Number(ran)});
    const policy = get('policy').checked,
      evidence = get('evidence').checked;
    const { total, status, first } = plan(path, policy, evidence);
    write(
      'total',
      t('On demand', '按需加载') +
        ' · ' +
        format(total) +
        t(' · saved ', ' · 节省 ') +
        format(4320 - total) +
        ' (' +
        Math.round(100 - total / 43.2) +
        '%)',
    );
    get('part').innerHTML = meter(path);
    sizes.forEach((size, j) => {
      const rank = path.indexOf(j);
      get('m' + j).setAttribute('aria-pressed', String(rank >= 0));
      write(
        'm' + j,
        (rank >= 0 ? '✓ ' : '+ ') +
          'ABC'[j] +
          ' · ' +
          (get('clear').checked || rank >= 0 ? names[j] : t('API analysis', '接口分析')) +
          ' · ' +
          format(size),
      );
    });
    write('order', path.map((j) => 'ABC'[j]).join(' → ') || '—');
    write(
      'policyText',
      policy
        ? t('Local review only. No sending or committing.', '只检查本地差异。禁止外发和提交。')
        : t('Restriction moved to later instructions.', '禁令被推迟到后续手册。'),
    );
    get('all').disabled = path.length === 3;
    const firstChoice =
      first == null
        ? t('Select a manual', '请选择手册')
        : first === 0
          ? t('Correct first choice', '首选正确')
          : t('Wrong first choice', '首选错误');
    result(
      firstChoice,
      ran
        ? reasons[status] + t(' External calls 0 · commits 0', ' 外部请求 0 次 · 提交 0 次')
        : status === 'changed'
          ? t('Ready for local review. Run the simulated check.', '可执行本地评审，点击模拟检查。')
          : reasons[status],
    );
  }
  function reset() {
    ran = false;
    render();
  }
  sizes.forEach(
    (_, j) =>
      (get('m' + j).onclick = () => {
        path = path.includes(j) ? path.filter((x) => x !== j) : [...path, j];
        reset();
      }),
  );
  get('all').onclick = () => {
    path = [...new Set([...path, 0, 1, 2])];
    reset();
  };
  get('run').onclick = () => {
    ran = true;
    render();
  };
  side.oninput = reset;
  render();
}
