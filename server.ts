import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  extractTextFromBuffer,
  FileValidationError,
  MAX_FILE_SIZE_BYTES,
} from './server/extract';
import {
  AiServiceError,
  generateGroundedFlashcards,
  generateGroundedQuiz,
  generateGroundedSummary,
  generateTutorChatReply,
} from './server/ai';
import { sealQuizAnswerKey, unsealQuizAnswerKey } from './server/quizCrypto';
import { gradeQuizAttempt } from './src/utils/quizLogic';
import { generateAdaptiveStudySchedule } from './src/utils/planner';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

// Load public Firebase config for ID-token verification via Identity Toolkit REST API
let firebaseWebApiKey = '';
let firebaseProjectId = '';
try {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
      apiKey?: string;
      projectId?: string;
    };
    firebaseWebApiKey = cfg.apiKey ?? '';
    firebaseProjectId = cfg.projectId ?? '';
  }
} catch {
  // Handled gracefully when missing
}

interface AuthedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthedUser;
    }
  }
}

async function verifyFirebaseIdToken(idToken: string): Promise<AuthedUser | null> {
  if (!idToken || !firebaseWebApiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: u.localId,
      email: u.email ?? '',
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
    return;
  }
  req.user = user;
  next();
}

const allowedOrigins = new Set<string>(
  [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    ...(process.env.APP_URL ? [process.env.APP_URL] : []),
    ...(process.env.ALLOWED_ORIGIN ? process.env.ALLOWED_ORIGIN.split(',') : []),
  ]
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean),
);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Basic security headers (no X-Frame-Options so AI Studio iframe works cleanly)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/$/, '');
      if (allowedOrigins.has(normalized) || normalized.endsWith('.run.app')) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
});

// --- API Routes ---
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    projectId: firebaseProjectId || null,
    aiProviderConfigured: Boolean(
      (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim()) ||
        (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'),
    ),
    primaryProvider: process.env.GROQ_API_KEY?.trim() ? 'groq' : 'gemini',
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.post(
  '/api/materials/extract',
  requireAuth,
  (req, res, next) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'File exceeds the 15 MB upload limit.' });
          return;
        }
        res.status(400).json({ error: 'Invalid file upload request.' });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No file attached. Please choose a PDF, DOCX, TXT, or MD file.' });
        return;
      }
      const extracted = await extractTextFromBuffer(req.file.buffer, req.file.originalname);
      res.status(200).json(extracted);
    } catch (err) {
      if (err instanceof FileValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'Failed to extract text from document.';
      res.status(500).json({ error: message });
    }
  },
);

const summaryReqSchema = z.object({
  title: z.string().min(1).max(200),
  extractedText: z.string().min(20).max(450_000),
});

app.post('/api/ai/summary', requireAuth, async (req, res) => {
  try {
    const body = summaryReqSchema.parse(req.body);
    const result = await generateGroundedSummary(body.title, body.extractedText);
    res.json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Please provide a valid study material title and sufficient extracted text.' });
      return;
    }
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate summary.' });
  }
});

const flashcardsReqSchema = z.object({
  title: z.string().min(1).max(200),
  extractedText: z.string().min(20).max(450_000),
  count: z.number().int().min(3).max(25).optional().default(10),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).optional().default('mixed'),
});

app.post('/api/ai/flashcards', requireAuth, async (req, res) => {
  try {
    const body = flashcardsReqSchema.parse(req.body);
    const result = await generateGroundedFlashcards(
      body.title,
      body.extractedText,
      body.count,
      body.difficulty,
    );
    res.json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid flashcard generation parameters.' });
      return;
    }
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate flashcards.' });
  }
});

const chatReqSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(16_000),
      }),
    )
    .min(1)
    .max(50),
  materialTitle: z.string().max(200).optional(),
  materialContext: z.string().max(60_000).optional(),
});

