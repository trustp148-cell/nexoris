import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, Circle, Pause, Play, Plus, Square } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { addDaysYmd, getUserLocalDateString } from '../engines/habits';
import type {
  CourseItem,
  LearningNoteItem,
  LessonItem,
  StudySessionItem,
} from '../types/nexoris';

const TECH_CATEGORIES = [
  'Web Development',
  'Programming Languages',
  'Software Architecture',
  'Cloud & DevOps',
  'AI / Machine Learning',
  'Cybersecurity',
  'Databases & Backend',
];

const ISLAMIC_CATEGORIES = [
  'Quran & Tafsir',
  'Tajweed',
  'Hadith',
  'Fiqh',
  'Aqidah',
  'Seerah',
  'Arabic Language',
];

export const LearningPage: React.FC = () => {
  const { workspace, updateWorkspace, timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: courses, createItem: createCourse, updateItem: updateCourse } =
    useUserCollection<CourseItem>('courses', 150);
  const { items: lessons, createItem: createLesson, updateItem: updateLesson } =
    useUserCollection<LessonItem>('lessons', 500);
  const { items: sessions, createItem: createSession } =
    useUserCollection<StudySessionItem>('studySessions', 300);
  const { items: notes, createItem: createNote } =
    useUserCollection<LearningNoteItem>('learningNotes', 200);
  const { items: learningGoals, createItem: createLearningGoal } = useUserCollection<{
    id: string;
    userId: string;
    title: string;
    categoryName: string;
    targetHours?: number;
    targetDate?: string;
    status: 'active' | 'completed' | 'paused';
  }>('learningGoals', 100);

  const [tab, setTab] = useState<'courses' | 'sessions' | 'notes' | 'analytics'>('courses');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  // Live Study Timer
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerTitle, setTimerTitle] = useState('Focused Study Session');

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setTimerSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Forms
  const [itemType, setItemType] = useState<'course' | 'book'>('course');
  const [catGroup, setCatGroup] = useState<'Technology' | 'Islamic Studies' | 'Custom'>('Technology');
  const [catName, setCatName] = useState(TECH_CATEGORIES[0]);
  const [customCat, setCustomCat] = useState('');
  const [title, setTitle] = useState('');
  const [instructor, setInstructor] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');

  // Session form
  const [sessTitle, setSessTitle] = useState('');
  const [sessCourseId, setSessCourseId] = useState('');
  const [sessMinutes, setSessMinutes] = useState('45');
  const [sessPages, setSessPages] = useState('0');
  const [sessNotes, setSessNotes] = useState('');

  // Note form
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');

  // Learning goal form
  const [lgTitle, setLgTitle] = useState('');
  const [lgCat, setLgCat] = useState(TECH_CATEGORIES[0]);
  const [lgHours, setLgHours] = useState('40');

  const allCategoryOptions = useMemo(() => {
    if (catGroup === 'Technology') return TECH_CATEGORIES;
    if (catGroup === 'Islamic Studies') return ISLAMIC_CATEGORIES;
    return workspace?.customLearningCategories ?? [];
  }, [catGroup, workspace]);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? courses[0] ?? null;

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    await createCourse(
      {
        itemType,
        categoryGroup: catGroup,
        categoryName: catName || 'General',
        title: title.trim(),
        instructor: instructor.trim() || undefined,
        totalPages: totalPages ? Number(totalPages) : undefined,
        startDate: todayYmd,
        progressPercent: 0,
        status: 'active',
      },
      { module: 'learning', action: 'created', summary: `Added ${itemType}: ${title.trim()}` },
    );
    setTitle('');
    setInstructor('');
    setTotalPages('');
    setCourseModalOpen(false);
  };

  const toggleLesson = async (lesson: LessonItem) => {
    const nextDone = !lesson.isCompleted;
    await updateLesson(lesson.id, {
      isCompleted: nextDone,
      completedAt: nextDone ? new Date().toISOString() : undefined,
    });
    const courseLessons = lessons.filter((l) => l.courseId === lesson.courseId);
    const doneCount = courseLessons.filter((l) => (l.id === lesson.id ? nextDone : l.isCompleted)).length;
    const pct = courseLessons.length === 0 ? 0 : Math.round((doneCount / courseLessons.length) * 100);
    await updateCourse(lesson.courseId, {
      progressPercent: pct,
      status: pct === 100 ? 'completed' : 'active',
    });
  };

  const stopAndSaveTimer = async () => {
    setTimerRunning(false);
    const mins = Math.max(1, Math.round(timerSeconds / 60));
    await createSession(
      {
        courseId: selectedCourse?.id,
        title: timerTitle.trim() || 'Focused Study Session',
        startedAt: new Date().toISOString(),
        durationMinutes: mins,
        pagesRead: 0,
      },
      { module: 'learning', action: 'study_logged', summary: `Logged ${mins}m study session` },
    );
    setTimerSeconds(0);
  };

  const dailyStudyChart = useMemo(() => {
    const rows: Array<{ day: string; hours: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = addDaysYmd(todayYmd, -i);
      const mins = sessions
        .filter((s) => s.startedAt.startsWith(d))
        .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
      rows.push({ day: d.slice(5), hours: Number((mins / 60).toFixed(2)) });
    }
    return rows;
  }, [sessions, todayYmd]);

  const totalHours = useMemo(
    () => Number((sessions.reduce((acc, s) => acc + (s.durationMinutes || 0), 0) / 60).toFixed(1)),
    [sessions],
  );
  const totalPagesRead = useMemo(
    () => sessions.reduce((acc, s) => acc + (s.pagesRead || 0), 0),
    [sessions],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Learning Management</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Technology, Islamic Studies & custom knowledge tracks · {totalHours}h logged · {totalPagesRead} pages read.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            + Study Goal
          </button>
          <button
            type="button"
            onClick={() => setSessionModalOpen(true)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            Log Session
          </button>
          <button
            type="button"
            onClick={() => setCourseModalOpen(true)}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Course / Book
          </button>
        </div>
      </div>

      {/* Live Study Timer Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <span className="font-mono text-xl font-bold tabular-nums">
            {String(Math.floor(timerSeconds / 3600)).padStart(2, '0')}:
            {String(Math.floor((timerSeconds % 3600) / 60)).padStart(2, '0')}:
            {String(timerSeconds % 60).padStart(2, '0')}
          </span>
          <input
            value={timerTitle}
            onChange={(e) => setTimerTitle(e.target.value)}
            className="flex-1 max-w-sm px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTimerRunning((r) => !r)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {timerRunning ? 'Pause' : 'Start Timer'}
          </button>
          {timerSeconds > 0 && (
            <button
              type="button"
              onClick={() => void stopAndSaveTimer()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white"
            >
              <Square className="w-3.5 h-3.5" />
              Save Session
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 w-fit">
        {(
          [
            { id: 'courses', label: 'Courses & Books' },
            { id: 'sessions', label: 'Study Sessions' },
            { id: 'notes', label: 'Learning Notes' },
            { id: 'analytics', label: 'Analytics & Goals' },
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

      {tab === 'courses' && (
        courses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
            No courses or books added yet. Start building your Tech & Islamic Studies library.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="space-y-3">
              {courses.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setSelectedCourseId(c.id)}
                  className={`cursor-pointer rounded-xl border p-4 ${
                    selectedCourse?.id === c.id
                      ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="text-xs text-slate-500">
                    {c.itemType.toUpperCase()} · {c.categoryGroup} · {c.categoryName}
                  </div>
                  <div className="text-sm font-semibold mt-0.5">{c.title}</div>
                  <div className="mt-2 flex items-center justify-between text-xs tabular-nums">
                    <span>{c.status}</span>
                    <span className="font-semibold text-indigo-600">{c.progressPercent}%</span>
                  </div>
                </div>
              ))}
            </div>

            {selectedCourse && (
              <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <div className="text-xs text-slate-500">
                    {selectedCourse.categoryGroup} · {selectedCourse.categoryName}
                    {selectedCourse.instructor ? ` · ${selectedCourse.instructor}` : ''}
                  </div>
                  <h2 className="text-xl font-display font-bold mt-1">{selectedCourse.title}</h2>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">Lessons & Chapters Checklist</h3>
                  <div className="flex gap-2">
                    <input
                      value={lessonTitle}
                      onChange={(e) => setLessonTitle(e.target.value)}
                      placeholder="Add lesson or chapter title..."
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!lessonTitle.trim()) return;
                        void createLesson({
                          courseId: selectedCourse.id,
                          title: lessonTitle.trim(),
                          isCompleted: false,
                          sortOrder: lessons.filter((l) => l.courseId === selectedCourse.id).length + 1,
                        });
                        setLessonTitle('');
                      }}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white"
                    >
                      Add
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {lessons
                      .filter((l) => l.courseId === selectedCourse.id)
                      .sort((a, b) => a.sortOrder - b.sortOrder)
                      .map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => void toggleLesson(l)}
                          className="w-full py-2.5 flex items-center gap-2.5 text-left text-sm"
                        >
                          {l.isCompleted ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className={l.isCompleted ? 'line-through text-slate-400' : ''}>
                            {l.title}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )
      )}

      {tab === 'sessions' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No study sessions logged yet.</p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">{s.title}</div>
                  <div className="text-xs text-slate-500">
                    {s.startedAt.slice(0, 10)} · {s.pagesRead} pages read
                  </div>
                </div>
                <div className="text-sm font-mono font-semibold tabular-nums">
                  {s.durationMinutes} min
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'notes' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setNoteModalOpen(true)}
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              New Note
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {notes.length === 0 ? (
              <div className="col-span-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
                No study notes saved yet.
              </div>
            ) : (
              notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
                >
                  <h3 className="text-base font-semibold">{n.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                    {n.content}
                  </p>
                  {n.tags.length > 0 && (
                    <div className="text-[11px] text-slate-500">{n.tags.join(' · ')}</div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">14-Day Study Hours</h2>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyStudyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="hours" name="Hours" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Learning Goals</h2>
            {learningGoals.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No learning goals added yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {learningGoals.map((lg) => (
                  <div key={lg.id} className="py-2.5 flex justify-between text-xs">
                    <span className="font-semibold">{lg.title}</span>
                    <span className="text-slate-500">
                      {lg.categoryName} · Target {lg.targetHours || 0}h · {lg.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Course / Book Modal */}
      <Modal open={courseModalOpen} onClose={() => setCourseModalOpen(false)} title="Add Course or Book">
        <form onSubmit={(e) => void handleCreateCourse(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value as 'course' | 'book')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="course">Course</option>
                <option value="book">Book / Kitab</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category Track</label>
              <select
                value={catGroup}
                onChange={(e) => {
                  const grp = e.target.value as typeof catGroup;
                  setCatGroup(grp);
                  if (grp === 'Technology') setCatName(TECH_CATEGORIES[0]);
                  else if (grp === 'Islamic Studies') setCatName(ISLAMIC_CATEGORIES[0]);
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="Technology">Technology (7 tracks)</option>
                <option value="Islamic Studies">Islamic Studies (7 tracks)</option>
                <option value="Custom">Custom Category</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {allCategoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Add Custom Category</label>
              <div className="flex gap-1">
                <input
                  value={customCat}
                  onChange={(e) => setCustomCat(e.target.value)}
                  placeholder="e.g., Leadership"
                  className="flex-1 px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const clean = customCat.trim();
                    if (!clean) return;
                    await updateWorkspace({
                      customLearningCategories: [...(workspace?.customLearningCategories ?? []), clean],
                    });
                    setCatGroup('Custom');
                    setCatName(clean);
                    setCustomCat('');
                  }}
                  className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Instructor / Author</label>
              <input
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Total Pages (Optional)</label>
              <input
                type="number"
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCourseModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Session Modal */}
      <Modal open={sessionModalOpen} onClose={() => setSessionModalOpen(false)} title="Log Study Session" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await createSession({
              courseId: sessCourseId || undefined,
              title: sessTitle.trim(),
              startedAt: new Date().toISOString(),
              durationMinutes: Math.max(1, Number(sessMinutes) || 30),
              pagesRead: Math.max(0, Number(sessPages) || 0),
              notes: sessNotes.trim() || undefined,
            });
            setSessTitle('');
            setSessNotes('');
            setSessionModalOpen(false);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Session Title</label>
            <input
              required
              value={sessTitle}
              onChange={(e) => setSessTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Course / Book (Optional)</label>
            <select
              value={sessCourseId}
              onChange={(e) => setSessCourseId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="">General Study</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Minutes</label>
              <input
                type="number"
                min={1}
                required
                value={sessMinutes}
                onChange={(e) => setSessMinutes(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pages Read</label>
              <input
                type="number"
                min={0}
                value={sessPages}
                onChange={(e) => setSessPages(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSessionModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Session
            </button>
          </div>
        </form>
      </Modal>

      {/* Learning Note Modal */}
      <Modal open={noteModalOpen} onClose={() => setNoteModalOpen(false)} title="Create Learning Note">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await createNote({
              title: noteTitle.trim(),
              content: noteContent.trim(),
              tags: noteTags
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            });
            setNoteTitle('');
            setNoteContent('');
            setNoteTags('');
            setNoteModalOpen(false);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Note Title</label>
            <input
              required
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Content</label>
            <textarea
              required
              rows={5}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Tags (comma separated)</label>
            <input
              value={noteTags}
              onChange={(e) => setNoteTags(e.target.value)}
              placeholder="tafsir, architecture, typescript"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNoteModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Note
            </button>
          </div>
        </form>
      </Modal>

      {/* Study Goal Modal */}
      <Modal open={goalModalOpen} onClose={() => setGoalModalOpen(false)} title="New Learning Goal" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await createLearningGoal({
              title: lgTitle.trim(),
              categoryName: lgCat,
              targetHours: Number(lgHours) || 20,
              status: 'active',
            });
            setLgTitle('');
            setGoalModalOpen(false);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Goal Title</label>
            <input
              required
              value={lgTitle}
              onChange={(e) => setLgTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={lgCat}
                onChange={(e) => setLgCat(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {[...TECH_CATEGORIES, ...ISLAMIC_CATEGORIES].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Hours</label>
              <input
                type="number"
                value={lgHours}
                onChange={(e) => setLgHours(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGoalModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Create
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
