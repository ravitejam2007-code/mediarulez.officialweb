import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, Menu, X } from 'lucide-react';
import { MediarulezLogo } from './MediarulezLogo';
import { ONE_UI_EASE } from './OneUIMotion';

interface LiquidNavbarProps {
  currentPage: 'home' | 'downloader';
  onNavigate: (path: string, e?: React.MouseEvent<HTMLAnchorElement>) => void;
  onOpenDownload: () => void;
}

export const LiquidNavbar: React.FC<LiquidNavbarProps> = ({
  currentPage,
  onNavigate,
  onOpenDownload,
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 sm:px-6 pt-2.5 sm:pt-3 transition-all duration-500">
      <motion.nav
        layout
        transition={{ duration: 0.42, ease: ONE_UI_EASE }}
        className={`relative mx-auto grid grid-cols-2 md:grid-cols-3 items-center transition-all duration-500 ${
          isScrolled
            ? 'mr-liquid-nav-scrolled max-w-[780px] rounded-full px-3.5 sm:px-5 py-2'
            : 'mr-liquid-nav max-w-[960px] rounded-full px-3.5 sm:px-6 py-2 sm:py-2.5'
        }`}
        aria-label="Primary Navigation"
      >
        {/* Subtle liquid glass specular highlight along top border */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/95 to-transparent"
        />

        {/* Left: Mediarulez Brand */}
        <div className="justify-self-start">
          <a
            href="/"
            onClick={(e) => onNavigate('/', e)}
            className="group inline-flex items-center rounded-full py-0.5 pr-2 transition-transform active:scale-[0.97]"
          >
            <MediarulezLogo size={25} />
          </a>
        </div>

        {/* Center: Only Website and CLI placed cleanly in the middle */}
        <div className="hidden md:flex items-center justify-self-center gap-1 rounded-full bg-white/35 p-1 border border-white/55">
          <a
            href={currentPage === 'downloader' ? '/' : '#website'}
            onClick={(e) => {
              if (currentPage === 'downloader') onNavigate('/', e);
            }}
            className={`rounded-full px-4 py-1.5 text-[13.5px] font-medium transition-colors ${
              currentPage === 'home'
                ? 'bg-white/75 text-[#0B0F19]'
                : 'text-[#0B0F19] hover:bg-white/75'
            }`}
          >
            Website
          </a>
          <a
            href={currentPage === 'downloader' ? '/#cli' : '#cli'}
            onClick={(e) => {
              if (currentPage === 'downloader') onNavigate('/#cli', e);
            }}
            className="rounded-full px-4 py-1.5 text-[13.5px] font-medium text-[#0B0F19] transition-colors hover:bg-white/75"
          >
            CLI
          </a>
        </div>

        {/* Right: Necessary Download CTA (Desktop) + Drawer Toggle */}
        <div className="justify-self-end flex items-center gap-2">
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={onOpenDownload}
            className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-[#0B0F19] px-4 py-2 text-[13.5px] font-medium text-white shadow-[0_8px_20px_-6px_rgba(11,15,25,0.42)] transition-colors hover:bg-[#192234] cursor-pointer"
          >
            Download
            <Download className="h-3.5 w-3.5" />
          </motion.button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="inline-flex md:hidden items-center justify-center rounded-full border border-white/70 bg-white/55 p-2 text-[#0B0F19] backdrop-blur-md cursor-pointer"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </motion.nav>

      {/* Responsive One UI 10 Liquid Glass Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={{ duration: 0.26, ease: ONE_UI_EASE }}
            className="mr-liquid-glass-panel mx-auto mt-2.5 max-w-[820px] rounded-[28px] p-3.5 md:hidden"
          >
            <div className="flex flex-col gap-1">
              <a
                href={currentPage === 'downloader' ? '/' : '#website'}
                onClick={(e) => {
                  setMobileOpen(false);
                  if (currentPage === 'downloader') onNavigate('/', e);
                }}
                className="rounded-[18px] px-4 py-2.5 text-[15px] font-medium text-[#0B0F19] transition-colors hover:bg-white/75"
              >
                Website
              </a>
              <a
                href={currentPage === 'downloader' ? '/#cli' : '#cli'}
                onClick={(e) => {
                  setMobileOpen(false);
                  if (currentPage === 'downloader') onNavigate('/#cli', e);
                }}
                className="rounded-[18px] px-4 py-2.5 text-[15px] font-medium text-[#0B0F19] transition-colors hover:bg-white/75"
              >
                CLI
              </a>
            </div>
            <div className="mt-3 border-t border-white/60 pt-3">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenDownload();
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#0B0F19] px-4 py-2.5 text-[14px] font-medium text-white cursor-pointer"
              >
                Download CLI
                <Download className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};
