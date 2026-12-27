export function trace(
  i,
  {
    limit = 3,
    restart = true,
    keep = true,
    deadline = 30,
    reply = 0,
    cancel = true,
    effect = true,
    known = false,
  } = {},
  adjusted = true,
) {
  let left = limit,
    attempts = 0;
  return Array.from({ length: 6 }, (_, k) => {
    if (i === 0) {
      const stopped = !left;
      if (k && !stopped) {
        attempts++;
        left--;
        if (restart && !(adjusted && keep)) left = limit;
      }
      return {
        label: !k ? 'accepted' : stopped ? 'stopped' : !left ? 'failed' : restart ? 'restart' : 'retry',
        value: attempts,
        detail: left,
        status: !left ? 'failed' : 'active',
      };
    }
    if (i === 1) {
      const time = k * 10;
      const expired = adjusted && cancel && time >= deadline && (!reply || reply >= deadline);
      const ok = !expired && reply > 0 && time >= reply;
      const status = expired ? 'cancelled' : ok ? 'done' : 'waiting';
      return { label: status, status, detail: time + ' s', value: expired ? deadline : ok ? reply : time };
    }
    const uncertain = adjusted && !known,
      resend = !adjusted || (known && !effect);
    const count = Number(effect && k >= 2) + Number(resend && k >= 4);
    const label = [
      'accepted',
      'sent',
      'lost',
      adjusted ? 'verify' : 'resend',
      uncertain ? 'review' : resend ? 'write' : 'reuse',
      uncertain ? 'failed' : 'done',
    ][k];
    return {
      label,
      detail: '×' + count,
      value: count,
      status: k === 5 ? label : k >= 2 ? 'unknown' : 'active',
    };
  });
}
export function examples(t) {
  return [0, 1, 2].map((i) =>
    [t('Attempts', '尝试次数'), t('Wait in seconds', '等待秒数'), t('Actual writes', '实际写入次数')]
      .slice(i, i + 1)
      .concat(
        [false, true].map(
          (adjusted) =>
            (adjusted ? t('Revised', '调整后') : t('Original', '原策略')) +
            '   ' +
            trace(i, {}, adjusted)
              .map((s) => s.value)
              .join(' → '),
        ),
      ),
  );
}
export function mount({ i, restore, save, t, stage, side, get, number, write, result, range, check, select, button }) {
  const words = {
    accepted: t('Start', '接单'),
    stopped: t('Stop', '停止'),
    active: t('Active', '执行中'),
    failed: t('Failed', '失败'),
    restart: t('Reset', '重启'),
    retry: t('Retry', '重试'),
    cancelled: t('Cancel', '取消'),
    done: t('Done', '完成'),
    waiting: t('Wait', '等待'),
    sent: t('Send', '发送'),
    lost: t('Lost', '失联'),
    verify: t('Check', '核对'),
    resend: t('Retry', '重发'),
    review: t('Review', '复核'),
    write: t('Write', '写入'),
    reuse: t('Reuse', '复用'),
    unknown: t('Unknown', '未知'),
  };
  let timer;
  stage.innerHTML =
    '<b>T' +
    (17 + i) +
    ' · ' +
    [
      t('Attempts · remaining budget below', '尝试次数 · 下方为剩余额度'),
      t('Approval · seconds waited', '审批 · 已等待秒数'),
      t('Actual writes · receipt lost', '实际写入次数 · 回执丢失'),
    ][i] +
    '</b><div id="lab-trace"></div><div class="lab-actions">' +
    button('prev', t('← Back', '← 上一步')) +
    button('play', '▶') +
    button('next', t('Next →', '下一步 →')) +
    '</div><small id="lab-assumption"></small>';
  side.innerHTML = [
    range('limit', t('Attempt limit', '尝试额度'), 1, 4, 3) +
      check('restart', t('Restart after failure', '失败后重启'), true) +
      check('keep', t('Keep budget across restarts', '跨重启保留额度'), true),
    range('deadline', t('Deadline (s)', '审批期限（秒）'), 10, 50, 30, 10) +
      select('reply', t('Approval', '人工回复'), [t('Never', '不回复'), '20 s', '40 s']) +
      check('cancel', t('Cancel on timeout', '到期取消'), true),
    check('effect', t('Original write took effect', '首次写入已生效'), true) +
      check('known', t('Can verify operation ID', '可按操作标识核对')),
  ][i];
  let { step } = restore({step: [4, 3, 5][i]});
  const stop = () => {
    clearInterval(timer);
    timer = undefined;
    write('play', t('▶ Play', '▶ 回放'));
  };
  function render() {
    save({step});
    const options =
      i === 0
        ? { limit: number('limit'), restart: get('restart').checked, keep: get('keep').checked }
        : i === 1
          ? { deadline: number('deadline'), reply: number('reply') * 20, cancel: get('cancel').checked }
          : { effect: get('effect').checked, known: get('known').checked };
    if (i < 2) write((i ? 'deadline' : 'limit') + '-value', i ? options.deadline : options.limit);
    const tracks = [false, true].map((a) => trace(i, options, a));
    const [a, b] = tracks.map((track) => track[step]);
    get('trace').innerHTML = tracks
      .map(
        (
          track,
          j,
        ) => `<div class="lab-line"><b>${j ? t('Revised', '调整后') : t('Original', '原策略')}</b><strong>${track[step].value} · ${words[track[step].status]}</strong></div>
 <div class="lab-cells">${track.map((s, k) => `<button type="button" data-k="${k}" aria-pressed="${k === step}">${k}<br>${words[s.label]}<br>${s.detail}</button>`).join('')}</div>`,
      )
      .join('');
    get('trace')
      .querySelectorAll('button')
      .forEach(
        (el, idx) =>
          (el.onclick = () => {
            stop();
            step = Number(el.dataset.k);
            render();
            get('trace').querySelectorAll('button')[idx].focus({ preventScroll: true });
          }),
      );
    write(
      'assumption',
      [
        t(
          'Each attempt fails. A restart can reset a local counter.',
          '每次尝试都失败。重启会重置进程内计数。',
        ),
        t('10 s per step. Cancellation wins ties.', '每步 10 秒。同刻先处理取消。'),
        t(
          'A replay succeeds. The outside service does not deduplicate requests.',
          '假设重发成功，外部服务不会去重。',
        ),
      ][i],
    );
    const why =
      i === 0
        ? options.restart && !options.keep
          ? t(
              'Both budgets reset. This cycle can repeat indefinitely.',
              '两条路径都会重置额度，可能无限重试。',
            )
          : b.status === 'failed'
            ? t('No attempts left. The revised task ends in failure.', '额度耗尽，调整后的任务失败终止。')
            : t('Only an available attempt permits another call.', '仍有额度时才允许下一次调用。')
        : i === 1
          ? b.status === 'cancelled'
            ? t('Cancelled without executing the restricted action.', '已取消，未执行受限动作。')
            : b.status === 'done'
              ? t('Approved before execution.', '获批后执行。')
              : t('Waiting does not grant approval.', '等待不代表获得批准。')
          : step < 4
            ? t('A missing receipt cannot settle the outcome.', '回执缺失无法判定写入结果。')
            : (a.value > 1 ? t('Blind retry duplicated the write. ', '盲目重发造成重复写入。 ') : '') +
              (options.known
                ? t('Verify before retrying.', '先核对再决定是否重试。')
                : t(
                    'External outcome unknown. Stop and request review.',
                    '外部效果未知，停止重发并转人工复核。',
                  ));
    const unit = [t('attempts', '尝试次数'), t('seconds waited', '等待秒数'), t('writes', '实际写入次数')][i];
    result(t('Step ', '步骤 ') + step + ' · ' + unit + ' ' + a.value + ' → ' + b.value, why);
    get('prev').disabled = step === 0;
    get('next').disabled = step === 5;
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
    if (step === 5 || get('play').textContent.includes('↺')) step = 0;
    write('play', t('Pause', '暂停'));
    render();
    timer = setInterval(() => {
      step++;
      if (step === 5) stop();
      render();
    }, 1300);
  };
  side.oninput = () => {
    stop();
    render();
  };
  stop();
  write('play', t('↺ Replay', '↺ 从头回放'));
  render();
  return stop;
}
