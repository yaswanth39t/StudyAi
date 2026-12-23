import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  createChatSession,
  deleteChatSession,
  deleteFlashcard,
  deleteStudySchedule,
  fetchAllStudentData,
  logProgressEvent,
  refreshSchedulePlan,
  removeStudyMaterial,
  renameStudyMaterial,
  saveGeneratedFlashcards,
  saveMaterialSummary,
  saveQuizAttemptAndComplete,
  saveQuizRecord,
  saveStudyMaterial,
  saveStudySchedule,
  updateChatSession,
  updateFlashcardStatus,
  updateScheduleCompletion,
} from '../services/studyStore';
import {
  requestAdaptivePlan,
  requestAiFlashcards,
  requestAiQuiz,
  requestAiSummary,
  requestTutorChatReply,
  submitQuizForGrading,
  uploadAndExtractMaterial,
} from '../services/api';
import { computeAnalyticsSummary, computeTopicAccuracyMap, toDateObject } from '../utils/analytics';
import { generateAdaptiveStudySchedule } from '../utils/planner';
import type {
  ChatMessage,
  ChatSession,
  DifficultyLevel,
  Flashcard,
  FlashcardStatus,
  MaterialSummary,
  ProgressRecord,
  QuestionType,
  Quiz,
  QuizAttempt,
  StudyMaterial,
  StudySchedule,
} from '../types/study';

function sortByCreatedDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const tA = toDateObject(a.createdAt)?.getTime() ?? 0;
    const tB = toDateObject(b.createdAt)?.getTime() ?? 0;
    return tB - tA;
  });
}

