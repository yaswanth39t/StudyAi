import type {
  AnalyticsSummary,
  ProgressRecord,
  QuizAttempt,
  StudySchedule,
  TopicPerformance,
} from '../types/study';
import { STRONG_TOPIC_THRESHOLD, WEAK_TOPIC_THRESHOLD } from './planner';

export function toDateObject(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' || typeof value === 'number') {
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    try {
      const dt = (value as { toDate: () => Date }).toDate();
      return Number.isNaN(dt.getTime()) ? null : dt;
    } catch {
      return null;
    }
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value && typeof (value as { seconds?: unknown }).seconds === 'number') {
    return new Date((value as { seconds: number }).seconds * 1000);
  }
  return null;
}

function toDayKey(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeTopicAccuracyMap(attempts: QuizAttempt[]): Record<string, number> {
  const totals = new Map<string, { correct: number; total: number }>();
  for (const attempt of attempts) {
    for (const tp of attempt.topicPerformance ?? []) {
      const key = tp.topic.trim();
      if (!key) continue;
      const cur = totals.get(key) ?? { correct: 0, total: 0 };
      cur.correct += tp.correct;
      cur.total += tp.total;
      totals.set(key, cur);
    }
  }
  const result: Record<string, number> = {};
  for (const [topic, stats] of totals.entries()) {
    if (stats.total > 0) {
      result[topic] = Number((stats.correct / stats.total).toFixed(4));
    }
  }
  return result;
}

export function computeAnalyticsSummary(
  attempts: QuizAttempt[],
  schedules: StudySchedule[],
  progress: ProgressRecord[],
): AnalyticsSummary {
  const sortedAttempts = [...attempts].sort((a, b) => {
    const tA = toDateObject(a.createdAt)?.getTime() ?? 0;
    const tB = toDateObject(b.createdAt)?.getTime() ?? 0;
    return tA - tB;
  });

  const totalQuizzes = sortedAttempts.length;
  const averageScore =
    totalQuizzes > 0
      ? Number(
          (
            sortedAttempts.reduce((acc, a) => acc + (a.scorePercent || 0), 0) /
            totalQuizzes
          ).toFixed(1),
        )
      : 0;
  const bestScore =
    totalQuizzes > 0
      ? Number(Math.max(...sortedAttempts.map((a) => a.scorePercent || 0)).toFixed(1))
      : 0;
  const latestScore =
    totalQuizzes > 0
      ? Number((sortedAttempts[totalQuizzes - 1].scorePercent || 0).toFixed(1))
      : 0;
  const firstScore =
    totalQuizzes > 0
      ? Number((sortedAttempts[0].scorePercent || 0).toFixed(1))
      : 0;
  const scoreImprovement =
    totalQuizzes >= 2 ? Number((latestScore - firstScore).toFixed(1)) : 0;

  const quizHistory = sortedAttempts.map((a, idx) => {
    const dt = toDateObject(a.createdAt);
    return {
      id: a.id,
      dateLabel: dt
        ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        : `Quiz ${idx + 1}`,
      timestamp: dt ? dt.getTime() : idx,
      quizTitle: a.quizTitle,
      scorePercent: a.scorePercent,
      correctCount: a.correctCount,
      totalQuestions: a.totalQuestions,
    };
  });

  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const attempt of sortedAttempts) {
    for (const tp of attempt.topicPerformance ?? []) {
      const name = tp.topic.trim() || 'General';
      const cur = topicMap.get(name) ?? { correct: 0, total: 0 };
      cur.correct += tp.correct;
      cur.total += tp.total;
      topicMap.set(name, cur);
    }
  }

  const topicAccuracy: TopicPerformance[] = Array.from(topicMap.entries())
    .map(([topic, stats]) => {
      const accuracy = stats.total > 0 ? stats.correct / stats.total : 0;
      return {
        topic,
        correct: stats.correct,
        total: stats.total,
        accuracy: Number(accuracy.toFixed(4)),
        isWeak: accuracy < WEAK_TOPIC_THRESHOLD,
      };
    })
    .sort((a, b) => b.accuracy - a.accuracy);

  const strongTopics = topicAccuracy.filter((t) => t.accuracy >= STRONG_TOPIC_THRESHOLD);
  const weakTopics = topicAccuracy.filter((t) => t.accuracy < WEAK_TOPIC_THRESHOLD);

  const completedSessions = schedules.reduce(
    (acc, s) => acc + (s.completedSessionIds?.length ?? 0),
    0,
  );
  const totalPlannedSessions = schedules.reduce(
    (acc, s) => acc + (s.totalSessions ?? 0),
    0,
  );

  const progressMinutes = progress.reduce(
    (acc, p) => acc + (typeof p.durationMinutes === 'number' ? p.durationMinutes : 0),
    0,
  );
  const quizMinutes = Math.round(
    sortedAttempts.reduce((acc, a) => acc + (a.durationSeconds ?? 0), 0) / 60,
  );
  const totalStudyMinutes = Math.max(progressMinutes, progressMinutes + quizMinutes - progressMinutes);

  // Study consistency over the last 14 days
  const activeDayKeys = new Set<string>();
  for (const p of progress) {
    const dt = toDateObject(p.createdAt);
    if (dt) activeDayKeys.add(toDayKey(dt));
  }
  for (const a of sortedAttempts) {
    const dt = toDateObject(a.createdAt);
    if (dt) activeDayKeys.add(toDayKey(dt));
  }

  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let activeInLast14 = 0;
  for (let i = 0; i < 14; i++) {
    const dt = new Date(todayUtc.getTime() - i * 86400000);
    if (activeDayKeys.has(toDayKey(dt))) {
      activeInLast14 += 1;
    }
  }
  const studyConsistencyPercent = Math.round((activeInLast14 / 14) * 100);

  let streakDays = 0;
  for (let i = 0; i < 60; i++) {
    const dt = new Date(todayUtc.getTime() - i * 86400000);
    if (activeDayKeys.has(toDayKey(dt))) {
      streakDays += 1;
    } else if (i === 0) {
      // Allow streak to stay alive if user hasn't studied yet today
      continue;
    } else {
      break;
    }
  }

  return {
    totalQuizzes,
    averageScore,
    bestScore,
    latestScore,
    scoreImprovement,
    quizHistory,
    topicAccuracy,
    strongTopics,
    weakTopics,
    completedSessions,
    totalPlannedSessions,
    totalStudyMinutes: progressMinutes + quizMinutes,
    studyConsistencyPercent,
    activeStudyDays: activeDayKeys.size,
    streakDays,
  };
}

export function formatStudyTime(minutes: number): string {
  if (!minutes || minutes <= 0) return '0m';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}
