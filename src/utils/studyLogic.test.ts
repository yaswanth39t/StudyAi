import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateSessionsLargestRemainder,
  computeTopicWeight,
  generateAdaptiveStudySchedule,
  interleaveSessions,
} from './planner';
import { gradeQuizAttempt, isAnswerCorrect, validateMcqOptions } from './quizLogic';
import { computeAnalyticsSummary, computeTopicAccuracyMap, formatStudyTime } from './analytics';
import type { ProgressRecord, QuizAttempt, QuizQuestionFull, StudySchedule } from '../types/study';

test('adaptive topic priority formula w = 1 + 2(1 - a)', () => {
  assert.equal(computeTopicWeight(null), 1.5);
  assert.equal(computeTopicWeight(0), 3);
  assert.equal(computeTopicWeight(0.5), 2);
  assert.equal(computeTopicWeight(1), 1);
  assert.equal(computeTopicWeight(0.4), 2.2);
});

test('largest-remainder method sums exactly to target sessions and favors weak weights', () => {
  const counts = allocateSessionsLargestRemainder([3, 1.5, 1], 10);
  assert.equal(counts.reduce((a, b) => a + b, 0), 10);
  assert.ok(counts[0] > counts[1]);
  assert.ok(counts[1] >= counts[2]);
});

test('interleaving avoids consecutive duplicate topics when alternatives exist', () => {
  const seq = interleaveSessions([
    { topic: 'A', count: 3 },
    { topic: 'B', count: 2 },
    { topic: 'C', count: 2 },
  ]);
  assert.equal(seq.length, 7);
  for (let i = 1; i < seq.length; i++) {
    assert.notEqual(seq[i], seq[i - 1]);
  }
});

test('study schedule includes revision day ending with mock quiz and handles past date', () => {
  assert.throws(
    () =>
      generateAdaptiveStudySchedule({
        title: 'Past Exam',
        examDate: '2025-01-01',
        hoursPerDay: 2,
        topics: ['Calculus'],
        todayDate: '2026-12-20',
      }),
    /past/i,
  );

  const plan = generateAdaptiveStudySchedule({
    title: 'Midterm Prep',
    examDate: '2026-12-25',
    hoursPerDay: 2,
    sessionDurationMinutes: 30,
    topics: ['Trees', 'Graphs', 'DP'],
    topicAccuracies: { Trees: 0.9, Graphs: 0.4 },
    todayDate: '2026-12-20',
  });

  assert.equal(plan.days.length, 5);
  const lastDay = plan.days[plan.days.length - 1];
  assert.equal(lastDay.isRevisionDay, true);
  assert.equal(lastDay.sessions[lastDay.sessions.length - 1].kind, 'mock_quiz');

  const graphs = plan.topicWeights.find((t) => t.topic === 'Graphs')!;
  const trees = plan.topicWeights.find((t) => t.topic === 'Trees')!;
  const dp = plan.topicWeights.find((t) => t.topic === 'DP')!;
  assert.equal(dp.weight, 1.5);
  assert.ok(graphs.allocatedSessions > trees.allocatedSessions);
});

test('insufficient study time produces graceful warning', () => {
  const plan = generateAdaptiveStudySchedule({
    title: 'Crunch Plan',
    examDate: '2026-12-21',
    hoursPerDay: 1,
    topics: ['A', 'B', 'C', 'D'],
    todayDate: '2026-12-20',
  });
  assert.ok(plan.warning && plan.warning.length > 0);
  assert.equal(plan.days[plan.days.length - 1].isRevisionDay, true);
});

