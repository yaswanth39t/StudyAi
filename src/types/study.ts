export type FileType = 'pdf' | 'docx' | 'txt' | 'md';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type FlashcardStatus = 'new' | 'known' | 'difficult';
export type QuestionType = 'mcq' | 'true_false' | 'fill_blank';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  institution?: string;
  major?: string;
  dailyStudyGoalMinutes?: number;
  themePreference?: 'dark' | 'light';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyMaterial {
  id: string;
  ownerId: string;
  title: string;
  fileName: string;
  fileType: FileType;
  fileSizeBytes: number;
  pageCount?: number;
  wordCount: number;
  topic?: string;
  contentPreview?: string;
  extractedText: string;
  hasSummary: boolean;
  flashcardCount: number;
  createdAt?: string | Date | unknown;
  updatedAt?: string | Date | unknown;
}

export interface ConceptItem {
  title: string;
  explanation: string;
}

export interface DefinitionItem {
  term: string;
  definition: string;
}

export interface MaterialSummary {
  id: string;
  ownerId: string;
  materialId: string;
  materialTitle?: string;
  overview: string;
  introduction: string;
  importantConcepts: ConceptItem[];
  keyPoints: string[];
  definitions: DefinitionItem[];
  importantTopics: string[];
  conclusion: string;
  provider?: string;
  model?: string;
  chunksProcessed?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Flashcard {
  id: string;
  ownerId: string;
  materialId: string;
  materialTitle?: string;
  question: string;
  answer: string;
  topic: string;
  difficulty: DifficultyLevel;
  status: FlashcardStatus;
  reviewCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuizQuestionPublic {
  id: string;
  type: QuestionType;
  question: string;
  options?: string[];
  topic: string;
  difficulty: DifficultyLevel;
}

export interface QuizQuestionFull extends QuizQuestionPublic {
  correctAnswer: string;
  explanation: string;
}

export interface Quiz {
  id: string;
  ownerId: string;
  materialId?: string;
  title: string;
  topicFilter?: string;
  difficulty: DifficultyLevel;
  questionCount: number;
  timerMinutes?: number;
  questions: QuizQuestionPublic[];
  answerKeyToken: string;
  status: 'ready' | 'completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GradedQuestionResult {
  questionId: string;
  type: QuestionType;
  question: string;
  topic: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  explanation: string;
}

export interface TopicPerformance {
  topic: string;
  correct: number;
  total: number;
  accuracy: number; // 0 to 1
  isWeak: boolean;
}

export interface QuizAttempt {
  id: string;
  ownerId: string;
  quizId: string;
  quizTitle: string;
  difficulty?: DifficultyLevel;
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  durationSeconds?: number;
  topicPerformance: TopicPerformance[];
  weakTopics: string[];
  results: GradedQuestionResult[];
  createdAt?: unknown;
}

export interface TopicWeight {
  topic: string;
  accuracy: number | null; // null if no quiz history
  weight: number; // w = 1 + 2(1 - a), default 1.5
  allocatedSessions: number;
  allocatedMinutes: number;
  status: 'weak' | 'neutral' | 'strong';
}

export interface StudySession {
  id: string;
  topic: string;
  durationMinutes: number;
  kind: 'study' | 'revision' | 'mock_quiz';
  label: string;
}

export interface StudyDayPlan {
  dayIndex: number;
  date: string; // YYYY-MM-DD
  label: string;
  isRevisionDay: boolean;
  totalMinutes: number;
  sessions: StudySession[];
}

export interface StudySchedule {
  id: string;
  ownerId: string;
  title: string;
  examDate: string; // YYYY-MM-DD
  hoursPerDay: number;
  sessionDurationMinutes: number;
  topics: string[];
  topicWeights: TopicWeight[];
  days: StudyDayPlan[];
  warning?: string;
  completedSessionIds: string[];
  totalSessions: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ProgressEventType =
  | 'material_uploaded'
  | 'summary_generated'
  | 'flashcards_created'
  | 'quiz_completed'
  | 'session_completed'
  | 'plan_created';

export interface ProgressRecord {
  id: string;
  ownerId: string;
  eventType: ProgressEventType;
  label: string;
  topic?: string;
  durationMinutes: number;
  createdAt?: unknown;
}

export interface AnalyticsSummary {
  totalQuizzes: number;
  averageScore: number;
  bestScore: number;
  latestScore: number;
  scoreImprovement: number;
  quizHistory: Array<{
    id: string;
    dateLabel: string;
    timestamp: number;
    quizTitle: string;
    scorePercent: number;
    correctCount: number;
    totalQuestions: number;
  }>;
  topicAccuracy: TopicPerformance[];
  strongTopics: TopicPerformance[];
  weakTopics: TopicPerformance[];
  completedSessions: number;
  totalPlannedSessions: number;
  totalStudyMinutes: number;
  studyConsistencyPercent: number;
  activeStudyDays: number;
  streakDays: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  provider?: string;
}

export interface ChatSession {
  id: string;
  ownerId: string;
  title: string;
  materialId?: string;
  materialTitle?: string;
  messages: ChatMessage[];
  createdAt?: unknown;
  updatedAt?: unknown;
}
