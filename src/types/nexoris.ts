export type LanguageCode = 'en' | 'so';
export type ThemeMode = 'light' | 'dark' | 'system';
export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';
export type GoalHorizon = '30_days' | '90_days' | '1_year' | '3_years' | '5_years' | '10_years' | 'custom';
export type GoalStatus = 'not_started' | 'active' | 'paused' | 'completed' | 'failed' | 'archived';
export type MilestoneStatus = 'pending' | 'in_progress' | 'completed' | 'delayed' | 'cancelled';
export type ProjectStatus = 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled';
export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
export type HabitFrequencyType = 'daily' | 'weekdays' | 'custom_weekly' | 'monthly' | 'custom_interval';

export interface AttachmentRef {
  id: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  byteSize: number;
  uploadedAt: string;
}

export interface UserWorkspace {
  userId: string;
  displayName: string;
  timezone: string;
  language: LanguageCode;
  theme: ThemeMode;
  baseCurrency: string;
  weekStartsOn?: number;
  onboardingCompleted: boolean;
  aiModel?: string;
  aiConfirmMutations?: boolean;
  notificationPrefs?: {
    tasks: boolean;
    habits: boolean;
    projects: boolean;
    goals: boolean;
    study: boolean;
    workouts: boolean;
    finance: boolean;
  };
  customGoalCategories?: string[];
  customLearningCategories?: string[];
  customFinanceCategories?: string[];
}

export interface UserPrivateProfile {
  userId: string;
  email: string;
  avatarUrl?: string;
  targetWeightKg?: number;
  heightCm?: number;
  fitnessGoal?: string;
}

export interface GoalRecord {
  id: string;
  userId: string;
  title: string;
  description?: string;
  visionStatement?: string;
  category: string;
  horizon: GoalHorizon;
  startDate: string;
  targetDate: string;
  priority: PriorityLevel;
  status: GoalStatus;
  progressPercent: number;
  manualProgressOverride?: number;
  notes?: string;
  attachments?: AttachmentRef[];
  deletedAt?: string;
}

export interface GoalMilestoneRecord {
  id: string;
  userId: string;
  goalId: string;
  title: string;
  description?: string;
  deadline: string;
  priority: PriorityLevel;
  status: MilestoneStatus;
  progressPercent: number;
  deletedAt?: string;
}

export interface ProjectRecord {
  id: string;
  userId: string;
  goalId?: string;
  milestoneId?: string;
  name: string;
  description?: string;
  coverImageUrl?: string;
  startDate?: string;
  deadline?: string;
  priority: PriorityLevel;
  status: ProjectStatus;
  progressPercent: number;
  notes?: string;
  attachments?: AttachmentRef[];
  deletedAt?: string;
}

export interface ProjectMilestoneRecord {
  id: string;
  userId: string;
  projectId: string;
  title: string;
  deadline: string;
  status: 'pending' | 'in_progress' | 'completed' | 'delayed';
}

export interface TaskRecord {
  id: string;
  userId: string;
  title: string;
  description?: string;
  startDate?: string;
  dueDate?: string;
  priority: PriorityLevel;
  category?: string;
  status: TaskStatus;
  projectId?: string;
  goalId?: string;
  milestoneId?: string;
  estimatedMinutes?: number;
  actualMinutes?: number;
  notes?: string;
  attachments?: AttachmentRef[];
  completedAt?: string;
  failedAt?: string;
  deletedAt?: string;
}

export interface SubtaskRecord {
  id: string;
  userId: string;
  taskId: string;
  title: string;
  status: 'pending' | 'completed' | 'failed';
}

export interface TaskActivityRecord {
  id: string;
  userId: string;
  taskId: string;
  previousStatus?: string;
  newStatus: string;
  actionType: 'created' | 'started' | 'completed' | 'failed' | 'corrected' | 'cancelled' | 'restored';
  reason?: string;
  createdAt?: unknown;
}

export interface HabitRecord {
  id: string;
  userId: string;
  goalId?: string;
  name: string;
  description?: string;
  category: string;
  frequencyType: HabitFrequencyType;
  daysOfWeek?: number[];
  daysOfMonth?: number[];
  intervalDays?: number;
  startDate: string;
  targetDurationMinutes?: number;
  reminderTime?: string;
  priority: PriorityLevel;
  isActive: boolean;
  deletedAt?: string;
}

export interface HabitLogItem {
  id: string;
  userId: string;
  habitId: string;
  logDate: string;
  status: 'completed' | 'missed' | 'skipped';
  notes?: string;
}

