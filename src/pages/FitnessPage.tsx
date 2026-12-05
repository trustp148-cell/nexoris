import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bot, Dumbbell, Plus, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { ProtectedImage } from '../components/ProtectedImage';
import { uploadUserFile } from '../lib/api';
import { getUserLocalDateString } from '../engines/habits';
import type {
  BodyMeasurementItem,
  WorkoutPlanItem,
  WorkoutSessionItem,
} from '../types/nexoris';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const FitnessPage: React.FC = () => {
  const { timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: plans, createItem: createPlan } = useUserCollection<WorkoutPlanItem>('workoutPlans', 50);
  const { items: sessions, createItem: createSession } =
    useUserCollection<WorkoutSessionItem>('workoutSessions', 200);
  const { items: measurements, createItem: createMeasurement } =
    useUserCollection<BodyMeasurementItem>('bodyMeasurements', 200);

  const [tab, setTab] = useState<'overview' | 'plans' | 'log' | 'body'>('overview');
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [bodyModalOpen, setBodyModalOpen] = useState(false);

  // Workout Builder state
  const [planName, setPlanName] = useState('');
  const [equipmentInput, setEquipmentInput] = useState('Dumbbells, Pull-up Bar');
  const [selectedDay, setSelectedDay] = useState(1);
  const [dayTitle, setDayTitle] = useState('Upper Body Strength');
  const [isRestDay, setIsRestDay] = useState(false);
  const [exName, setExName] = useState('');
  const [exSets, setExSets] = useState('3');
  const [exReps, setExReps] = useState('10');
  const [scheduleDays, setScheduleDays] = useState<WorkoutPlanItem['scheduleDays']>([]);

  // Log Session state
  const [sessTitle, setSessTitle] = useState('');
  const [sessDuration, setSessDuration] = useState('45');
  const [setList, setSetList] = useState<WorkoutSessionItem['sets']>([]);
  const [logEx, setLogEx] = useState('Bench Press');
  const [logReps, setLogReps] = useState('10');
  const [logWeight, setLogWeight] = useState('60');
  const [logPR, setLogPR] = useState(false);

  // Body Measurement state
  const [weightKg, setWeightKg] = useState('');
  const [waistCm, setWaistCm] = useState('');
  const [bodyFatPct, setBodyFatPct] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const addDayToSchedule = () => {
    setScheduleDays((prev) => {
      const filtered = prev.filter((d) => d.dayOfWeek !== selectedDay);
      return [
        ...filtered,
        {
          dayOfWeek: selectedDay,
          title: isRestDay ? 'Active Recovery / Rest' : dayTitle.trim() || DAYS[selectedDay],
          isRestDay,
          exercises:
            !isRestDay && exName.trim()
              ? [
                  {
                    name: exName.trim(),
                    category: 'strength',
                    sets: Number(exSets) || 3,
                    reps: exReps || '10',
                  },
                ]
              : [],
        },
      ].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    });
    setExName('');
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    await createPlan(
      {
        name: planName.trim(),
        equipment: equipmentInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        scheduleDays,
        isActive: true,
        aiGenerated: false,
      },
      { module: 'fitness', action: 'plan_created', summary: `Created workout plan: ${planName.trim()}` },
    );
    setPlanName('');
    setScheduleDays([]);
    setPlanModalOpen(false);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    await createSession(
      {
        title: sessTitle.trim() || 'Workout Session',
        sessionDate: todayYmd,
        durationMinutes: Number(sessDuration) || 40,
        status: 'completed',
        sets: setList,
      },
      { module: 'fitness', action: 'workout_logged', summary: `Completed workout: ${sessTitle.trim()}` },
    );
    setSessTitle('');
    setSetList([]);
    setSessionModalOpen(false);
  };

  const weightChart = useMemo(
    () =>
      [...measurements]
        .filter((m) => typeof m.weightKg === 'number')
        .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
        .map((m) => ({ date: m.measuredAt, weightKg: m.weightKg })),
    [measurements],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Fitness & Health</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Workout plans, weekly schedules, set/rep/weight PR tracking, and private body metrics.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/ai-coach"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <Bot className="w-3.5 h-3.5" />
            AI Fitness Coach
          </Link>
          <button
            type="button"
            onClick={() => setPlanModalOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <Plus className="w-3.5 h-3.5" />
            Workout Plan
          </button>
          <button
            type="button"
            onClick={() => setSessionModalOpen(true)}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            <Dumbbell className="w-3.5 h-3.5" />
            Log Workout
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 w-fit">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'plans', label: 'Workout Plans' },
            { id: 'log', label: 'Workout History' },
            { id: 'body', label: 'Body & Progress Photos' },
          ] as const
        ).map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setTab(tb.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === tb.id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Training Summary</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Active Workout Plans</span>
                <span className="font-semibold tabular-nums">{plans.filter((p) => p.isActive).length}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Completed Sessions</span>
                <span className="font-semibold tabular-nums">
                  {sessions.filter((s) => s.status === 'completed').length}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-500">Latest Weight</span>
                <span className="font-semibold tabular-nums">
                  {weightChart.length > 0 ? `${weightChart[weightChart.length - 1].weightKg} kg` : '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Body Weight Trend (kg)</h2>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={weightChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="weightKg" stroke="#10b981" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {tab === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {plans.length === 0 ? (
            <div className="col-span-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
              No workout plans built yet. Create a custom split or generate one via the AI Fitness Coach.
            </div>
          ) : (
            plans.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <div>
                  <h3 className="text-base font-semibold">{p.name}</h3>
                  <div className="text-xs text-slate-500">
                    {p.aiGenerated ? 'AI Generated · ' : ''}
                    {p.equipment?.join(', ') || 'Bodyweight'}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {p.scheduleDays.map((d) => (
                    <div key={d.dayOfWeek} className="text-xs p-2 rounded bg-slate-50 dark:bg-slate-800/70">
                      <span className="font-semibold">{DAYS[d.dayOfWeek]}:</span> {d.title}
                      {!d.isRestDay && d.exercises.length > 0 && (
                        <span className="text-slate-500 ml-2">
                          ({d.exercises.map((ex) => `${ex.name} ${ex.sets}x${ex.reps}`).join(', ')})
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'log' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No workout sessions logged yet.</p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold">{s.title}</div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {s.sessionDate} · {s.durationMinutes || 0} min
                  </div>
                </div>
                <div className="text-xs text-slate-500">
                  {s.sets.map((st, idx) => (
                    <span key={idx} className="mr-3">
                      {st.exerciseName}: {st.reps}x{st.weightKg}kg{st.isPersonalRecord ? ' (PR)' : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'body' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setBodyModalOpen(true)}
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Measurements / Photo
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {measurements.length === 0 ? (
              <div className="col-span-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
                No body measurements recorded yet.
              </div>
            ) : (
              measurements.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2"
                >
                  {m.photoUrl && (
                    <ProtectedImage
                      src={m.photoUrl}
                      alt={`Progress ${m.measuredAt}`}
                      className="w-full h-44 object-cover rounded-lg"
                    />
                  )}
                  <div className="text-xs font-semibold tabular-nums">{m.measuredAt}</div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    Weight: {m.weightKg ?? '—'} kg · Waist: {m.waistCm ?? '—'} cm · BF:{' '}
                    {m.bodyFatPct ?? '—'}%
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Workout Plan Builder Modal */}
      <Modal open={planModalOpen} onClose={() => setPlanModalOpen(false)} title="Build Workout Plan">
        <form onSubmit={(e) => void handleSavePlan(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Plan Name</label>
            <input
              required
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="e.g., 4-Day Hypertrophy & Conditioning"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Available Equipment</label>
            <input
              value={equipmentInput}
              onChange={(e) => setEquipmentInput(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-semibold">Add Schedule Day</div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={selectedDay}
                onChange={(e) => setSelectedDay(Number(e.target.value))}
                className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {DAYS.map((d, idx) => (
                  <option key={d} value={idx}>
                    {d}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={isRestDay}
                  onChange={(e) => setIsRestDay(e.target.checked)}
                />
                Rest / Recovery Day
              </label>
            </div>
            {!isRestDay && (
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={dayTitle}
                  onChange={(e) => setDayTitle(e.target.value)}
                  placeholder="Day focus"
                  className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <input
                  value={exName}
                  onChange={(e) => setExName(e.target.value)}
                  placeholder="Key Exercise"
                  className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <div className="flex gap-1">
                  <input
                    value={exSets}
                    onChange={(e) => setExSets(e.target.value)}
                    className="w-12 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    value={exReps}
                    onChange={(e) => setExReps(e.target.value)}
                    className="w-14 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={addDayToSchedule}
              className="px-3 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700"
            >
              + Add Day to Plan ({scheduleDays.length} days)
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPlanModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Plan
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Workout Session Modal */}
      <Modal open={sessionModalOpen} onClose={() => setSessionModalOpen(false)} title="Log Workout Session">
        <form onSubmit={(e) => void handleSaveSession(e)} className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-xs font-medium mb-1">Session Title</label>
              <input
                required
                value={sessTitle}
                onChange={(e) => setSessTitle(e.target.value)}
                placeholder="Push Day"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Minutes</label>
              <input
                type="number"
                value={sessDuration}
                onChange={(e) => setSessDuration(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-semibold">Add Exercise Set</div>
            <div className="grid grid-cols-4 gap-2">
              <input
                value={logEx}
                onChange={(e) => setLogEx(e.target.value)}
                placeholder="Exercise"
                className="col-span-2 px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <input
                type="number"
                value={logReps}
                onChange={(e) => setLogReps(e.target.value)}
                placeholder="Reps"
                className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <input
                type="number"
                value={logWeight}
                onChange={(e) => setLogWeight(e.target.value)}
                placeholder="kg"
                className="px-2 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" checked={logPR} onChange={(e) => setLogPR(e.target.checked)} />
                Personal Record (PR)
              </label>
              <button
                type="button"
                onClick={() => {
                  setSetList((prev) => [
                    ...prev,
                    {
                      exerciseName: logEx.trim() || 'Exercise',
                      setNumber: prev.length + 1,
                      reps: Number(logReps) || 10,
                      weightKg: Number(logWeight) || 0,
                      isPersonalRecord: logPR,
                    },
                  ]);
                  setLogPR(false);
                }}
                className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700"
              >
                + Add Set ({setList.length})
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSessionModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Complete Workout
            </button>
          </div>
        </form>
      </Modal>

      {/* Body Measurement Modal */}
      <Modal open={bodyModalOpen} onClose={() => setBodyModalOpen(false)} title="Log Body Measurement" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await createMeasurement({
              measuredAt: todayYmd,
              weightKg: weightKg ? Number(weightKg) : undefined,
              waistCm: waistCm ? Number(waistCm) : undefined,
              bodyFatPct: bodyFatPct ? Number(bodyFatPct) : undefined,
              photoUrl: photoUrl || undefined,
            });
            setWeightKg('');
            setWaistCm('');
            setBodyFatPct('');
            setPhotoUrl('');
            setBodyModalOpen(false);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Weight (kg)</label>
              <input
                type="number"
                step="0.1"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Waist (cm)</label>
              <input
                type="number"
                step="0.1"
                value={waistCm}
                onChange={(e) => setWaistCm(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Body Fat %</label>
              <input
                type="number"
                step="0.1"
                value={bodyFatPct}
                onChange={(e) => setBodyFatPct(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
            <Upload className="w-3.5 h-3.5" />
            <span>{photoUrl ? 'Progress Photo Uploaded' : 'Upload Private Progress Photo'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const up = await uploadUserFile(f);
                setPhotoUrl(up.filePath);
              }}
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBodyModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
