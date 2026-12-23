import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, ensureFirestoreNetwork, handleFirestoreError, OperationType } from './firebase';
import type {
  ChatMessage,
  ChatSession,
  Flashcard,
  FlashcardStatus,
  MaterialSummary,
  ProgressEventType,
  ProgressRecord,
  Quiz,
  QuizAttempt,
  StudyMaterial,
  StudySchedule,
  UserProfile,
} from '../types/study';

function clampStr(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function isTransientOfflineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('network-request-failed')
  );
}

async function retryWithNetwork<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientOfflineError(err) || i === attempts - 1) {
        throw err;
      }
      await ensureFirestoreNetwork();
      await new Promise((resolve) => setTimeout(resolve, 400 * (i + 1)));
    }
  }
  throw lastError;
}

// --- User Profile ---
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await retryWithNetwork(() => getDoc(doc(db, 'users', uid)));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureUserProfile(input: {
  uid: string;
  displayName: string;
  email?: string | null;
  photoURL?: string | null;
}): Promise<UserProfile> {
  const path = `users/${input.uid}`;
  try {
    const ref = doc(db, 'users', input.uid);
    const snap = await retryWithNetwork(() => getDoc(ref));
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const displayName = clampStr(input.displayName || 'Student', 120) || 'Student';
    const payload: Record<string, unknown> = {
      uid: input.uid,
      displayName,
      dailyStudyGoalMinutes: 90,
      themePreference: 'dark',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.email) payload.email = clampStr(input.email, 200);
    if (input.photoURL) payload.photoURL = clampStr(input.photoURL, 1000);
    await retryWithNetwork(() => setDoc(ref, payload));
    return {
      uid: input.uid,
      displayName,
      email: input.email ? clampStr(input.email, 200) : undefined,
      photoURL: input.photoURL ? clampStr(input.photoURL, 1000) : undefined,
      dailyStudyGoalMinutes: 90,
      themePreference: 'dark',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'institution' | 'major' | 'dailyStudyGoalMinutes' | 'themePreference'>>,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) payload.displayName = clampStr(updates.displayName, 120) || 'Student';
    if (updates.institution !== undefined) payload.institution = clampStr(updates.institution, 160);
    if (updates.major !== undefined) payload.major = clampStr(updates.major, 120);
    if (updates.dailyStudyGoalMinutes !== undefined) {
      payload.dailyStudyGoalMinutes = Math.max(15, Math.min(720, Math.round(updates.dailyStudyGoalMinutes)));
    }
    if (updates.themePreference === 'dark' || updates.themePreference === 'light') {
      payload.themePreference = updates.themePreference;
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Progress Logger ---
export async function logProgressEvent(
  uid: string,
  eventType: ProgressEventType,
  label: string,
  durationMinutes = 0,
  topic?: string,
): Promise<ProgressRecord> {
  const path = `users/${uid}/progress`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      eventType,
      label: clampStr(label, 240) || 'Study activity',
      durationMinutes: Math.max(0, Math.min(600, Math.round(durationMinutes))),
      createdAt: serverTimestamp(),
    };
    if (topic) payload.topic = clampStr(topic, 120);
    const ref = await addDoc(collection(db, 'users', uid, 'progress'), payload);
    return {
      id: ref.id,
      ownerId: uid,
      eventType,
      label: payload.label as string,
      topic: payload.topic as string | undefined,
      durationMinutes: payload.durationMinutes as number,
      createdAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Generic User Subcollection Lister (enforces where ownerId == uid & limit) ---
async function listUserCollection<T extends { id: string }>(
  uid: string,
  subcollection: string,
  maxDocs = 100,
): Promise<T[]> {
  const path = `users/${uid}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', uid, subcollection),
      where('ownerId', '==', uid),
      limit(maxDocs),
    );
    const snap = await retryWithNetwork(() => getDocs(q));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) })) as T[];
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllStudentData(uid: string) {
  const [materials, summaries, flashcards, quizzes, attempts, studySchedules, progress, chatSessions] =
    await Promise.all([
      listUserCollection<StudyMaterial>(uid, 'materials', 80),
      listUserCollection<MaterialSummary>(uid, 'summaries', 80),
      listUserCollection<Flashcard>(uid, 'flashcards', 300),
      listUserCollection<Quiz>(uid, 'quizzes', 80),
      listUserCollection<QuizAttempt>(uid, 'attempts', 120),
      listUserCollection<StudySchedule>(uid, 'studySchedules', 30),
      listUserCollection<ProgressRecord>(uid, 'progress', 200),
      listUserCollection<ChatSession>(uid, 'chatSessions', 50).catch(() => [] as ChatSession[]),
    ]);
  return { materials, summaries, flashcards, quizzes, attempts, studySchedules, progress, chatSessions };
}

// --- Study Materials ---
export async function saveStudyMaterial(
  uid: string,
  input: {
    title: string;
    fileName: string;
    fileType: 'pdf' | 'docx' | 'txt' | 'md';
    fileSizeBytes: number;
    pageCount: number;
    wordCount: number;
    topic?: string;
    contentPreview: string;
    extractedText: string;
  },
): Promise<StudyMaterial> {
  const id = makeDocId('mat');
  const path = `users/${uid}/materials/${id}`;
  try {
    const payload = {
      ownerId: uid,
      title: clampStr(input.title, 200) || clampStr(input.fileName, 200),
      fileName: clampStr(input.fileName, 240),
      fileType: input.fileType,
      fileSizeBytes: Math.max(0, Math.min(25_000_000, Math.round(input.fileSizeBytes))),
      pageCount: Math.max(0, Math.min(2000, Math.round(input.pageCount))),
      wordCount: Math.max(0, Math.min(500_000, Math.round(input.wordCount))),
      topic: clampStr(input.topic || 'General', 120),
      contentPreview: clampStr(input.contentPreview, 1200),
      extractedText: input.extractedText.slice(0, 450_000),
      hasSummary: false,
      flashcardCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'materials', id), payload);
    return { id, ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function renameStudyMaterial(
  uid: string,
  materialId: string,
  title: string,
  topic?: string,
): Promise<void> {
  const path = `users/${uid}/materials/${materialId}`;
  try {
    const updates: Record<string, unknown> = {
      title: clampStr(title, 200) || 'Untitled Material',
      updatedAt: serverTimestamp(),
    };
    if (topic !== undefined) updates.topic = clampStr(topic, 120) || 'General';
    await updateDoc(doc(db, 'users', uid, 'materials', materialId), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeStudyMaterial(uid: string, materialId: string): Promise<void> {
  const path = `users/${uid}/materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'materials', materialId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Summaries (cached per materialId) ---
export async function saveMaterialSummary(
  uid: string,
  materialId: string,
  materialTitle: string,
  summary: Omit<MaterialSummary, 'id' | 'ownerId' | 'materialId' | 'createdAt' | 'updatedAt'>,
): Promise<MaterialSummary> {
  const path = `users/${uid}/summaries/${materialId}`;
  try {
    const payload = {
      ownerId: uid,
      materialId,
      materialTitle: clampStr(materialTitle, 200),
      overview: clampStr(summary.overview, 8000),
      introduction: clampStr(summary.introduction, 8000),
      importantConcepts: (summary.importantConcepts ?? []).slice(0, 80),
      keyPoints: (summary.keyPoints ?? []).slice(0, 100),
      definitions: (summary.definitions ?? []).slice(0, 80),
      importantTopics: (summary.importantTopics ?? []).slice(0, 60),
      conclusion: clampStr(summary.conclusion, 6000),
      provider: clampStr(summary.provider || 'ai', 64),
      model: clampStr(summary.model || 'default', 120),
      chunksProcessed: Math.max(1, Math.min(100, Math.round(summary.chunksProcessed || 1))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'summaries', materialId), payload);
    await updateDoc(doc(db, 'users', uid, 'materials', materialId), {
      hasSummary: true,
      updatedAt: serverTimestamp(),
    });
    return { id: materialId, ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Flashcards ---
export async function saveGeneratedFlashcards(
  uid: string,
  materialId: string,
  materialTitle: string,
  cards: Array<{
    question: string;
    answer: string;
    topic: string;
    difficulty: 'easy' | 'medium' | 'hard';
  }>,
  currentCount: number,
): Promise<Flashcard[]> {
  const path = `users/${uid}/flashcards`;
  try {
    const saved: Flashcard[] = [];
    for (const card of cards) {
      const id = makeDocId('fc');
      const payload = {
        ownerId: uid,
        materialId,
        materialTitle: clampStr(materialTitle, 200),
        question: clampStr(card.question, 1500),
        answer: clampStr(card.answer, 3000),
        topic: clampStr(card.topic || 'General', 120),
        difficulty: card.difficulty,
        status: 'new' as FlashcardStatus,
        reviewCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', uid, 'flashcards', id), payload);
      saved.push({ id, ...payload, createdAt: new Date(), updatedAt: new Date() });
    }
    await updateDoc(doc(db, 'users', uid, 'materials', materialId), {
      flashcardCount: Math.min(5000, currentCount + saved.length),
      updatedAt: serverTimestamp(),
    });
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateFlashcardStatus(
  uid: string,
  flashcardId: string,
  status: FlashcardStatus,
  nextReviewCount: number,
): Promise<void> {
  const path = `users/${uid}/flashcards/${flashcardId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'flashcards', flashcardId), {
      status,
      reviewCount: Math.max(0, Math.min(10_000, nextReviewCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteFlashcard(uid: string, flashcardId: string): Promise<void> {
  const path = `users/${uid}/flashcards/${flashcardId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'flashcards', flashcardId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Quizzes & Attempts ---
export async function saveQuizRecord(
  uid: string,
  quiz: Omit<Quiz, 'ownerId' | 'createdAt' | 'updatedAt' | 'status'>,
): Promise<Quiz> {
  const safeId = quiz.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeDocId('quiz');
  const path = `users/${uid}/quizzes/${safeId}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: clampStr(quiz.title, 200),
      difficulty: quiz.difficulty,
      questionCount: Math.max(1, Math.min(50, quiz.questionCount)),
      timerMinutes: Math.max(0, Math.min(240, quiz.timerMinutes ?? 0)),
      questions: quiz.questions.slice(0, 50),
      answerKeyToken: quiz.answerKeyToken,
      status: 'ready',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (quiz.materialId) payload.materialId = clampStr(quiz.materialId, 128);
    if (quiz.topicFilter) payload.topicFilter = clampStr(quiz.topicFilter, 120);

    await setDoc(doc(db, 'users', uid, 'quizzes', safeId), payload);
    return {
      ...quiz,
      id: safeId,
      ownerId: uid,
      status: 'ready',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveQuizAttemptAndComplete(
  uid: string,
  quizId: string,
  attempt: Omit<QuizAttempt, 'id' | 'ownerId' | 'createdAt'>,
): Promise<QuizAttempt> {
  const attemptId = makeDocId('att');
  const path = `users/${uid}/attempts/${attemptId}`;
  try {
    const payload = {
      ownerId: uid,
      quizId,
      quizTitle: clampStr(attempt.quizTitle, 200),
      difficulty: attempt.difficulty ?? 'medium',
      scorePercent: Number(attempt.scorePercent),
      correctCount: attempt.correctCount,
      totalQuestions: attempt.totalQuestions,
      durationSeconds: Math.max(0, Math.min(86400, Math.round(attempt.durationSeconds ?? 0))),
      topicPerformance: attempt.topicPerformance.slice(0, 50),
      weakTopics: attempt.weakTopics.slice(0, 50),
      results: attempt.results.slice(0, 50),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'attempts', attemptId), payload);
    // Mark quiz terminal completed state (allowed transition: ready -> completed)
    try {
      await updateDoc(doc(db, 'users', uid, 'quizzes', quizId), {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Quiz may already be completed or retaken
    }
    return { id: attemptId, ...payload, createdAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Study Schedules ---
export async function saveStudySchedule(
  uid: string,
  schedule: Omit<StudySchedule, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'completedSessionIds'>,
): Promise<StudySchedule> {
  const id = makeDocId('plan');
  const path = `users/${uid}/studySchedules/${id}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: clampStr(schedule.title, 200),
      examDate: clampStr(schedule.examDate, 40),
      hoursPerDay: Math.max(0.5, Math.min(16, schedule.hoursPerDay)),
      sessionDurationMinutes: Math.max(15, Math.min(180, schedule.sessionDurationMinutes)),
      topics: schedule.topics.slice(0, 40),
      topicWeights: schedule.topicWeights.slice(0, 40),
      days: schedule.days.slice(0, 180),
      completedSessionIds: [],
      totalSessions: Math.max(1, Math.min(1000, schedule.totalSessions)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (schedule.warning) payload.warning = clampStr(schedule.warning, 600);

    await setDoc(doc(db, 'users', uid, 'studySchedules', id), payload);
    return {
      id,
      ownerId: uid,
      ...schedule,
      completedSessionIds: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateScheduleCompletion(
  uid: string,
  scheduleId: string,
  completedSessionIds: string[],
): Promise<void> {
  const path = `users/${uid}/studySchedules/${scheduleId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'studySchedules', scheduleId), {
      completedSessionIds: completedSessionIds.slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function refreshSchedulePlan(
  uid: string,
  scheduleId: string,
  updates: Pick<StudySchedule, 'topicWeights' | 'days' | 'totalSessions' | 'warning'>,
): Promise<void> {
  const path = `users/${uid}/studySchedules/${scheduleId}`;
  try {
    const payload: Record<string, unknown> = {
      topicWeights: updates.topicWeights.slice(0, 40),
      days: updates.days.slice(0, 180),
      totalSessions: Math.max(1, Math.min(1000, updates.totalSessions)),
      updatedAt: serverTimestamp(),
    };
    if (updates.warning) payload.warning = clampStr(updates.warning, 600);
    await updateDoc(doc(db, 'users', uid, 'studySchedules', scheduleId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStudySchedule(uid: string, scheduleId: string): Promise<void> {
  const path = `users/${uid}/studySchedules/${scheduleId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studySchedules', scheduleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Tutor Chat Sessions ---
export async function createChatSession(
  uid: string,
  input: {
    title: string;
    materialId?: string;
    materialTitle?: string;
    messages: ChatMessage[];
  },
): Promise<ChatSession> {
  const id = makeDocId('chat');
  const path = `users/${uid}/chatSessions/${id}`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: clampStr(input.title, 160) || 'Study Chat',
      messages: input.messages.slice(-500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.materialId) payload.materialId = clampStr(input.materialId, 128);
    if (input.materialTitle) payload.materialTitle = clampStr(input.materialTitle, 200);

    await retryWithNetwork(() => setDoc(doc(db, 'users', uid, 'chatSessions', id), payload));
    return {
      id,
      ownerId: uid,
      title: payload.title as string,
      materialId: payload.materialId as string | undefined,
      materialTitle: payload.materialTitle as string | undefined,
      messages: payload.messages as ChatMessage[],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateChatSession(
  uid: string,
  sessionId: string,
  updates: {
    title?: string;
    materialId?: string;
    materialTitle?: string;
    messages: ChatMessage[];
  },
): Promise<void> {
  const path = `users/${uid}/chatSessions/${sessionId}`;
  try {
    const payload: Record<string, unknown> = {
      messages: updates.messages.slice(-500),
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) payload.title = clampStr(updates.title, 160) || 'Study Chat';
    if (updates.materialId !== undefined) payload.materialId = clampStr(updates.materialId, 128);
    if (updates.materialTitle !== undefined) payload.materialTitle = clampStr(updates.materialTitle, 200);

    await retryWithNetwork(() => updateDoc(doc(db, 'users', uid, 'chatSessions', sessionId), payload));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteChatSession(uid: string, sessionId: string): Promise<void> {
  const path = `users/${uid}/chatSessions/${sessionId}`;
  try {
    await retryWithNetwork(() => deleteDoc(doc(db, 'users', uid, 'chatSessions', sessionId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