export function useStudyData() {
  const { user, authReady } = useAuth();
  const uid = user?.emailVerified ? user.uid : null;

  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [summaries, setSummaries] = useState<MaterialSummary[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [schedules, setSchedules] = useState<StudySchedule[]>([]);
  const [progress, setProgress] = useState<ProgressRecord[]>([]);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!uid) {
      setMaterials([]);
      setSummaries([]);
      setFlashcards([]);
      setQuizzes([]);
      setAttempts([]);
      setSchedules([]);
      setProgress([]);
      setChatSessions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAllStudentData(uid);
      setMaterials(sortByCreatedDesc(data.materials));
      setSummaries(sortByCreatedDesc(data.summaries));
      setFlashcards(sortByCreatedDesc(data.flashcards));
      setQuizzes(sortByCreatedDesc(data.quizzes));
      setAttempts(sortByCreatedDesc(data.attempts));
      setSchedules(sortByCreatedDesc(data.studySchedules));
      setProgress(sortByCreatedDesc(data.progress));
      setChatSessions(
        [...data.chatSessions].sort((a, b) => {
          const tA = toDateObject(a.updatedAt ?? a.createdAt)?.getTime() ?? 0;
          const tB = toDateObject(b.updatedAt ?? b.createdAt)?.getTime() ?? 0;
          return tB - tA;
        }),
      );
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Failed to load study data.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed?.error) msg = parsed.error;
      } catch {
        // plain string
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    if (!authReady) return;
    void loadAll();
  }, [authReady, loadAll]);

  const analytics = useMemo(
    () => computeAnalyticsSummary(attempts, schedules, progress),
    [attempts, schedules, progress],
  );

  const topicAccuracyMap = useMemo(
    () => computeTopicAccuracyMap(attempts),
    [attempts],
  );

  const allTopics = useMemo(() => {
    const set = new Set<string>();
    materials.forEach((m) => {
      if (m.topic && m.topic.trim()) set.add(m.topic.trim());
    });
    summaries.forEach((s) => {
      s.importantTopics?.forEach((t) => {
        if (t.trim()) set.add(t.trim());
      });
    });
    flashcards.forEach((c) => {
      if (c.topic?.trim()) set.add(c.topic.trim());
    });
    attempts.forEach((a) => {
      a.topicPerformance?.forEach((tp) => {
        if (tp.topic?.trim()) set.add(tp.topic.trim());
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [materials, summaries, flashcards, attempts]);

  // --- Actions ---
  const uploadMaterial = useCallback(
    async (
      file: File,
      options: { title?: string; topic?: string; onProgress?: (p: number) => void },
    ) => {
      if (!uid) throw new Error('Please sign in with a verified account first.');
      const extracted = await uploadAndExtractMaterial(file, options.onProgress);
      const saved = await saveStudyMaterial(uid, {
        title: options.title?.trim() || extracted.fileName.replace(/\.[^.]+$/, ''),
        fileName: extracted.fileName,
        fileType: extracted.fileType,
        fileSizeBytes: extracted.fileSizeBytes,
        pageCount: extracted.pageCount,
        wordCount: extracted.wordCount,
        topic: options.topic?.trim() || 'General',
        contentPreview: extracted.contentPreview,
        extractedText: extracted.extractedText,
      });
      const log = await logProgressEvent(
        uid,
        'material_uploaded',
        `Uploaded ${saved.title}`,
        5,
        saved.topic,
      );
      setMaterials((prev) => [saved, ...prev]);
      setProgress((prev) => [log, ...prev]);
      return saved;
    },
    [uid],
  );

  const renameMaterial = useCallback(
    async (materialId: string, title: string, topic?: string) => {
      if (!uid) return;
      await renameStudyMaterial(uid, materialId, title, topic);
      setMaterials((prev) =>
        prev.map((m) => (m.id === materialId ? { ...m, title, ...(topic !== undefined ? { topic } : {}) } : m)),
      );
    },
    [uid],
  );

  const deleteMaterial = useCallback(
    async (materialId: string) => {
      if (!uid) return;
      await removeStudyMaterial(uid, materialId);
      setMaterials((prev) => prev.filter((m) => m.id !== materialId));
      setSummaries((prev) => prev.filter((s) => s.materialId !== materialId));
    },
    [uid],
  );

  const generateSummary = useCallback(
    async (material: StudyMaterial, forceRegenerate = false) => {
      if (!uid) throw new Error('Please sign in first.');
      const cached = summaries.find((s) => s.materialId === material.id);
      if (cached && !forceRegenerate) {
        return { summary: cached, cached: true };
      }
      const res = await requestAiSummary(material.title, material.extractedText);
      const saved = await saveMaterialSummary(uid, material.id, material.title, {
        ...res.summary,
        materialTitle: material.title,
        provider: res.provider,
        model: res.model,
        chunksProcessed: res.chunksProcessed,
      });
      const log = await logProgressEvent(
        uid,
        'summary_generated',
        `Generated summary for ${material.title}`,
        10,
        material.topic,
      );
      setSummaries((prev) => [saved, ...prev.filter((s) => s.materialId !== material.id)]);
      setMaterials((prev) =>
        prev.map((m) => (m.id === material.id ? { ...m, hasSummary: true } : m)),
      );
      setProgress((prev) => [log, ...prev]);
      return { summary: saved, cached: false };
    },
    [uid, summaries],
  );

  const generateFlashcardsForMaterial = useCallback(
    async (material: StudyMaterial, count: number, difficulty: DifficultyLevel | 'mixed') => {
      if (!uid) throw new Error('Please sign in first.');
      const res = await requestAiFlashcards(material.title, material.extractedText, count, difficulty);
      const saved = await saveGeneratedFlashcards(
        uid,
        material.id,
        material.title,
        res.cards,
        material.flashcardCount || 0,
      );
      const log = await logProgressEvent(
        uid,
        'flashcards_created',
        `Created ${saved.length} flashcards from ${material.title}`,
        10,
        material.topic,
      );
      setFlashcards((prev) => [...saved, ...prev]);
      setMaterials((prev) =>
        prev.map((m) =>
          m.id === material.id ? { ...m, flashcardCount: (m.flashcardCount || 0) + saved.length } : m,
        ),
      );
      setProgress((prev) => [log, ...prev]);
      return saved;
    },
    [uid],
  );

  const markFlashcard = useCallback(
    async (card: Flashcard, status: FlashcardStatus) => {
      if (!uid) return;
      const nextReviewCount = (card.reviewCount || 0) + 1;
      await updateFlashcardStatus(uid, card.id, status, nextReviewCount);
      setFlashcards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, status, reviewCount: nextReviewCount } : c)),
      );
    },
    [uid],
  );

  const removeFlashcard = useCallback(
    async (flashcardId: string) => {
      if (!uid) return;
      await deleteFlashcard(uid, flashcardId);
      setFlashcards((prev) => prev.filter((c) => c.id !== flashcardId));
    },
    [uid],
  );

  const createQuiz = useCallback(
    async (input: {
      material: StudyMaterial;
      questionCount: number;
      difficulty: DifficultyLevel;
      topicFilter?: string;
      questionTypes: QuestionType[];
      timerMinutes?: number;
    }) => {
      if (!uid) throw new Error('Please sign in first.');
      const res = await requestAiQuiz({
        materialTitle: input.material.title,
        extractedText: input.material.extractedText,
        questionCount: input.questionCount,
        difficulty: input.difficulty,
        topicFilter: input.topicFilter,
        questionTypes: input.questionTypes,
      });
      const saved = await saveQuizRecord(uid, {
        id: res.quizId,
        materialId: input.material.id,
        title: res.title,
        topicFilter: input.topicFilter,
        difficulty: input.difficulty,
        questionCount: res.questions.length,
        timerMinutes: input.timerMinutes ?? 0,
        questions: res.questions,
        answerKeyToken: res.answerKeyToken,
      });
      setQuizzes((prev) => [saved, ...prev]);
      return saved;
    },
    [uid],
  );

  const submitQuiz = useCallback(
    async (quiz: Quiz, answers: Record<string, string>, durationSeconds: number) => {
      if (!uid) throw new Error('Please sign in first.');
      const graded = await submitQuizForGrading(quiz.answerKeyToken, answers, durationSeconds);
      const attempt = await saveQuizAttemptAndComplete(uid, quiz.id, {
        quizId: quiz.id,
        quizTitle: quiz.title,
        difficulty: quiz.difficulty,
        scorePercent: graded.scorePercent,
        correctCount: graded.correctCount,
        totalQuestions: graded.totalQuestions,
        durationSeconds: graded.durationSeconds,
        topicPerformance: graded.topicPerformance,
        weakTopics: graded.weakTopics,
        results: graded.results,
      });

      const log = await logProgressEvent(
        uid,
        'quiz_completed',
        `Completed ${quiz.title} (${graded.scorePercent}%)`,
        Math.max(1, Math.round(durationSeconds / 60)),
        quiz.topicFilter,
      );

      const nextAttempts = [attempt, ...attempts];
      setAttempts(nextAttempts);
      setQuizzes((prev) =>
        prev.map((q) => (q.id === quiz.id ? { ...q, status: 'completed' } : q)),
      );
      setProgress((prev) => [log, ...prev]);

      // Automatically recalculate active study schedules using updated topic accuracies
      const updatedAccMap = computeTopicAccuracyMap(nextAttempts);
      const todayIso = new Date().toISOString().slice(0, 10);
      const activeSchedules = schedules.filter((s) => s.examDate >= todayIso);
      if (activeSchedules.length > 0) {
        const refreshed = await Promise.all(
          activeSchedules.map(async (sched) => {
            try {
              const recomputed = generateAdaptiveStudySchedule({
                title: sched.title,
                examDate: sched.examDate,
                hoursPerDay: sched.hoursPerDay,
                sessionDurationMinutes: sched.sessionDurationMinutes,
                topics: sched.topics,
                topicAccuracies: updatedAccMap,
              });
              await refreshSchedulePlan(uid, sched.id, {
                topicWeights: recomputed.topicWeights,
                days: recomputed.days,
                totalSessions: recomputed.totalSessions,
                warning: recomputed.warning,
              });
              return {
                ...sched,
                topicWeights: recomputed.topicWeights,
                days: recomputed.days,
                totalSessions: recomputed.totalSessions,
                warning: recomputed.warning,
              };
            } catch {
              return sched;
            }
          }),
        );
        const byId = new Map(refreshed.map((s) => [s.id, s]));
        setSchedules((prev) => prev.map((s) => byId.get(s.id) ?? s));
      }

      return attempt;
    },
    [uid, attempts, schedules],
  );

  const createStudyPlan = useCallback(
    async (input: {
      title: string;
      examDate: string;
      hoursPerDay: number;
      sessionDurationMinutes: number;
      topics: string[];
    }) => {
      if (!uid) throw new Error('Please sign in first.');
      const generated = await requestAdaptivePlan({
        ...input,
        topicAccuracies: topicAccuracyMap,
      });
      const saved = await saveStudySchedule(uid, generated);
      const log = await logProgressEvent(
        uid,
        'plan_created',
        `Created study plan: ${saved.title}`,
        5,
      );
      setSchedules((prev) => [saved, ...prev]);
      setProgress((prev) => [log, ...prev]);
      return saved;
    },
    [uid, topicAccuracyMap],
  );

  const toggleStudySession = useCallback(
    async (schedule: StudySchedule, sessionId: string, durationMinutes: number, topic: string) => {
      if (!uid) return;
      const existing = new Set(schedule.completedSessionIds || []);
      const wasCompleted = existing.has(sessionId);
      if (wasCompleted) {
        existing.delete(sessionId);
      } else {
        existing.add(sessionId);
      }
      const nextIds = Array.from(existing);
      await updateScheduleCompletion(uid, schedule.id, nextIds);
      setSchedules((prev) =>
        prev.map((s) => (s.id === schedule.id ? { ...s, completedSessionIds: nextIds } : s)),
      );
      if (!wasCompleted) {
        const log = await logProgressEvent(
          uid,
          'session_completed',
          `Completed study session: ${topic}`,
          durationMinutes,
          topic,
        );
        setProgress((prev) => [log, ...prev]);
      }
    },
    [uid],
  );

  const deleteSchedule = useCallback(
    async (scheduleId: string) => {
      if (!uid) return;
      await deleteStudySchedule(uid, scheduleId);
      setSchedules((prev) => prev.filter((s) => s.id !== scheduleId));
    },
    [uid],
  );

  const sendChatMessage = useCallback(
    async (input: {
      sessionId: string | null;
      text: string;
      materialId?: string;
      materialTitle?: string;
      materialContext?: string;
    }): Promise<ChatSession> => {
      if (!uid) throw new Error('Please sign in first.');
      const trimmed = input.text.trim();
      if (!trimmed) throw new Error('Please enter a message.');

      const existing = input.sessionId
        ? chatSessions.find((s) => s.id === input.sessionId)
        : undefined;

      const userMsg: ChatMessage = {
        id: `msg_${Date.now()}_u`,
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };

      const historyForApi = [...(existing?.messages ?? []), userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const replyRes = await requestTutorChatReply({
        messages: historyForApi,
        materialTitle: input.materialTitle,
        materialContext: input.materialContext,
      });

      const assistantMsg: ChatMessage = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        content: replyRes.reply,
        createdAt: new Date().toISOString(),
        provider: replyRes.provider,
      };

      const nextMessages = [...(existing?.messages ?? []), userMsg, assistantMsg];

      if (existing) {
        await updateChatSession(uid, existing.id, {
          materialId: input.materialId,
          materialTitle: input.materialTitle,
          messages: nextMessages,
        });
        const updated: ChatSession = {
          ...existing,
          materialId: input.materialId ?? existing.materialId,
          materialTitle: input.materialTitle ?? existing.materialTitle,
          messages: nextMessages,
          updatedAt: new Date(),
        };
        setChatSessions((prev) => [updated, ...prev.filter((s) => s.id !== existing.id)]);
        return updated;
      }

      const autoTitle = trimmed.length > 56 ? `${trimmed.slice(0, 56).trim()}…` : trimmed;
      const created = await createChatSession(uid, {
        title: autoTitle,
        materialId: input.materialId,
        materialTitle: input.materialTitle,
        messages: nextMessages,
      });
      setChatSessions((prev) => [created, ...prev]);
      return created;
    },
    [uid, chatSessions],
  );

  const removeChatSession = useCallback(
    async (sessionId: string) => {
      if (!uid) return;
      await deleteChatSession(uid, sessionId);
      setChatSessions((prev) => prev.filter((s) => s.id !== sessionId));
    },
    [uid],
  );

  return {
    materials,
    summaries,
    flashcards,
    quizzes,
    attempts,
    schedules,
    progress,
    chatSessions,
    analytics,
    topicAccuracyMap,
    allTopics,
    loading,
    error,
    reload: loadAll,
    uploadMaterial,
    renameMaterial,
    deleteMaterial,
    generateSummary,
    generateFlashcardsForMaterial,
    markFlashcard,
    removeFlashcard,
    createQuiz,
    submitQuiz,
    createStudyPlan,
    toggleStudySession,
    deleteSchedule,
    sendChatMessage,
    removeChatSession,
  };
}
