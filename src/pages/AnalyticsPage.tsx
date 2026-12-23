import type { CSSProperties } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { AnalyticsSummary, QuizAttempt } from '../types/study';
import { formatStudyTime, toDateObject } from '../utils/analytics';

interface AnalyticsPageProps {
  analytics: AnalyticsSummary;
  attempts: QuizAttempt[];
}

export function AnalyticsPage({ analytics, attempts }: AnalyticsPageProps) {
  const topicBarData = analytics.topicAccuracy.map((t) => ({
    topic: t.topic.length > 18 ? `${t.topic.slice(0, 17)}…` : t.topic,
    accuracyPct: Math.round(t.accuracy * 100),
    isWeak: t.isWeak,
  }));

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total Quizzes', value: String(analytics.totalQuizzes) },
          { label: 'Average Score', value: analytics.totalQuizzes ? `${analytics.averageScore}%` : '—' },
          { label: 'Best Score', value: analytics.totalQuizzes ? `${analytics.bestScore}%` : '—' },
          { label: 'Latest Score', value: analytics.totalQuizzes ? `${analytics.latestScore}%` : '—' },
          {
            label: 'Improvement',
            value:
              analytics.totalQuizzes >= 2
                ? `${analytics.scoreImprovement > 0 ? '+' : ''}${analytics.scoreImprovement}%`
                : '—',
          },
          { label: 'Study Consistency', value: `${analytics.studyConsistencyPercent}%` },
        ].map((item, idx) => (
          <div
            key={item.label}
            style={{ '--rise-delay': `${idx * 40}ms` } as CSSProperties}
            className="crystal-card crystal-card-interactive crystal-sheen crystal-rise rounded-2xl p-4"
          >
            <p className="text-xs text-slate-600 dark:text-slate-400">{item.label}</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {item.value}
            </p>
          </div>
        ))}
      </section>

      {/* Secondary Stats */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="crystal-card crystal-card-interactive crystal-rise rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-600 dark:text-slate-400">Completed Study Sessions</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {analytics.completedSessions} / {analytics.totalPlannedSessions}
            </p>
          </div>
          <span className="text-xs text-slate-500">All plans</span>
        </div>

        <div className="crystal-card crystal-card-interactive crystal-rise rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-600 dark:text-slate-400">Total Study Time</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {formatStudyTime(analytics.totalStudyMinutes)}
            </p>
          </div>
          <span className="text-xs text-slate-500">{analytics.activeStudyDays} active day(s)</span>
        </div>

        <div className="crystal-card crystal-card-interactive crystal-rise rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-600 dark:text-slate-400">Current Study Streak</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {analytics.streakDays} day{analytics.streakDays === 1 ? '' : 's'}
            </p>
          </div>
          <span className="text-xs text-slate-500">Rolling 14-day view</span>
        </div>
      </section>

      {/* Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="crystal-card crystal-rise rounded-2xl p-6">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Score Trend Line
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
            Chronological quiz accuracy percentage
          </p>
          {analytics.quizHistory.length === 0 ? (
            <div className="h-[260px] flex flex-col items-center justify-center text-center text-slate-500">
              <BarChart3 className="h-6 w-6 mb-2 text-slate-400" />
              <p className="text-sm">Complete quizzes to chart your score progression.</p>
            </div>
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.quizHistory} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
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
                  <Line
                    type="monotone"
                    dataKey="scorePercent"
                    stroke="#6366F1"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#6366F1' }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="crystal-card crystal-rise rounded-2xl p-6">
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Topic-Wise Accuracy
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
            Topics below 60% are highlighted as weak
          </p>
          {topicBarData.length === 0 ? (
            <div className="h-[260px] flex flex-col items-center justify-center text-center text-slate-500">
              <BarChart3 className="h-6 w-6 mb-2 text-slate-400" />
              <p className="text-sm">Topic accuracy appears once you submit a quiz.</p>
            </div>
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topicBarData} margin={{ top: 8, right: 16, left: -16, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                  <XAxis dataKey="topic" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0E1525',
                      borderColor: 'rgba(148,163,184,0.2)',
                      borderRadius: '8px',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                    formatter={(val) => [`${val}%`, 'Accuracy']}
                  />
                  <Bar dataKey="accuracyPct" radius={[6, 6, 0, 0]}>
                    {topicBarData.map((entry, idx) => (
                      <Cell
                        key={`${entry.topic}-${idx}`}
                        fill={entry.isWeak ? '#F43F5E' : entry.accuracyPct >= 80 ? '#10B981' : '#6366F1'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Strong vs Weak Topics */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="crystal-card crystal-rise rounded-2xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
            Strong Topics (≥ 80%)
          </h3>
          {analytics.strongTopics.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No strong topics recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200/60 dark:divide-slate-800/60 mt-3">
              {analytics.strongTopics.map((t) => (
                <li key={t.topic} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{t.topic}</span>
                  <span className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
                    {Math.round(t.accuracy * 100)}% ({t.correct}/{t.total})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="crystal-card crystal-rise rounded-2xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
            Weak Topics (&lt; 60%)
          </h3>
          {analytics.weakTopics.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No weak topics currently flagged.</p>
          ) : (
            <ul className="divide-y divide-slate-200/60 dark:divide-slate-800/60 mt-3">
              {analytics.weakTopics.map((t) => (
                <li key={t.topic} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{t.topic}</span>
                  <span className="font-mono text-xs tabular-nums text-rose-600 dark:text-rose-400">
                    {Math.round(t.accuracy * 100)}% ({t.correct}/{t.total})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Complete Quiz History Table */}
      <section className="crystal-card crystal-rise rounded-2xl p-6">
        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-4">
          Quiz History
        </h3>
        {attempts.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No quiz attempts recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                  <th className="pb-2.5 font-medium">Quiz</th>
                  <th className="pb-2.5 font-medium">Difficulty</th>
                  <th className="pb-2.5 font-medium">Date</th>
                  <th className="pb-2.5 font-medium text-right">Questions</th>
                  <th className="pb-2.5 font-medium text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                {attempts.map((a) => {
                  const dt = toDateObject(a.createdAt);
                  return (
                    <tr key={a.id}>
                      <td className="py-3 font-medium text-slate-900 dark:text-slate-100">
                        {a.quizTitle}
                      </td>
                      <td className="py-3 text-xs text-slate-500 capitalize">
                        {a.difficulty ?? 'medium'}
                      </td>
                      <td className="py-3 text-xs text-slate-500">
                        {dt ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-xs">
                        {a.correctCount}/{a.totalQuestions}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums font-medium">
                        {a.scorePercent}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
