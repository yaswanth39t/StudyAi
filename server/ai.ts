import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type {
  DifficultyLevel,
  QuestionType,
  QuizQuestionFull,
  QuizQuestionPublic,
} from '../src/types/study';
import { validateMcqOptions } from '../src/utils/quizLogic';

const CHUNK_CHAR_SIZE = 28_000;
const CHUNK_OVERLAP = 1_000;
const GROQ_MAX_RETRY_WAIT_MS = 4_000;
const CHUNK_PACING_MS = 350;

// Circuit breaker so rate-limited Groq keys seamlessly route straight to Gemini during cooldown.
let groqCooldownUntilMs = 0;

function markGroqCooldown(retryAfterMs: number | null, isDailyQuota: boolean): void {
  const defaultMs = isDailyQuota ? 30 * 60_000 : 60_000;
  const cooldownMs = Math.max(defaultMs, Math.min(retryAfterMs ?? defaultMs, 60 * 60_000));
  groqCooldownUntilMs = Math.max(groqCooldownUntilMs, Date.now() + cooldownMs);
}

function isGroqCoolingDown(): boolean {
  return Date.now() < groqCooldownUntilMs;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

export class AiServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = statusCode;
  }
}

export const summarySchema = z.object({
  overview: z.string().min(10).max(8000),
  introduction: z.string().min(10).max(8000),
  importantConcepts: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        explanation: z.string().min(1).max(1200),
      }),
    )
    .min(1)
    .max(40),
  keyPoints: z.array(z.string().min(1).max(800)).min(2).max(50),
  definitions: z
    .array(
      z.object({
        term: z.string().min(1).max(160),
        definition: z.string().min(1).max(1000),
      }),
    )
    .max(40),
  importantTopics: z.array(z.string().min(1).max(160)).min(1).max(30),
  conclusion: z.string().min(10).max(6000),
});

export const flashcardsSchema = z.object({
  cards: z
    .array(
      z.object({
        question: z.string().min(3).max(1500),
        answer: z.string().min(1).max(3000),
        topic: z.string().min(1).max(120),
        difficulty: z.enum(['easy', 'medium', 'hard']),
      }),
    )
    .min(1)
    .max(40),
});

const rawQuizQuestionSchema = z.object({
  type: z.enum(['mcq', 'true_false', 'fill_blank']),
  question: z.string().min(5).max(1500),
  options: z.array(z.string().min(1).max(400)).optional(),
  correctAnswer: z.string().min(1).max(500),
  explanation: z.string().min(3).max(1500),
  topic: z.string().min(1).max(120),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});

export const quizResponseSchema = z.object({
  title: z.string().min(2).max(180),
  questions: z.array(rawQuizQuestionSchema).min(1).max(30),
});

export type SummaryOutput = z.infer<typeof summarySchema>;
export type FlashcardsOutput = z.infer<typeof flashcardsSchema>;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getGroqConfig(): { apiKey: string; model: string } | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
  return { apiKey, model };
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

