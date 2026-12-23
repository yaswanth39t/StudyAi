import type { CSSProperties } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckSquare,
  FileText,
  Layers,
  MessageSquareText,
  Upload,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { NavRoute } from '../components/AppShell';
import { formatStudyTime, toDateObject } from '../utils/analytics';
import type {
  AnalyticsSummary,
  Flashcard,
  ProgressRecord,
  StudyMaterial,
  StudySchedule,
} from '../types/study';

interface DashboardPageProps {
  displayName: string;
  materials: StudyMaterial[];
  flashcards: Flashcard[];
  schedules: StudySchedule[];
  progress: ProgressRecord[];
  analytics: AnalyticsSummary;
  onNavigate: (route: NavRoute) => void;
  loading: boolean;
}

export function DashboardPage({
  displayName,
  materials,
  flashcards,
  schedules,
  progress,
  analytics,
  onNavigate,
  loading,
}: DashboardPageProps) {
  const firstName = displayName.split(' ')[0] || 'Student';

  // Upcoming incomplete study sessions across active schedules
  const upcomingSessions = schedules
    .flatMap((sched) =>
      sched.days.flatMap((day) =>
        day.sessions
          .filter((sess) => !sched.completedSessionIds.includes(sess.id))
          .map((sess) => ({
            scheduleTitle: sched.title,
            date: day.date,
            dayLabel: day.label,
            ...sess,
          })),
      ),
    )
    .slice(0, 5);

  const learningProgressPct =
    analytics.totalPlannedSessions > 0
      ? Math.round((analytics.completedSessions / analytics.totalPlannedSessions) * 100)
      : flashcards.length > 0
        ? Math.round(
            (flashcards.filter((c) => c.status === 'known').length / flashcards.length) * 100,
          )
        : 0;

  return (
    <div className="space-y-8">
      {/* Welcome & Quick Actions */}
      <section className="crystal-rise flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-300/45 dark:border-blue-200/10">
        <div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Personalised learning workspace
          </p>
          <h2 className="mt-1 font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Welcome back, {firstName}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('materials')}
            className="crystal-btn-primary touch-press inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Study Material</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('materials')}
            className="crystal-btn-secondary touch-press inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Generate Summary</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('flashcards')}
            className="crystal-btn-secondary touch-press inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Create Flashcards</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('quiz')}
            className="crystal-btn-secondary touch-press inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>Start Quiz</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="crystal-btn-secondary touch-press inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            <span>Create Study Plan</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="crystal-btn-secondary touch-press inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-200 whitespace-nowrap"
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span>Ask AI Tutor</span>
          </button>
        </div>
      </section>

      {/* Metrics Strip — 100% live from stored records */}
      <section aria-label="Study metrics" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Study Materials', value: String(materials.length) },
          { label: 'Flashcards', value: String(flashcards.length) },
          { label: 'Quizzes Completed', value: String(analytics.totalQuizzes) },
          {
            label: 'Average Score',
            value: analytics.totalQuizzes > 0 ? `${analytics.averageScore}%` : '—',
          },
          { label: 'Study Time', value: formatStudyTime(analytics.totalStudyMinutes) },
          { label: 'Learning Progress', value: `${learningProgressPct}%` },
        ].map((stat, idx) => (
          <div
            key={stat.label}
            style={{ '--rise-delay': `${idx * 40}ms` } as CSSProperties}
            className="crystal-card crystal-card-interactive crystal-sheen crystal-rise rounded-2xl p-4"
          >
            <p className="text-xs text-slate-600 dark:text-slate-400">{stat.label}</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {loading ? '…' : stat.value}
            </p>
          </div>
        ))}
      </section>

      {/* Main Analytics Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Quiz Score Trend */}
        <div
          style={{ '--rise-delay': '120ms' } as CSSProperties}
          className="lg:col-span-8 crystal-card crystal-rise rounded-2xl p-6 flex flex-col"
        >
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Quiz Score Trend
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Performance across your graded attempts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="touch-press inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline whitespace-nowrap"
            >
              <span>Full analytics</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {analytics.quizHistory.length === 0 ? (
            <div className="flex-1 min-h-[220px] crystal-card-subtle flex flex-col items-center justify-center text-center px-6 py-8 rounded-xl">
              <CheckSquare className="h-6 w-6 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No completed quizzes yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                Upload a study document and take your first quiz to see your score trend and weak topics.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('quiz')}
                className="crystal-btn-primary touch-press mt-4 rounded-xl px-4 py-2 text-xs font-medium text-white"
              >
                Start First Quiz
              </button>
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.quizHistory} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashScoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366F1" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#6366F1" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0E1525',
                      borderColor: 'rgba(148,163,184,0.2)',
                      borderRadius: '8px',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                    formatter={(val) => [`${val}%`, 'Score']}
                  />
                  <Area type="monotone" dataKey="scorePercent" stroke="#6366F1" strokeWidth={2} fill="url(#dashScoreFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Weakest Topics */}
        <div
          style={{ '--rise-delay': '160ms' } as CSSProperties}
          className="lg:col-span-4 crystal-card crystal-rise rounded-2xl p-6 flex flex-col"
        >
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Weakest Topics
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mb-5">
            Topics below 60% accuracy need extra review
          </p>

          {analytics.weakTopics.length === 0 ? (
            <div className="flex-1 crystal-card-subtle flex flex-col items-center justify-center text-center py-6 px-4 rounded-xl">
              <BookOpen className="h-5 w-5 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {analytics.totalQuizzes === 0 ? 'Waiting for quiz data' : 'No weak topics flagged'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {analytics.totalQuizzes === 0
                  ? 'Weak topics appear automatically after a graded quiz.'
                  : 'All assessed topics are at or above 60% accuracy.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200/70 dark:divide-slate-800/70 flex-1">
              {analytics.weakTopics.slice(0, 5).map((tp) => {
                const pct = Math.round(tp.accuracy * 100);
                return (
                  <li key={tp.topic} className="py-3 first:pt-0">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {tp.topic}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-rose-600 dark:text-rose-400 shrink-0">
                        {pct}% · Weak
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-rose-500" style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Upcoming Study Sessions & Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div
          style={{ '--rise-delay': '200ms' } as CSSProperties}
          className="crystal-card crystal-rise rounded-2xl p-6"
        >
          <div className="flex items-center justify-between gap-4 mb-4">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Upcoming Study Sessions
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="touch-press text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline whitespace-nowrap"
            >
              Open Planner
            </button>
          </div>
          {upcomingSessions.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              No upcoming sessions scheduled. Create an adaptive study plan to get daily sessions.
            </p>
          ) : (
            <ul className="divide-y divide-slate-300/40 dark:divide-blue-200/10">
              {upcomingSessions.map((sess, i) => (
                <li key={`${sess.id}-${i}`} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {sess.label}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {sess.date} · {sess.dayLabel} · {sess.scheduleTitle}
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                    {sess.durationMinutes} min
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div
          style={{ '--rise-delay': '240ms' } as CSSProperties}
          className="crystal-card crystal-rise rounded-2xl p-6"
        >
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-4">
            Recent Activities
          </h3>
          {progress.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Your uploads, summaries, flashcards, and quiz completions will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {progress.slice(0, 6).map((item) => {
                const dt = toDateObject(item.createdAt);
                return (
                  <li key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.label}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.topic ? `${item.topic} · ` : ''}
                        {dt
                          ? dt.toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })
                          : 'Just now'}
                      </p>
                    </div>
                    {item.durationMinutes > 0 && (
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {item.durationMinutes}m
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
