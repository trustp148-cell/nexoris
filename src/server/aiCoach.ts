import { z } from 'zod';
import { recordServerError } from './health.ts';

type FunctionDeclaration = { name: string; description?: string; parameters: Record<string, any> };
const ALLOWED_MODELS = new Set(['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini']);

function toOpenAISchema(value: any): any {
  if (Array.isArray(value)) return value.map(toOpenAISchema);
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, any> = {};
  for (const [key, child] of Object.entries(value)) out[key] = toOpenAISchema(child);
  const types: Record<string, string> = { OBJECT: 'object', STRING: 'string', ARRAY: 'array', NUMBER: 'number', BOOLEAN: 'boolean' };
  if (typeof out.type === 'string' && types[out.type]) out.type = types[out.type];
  return out;
}

function getOpenAIKey(): string {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY is not configured in server secrets.');
  return key;
}

const proposeGoalPlanTool: FunctionDeclaration = {
  name: 'propose_goal_plan',
  description:
    'Proposes a complete structured plan (goal, milestones, projects, tasks, and supporting habits) for user approval before saving.',
  parameters: {
    type: 'OBJECT',
    properties: {
      goalTitle: { type: 'STRING' },
      category: { type: 'STRING' },
      horizon: { type: 'STRING', description: '30_days | 90_days | 1_year | 3_years | 5_years | 10_years | custom' },
      targetDate: { type: 'STRING', description: 'YYYY-MM-DD' },
      milestones: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            deadline: { type: 'STRING' },
          },
          required: ['title', 'deadline'],
        },
      },
      projects: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            deadline: { type: 'STRING' },
          },
          required: ['name'],
        },
      },
      tasks: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            priority: { type: 'STRING' },
            dueDate: { type: 'STRING' },
          },
          required: ['title', 'priority'],
        },
      },
      habits: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            frequencyType: { type: 'STRING' },
            category: { type: 'STRING' },
          },
          required: ['name', 'frequencyType', 'category'],
        },
      },
    },
    required: ['goalTitle', 'category', 'horizon', 'targetDate', 'milestones', 'tasks', 'habits'],
  },
};

const proposeCreateTaskTool: FunctionDeclaration = {
  name: 'propose_create_task',
  description: 'Proposes creating a new task for user confirmation.',
  parameters: {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING' },
      description: { type: 'STRING' },
      priority: { type: 'STRING', description: 'low | medium | high | critical' },
      dueDate: { type: 'STRING', description: 'YYYY-MM-DD' },
      category: { type: 'STRING' },
      goalId: { type: 'STRING' },
      projectId: { type: 'STRING' },
    },
    required: ['title', 'priority'],
  },
};

const proposeCreateHabitTool: FunctionDeclaration = {
  name: 'propose_create_habit',
  description: 'Proposes creating a new daily or recurring habit for user confirmation.',
  parameters: {
    type: 'OBJECT',
    properties: {
      name: { type: 'STRING' },
      category: { type: 'STRING' },
      frequencyType: { type: 'STRING', description: 'daily | weekdays | custom_weekly | monthly | custom_interval' },
      targetDurationMinutes: { type: 'NUMBER' },
      priority: { type: 'STRING' },
    },
    required: ['name', 'category', 'frequencyType'],
  },
};

const proposeWorkoutPlanTool: FunctionDeclaration = {
  name: 'propose_workout_plan',
  description: 'Proposes a structured weekly workout plan adapted to equipment and fitness level.',
  parameters: {
    type: 'OBJECT',
    properties: {
      name: { type: 'STRING' },
      description: { type: 'STRING' },
      equipment: { type: 'ARRAY', items: { type: 'STRING' } },
      scheduleDays: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            dayOfWeek: { type: 'NUMBER', description: '0=Sun .. 6=Sat' },
            title: { type: 'STRING' },
            isRestDay: { type: 'BOOLEAN' },
            exercises: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  category: { type: 'STRING' },
                  sets: { type: 'NUMBER' },
                  reps: { type: 'STRING' },
                  restSeconds: { type: 'NUMBER' },
                  instructions: { type: 'STRING' },
                },
                required: ['name', 'category', 'sets', 'reps'],
              },
            },
          },
          required: ['dayOfWeek', 'title', 'isRestDay', 'exercises'],
        },
      },
    },
    required: ['name', 'scheduleDays'],
  },
};

const proposeSaveReviewTool: FunctionDeclaration = {
  name: 'propose_save_review',
  description: 'Proposes saving a generated daily, weekly, or monthly review to the private Journal.',
  parameters: {
    type: 'OBJECT',
    properties: {
      entryType: { type: 'STRING', description: 'daily_review | weekly_review | monthly_review' },
      title: { type: 'STRING' },
      content: { type: 'STRING' },
      entryDate: { type: 'STRING', description: 'YYYY-MM-DD' },
    },
    required: ['entryType', 'title', 'content', 'entryDate'],
  },
};

