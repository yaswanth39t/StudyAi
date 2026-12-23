import type {
  GradedQuestionResult,
  QuestionType,
  QuizQuestionFull,
  TopicPerformance,
} from '../types/study';
import { WEAK_TOPIC_THRESHOLD } from './planner';

export function normalizeAnswerText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^\w\s.+-]/g, '')
    .replace(/\s+/g, ' ');
}

export function isAnswerCorrect(
  type: QuestionType,
  userAnswer: string,
  correctAnswer: string,
): boolean {
  const userNorm = normalizeAnswerText(userAnswer);
  const correctNorm = normalizeAnswerText(correctAnswer);
  if (!userNorm) return false;
  if (userNorm === correctNorm) return true;

  if (type === 'true_false') {
    const tSet = new Set(['true', 't', 'yes', '1']);
    const fSet = new Set(['false', 'f', 'no', '0']);
    if (tSet.has(userNorm) && tSet.has(correctNorm)) return true;
    if (fSet.has(userNorm) && fSet.has(correctNorm)) return true;
    return false;
  }

  if (type === 'fill_blank') {
    // Allow minor article omissions like "the ", "a ", "an "
    const stripArticles = (s: string) => s.replace(/^(the|a|an)\s+/i, '');
    return stripArticles(userNorm) === stripArticles(correctNorm);
  }

  return false;
}

export function validateMcqOptions(options: string[]): boolean {
  if (!Array.isArray(options) || options.length !== 4) return false;
  const cleaned = options.map((o) => o.trim().toLowerCase()).filter(Boolean);
  if (cleaned.length !== 4) return false;
  return new Set(cleaned).size === 4;
}

export interface GradeQuizOutput {
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  topicPerformance: TopicPerformance[];
  weakTopics: string[];
  results: GradedQuestionResult[];
}

export function gradeQuizAttempt(
  questions: QuizQuestionFull[],
  userAnswers: Record<string, string>,
): GradeQuizOutput {
  if (questions.length === 0) {
    return {
      scorePercent: 0,
      correctCount: 0,
      totalQuestions: 0,
      topicPerformance: [],
      weakTopics: [],
      results: [],
    };
  }

  const topicMap = new Map<string, { correct: number; total: number }>();
  const results: GradedQuestionResult[] = [];
  let correctCount = 0;

  for (const q of questions) {
    const submitted = userAnswers[q.id] ?? '';
    const correct = isAnswerCorrect(q.type, submitted, q.correctAnswer);
    if (correct) correctCount += 1;

    const topicKey = q.topic.trim() || 'General';
    const current = topicMap.get(topicKey) ?? { correct: 0, total: 0 };
    current.total += 1;
    if (correct) current.correct += 1;
    topicMap.set(topicKey, current);

    results.push({
      questionId: q.id,
      type: q.type,
      question: q.question,
      topic: topicKey,
      userAnswer: submitted,
      correctAnswer: q.correctAnswer,
      isCorrect: correct,
      explanation: q.explanation,
    });
  }

  const topicPerformance: TopicPerformance[] = Array.from(topicMap.entries())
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
    .sort((a, b) => a.accuracy - b.accuracy);

  const weakTopics = topicPerformance
    .filter((tp) => tp.isWeak)
    .map((tp) => tp.topic);

  const scorePercent = Number(((correctCount / questions.length) * 100).toFixed(1));

  return {
    scorePercent,
    correctCount,
    totalQuestions: questions.length,
    topicPerformance,
    weakTopics,
    results,
  };
}