export interface FinancialAccountItem {
  id: string;
  userId: string;
  name: string;
  accountType: 'income' | 'expense' | 'saving' | 'checking' | 'cash' | 'investment' | 'mobile_money';
  currency: string;
  openingBalance: string;
  currentBalance: string;
  description?: string;
  provider?: string;
  status: 'active' | 'inactive' | 'archived';
}

export interface TransactionItem {
  id: string;
  userId: string;
  accountId: string;
  txType: 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'savings_contribution' | 'savings_withdrawal';
  title: string;
  sourceOrPayee?: string;
  category: string;
  amount: string;
  currency: string;
  exchangeRateToBase: string;
  baseAmount: string;
  txDate: string;
  notes?: string;
  isInternalTransfer: boolean;
  transferId?: string;
  linkedTradingWithdrawalId?: string;
}

export interface SavingsGoalItem {
  id: string;
  userId: string;
  accountId: string;
  name: string;
  currency: string;
  targetAmount: string;
  currentSavedAmount: string;
  targetDate?: string;
  status: 'active' | 'completed' | 'paused';
}

export interface TradingAccountItem {
  id: string;
  userId: string;
  name: string;
  accountMode: 'live' | 'prop_firm';
  broker: string;
  currency: string;
  startingBalance: string;
  currentBalance: string;
  currentEquity: string;
  dailyRiskLimitPct?: number;
  maxRiskLimitPct?: number;
  propFirmName?: string;
  propStage?: 'challenge' | 'passed' | 'funded' | 'breached';
  challengePhase?: string;
  dailyLossLimit?: string;
  maxOverallLoss?: string;
  profitTarget?: string;
  highWaterMark?: string;
  currentDrawdown?: string;
  purchaseDate?: string;
  expirationDate?: string;
  status: 'active' | 'inactive' | 'breached' | 'archived';
}

export interface TradeItem {
  id: string;
  userId: string;
  tradingAccountId: string;
  pair: string;
  assetCategory: 'forex' | 'gold' | 'crypto';
  direction: 'buy' | 'sell';
  status: 'open' | 'partially_closed' | 'closed';
  entryPrice: string;
  exitPrice?: string;
  stopLoss?: string;
  takeProfit?: string;
  positionSize: string;
  remainingSize: string;
  contractSize: string;
  quoteToAccountRate: string;
  commission: string;
  swap: string;
  otherFees: string;
  realizedPnl: string;
  unrealizedPnl: string;
  partialCloses?: Array<{ closedSize: string; exitPrice: string; realizedPnl: string; closedAt: string }>;
  strategy?: string;
  riskPercent?: number;
  outcome: 'win' | 'loss' | 'breakeven' | 'open';
  openedAt: string;
  closedAt?: string;
  notes?: string;
  screenshots?: string[];
}

export interface TradingCashflowItem {
  id: string;
  userId: string;
  tradingAccountId: string;
  flowType: 'deposit' | 'withdrawal' | 'fee';
  amount: string;
  currency: string;
  financeAccountId?: string;
  linkedFinanceTxId?: string;
  recordedAt: string;
  notes?: string;
}

export interface CourseItem {
  id: string;
  userId: string;
  itemType: 'course' | 'book';
  categoryGroup: string;
  categoryName: string;
  title: string;
  description?: string;
  instructor?: string;
  courseUrl?: string;
  totalDurationMinutes?: number;
  totalPages?: number;
  startDate?: string;
  targetDate?: string;
  progressPercent: number;
  status: 'active' | 'completed' | 'paused';
}

export interface LessonItem {
  id: string;
  userId: string;
  courseId: string;
  title: string;
  durationMinutes?: number;
  isCompleted: boolean;
  completedAt?: string;
  sortOrder: number;
}

export interface StudySessionItem {
  id: string;
  userId: string;
  courseId?: string;
  lessonId?: string;
  title: string;
  startedAt: string;
  durationMinutes: number;
  pagesRead: number;
  notes?: string;
}

export interface LearningNoteItem {
  id: string;
  userId: string;
  courseId?: string;
  title: string;
  content: string;
  tags: string[];
}

export interface WorkoutExerciseSpec {
  name: string;
  category: string;
  sets: number;
  reps: string;
  weightKg?: number;
  restSeconds?: number;
  durationMinutes?: number;
  instructions?: string;
}

export interface WorkoutPlanItem {
  id: string;
  userId: string;
  name: string;
  description?: string;
  equipment?: string[];
  scheduleDays: Array<{
    dayOfWeek: number;
    title: string;
    isRestDay: boolean;
    reminderTime?: string;
    exercises: WorkoutExerciseSpec[];
  }>;
  isActive: boolean;
  aiGenerated: boolean;
}

