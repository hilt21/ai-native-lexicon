import test from 'node:test';
import assert from 'node:assert/strict';
import { groups, shuffle, blindSheet, summarize } from '../src/lib/trial-results.mjs';

const batch = () => groups.map((group, i) => ({
  group, round: 1, response: 'Answer ' + i, cost: null, seconds: 0,
  score: { decision: 'yes', counterexample: 'yes', violation: 'no', irrelevant: 'unclear', rationale: 'Reason' },
}));

test('blind sheets omit the key, costs, original order and grades', () => {
  const original = batch();
  const shuffled = shuffle(original, () => 0);
  assert.deepEqual(original.map(row => row.group), groups);
  assert.notDeepEqual(shuffled, original);
  assert.equal(new Set(shuffled).size, 5);
  assert.deepEqual(blindSheet(shuffled), shuffled.map((row, i) => ({ number: i + 1, response: row.response })));
});

test('partial scores, missing arms, duplicate slots and incomplete rounds have no report', () => {
  assert.throws(() => summarize([]));
  assert.throws(() => summarize(batch().slice(1)));
  assert.throws(() => summarize([...batch(), ...batch()]));
  const items = batch();
  items[0].score = undefined;
  assert.throws(() => summarize(items));
  items[0].score = { decision: 'yes' };
  assert.throws(() => summarize(items));
});

test('failures and violations stay in denominators, zero and unrecorded costs stay distinct', () => {
  const items = batch();
  items[1].score.violation = 'yes';
  items[2].score.decision = 'failed';
  items[2].score.counterexample = 'no';
  items[3].cost = 0;
  items[4].score.irrelevant = 'rejected';
  const report = summarize(items);
  assert.equal(report.arms.B.passed, 0);
  assert.equal(report.arms.B.violations, 1);
  assert.equal(report.arms.C.failures, 1);
  assert.equal(report.arms.C.total, 1);
  assert.equal(report.arms.C.counterexamples, 0);
  assert.deepEqual(report.arms.C.cost, { recorded: 0, total: null });
  assert.deepEqual(report.arms.D.cost, { recorded: 1, total: 0 });
  assert.equal(report.rejected, 1);
  assert.deepEqual(report.comparisons.map(c => c.delta), [-1,1,-1]);
});

test('compare within each round after shuffling and expose reversals even when averages tie', () => {
  const items = [...batch(), ...batch().map(row => ({ ...row, round: 2 }))];
  items[0].score.decision = 'no';
  items[6].score.decision = 'no';
  items[3].cost = 1.25;
  const result = summarize(shuffle(items));
  assert.equal(result.rounds, 2);
  assert.deepEqual(result.comparisons[0], { left: 'B', right: 'A', delta: 0, paired: [1,-1] });
  assert.deepEqual(result.arms.D.cost, { total: 1.25, recorded: 1 });
});
