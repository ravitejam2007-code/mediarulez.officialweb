import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Download, Terminal, X } from 'lucide-react';
import { ONE_UI_EASE } from './OneUIMotion';
import { MediarulezLogo } from './MediarulezLogo';

interface EcosystemModalsProps {
  isOpen: boolean;
  onClose: () => void;
}

export const EcosystemModals: React.FC<EcosystemModalsProps> = ({ isOpen, onClose }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [osTab, setOsTab] = useState<'windows' | 'macos' | 'linux'>('windows');

  const copyCommand = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const installCommands = {
    windows: 'npm install -g @mediarulez/cli',
    macos: 'brew install mediarulez/tap/mediarulez',
    linux: 'npm install -g @mediarulez/cli',
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0B0F19]/35 p-4 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            transition={{ duration: 0.34, ease: ONE_UI_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="mr-liquid-glass-panel relative w-full max-w-xl rounded-[34px] bg-white/92 p-6 sm:p-8"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="absolute right-5 top-5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <MediarulezLogo size={26} />
            <h3 className="font-display mt-4 text-[1.65rem] font-semibold text-[#0B0F19]">
              Download Mediarulez CLI
            </h3>
            <p className="mt-1.5 text-[14.5px] text-[#475467]">
              Install Mediarulez CLI to download 4K video, lossless audio, and high-res images from
              your terminal.
            </p>

            {/* OS Selector Pills */}
            <div className="mt-5 inline-flex rounded-full bg-slate-100 p-1">
              {(['windows', 'macos', 'linux'] as const).map((os) => (
                <button
                  key={os}
                  type="button"
                  onClick={() => setOsTab(os)}
                  className={`rounded-full px-4 py-1.5 text-[13px] font-medium capitalize transition-colors cursor-pointer ${
                    osTab === os ? 'bg-[#0B0F19] text-white' : 'text-slate-600 hover:text-[#0B0F19]'
                  }`}
                >
                  {os === 'macos' ? 'macOS' : os}
                </button>
              ))}
            </div>

            <div className="mt-5 rounded-[22px] border border-[#DCEBFF] bg-[#F4F8FF] p-4 text-[#0B0F19]">
              <div className="flex items-center justify-between text-[12px] text-[#475467]">
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Terminal className="h-3.5 w-3.5 text-[#1A6DFF]" />
                  Install Mediarulez CLI
                </span>
                <button
                  type="button"
                  onClick={() => copyCommand('cli', installCommands[osTab])}
                  className="inline-flex items-center gap-1 rounded-full bg-[#EAF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#1A6DFF] hover:bg-[#DCEBFF] cursor-pointer"
                >
                  {copiedKey === 'cli' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'cli' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <code className="mt-2.5 block overflow-x-auto font-mono text-[12.5px] font-medium text-[#0B0F19]">
                {installCommands[osTab]}
              </code>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => copyCommand('pkg', 'npm install -g @mediarulez/cli')}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#0B0F19] px-5 py-3 text-[14px] font-medium text-white hover:bg-[#192338] cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {copiedKey === 'pkg'
                  ? 'Copied npm command!'
                  : 'Copy npm install -g @mediarulez/cli'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