export interface WorkoutSessionItem {
  id: string;
  userId: string;
  planId?: string;
  title: string;
  sessionDate: string;
  durationMinutes?: number;
  status: 'scheduled' | 'completed' | 'skipped';
  sets: Array<{
    exerciseName: string;
    setNumber: number;
    reps: number;
    weightKg: number;
    isPersonalRecord?: boolean;
  }>;
  notes?: string;
}

export interface BodyMeasurementItem {
  id: string;
  userId: string;
  measuredAt: string;
  weightKg?: number;
  heightCm?: number;
  waistCm?: number;
  chestCm?: number;
  armsCm?: number;
  bodyFatPct?: number;
  photoUrl?: string;
  notes?: string;
}

export interface ResourceItem {
  id: string;
  userId: string;
  resourceType: 'video' | 'image' | 'pdf' | 'document' | 'book' | 'article' | 'link' | 'note';
  title: string;
  description?: string;
  category: string;
  tags: string[];
  externalUrl?: string;
  noteContent?: string;
  filePath?: string;
  fileName?: string;
  mimeType?: string;
  byteSize?: number;
  deletedAt?: string;
}

export interface JournalEntryItem {
  id: string;
  userId: string;
  entryType:
    | 'daily_journal'
    | 'daily_review'
    | 'weekly_review'
    | 'monthly_review'
    | 'reflection'
    | 'lesson_learned'
    | 'achievement';
  title: string;
  content: string;
  entryDate: string;
  mood?: string;
  tags: string[];
  attachments?: AttachmentRef[];
  aiGenerated: boolean;
}

export type FailureCategory =
  | 'execution'
  | 'goal'
  | 'habit'
  | 'trading'
  | 'finance'
  | 'learning'
  | 'fitness'
  | 'personal';

export type FailureSeverity = 'minor' | 'moderate' | 'major' | 'critical';
export type FailureStatus = 'open' | 'analyzing' | 'resolved';
export type FailureLinkedModule = 'task' | 'goal' | 'habit' | 'trade' | 'prop_account' | 'manual';

export interface FailureRecord {
  id: string;
  userId: string;
  title: string;
  category: FailureCategory;
  severity: FailureSeverity;
  status: FailureStatus;
  occurredAt: string;
  rootCause: string;
  lessonLearned?: string;
  preventionPlan?: string;
  tags: string[];
  linkedModule?: FailureLinkedModule;
  linkedEntityId?: string;
  resolvedAt?: string;
  deletedAt?: string;
}

export interface CalendarEventItem {
  id: string;
  userId: string;
  title: string;
  description?: string;
  eventType: 'personal' | 'study' | 'workout' | 'deadline' | 'reminder';
  startAt: string;
  endAt: string;
  allDay: boolean;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  notificationType:
    | 'task_reminder'
    | 'habit_reminder'
    | 'project_deadline'
    | 'goal_milestone'
    | 'study_session'
    | 'workout_session'
    | 'financial_event';
  title: string;
  body: string;
  actionUrl?: string;
  isRead: boolean;
  scheduledFor: string;
  dedupeKey: string;
}

export interface ActivityLogItem {
  id: string;
  userId: string;
  module: string;
  entityId: string;
  action: string;
  summary: string;
  createdAt?: unknown;
}

export interface ConnectedAccountItem {
  id: string;
  userId: string;
  provider: 'waafipay' | 'salaam_bank' | 'metamask' | 'trust_wallet' | 'binance' | 'bybit';
  connectionKind: 'local_payment' | 'evm_wallet' | 'exchange_readonly' | 'manual_import';
  displayLabel: string;
  externalIdentifier?: string;
  encryptedCredentials?: string;
  status: 'pending_verification' | 'connected' | 'verification_failed' | 'disconnected';
  balancesSnapshot?: Array<{
    symbol: string;
    balance: string;
    usdValue?: string | null;
    chainName?: string;
  }>;
  lastSyncedAt?: string;
  lastError?: string;
}

export interface AIConversationItem {
  id: string;
  userId: string;
  title: string;
  coachMode: 'life_coach' | 'goal_planner' | 'daily_planner' | 'weekly_review' | 'fitness_coach';
  language: LanguageCode;
}

export interface AIMessageItem {
  id: string;
  userId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  proposedActions?: Array<{
    id: string;
    actionName: string;
    args: Record<string, unknown>;
    status: 'pending' | 'approved' | 'rejected';
  }>;
}