export function splitIntoChunks(text: string, maxChars = CHUNK_CHAR_SIZE, overlap = CHUNK_OVERLAP): string[] {
  const cleaned = text.trim();
  if (cleaned.length <= maxChars) return [cleaned];

  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    let end = Math.min(start + maxChars, cleaned.length);
    if (end < cleaned.length) {
      const lastParagraph = cleaned.lastIndexOf('\n\n', end);
      const lastSentence = cleaned.lastIndexOf('. ', end);
      if (lastParagraph > start + maxChars * 0.5) {
        end = lastParagraph;
      } else if (lastSentence > start + maxChars * 0.5) {
        end = lastSentence + 1;
      }
    }
    const piece = cleaned.slice(start, end).trim();
    if (piece.length > 0) chunks.push(piece);
    if (end >= cleaned.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

interface RawAiCallResult {
  text: string;
  provider: 'groq' | 'gemini';
  model: string;
}

interface ProviderState {
  preferGemini: boolean;
}

async function callGroqJson(
  systemInstruction: string,
  userPrompt: string,
  config: { apiKey: string; model: string },
): Promise<RawAiCallResult> {
  const maxAttempts = 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: `${systemInstruction}\nAlways respond with a valid JSON object only.` },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (response.status === 429) {
      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      const errBody = await response.text().catch(() => '');
      // Daily quota errors or long cooldowns won't clear in seconds — cool down and fall back to Gemini.
      const isDailyQuota = /tokens per day|TPD|RPD|requests per day/i.test(errBody);
      const isLongWait =
        (retryAfterMs !== null && retryAfterMs > GROQ_MAX_RETRY_WAIT_MS) ||
        isDailyQuota;

      if (!isLongWait && attempt + 1 < maxAttempts) {
        const waitMs = Math.min(GROQ_MAX_RETRY_WAIT_MS, retryAfterMs ?? 1_500);
        await sleep(waitMs);
        continue;
      }

      markGroqCooldown(retryAfterMs, isDailyQuota);
      throw new AiServiceError(
        'AI rate limit reached on Groq API. Please wait a moment and try again.',
        429,
      );
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new AiServiceError(
        `Groq API error (${response.status}): ${errText.slice(0, 200)}`,
        response.status === 413 ? 413 : 502,
      );
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new AiServiceError('Groq API returned an empty response.', 502);
    }
    return { text: content, provider: 'groq', model: config.model };
  }

  throw new AiServiceError('AI rate limit reached on Groq API. Please wait a moment and try again.', 429);
}

async function callGeminiJson(
  systemInstruction: string,
  userPrompt: string,
  jsonSchema?: Record<string, unknown>,
): Promise<RawAiCallResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new AiServiceError(
      'No AI provider is configured. Set GROQ_API_KEY or GEMINI_API_KEY on the server.',
      503,
    );
  }

  const model = 'gemini-helium';
  try {
    const interaction = await ai.interactions.create({
      model,
      input: userPrompt,
      system_instruction: `${systemInstruction}\nRespond strictly with valid JSON matching the requested schema.`,
      store: false,
      response_format: jsonSchema
        ? { type: 'text', mime_type: 'application/json', schema: jsonSchema }
        : { type: 'text', mime_type: 'application/json' },
    });
    const text = interaction.output_text?.trim();
    if (!text) {
      throw new AiServiceError('AI model returned an empty response.', 502);
    }
    return { text, provider: 'gemini', model };
  } catch (err) {
    if (err instanceof AiServiceError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
      throw new AiServiceError('AI rate limit reached. Please wait a moment and try again.', 429);
    }
    throw new AiServiceError(`AI request failed: ${msg}`, 502);
  }
}

async function generateValidatedJson<T>(
  systemInstruction: string,
  userPrompt: string,
  schema: z.ZodType<T>,
  jsonSchemaForGemini?: Record<string, unknown>,
  providerState?: ProviderState,
): Promise<{ data: T; provider: 'groq' | 'gemini'; model: string }> {
  const groqConfig = getGroqConfig();
  const hasGemini = Boolean(getGeminiClient());

  const runOnce = async (extraCorrection = ''): Promise<RawAiCallResult> => {
    const fullPrompt = extraCorrection ? `${userPrompt}\n\nCorrection required:\n${extraCorrection}` : userPrompt;
    const useGroq = Boolean(groqConfig && !providerState?.preferGemini && !isGroqCoolingDown());

    if (useGroq && groqConfig) {
      try {
        return await callGroqJson(systemInstruction, fullPrompt, groqConfig);
      } catch (err) {
        const shouldFallback =
          hasGemini &&
          err instanceof AiServiceError &&
          (err.statusCode === 429 || err.statusCode === 413 || err.statusCode >= 500);
        if (shouldFallback) {
          if (providerState) providerState.preferGemini = true;
          return callGeminiJson(systemInstruction, fullPrompt, jsonSchemaForGemini);
        }
        throw err;
      }
    }

    return callGeminiJson(systemInstruction, fullPrompt, jsonSchemaForGemini);
  };

  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await runOnce(
      attempt === 1
        ? `Previous output failed validation (${lastError}). Fix strictly and output valid JSON only.`
        : '',
    );
    try {
      const parsedJson = JSON.parse(stripCodeFences(raw.text));
      const validated = schema.parse(parsedJson);
      return { data: validated, provider: raw.provider, model: raw.model };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  throw new AiServiceError(
    `AI response failed validation after retrying once: ${lastError.slice(0, 260)}`,
    502,
  );
}

const SUMMARY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    overview: { type: 'string' },
    introduction: { type: 'string' },
    importantConcepts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['title', 'explanation'],
      },
    },
    keyPoints: { type: 'array', items: { type: 'string' } },
    definitions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          definition: { type: 'string' },
        },
        required: ['term', 'definition'],
      },
    },
    importantTopics: { type: 'array', items: { type: 'string' } },
    conclusion: { type: 'string' },
  },
  required: [
    'overview',
    'introduction',
    'importantConcepts',
    'keyPoints',
    'definitions',
    'importantTopics',
    'conclusion',
  ],
};