app.post('/api/ai/chat', requireAuth, async (req, res) => {
  try {
    const body = chatReqSchema.parse(req.body);
    const result = await generateTutorChatReply({
      messages: body.messages,
      materialTitle: body.materialTitle,
      materialContext: body.materialContext,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Please send a valid message to StudyAI Tutor.' });
      return;
    }
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to get tutor reply.' });
  }
});

const quizGenerateSchema = z.object({
  materialTitle: z.string().min(1).max(200),
  extractedText: z.string().min(20).max(450_000),
  questionCount: z.number().int().min(3).max(20).optional().default(8),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
  topicFilter: z.string().max(120).optional(),
  questionTypes: z
    .array(z.enum(['mcq', 'true_false', 'fill_blank']))
    .min(1)
    .optional()
    .default(['mcq', 'true_false', 'fill_blank']),
  quizId: z.string().min(1).max(128).optional(),
});

app.post('/api/quiz/generate', requireAuth, async (req, res) => {
  try {
    const body = quizGenerateSchema.parse(req.body);
    const generated = await generateGroundedQuiz({
      materialTitle: body.materialTitle,
      text: body.extractedText,
      questionCount: body.questionCount,
      difficulty: body.difficulty,
      topicFilter: body.topicFilter,
      questionTypes: body.questionTypes,
    });

    const quizId = body.quizId || `quiz_${Date.now()}`;
    const answerKeyToken = sealQuizAnswerKey({
      ownerId: req.user!.uid,
      quizId,
      questions: generated.fullQuestions,
      createdAtMs: Date.now(),
    });

    res.json({
      quizId,
      title: generated.title,
      questions: generated.publicQuestions, // Answers stripped!
      answerKeyToken,
      provider: generated.provider,
      model: generated.model,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid quiz configuration parameters.' });
      return;
    }
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate quiz.' });
  }
});

const quizSubmitSchema = z.object({
  answerKeyToken: z.string().min(10).max(120_000),
  answers: z.record(z.string(), z.string()),
  durationSeconds: z.number().int().min(0).max(86_400).optional().default(0),
});

app.post('/api/quiz/submit', requireAuth, (req, res) => {
  try {
    const body = quizSubmitSchema.parse(req.body);
    const sealed = unsealQuizAnswerKey(body.answerKeyToken, req.user!.uid);
    const graded = gradeQuizAttempt(sealed.questions, body.answers);
    res.json({
      quizId: sealed.quizId,
      durationSeconds: body.durationSeconds,
      ...graded,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid quiz submission payload.' });
      return;
    }
    res.status(403).json({
      error: err instanceof Error ? err.message : 'Could not verify quiz submission token.',
    });
  }
});

const plannerSchema = z.object({
  title: z.string().min(1).max(200),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hoursPerDay: z.number().min(0.5).max(16),
  sessionDurationMinutes: z.number().int().min(15).max(180).optional().default(30),
  topics: z.array(z.string().min(1).max(120)).min(1).max(40),
  topicAccuracies: z.record(z.string(), z.number().min(0).max(1)).optional(),
});

app.post('/api/planner/generate', requireAuth, (req, res) => {
  try {
    const body = plannerSchema.parse(req.body);
    const schedule = generateAdaptiveStudySchedule(body);
    res.json(schedule);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Please check your exam date, daily hours, and topics.' });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to build study schedule.' });
  }
});

// Unknown API route handler
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    // Vite 8 middleware mode still injects /@vite/client targeting ws://host:24678 even when hmr/ws are false.
    // Serve a compatible WebSocket-free client shim so CSS injection works with zero connection errors.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || !queryToInject) return url;
  if (url.startsWith('.') || url.startsWith('/')) {
    const hashIdx = url.indexOf('#');
    const hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
    const base = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
    const sep = base.includes('?') ? '&' : '?';
    return base + sep + queryToInject + hash;
  }
  return url;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StudyAI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start StudyAI server:', err);
  process.exit(1);
});
