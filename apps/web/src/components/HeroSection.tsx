import React, { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Download, Film, Image as ImageIcon, Music } from 'lucide-react';
import { ONE_UI_EASE } from './OneUIMotion';

interface HeroSectionProps {
  onOpenDownload: () => void;
  onOpenDownloaderPage: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onOpenDownload,
  onOpenDownloaderPage,
}) => {
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  const orbY = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const dotY = useTransform(scrollYProgress, [0, 1], [0, -70]);
  const contentY = useTransform(scrollYProgress, [0, 1], [0, 44]);
  const contentOpacity = useTransform(scrollYProgress, [0, 0.85], [1, 0.25]);

  return (
    <section
      id="top"
      ref={heroRef}
      className="mr-hero-atmosphere relative overflow-hidden pt-32 pb-20 sm:pt-40 sm:pb-24 lg:pt-44 lg:pb-28"
    >
      {/* Upper-right subtle particle dot-matrix shimmer */}
      <motion.div
        aria-hidden="true"
        style={{ y: dotY }}
        className="mr-dot-matrix pointer-events-none absolute -top-6 right-0 h-[420px] w-[520px] opacity-65 [mask-image:radial-gradient(ellipse_at_top_right,black_20%,transparent_72%)]"
      />

      {/* Luminous Ambient Sky Orbs */}
      <motion.div
        aria-hidden="true"
        style={{ y: orbY }}
        className="mr-ambient-orb pointer-events-none absolute -right-24 top-14 h-[460px] w-[460px] rounded-full bg-[#77B1FF]/30 blur-[90px]"
      />
      <motion.div
        aria-hidden="true"
        style={{ y: orbY }}
        className="pointer-events-none absolute -left-24 top-24 h-[380px] w-[380px] rounded-full bg-[#9BC8FF]/30 blur-[85px]"
      />

      <motion.div
        style={{ y: contentY, opacity: contentOpacity }}
        className="relative z-10 mx-auto max-w-5xl px-4 text-center sm:px-6"
      >
        {/* Top Media Downloader Pill Banner */}
        <motion.a
          href="/downloader/"
          onClick={onOpenDownloaderPage}
          initial={{ opacity: 0, y: 16, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, ease: ONE_UI_EASE }}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="inline-flex items-center gap-2.5 rounded-full border border-white/85 bg-white/60 px-4 py-1.5 text-[13px] sm:text-[13.5px] font-medium text-[#1E293B] shadow-[0_8px_24px_-8px_rgba(26,109,255,0.18)] backdrop-blur-xl transition-colors hover:bg-white/85"
        >
          <span className="relative flex h-2.5 w-2.5 items-center justify-center">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2B7FFF] opacity-55" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#1A6DFF]" />
          </span>
          <span>Universal Media Downloader — Video, Audio &amp; Images</span>
          <ArrowRight className="h-3.5 w-3.5 text-[#334155]" />
        </motion.a>

        {/* Main Hero Heading */}
        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.72, delay: 0.08, ease: ONE_UI_EASE }}
          className="font-display mx-auto mt-8 max-w-4xl text-[2.45rem] font-semibold leading-[1.08] tracking-[-0.035em] text-[#0B0F19] sm:text-[3.5rem] lg:text-[4.3rem]"
        >
          Mediarulez – Save Video, Audio &amp; Images.
        </motion.h1>

        {/* Clean Downloader Subtitle */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.72, delay: 0.16, ease: ONE_UI_EASE }}
          className="mx-auto mt-5 max-w-2xl text-[1.1rem] font-medium leading-relaxed text-[#2C3648] sm:text-[1.35rem]"
        >
          Fast, clean downloads across Website and CLI — built for 4K video, lossless audio, and
          high-resolution images.
        </motion.p>

        {/* Primary CTA Row (Opens Separate Web Downloader Page) */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.68, delay: 0.24, ease: ONE_UI_EASE }}
          className="mt-9 flex flex-wrap items-center justify-center gap-4 sm:gap-5"
        >
          <motion.a
            href="/downloader/"
            onClick={onOpenDownloaderPage}
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.97 }}
            className="inline-flex items-center gap-2 rounded-full bg-[#0B0F19] px-7 py-3.5 text-[15.5px] font-medium text-white shadow-[0_14px_30px_-10px_rgba(11,15,25,0.5)] transition-colors hover:bg-[#192338]"
          >
            Open Web Downloader
            <ArrowUpRight className="h-4 w-4" />
          </motion.a>

          <motion.button
            type="button"
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.97 }}
            onClick={onOpenDownload}
            className="inline-flex items-center gap-2 rounded-full border border-white/85 bg-white/65 px-6 py-3.5 text-[15.5px] font-medium text-[#0B0F19] shadow-xs backdrop-blur-xl transition-colors hover:bg-white/90 cursor-pointer"
          >
            Download CLI
            <Download className="h-4 w-4" />
          </motion.button>
        </motion.div>

        {/* Supported Media Strip */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.72, delay: 0.34, ease: ONE_UI_EASE }}
          className="mt-10 flex flex-wrap justify-center gap-2.5"
        >
          {[
            { icon: <Film className="h-3.5 w-3.5 text-[#1A6DFF]" />, text: '4K & 8K Video (MP4 · WEBM · MKV)' },
            { icon: <Music className="h-3.5 w-3.5 text-[#1A6DFF]" />, text: 'Lossless Audio (FLAC · MP3 · WAV)' },
            { icon: <ImageIcon className="h-3.5 w-3.5 text-[#1A6DFF]" />, text: 'High-Res Images (PNG · JPG · WEBP)' },
          ].map((item) => (
            <span
              key={item.text}
              className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/60 px-4 py-2 text-[13px] font-medium text-[#1E293B] shadow-[0_8px_24px_-12px_rgba(15,32,68,0.14)] backdrop-blur-xl"
            >
              {item.icon}
              <span>{item.text}</span>
            </span>
          ))}
        </motion.div>
      </motion.div>
    </section>
  );
};
