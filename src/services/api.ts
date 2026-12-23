import { auth } from './firebase';
import type {
  DifficultyLevel,
  GradedQuestionResult,
  QuestionType,
  QuizQuestionPublic,
  TopicPerformance,
} from '../types/study';
import type { GeneratedScheduleResult } from '../utils/planner';

async function getAuthHeader(forceRefresh = false): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to perform this action.');
  }
  const token = await user.getIdToken(forceRefresh);
  return { Authorization: `Bearer ${token}` };
}

async function fetchWithFreshToken(url: string, init: RequestInit): Promise<Response> {
  const baseHeaders = (init.headers as Record<string, string> | undefined) ?? {};
  const headers = await getAuthHeader(false);
  const resp = await fetch(url, { ...init, headers: { ...baseHeaders, ...headers } });
  if (resp.status !== 401 || !auth.currentUser) {
    return resp;
  }
  // Silently refresh the ID token once if the 1-hour JWT expired mid-session.
  const refreshedHeaders = await getAuthHeader(true);
  return fetch(url, { ...init, headers: { ...baseHeaders, ...refreshedHeaders } });
}

async function handleApiResponse<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!resp.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${resp.status}).`;
    throw new Error(errMsg);
  }
  return data as T;
}

export interface ExtractedUploadResponse {
  fileType: 'pdf' | 'docx' | 'txt' | 'md';
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  wordCount: number;
  contentPreview: string;
  extractedText: string;
}

export function uploadAndExtractMaterial(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<ExtractedUploadResponse> {
  const runUpload = (forceRefresh: boolean): Promise<ExtractedUploadResponse> =>
    new Promise((resolve, reject) => {
      const user = auth.currentUser;
      if (!user) {
        reject(new Error('Please sign in before uploading study materials.'));
        return;
      }
      user
        .getIdToken(forceRefresh)
        .then((token) => {
          const formData = new FormData();
          formData.append('file', file);

          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/api/materials/extract', true);
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);

          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && onProgress) {
              onProgress(Math.round((ev.loaded / ev.total) * 100));
            }
          };

          xhr.onload = () => {
            if (xhr.status === 401 && !forceRefresh && auth.currentUser) {
              runUpload(true).then(resolve, reject);
              return;
            }
            try {
              const parsed = JSON.parse(xhr.responseText || '{}');
              if (xhr.status >= 200 && xhr.status < 300) {
                resolve(parsed as ExtractedUploadResponse);
              } else {
                reject(new Error(parsed.error || `Upload failed (${xhr.status}).`));
              }
            } catch {
              reject(new Error(`Upload failed (${xhr.status}).`));
            }
          };
          xhr.onerror = () => reject(new Error('Network error during file upload.'));
          xhr.send(formData);
        })
        .catch((err) => {
          reject(err instanceof Error ? err : new Error('Upload failed.'));
        });
    });

  return runUpload(false);
}

export interface GeneratedSummaryResponse {
  summary: {
    overview: string;
    introduction: string;
    importantConcepts: Array<{ title: string; explanation: string }>;
    keyPoints: string[];
    definitions: Array<{ term: string; definition: string }>;
    importantTopics: string[];
    conclusion: string;
  };
  provider: string;
  model: string;
  chunksProcessed: number;
}

export async function requestAiSummary(
  title: string,
  extractedText: string,
): Promise<GeneratedSummaryResponse> {
  const resp = await fetchWithFreshToken('/api/ai/summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, extractedText }),
  });
  return handleApiResponse<GeneratedSummaryResponse>(resp);
}

export interface GeneratedFlashcardsResponse {
  cards: Array<{
    question: string;
    answer: string;
    topic: string;
    difficulty: DifficultyLevel;
  }>;
  provider: string;
  model: string;
}

export async function requestAiFlashcards(
  title: string,
  extractedText: string,
  count: number,
  difficulty: DifficultyLevel | 'mixed',
): Promise<GeneratedFlashcardsResponse> {
  const resp = await fetchWithFreshToken('/api/ai/flashcards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, extractedText, count, difficulty }),
  });
  return handleApiResponse<GeneratedFlashcardsResponse>(resp);
}

export interface GeneratedQuizResponse {
  quizId: string;
  title: string;
  questions: QuizQuestionPublic[];
  answerKeyToken: string;
  provider: string;
  model: string;
}

export async function requestAiQuiz(input: {
  materialTitle: string;
  extractedText: string;
  questionCount: number;
  difficulty: DifficultyLevel;
  topicFilter?: string;
  questionTypes: QuestionType[];
}): Promise<GeneratedQuizResponse> {
  const resp = await fetchWithFreshToken('/api/quiz/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handleApiResponse<GeneratedQuizResponse>(resp);
}

export interface QuizSubmissionResponse {
  quizId: string;
  durationSeconds: number;
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  topicPerformance: TopicPerformance[];
  weakTopics: string[];
  results: GradedQuestionResult[];
}

export async function submitQuizForGrading(
  answerKeyToken: string,
  answers: Record<string, string>,
  durationSeconds: number,
): Promise<QuizSubmissionResponse> {
  const resp = await fetchWithFreshToken('/api/quiz/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answerKeyToken, answers, durationSeconds }),
  });
  return handleApiResponse<QuizSubmissionResponse>(resp);
}

export async function requestAdaptivePlan(input: {
  title: string;
  examDate: string;
  hoursPerDay: number;
  sessionDurationMinutes: number;
  topics: string[];
  topicAccuracies?: Record<string, number>;
}): Promise<GeneratedScheduleResult> {
  const resp = await fetchWithFreshToken('/api/planner/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handleApiResponse<GeneratedScheduleResult>(resp);
}

export interface TutorChatResponse {
  reply: string;
  provider: 'groq' | 'gemini';
  model: string;
}

export async function requestTutorChatReply(input: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  materialTitle?: string;
  materialContext?: string;
}): Promise<TutorChatResponse> {
  const resp = await fetchWithFreshToken('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handleApiResponse<TutorChatResponse>(resp);
}
