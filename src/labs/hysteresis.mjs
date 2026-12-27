export const samples = [
  [75, 81, 78, 82, 79, 59],
  [85, 72, 71, 70, 69, 68],
  [81, 59, 81, 59, 81, 59],
];
export function route(values, hi = 80, lo = 60, c = 2, d = 1, initial = false) {
  let reduced = initial,
    switches = 0,
    intervals = 0;
  const states = values.map((x) => {
    const next = lo !== null && reduced ? x > lo : x >= hi;
    if (next !== reduced) switches++;
    reduced = next;
    if (reduced) intervals++;
    return next ? 'L' : 'N';
  });
  return { states, switches, intervals, total: switches * c + intervals * d };
}
const fmt = (n) => (n / 100).toFixed(2);
const cost = (r, c = 2, d = 1) => r.switches + ' × ' + c + ' + ' + r.intervals + ' × ' + d + ' = ' + r.total;
export function examples(t) {
  return samples.map((row) => [
    row.map(fmt).join(' · '),
    ...[null, 60].map((lo) => {
      const r = route(row, 80, lo);
      return (
        t(lo ? 'Dual' : 'Single', lo ? '双阈值' : '单阈值') + '   ' + r.states.join(' ') + '   ' + cost(r)
      );
    }),
  ]);
}
export function mount({ i, restore, save, t, stage, side, get, number, write, result, range, check, button }) {
  const values = samples[i].slice();
  let timer;
  function stop() {
    clearInterval(timer);
    timer = undefined;
    write('play', t('↺ Replay', '↺ 回放'));
  }
  const single = t('Single', '单阈值'),
    dual = t('Dual', '双阈值');
  stage.innerHTML = `<b>${t('Load · drag each point vertically', '负载 · 上下拖动采样点')}</b>
 <div class="lab-plot"><svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true"><rect id="lab-band" x="0" width="600" fill="#c8ff3d20" stroke="#c8ff3d" stroke-dasharray="6 5"/><polyline id="lab-line" stroke="white" stroke-width="3" fill="none"/></svg>
 ${values.map((x, j) => `<label><output id="lab-x${j}"></output><input aria-label="${t('Sample', '采样')} ${j + 1}" type="range" id="lab-p${j}" min="40" max="100" value="${x}"></label>`).join('')}</div>
 <div id="lab-strips"></div><small>${t('N normal · L reduced · Cost = switches × cost + L intervals × loss', 'N 常规 · L 降载 · 成本 = 切换次数 × 成本 + 降载段数 × 损失')}</small>
 <div class="lab-actions">${button('prev', t('← Back', '← 上一步'))}${button('play', '▶')}${button('next', t('Next →', '下一步 →'))}${button('flat', t('Set all to 0.70', '全部设为 0.70'))}</div><small id="lab-reason"></small>`;
  side.innerHTML =
    range('hi', t('Reduce at', '降载阈值'), 51, 90, 80) +
    range('lo', t('Recover at', '恢复阈值'), 50, 89, 60) +
    range('cost', t('Cost per switch', '每次切换成本'), 0, 10, 2) +
    range('loss', t('Loss per interval', '每段降载损失'), 0, 10, 1) +
    check('initial', t('Start reduced', '初始为降载模式'));
  let { step } = restore({step: 5});
  function render(e) {
    if (number('hi') <= number('lo')) {
      if (e?.target === get('lo')) get('hi').value = number('lo') + 1;
      else get('lo').value = number('hi') - 1;
    }
    save({step});
    const hi = number('hi'),
      lo = number('lo'),
      c = number('cost'),
      d = number('loss'),
      init = get('initial').checked;
    for (const id of ['hi', 'lo', 'cost', 'loss']) {
      const v = id === 'hi' || id === 'lo' ? fmt(number(id)) : number(id);
      write(id + '-value', v);
      get(id).setAttribute('aria-valuetext', v);
    }
    values.forEach((_, j) => {
      values[j] = number('p' + j);
      write('x' + j, fmt(values[j]));
      get('p' + j).setAttribute('aria-valuetext', fmt(values[j]));
    });
    const y = (x) => ((100 - x) * 200) / 60;
    get('band').setAttribute('y', y(hi));
    get('band').setAttribute('height', y(lo) - y(hi));
    get('line').setAttribute('points', values.map((v, j) => [50 + j * 100, y(v)].join(',')).join(' '));
    get('prev').disabled = step === 0;
    get('next').disabled = step === 5;
    const active = values.slice(0, step + 1);
    const a = route(active, hi, null, c, d, init),
      b = route(active, hi, lo, c, d, init);
    get('strips').innerHTML = [a, b]
      .map(
        (r, j) =>
          `<div class="lab-line"><b>${j ? dual : single}</b> <span>${cost(r, c, d)}</span></div><div class="lab-cells">${values.map((_, k) => '<b class="' + (r.states[k] || '') + '">' + (r.states[k] || '·') + '</b>').join('')}</div>`,
      )
      .join('');
    const v = values[step];
    write(
      'reason',
      t('Sample ', '采样 ') +
        (step + 1) +
        ' · ' +
        fmt(v) +
        ' · ' +
        (v >= hi
          ? t('At or above the upper threshold. Reduce.', '达到降载线，进入降载。')
          : v <= lo
            ? t('At or below the lower threshold. Recover.', '触及恢复线，恢复常规。')
            : t('Inside the band. Dual keeps its previous mode.', '处在阈值之间，双阈值沿用上一模式。')),
    );
    result(
      a.total === b.total
        ? t('Equal cost', '两种策略成本相同')
        : (a.total > b.total ? dual : single) + t(' saves ', '节省 ') + Math.abs(a.total - b.total),
      t('Between the thresholds, keep the previous mode. ', '阈值之间沿用上一模式。') +
        single +
        ' ' +
        a.total +
        ' · ' +
        dual +
        ' ' +
        b.total,
    );
  }
  get('prev').onclick = () => {
    stop();
    step--;
    render();
  };
  get('next').onclick = () => {
    stop();
    step++;
    render();
  };
  get('play').onclick = () => {
    if (timer) {
      stop();
      return;
    }
    step = 0;
    render();
    write('play', t('Pause', '暂停'));
    timer = setInterval(() => {
      step++;
      if (step === 5) stop();
      render();
    }, 1100);
  };
  get('flat').onclick = () => {
    stop();
    step = 5;
    values.forEach((_, j) => (get('p' + j).value = 70));
    render();
  };
  stage.oninput = side.oninput = (event) => {
    stop();
    step = 5;
    render(event);
  };
  stop();
  render();
  return stop;
}
