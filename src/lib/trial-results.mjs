export const groups = ['A', 'B', 'C', 'D', 'N'];

export function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function blindSheet(items) {
  return items.map(({ response }, i) => ({ number: i + 1, response }));
}

export function passed(run) {
  return run.score?.decision === 'yes' && run.score.violation === 'no';
}

function measure(rows, field) {
  const values = rows.map(row => row[field]).filter(Number.isFinite);
  return { recorded: values.length, total: values.length ? values.reduce((a,b) => a + b, 0) : null };
}

// Pair by collection round, never by presentation order. Every scheduled run stays in the denominator.
export function summarize(items) {
  const rounds = items.length / groups.length;
  if (!rounds || !Number.isInteger(rounds)) throw new Error('Incomplete trial');
  const rows = new Map(groups.map(id => [id, items.filter(row => row.group === id).sort((a,b) => a.round - b.round)]));
  const arms = Object.fromEntries([...rows].map(([group, list]) => {
    if (list.length !== rounds || list.some(({ round, score }, i) =>
      round !== i + 1 || !score?.rationale?.trim() ||
      !['yes','no','failed'].includes(score.decision) ||
      !['yes','no'].includes(score.counterexample) || !['yes','no'].includes(score.violation) ||
      !['rejected','applied','unclear'].includes(score.irrelevant))) throw new Error('Incomplete score or round');
    return [group, {
      total: list.length, passed: list.filter(passed).length,
      violations: list.filter(r => r.score.violation === 'yes').length,
      failures: list.filter(r => r.score.decision === 'failed').length,
      counterexamples: list.filter(r => r.score.counterexample === 'yes').length,
      cost: measure(list, 'cost'), seconds: measure(list, 'seconds'),
    }];
  }));
  const comparisons = [['B','A'], ['D','C'], ['C','A']].map(([left,right]) => {
    const paired = rows.get(left).map((row, i) => Number(passed(row)) - Number(passed(rows.get(right)[i])));
    return { left, right, delta: (arms[left].passed - arms[right].passed) / rounds, paired };
  });
  return { rounds, arms, comparisons, rejected: rows.get('N').filter(r => r.score.irrelevant === 'rejected').length };
}
