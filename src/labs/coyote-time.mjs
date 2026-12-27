export function decide(offset, width, event = 0, when = 20) {
  const interrupted = event !== 0 && when <= offset;
  const target = offset < 0 ? 'A' : interrupted && event === 1 ? 'B' : '—';
  const eligible = offset >= 0 && offset < width && !interrupted;
  return { target, eligible, opened: eligible ? 'A' : target, interrupted };
}
export function examples(t) {
  return [
    [-1, 0, 99, 100, 101],
    [19, 20, 30],
    [19, 20, 30],
  ].map((times, i) => [
    i ? t('Event at +20 ms', '事件在 +20 毫秒发生') : t('Departure at 0 ms', '0 毫秒时离开'),
    times.map((v) => v + ' ms → ' + decide(v, 100, i).opened).join('   /   '),
  ]);
}
export function mount({ i, restore, save, t, stage, side, get, number, write, result, range, select, button }) {
  const events = [
    t('None', '无干扰'),
    t('Switch to B', '转向 B'),
    t('Revoke access', '撤销权限'),
    t('New version', '引用换版'),
    t('Close', '主动关闭'),
    t('Focus editor', '焦点移入编辑框'),
  ];
  side.innerHTML =
    range('width', t('Window (ms)', '窗口（毫秒）'), 0, 200, 100) +
    select('event', t('After leaving A', '离开后的事件'), events, i) +
    range('when', t('Event time (ms)', '事件时刻（毫秒）'), 0, 200, 20) +
    button('hold', t('Hold shortcut', '模拟持续按键'));
  stage.innerHTML = `<b>${t('Key press relative to leaving A', '按键相对离开 A 的时刻')} · <strong id="lab-time"></strong></b>
 <div class="lab-timeline"><div id="lab-window"></div><i id="lab-loss"></i><i id="lab-end"></i>
 <input id="lab-offset" aria-label="${t('Shortcut time in milliseconds', '快捷键时刻（毫秒）')}" type="range" min="-50" max="250" value="${[80, 30, 20][i]}"></div>
 <div class="lab-line">${[-50, 0, 50, 100, 150, 200, 250].map((x) => '<small>' + x + '</small>').join('')}</div>
 <small>${t('Green: recover A once · dashed: expiry · orange: event', '绿色可找回一次 · 虚线为窗口终点 · 橙线为事件')}</small>
 <div class="lab-actions">${[t('Before', '离开前'), t('Leave', '刚离开'), 'W − 1 ms', 'W', 'W + 1 ms'].map((s, j) => button('jump' + j, s)).join('')}</div>
 <div class="lab-line">${t('Clear immediately', '立即清除')}<strong id="lab-now"></strong></div>
 <div class="lab-line">${t('Window W', '宽容窗口 W')}<strong id="lab-late"></strong></div>`;
  function render(held = false) {
    save({held: Number(held)});
    const x = number('offset'),
      w = number('width'),
      e = number('event'),
      when = number('when');
    const r = decide(x, w, e, when);
    write('time', x + ' ms');
    get('offset').setAttribute('aria-valuetext', x + ' ms');
    write('width-value', w);
    write('when-value', when);
    get('when').disabled = !e;
    get('window').style.width = Math.min(w, e ? when : w) / 3 + '%';
    get('loss').hidden = !e;
    get('loss').style.left = (when + 50) / 3 + '%';
    get('end').style.left = (w + 50) / 3 + '%';
    write('now', r.target);
    write('late', r.opened);
    [-1, 0, w - 1, w, w + 1].forEach((v, j) => {
      const el = get('jump' + j);
      el.disabled = j === 2 && !w;
      el.setAttribute('aria-pressed', String(!el.disabled && v === x));
      el.onclick = () => {
        get('offset').value = v;
        render();
      };
    });
    get('hold').disabled = held;
    result(
      r.eligible
        ? t('Recover A once', '可找回 A 一次')
        : r.interrupted
          ? events[e] + t(' · A invalid', ' · 旧目标失效')
          : x < 0
            ? t('A is still active', '当前卡片 A 响应')
            : t('Window closed', '窗口已关闭'),
      (held
        ? t('Repeats ignored. Opens: ', '重复按键已忽略，共打开 ') + (r.opened === '—' ? 0 : 1) + ' · '
        : '') +
        t('Key at ', '按键时刻 ') +
        (1000 + x) +
        ' ms · 0 ≤ Δt < ' +
        w +
        ' ms' +
        (e ? t(' · event wins ties', ' · 同刻事件优先') : ''),
    );
  }
  get('hold').onclick = () => render(true);
  stage.oninput = side.oninput = () => render();
  render(Boolean(restore({held: 0}).held));
}
