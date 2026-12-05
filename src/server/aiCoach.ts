import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import { recordServerError } from './health.ts';

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-4-neon']);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const proposeGoalPlanTool: FunctionDeclaration = {
  name: 'propose_goal_plan',
  description:
    'Proposes a complete structured plan (goal, milestones, projects, tasks, and supporting habits) for user approval before saving.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      goalTitle: { type: Type.STRING },
      category: { type: Type.STRING },
      horizon: { type: Type.STRING, description: '30_days | 90_days | 1_year | 3_years | 5_years | 10_years | custom' },
      targetDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
      milestones: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            deadline: { type: Type.STRING },
          },
          required: ['title', 'deadline'],
        },
      },
      projects: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            deadline: { type: Type.STRING },
          },
          required: ['name'],
        },
      },
      tasks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            priority: { type: Type.STRING },
            dueDate: { type: Type.STRING },
          },
          required: ['title', 'priority'],
        },
      },
      habits: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            frequencyType: { type: Type.STRING },
            category: { type: Type.STRING },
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
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      description: { type: Type.STRING },
      priority: { type: Type.STRING, description: 'low | medium | high | critical' },
      dueDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
      category: { type: Type.STRING },
      goalId: { type: Type.STRING },
      projectId: { type: Type.STRING },
    },
    required: ['title', 'priority'],
  },
};

const proposeCreateHabitTool: FunctionDeclaration = {
  name: 'propose_create_habit',
  description: 'Proposes creating a new daily or recurring habit for user confirmation.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      category: { type: Type.STRING },
      frequencyType: { type: Type.STRING, description: 'daily | weekdays | custom_weekly | monthly | custom_interval' },
      targetDurationMinutes: { type: Type.NUMBER },
      priority: { type: Type.STRING },
    },
    required: ['name', 'category', 'frequencyType'],
  },
};

const proposeWorkoutPlanTool: FunctionDeclaration = {
  name: 'propose_workout_plan',
  description: 'Proposes a structured weekly workout plan adapted to equipment and fitness level.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      description: { type: Type.STRING },
      equipment: { type: Type.ARRAY, items: { type: Type.STRING } },
      scheduleDays: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            dayOfWeek: { type: Type.NUMBER, description: '0=Sun .. 6=Sat' },
            title: { type: Type.STRING },
            isRestDay: { type: Type.BOOLEAN },
            exercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  category: { type: Type.STRING },
                  sets: { type: Type.NUMBER },
                  reps: { type: Type.STRING },
                  restSeconds: { type: Type.NUMBER },
                  instructions: { type: Type.STRING },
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
    type: Type.OBJECT,
    properties: {
      entryType: { type: Type.STRING, description: 'daily_review | weekly_review | monthly_review' },
      title: { type: Type.STRING },
      content: { type: Type.STRING },
      entryDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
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
  const ai = getAiClient();
  const model =
    input.preferredModel && ALLOWED_MODELS.has(input.preferredModel)
      ? input.preferredModel
      : 'gemini-4-hydrogen';

  const langDirective =
    input.language === 'so'
      ? 'Respond fluently and naturally in Somali (Af-Soomaali). Keep technical JSON field keys untouched if calling tools.'
      : 'Respond clearly and professionally in English.';

  const modeDirectiveMap: Record<typeof input.coachMode, string> = {
    life_coach:
      'You are NEXORIS AI Life Coach. Connect daily actions to long-term goals using real user data.',
    goal_planner:
      'You are in 8-step Goal Planning mode. Analyze the user objective, propose realistic milestones, break into projects, generate tasks, suggest supporting habits and deadlines, and ALWAYS call `propose_goal_plan` so the user can approve before saving.',
    daily_planner:
      'You are in Daily Planning mode. Review upcoming/overdue tasks, deadlines, and scheduled habits from the context snapshot, spot conflicts, and propose a prioritized schedule.',
    weekly_review:
      'You are in Weekly/Monthly Review mode. Summarize actual completed vs failed tasks, goal progress, habit consistency, project progress, learning hours, and fitness activity from the context snapshot. Offer `propose_save_review` when asked to save.',
    fitness_coach:
      'You are NEXORIS AI Fitness Coach. Build beginner or progressive workout plans adapted to available equipment, suggest recovery periods, explain exercise form, and ALWAYS include a concise reminder that AI fitness guidance is not professional medical advice.',
  };

  const systemInstruction = [
    modeDirectiveMap[input.coachMode],
    langDirective,
    'STRICT ACCURACY RULES:',
    '1. Only cite goals, tasks, habits, projects, account balances, trades, study sessions, or workouts explicitly present in the provided JSON context snapshot.',
    '2. Clearly distinguish verified facts from your recommendations.',
    '3. Never claim an action has been saved or executed unless you state it is a proposal awaiting user confirmation.',
    '4. Never invent balances, trades, or external integration states.',
    `REAL USER CONTEXT SNAPSHOT (UTC ${new Date().toISOString()}):`,
    JSON.stringify(input.contextSnapshot),
  ].join('\n');

  const contents = [
    ...(input.history ?? []).map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.content }],
    })),
    {
      role: 'user',
      parts: [{ text: input.message }],
    },
  ];

  try {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        tools: [
          {
            functionDeclarations: [
              proposeGoalPlanTool,
              proposeCreateTaskTool,
              proposeCreateHabitTool,
              proposeWorkoutPlanTool,
              proposeSaveReviewTool,
            ],
          },
        ],
      },
    });

    const proposedActions = (response.functionCalls ?? []).map((fc, idx) => ({
      id: `act_${Date.now()}_${idx}`,
      actionName: fc.name ?? 'unknown_action',
      args: (fc.args ?? {}) as Record<string, unknown>,
      status: 'pending' as const,
    }));

    let replyText = response.text?.trim() ?? '';
    if (!replyText && proposedActions.length > 0) {
      replyText =
        input.language === 'so'
          ? 'Waxaan diyaariyay qorshe hawleed ku saleysan xogtaada dhabta ah. Fadlan dib u eeg oo ansixi tallaabooyinka hoose ka hor intaan la keydin.'
          : 'I have prepared a structured action proposal based on your workspace data. Please review and approve the proposed actions below before saving.';
    }

    return {
      reply: replyText,
      proposedActions,
      modelUsed: model,
    };
  } catch (err) {
    recordServerError('aiCoach', err);
    throw err;
  }
}
