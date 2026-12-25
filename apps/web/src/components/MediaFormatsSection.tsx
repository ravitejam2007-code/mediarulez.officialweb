import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Film, Image as ImageIcon, Layers, Music } from 'lucide-react';
import { ONE_UI_EASE, OneUIReveal, OneUIStaggerGrid, oneUIChildVariant } from './OneUIMotion';

const MEDIA_CATEGORIES = [
  {
    id: 'video',
    label: 'Video Downloader',
    title: 'Ultra-HD 4K & 8K video downloads',
    summary:
      'Capture streams in crisp MP4, WEBM, or MKV with selectable frame rates, HDR preservation, and clean audio-video muxing.',
    highlights: [
      'Up to 8K 60fps & 4K HDR stream selection',
      'Clean MP4, WEBM, and MKV output formats',
      'Single-click CLI batch & playlist support',
    ],
    command: 'mediarulez video https://media.example.com/reel --quality 2160p',
    icon: <Film className="h-5 w-5 text-[#1A6DFF]" />,
  },
  {
    id: 'audio',
    label: 'Audio Extractor',
    title: 'Studio-grade lossless & MP3 audio',
    summary:
      'Extract pure audio tracks or download directly in FLAC, WAV, AAC, or 320kbps MP3 with clean metadata tags.',
    highlights: [
      'Lossless FLAC & WAV master quality retention',
      'Fast MP3 320kbps & M4A AAC extraction',
      'Automatic title, artist, and artwork tagging',
    ],
    command: 'mediarulez audio https://media.example.com/session --format flac',
    icon: <Music className="h-5 w-5 text-[#1A6DFF]" />,
  },
  {
    id: 'images',
    label: 'Image Saver',
    title: 'Full-resolution images & photo sets',
    summary:
      'Save uncompressed PNG, JPEG, WebP, and AVIF images individually or archive entire multi-image sets without compression loss.',
    highlights: [
      'Original source resolution with zero re-compression',
      'Supports PNG, JPEG, WebP, and AVIF formats',
      'Fast gallery & batch directory downloads via CLI',
    ],
    command: 'mediarulez image https://media.example.com/gallery --format png',
    icon: <ImageIcon className="h-5 w-5 text-[#1A6DFF]" />,
  },
];

export const MediaFormatsSection: React.FC = () => {
  const [selectedId, setSelectedId] = useState(MEDIA_CATEGORIES[0].id);
  const current = MEDIA_CATEGORIES.find((m) => m.id === selectedId) ?? MEDIA_CATEGORIES[0];

  return (
    <section id="formats" className="relative py-14 sm:py-20 lg:py-28">
      <div className="mx-auto max-w-[1220px] px-4 sm:px-6 lg:px-8">
        <OneUIReveal className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1A6DFF]/20 bg-white/80 px-3.5 py-1 text-[12px] sm:text-[12.5px] font-semibold text-[#1A6DFF]">
            <Layers className="h-3.5 w-3.5" />
            Built for Every Format
          </span>
          <h2 className="font-display mt-4 text-[1.75rem] font-semibold tracking-[-0.03em] text-[#0B0F19] sm:text-[2.5rem] lg:text-[2.75rem]">
            Crystal-clear downloads for video, audio &amp; images
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-[14.5px] sm:text-[15.5px] text-[#475467]">
            Choose your preferred media type and download clean files from either the Mediarulez
            Website or Mediarulez CLI.
          </p>
        </OneUIReveal>

        {/* Segmented Pill Selector */}
        <OneUIReveal delay={0.08} className="mt-8 sm:mt-10 flex flex-wrap justify-center">
          <div className="inline-flex max-w-full flex-wrap justify-center gap-1 sm:gap-1.5 rounded-[22px] sm:rounded-full border border-white/85 bg-white/65 p-1.5 shadow-sm backdrop-blur-xl">
            {MEDIA_CATEGORIES.map((item) => {
              const isActive = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`relative rounded-full px-3.5 sm:px-5 py-1.5 sm:py-2 text-[12.5px] sm:text-[13.5px] font-medium transition-colors cursor-pointer ${
                    isActive ? 'text-white' : 'text-[#334155] hover:text-[#0B0F19]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="oneui-media-pill"
                      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                      className="absolute inset-0 rounded-full bg-[#0B0F19] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </OneUIReveal>

        {/* Animated Media Detail Card */}
        <div className="mt-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.985 }}
              transition={{ duration: 0.36, ease: ONE_UI_EASE }}
              className="mr-oneui-card grid grid-cols-1 gap-6 sm:gap-8 p-5 sm:p-8 lg:grid-cols-12 lg:p-10"
            >
              <div className="min-w-0 lg:col-span-7">
                <div className="inline-flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-[14px] sm:rounded-[16px] bg-[#EAF2FF]">
                  {current.icon}
                </div>
                <h3 className="font-display mt-4 sm:mt-5 text-[1.45rem] font-semibold text-[#0B0F19] sm:text-[2rem]">
                  {current.title}
                </h3>
                <p className="mt-2.5 sm:mt-3 text-[14.5px] sm:text-[15.5px] leading-relaxed text-[#475467]">
                  {current.summary}
                </p>
                <div className="mt-5 sm:mt-6 block w-full sm:inline-flex sm:w-auto overflow-x-auto rounded-[16px] sm:rounded-full border border-[#DCEBFF] bg-[#F4F8FF] px-3.5 sm:px-4 py-2 font-mono text-[11.5px] sm:text-[12.5px] text-[#1A6DFF] whitespace-nowrap">
                  $ {current.command}
                </div>
              </div>

              <div className="flex flex-col justify-center gap-3 lg:col-span-5">
                {current.highlights.map((hl, idx) => (
                  <div
                    key={hl}
                    className="flex items-center gap-3.5 rounded-[20px] bg-gradient-to-r from-[#F2F7FF] via-[#F7FAFF] to-transparent px-4 py-3.5"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1A6DFF] text-[12px] font-semibold text-white">
                      {idx + 1}
                    </span>
                    <span className="text-[14px] font-medium text-[#0B0F19]">{hl}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* 3 Feature Cards */}
        <OneUIStaggerGrid className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
          {[
            {
              title: 'Smart Stream Detection',
              desc: 'Automatically resolves optimal video, lossless audio, and image sources cleanly in seconds.',
            },
            {
              title: 'Website + CLI Sync',
              desc: 'Use the instant browser downloader for quick saves or switch to Mediarulez CLI for high-speed batch runs.',
            },
            {
              title: 'Clean, Original Output',
              desc: 'Zero intrusive popups or bloated wrappers—just fast, reliable video, audio, and image downloads.',
            },
          ].map((card) => (
            <motion.div
              key={card.title}
              variants={oneUIChildVariant}
              className="mr-oneui-card p-6"
            >
              <h4 className="font-display text-[1.05rem] font-semibold text-[#0B0F19]">
                {card.title}
              </h4>
              <p className="mt-2 text-[14px] leading-relaxed text-[#475467]">{card.desc}</p>
            </motion.div>
          ))}
        </OneUIStaggerGrid>
      </div>
    </section>
  );
};
