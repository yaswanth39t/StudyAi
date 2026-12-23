import { useState } from 'react';
import { Loader2, MailCheck, MessageSquareText, RefreshCw, Upload } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell, type NavRoute } from './components/AppShell';
import { CrystalBackdrop, useCrystalTouchRipple } from './components/CrystalMotion';
import { useStudyData } from './hooks/useStudyData';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { TutorChatPage } from './pages/TutorChatPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { FlashcardsPage } from './pages/FlashcardsPage';
import { QuizPage } from './pages/QuizPage';
import { PlannerPage } from './pages/PlannerPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ProfilePage } from './pages/ProfilePage';

function StudyAIWorkspace() {
  const { user, profile, authReady, resendVerificationEmail, refreshUserSession, logout } = useAuth();
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [verificationSent, setVerificationSent] = useState(false);

  const study = useStudyData();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-600 dark:text-slate-300 px-6">
        <div className="crystal-card rounded-2xl px-6 py-4 flex items-center gap-3 text-sm crystal-rise">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
          <span>Loading StudyAI…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  if (!user.emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6">
        <div className="crystal-card crystal-sheen crystal-rise max-w-md w-full rounded-2xl p-8 text-center space-y-4">
          <MailCheck className="mx-auto h-9 w-9 text-indigo-500" />
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Verify your email address
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            We sent a verification link to <span className="font-medium text-slate-900 dark:text-white">{user.email}</span>. Verify your email before accessing your private Firestore study workspace.
          </p>
          {verificationSent && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">
              A fresh verification email has been sent.
            </p>
          )}
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void refreshUserSession()}
              className="crystal-btn-primary touch-press w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white"
            >
              <RefreshCw className="h-4 w-4" />
              I have verified my email
            </button>
            <button
              type="button"
              onClick={async () => {
                await resendVerificationEmail();
                setVerificationSent(true);
              }}
              className="crystal-btn-secondary touch-press w-full rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Resend verification email
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="touch-press w-full text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 pt-1"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const displayName = profile?.displayName || user.displayName || 'Student';

  const headerAction =
    route !== 'materials' ? (
      <button
        type="button"
        onClick={() => setRoute('materials')}
        className="crystal-btn-primary touch-press inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
      >
        <Upload className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Upload Material</span>
      </button>
    ) : undefined;

  return (
    <AppShell activeRoute={route} onNavigate={setRoute} primaryAction={headerAction}>
      {study.error && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        >
          {study.error}
        </div>
      )}

      {route === 'dashboard' && (
        <DashboardPage
          displayName={displayName}
          materials={study.materials}
          flashcards={study.flashcards}
          schedules={study.schedules}
          progress={study.progress}
          analytics={study.analytics}
          onNavigate={setRoute}
          loading={study.loading}
        />
      )}

      {route === 'chat' && (
        <TutorChatPage
          materials={study.materials}
          sessions={study.chatSessions}
          onSendMessage={study.sendChatMessage}
          onDeleteSession={study.removeChatSession}
        />
      )}

      {route === 'materials' && (
        <MaterialsPage
          materials={study.materials}
          summaries={study.summaries}
          onUpload={study.uploadMaterial}
          onRename={study.renameMaterial}
          onDelete={study.deleteMaterial}
          onGenerateSummary={study.generateSummary}
          onNavigate={setRoute}
        />
      )}

      {route === 'flashcards' && (
        <FlashcardsPage
          materials={study.materials}
          flashcards={study.flashcards}
          onGenerate={study.generateFlashcardsForMaterial}
          onMarkStatus={study.markFlashcard}
          onDelete={study.removeFlashcard}
        />
      )}

      {route === 'quiz' && (
        <QuizPage
          materials={study.materials}
          attempts={study.attempts}
          allTopics={study.allTopics}
          onCreateQuiz={study.createQuiz}
          onSubmitQuiz={study.submitQuiz}
        />
      )}

      {route === 'planner' && (
        <PlannerPage
          schedules={study.schedules}
          allTopics={study.allTopics}
          topicAccuracyMap={study.topicAccuracyMap}
          onCreatePlan={study.createStudyPlan}
          onToggleSession={study.toggleStudySession}
          onDeletePlan={study.deleteSchedule}
        />
      )}

      {route === 'analytics' && (
        <AnalyticsPage analytics={study.analytics} attempts={study.attempts} />
      )}

      {route === 'profile' && <ProfilePage />}

      {route !== 'chat' && (
        <button
          type="button"
          onClick={() => setRoute('chat')}
          aria-label="Open AI Tutor Chat"
          className="crystal-btn-primary touch-press fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full px-4 py-3 text-xs font-semibold text-white shadow-[0_10px_28px_rgba(79,70,229,0.38)]"
        >
          <MessageSquareText className="h-4 w-4" />
          <span className="hidden sm:inline">Ask Tutor</span>
        </button>
      )}
    </AppShell>
  );
}

export default function App() {
  useCrystalTouchRipple();

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <CrystalBackdrop />
        <AuthProvider>
          <StudyAIWorkspace />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
