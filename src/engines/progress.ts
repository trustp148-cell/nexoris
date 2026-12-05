export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
export type MilestoneStatus = 'pending' | 'in_progress' | 'completed' | 'delayed' | 'cancelled';
export type ProjectStatus = 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled';

export interface LinkedTaskRef {
  id: string;
  status: TaskStatus;
  goalId?: string | null;
  milestoneId?: string | null;
  projectId?: string | null;
}

export interface LinkedProjectRef {
  id: string;
  status: ProjectStatus;
  progressPercent: number;
  goalId?: string | null;
  milestoneId?: string | null;
}

export interface LinkedMilestoneRef {
  id: string;
  goalId: string;
  status: MilestoneStatus;
  progressPercent: number;
  deadline: string;
}

/**
 * Calculates project progress strictly from tasks explicitly linked to that project.
 * Cancelled tasks are excluded from the denominator unless all tasks are cancelled.
 */
export function calculateProjectProgress(projectId: string, tasks: LinkedTaskRef[]): number {
  const projectTasks = tasks.filter((t) => t.projectId === projectId && t.status !== 'cancelled');
  if (projectTasks.length === 0) return 0;
  const completedCount = projectTasks.filter((t) => t.status === 'completed').length;
  return Number(((completedCount / projectTasks.length) * 100).toFixed(2));
}

/**
 * Calculates milestone progress strictly from tasks and projects explicitly linked to the milestone.
 */
export function calculateMilestoneProgress(
  milestoneId: string,
  tasks: LinkedTaskRef[],
  projects: LinkedProjectRef[],
): number {
  const directTasks = tasks.filter(
    (t) => t.milestoneId === milestoneId && !t.projectId && t.status !== 'cancelled',
  );
  const linkedProjects = projects.filter((p) => p.milestoneId === milestoneId && p.status !== 'cancelled');

  const signals: number[] = [];
  for (const t of directTasks) {
    signals.push(t.status === 'completed' ? 100 : 0);
  }
  for (const p of linkedProjects) {
    signals.push(p.status === 'completed' ? 100 : Math.max(0, Math.min(100, p.progressPercent)));
  }

  if (signals.length === 0) return 0;
  const sum = signals.reduce((acc, v) => acc + v, 0);
  return Number((sum / signals.length).toFixed(2));
}

/**
 * Calculates goal progress strictly from records explicitly linked to that goal
 * (goal milestones, linked projects without a milestone, and direct tasks without a project/milestone).
 * Unrelated tasks or projects never affect this goal's progress.
 */
export function calculateGoalProgress(params: {
  goalId: string;
  milestones: LinkedMilestoneRef[];
  projects: LinkedProjectRef[];
  tasks: LinkedTaskRef[];
  manualProgressOverride?: number | null;
}): number {
  const { goalId, milestones, projects, tasks, manualProgressOverride } = params;
  if (typeof manualProgressOverride === 'number' && !Number.isNaN(manualProgressOverride)) {
    return Number(Math.max(0, Math.min(100, manualProgressOverride)).toFixed(2));
  }

  const goalMilestones = milestones.filter((m) => m.goalId === goalId && m.status !== 'cancelled');
  const directProjects = projects.filter(
    (p) => p.goalId === goalId && !p.milestoneId && p.status !== 'cancelled',
  );
  const directTasks = tasks.filter(
    (t) => t.goalId === goalId && !t.projectId && !t.milestoneId && t.status !== 'cancelled',
  );

  const signals: number[] = [];
  for (const m of goalMilestones) {
    const computedM = calculateMilestoneProgress(m.id, tasks, projects);
    const hasChildren =
      tasks.some((t) => t.milestoneId === m.id && t.status !== 'cancelled') ||
      projects.some((p) => p.milestoneId === m.id && p.status !== 'cancelled');
    signals.push(m.status === 'completed' ? 100 : hasChildren ? computedM : m.progressPercent);
  }
  for (const p of directProjects) {
    signals.push(p.status === 'completed' ? 100 : calculateProjectProgress(p.id, tasks));
  }
  for (const t of directTasks) {
    signals.push(t.status === 'completed' ? 100 : 0);
  }

  if (signals.length === 0) return 0;
  const sum = signals.reduce((acc, v) => acc + v, 0);
  return Number((sum / signals.length).toFixed(2));
}

export function isMilestoneDelayed(milestone: LinkedMilestoneRef, todayYmd: string): boolean {
  if (milestone.status === 'completed' || milestone.status === 'cancelled') return false;
  return milestone.deadline < todayYmd;
}
