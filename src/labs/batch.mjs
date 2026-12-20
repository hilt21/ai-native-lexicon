// Independent admission receipts and a later snapshot. T08 failed and T09 was cancelled.
export const receipts = Array.from({ length: 10 }, (_, i) => i + 1);
export const name = (id) => 'T' + String(id).padStart(2, '0');
export function snapshot(last = null) {
  return [12, 17, 21, 24, 32, 38, 42, 49, 56, last].map((end, i) => ({
    id: i + 1,
    end,
    status: end === null ? 'waiting' : i === 7 ? 'failed' : i === 8 ? 'cancelled' : 'delivered',
  }));
}
export const timely = (row) => row.end !== null && row.end <= 60;
export function batchSummary(t) {
  const tasks = snapshot();
  return (
    t('At 61 s: ', '第 61 秒观察，') +
    tasks.filter(timely).length +
    '/10 ' +
    t('on time', '按时终止') +
    ' · ' +
    tasks.filter((r) => r.status === 'delivered').length +
    '/10 ' +
    t('delivered', '有效交付') +
    ' · T10 ' +
    t('waiting', '等待中')
  );
}
