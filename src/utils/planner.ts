import type { StudyDayPlan, StudySession, TopicWeight } from '../types/study';

export const DEFAULT_NO_HISTORY_WEIGHT = 1.5;
export const WEAK_TOPIC_THRESHOLD = 0.6;
export const STRONG_TOPIC_THRESHOLD = 0.8;

/**
 * Adaptive priority weighting formula:
 * w = 1 + 2 * (1 - a), where a in [0, 1].
 * Topics with no quiz history receive a default weight of 1.5.
 */
export function computeTopicWeight(accuracy: number | null): number {
  if (accuracy === null || Number.isNaN(accuracy)) {
    return DEFAULT_NO_HISTORY_WEIGHT;
  }
  const clamped = Math.max(0, Math.min(1, accuracy));
  return Number((1 + 2 * (1 - clamped)).toFixed(4));
}

/**
 * Largest-remainder (Hamilton) method to distribute totalSessions
 * strictly proportionally to weights while ensuring integer counts summing to totalSessions.
 */
export function allocateSessionsLargestRemainder(
  weights: number[],
  totalSessions: number,
): number[] {
  if (weights.length === 0 || totalSessions <= 0) {
    return weights.map(() => 0);
  }
  const safeWeights = weights.map((w) => (w > 0 ? w : 1));
  const weightSum = safeWeights.reduce((acc, w) => acc + w, 0);

  const quotas = safeWeights.map((w) => (w / weightSum) * totalSessions);
  const floors = quotas.map((q) => Math.floor(q));
  let remainder = totalSessions - floors.reduce((acc, f) => acc + f, 0);

  const order = quotas
    .map((q, idx) => ({ idx, frac: q - Math.floor(q), weight: safeWeights[idx] }))
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : b.weight - a.weight));

  const result = [...floors];
  for (let i = 0; i < remainder; i++) {
    result[order[i % order.length].idx] += 1;
  }
  return result;
}

/**
 * Interleave topic indices so consecutive sessions avoid repeating the same topic whenever possible.
 */
export function interleaveSessions(
  allocations: Array<{ topic: string; count: number }>,
): string[] {
  const remaining = allocations
    .filter((a) => a.count > 0)
    .map((a) => ({ topic: a.topic, count: a.count }));

  const sequence: string[] = [];
  let lastTopic = '';

  while (remaining.some((item) => item.count > 0)) {
    remaining.sort((a, b) => b.count - a.count);
    let pickIndex = remaining.findIndex((item) => item.count > 0 && item.topic !== lastTopic);
    if (pickIndex === -1) {
      pickIndex = remaining.findIndex((item) => item.count > 0);
    }
    const chosen = remaining[pickIndex];
    sequence.push(chosen.topic);
    chosen.count -= 1;
    lastTopic = chosen.topic;
  }
  return sequence;
}

export interface GenerateScheduleInput {
  title: string;
  examDate: string; // YYYY-MM-DD
  hoursPerDay: number;
  sessionDurationMinutes?: number;
  topics: string[];
  topicAccuracies?: Record<string, number>; // topic -> 0..1
  todayDate?: string; // YYYY-MM-DD override for deterministic testing
}

export interface GeneratedScheduleResult {
  title: string;
  examDate: string;
  hoursPerDay: number;
  sessionDurationMinutes: number;
  topics: string[];
  topicWeights: TopicWeight[];
  days: StudyDayPlan[];
  totalSessions: number;
  warning?: string;
}