const CHUNK_NOTES_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    concepts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['title', 'explanation'],
      },
    },
    keyPoints: { type: 'array', items: { type: 'string' } },
    definitions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          definition: { type: 'string' },
        },
        required: ['term', 'definition'],
      },
    },
    topics: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'concepts', 'keyPoints', 'definitions', 'topics'],
};

export async function generateGroundedSummary(
  materialTitle: string,
  text: string,
): Promise<{ summary: SummaryOutput; provider: string; model: string; chunksProcessed: number }> {
  const chunks = splitIntoChunks(text);
  const providerState: ProviderState = { preferGemini: false };
  const systemInstruction =
    'You are an academic study assistant. Summarize ONLY facts, concepts, and definitions explicitly present in the provided student study material. Never invent facts or silently add outside knowledge.';

  if (chunks.length === 1) {
    const prompt = `Study material title: "${materialTitle}"

Generate a comprehensive structured JSON summary with keys:
- overview (concise high-level summary)
- introduction (context and scope from the material)
- importantConcepts (array of { title, explanation })
- keyPoints (array of crisp bullet strings)
- definitions (array of { term, definition } explicitly defined or explained in the text)
- importantTopics (array of distinct topic names found in the material)
- conclusion (closing synthesis grounded in the material)

Source Material:
${chunks[0]}`;

    const res = await generateValidatedJson(
      systemInstruction,
      prompt,
      summarySchema,
      SUMMARY_JSON_SCHEMA,
      providerState,
    );
    return {
      summary: res.data,
      provider: res.provider,
      model: res.model,
      chunksProcessed: 1,
    };
  }

  // Chunk-based processing for long documents: process every chunk first, then merge
  const chunkNotesSchema = z.object({
    summary: z.string().min(10),
    concepts: z.array(z.object({ title: z.string(), explanation: z.string() })).max(15),
    keyPoints: z.array(z.string()).max(20),
    definitions: z.array(z.object({ term: z.string(), definition: z.string() })).max(15),
    topics: z.array(z.string()).max(12),
  });

  const partialNotes: Array<z.infer<typeof chunkNotesSchema>> = [];
  for (let i = 0; i < chunks.length; i++) {
    if (i > 0 && !providerState.preferGemini) {
      await sleep(CHUNK_PACING_MS);
    }
    const chunkPrompt = `Extract grounded notes from section ${i + 1} of ${chunks.length} of "${materialTitle}".
Do not omit key facts, terms, or topics in this section. Output JSON with keys: summary, concepts, keyPoints, definitions, topics.

Section ${i + 1}:
${chunks[i]}`;
    const res = await generateValidatedJson(
      systemInstruction,
      chunkPrompt,
      chunkNotesSchema,
      CHUNK_NOTES_JSON_SCHEMA,
      providerState,
    );
    partialNotes.push(res.data);
  }

  if (!providerState.preferGemini) {
    await sleep(CHUNK_PACING_MS);
  }

  const mergePrompt = `Combine ALL extracted section notes below from "${materialTitle}" (${chunks.length} sections) into ONE unified structured JSON summary with keys: overview, introduction, importantConcepts, keyPoints, definitions, importantTopics, conclusion.
Preserve important concepts and topics from every section without silently ignoring later sections.

Section Notes:
${JSON.stringify(partialNotes)}`;

  const merged = await generateValidatedJson(
    systemInstruction,
    mergePrompt,
    summarySchema,
    SUMMARY_JSON_SCHEMA,
    providerState,
  );
  return {
    summary: merged.data,
    provider: merged.provider,
    model: merged.model,
    chunksProcessed: chunks.length,
  };
}

