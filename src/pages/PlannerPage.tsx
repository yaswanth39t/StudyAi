import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Circle,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type { StudySchedule } from '../types/study';

interface PlannerPageProps {
  schedules: StudySchedule[];
  allTopics: string[];
  topicAccuracyMap: Record<string, number>;
  onCreatePlan: (input: {
    title: string;
    examDate: string;
    hoursPerDay: number;
    sessionDurationMinutes: number;
    topics: string[];
  }) => Promise<StudySchedule>;
  onToggleSession: (
    schedule: StudySchedule,
    sessionId: string,
    durationMinutes: number,
    topic: string,
  ) => Promise<void>;
  onDeletePlan: (scheduleId: string) => Promise<void>;
}

function defaultFutureDate(daysAhead: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysAhead);
  return dt.toISOString().slice(0, 10);
}

export function PlannerPage({
  schedules,
  allTopics,
  topicAccuracyMap,
  onCreatePlan,
  onToggleSession,
  onDeletePlan,
}: PlannerPageProps) {
  const [title, setTitle] = useState('Upcoming Exam Plan');
  const [examDate, setExamDate] = useState(() => defaultFutureDate(7));
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [sessionDuration, setSessionDuration] = useState(30);
  const [topicsText, setTopicsText] = useState(() => allTopics.slice(0, 6).join(', '));
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(schedules[0]?.id ?? null);

  const activePlan =
    schedules.find((s) => s.id === selectedPlanId) ?? schedules[0] ?? null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const topics = topicsText
      .split(/[,;\n]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (topics.length === 0) {
      setError('Enter at least one topic separated by commas.');
      return;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (examDate < todayStr) {
      setError('The exam date cannot be in the past. Please select today or a future date.');
      return;
    }

    setCreating(true);
    try {
      const saved = await onCreatePlan({
        title: title.trim() || 'Adaptive Exam Plan',
        examDate,
        hoursPerDay,
        sessionDurationMinutes: sessionDuration,
        topics,
      });
      setSelectedPlanId(saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create study schedule.');
    } finally {
      setCreating(false);
    }
  };

  const addDetectedTopics = () => {
    const existing = new Set(
      topicsText
        .split(/[,;\n]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    );
    allTopics.forEach((t) => existing.add(t));
    setTopicsText(Array.from(existing).join(', '));
  };

  return (
    <div className="space-y-6">
      {/* Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="crystal-card crystal-rise rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
              Generate an adaptive study schedule
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Prioritizes weak topics via{' '}
              <code className="font-mono text-xs text-indigo-600 dark:text-indigo-300">
                w = 1 + 2(1 - a)
              </code>{' '}
              and allocates sessions with the largest-remainder method.
            </p>
          </div>
          {allTopics.length > 0 && (
            <button
              type="button"
              onClick={addDetectedTopics}
              className="touch-press inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Use extracted topics ({allTopics.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label htmlFor="pl-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Plan title
            </label>
            <input
              id="pl-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Final Exam Preparation"
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pl-date" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Exam date
            </label>
            <input
              id="pl-date"
              type="date"
              required
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pl-hours" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Hours / day
              </label>
              <input
                id="pl-hours"
                type="number"
                step={0.5}
                min={0.5}
                max={16}
                required
                value={hoursPerDay}
                onChange={(e) => setHoursPerDay(Number(e.target.value) || 1)}
                className="crystal-input w-full rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="pl-duration" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Session (m)
              </label>
              <input
                id="pl-duration"
                type="number"
                step={5}
                min={15}
                max={180}
                required
                value={sessionDuration}
                onChange={(e) => setSessionDuration(Number(e.target.value) || 30)}
                className="crystal-input w-full rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="lg:col-span-4">
            <label htmlFor="pl-topics" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Topics to study (comma-separated)
            </label>
            <input
              id="pl-topics"
              type="text"
              required
              value={topicsText}
              onChange={(e) => setTopicsText(e.target.value)}
              placeholder="Dynamic Programming, Graph Theory, Operating Systems, SQL Indexing"
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
            {Object.keys(topicAccuracyMap).length > 0 && (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Using live quiz accuracy for {Object.keys(topicAccuracyMap).length} assessed topic(s). Unassessed topics default to weight 1.5.
              </p>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/12 backdrop-blur-sm px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={creating}
          className="crystal-btn-primary touch-press inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60"
        >
          {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
          <span>{creating ? 'Building Schedule…' : 'Create Study Plan'}</span>
        </button>
      </form>

      {/* Saved Plans Tabs */}
      {schedules.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {schedules.map((sched) => {
            const active = activePlan?.id === sched.id;
            return (
              <button
                key={sched.id}
                type="button"
                onClick={() => setSelectedPlanId(sched.id)}
                className={`touch-press rounded-xl border px-3.5 py-2 text-xs font-medium ${
                  active
                    ? 'border-indigo-400/65 bg-indigo-500/16 dark:bg-indigo-400/20 text-indigo-700 dark:text-indigo-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]'
                    : 'crystal-btn-secondary text-slate-600 dark:text-slate-300'
                }`}
              >
                {sched.title} · Exam {sched.examDate}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Plan Detail */}
      {!activePlan ? (
        <div className="crystal-card crystal-rise rounded-2xl py-14 px-6 text-center">
          <CalendarClock className="mx-auto h-7 w-7 text-slate-400 mb-3" />
          <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            No study plan created yet
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Enter your exam date, daily study hours, and topics above to generate an interleaved adaptive schedule.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="crystal-card crystal-rise rounded-2xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  {activePlan.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Exam {activePlan.examDate} · {activePlan.hoursPerDay}h/day ·{' '}
                  {activePlan.sessionDurationMinutes}-min sessions ·{' '}
                  <span className="font-mono tabular-nums">
                    {activePlan.completedSessionIds.length}/{activePlan.totalSessions} completed
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void onDeletePlan(activePlan.id);
                  setSelectedPlanId(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Plan</span>
              </button>
            </div>

            {activePlan.warning && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{activePlan.warning}</span>
              </div>
            )}

            {/* Topic Weight Table */}
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                    <th className="pb-2 font-medium">Topic</th>
                    <th className="pb-2 font-medium text-right">Quiz Accuracy</th>
                    <th className="pb-2 font-medium text-right">Priority Weight</th>
                    <th className="pb-2 font-medium text-right">Study Sessions</th>
                    <th className="pb-2 font-medium text-right">Allocated Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                  {activePlan.topicWeights.map((tw) => (
                    <tr key={tw.topic}>
                      <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {tw.topic}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                        {tw.accuracy === null ? 'No history' : `${Math.round(tw.accuracy * 100)}%`}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-xs">
                        <span
                          className={
                            tw.status === 'weak'
                              ? 'text-rose-600 dark:text-rose-400 font-medium'
                              : tw.status === 'strong'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-700 dark:text-slate-300'
                          }
                        >
                          {tw.weight.toFixed(2)}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                        {tw.allocatedSessions}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                        {tw.allocatedMinutes}m
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Day-by-Day Interleaved Schedule */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {activePlan.days.map((day) => {
              const doneInDay = day.sessions.filter((s) =>
                activePlan.completedSessionIds.includes(s.id),
              ).length;
              return (
                <div
                  key={day.date}
                  className={`crystal-card-interactive crystal-rise rounded-2xl border p-5 flex flex-col backdrop-blur-xl ${
                    day.isRevisionDay
                      ? 'border-indigo-400/55 bg-indigo-100/55 dark:bg-indigo-950/42 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_1px_0_rgba(224,238,255,0.2)]'
                      : 'crystal-card'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-300/40 dark:border-blue-200/10">
                    <div>
                      <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {day.label}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {day.date} · {day.totalMinutes} min
                        {day.isRevisionDay ? ' · Dedicated Revision' : ''}
                      </p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {doneInDay}/{day.sessions.length}
                    </span>
                  </div>

                  <ul className="mt-3 space-y-2 flex-1">
                    {day.sessions.map((sess) => {
                      const done = activePlan.completedSessionIds.includes(sess.id);
                      return (
                        <li key={sess.id}>
                          <button
                            type="button"
                            onClick={() =>
                              void onToggleSession(
                                activePlan,
                                sess.id,
                                sess.durationMinutes,
                                sess.topic,
                              )
                            }
                            className={`touch-press w-full text-left flex items-start gap-2.5 rounded-xl px-2.5 py-2 ${
                              done
                                ? 'bg-emerald-500/14 text-slate-500 dark:text-slate-400'
                                : 'hover:bg-white/55 dark:hover:bg-white/6'
                            }`}
                          >
                            {done ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                            ) : (
                              <Circle className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-xs font-medium ${
                                  done
                                    ? 'line-through text-slate-500 dark:text-slate-400'
                                    : sess.kind === 'mock_quiz'
                                      ? 'text-indigo-700 dark:text-indigo-300'
                                      : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {sess.label}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                                {sess.durationMinutes} min
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
