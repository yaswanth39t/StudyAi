import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  RotateCcw,
  Shuffle,
  Trash2,
} from 'lucide-react';
import type {
  DifficultyLevel,
  Flashcard,
  FlashcardStatus,
  StudyMaterial,
} from '../types/study';

interface FlashcardsPageProps {
  materials: StudyMaterial[];
  flashcards: Flashcard[];
  onGenerate: (
    material: StudyMaterial,
    count: number,
    difficulty: DifficultyLevel | 'mixed',
  ) => Promise<Flashcard[]>;
  onMarkStatus: (card: Flashcard, status: FlashcardStatus) => Promise<void>;
  onDelete: (cardId: string) => Promise<void>;
}

export function FlashcardsPage({
  materials,
  flashcards,
  onGenerate,
  onMarkStatus,
  onDelete,
}: FlashcardsPageProps) {
  const [selectedMaterialId, setSelectedMaterialId] = useState(materials[0]?.id ?? '');
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<DifficultyLevel | 'mixed'>('mixed');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<'all' | 'difficult' | 'new' | 'known'>('all');
  const [deckOrder, setDeckOrder] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const filteredCards = useMemo(() => {
    const base =
      filter === 'all' ? flashcards : flashcards.filter((c) => c.status === filter);
    if (!deckOrder) return base;
    const byId = new Map(base.map((c) => [c.id, c]));
    const ordered: Flashcard[] = [];
    for (const id of deckOrder) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) ordered.push(rest);
    return ordered;
  }, [flashcards, filter, deckOrder]);

  const safeIndex = filteredCards.length > 0 ? Math.min(index, filteredCards.length - 1) : 0;
  const activeCard = filteredCards[safeIndex] ?? null;

  const knownCount = flashcards.filter((c) => c.status === 'known').length;
  const difficultCount = flashcards.filter((c) => c.status === 'difficult').length;
  const progressPct =
    flashcards.length > 0 ? Math.round((knownCount / flashcards.length) * 100) : 0;

  const handleGenerate = async () => {
    const material = materials.find((m) => m.id === selectedMaterialId) ?? materials[0];
    if (!material) {
      setError('Upload a study material first before generating flashcards.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      await onGenerate(material, count, difficulty);
      setIndex(0);
      setFlipped(false);
      setFilter('all');
      setDeckOrder(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Flashcard generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleShuffle = () => {
    const ids = filteredCards.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setDeckOrder(ids);
    setIndex(0);
    setFlipped(false);
  };

  const handleMark = async (status: FlashcardStatus) => {
    if (!activeCard) return;
    await onMarkStatus(activeCard, status);
    setFlipped(false);
    if (safeIndex < filteredCards.length - 1) {
      setIndex(safeIndex + 1);
    }
  };

  return (
    <div className="space-y-6">
      {/* Generator Bar */}
      <section className="crystal-card crystal-rise rounded-2xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-end gap-4">
          <div className="flex-1 min-w-0">
            <label htmlFor="fc-material" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Source study material
            </label>
            <select
              id="fc-material"
              value={selectedMaterialId || materials[0]?.id || ''}
              onChange={(e) => setSelectedMaterialId(e.target.value)}
              disabled={materials.length === 0}
              className="crystal-input w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            >
              {materials.length === 0 ? (
                <option value="">No uploaded materials available</option>
              ) : (
                materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="w-full sm:w-28">
            <label htmlFor="fc-count" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Cards
            </label>
            <input
              id="fc-count"
              type="number"
              min={3}
              max={25}
              value={count}
              onChange={(e) => setCount(Number(e.target.value) || 10)}
              className="crystal-input w-full rounded-xl px-3 py-2.5 text-sm font-mono tabular-nums"
            />
          </div>

          <div className="w-full sm:w-36">
            <label htmlFor="fc-difficulty" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Difficulty
            </label>
            <select
              id="fc-difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DifficultyLevel | 'mixed')}
              className="crystal-input w-full rounded-xl px-3 py-2.5 text-sm"
            >
              <option value="mixed">Mixed</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <button
            type="button"
            disabled={generating || materials.length === 0}
            onClick={() => void handleGenerate()}
            className="crystal-btn-primary touch-press inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50 whitespace-nowrap"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
            <span>{generating ? 'Generating…' : 'Generate Flashcards'}</span>
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
      </section>

      {/* Mastery Progress & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="crystal-segmented flex items-center gap-1 p-1 rounded-xl w-fit">
          {(
            [
              { id: 'all', label: `All (${flashcards.length})` },
              { id: 'difficult', label: `Difficult (${difficultCount})` },
              { id: 'new', label: `New (${flashcards.filter((c) => c.status === 'new').length})` },
              { id: 'known', label: `Known (${knownCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setFilter(tab.id);
                setIndex(0);
                setFlipped(false);
              }}
              className={`touch-press px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-white/90 dark:bg-indigo-400/20 text-slate-900 dark:text-white border border-white/80 dark:border-indigo-300/25 shadow-xs'
                  : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-mono tabular-nums">Mastered: {progressPct}%</span>
          <div className="w-28 h-1.5 rounded-full bg-slate-300/50 dark:bg-slate-800/80 overflow-hidden">
            <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${progressPct}%` }} />
          </div>
          <button
            type="button"
            disabled={filteredCards.length < 2}
            onClick={handleShuffle}
            className="crystal-btn-secondary touch-press inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>Shuffle</span>
          </button>
        </div>
      </div>

      {/* Interactive 3D Flashcard Stage */}
      {!activeCard ? (
        <div className="crystal-card crystal-rise rounded-2xl py-16 px-6 text-center">
          <Layers className="mx-auto h-7 w-7 text-slate-400 mb-3" />
          <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            {flashcards.length === 0 ? 'No flashcards yet' : 'No cards match this filter'}
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {flashcards.length === 0
              ? 'Select a study material above and generate your first interactive flashcard deck.'
              : 'Switch filters above to continue reviewing your saved cards.'}
          </p>
        </div>
      ) : (
        <div className="max-w-2xl mx-auto space-y-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              {activeCard.topic} · {activeCard.difficulty} · {activeCard.status}
            </span>
            <span className="font-mono tabular-nums">
              Card {safeIndex + 1} / {filteredCards.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? 'Show question side' : 'Reveal answer side'}
            className="touch-press w-full h-[300px] sm:h-[320px] perspective-1200 block text-left group rounded-2xl"
          >
            <div
              className={`relative w-full h-full transition-transform duration-500 transform-style-preserve-3d ${
                flipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* Front */}
              <div className="absolute inset-0 backface-hidden crystal-card crystal-sheen rounded-2xl p-8 flex flex-col justify-between">
                <span className="text-xs font-medium text-indigo-600 dark:text-indigo-300">
                  Question
                </span>
                <p className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white leading-snug text-center [text-wrap:balance]">
                  {activeCard.question}
                </p>
                <span className="text-xs text-slate-500 dark:text-slate-400 text-center flex items-center justify-center gap-1.5">
                  <RotateCcw className="h-3.5 w-3.5" />
                  Tap card to reveal answer
                </span>
              </div>

              {/* Back */}
              <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-2xl border border-indigo-400/45 dark:border-indigo-300/35 bg-gradient-to-br from-indigo-100/82 to-sky-100/72 dark:from-indigo-950/75 dark:to-slate-900/70 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_18px_40px_-14px_rgba(79,70,229,0.28)] dark:shadow-[inset_0_1px_0_rgba(224,238,255,0.22),0_20px_48px_-14px_rgba(0,0,0,0.68)] p-8 flex flex-col justify-between">
                <span className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
                  Answer
                </span>
                <p className="text-base sm:text-lg leading-relaxed text-slate-900 dark:text-slate-100 text-center overflow-y-auto max-h-[190px]">
                  {activeCard.answer}
                </p>
                <span className="text-xs text-slate-600 dark:text-slate-400 text-center">
                  Tap to flip back
                </span>
              </div>
            </div>
          </button>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeIndex === 0}
                onClick={() => {
                  setIndex((i) => Math.max(0, i - 1));
                  setFlipped(false);
                }}
                aria-label="Previous flashcard"
                className="crystal-btn-secondary touch-press inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-medium disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={safeIndex >= filteredCards.length - 1}
                onClick={() => {
                  setIndex((i) => Math.min(filteredCards.length - 1, i + 1));
                  setFlipped(false);
                }}
                aria-label="Next flashcard"
                className="crystal-btn-secondary touch-press inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-medium disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleMark('difficult')}
                className="touch-press inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/14 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-500/22"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Mark Difficult</span>
              </button>
              <button
                type="button"
                onClick={() => void handleMark('known')}
                className="touch-press inline-flex items-center gap-1.5 rounded-xl bg-emerald-600/92 border border-emerald-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Mark Known</span>
              </button>
              <button
                type="button"
                onClick={() => void onDelete(activeCard.id)}
                aria-label="Delete flashcard"
                className="crystal-btn-secondary touch-press p-2 rounded-xl text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
