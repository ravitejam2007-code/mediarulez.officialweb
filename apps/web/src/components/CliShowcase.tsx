import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, Play, Terminal } from 'lucide-react';
import { ONE_UI_EASE, OneUIReveal } from './OneUIMotion';

interface CommandSample {
  id: string;
  label: string;
  cmd: string;
  lines: { text: string; tone?: 'blue' | 'sky' | 'green' | 'muted' | 'default' }[];
}

const PRESET_COMMANDS: CommandSample[] = [
  {
    id: 'help',
    label: 'mediarulez --help',
    cmd: 'mediarulez --help',
    lines: [
      { text: '◆ Mediarulez CLI  v1.0.0 · Video, Image & Audio Downloader', tone: 'blue' },
      { text: 'USAGE', tone: 'default' },
      { text: '  mediarulez <command> [options]', tone: 'muted' },
      { text: '  mr <command> [options]', tone: 'muted' },
      { text: 'CORE COMMANDS', tone: 'default' },
      { text: '  download <url>       Auto-detect and download video, audio, or image', tone: 'sky' },
      { text: '  video <url>          Download video (4K / 1080p MP4, WEBM, MKV)', tone: 'sky' },
      { text: '  audio <url>          Extract audio (FLAC, MP3 320kbps, WAV, M4A)', tone: 'sky' },
      { text: '  image <url>          Save full-resolution images (PNG, JPG, WEBP)', tone: 'sky' },
      { text: '  inspect <url>        Preview available streams, resolutions & sizes', tone: 'sky' },
    ],
  },
  {
    id: 'video',
    label: 'mediarulez video',
    cmd: 'mediarulez video https://media.example.com/reel --quality 2160p',
    lines: [
      { text: '◆ Mediarulez CLI  v1.0.0 · Video Downloader', tone: 'blue' },
      { text: '▸ Source       https://media.example.com/reel', tone: 'sky' },
      { text: '▸ Stream       2160p 60fps · MP4 (H.264 + AAC)', tone: 'muted' },
      { text: '  [1/3] Fetching media manifest & streams...', tone: 'muted' },
      { text: '  [2/3] Downloading video & audio tracks (284.2 MB)...', tone: 'muted' },
      { text: '✓ [3/3] Saved cleanly to ./downloads/reel-2160p.mp4', tone: 'green' },
    ],
  },
  {
    id: 'audio',
    label: 'mediarulez audio',
    cmd: 'mediarulez audio https://media.example.com/session --format flac',
    lines: [
      { text: '◆ Mediarulez CLI  v1.0.0 · Audio Extractor', tone: 'blue' },
      { text: '▸ Format       FLAC Lossless', tone: 'sky' },
      { text: '  [1/2] Extracting lossless audio stream...', tone: 'muted' },
      { text: '✓ [2/2] Saved cleanly to ./downloads/session-master.flac (68.4 MB)', tone: 'green' },
    ],
  },
  {
    id: 'image',
    label: 'mediarulez image',
    cmd: 'mediarulez image https://media.example.com/gallery --format png',
    lines: [
      { text: '◆ Mediarulez CLI  v1.0.0 · Image Saver', tone: 'blue' },
      { text: '▸ Mode         Original Source Resolution (PNG)', tone: 'sky' },
      { text: '  Downloading 12 high-resolution frames...', tone: 'muted' },
      { text: '✓ Saved 12 images cleanly to ./downloads/gallery/', tone: 'green' },
    ],
  },
  {
    id: 'inspect',
    label: 'mediarulez inspect',
    cmd: 'mediarulez inspect https://media.example.com/reel',
    lines: [
      { text: '◆ Mediarulez CLI  v1.0.0 · Available Streams', tone: 'blue' },
      { text: '  video   mp4    2160p 60fps          284 MB', tone: 'muted' },
      { text: '  video   webm   1080p HDR            142 MB', tone: 'muted' },
      { text: '  audio   flac   lossless             68.4 MB', tone: 'muted' },
      { text: '  image   png    6000x4000 original   14.2 MB', tone: 'muted' },
    ],
  },
];

