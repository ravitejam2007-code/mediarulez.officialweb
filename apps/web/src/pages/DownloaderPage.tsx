import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  Film,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Music,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { ONE_UI_EASE, OneUIReveal } from '../components/OneUIMotion';

type MediaCategory = 'video' | 'audio' | 'image' | 'more';

interface DownloadJob {
  id: string;
  category: MediaCategory;
  title: string;
  sourceUrl: string;
  format: string;
  quality: string;
  sizeLabel: string;
  cliCommand: string;
  createdAt: string;
}

interface DownloaderPageProps {
  onNavigateHome: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

const CATEGORY_PRESETS: Record<
  MediaCategory,
  {
    label: string;
    sampleUrl: string;
    sampleTitle: string;
    formats: string[];
    qualities: string[];
    cliSubcommand: string;
    size: string;
  }
> = {
  video: {
    label: 'Video',
    sampleUrl: 'https://media.example.com/watch/alpine-cinematic-4k',
    sampleTitle: 'Alpine Cinematic Reel',
    formats: ['MP4', 'WEBM', 'MKV', 'GIF'],
    qualities: ['4K (2160p 60fps)', '1080p HD', '720p Fast'],
    cliSubcommand: 'video',
    size: '284.2 MB',
  },
  audio: {
    label: 'Audio',
    sampleUrl: 'https://media.example.com/audio/midnight-session-master',
    sampleTitle: 'Midnight Studio Session',
    formats: ['FLAC', 'MP3', 'WAV', 'M4A'],
    qualities: ['24-bit / 96kHz Lossless', '320kbps High', '192kbps Standard'],
    cliSubcommand: 'audio',
    size: '68.4 MB',
  },
  image: {
    label: 'Images',
    sampleUrl: 'https://media.example.com/gallery/architecture-collection',
    sampleTitle: 'Architecture Collection',
    formats: ['PNG', 'JPG', 'WEBP', 'AVIF'],
    qualities: ['Original Resolution', '4K Optimized', 'Web Compressed'],
    cliSubcommand: 'image',
    size: '14.2 MB',
  },
  more: {
    label: 'Playlists & More',
    sampleUrl: 'https://media.example.com/playlist/creative-pack',
    sampleTitle: 'Media Bundle & Subtitles',
    formats: ['ZIP', 'SRT', 'JSON'],
    qualities: ['Complete Media Pack', 'Subtitles + Metadata', 'Manifest Only'],
    cliSubcommand: 'download',
    size: '118.0 MB',
  },
};

function createSampleBlob(job: DownloadJob): { blob: Blob; filename: string } {
  const safeBase = job.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const ext = job.format.toLowerCase();

  if (job.category === 'image' && (ext === 'png' || ext === 'jpg' || ext === 'webp')) {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 1280, 720);
      grad.addColorStop(0, '#DCEBFF');
      grad.addColorStop(1, '#1A6DFF');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1280, 720);
      ctx.fillStyle = '#0B0F19';
      ctx.font = 'bold 48px sans-serif';
      ctx.fillText('Mediarulez Image Export', 80, 340);
      ctx.font = '24px sans-serif';
      ctx.fillText(`${job.title} · ${job.quality}`, 80, 395);
    }
    const dataUrl = canvas.toDataURL('image/png');
    const byteString = atob(dataUrl.split(',')[1]);
    const bytes = new Uint8Array(byteString.length);
    for (let i = 0; i < byteString.length; i += 1) bytes[i] = byteString.charCodeAt(i);
    return {
      blob: new Blob([bytes], { type: 'image/png' }),
      filename: `${safeBase}.png`,
    };
  }

  if (ext === 'srt') {
    const srt = `1\n00:00:00,000 --> 00:00:04,000\nMediarulez Export — ${job.title}\n\n2\n00:00:04,500 --> 00:00:08,500\nSource: ${job.sourceUrl}\n`;
    return { blob: new Blob([srt], { type: 'text/plain;charset=utf-8' }), filename: `${safeBase}.srt` };
  }

  if (ext === 'wav') {
    // Valid minimal 0.4s silent PCM WAV header + buffer
    const sampleRate = 22050;
    const numSamples = Math.floor(sampleRate * 0.4);
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);
    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);
    return { blob: new Blob([buffer], { type: 'audio/wav' }), filename: `${safeBase}.wav` };
  }

  const manifest = {
    downloader: 'Mediarulez Web Downloader',
    title: job.title,
    category: job.category,
    sourceUrl: job.sourceUrl,
    requestedFormat: job.format,
    requestedQuality: job.quality,
    cliCommand: job.cliCommand,
    exportedAt: new Date().toISOString(),
  };
  return {
    blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }),
    filename: `${safeBase}-mediarulez-package.json`,
  };
}

