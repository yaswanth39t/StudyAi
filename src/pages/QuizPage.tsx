import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from 'lucide-react';
import type {
  DifficultyLevel,
  QuestionType,
  Quiz,
  QuizAttempt,
  StudyMaterial,
} from '../types/study';
import { toDateObject } from '../utils/analytics';

interface QuizPageProps {
  materials: StudyMaterial[];
  attempts: QuizAttempt[];
  allTopics: string[];
  onCreateQuiz: (input: {
    material: StudyMaterial;
    questionCount: number;
    difficulty: DifficultyLevel;
    topicFilter?: string;
    questionTypes: QuestionType[];
    timerMinutes?: number;
  }) => Promise<Quiz>;
  onSubmitQuiz: (
    quiz: Quiz,
    answers: Record<string, string>,
    durationSeconds: number,
  ) => Promise<QuizAttempt>;
}

export function QuizPage({
  materials,
  attempts,
  allTopics,
  onCreateQuiz,
  onSubmitQuiz,
}: QuizPageProps) {
  // Configuration state
  const [materialId, setMaterialId] = useState(materials[0]?.id ?? '');
  const [questionCount, setQuestionCount] = useState(6);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [topicFilter, setTopicFilter] = useState('');
  const [timerMinutes, setTimerMinutes] = useState(0);
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>([
    'mcq',
    'true_false',
    'fill_blank',
  ]);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Active quiz session state
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [latestResult, setLatestResult] = useState<QuizAttempt | null>(null);
  const startTimeRef = useRef<number>(0);

  // Countdown timer
  useEffect(() => {
    if (!activeQuiz || remainingSeconds === null || remainingSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(timer);
          void handleSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQuiz, remainingSeconds !== null]);

  const toggleType = (t: QuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(t)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== t);
      }
      return [...prev, t];
    });
  };

  const handleStart = async () => {
    const material = materials.find((m) => m.id === materialId) ?? materials[0];
    if (!material) {
      setError('Upload a study material before generating a quiz.');
      return;
    }
    setGenerating(true);
    setError(null);
    setLatestResult(null);
    try {
      const quiz = await onCreateQuiz({
        material,
        questionCount,
        difficulty,
        topicFilter: topicFilter.trim() || undefined,
        questionTypes: selectedTypes,
        timerMinutes,
      });
      setActiveQuiz(quiz);
      setAnswers({});
      setCurrentIdx(0);
      startTimeRef.current = Date.now();
      setRemainingSeconds(timerMinutes > 0 ? timerMinutes * 60 : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate quiz.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async () => {
    if (!activeQuiz || submitting) return;
    setSubmitting(true);
    setError(null);
    const elapsed = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
    try {
      const graded = await onSubmitQuiz(activeQuiz, answers, elapsed);
      setLatestResult(graded);
      setActiveQuiz(null);
      setRemainingSeconds(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quiz submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // --- Active One-Question-At-A-Time Runner ---
  if (activeQuiz) {
    const question = activeQuiz.questions[currentIdx];
    const answeredCount = Object.values(answers).filter((v) => v.trim().length > 0).length;

    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeQuiz.difficulty} · {activeQuiz.questions.length} questions · Server-graded
            </p>
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              {activeQuiz.title}
            </h2>
          </div>

          <div className="flex items-center gap-4">
            {remainingSeconds !== null && (
              <span className="inline-flex items-center gap-1.5 font-mono text-sm tabular-nums text-amber-600 dark:text-amber-400">
                <Clock className="h-4 w-4" />
                {formatTimer(remainingSeconds)}
              </span>
            )}
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {currentIdx + 1} / {activeQuiz.questions.length}
            </span>
          </div>
        </div>

        {/* Progress bar */}
        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-indigo-500 transition-all"
            style={{ width: `${((currentIdx + 1) / activeQuiz.questions.length) * 100}%` }}
          />
        </div>

        <div className="crystal-card crystal-rise rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>
              {question.type === 'mcq'
                ? 'Multiple Choice'
                : question.type === 'true_false'
                  ? 'True / False'
                  : 'Fill in the Blank'}
            </span>
            <span>{question.topic}</span>
          </div>

          <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white leading-snug">
            {question.question}
          </h3>

          {question.type === 'fill_blank' ? (
            <div>
              <label htmlFor="blank-answer" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Type your answer
              </label>
              <input
                id="blank-answer"
                type="text"
                value={answers[question.id] ?? ''}
                onChange={(e) => setAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))}
                placeholder="Enter the missing term or phrase…"
                className="crystal-input w-full rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white"
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              {(question.options ?? ['True', 'False']).map((option) => {
                const selected = answers[question.id] === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: option }))}
                    className={`touch-press w-full text-left rounded-xl border px-4 py-3.5 text-sm ${
                      selected
                        ? 'border-indigo-400/70 bg-indigo-500/16 dark:bg-indigo-400/20 text-indigo-950 dark:text-indigo-100 font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] dark:shadow-[inset_0_1px_0_rgba(224,238,255,0.2)]'
                        : 'crystal-card-subtle hover:border-indigo-400/45 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-300/40 dark:border-blue-200/10">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="crystal-btn-secondary touch-press inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </button>

            <span className="text-xs text-slate-500 tabular-nums">
              {answeredCount} of {activeQuiz.questions.length} answered
            </span>

            {currentIdx < activeQuiz.questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.min(activeQuiz.questions.length - 1, i + 1))}
                className="crystal-btn-primary touch-press inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-white"
              >
                <span>Next</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="touch-press inline-flex items-center gap-2 rounded-xl bg-emerald-600/92 border border-emerald-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] px-5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{submitting ? 'Grading…' : 'Submit Quiz'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- Graded Results View ---
  if (latestResult) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="crystal-card crystal-sheen crystal-rise rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Quiz complete · Stored to your progress history
              </p>
              <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900 dark:text-white">
                {latestResult.quizTitle}
              </h2>
            </div>
            <div className="text-left sm:text-right">
              <p className="font-mono text-4xl font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                {latestResult.scorePercent}%
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {latestResult.correctCount} / {latestResult.totalQuestions} correct
              </p>
            </div>
          </div>

          {latestResult.weakTopics.length > 0 && (
            <div className="mt-6 rounded-xl border border-rose-500/35 bg-rose-500/12 backdrop-blur-sm p-4 flex items-start gap-3">
              <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
              <div className="text-sm text-rose-800 dark:text-rose-200">
                <p className="font-medium">Weak topics identified (below 60%)</p>
                <p className="mt-0.5 text-xs">
                  {latestResult.weakTopics.join(' · ')}. Your active study schedule has been automatically adjusted to give these topics higher priority.
                </p>
              </div>
            </div>
          )}

          {/* Topic Breakdown */}
          <div className="mt-6 pt-5 border-t border-slate-300/40 dark:border-blue-200/10">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-3">
              Topic Performance
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {latestResult.topicPerformance.map((tp) => {
                const pct = Math.round(tp.accuracy * 100);
                return (
                  <div
                    key={tp.topic}
                    className="crystal-card-subtle rounded-xl p-3.5"
                  >
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {tp.topic}
                      </span>
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          tp.isWeak
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {pct}% ({tp.correct}/{tp.total})
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLatestResult(null)}
            className="crystal-btn-primary touch-press mt-6 rounded-xl px-4 py-2 text-xs font-medium text-white"
          >
            Back to Quizzes
          </button>
        </div>

        {/* Answer Review */}
        <div className="space-y-3">
          {latestResult.results.map((r, idx) => (
            <div
              key={r.questionId}
              className="crystal-card rounded-2xl p-5 space-y-2"
            >
              <div className="flex items-start gap-2.5">
                {r.isCorrect ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 mt-1 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 text-rose-500 mt-1 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Q{idx + 1} · {r.topic} · {r.isCorrect ? 'Correct' : 'Incorrect'}
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                    {r.question}
                  </p>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                    Your answer: <span className="font-medium">{r.userAnswer || 'No answer'}</span>
                    {!r.isCorrect && (
                      <>
                        {' · '}Correct answer:{' '}
                        <span className="font-medium text-emerald-600 dark:text-emerald-400">
                          {r.correctAnswer}
                        </span>
                      </>
                    )}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {r.explanation}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- Quiz Configurator + Attempt History ---
  return (
    <div className="space-y-6">
      <section className="crystal-card crystal-rise rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Create an adaptive quiz
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Correct answers stay sealed on the server until submission so every attempt is fairly graded.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label htmlFor="qz-material" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Source material
            </label>
            <select
              id="qz-material"
              value={materialId || materials[0]?.id || ''}
              onChange={(e) => setMaterialId(e.target.value)}
              disabled={materials.length === 0}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            >
              {materials.length === 0 ? (
                <option value="">Upload a study material first</option>
              ) : (
                materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="qz-count" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Number of questions
            </label>
            <input
              id="qz-count"
              type="number"
              min={3}
              max={20}
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value) || 6)}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="qz-diff" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Difficulty
            </label>
            <select
              id="qz-diff"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <div>
            <label htmlFor="qz-topic" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Topic focus (optional)
            </label>
            <input
              id="qz-topic"
              type="text"
              list="studyai-topics"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              placeholder="All topics"
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
            <datalist id="studyai-topics">
              {allTopics.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="qz-timer" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Timer (minutes, 0 = off)
            </label>
            <input
              id="qz-timer"
              type="number"
              min={0}
              max={120}
              value={timerMinutes}
              onChange={(e) => setTimerMinutes(Math.max(0, Number(e.target.value) || 0))}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums"
            />
          </div>

          <div className="lg:col-span-2">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Question types
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'mcq', label: 'Multiple Choice' },
                  { id: 'true_false', label: 'True / False' },
                  { id: 'fill_blank', label: 'Fill in the Blank' },
                ] as const
              ).map((qt) => {
                const active = selectedTypes.includes(qt.id);
                return (
                  <button
                    key={qt.id}
                    type="button"
                    onClick={() => toggleType(qt.id)}
                    className={`touch-press rounded-xl border px-3 py-2 text-xs font-medium ${
                      active
                        ? 'border-indigo-400/60 bg-indigo-500/16 dark:bg-indigo-400/20 text-indigo-700 dark:text-indigo-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]'
                        : 'crystal-card-subtle text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {qt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={generating || materials.length === 0}
          onClick={() => void handleStart()}
          className="crystal-btn-primary touch-press inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {generating && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{generating ? 'Generating Quiz…' : 'Start Quiz'}</span>
        </button>
      </section>

      {/* Attempt History */}
      <section className="crystal-card crystal-rise rounded-2xl p-6">
        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-4">
          Recent Attempts
        </h3>
        {attempts.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            No quizzes completed yet. Launch your first quiz above to measure your accuracy.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                  <th className="pb-2.5 font-medium">Quiz</th>
                  <th className="pb-2.5 font-medium">Date</th>
                  <th className="pb-2.5 font-medium">Weak Topics</th>
                  <th className="pb-2.5 font-medium text-right">Score</th>
                  <th className="pb-2.5 font-medium text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                {attempts.map((a) => {
                  const dt = toDateObject(a.createdAt);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 font-medium text-slate-900 dark:text-slate-100">
                        {a.quizTitle}
                      </td>
                      <td className="py-3 text-xs text-slate-500">
                        {dt ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                      </td>
                      <td className="py-3 text-xs text-slate-600 dark:text-slate-400">
                        {a.weakTopics.length > 0 ? a.weakTopics.join(', ') : 'None'}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums font-medium">
                        {a.scorePercent}%
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setLatestResult(a)}
                          className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          View
                        </button>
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
