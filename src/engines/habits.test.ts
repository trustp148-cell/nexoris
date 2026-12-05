import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHabitLogDocId,
  computeHabitMetrics,
  isHabitScheduledOnDate,
  type HabitScheduleSpec,
} from './habits';

test('habit scheduling respects weekdays and custom intervals', () => {
  const weekdayHabit: HabitScheduleSpec = {
    id: 'h1',
    frequencyType: 'weekdays',
    startDate: '2026-12-01',
    isActive: true,
  };
  // 2026-12-04 is Friday, 2026-12-05 is Saturday
  assert.equal(isHabitScheduledOnDate(weekdayHabit, '2026-12-04'), true);
  assert.equal(isHabitScheduledOnDate(weekdayHabit, '2026-12-05'), false);

  const intervalHabit: HabitScheduleSpec = {
    id: 'h2',
    frequencyType: 'custom_interval',
    startDate: '2026-12-01',
    intervalDays: 3,
    isActive: true,
  };
  assert.equal(isHabitScheduledOnDate(intervalHabit, '2026-12-01'), true);
  assert.equal(isHabitScheduledOnDate(intervalHabit, '2026-12-02'), false);
  assert.equal(isHabitScheduledOnDate(intervalHabit, '2026-12-04'), true);
});

test('date-specific habit log ID prevents duplicates and calculates streaks accurately', () => {
  assert.equal(buildHabitLogDocId('h1', '2026-12-04'), 'h1_2026-12-04');

  const habit: HabitScheduleSpec = {
    id: 'h1',
    frequencyType: 'daily',
    startDate: '2026-12-01',
    isActive: true,
  };

  const metrics = computeHabitMetrics(
    habit,
    [
      { habitId: 'h1', logDate: '2026-12-01', status: 'completed' },
      { habitId: 'h1', logDate: '2026-12-02', status: 'missed' },
      { habitId: 'h1', logDate: '2026-12-03', status: 'completed' },
      { habitId: 'h1', logDate: '2026-12-04', status: 'completed' },
    ],
    '2026-12-04',
  );

  assert.equal(metrics.completedDays, 3);
  assert.equal(metrics.missedDays, 1);
  assert.equal(metrics.currentStreak, 2);
  assert.equal(metrics.longestStreak, 2);
  assert.equal(metrics.completionRate, 75);
});
