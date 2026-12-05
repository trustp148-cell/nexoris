import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGoalProgress,
  calculateProjectProgress,
  isMilestoneDelayed,
} from './progress';

test('unrelated completed tasks do NOT increase goal progress', () => {
  const progress = calculateGoalProgress({
    goalId: 'g1',
    milestones: [
      { id: 'm1', goalId: 'g1', status: 'in_progress', progressPercent: 0, deadline: '2026-12-31' },
    ],
    projects: [],
    tasks: [
      { id: 't1', status: 'completed', goalId: 'g2' },
      { id: 't2', status: 'completed', goalId: null },
      { id: 't3', status: 'not_started', milestoneId: 'm1', goalId: 'g1' },
    ],
  });
  assert.equal(progress, 0);
});

test('linked completed tasks roll up cleanly through milestone and project to goal', () => {
  const projProg = calculateProjectProgress('p1', [
    { id: 't1', status: 'completed', projectId: 'p1' },
    { id: 't2', status: 'failed', projectId: 'p1' },
    { id: 't3', status: 'cancelled', projectId: 'p1' },
  ]);
  assert.equal(projProg, 50);

  const goalProg = calculateGoalProgress({
    goalId: 'g1',
    milestones: [
      { id: 'm1', goalId: 'g1', status: 'in_progress', progressPercent: 0, deadline: '2026-12-31' },
    ],
    projects: [{ id: 'p1', status: 'active', progressPercent: 50, goalId: 'g1', milestoneId: 'm1' }],
    tasks: [
      { id: 't1', status: 'completed', projectId: 'p1', milestoneId: 'm1', goalId: 'g1' },
      { id: 't2', status: 'completed', milestoneId: 'm1', goalId: 'g1' },
    ],
  });
  assert.equal(goalProg, 75);
});

test('isMilestoneDelayed detects past deadlines only for open milestones', () => {
  assert.equal(
    isMilestoneDelayed(
      { id: 'm1', goalId: 'g1', status: 'pending', progressPercent: 0, deadline: '2026-11-01' },
      '2026-12-04',
    ),
    true,
  );
  assert.equal(
    isMilestoneDelayed(
      { id: 'm2', goalId: 'g1', status: 'completed', progressPercent: 100, deadline: '2026-11-01' },
      '2026-12-04',
    ),
    false,
  );
});