export async function generateGroundedFlashcards(
  materialTitle: string,
  text: string,
  count: number,
  difficulty: DifficultyLevel | 'mixed',
): Promise<{ cards: FlashcardsOutput['cards']; provider: string; model: string }> {
  const safeCount = Math.max(3, Math.min(25, Math.round(count || 10)));
  const excerpt = splitIntoChunks(text, 24_000, 0)[0] ?? text.slice(0, 24_000);

  const systemInstruction =
    'You are an expert academic tutor creating high-retention flashcards strictly from the student study material provided. Never invent facts absent from the source.';

  const prompt = `Create exactly ${safeCount} study flashcards from "${materialTitle}".
Target difficulty: ${difficulty === 'mixed' ? 'mix of easy, medium, and hard' : difficulty}.
Each flashcard must include:
- question (clear, testable prompt)
- answer (concise accurate answer based strictly on the material)
- topic (concise topic label from the material)
- difficulty ("easy" | "medium" | "hard")

Return JSON: { "cards": [...] }

Study Material:
${excerpt}`;

  const schemaJson = {
    type: 'object',
    properties: {
      cards: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            answer: { type: 'string' },
            topic: { type: 'string' },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
          },
          required: ['question', 'answer', 'topic', 'difficulty'],
        },
      },
    },
    required: ['cards'],
  };

  const res = await generateValidatedJson(systemInstruction, prompt, flashcardsSchema, schemaJson);
  return {
    cards: res.data.cards.slice(0, safeCount),
    provider: res.provider,
    model: res.model,
  };
}