function parseLocalDate(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatUtcDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addUtcDays(dt: Date, days: number): Date {
  const copy = new Date(dt.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function getTodayUtcDateString(): string {
  const now = new Date();
  return formatUtcDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
}

export function generateAdaptiveStudySchedule(
  input: GenerateScheduleInput,
): GeneratedScheduleResult {
  const cleanedTopics = Array.from(
    new Set(input.topics.map((t) => t.trim()).filter((t) => t.length > 0)),
  ).slice(0, 40);

  if (cleanedTopics.length === 0) {
    throw new Error('Please provide at least one topic to build your study schedule.');
  }

  const todayStr = input.todayDate ?? getTodayUtcDateString();
  const todayDt = parseLocalDate(todayStr);
  const examDt = parseLocalDate(input.examDate);

  if (!todayDt || !examDt) {
    throw new Error('Please enter a valid exam date in YYYY-MM-DD format.');
  }

  const msPerDay = 86400000;
  const diffDays = Math.round((examDt.getTime() - todayDt.getTime()) / msPerDay);

  if (diffDays < 0) {
    throw new Error('The selected exam date is in the past. Please choose today or a future date.');
  }

  const sessionDuration = Math.max(15, Math.min(180, Math.round(input.sessionDurationMinutes || 30)));
  const hoursPerDay = Math.max(0.5, Math.min(16, Number(input.hoursPerDay)));
  const sessionsPerDay = Math.max(1, Math.floor((hoursPerDay * 60) / sessionDuration));

  const accuracyMap = new Map<string, number>();
  if (input.topicAccuracies) {
    for (const [key, val] of Object.entries(input.topicAccuracies)) {
      accuracyMap.set(key.trim().toLowerCase(), val);
    }
  }

  const rawWeights = cleanedTopics.map((topic) => {
    const acc = accuracyMap.has(topic.toLowerCase()) ? accuracyMap.get(topic.toLowerCase())! : null;
    const weight = computeTopicWeight(acc);
    const status: 'weak' | 'neutral' | 'strong' =
      acc === null ? 'neutral' : acc < WEAK_TOPIC_THRESHOLD ? 'weak' : acc >= STRONG_TOPIC_THRESHOLD ? 'strong' : 'neutral';
    return { topic, accuracy: acc, weight, status };
  });

  const warnings: string[] = [];

  // Limit schedule horizon to keep plans focused and within Firestore bounds
  let totalAvailableDays = diffDays === 0 ? 1 : diffDays;
  if (totalAvailableDays > 90) {
    totalAvailableDays = 90;
    warnings.push('Schedule capped at 90 days before the exam. Regenerate as your exam approaches for updated pacing.');
  }

  // Dedicated revision day is the final day before the exam (or day 1 if exam is today/tomorrow)
  const studyDayCount = Math.max(0, totalAvailableDays - 1);
  const studySessionsTotal = studyDayCount * sessionsPerDay;

  if (diffDays === 0) {
    warnings.push('Your exam is today. A condensed revision and mock quiz schedule has been prepared.');
  } else if (diffDays === 1) {
    warnings.push('Your exam is tomorrow. Only a dedicated revision day and full mock quiz fit before the exam.');
  }

  if (studySessionsTotal > 0 && studySessionsTotal < cleanedTopics.length) {
    warnings.push(
      `Limited study time detected (${studySessionsTotal} study session${studySessionsTotal === 1 ? '' : 's'} for ${cleanedTopics.length} topics). Highest-priority weak topics are scheduled first.`,
    );
  }

  // Allocate study sessions proportionally via largest-remainder method
  const allocatedCounts =
    studySessionsTotal > 0
      ? allocateSessionsLargestRemainder(
          rawWeights.map((w) => w.weight),
          studySessionsTotal,
        )
      : rawWeights.map(() => 0);

  const topicWeights: TopicWeight[] = rawWeights.map((w, idx) => ({
    topic: w.topic,
    accuracy: w.accuracy,
    weight: w.weight,
    allocatedSessions: allocatedCounts[idx],
    allocatedMinutes: allocatedCounts[idx] * sessionDuration,
    status: w.status,
  }));

  const interleavedQueue = interleaveSessions(
    topicWeights.map((tw) => ({ topic: tw.topic, count: tw.allocatedSessions })),
  );

  const days: StudyDayPlan[] = [];
  let cursor = 0;

  for (let d = 0; d < studyDayCount; d++) {
    const dt = addUtcDays(todayDt, d);
    const dateStr = formatUtcDate(dt);
    const daySessions: StudySession[] = [];

    for (let s = 0; s < sessionsPerDay && cursor < interleavedQueue.length; s++) {
      const topic = interleavedQueue[cursor++];
      daySessions.push({
        id: `d${d + 1}-s${s + 1}`,
        topic,
        durationMinutes: sessionDuration,
        kind: 'study',
        label: `Deep review: ${topic}`,
      });
    }

    days.push({
      dayIndex: d + 1,
      date: dateStr,
      label: `Day ${d + 1}`,
      isRevisionDay: false,
      totalMinutes: daySessions.reduce((acc, item) => acc + item.durationMinutes, 0),
      sessions: daySessions,
    });
  }

  // Dedicated Revision Day right before the exam, ending with a full Mock Quiz
  const revisionDayDate = formatUtcDate(addUtcDays(todayDt, studyDayCount));
  const revisionSessions: StudySession[] = [];
  const revisionSlotCount = Math.max(2, sessionsPerDay);
  const weakAndTopTopics = [...topicWeights]
    .sort((a, b) => b.weight - a.weight)
    .map((tw) => tw.topic);

  for (let s = 0; s < revisionSlotCount - 1; s++) {
    const topic = weakAndTopTopics[s % weakAndTopTopics.length];
    revisionSessions.push({
      id: `rev-s${s + 1}`,
      topic,
      durationMinutes: sessionDuration,
      kind: 'revision',
      label: `Rapid revision: ${topic}`,
    });
  }

  // End revision day with a full mock quiz
  revisionSessions.push({
    id: `rev-mock`,
    topic: 'All Topics',
    durationMinutes: Math.max(sessionDuration, 45),
    kind: 'mock_quiz',
    label: 'Full Mock Quiz & Mistake Review',
  });

  days.push({
    dayIndex: studyDayCount + 1,
    date: revisionDayDate,
    label: diffDays === 0 ? 'Exam Day Prep' : 'Revision Day',
    isRevisionDay: true,
    totalMinutes: revisionSessions.reduce((acc, item) => acc + item.durationMinutes, 0),
    sessions: revisionSessions,
  });

  const totalSessions = days.reduce((acc, day) => acc + day.sessions.length, 0);

  return {
    title: input.title.trim() || 'Adaptive Exam Plan',
    examDate: input.examDate,
    hoursPerDay,
    sessionDurationMinutes: sessionDuration,
    topics: cleanedTopics,
    topicWeights: topicWeights.sort((a, b) => b.weight - a.weight),
    days,
    totalSessions,
    ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
  };
}
