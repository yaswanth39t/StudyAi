import { useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Edit3,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { MaterialSummary, StudyMaterial } from '../types/study';
import type { NavRoute } from '../components/AppShell';

const BANNER_IMAGE = '/src/assets/images/studyai_materials_banner_1797828882390.jpg';
const ALLOWED_EXTS = ['.pdf', '.docx', '.txt', '.md', '.markdown'];
const MAX_BYTES = 15 * 1024 * 1024;

interface MaterialsPageProps {
  materials: StudyMaterial[];
  summaries: MaterialSummary[];
  onUpload: (
    file: File,
    opts: { title?: string; topic?: string; onProgress?: (p: number) => void },
  ) => Promise<StudyMaterial>;
  onRename: (id: string, title: string, topic?: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onGenerateSummary: (
    material: StudyMaterial,
    forceRegenerate?: boolean,
  ) => Promise<{ summary: MaterialSummary; cached: boolean }>;
  onNavigate: (route: NavRoute) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function MaterialsPage({
  materials,
  summaries,
  onUpload,
  onRename,
  onDelete,
  onGenerateSummary,
  onNavigate,
}: MaterialsPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [topicInput, setTopicInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(materials[0]?.id ?? null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameTopic, setRenameTopic] = useState('');

  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const [search, setSearch] = useState('');

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q) ||
        (m.topic || '').toLowerCase().includes(q),
    );
  }, [materials, search]);

  const selectedMaterial = useMemo(
    () => materials.find((m) => m.id === selectedId) ?? filteredMaterials[0] ?? null,
    [materials, selectedId, filteredMaterials],
  );

  const selectedSummary = useMemo(
    () =>
      selectedMaterial
        ? summaries.find((s) => s.materialId === selectedMaterial.id) ?? null
        : null,
    [summaries, selectedMaterial],
  );

  const validateAndUpload = async (file: File) => {
    setUploadError(null);
    setUploadSuccess(null);

    const lower = file.name.toLowerCase();
    const validExt = ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
    if (!validExt) {
      setUploadError('Unsupported file format. Please upload a PDF, DOCX, TXT, or Markdown (.md) file.');
      return;
    }
    if (file.size === 0) {
      setUploadError('This file is empty. Please select a document with readable content.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setUploadError('File exceeds the 15 MB upload limit.');
      return;
    }

    setUploading(true);
    setUploadProgress(5);
    try {
      const saved = await onUpload(file, {
        topic: topicInput.trim() || undefined,
        onProgress: (p) => setUploadProgress(p),
      });
      setSelectedId(saved.id);
      setTopicInput('');
      setUploadSuccess(`Uploaded "${saved.title}" (${saved.wordCount.toLocaleString()} words extracted).`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload study material.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void validateAndUpload(file);
  };

  const handleSummarize = async (force = false) => {
    if (!selectedMaterial) return;
    setSummarizing(true);
    setSummaryError(null);
    try {
      await onGenerateSummary(selectedMaterial, force);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Summary generation failed.');
    } finally {
      setSummarizing(false);
    }
  };

  const startRename = (mat: StudyMaterial) => {
    setRenamingId(mat.id);
    setRenameTitle(mat.title);
    setRenameTopic(mat.topic || 'General');
  };

  const commitRename = async () => {
    if (!renamingId || !renameTitle.trim()) return;
    await onRename(renamingId, renameTitle.trim(), renameTopic.trim() || 'General');
    setRenamingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Upload Banner */}
      <section className="crystal-rise crystal-sheen relative rounded-2xl overflow-hidden border border-white/55 dark:border-blue-200/20 shadow-[0_18px_40px_-16px_rgba(30,58,138,0.28)] dark:shadow-[0_22px_52px_-18px_rgba(0,0,0,0.68)] bg-[#0B1224]">
        <img
          src={BANNER_IMAGE}
          alt="Organized academic notes on a slate desk"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#070B14]/95 via-[#070B14]/82 to-[#0B1224]/70" />
        <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl font-semibold text-white">
              Upload your lecture notes & readings
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              Supports PDF, DOCX, TXT, and Markdown up to 15 MB. Every summary, flashcard deck, and quiz stays grounded strictly in your uploaded text.
            </p>
            <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-md">
              <label htmlFor="material-topic" className="sr-only">
                Optional topic label
              </label>
              <input
                id="material-topic"
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="Subject or topic (optional)"
                className="flex-1 rounded-xl border border-white/25 bg-white/10 backdrop-blur-md px-3.5 py-2 text-sm text-white placeholder:text-slate-300/80 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-400/30"
              />
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`lg:w-[340px] rounded-2xl border border-dashed p-6 text-center backdrop-blur-md transition-all duration-200 ${
              dragging
                ? 'border-indigo-300 bg-indigo-500/25 scale-[1.02]'
                : 'border-white/35 bg-white/8 hover:border-indigo-300/80 hover:bg-white/12'
            }`}
          >
            <Upload className="mx-auto h-6 w-6 text-indigo-300" />
            <p className="mt-2 text-sm font-medium text-white">
              Drag and drop file here
            </p>
            <p className="mt-0.5 text-xs text-slate-300">
              PDF · DOCX · TXT · MD (max 15 MB)
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,.markdown"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void validateAndUpload(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="crystal-btn-primary touch-press mt-4 rounded-xl px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
            >
              {uploading ? `Extracting… ${uploadProgress}%` : 'Choose File'}
            </button>
            {uploading && (
              <div className="mt-3 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-400 transition-all duration-150"
                  style={{ width: `${Math.max(8, uploadProgress)}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {uploadError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {uploadSuccess && (
        <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{uploadSuccess}</span>
        </div>
      )}

      {/* Split Library & Summary Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Library List */}
        <section className="lg:col-span-4 crystal-card crystal-rise rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2 mb-3 px-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Library ({materials.length})
            </h3>
          </div>
          <label htmlFor="materials-search" className="sr-only">
            Search materials
          </label>
          <input
            id="materials-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search materials or topics…"
            className="crystal-input w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 mb-3"
          />

          {filteredMaterials.length === 0 ? (
            <div className="text-center py-10 px-4">
              <BookOpen className="mx-auto h-6 w-6 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No study materials yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Upload a PDF, DOCX, TXT, or Markdown file above to get started.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5 max-h-[600px] overflow-y-auto pr-1">
              {filteredMaterials.map((mat) => {
                const isSelected = selectedMaterial?.id === mat.id;
                const isRenaming = renamingId === mat.id;
                return (
                  <li
                    key={mat.id}
                    className={`rounded-xl border p-3 transition-all duration-150 ${
                      isSelected
                        ? 'border-indigo-400/55 bg-indigo-500/12 dark:bg-indigo-400/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[inset_0_1px_0_rgba(224,238,255,0.14)]'
                        : 'border-slate-300/35 dark:border-blue-200/10 hover:bg-white/45 dark:hover:bg-white/5'
                    }`}
                  >
                    {isRenaming ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={renameTitle}
                          onChange={(e) => setRenameTitle(e.target.value)}
                          aria-label="Material title"
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090F1D] px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={renameTopic}
                          onChange={(e) => setRenameTopic(e.target.value)}
                          aria-label="Material topic"
                          placeholder="Topic"
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090F1D] px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void commitRename()}
                            className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(mat.id);
                            setShowRawText(false);
                            setSummaryError(null);
                          }}
                          className="w-full text-left"
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {mat.title}
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {mat.fileType.toUpperCase()} · {formatBytes(mat.fileSizeBytes)} ·{' '}
                            {mat.wordCount.toLocaleString()} words
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {mat.topic || 'General'}
                            {mat.hasSummary ? ' · Summarized' : ''}
                            {mat.flashcardCount > 0 ? ` · ${mat.flashcardCount} cards` : ''}
                          </p>
                        </button>
                        <div className="mt-2.5 flex items-center gap-3 border-t border-slate-200/60 dark:border-slate-800/60 pt-2">
                          <button
                            type="button"
                            onClick={() => startRename(mat)}
                            aria-label={`Rename ${mat.title}`}
                            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void onDelete(mat.id);
                              if (selectedId === mat.id) setSelectedId(null);
                            }}
                            aria-label={`Delete ${mat.title}`}
                            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Material Detail & Grounded Summary */}
        <section className="lg:col-span-8 crystal-card crystal-rise rounded-2xl p-6">
          {!selectedMaterial ? (
            <div className="py-16 text-center">
              <FileText className="mx-auto h-7 w-7 text-slate-400 mb-3" />
              <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Select or upload a study material
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Once selected, you can inspect extracted text, generate a structured AI summary, create flashcards, or launch a quiz.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedMaterial.topic || 'General'} · {selectedMaterial.fileType.toUpperCase()} ·{' '}
                    {selectedMaterial.pageCount ?? 1} page{(selectedMaterial.pageCount ?? 1) === 1 ? '' : 's'} ·{' '}
                    {selectedMaterial.wordCount.toLocaleString()} words
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-slate-900 dark:text-white break-words">
                    {selectedMaterial.title}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={summarizing}
                    onClick={() => void handleSummarize(Boolean(selectedSummary))}
                    className="crystal-btn-primary touch-press inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-white disabled:opacity-60 whitespace-nowrap"
                  >
                    {summarizing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : selectedSummary ? (
                      <RefreshCw className="h-3.5 w-3.5" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {summarizing
                        ? 'Summarizing…'
                        : selectedSummary
                          ? 'Regenerate Summary'
                          : 'Generate Summary'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('flashcards')}
                    className="crystal-btn-secondary touch-press inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Flashcards</span>
                  </button>
                </div>
              </div>

              {summaryError && (
                <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
                  {summaryError}
                </div>
              )}

              {/* Toggle between Summary and Extracted Text */}
              <div className="crystal-segmented flex items-center gap-1 p-1 rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => setShowRawText(false)}
                  className={`touch-press px-3.5 py-1.5 text-xs font-medium rounded-lg ${
                    !showRawText
                      ? 'bg-white/90 dark:bg-indigo-400/20 text-slate-900 dark:text-white border border-white/80 dark:border-indigo-300/25 shadow-xs'
                      : 'border border-transparent text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Structured Summary
                </button>
                <button
                  type="button"
                  onClick={() => setShowRawText(true)}
                  className={`touch-press px-3.5 py-1.5 text-xs font-medium rounded-lg ${
                    showRawText
                      ? 'bg-white/90 dark:bg-indigo-400/20 text-slate-900 dark:text-white border border-white/80 dark:border-indigo-300/25 shadow-xs'
                      : 'border border-transparent text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Extracted Text
                </button>
              </div>

              {showRawText ? (
                <div className="crystal-card-subtle rounded-xl p-5 max-h-[520px] overflow-y-auto">
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {selectedMaterial.extractedText}
                  </pre>
                </div>
              ) : !selectedSummary ? (
                <div className="crystal-card-subtle rounded-xl py-12 px-6 text-center">
                  <FileText className="mx-auto h-6 w-6 text-slate-400 mb-2" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No summary generated yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Generate a grounded summary containing overview, introduction, important concepts, key points, definitions, important topics, and conclusion.
                  </p>
                  <button
                    type="button"
                    disabled={summarizing}
                    onClick={() => void handleSummarize(false)}
                    className="crystal-btn-primary touch-press mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {summarizing ? 'Generating…' : 'Generate Summary'}
                  </button>
                </div>
              ) : (
                <div className="space-y-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cached summary · {selectedSummary.chunksProcessed ?? 1} section{(selectedSummary.chunksProcessed ?? 1) === 1 ? '' : 's'} processed
                  </p>

                  <div>
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1.5">
                      Overview
                    </h4>
                    <p>{selectedSummary.overview}</p>
                  </div>

                  <div>
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1.5">
                      Introduction
                    </h4>
                    <p>{selectedSummary.introduction}</p>
                  </div>

                  <div>
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
                      Important Concepts
                    </h4>
                    <dl className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {selectedSummary.importantConcepts.map((c, i) => (
                        <div
                          key={`${c.title}-${i}`}
                          className="crystal-card-subtle rounded-xl p-4"
                        >
                          <dt className="font-semibold text-slate-900 dark:text-slate-100">
                            {c.title}
                          </dt>
                          <dd className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {c.explanation}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div>
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
                      Key Points
                    </h4>
                    <ul className="space-y-1.5 list-disc pl-5">
                      {selectedSummary.keyPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  {selectedSummary.definitions.length > 0 && (
                    <div>
                      <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
                        Definitions
                      </h4>
                      <dl className="divide-y divide-slate-200/70 dark:divide-slate-800/70 border-y border-slate-200/70 dark:border-slate-800/70">
                        {selectedSummary.definitions.map((d, i) => (
                          <div key={`${d.term}-${i}`} className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <dt className="sm:col-span-4 font-semibold text-slate-900 dark:text-slate-100">
                              {d.term}
                            </dt>
                            <dd className="sm:col-span-8 text-slate-600 dark:text-slate-300">
                              {d.definition}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

                  <div>
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1.5">
                      Important Topics
                    </h4>
                    <p className="text-slate-700 dark:text-slate-300">
                      {selectedSummary.importantTopics.join(' · ')}
                    </p>
                  </div>

                  <div>
                    <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1.5">
                      Conclusion
                    </h4>
                    <p>{selectedSummary.conclusion}</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