export const aiChatSchema = z.object({
  message: z.string().min(1).max(8000),
  coachMode: z.enum(['life_coach', 'goal_planner', 'daily_planner', 'weekly_review', 'fitness_coach']),
  language: z.enum(['en', 'so']),
  preferredModel: z.string().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      }),
    )
    .max(20)
    .optional(),
  contextSnapshot: z.record(z.string(), z.unknown()),
});

export async function runAICoachTurn(input: z.infer<typeof aiChatSchema>) {
  const apiKey = getOpenAIKey();
  const model = input.preferredModel && ALLOWED_MODELS.has(input.preferredModel)
    ? input.preferredModel
    : (process.env.OPENAI_MODEL && ALLOWED_MODELS.has(process.env.OPENAI_MODEL) ? process.env.OPENAI_MODEL : 'gpt-4.1-mini');

  const langDirective = input.language === 'so'
    ? 'Respond fluently and naturally in Somali (Af-Soomaali). Keep technical JSON field keys untouched if calling tools.'
    : 'Respond clearly and professionally in English.';

  const modeDirectiveMap: Record<typeof input.coachMode, string> = {
    life_coach: 'You are NEXORIS AI Life Coach. Connect daily actions to long-term goals using real user data.',
    goal_planner: 'You are in 8-step Goal Planning mode. Analyze the user objective, propose realistic milestones, break into projects, generate tasks, suggest supporting habits and deadlines, and ALWAYS call propose_goal_plan so the user can approve before saving.',
    daily_planner: 'You are in Daily Planning mode. Review upcoming/overdue tasks, deadlines, and scheduled habits from the context snapshot, spot conflicts, and propose a prioritized schedule.',
    weekly_review: 'You are in Weekly/Monthly Review mode. Summarize actual completed vs failed tasks, goal progress, habit consistency, project progress, learning hours, and fitness activity from the context snapshot. Offer propose_save_review when asked to save.',
    fitness_coach: 'You are NEXORIS AI Fitness Coach. Build beginner or progressive workout plans adapted to available equipment, suggest recovery periods, explain exercise form, and ALWAYS include a concise reminder that AI fitness guidance is not professional medical advice.',
  };

  const systemInstruction = [
    modeDirectiveMap[input.coachMode], langDirective, 'STRICT ACCURACY RULES:',
    '1. Only cite goals, tasks, habits, projects, account balances, trades, study sessions, or workouts explicitly present in the provided JSON context snapshot.',
    '2. Clearly distinguish verified facts from your recommendations.',
    '3. Never claim an action has been saved or executed unless you state it is a proposal awaiting user confirmation.',
    '4. Never invent balances, trades, or external integration states.',
    'REAL USER CONTEXT SNAPSHOT (UTC ' + new Date().toISOString() + '):',
    JSON.stringify(input.contextSnapshot),
  ].join('\\n');

  const declarations = [proposeGoalPlanTool, proposeCreateTaskTool, proposeCreateHabitTool, proposeWorkoutPlanTool, proposeSaveReviewTool];
  const messages = [
    { role: 'system', content: systemInstruction },
    ...(input.history ?? []).map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: input.message },
  ];

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        tools: declarations.map((fn) => ({
          type: 'function',
          function: { name: fn.name, description: fn.description, parameters: toOpenAISchema(fn.parameters) },
        })),
        tool_choice: 'auto',
        parallel_tool_calls: true,
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error('OpenAI request failed (' + response.status + '): ' + detail.slice(0, 500));
    }
    const payload = await response.json() as any;
    const message = payload.choices?.[0]?.message;
    const proposedActions = (message?.tool_calls ?? []).map((call: any, idx: number) => {
      let args: Record<string, unknown> = {};
      try { args = JSON.parse(call.function?.arguments || '{}'); }
      catch { throw new Error('AI returned invalid action arguments.'); }
      return { id: 'act_' + Date.now() + '_' + idx, actionName: call.function?.name ?? 'unknown_action', args, status: 'pending' as const };
    });
    let replyText = typeof message?.content === 'string' ? message.content.trim() : '';
    if (!replyText && proposedActions.length > 0) {
      replyText = input.language === 'so'
        ? 'Waxaan diyaariyay qorshe hawleed ku saleysan xogtaada dhabta ah. Fadlan dib u eeg oo ansixi tallaabooyinka hoose ka hor intaan la keydin.'
        : 'I have prepared a structured action proposal based on your workspace data. Please review and approve the proposed actions below before saving.';
    }
    return { reply: replyText, proposedActions, modelUsed: model };
  } catch (err) {
    recordServerError('aiCoach', err);
    throw err;
  }
}
