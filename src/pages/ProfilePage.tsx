import { useState, type FormEvent } from 'react';
import { CheckCircle2, LogOut, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export function ProfilePage() {
  const { user, profile, saveProfileChanges, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [institution, setInstitution] = useState(profile?.institution || '');
  const [major, setMajor] = useState(profile?.major || '');
  const [dailyGoal, setDailyGoal] = useState(profile?.dailyStudyGoalMinutes || 90);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await saveProfileChanges({
        displayName: displayName.trim() || 'Student',
        institution: institution.trim(),
        major: major.trim(),
        dailyStudyGoalMinutes: dailyGoal,
        themePreference: theme,
      });
      setSavedMsg('Profile preferences saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="crystal-card crystal-sheen crystal-rise rounded-2xl p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-center gap-4 pb-5 border-b border-slate-300/40 dark:border-blue-200/10">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-full object-cover border border-slate-200 dark:border-slate-700"
            />
          ) : (
            <div className="h-14 w-14 rounded-full bg-indigo-600/15 text-indigo-600 dark:text-indigo-300 flex items-center justify-center text-xl font-semibold">
              {(displayName || 'S').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
              {displayName || 'Student'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {user?.email} · {user?.emailVerified ? 'Verified account' : 'Pending email verification'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="pf-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Display name
            </label>
            <input
              id="pf-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pf-institution" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              University or school
            </label>
            <input
              id="pf-institution"
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="Optional"
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pf-major" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Program or major
            </label>
            <input
              id="pf-major"
              type="text"
              value={major}
              onChange={(e) => setMajor(e.target.value)}
              placeholder="Computer Science"
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pf-goal" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Daily study goal (minutes)
            </label>
            <input
              id="pf-goal"
              type="number"
              min={15}
              max={720}
              step={15}
              value={dailyGoal}
              onChange={(e) => setDailyGoal(Number(e.target.value) || 90)}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="pf-theme" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Interface theme
            </label>
            <select
              id="pf-theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            >
              <option value="dark">Dark (Midnight Navy)</option>
              <option value="light">Light (Crisp Slate)</option>
            </select>
          </div>
        </div>

        {savedMsg && (
          <p className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <span>{savedMsg}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-300/40 dark:border-blue-200/10">
          <button
            type="submit"
            disabled={saving}
            className="crystal-btn-primary touch-press inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving…' : 'Save Changes'}</span>
          </button>

          <button
            type="button"
            onClick={() => void logout()}
            className="crystal-btn-secondary touch-press inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </form>
    </div>
  );
}
