import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Globe, Sparkles, Terminal } from 'lucide-react';
import { ONE_UI_EASE, OneUIReveal } from './OneUIMotion';
import { TutorialVideoPlayer } from './TutorialVideoPlayer';

interface MediaGuideShowcaseProps {
  onOpenDownloaderPage: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

export const MediaGuideShowcase: React.FC<MediaGuideShowcaseProps> = ({
  onOpenDownloaderPage,
}) => {
  return (
    <section
      id="website"
      className="relative py-12 sm:py-20 lg:py-28"
    >
      <div className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        <OneUIReveal className="mb-9 text-center sm:mb-14">
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#1A6DFF]/20 bg-white/80 px-3.5 py-1 text-[12px] sm:text-[12.5px] font-semibold tracking-wide text-[#1A6DFF] uppercase backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5" />
            Official Video Guides
          </p>
          <h2 className="font-display text-[1.75rem] font-semibold tracking-[-0.03em] text-[#0B0F19] sm:text-[2.6rem] lg:text-[3.15rem]">
            Mediarulez across Website and CLI
          </h2>
        </OneUIReveal>

        <div className="space-y-7 sm:space-y-10 lg:space-y-12">
          {/* SECTION 1: WEBSITE + AUTO-PLAYING TUTORIAL VIDEO */}
          <OneUIReveal>
            <div className="mr-oneui-card grid grid-cols-1 items-center gap-6 sm:gap-8 p-4 sm:p-8 lg:grid-cols-12 lg:p-10">
              <div className="lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-[#EAF2FF] text-[#1A6DFF]">
                      <Globe className="h-5 w-5" />
                    </div>
                    <div>
                      <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#1A6DFF]">
                        Browser Downloader
                      </span>
                      <h3 className="font-display text-[1.6rem] font-semibold text-[#0B0F19]">
                        Website
                      </h3>
                    </div>
                  </div>
                </div>

                <p className="mt-5 text-[15px] leading-relaxed text-[#475467]">
                  Select a video, audio track, or image file directly in the Mediarulez Web
                  Downloader, choose your preferred resolution or format, and save it to your device
                  with zero clutter.
                </p>

                <div className="mt-6 flex flex-wrap gap-2 text-[12.5px] font-medium text-[#0B0F19]">
                  <span className="rounded-full bg-[#F2F7FF] px-3.5 py-1.5 text-[#1A6DFF]">
                    MP4 · WEBM · MKV
                  </span>
                  <span className="rounded-full bg-[#F2F7FF] px-3.5 py-1.5 text-[#1A6DFF]">
                    FLAC · MP3 · WAV
                  </span>
                  <span className="rounded-full bg-[#F2F7FF] px-3.5 py-1.5 text-[#1A6DFF]">
                    PNG · JPG · WEBP
                  </span>
                </div>

                <div className="mt-6 sm:mt-7">
                  <motion.a
                    href="/downloader/"
                    onClick={onOpenDownloaderPage}
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#0B0F19] px-5 py-3 text-[14px] font-medium text-white shadow-sm transition-colors hover:bg-[#1A6DFF]"
                  >
                    Open Web Downloader
                    <ArrowUpRight className="h-4 w-4" />
                  </motion.a>
                </div>
              </div>

              <div className="lg:col-span-7">
                <TutorialVideoPlayer kind="website" />
              </div>
            </div>
          </OneUIReveal>

          {/* SECTION 2: CLI + AUTO-PLAYING CLI REFERENCE VIDEO */}
          <OneUIReveal delay={0.08}>
            <div className="mr-oneui-card grid grid-cols-1 items-center gap-6 sm:gap-8 p-4 sm:p-8 lg:grid-cols-12 lg:p-10">
              <div className="lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] bg-[#EAF2FF] text-[#1A6DFF]">
                      <Terminal className="h-5 w-5" />
                    </div>
                    <div>
                      <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#1A6DFF]">
                        Terminal Reference
                      </span>
                      <h3 className="font-display text-[1.6rem] font-semibold text-[#0B0F19]">
                        CLI
                      </h3>
                    </div>
                  </div>
                </div>

                <p className="mt-5 text-[15px] leading-relaxed text-[#475467]">
                  Use Mediarulez CLI to inspect available media streams, download 4K videos, extract
                  lossless FLAC or MP3 audio, and save full-resolution image sets from your terminal.
                </p>

                <div className="mt-6 flex flex-wrap gap-2 font-mono text-[12px] text-[#0B0F19]">
                  <span className="rounded-full bg-[#F2F7FF] px-3.5 py-1.5 text-[#1A6DFF]">
                    mediarulez inspect
                  </span>
                  <span className="rounded-full bg-[#F2F7FF] px-3.5 py-1.5 text-[#1A6DFF]">
                    mediarulez video
                  </span>
                  <span className="rounded-full bg-[#F2F7FF] px-3.5 py-1.5 text-[#1A6DFF]">
                    mediarulez audio
                  </span>
                </div>

                <div className="mt-6 sm:mt-7">
                  <motion.a
                    href="#cli"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    transition={{ duration: 0.2, ease: ONE_UI_EASE }}
                    className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full border border-[#DCEBFF] bg-[#F4F8FF] px-5 py-3 text-[14px] font-medium text-[#0B0F19] transition-colors hover:border-[#1A6DFF]/35 hover:bg-[#EAF2FF]"
                  >
                    Try CLI Playground
                    <ArrowRight className="h-4 w-4" />
                  </motion.a>
                </div>
              </div>

              <div className="lg:col-span-7">
                <TutorialVideoPlayer kind="cli" />
              </div>
            </div>
          </OneUIReveal>
        </div>
      </div>
    </section>
  );
};
