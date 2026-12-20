import React, {useRef, useState} from 'react';
import {
  FileText,
  Upload,
  X,
  Send,
  Loader2,
  BookOpen,
  Table2,
  MessageSquare,
} from 'lucide-react';

import type {LangCode, UiStrings} from '../i18n/translations';

interface ExtractedData {
  title?: string;
  theme?: string;
  keyPoints?: string[];
  metrics?: Array<{label: string; value: string}>;
  stakeholders?: string[];
  risks?: string[];
}

interface PolicyArchiveDrawerProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  ui: UiStrings;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
};

export function PolicyArchiveDrawer({
  open,
  onClose,
  lang,
  ui,
}: PolicyArchiveDrawerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('');
  const [dataBase64, setDataBase64] = useState<string>('');
  const [activeMode, setActiveMode] = useState<'summary' | 'extract' | 'qa'>(
    'summary',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [summaryText, setSummaryText] = useState<string>('');
  const [extracted, setExtracted] = useState<ExtractedData | null>(null);
  const [qaQuestion, setQaQuestion] = useState<string>('');
  const [qaHistory, setQaHistory] = useState<
    Array<{question: string; answer: string}>
  >([]);

  if (!open) return null;

  async function runAnalysis(
    mode: 'summary' | 'extract' | 'qa',
    target?: {fileName: string; mimeType: string; dataBase64: string},
    questionText?: string,
  ) {
    const fName = target?.fileName ?? fileName;
    const mType = target?.mimeType ?? mimeType;
    const b64 = target?.dataBase64 ?? dataBase64;
    if (!b64) return;

    setLoading(true);
    setError('');
    try {
      const resp = await fetch('/api/analyze-doc', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: fName,
          mimeType: mType,
          dataBase64: b64,
          mode,
          question: questionText,
          language: lang,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Could not analyze document.');
      }
      if (mode === 'summary') {
        setSummaryText(json.text || '');
      } else if (mode === 'extract') {
        if (json.data) {
          setExtracted(json.data as ExtractedData);
        } else if (json.rawText) {
          setSummaryText(json.rawText);
        }
      } else if (mode === 'qa' && questionText) {
        setQaHistory((prev) => [
          ...prev,
          {question: questionText, answer: json.text || ''},
        ]);
        setQaQuestion('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis request failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleFileSelect(file: File) {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const resolvedMime = file.type || MIME_BY_EXT[ext] || '';
    if (!resolvedMime || !Object.values(MIME_BY_EXT).includes(resolvedMime)) {
      setError(
        'Please select a PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx), or text file.',
      );
      return;
    }
    if (file.size > 18 * 1024 * 1024) {
      setError('File exceeds 18 MB limit.');
      return;
    }
    setError('');
    setSummaryText('');
    setExtracted(null);
    setQaHistory([]);

    const buf = await file.arrayBuffer();
    const b64 = arrayBufferToBase64(buf);
    setFileName(file.name);
    setMimeType(resolvedMime);
    setDataBase64(b64);
    setActiveMode('summary');
    await runAnalysis('summary', {
      fileName: file.name,
      mimeType: resolvedMime,
      dataBase64: b64,
    });
  }

  async function handleLoadPitchDeck() {
    setLoading(true);
    setError('');
    try {
      const resp = await fetch(
        `${import.meta.env.BASE_URL}assets/aistudio/__PITCH_DECK_fd4d3bf0.pdf`,
      );
      if (!resp.ok) {
        throw new Error('Could not load the bundled RBUI pitch deck.');
      }
      const buf = await resp.arrayBuffer();
      const b64 = arrayBufferToBase64(buf);
      const name = 'RBUI_Pitch_Deck.pdf';
      const mime = 'application/pdf';
      setFileName(name);
      setMimeType(mime);
      setDataBase64(b64);
      setSummaryText('');
      setExtracted(null);
      setQaHistory([]);
      setActiveMode('summary');
      await runAnalysis('summary', {
        fileName: name,
        mimeType: mime,
        dataBase64: b64,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
      setLoading(false);
    }
  }

  return (
    <aside
      aria-label={ui.policyArchive}
      className="fixed top-0 end-0 bottom-0 z-40 w-full max-w-[420px] flex flex-col bg-[#1e1a16]/96 border-s border-[#f4efe8]/15 text-[#f4efe8] shadow-2xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-[#f4efe8]/12">
        <div>
          <h2 className="font-display text-lg font-medium tracking-tight text-[#f4efe8]">
            {ui.policyArchive}
          </h2>
          <p className="text-xs text-[#cbbda9] mt-0.5">{ui.archiveSubtitle}</p>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-lg text-[#cbbda9] hover:text-[#f4efe8] hover:bg-[#f4efe8]/10 transition-colors cursor-pointer"
          aria-label={ui.close}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 border-b border-[#f4efe8]/10 space-y-2.5">
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx,.xlsx,.pptx,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFileSelect(f);
            e.target.value = '';
          }}
        />
        <div className="flex gap-2">
          <button
            onClick={() => inputRef.current?.click()}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg bg-[#d9a05b] text-[#1c1916] hover:bg-[#e5b272] transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {ui.uploadDoc}
          </button>
          <button
            onClick={handleLoadPitchDeck}
            disabled={loading}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg border border-[#f4efe8]/20 text-[#f4efe8] hover:bg-[#f4efe8]/10 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            {ui.rbuiDeck}
          </button>
        </div>

        {fileName && (
          <div className="flex items-center justify-between text-xs text-[#cbbda9] pt-1">
            <span className="truncate font-medium text-[#f4efe8]">
              {fileName}
            </span>
            <span className="shrink-0 ms-2 uppercase tracking-wide text-[11px] text-[#cbbda9]">
              {fileName.split('.').pop()}
            </span>
          </div>
        )}
      </div>

      {fileName && (
        <div className="grid grid-cols-3 gap-1 p-2 border-b border-[#f4efe8]/10 bg-[#171411]">
          <button
            onClick={() => {
              setActiveMode('summary');
              if (!summaryText && !loading) runAnalysis('summary');
            }}
            className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeMode === 'summary'
                ? 'bg-[#2c2620] text-[#f4efe8]'
                : 'text-[#a89b89] hover:text-[#f4efe8]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            {ui.summaryTab}
          </button>
          <button
            onClick={() => {
              setActiveMode('extract');
              if (!extracted && !loading) runAnalysis('extract');
            }}
            className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeMode === 'extract'
                ? 'bg-[#2c2620] text-[#f4efe8]'
                : 'text-[#a89b89] hover:text-[#f4efe8]'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            {ui.extractTab}
          </button>
          <button
            onClick={() => setActiveMode('qa')}
            className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeMode === 'qa'
                ? 'bg-[#2c2620] text-[#f4efe8]'
                : 'text-[#a89b89] hover:text-[#f4efe8]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {ui.askTab}
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto rbui-scroll p-5 space-y-4">
        {error && (
          <div className="p-3.5 rounded-lg border border-[#cf5d4e]/40 bg-[#cf5d4e]/15 text-xs text-[#f6cec8] leading-relaxed">
            {error}
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-2.5 text-sm text-[#d9a05b] py-6">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{ui.readingDoc}</span>
          </div>
        )}

        {!fileName && !loading && !error && (
          <div className="space-y-3 text-sm text-[#cbbda9] leading-relaxed pt-2">
            <p className="font-display text-base text-[#f4efe8]">
              {ui.archiveEmptyTitle}
            </p>
            <p>{ui.archiveEmptyBody}</p>
          </div>
        )}

        {activeMode === 'summary' && summaryText && !loading && (
          <div className="text-sm text-[#ece4d8] leading-relaxed whitespace-pre-wrap space-y-2">
            {summaryText}
          </div>
        )}

        {activeMode === 'extract' && extracted && !loading && (
          <div className="space-y-5 text-sm">
            <div>
              <p className="font-display text-base text-[#f4efe8]">
                {extracted.title || fileName}
              </p>
              {extracted.theme && (
                <p className="text-xs text-[#cbbda9] mt-1">{extracted.theme}</p>
              )}
            </div>

            {extracted.metrics && extracted.metrics.length > 0 && (
              <div>
                <p className="text-xs text-[#d9a05b] mb-2">{ui.metricsLabel}</p>
                <div className="divide-y divide-[#f4efe8]/10 border-t border-b border-[#f4efe8]/10">
                  {extracted.metrics.map((m, i) => (
                    <div
                      key={i}
                      className="flex items-baseline justify-between gap-4 py-2 text-xs"
                    >
                      <span className="text-[#cbbda9]">{m.label}</span>
                      <span className="font-mono-num text-[#f4efe8] text-end">
                        {m.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {extracted.keyPoints && extracted.keyPoints.length > 0 && (
              <div>
                <p className="text-xs text-[#d9a05b] mb-2">
                  {ui.takeawaysLabel}
                </p>
                <ul className="space-y-1.5 text-xs text-[#e8dfd2] leading-relaxed list-disc ps-4">
                  {extracted.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}

            {extracted.stakeholders && extracted.stakeholders.length > 0 && (
              <div>
                <p className="text-xs text-[#d9a05b] mb-1.5">
                  {ui.stakeholdersLabel}
                </p>
                <p className="text-xs text-[#e8dfd2] leading-relaxed">
                  {extracted.stakeholders.join(' · ')}
                </p>
              </div>
            )}

            {extracted.risks && extracted.risks.length > 0 && (
              <div>
                <p className="text-xs text-[#d9a05b] mb-2">{ui.risksLabel}</p>
                <ul className="space-y-1.5 text-xs text-[#f0d0c8] leading-relaxed list-disc ps-4">
                  {extracted.risks.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {activeMode === 'qa' && (
          <div className="space-y-4">
            {qaHistory.length === 0 && !loading && (
              <p className="text-xs text-[#cbbda9] leading-relaxed">
                {ui.qaEmptyHint}
              </p>
            )}
            {qaHistory.map((item, idx) => (
              <div
                key={idx}
                className="space-y-1.5 border-b border-[#f4efe8]/10 pb-3.5"
              >
                <p className="text-xs font-semibold text-[#d9a05b]">
                  {item.question}
                </p>
                <p className="text-xs text-[#ece4d8] leading-relaxed whitespace-pre-wrap">
                  {item.answer}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {fileName && activeMode === 'qa' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!qaQuestion.trim() || loading) return;
            runAnalysis('qa', undefined, qaQuestion.trim());
          }}
          className="p-4 border-t border-[#f4efe8]/12 flex items-center gap-2 bg-[#171411]"
        >
          <input
            type="text"
            value={qaQuestion}
            onChange={(e) => setQaQuestion(e.target.value)}
            placeholder={ui.qaPlaceholder}
            className="flex-1 bg-[#25201b] border border-[#f4efe8]/15 rounded-lg px-3 py-2 text-xs text-[#f4efe8] placeholder:text-[#8c8070] focus:outline-none focus:border-[#d9a05b]"
          />
          <button
            type="submit"
            disabled={loading || !qaQuestion.trim()}
            className="p-2.5 rounded-lg bg-[#d9a05b] text-[#1c1916] hover:bg-[#e5b272] disabled:opacity-40 transition-colors cursor-pointer"
            aria-label={ui.askTab}
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      )}
    </aside>
  );
}
