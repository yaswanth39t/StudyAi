import { useState, type CSSProperties, type FormEvent } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const HERO_IMAGE = '/src/assets/images/studyai_auth_hero_1797828882844.jpg';

export function AuthPage() {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, authError, clearAuthError } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await registerWithEmail(name, email, password);
      } else {
        await signInWithEmail(email, password);
      }
    } catch {
      // handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch {
      // handled in AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Clean 3-zone crystal top bar */}
      <header className="h-16 sticky top-0 z-20 crystal-panel border-b border-white/60 dark:border-blue-200/12 px-6 lg:px-10 flex items-center justify-between gap-8">
        <span className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          Study<span className="text-indigo-600 dark:text-indigo-400">AI</span>
        </span>
        <nav aria-label="Overview" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
          <a href="#features" className="touch-press px-2 py-1 rounded-md hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Summaries
          </a>
          <a href="#features" className="touch-press px-2 py-1 rounded-md hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Flashcards
          </a>
          <a href="#features" className="touch-press px-2 py-1 rounded-md hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Quizzes
          </a>
          <a href="#features" className="touch-press px-2 py-1 rounded-md hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Study Planner
          </a>
        </nav>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="crystal-btn-secondary touch-press inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10 lg:py-14">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left editorial visual column */}
          <div className="lg:col-span-6 crystal-rise group relative rounded-2xl overflow-hidden border border-white/55 dark:border-blue-200/20 shadow-[0_20px_48px_-16px_rgba(30,58,138,0.28)] dark:shadow-[0_24px_56px_-18px_rgba(0,0,0,0.72)] min-h-[300px] sm:min-h-[340px] lg:min-h-[540px] bg-gradient-to-br from-[#0B1224] via-[#101B36] to-[#1A1636] flex flex-col justify-end crystal-sheen">
            <img
              src={HERO_IMAGE}
              alt="Quiet modern university library study desk at dusk"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.035]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#070B14]/95 via-[#070B14]/62 to-[#070B14]/15" />
            <div className="relative z-10 p-3.5 sm:p-7 lg:p-9 pt-20 sm:pt-10">
              <div className="rounded-xl bg-[#0B1224]/45 backdrop-blur-md border border-white/20 p-4 sm:p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
                <p className="text-xs font-medium text-indigo-200 tracking-wide">
                  Personalised Learning & Assessment
                </p>
                <h1 className="mt-1.5 font-display text-xl sm:text-3xl lg:text-[2.1rem] font-semibold text-white leading-tight [text-wrap:balance]">
                  Turn your own notes into structured mastery.
                </h1>
                <div id="features" className="mt-3.5 sm:mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs text-slate-100/95">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-indigo-300 shrink-0" />
                    <span>Grounded document summaries</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-indigo-300 shrink-0" />
                    <span>Interactive spaced flashcards</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-indigo-300 shrink-0" />
                    <span>Server-graded adaptive quizzes</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-indigo-300 shrink-0" />
                    <span>Weighted exam study plans</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right crystal auth card */}
          <div className="lg:col-span-6 flex crystal-rise" style={{ '--rise-delay': '80ms' } as CSSProperties}>
            <div className="w-full h-full flex flex-col justify-center rounded-2xl crystal-card crystal-sheen p-6 sm:p-9">
              <div className="flex items-center gap-2.5 text-indigo-600 dark:text-indigo-300 mb-2">
                <BookOpen className="h-5 w-5" />
                <span className="text-sm font-medium">Student Workspace</span>
              </div>
              <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                {mode === 'signin' ? 'Sign in to StudyAI' : 'Create your student account'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300/85">
                Your materials, quizzes, and schedules stay privately synced to your account.
              </p>

              {/* Google Sign-In */}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleGoogle()}
                className="crystal-btn-secondary touch-press mt-6 w-full flex items-center justify-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="my-6 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex-1 h-px bg-slate-300/60 dark:bg-blue-200/12" />
                <span>or with email</span>
                <div className="flex-1 h-px bg-slate-300/60 dark:bg-blue-200/12" />
              </div>

              {/* Mode Switch */}
              <div className="crystal-segmented flex items-center gap-1 p-1 rounded-xl mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    clearAuthError();
                  }}
                  className={`touch-press flex-1 py-2 text-xs font-medium rounded-lg ${
                    mode === 'signin'
                      ? 'bg-white/90 dark:bg-indigo-400/20 text-slate-900 dark:text-white border border-white/80 dark:border-indigo-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_2px_6px_-2px_rgba(15,23,42,0.12)]'
                      : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    clearAuthError();
                  }}
                  className={`touch-press flex-1 py-2 text-xs font-medium rounded-lg ${
                    mode === 'register'
                      ? 'bg-white/90 dark:bg-indigo-400/20 text-slate-900 dark:text-white border border-white/80 dark:border-indigo-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_2px_6px_-2px_rgba(15,23,42,0.12)]'
                      : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {mode === 'register' && (
                  <div className="crystal-rise">
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Full name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Mehta"
                      className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/35 bg-rose-500/12 backdrop-blur-sm px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 leading-relaxed"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="crystal-btn-primary touch-press w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Please wait…'
                      : mode === 'signin'
                        ? 'Sign In'
                        : 'Create Account'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
