import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  History,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ChatMarkdown } from '../components/ChatMarkdown';
import type { ChatMessage, ChatSession, StudyMaterial } from '../types/study';

interface TutorChatPageProps {
  materials: StudyMaterial[];
  sessions: ChatSession[];
  onSendMessage: (input: {
    sessionId: string | null;
    text: string;
    materialId?: string;
    materialTitle?: string;
    materialContext?: string;
  }) => Promise<ChatSession>;
  onDeleteSession: (sessionId: string) => Promise<void>;
}

const GENERAL_STARTERS = [
  'Explain recursion with a simple real-world example',
  'Give me a 5-step plan to revise for an exam effectively',
  'Quiz me with 3 quick conceptual questions on calculus',
  'How do I remember complex definitions faster?',
];

const MATERIAL_STARTERS = [
  'Explain the main concepts from this material simply',
  'List the most important points I should memorize',
  'Quiz me with 3 practice questions from these notes',
  'Give me real-world examples for the key topics here',
];

function buildRelevantContext(
  materials: StudyMaterial[],
  selectedId: string,
  question: string,
): { materialId?: string; materialTitle?: string; materialContext?: string } {
  if (!selectedId || selectedId === 'general' || materials.length === 0) {
    return {};
  }

  const pickBestSnippet = (text: string, queryText: string, maxChars: number): string => {
    const cleaned = text.trim();
    if (cleaned.length <= maxChars) return cleaned;

    const terms = queryText
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);

    const paragraphs = cleaned.split(/\n{2,}/);
    if (terms.length === 0) return cleaned.slice(0, maxChars);

    const scored = paragraphs.map((p, idx) => {
      const lower = p.toLowerCase();
      let score = idx === 0 ? 1 : 0; // keep intro context slightly weighted
      for (const term of terms) {
        if (lower.includes(term)) score += 2;
      }
      return { idx, p, score };
    });

    const selectedIndices = new Set<number>();
    let total = 0;
    for (const item of [...scored].sort((a, b) => b.score - a.score || a.idx - b.idx)) {
      if (total + item.p.length + 2 > maxChars && selectedIndices.size > 0) continue;
      selectedIndices.add(item.idx);
      total += item.p.length + 2;
      if (total >= maxChars) break;
    }

    return scored
      .filter((s) => selectedIndices.has(s.idx))
      .sort((a, b) => a.idx - b.idx)
      .map((s) => s.p)
      .join('\n\n')
      .slice(0, maxChars);
  };

  if (selectedId === 'all') {
    const perDocLimit = Math.max(2_500, Math.floor(24_000 / Math.min(materials.length, 6)));
    const combined = materials
      .slice(0, 6)
      .map((m) => `### ${m.title}\n${pickBestSnippet(m.extractedText, question, perDocLimit)}`)
      .join('\n\n');
    return {
      materialId: 'all',
      materialTitle: `All materials (${Math.min(materials.length, 6)})`,
      materialContext: combined.slice(0, 26_000),
    };
  }

  const mat = materials.find((m) => m.id === selectedId);
  if (!mat) return {};
  return {
    materialId: mat.id,
    materialTitle: mat.title,
    materialContext: pickBestSnippet(mat.extractedText, question, 24_000),
  };
}

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function TutorChatPage({
  materials,
  sessions,
  onSendMessage,
  onDeleteSession,
}: TutorChatPageProps) {
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    () => sessions[0]?.id ?? null,
  );
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>(() =>
    materials.length > 0 ? materials[0].id : 'general',
  );
  const [draft, setDraft] = useState('');
  const [pendingUserMsg, setPendingUserMsg] = useState<ChatMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  // Sync material selection when switching between saved conversations
  useEffect(() => {
    if (activeSession?.materialId) {
      setSelectedMaterialId(activeSession.materialId);
    }
  }, [activeSession?.id, activeSession?.materialId]);

  // If the active session was deleted externally, select the next available one
  useEffect(() => {
    if (activeSessionId && !sessions.some((s) => s.id === activeSessionId)) {
      setActiveSessionId(sessions[0]?.id ?? null);
    }
  }, [sessions, activeSessionId]);

  const displayedMessages = useMemo(() => {
    const base = activeSession?.messages ?? [];
    return pendingUserMsg ? [...base, pendingUserMsg] : base;
  }, [activeSession?.messages, pendingUserMsg]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [displayedMessages.length, sending]);

  const handleStartNewChat = () => {
    setActiveSessionId(null);
    setErrorMsg(null);
    setPendingUserMsg(null);
    setHistoryOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 60);
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || sending) return;

    setDraft('');
    setErrorMsg(null);
    setSending(true);
    setPendingUserMsg({
      id: `pending_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    });

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    try {
      const ctx = buildRelevantContext(materials, selectedMaterialId, text);
      const updatedSession = await onSendMessage({
        sessionId: activeSessionId,
        text,
        ...ctx,
      });
      setActiveSessionId(updatedSession.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send message. Please try again.');
      setDraft(text);
    } finally {
      setPendingUserMsg(null);
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleCopy = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard may be blocked in some contexts
    }
  };

  const handleDelete = async (sessionId: string) => {
    try {
      await onDeleteSession(sessionId);
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
      }
    } catch {
      setErrorMsg('Failed to delete conversation.');
    }
  };

  const hasMaterialContext =
    selectedMaterialId !== 'general' && materials.length > 0;
  const starters = hasMaterialContext ? MATERIAL_STARTERS : GENERAL_STARTERS;

  const renderSessionList = () => (
    <div className="flex flex-col h-full">
      <div className="p-3.5 border-b border-slate-300/45 dark:border-blue-200/10">
        <button
          type="button"
          onClick={handleStartNewChat}
          className="crystal-btn-primary touch-press w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium text-white"
        >
          <MessageSquarePlus className="h-4 w-4" />
          <span>New chat</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {sessions.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No saved chats yet
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Every conversation stays saved automatically with no expiration.
            </p>
          </div>
        ) : (
          sessions.map((session) => {
            const isSelected = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 transition-colors ${
                  isSelected
                    ? 'bg-indigo-500/14 dark:bg-indigo-400/18 border border-indigo-400/35 dark:border-indigo-300/28'
                    : 'border border-transparent hover:bg-white/50 dark:hover:bg-white/6'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveSessionId(session.id);
                    setErrorMsg(null);
                    setHistoryOpen(false);
                  }}
                  className="touch-press flex-1 min-w-0 text-left"
                >
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {session.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {session.messages.length} msgs
                    {session.materialTitle ? ` · ${session.materialTitle}` : ''}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label={`Delete chat ${session.title}`}
                  onClick={() => void handleDelete(session.id)}
                  className="touch-press p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 opacity-75 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="crystal-rise h-[calc(100vh-10.5rem)] min-h-[540px] max-h-[840px] grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-5">
      {/* Desktop Chat History Sidebar */}
      <aside className="hidden lg:flex flex-col crystal-card rounded-2xl overflow-hidden">
        {renderSessionList()}
      </aside>

      {/* Mobile History Drawer */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close chat history"
            onClick={() => setHistoryOpen(false)}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
          />
          <div className="animate-drawer-in relative z-10 w-76 max-w-[84vw] crystal-panel border-r border-white/60 dark:border-blue-200/14 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-300/45 dark:border-blue-200/10">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Saved Conversations
              </span>
              <button
                type="button"
                aria-label="Close history"
                onClick={() => setHistoryOpen(false)}
                className="touch-press p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{renderSessionList()}</div>
          </div>
        </div>
      )}

      {/* Main Chat Panel */}
      <section className="crystal-card rounded-2xl flex flex-col overflow-hidden min-h-0">
        {/* Top Bar */}
        <header className="px-4 sm:px-5 py-3.5 border-b border-slate-300/45 dark:border-blue-200/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label="Open chat history"
              className="crystal-btn-secondary touch-press lg:hidden p-2 rounded-lg text-slate-700 dark:text-slate-200"
            >
              <History className="h-4 w-4" />
            </button>
            <div className="h-8 w-8 rounded-xl bg-indigo-500/16 border border-indigo-400/30 flex items-center justify-center shrink-0">
              <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                {activeSession?.title ?? 'StudyAI Tutor'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Ask doubts, revise concepts, or practice step by step
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto">
            <BookOpen className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <select
              aria-label="Study material context"
              value={selectedMaterialId}
              onChange={(e) => setSelectedMaterialId(e.target.value)}
              className="crystal-input flex-1 sm:w-[220px] rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 outline-none"
            >
              <option value="general">General Study Help</option>
              {materials.length > 0 && (
                <option value="all">All uploaded materials ({materials.length})</option>
              )}
              {materials.map((mat) => (
                <option key={mat.id} value={mat.id}>
                  {mat.title}
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
          {displayedMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-6">
              <div className="h-12 w-12 rounded-2xl bg-indigo-500/14 border border-indigo-400/30 flex items-center justify-center mb-4">
                <Sparkles className="h-6 w-6 text-indigo-600 dark:text-indigo-300" />
              </div>
              <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                How can I help you study today?
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md">
                {hasMaterialContext
                  ? 'Ask anything about your selected study notes. Every conversation saves automatically with no expiration.'
                  : 'Ask any study question or pick one of your uploaded materials above for grounded explanations.'}
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                {starters.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSend(prompt)}
                    className="crystal-card-subtle crystal-card-interactive touch-press rounded-xl p-3.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400/45"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            displayedMessages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`group max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-[0_6px_20px_rgba(79,70,229,0.28)]'
                        : 'crystal-card-subtle border border-white/60 dark:border-blue-200/15'
                    }`}
                  >
                    {isUser ? (
                      <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                        {msg.content}
                      </p>
                    ) : (
                      <ChatMarkdown content={msg.content} />
                    )}

                    <div
                      className={`mt-2 flex items-center gap-2 text-[10px] ${
                        isUser
                          ? 'justify-end text-indigo-100/80'
                          : 'justify-between text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span>{formatMessageTime(msg.createdAt)}</span>
                      {!isUser && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="touch-press inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-white/60 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="crystal-card-subtle rounded-2xl px-4 py-3 inline-flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                <span>Thinking…</span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Composer */}
        <footer className="p-3 sm:p-4 border-t border-slate-300/45 dark:border-blue-200/10">
          <div className="flex items-end gap-2.5">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              disabled={sending}
              placeholder="Ask StudyAI Tutor anything… (Enter to send, Shift+Enter for new line)"
              onKeyDown={handleKeyDown}
              onChange={(e) => {
                setDraft(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
              }}
              className="crystal-input flex-1 resize-none rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none max-h-[140px]"
            />
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="crystal-btn-primary touch-press h-[42px] w-[42px] shrink-0 rounded-xl inline-flex items-center justify-center text-white disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