export async function generateGroundedQuiz(input: {
  materialTitle: string;
  text: string;
  questionCount: number;
  difficulty: DifficultyLevel;
  topicFilter?: string;
  questionTypes: QuestionType[];
}): Promise<{
  title: string;
  publicQuestions: QuizQuestionPublic[];
  fullQuestions: QuizQuestionFull[];
  provider: string;
  model: string;
}> {
  const safeCount = Math.max(3, Math.min(20, Math.round(input.questionCount || 8)));
  const allowedTypes: QuestionType[] =
    input.questionTypes.length > 0 ? input.questionTypes : ['mcq', 'true_false', 'fill_blank'];
  const excerpt = splitIntoChunks(input.text, 24_000, 0)[0] ?? input.text.slice(0, 24_000);

  const systemInstruction =
    'You are a rigorous academic examiner creating quizzes strictly grounded in the provided study material. Never fabricate facts outside the material.';

  const topicClause = input.topicFilter?.trim()
    ? `Focus questions primarily on the topic: "${input.topicFilter.trim()}".`
    : 'Distribute questions across the key topics present in the material.';

  const prompt = `Create a ${input.difficulty}-difficulty quiz with ${safeCount} questions based strictly on "${input.materialTitle}".
${topicClause}
Allowed question types (include variety from these): ${allowedTypes.join(', ')}.

Strict formatting rules:
1. For "mcq": provide an "options" array containing EXACTLY 4 DISTINCT non-empty option strings, and set "correctAnswer" to match one of those 4 strings verbatim.
2. For "true_false": set "options" to ["True", "False"] and "correctAnswer" to either "True" or "False".
3. For "fill_blank": include "_____" inside "question" where the blank goes, omit "options" (or leave empty), and set "correctAnswer" to the exact short missing term/phrase (1-4 words).
4. Every question must include a clear "topic" label, "difficulty" ("easy" | "medium" | "hard"), and a grounded "explanation".

Return JSON: { "title": "...", "questions": [...] }

Study Material:
${excerpt}`;

  const schemaJson = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['mcq', 'true_false', 'fill_blank'] },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctAnswer: { type: 'string' },
            explanation: { type: 'string' },
            topic: { type: 'string' },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
          },
          required: ['type', 'question', 'correctAnswer', 'explanation', 'topic', 'difficulty'],
        },
      },
    },
    required: ['title', 'questions'],
  };

  const validatedSchema = quizResponseSchema.superRefine((val, ctx) => {
    for (let i = 0; i < val.questions.length; i++) {
      const q = val.questions[i];
      if (q.type === 'mcq') {
        if (!q.options || !validateMcqOptions(q.options)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `MCQ question #${i + 1} must have exactly 4 distinct options.`,
          });
        } else if (!q.options.some((opt) => opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase())) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `MCQ question #${i + 1} correctAnswer must match one of the 4 options.`,
          });
        }
      }
      if (q.type === 'true_false') {
        const lower = q.correctAnswer.trim().toLowerCase();
        if (lower !== 'true' && lower !== 'false') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `True/False question #${i + 1} correctAnswer must be True or False.`,
          });
        }
      }
    }
  });

  const res = await generateValidatedJson(systemInstruction, prompt, validatedSchema, schemaJson);

  // Randomize question order and normalize options
  const shuffled = [...res.data.questions]
    .slice(0, safeCount)
    .sort(() => Math.random() - 0.5);

  const fullQuestions: QuizQuestionFull[] = shuffled.map((q, idx) => {
    const id = `q_${idx + 1}`;
    if (q.type === 'mcq' && q.options) {
      const shuffledOpts = [...q.options].sort(() => Math.random() - 0.5);
      return {
        id,
        type: q.type,
        question: q.question,
        options: shuffledOpts,
        topic: q.topic.trim(),
        difficulty: q.difficulty,
        correctAnswer: q.correctAnswer.trim(),
        explanation: q.explanation.trim(),
      };
    }
    if (q.type === 'true_false') {
      return {
        id,
        type: q.type,
        question: q.question,
        options: ['True', 'False'],
        topic: q.topic.trim(),
        difficulty: q.difficulty,
        correctAnswer: q.correctAnswer.trim().toLowerCase() === 'true' ? 'True' : 'False',
        explanation: q.explanation.trim(),
      };
    }
    return {
      id,
      type: q.type,
      question: q.question,
      topic: q.topic.trim(),
      difficulty: q.difficulty,
      correctAnswer: q.correctAnswer.trim(),
      explanation: q.explanation.trim(),
    };
  });

  // Strip correctAnswer and explanation before returning to the browser
  const publicQuestions: QuizQuestionPublic[] = fullQuestions.map(
    ({ correctAnswer: _ca, explanation: _ex, ...rest }) => rest,
  );

  return {
    title: res.data.title.trim() || `${input.materialTitle} Quiz`,
    publicQuestions,
    fullQuestions,
    provider: res.provider,
    model: res.model,
  };
}

export interface TutorChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const TUTOR_SYSTEM_PROMPT = `You are StudyAI Tutor, a clear, supportive, knowledgeable AI study assistant built into StudyAI.
Help students understand concepts deeply, solve doubts step by step, create quick practice questions, and connect ideas clearly.

Formatting rules:
- Use clean, concise markdown (short paragraphs, bullet lists, **bold** key terms, fenced code blocks when helpful).
- Match the student's depth: give crisp answers for quick questions and structured step-by-step explanations when asked to explain thoroughly.

Grounding rules:
- When study material context is provided, prioritize facts and terminology directly from that material.
- If the student asks something outside the provided material, answer helpfully as a tutor and briefly note when a detail goes beyond their uploaded notes.`;

