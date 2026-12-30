import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clipboard,
  Copy,
  Cpu,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { ONE_UI_EASE, OneUIReveal } from '../components/OneUIMotion';
import { FormatPicker } from '../components/FormatPicker';
import {
  ApiClientError,
  ApiHealthResponse,
  createDownloadJob,
  downloadMediaBlob,
  ExtractedMediaItem,
  fetchApiHealth,
  fetchJobStatus,
  fetchOneTimeJobBlob,
  InspectResponse,
  inspectMediaUrl,
  JobStatusResponse,
  MediaCategory,
  normalizeMediaUrlInput,
} from '../lib/api';

interface DownloadedItem {
  id: string;
  kind: MediaCategory;
  filename: string;
  sourceUrl: string;
  ext: string;
  extractor: string;
  sizeLabel: string;
  cliCommand: string;
  downloadedAt: string;
}

interface UiErrorState {
  code: string;
  detail: string;
}

interface DownloaderPageProps {
  onNavigateHome: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
  onNavigate?: (path: string, e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Saved';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function saveBlobToDevice(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export const DownloaderPage: React.FC<DownloaderPageProps> = ({
  onNavigateHome,
  onNavigate,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [isFetching, setIsFetching] = useState(false);
  const [inspectData, setInspectData] = useState<InspectResponse | null>(null);
  const [busyOptionId, setBusyOptionId] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<JobStatusResponse | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<UiErrorState | null>(null);
  const [lastRetryAction, setLastRetryAction] = useState<(() => void) | null>(null);
  const [health, setHealth] = useState<ApiHealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [downloadedList, setDownloadedList] = useState<DownloadedItem[]>([]);

  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  const checkBackendHealth = useCallback(async () => {
    try {
      const status = await fetchApiHealth();
      setHealth(status);
      setHealthError(
        status.ffmpeg_available
          ? null
          : 'FFmpeg is unavailable on the API server — 1080p+ merging and MP3/M4A extraction require FFmpeg.'
      );
    } catch (err) {
      setHealth(null);
      setHealthError(
        err instanceof Error
          ? err.message
          : 'Cannot reach Mediarulez API backend. Start `npm run dev`.'
      );
    }
  }, []);

  useEffect(() => {
    void checkBackendHealth();
  }, [checkBackendHealth]);

  const recordSavedDownload = useCallback(
    (
      kind: MediaCategory,
      filename: string,
      ext: string,
      sizeBytes: number,
      extractorName: string,
      sourceUrl: string
    ) => {
      const cliKind = kind === 'more' ? 'download' : kind;
      setDownloadedList((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          kind,
          filename,
          sourceUrl,
          ext,
          extractor: extractorName,
          sizeLabel: formatSize(sizeBytes),
          cliCommand: `mediarulez ${cliKind} "${sourceUrl}"`,
          downloadedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev,
      ]);
    },
    []
  );

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        setUrlInput(text.trim());
        setErrorState(null);
      } else {
        setErrorState({
          code: 'CLIPBOARD_EMPTY',
          detail: 'Your clipboard does not contain a link yet.',
        });
      }
    } catch {
      setErrorState({
        code: 'CLIPBOARD_DENIED',
        detail: 'Clipboard access was blocked by the browser. Press Ctrl+V / Cmd+V in the box instead.',
      });
    }
  };

  const runFetchMetadata = async (rawTarget?: string) => {
    const normalized = normalizeMediaUrlInput(rawTarget ?? urlInput);
    if (!normalized || !/^https?:\/\//i.test(normalized)) {
      setErrorState({
        code: 'INVALID_URL',
        detail: 'Please paste a public post URL starting with https:// (for example YouTube, Instagram, X, or Facebook).',
      });
      return;
    }

    setUrlInput(normalized);
    setIsFetching(true);
    setErrorState(null);
    setLastRetryAction(() => () => void runFetchMetadata(normalized));
    stopPolling();
    setActiveJob(null);

    try {
      const data = await inspectMediaUrl(normalized);
      setInspectData(data);
    } catch (err) {
      setInspectData(null);
      if (err instanceof ApiClientError) {
        setErrorState({ code: err.code, detail: err.detail });
      } else {
        setErrorState({
          code: 'FETCH_FAILED',
          detail: err instanceof Error ? err.message : 'Failed to inspect URL.',
        });
      }
    } finally {
      setIsFetching(false);
    }
  };

  const handleFetchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runFetchMetadata();
  };

  const handleOptionDownload = async (item: ExtractedMediaItem) => {
    if (!inspectData) return;
    const sourceUrl = inspectData.source_url;
    setErrorState(null);
    setBusyOptionId(item.id);
    setLastRetryAction(() => () => void handleOptionDownload(item));
    stopPolling();

    try {
      if (item.mode === 'direct') {
        setActiveJob(null);
        const result = await downloadMediaBlob({
          url: sourceUrl,
          category: item.kind,
          format: item.ext,
          quality: item.quality,
          format_id: item.format_id,
          item_index: item.item_index,
        });
        saveBlobToDevice(result.blob, result.filename);
        recordSavedDownload(
          item.kind,
          result.filename,
          result.ext,
          result.sizeBytes,
          result.extractor,
          sourceUrl
        );
        setBusyOptionId(null);
        return;
      }

      // Enqueue background worker job for merged HD MP4 or FFmpeg audio transcode
      const initialJob = await createDownloadJob({
        url: sourceUrl,
        category: item.kind,
        format: item.ext,
        quality: item.quality,
        format_id: item.format_id,
        item_index: item.item_index,
      });
      setActiveJob(initialJob);

      const pollOnce = async () => {
        try {
          const status = await fetchJobStatus(initialJob.job_id);
          setActiveJob(status);

          if (status.status === 'completed' && status.download_url) {
            const downloaded = await fetchOneTimeJobBlob(
              status.download_url,
              status.filename || item.filename
            );
            saveBlobToDevice(downloaded.blob, downloaded.filename);
            recordSavedDownload(
              item.kind,
              downloaded.filename,
              downloaded.ext,
              downloaded.sizeBytes,
              downloaded.extractor,
              sourceUrl
            );
            setActiveJob((prev) => (prev ? { ...prev, downloaded: true, download_url: null } : null));
            setBusyOptionId(null);
            return;
          }

          if (status.status === 'failed') {
            setErrorState(
              status.error || {
                code: 'JOB_FAILED',
                detail: 'Background processing failed for that stream.',
              }
            );
            setBusyOptionId(null);
            return;
          }

          pollTimerRef.current = window.setTimeout(() => void pollOnce(), 900);
        } catch (pollErr) {
          setBusyOptionId(null);
          if (pollErr instanceof ApiClientError) {
            setErrorState({ code: pollErr.code, detail: pollErr.detail });
          } else {
            setErrorState({
              code: 'POLL_FAILED',
              detail: pollErr instanceof Error ? pollErr.message : 'Lost job polling connection.',
            });
          }
        }
      };

      pollTimerRef.current = window.setTimeout(() => void pollOnce(), 650);
    } catch (err) {
      setBusyOptionId(null);
      if (err instanceof ApiClientError) {
        setErrorState({ code: err.code, detail: err.detail });
      } else {
        setErrorState({
          code: 'DOWNLOAD_FAILED',
          detail: err instanceof Error ? err.message : 'Download request failed.',
        });
      }
    }
  };

  const handleDownloadCarouselZip = async () => {
    if (!inspectData) return;
    const sourceUrl = inspectData.source_url;
    setErrorState(null);
    setBusyOptionId('carousel-zip');
    setLastRetryAction(() => () => void handleDownloadCarouselZip());

    try {
      const result = await downloadMediaBlob({
        url: sourceUrl,
        category: 'image',
        format: 'Original',
        quality: 'Original',
      });
      saveBlobToDevice(result.blob, result.filename);
      recordSavedDownload(
        'image',
        result.filename,
        result.ext,
        result.sizeBytes,
        result.extractor,
        sourceUrl
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorState({ code: err.code, detail: err.detail });
      } else {
        setErrorState({
          code: 'DOWNLOAD_FAILED',
          detail: err instanceof Error ? err.message : 'Failed downloading image archive.',
        });
      }
    } finally {
      setBusyOptionId(null);
    }
  };

  const copyCli = (id: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="min-h-screen pt-24 pb-16 sm:pt-32 sm:pb-20">
      <div className="mx-auto max-w-[1140px] px-4 sm:px-6 lg:px-8">
        {/* Top Bar */}
        <div className="mb-5 sm:mb-6 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <a
            href="/"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-2 rounded-full border border-white/85 bg-white/75 px-3.5 sm:px-4 py-1.5 sm:py-2 text-[12.5px] sm:text-[13.5px] font-medium text-[#0B0F19] shadow-2xs backdrop-blur-xl transition-colors hover:bg-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Mediarulez Home
          </a>

          <div className="flex flex-wrap items-center gap-2">
            {health && !healthError && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/85 px-3 py-1.5 text-[11.5px] font-semibold text-emerald-700 backdrop-blur-md">
                <CheckCircle2 className="h-3.5 w-3.5" />
                API Ready · {health.queue_mode} · FFmpeg Active
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1A6DFF]/20 bg-white/80 px-3 sm:px-3.5 py-1.5 text-[11.5px] sm:text-[12px] font-semibold text-[#1A6DFF] backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5" />
              Mediarulez Web Downloader
            </span>
          </div>
        </div>

        {/* Health Warning */}
        <AnimatePresence>
          {healthError && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-amber-200 bg-amber-50/90 px-4 py-3 text-[13px] text-amber-900"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>{healthError}</span>
              </div>
              <button
                type="button"
                onClick={() => void checkBackendHealth()}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1 text-[12px] font-semibold text-amber-900 hover:bg-amber-100/60 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Retry Check
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Page Title */}
        <OneUIReveal className="mb-6 sm:mb-8">
          <h1 className="font-display text-[1.8rem] font-semibold leading-tight tracking-[-0.03em] text-[#0B0F19] sm:text-[2.45rem] lg:text-[2.9rem]">
            Inspect &amp; Save Video, Audio &amp; Images
          </h1>
          <p className="mt-2.5 max-w-2xl text-[14.5px] sm:text-[15.5px] text-[#475467]">
            Paste a link to any publicly accessible, non-DRM post (YouTube, Instagram, X, Facebook,
            or direct media) and click <strong className="font-semibold text-[#0B0F19]">Fetch</strong>{' '}
            to choose your resolution, MP3/M4A track, or carousel images.
          </p>
        </OneUIReveal>

        {/* URL Box + Paste + Fetch Studio Card */}
        <OneUIReveal delay={0.04}>
          <div className="mr-oneui-card p-4 sm:p-8">
            <form onSubmit={handleFetchSubmit}>
              <div className="flex flex-col gap-2.5 sm:gap-3 rounded-[22px] sm:rounded-[26px] border border-slate-200 bg-[#F8FAFF] p-2 sm:p-2.5 transition-shadow focus-within:border-[#1A6DFF]/45 focus-within:bg-white focus-within:shadow-[0_14px_34px_-16px_rgba(26,109,255,0.22)] md:flex-row md:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3 px-2.5 sm:px-3">
                  <Link2 className="h-4 w-4 shrink-0 text-[#1A6DFF]" />
                  <input
                    id="downloader-media-url"
                    name="mediaUrl"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    aria-label="Public post or media URL"
                    required
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Paste public YouTube, Instagram, X, or Facebook URL..."
                    className="min-w-0 w-full bg-transparent py-2 text-[13.5px] sm:text-[14px] text-[#0B0F19] placeholder:text-slate-400 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePaste()}
                    className="inline-flex flex-1 md:flex-initial items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-medium text-[#0B0F19] transition-colors hover:bg-slate-50 cursor-pointer"
                  >
                    <Clipboard className="h-3.5 w-3.5 text-[#1A6DFF]" />
                    Paste
                  </button>

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.96 }}
                    disabled={isFetching}
                    className="inline-flex flex-1 md:flex-initial shrink-0 items-center justify-center gap-2 rounded-full bg-[#0B0F19] px-6 py-2.5 sm:py-3 text-[13.5px] sm:text-[14px] font-medium text-white transition-colors hover:bg-[#1A6DFF] disabled:opacity-70 cursor-pointer"
                  >
                    {isFetching ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Fetching...
                      </>
                    ) : (
                      <>
                        <Search className="h-4 w-4" />
                        Fetch
                      </>
                    )}
                  </motion.button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-[12px] text-[#64748B]">
                <span>
                  Public, non-DRM media only. Temporary files auto-delete immediately or within 15
                  minutes.
                </span>
                <span className="flex items-center gap-3">
                  <a
                    href="/terms/"
                    onClick={(e) => onNavigate?.('/terms/', e)}
                    className="font-medium text-[#1A6DFF] hover:underline"
                  >
                    Terms
                  </a>
                  <a
                    href="/dmca/"
                    onClick={(e) => onNavigate?.('/dmca/', e)}
                    className="font-medium text-[#1A6DFF] hover:underline"
                  >
                    DMCA / Takedown
                  </a>
                </span>
              </div>
            </form>

            {/* Live Background Job Progress Bar */}
            <AnimatePresence>
              {activeJob && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mt-5 rounded-[20px] border border-[#DCEBFF] bg-[#F4F8FF] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0B0F19]">
                      <Cpu className="h-4 w-4 text-[#1A6DFF]" />
                      <span>{activeJob.stage}</span>
                    </div>
                    <span className="font-mono text-[11.5px] text-slate-500">
                      {activeJob.job_id} · {activeJob.progress}%
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(8, activeJob.progress)}%` }}
                      transition={{ duration: 0.3, ease: ONE_UI_EASE }}
                      className={`h-full rounded-full ${
                        activeJob.status === 'failed'
                          ? 'bg-rose-500'
                          : activeJob.status === 'completed'
                            ? 'bg-emerald-500'
                            : 'bg-[#1A6DFF]'
                      }`}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Structured Error Banner with Retry */}
            <AnimatePresence>
              {errorState && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-rose-200 bg-rose-50/85 px-4 py-3 text-[13px] text-rose-800"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <div>
                      <span className="mr-2 inline-block rounded-md bg-rose-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700">
                        {errorState.code}
                      </span>
                      <span>{errorState.detail}</span>
                    </div>
                  </div>
                  {lastRetryAction && (
                    <button
                      type="button"
                      disabled={isFetching || busyOptionId !== null}
                      onClick={() => lastRetryAction()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-rose-700 hover:bg-rose-100/70 disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </OneUIReveal>

        {/* Format Picker & Metadata Preview (populated after Fetch) */}
        {inspectData && (
          <FormatPicker
            inspectData={inspectData}
            busyOptionId={busyOptionId}
            onDownloadOption={(item) => void handleOptionDownload(item)}
            onDownloadCarouselZip={() => void handleDownloadCarouselZip()}
          />
        )}

        {/* Saved Downloads History */}
        <AnimatePresence>
          {downloadedList.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.985 }}
              transition={{ duration: 0.32, ease: ONE_UI_EASE }}
              className="mt-8"
            >
              <div className="mr-oneui-card p-4 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="font-display text-[1.15rem] sm:text-[1.25rem] font-semibold text-[#0B0F19]">
                      Downloaded ({downloadedList.length})
                    </h2>
                    <p className="text-[12.5px] sm:text-[13px] text-[#475467]">
                      Saved cleanly to your device — temporary server workspace purged automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDownloadedList([])}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3.5 py-1.5 text-[12px] sm:text-[12.5px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear List
                  </button>
                </div>

                <div className="mt-4 space-y-3">
                  <AnimatePresence initial={false}>
                    {downloadedList.map((item) => (
                      <motion.div
                        key={item.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.25, ease: ONE_UI_EASE }}
                        className="flex flex-col justify-between gap-3.5 sm:gap-4 rounded-[20px] sm:rounded-[24px] border border-slate-200/80 bg-[#F8FAFF] p-3.5 sm:p-4 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Saved · {item.ext}
                            </span>
                            <span className="text-[11.5px] text-slate-400">
                              {item.sizeLabel} · {item.extractor} · {item.downloadedAt}
                            </span>
                          </div>
                          <div className="mt-1.5 truncate text-[14.5px] sm:text-[15px] font-semibold text-[#0B0F19]">
                            {item.filename}
                          </div>
                          <div className="truncate font-mono text-[11.5px] sm:text-[12px] text-slate-500">
                            {item.sourceUrl}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyCli(item.id, item.cliCommand)}
                            className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#0B0F19] hover:bg-slate-50 cursor-pointer"
                          >
                            {copiedId === item.id ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Terminal className="h-3.5 w-3.5 text-[#1A6DFF]" />
                            )}
                            {copiedId === item.id ? 'CLI Copied' : 'Copy CLI'}
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom CLI Sync Callout */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[26px] border border-white/80 bg-white/75 px-6 py-4 backdrop-blur-xl">
          <div className="flex items-center gap-3 text-[13.5px] text-[#334155]">
            <Copy className="h-4 w-4 text-[#1A6DFF]" />
            <span>
              Prefer terminal automation? Use{' '}
              <code className="font-mono font-semibold text-[#0B0F19]">@mediarulez/cli</code> or run{' '}
              <code className="font-mono font-semibold text-[#0B0F19]">npm run update:extractors</code>{' '}
              to keep yt-dlp &amp; gallery-dl current.
            </span>
          </div>
          <a
            href="/#cli"
            onClick={onNavigateHome}
            className="text-[13.5px] font-semibold text-[#1A6DFF] hover:underline"
          >
            View CLI Guide →
          </a>
        </div>
      </div>
    </div>
  );
};
