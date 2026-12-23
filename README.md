# StudyAI — Personalised Learning and Assessment Platform

StudyAI transforms uploaded study materials (PDF, DOCX, TXT, Markdown) into grounded summaries, interactive flashcards, server-graded quizzes, weak-topic diagnostics, adaptive study schedules, and learning analytics.

## Project Architecture

- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS v4 (dark & light themes), Recharts, Lucide icons.
  - `src/pages/`: Auth, Dashboard, Materials, Flashcards, Quizzes, Study Planner, Analytics, Profile.
  - `src/services/`: Firebase Auth & Firestore persistence (`studyStore.ts`), authenticated API client (`api.ts`).
  - `src/context/`: `AuthContext.tsx`, `ThemeContext.tsx`.
  - `src/hooks/`: `useStudyData.ts` (live student data + automatic plan recalculation on quiz completion).
  - `src/utils/`: Pure domain engines for adaptive planning (`planner.ts`), quiz grading (`quizLogic.ts`), and analytics (`analytics.ts`) with `node:test` coverage.
- **Live Runtime Server (`server.ts` & `server/`)**: Express + Vite middleware serving on port `3000`.
  - Supports **Groq API** (`GROQ_API_KEY` + `GROQ_MODEL`) as primary LLM provider and server-side **Gemini Interactions API** (`GEMINI_API_KEY`) as automatic fallback.
  - Document extraction via `unpdf` (with scanned-PDF detection), `mammoth` (DOCX), and UTF-8 text/Markdown decoding.
  - Quiz answer keys are sealed with AES-256-GCM before returning questions to the browser so plaintext answers never leak prior to submission.
- **Modular Python Flask Backend (`backend/`)**: Complete standalone Flask REST API (`app.py`, `store.py`, `extract.py`, `llm.py`, `quiz.py`, `planner.py`, `analytics.py`, `config.py`, `requirements.txt`, `tests/test_studyai.py`).
- **Database Security**: `firebase-blueprint.json`, `security_spec.md`, `firestore.rules` (owner-only isolation under `users/{userId}`), `firestore.rules.test.ts`.

## Running the Live Application

```bash
npm install
npm run dev      # Starts Express + Vite on http://localhost:3000
npm run build    # Builds production client bundle
npm run start    # Starts production Express server
```

## Running the Standalone Python Flask Backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export GROQ_API_KEY="your_groq_key"
export GROQ_MODEL="llama-3.3-70b-versatile"
export FIREBASE_WEB_API_KEY="your_firebase_web_api_key"
python3 app.py
```

## Environment Variables (see `.env.example`)

- `GEMINI_API_KEY` — Server-side Gemini fallback API key.
- `GROQ_API_KEY` — Optional Groq API key (used as primary when configured).
- `GROQ_MODEL` — Groq model identifier (defaults to `llama-3.3-70b-versatile`).
- `QUIZ_SECRET` — Optional 32+ character secret for sealing quiz answer keys.
- `ALLOWED_ORIGIN` — Comma-separated CORS allowlist.

## REST API Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Server & AI provider status |
| `GET` | `/api/auth/me` | Bearer | Verify Firebase ID token |
| `POST` | `/api/materials/extract` | Bearer | Upload & extract PDF/DOCX/TXT/MD text |
| `POST` | `/api/ai/summary` | Bearer | Chunked grounded 7-section summary |
| `POST` | `/api/ai/flashcards` | Bearer | Generate grounded flashcards |
| `POST` | `/api/quiz/generate` | Bearer | Generate quiz with sealed answer key |
| `POST` | `/api/quiz/submit` | Bearer | Grade quiz server-side & flag weak topics |
| `POST` | `/api/planner/generate` | Bearer | Adaptive schedule (`w = 1 + 2(1-a)`) |

## Automated Tests

```bash
# TypeScript domain logic tests
npx --yes tsx --test src/utils/studyLogic.test.ts

# Firestore rules contract verification
npx --yes tsx --test firestore.rules.test.ts

# Python backend unittest suite (Groq mocked)
python3 -m unittest discover -s backend/tests -v
```

## Firebase Authentication Setup Notes

- Google Sign-In works immediately with the provisioned project.
- To enable Email/Password registration, open **Firebase Console → Authentication → Sign-in method** and enable **Email/Password**.

## Frontend Testing Checklist

- [ ] Toggle Dark and Light themes and verify contrast across every page.
- [ ] Sign in with Google or register with Email/Password (and verify email).
- [ ] Upload PDF, DOCX, TXT, and MD files; verify unsupported extension and oversized file errors.
- [ ] Verify scanned PDFs show the OCR-related error message.
- [ ] Rename and delete a material; confirm persistence after browser refresh.
- [ ] Generate a grounded summary and verify caching on re-open plus Regenerate action.
- [ ] Generate flashcards, flip card animation, Next/Prev, Shuffle, Mark Known/Difficult, and filter by Difficult.
- [ ] Configure a quiz (MCQ, True/False, Fill-in-the-blank + optional timer), verify network payload contains no `correctAnswer`, submit, and inspect explanations + weak topics.
- [ ] Create an adaptive study plan, verify past exam date validation, toggle session completion, and verify schedule updates after submitting a new quiz.
- [ ] Check Analytics KPIs, score trend chart, topic accuracy chart, strong/weak splits, and quiz history against actual Firestore records.
- [ ] Update Profile fields and verify persistence across reload.