export const CliShowcase: React.FC = () => {
  const [activeId, setActiveId] = useState<string>('video');
  const [copied, setCopied] = useState(false);
  const [customCmd, setCustomCmd] = useState('');
  const [customLines, setCustomLines] = useState<CommandSample['lines'] | null>(null);

  const activeSample = PRESET_COMMANDS.find((c) => c.id === activeId) ?? PRESET_COMMANDS[0];

  const handleCopyInstall = () => {
    navigator.clipboard?.writeText('npm install -g @mediarulez/cli');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRunCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = customCmd.trim();
    if (!raw) return;
    const normalized = raw.replace(/^(mediarulez|mr)\s+/i, '');

    if (normalized.startsWith('--version') || normalized === '-v' || normalized === 'version') {
      setCustomLines([{ text: 'Mediarulez CLI v1.0.0', tone: 'blue' }]);
    } else if (normalized.startsWith('video')) {
      setCustomLines(PRESET_COMMANDS[1].lines);
    } else if (normalized.startsWith('audio')) {
      setCustomLines(PRESET_COMMANDS[2].lines);
    } else if (normalized.startsWith('image')) {
      setCustomLines(PRESET_COMMANDS[3].lines);
    } else if (normalized.startsWith('inspect')) {
      setCustomLines(PRESET_COMMANDS[4].lines);
    } else if (normalized.startsWith('help') || normalized.startsWith('--help')) {
      setCustomLines(PRESET_COMMANDS[0].lines);
    } else {
      setCustomLines([
        { text: `◆ Mediarulez CLI · Executing: ${raw}`, tone: 'blue' },
        { text: '▸ Output Directory: ./downloads (.mediarulez/config.json)', tone: 'sky' },
        { text: '✓ Media download command finished with exit code 0.', tone: 'green' },
      ]);
    }
    setCustomCmd('');
  };

  const displayedLines = customLines ?? activeSample.lines;
  const displayedCmd = customLines ? 'mediarulez interactive-session' : activeSample.cmd;

  const toneClass = (tone?: CommandSample['lines'][number]['tone']) => {
    switch (tone) {
      case 'blue':
        return 'text-[#1A6DFF] font-semibold';
      case 'sky':
        return 'text-[#2563EB]';
      case 'green':
        return 'text-emerald-600 font-medium';
      case 'muted':
        return 'text-[#475467]';
      default:
        return 'text-[#0B0F19] font-semibold';
    }
  };

  return (
    <section id="cli" className="relative py-14 sm:py-20 lg:py-28">
      <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Side: Typography & Command Pills */}
          <OneUIReveal className="min-w-0 lg:col-span-5">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#1A6DFF]/20 bg-white/80 px-3.5 py-1 text-[12px] sm:text-[12.5px] font-semibold text-[#1A6DFF] shadow-2xs">
              <Terminal className="h-3.5 w-3.5" />
              Mediarulez CLI
            </span>

            <h2 className="font-display mt-4 sm:mt-5 text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.03em] text-[#0B0F19] sm:text-[2.45rem] lg:text-[2.65rem]">
              Download any media right from your terminal
            </h2>

            <p className="mt-3.5 sm:mt-4 text-[14.5px] sm:text-[15.5px] leading-relaxed text-[#475467]">
              Grab 4K videos, extract lossless audio, inspect available streams, and automate batch
              image downloads using{' '}
              <code className="rounded-md bg-white/90 px-1.5 py-0.5 text-[13px] sm:text-[13.5px] font-semibold text-[#0B0F19] shadow-2xs">
                mediarulez
              </code>{' '}
              or its short{' '}
              <code className="rounded-md bg-white/90 px-1.5 py-0.5 text-[13px] sm:text-[13.5px] font-semibold text-[#0B0F19] shadow-2xs">
                mr
              </code>{' '}
              alias.
            </p>

            {/* Install Pill */}
            <div className="mt-5 sm:mt-6 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-[20px] border border-white/90 bg-white/90 px-3.5 sm:px-4 py-3 shadow-xs">
              <code className="min-w-0 truncate text-[12px] sm:text-[13px] font-medium text-[#0B0F19]">
                npm install -g @mediarulez/cli
              </code>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={handleCopyInstall}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#EAF2FF] px-3 py-1 text-[12px] font-semibold text-[#1A6DFF] transition-colors hover:bg-[#DCEBFF] cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </motion.button>
            </div>

            {/* Interactive Preset Chips */}
            <div className="mt-5 sm:mt-6 flex flex-wrap gap-2">
              {PRESET_COMMANDS.map((preset) => {
                const active = !customLines && activeId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setCustomLines(null);
                      setActiveId(preset.id);
                    }}
                    className={`rounded-full px-3 sm:px-3.5 py-1.5 sm:py-2 text-[11.5px] sm:text-[12.5px] font-mono transition-all cursor-pointer ${
                      active
                        ? 'bg-[#0B0F19] text-white shadow-[0_8px_20px_-6px_rgba(11,15,25,0.45)]'
                        : 'border border-white/80 bg-white/80 text-slate-700 hover:border-[#1A6DFF]/40 hover:bg-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </OneUIReveal>

          {/* Right Side: Interactive White + Sky-Blue Terminal */}
          <OneUIReveal delay={0.1} className="min-w-0 lg:col-span-7">
            <div className="mr-oneui-card overflow-hidden">
              <div className="mr-window-sky-header flex items-center justify-between gap-2 px-4 sm:px-5 py-3 sm:py-3.5">
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                  <span className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0 rounded-full bg-rose-400/90" />
                  <span className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0 rounded-full bg-amber-400/90" />
                  <span className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0 rounded-full bg-emerald-400/90" />
                  <span className="ml-2 truncate font-mono text-[11.5px] sm:text-[12px] font-medium text-[#334155]">
                    mediarulez — terminal
                  </span>
                </div>
                <span className="shrink-0 rounded-full bg-[#EAF2FF] px-2.5 sm:px-3 py-0.5 font-mono text-[10.5px] sm:text-[11px] font-semibold text-[#1A6DFF]">
                  mr v1.0.0
                </span>
              </div>

              <div className="bg-gradient-to-b from-[#F7FAFF] to-white p-4 sm:p-6 font-mono text-[11.5px] sm:text-[13px] leading-relaxed">
                <div className="overflow-x-auto pb-1">
                  <div className="flex items-center gap-2 text-[#475467] whitespace-nowrap">
                    <span className="font-semibold text-[#1A6DFF]">~/downloads</span>
                    <span className="text-slate-400">$</span>
                    <span className="font-medium text-[#0B0F19]">{displayedCmd}</span>
                  </div>

                  <motion.div
                    key={displayedCmd + displayedLines.length}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, ease: ONE_UI_EASE }}
                    className="mt-4 space-y-1.5 whitespace-pre"
                  >
                    {displayedLines.map((line, i) => (
                      <div key={i} className={toneClass(line.tone)}>
                        {line.text}
                      </div>
                    ))}
                  </motion.div>
                </div>

                <form
                  onSubmit={handleRunCustom}
                  className="mt-5 sm:mt-6 flex items-center gap-2 rounded-[16px] sm:rounded-[18px] border border-[#DCEBFF] bg-white px-3 sm:px-3.5 py-2 sm:py-2.5 shadow-2xs"
                >
                  <span className="font-semibold text-[#1A6DFF]">$</span>
                  <input
                    id="cli-playground-command"
                    name="cliCommand"
                    type="text"
                    autoComplete="off"
                    aria-label="Mediarulez CLI command"
                    value={customCmd}
                    onChange={(e) => setCustomCmd(e.target.value)}
                    placeholder="Try: mediarulez audio <url>"
                    className="min-w-0 flex-1 bg-transparent text-[12px] sm:text-[13px] text-[#0B0F19] placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#0B0F19] px-3 sm:px-3.5 py-1.5 text-[11px] sm:text-[11.5px] font-sans font-semibold text-white transition-colors hover:bg-[#1A6DFF] cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    Run
                  </button>
                </form>
              </div>
            </div>
          </OneUIReveal>
        </div>
      </div>
    </section>
  );
};