async function callGroqChat(
  systemInstruction: string,
  messages: TutorChatMessage[],
  config: { apiKey: string; model: string },
): Promise<RawAiCallResult> {
  const maxAttempts = 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: systemInstruction },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
      }),
    });

    if (response.status === 429) {
      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      const errBody = await response.text().catch(() => '');
      const isDailyQuota = /tokens per day|TPD|RPD|requests per day/i.test(errBody);
      const isLongWait =
        (retryAfterMs !== null && retryAfterMs > GROQ_MAX_RETRY_WAIT_MS) ||
        isDailyQuota;

      if (!isLongWait && attempt + 1 < maxAttempts) {
        const waitMs = Math.min(GROQ_MAX_RETRY_WAIT_MS, retryAfterMs ?? 1_500);
        await sleep(waitMs);
        continue;
      }

      markGroqCooldown(retryAfterMs, isDailyQuota);
      throw new AiServiceError(
        'AI rate limit reached on Groq API. Please wait a moment and try again.',
        429,
      );
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new AiServiceError(
        `Groq API error (${response.status}): ${errText.slice(0, 200)}`,
        response.status === 413 ? 413 : 502,
      );
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new AiServiceError('Groq API returned an empty response.', 502);
    }
    return { text: content, provider: 'groq', model: config.model };
  }

  throw new AiServiceError('AI rate limit reached on Groq API. Please wait a moment and try again.', 429);
}

async function callGeminiChat(
  systemInstruction: string,
  messages: TutorChatMessage[],
): Promise<RawAiCallResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new AiServiceError(
      'No AI provider is configured. Set GROQ_API_KEY or GEMINI_API_KEY on the server.',
      503,
    );
  }

  const model = 'gemini-helium';
  const transcript = messages
    .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.content}`)
    .join('\n\n');
  const prompt =
    messages.length === 1
      ? messages[0].content
      : `Conversation so far:\n\n${transcript}\n\nRespond as Tutor to the student's latest message.`;

  try {
    const interaction = await ai.interactions.create({
      model,
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
    });
    const text = interaction.output_text?.trim();
    if (!text) {
      throw new AiServiceError('AI model returned an empty response.', 502);
    }
    return { text, provider: 'gemini', model };
  } catch (err) {
    if (err instanceof AiServiceError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
      throw new AiServiceError('AI rate limit reached. Please wait a moment and try again.', 429);
    }
    throw new AiServiceError(`AI request failed: ${msg}`, 502);
  }
}

export async function generateTutorChatReply(input: {
  messages: TutorChatMessage[];
  materialTitle?: string;
  materialContext?: string;
}): Promise<{ reply: string; provider: 'groq' | 'gemini'; model: string }> {
  const recentMessages = input.messages.slice(-24);
  const contextSnippet = input.materialContext?.trim().slice(0, 26_000) ?? '';
  const systemInstruction = contextSnippet
    ? `${TUTOR_SYSTEM_PROMPT}\n\nAttached Study Material${input.materialTitle ? ` ("${input.materialTitle}")` : ''}:\n"""\n${contextSnippet}\n"""`
    : TUTOR_SYSTEM_PROMPT;

  const groqConfig = getGroqConfig();
  const hasGemini = Boolean(getGeminiClient());

  if (groqConfig && !isGroqCoolingDown()) {
    try {
      const res = await callGroqChat(systemInstruction, recentMessages, groqConfig);
      return { reply: res.text, provider: res.provider, model: res.model };
    } catch (err) {
      const shouldFallback =
        hasGemini &&
        err instanceof AiServiceError &&
        (err.statusCode === 429 || err.statusCode === 413 || err.statusCode >= 500);
      if (shouldFallback) {
        const res = await callGeminiChat(systemInstruction, recentMessages);
        return { reply: res.text, provider: res.provider, model: res.model };
      }
      throw err;
    }
  }

  const res = await callGeminiChat(systemInstruction, recentMessages);
  return { reply: res.text, provider: res.provider, model: res.model };
}