test('quiz grading identifies weak topics below 60% and validates MCQ distinct options', () => {
  assert.equal(validateMcqOptions(['A', 'B', 'C', 'D']), true);
  assert.equal(validateMcqOptions(['A', 'a', 'B', 'C']), false);
  assert.equal(validateMcqOptions(['A', 'B', 'C']), false);

  assert.equal(isAnswerCorrect('true_false', 'T', 'true'), true);
  assert.equal(isAnswerCorrect('fill_blank', 'the mitochondria', 'Mitochondria'), true);

  const questions: QuizQuestionFull[] = [
    { id: 'q1', type: 'mcq', question: 'Q1', options: ['1', '2', '3', '4'], correctAnswer: '2', explanation: 'exp', topic: 'Algebra', difficulty: 'easy' },
    { id: 'q2', type: 'true_false', question: 'Q2', correctAnswer: 'true', explanation: 'exp', topic: 'Algebra', difficulty: 'easy' },
    { id: 'q3', type: 'fill_blank', question: 'Q3', correctAnswer: 'entropy', explanation: 'exp', topic: 'Thermodynamics', difficulty: 'medium' },
    { id: 'q4', type: 'mcq', question: 'Q4', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'exp', topic: 'Thermodynamics', difficulty: 'medium' },
  ];

  const graded = gradeQuizAttempt(questions, { q1: '2', q2: 'true', q3: 'energy', q4: 'B' });
  assert.equal(graded.scorePercent, 50);
  assert.equal(graded.correctCount, 2);
  assert.deepEqual(graded.weakTopics, ['Thermodynamics']);
});

test('analytics computes improvement, strong/weak topics, and study time accurately', () => {
  const attempts: QuizAttempt[] = [
    {
      id: 'a1',
      ownerId: 'u1',
      quizId: 'q1',
      quizTitle: 'Quiz 1',
      scorePercent: 50,
      correctCount: 2,
      totalQuestions: 4,
      durationSeconds: 300,
      topicPerformance: [
        { topic: 'Algebra', correct: 2, total: 2, accuracy: 1, isWeak: false },
        { topic: 'Optics', correct: 0, total: 2, accuracy: 0, isWeak: true },
      ],
      weakTopics: ['Optics'],
      results: [],
      createdAt: new Date('2026-12-18T10:00:00Z'),
    },
    {
      id: 'a2',
      ownerId: 'u1',
      quizId: 'q2',
      quizTitle: 'Quiz 2',
      scorePercent: 75,
      correctCount: 3,
      totalQuestions: 4,
      durationSeconds: 240,
      topicPerformance: [
        { topic: 'Algebra', correct: 2, total: 2, accuracy: 1, isWeak: false },
        { topic: 'Optics', correct: 1, total: 2, accuracy: 0.5, isWeak: true },
      ],
      weakTopics: ['Optics'],
      results: [],
      createdAt: new Date('2026-12-19T10:00:00Z'),
    },
  ];
  const schedules: StudySchedule[] = [
    {
      id: 's1',
      ownerId: 'u1',
      title: 'Plan',
      examDate: '2026-12-28',
      hoursPerDay: 2,
      sessionDurationMinutes: 30,
      topics: ['Optics'],
      topicWeights: [],
      days: [],
      completedSessionIds: ['d1-s1', 'd1-s2'],
      totalSessions: 6,
    },
  ];
  const progress: ProgressRecord[] = [
    { id: 'p1', ownerId: 'u1', eventType: 'session_completed', label: 'Optics review', durationMinutes: 60, createdAt: new Date('2026-12-19T12:00:00Z') },
  ];

  const summary = computeAnalyticsSummary(attempts, schedules, progress);
  assert.equal(summary.totalQuizzes, 2);
  assert.equal(summary.averageScore, 62.5);
  assert.equal(summary.bestScore, 75);
  assert.equal(summary.latestScore, 75);
  assert.equal(summary.scoreImprovement, 25);
  assert.equal(summary.completedSessions, 2);
  assert.equal(summary.strongTopics[0].topic, 'Algebra');
  assert.equal(summary.weakTopics[0].topic, 'Optics');
  assert.equal(formatStudyTime(69), '1h 9m');

  const accMap = computeTopicAccuracyMap(attempts);
  assert.equal(accMap.Algebra, 1);
  assert.equal(accMap.Optics, 0.25);
});