export const DownloaderPage: React.FC<DownloaderPageProps> = ({ onNavigateHome }) => {
  const [category, setCategory] = useState<MediaCategory>('video');
  const [batchMode, setBatchMode] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [batchInput, setBatchInput] = useState('');
  const [format, setFormat] = useState(CATEGORY_PRESETS.video.formats[0]);
  const [quality, setQuality] = useState(CATEGORY_PRESETS.video.qualities[0]);
  const [isExtracting, setIsExtracting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [queue, setQueue] = useState<DownloadJob[]>([]);

  const preset = CATEGORY_PRESETS[category];

  const handleCategorySwitch = (next: MediaCategory) => {
    setCategory(next);
    setFormat(CATEGORY_PRESETS[next].formats[0]);
    setQuality(CATEGORY_PRESETS[next].qualities[0]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const urls = batchMode
      ? batchInput
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
      : [urlInput.trim()].filter(Boolean);

    if (urls.length === 0) return;

    setIsExtracting(true);
    setTimeout(() => {
      const newJobs: DownloadJob[] = urls.map((u, idx) => {
        const slug = u.split('/').filter(Boolean).pop() || `${category}-${idx + 1}`;
        const cleanTitle = slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        return {
          id: `${Date.now()}-${idx}`,
          category,
          title: cleanTitle,
          sourceUrl: u,
          format,
          quality,
          sizeLabel: preset.size,
          cliCommand: `mediarulez ${preset.cliSubcommand} "${u}" --format ${format.toLowerCase()}`,
          createdAt: 'Just now',
        };
      });
      setQueue((prev) => [...newJobs, ...prev]);
      setIsExtracting(false);
    }, 600);
  };

  const triggerFileSave = (job: DownloadJob) => {
    const { blob, filename } = createSampleBlob(job);
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };

  const copyCli = (id: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="min-h-screen pt-24 pb-16 sm:pt-32 sm:pb-20">
      <div className="mx-auto max-w-[1140px] px-4 sm:px-6 lg:px-8">
        {/* Back Breadcrumb */}
        <div className="mb-5 sm:mb-6 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <a
            href="/"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-2 rounded-full border border-white/85 bg-white/75 px-3.5 sm:px-4 py-1.5 sm:py-2 text-[12.5px] sm:text-[13.5px] font-medium text-[#0B0F19] shadow-2xs backdrop-blur-xl transition-colors hover:bg-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Mediarulez Home
          </a>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1A6DFF]/20 bg-white/80 px-3 sm:px-3.5 py-1.5 text-[11.5px] sm:text-[12px] font-semibold text-[#1A6DFF] backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5" />
            Mediarulez Web Downloader
          </span>
        </div>

        {/* Page Header */}
        <OneUIReveal className="mb-6 sm:mb-8">
          <h1 className="font-display text-[1.8rem] font-semibold leading-tight tracking-[-0.03em] text-[#0B0F19] sm:text-[2.45rem] lg:text-[2.9rem]">
            Download Video, Audio, Images &amp; More
          </h1>
          <p className="mt-2 sm:mt-2.5 max-w-2xl text-[14.5px] sm:text-[15.5px] text-[#475467]">
            Choose your media category, paste one or multiple links, customize output format and
            quality, and save files directly from your browser.
          </p>
        </OneUIReveal>

        {/* Main Downloader Panel */}
        <OneUIReveal delay={0.05}>
          <div className="mr-oneui-card overflow-hidden p-4 sm:p-8 lg:p-9">
            {/* Top Controls Row: Media Category Tabs + Single/Batch Toggle */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 sm:gap-4">
              <div className="inline-flex flex-wrap gap-1 rounded-[20px] sm:rounded-full bg-[#F1F5FC] p-1 sm:p-1.5">
                {(
                  [
                    { id: 'video', label: 'Video', icon: <Film className="h-3.5 w-3.5" /> },
                    { id: 'audio', label: 'Audio', icon: <Music className="h-3.5 w-3.5" /> },
                    { id: 'image', label: 'Images', icon: <ImageIcon className="h-3.5 w-3.5" /> },
                    {
                      id: 'more',
                      label: 'Playlists & More',
                      icon: <FileArchive className="h-3.5 w-3.5" />,
                    },
                  ] as const
                ).map((tab) => {
                  const active = category === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleCategorySwitch(tab.id)}
                      className={`relative inline-flex items-center gap-1.5 rounded-full px-3 sm:px-4 py-1.5 sm:py-2 text-[12px] sm:text-[13px] font-medium transition-colors cursor-pointer ${
                        active ? 'text-white' : 'text-slate-600 hover:text-[#0B0F19]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="downloader-page-tab"
                          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                          className="absolute inset-0 rounded-full bg-[#0B0F19] shadow-sm"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        {tab.icon}
                        {tab.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex self-start sm:self-auto items-center gap-1 rounded-full border border-slate-200 bg-[#F8FAFF] p-1">
                <button
                  type="button"
                  onClick={() => setBatchMode(false)}
                  className={`rounded-full px-3 sm:px-3.5 py-1.5 text-[12px] sm:text-[12.5px] font-medium transition-colors cursor-pointer ${
                    !batchMode ? 'bg-[#1A6DFF] text-white' : 'text-slate-600 hover:text-[#0B0F19]'
                  }`}
                >
                  Single Link
                </button>
                <button
                  type="button"
                  onClick={() => setBatchMode(true)}
                  className={`rounded-full px-3 sm:px-3.5 py-1.5 text-[12px] sm:text-[12.5px] font-medium transition-colors cursor-pointer ${
                    batchMode ? 'bg-[#1A6DFF] text-white' : 'text-slate-600 hover:text-[#0B0F19]'
                  }`}
                >
                  Batch Queue
                </button>
              </div>
            </div>

            {/* URL Form */}
            <form onSubmit={handleSubmit} className="mt-5 sm:mt-6">
              {!batchMode ? (
                <div className="flex flex-col gap-2.5 sm:gap-3 rounded-[22px] sm:rounded-[26px] border border-slate-200 bg-[#F8FAFF] p-2 sm:p-2.5 transition-shadow focus-within:border-[#1A6DFF]/45 focus-within:bg-white focus-within:shadow-[0_14px_34px_-16px_rgba(26,109,255,0.22)] sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3 px-2.5 sm:px-3">
                    <Link2 className="h-4 w-4 shrink-0 text-[#1A6DFF]" />
                    <input
                      type="url"
                      required
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder={`Paste ${preset.label.toLowerCase()} link here...`}
                      className="min-w-0 w-full bg-transparent py-2 text-[13.5px] sm:text-[14px] text-[#0B0F19] placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.96 }}
                    disabled={isExtracting}
                    className="inline-flex w-full sm:w-auto shrink-0 items-center justify-center gap-2 rounded-full bg-[#0B0F19] px-6 py-3 text-[13.5px] sm:text-[14px] font-medium text-white transition-colors hover:bg-[#1A6DFF] disabled:opacity-70 cursor-pointer"
                  >
                    {isExtracting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Preparing...
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4" />
                        Prepare Download
                      </>
                    )}
                  </motion.button>
                </div>
              ) : (
                <div className="space-y-3">
                  <textarea
                    rows={4}
                    value={batchInput}
                    onChange={(e) => setBatchInput(e.target.value)}
                    placeholder="Paste one media URL per line..."
                    className="w-full rounded-[24px] border border-slate-200 bg-[#F8FAFF] p-4 font-mono text-[13px] text-[#0B0F19] placeholder:text-slate-400 focus:border-[#1A6DFF]/45 focus:bg-white focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.96 }}
                      disabled={isExtracting}
                      className="inline-flex items-center gap-2 rounded-full bg-[#0B0F19] px-6 py-3 text-[14px] font-medium text-white transition-colors hover:bg-[#1A6DFF] cursor-pointer"
                    >
                      {isExtracting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Queuing Batch...
                        </>
                      ) : (
                        <>
                          <Layers className="h-4 w-4" />
                          Queue Batch Download
                        </>
                      )}
                    </motion.button>
                  </div>
                </div>
              )}

              {/* Format & Quality Options */}
              <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                    Output Format
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {preset.formats.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFormat(f)}
                        className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer ${
                          format === f
                            ? 'bg-[#EAF2FF] text-[#1A6DFF] ring-1 ring-[#1A6DFF]/35'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                    Target Quality
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {preset.qualities.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuality(q)}
                        className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition-all cursor-pointer ${
                          quality === q
                            ? 'bg-[#EAF2FF] text-[#1A6DFF] ring-1 ring-[#1A6DFF]/35'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </form>
          </div>
        </OneUIReveal>

        {/* Ready Downloads Queue (only shown after user initiates a download) */}
        <AnimatePresence>
          {queue.length > 0 && (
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
                      Ready Downloads ({queue.length})
                    </h2>
                    <p className="text-[12.5px] sm:text-[13px] text-[#475467]">
                      Click Save File to download directly or copy the equivalent Mediarulez CLI
                      command.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQueue([])}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3.5 py-1.5 text-[12px] sm:text-[12.5px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear List
                  </button>
                </div>

                <div className="mt-4 space-y-3">
                  <AnimatePresence initial={false}>
                    {queue.map((job) => (
                      <motion.div
                        key={job.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.25, ease: ONE_UI_EASE }}
                        className="flex flex-col justify-between gap-3.5 sm:gap-4 rounded-[20px] sm:rounded-[24px] border border-slate-200/80 bg-[#F8FAFF] p-3.5 sm:p-4 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              {job.format} · {job.quality}
                            </span>
                            <span className="text-[11.5px] text-slate-400">
                              {job.sizeLabel} · {job.createdAt}
                            </span>
                          </div>
                          <div className="mt-1.5 truncate text-[14.5px] sm:text-[15px] font-semibold text-[#0B0F19]">
                            {job.title}
                          </div>
                          <div className="truncate font-mono text-[11.5px] sm:text-[12px] text-slate-500">
                            {job.sourceUrl}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyCli(job.id, job.cliCommand)}
                            className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#0B0F19] hover:bg-slate-50 cursor-pointer"
                          >
                            {copiedId === job.id ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Terminal className="h-3.5 w-3.5 text-[#1A6DFF]" />
                            )}
                            {copiedId === job.id ? 'CLI Copied' : 'Copy CLI'}
                          </button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            onClick={() => triggerFileSave(job)}
                            className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-full bg-[#0B0F19] px-4 py-2 text-[12.5px] font-medium text-white hover:bg-[#1A6DFF] cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Save File
                          </motion.button>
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
              Prefer terminal automation? Install{' '}
              <code className="font-mono font-semibold text-[#0B0F19]">@mediarulez/cli</code> for
              unattended playlists and high-speed downloads.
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
