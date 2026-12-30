import React from 'react';
import { ArrowLeft, FileText, ShieldAlert } from 'lucide-react';
import { OneUIReveal } from '../components/OneUIMotion';

interface LegalPageProps {
  onNavigateHome: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

export const TermsPage: React.FC<LegalPageProps> = ({ onNavigateHome }) => {
  return (
    <div className="min-h-screen pt-28 pb-20">
      <div className="mx-auto max-w-[820px] px-4 sm:px-6">
        <a
          href="/"
          onClick={onNavigateHome}
          className="inline-flex items-center gap-2 rounded-full border border-white/85 bg-white/75 px-4 py-2 text-[13px] font-medium text-[#0B0F19] shadow-2xs backdrop-blur-xl hover:bg-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Mediarulez
        </a>

        <OneUIReveal className="mt-6 mr-oneui-card p-6 sm:p-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#EAF2FF] px-3 py-1 text-[12px] font-semibold text-[#1A6DFF]">
            <FileText className="h-3.5 w-3.5" />
            Terms of Use
          </div>
          <h1 className="font-display mt-4 text-[1.9rem] font-semibold text-[#0B0F19]">
            Mediarulez Terms &amp; Acceptable Use
          </h1>
          <div className="mt-6 space-y-4 text-[14.5px] leading-relaxed text-[#334155]">
            <p>
              Mediarulez is designed exclusively for downloading or archiving{' '}
              <strong className="font-semibold text-[#0B0F19]">
                publicly accessible, non-DRM media
              </strong>{' '}
              for which you own the rights, hold explicit permission from the copyright holder, or
              have an applicable legal exception (such as Creative Commons or personal backups).
            </p>
            <p>
              By using the Mediarulez Web Downloader or API, you confirm that you have permission to
              save the requested media and agree NOT to use this service to bypass digital rights
              management (DRM), paywalls, authentication gates, private accounts, or platform
              anti-bot safeguards.
            </p>
            <p>
              All temporary files processed by background merge/transcoding workers are removed
              immediately after one-time download delivery or automatically purged within 15 minutes.
            </p>
          </div>
        </OneUIReveal>
      </div>
    </div>
  );
};

export const DmcaPage: React.FC<LegalPageProps> = ({ onNavigateHome }) => {
  return (
    <div className="min-h-screen pt-28 pb-20">
      <div className="mx-auto max-w-[820px] px-4 sm:px-6">
        <a
          href="/"
          onClick={onNavigateHome}
          className="inline-flex items-center gap-2 rounded-full border border-white/85 bg-white/75 px-4 py-2 text-[13px] font-medium text-[#0B0F19] shadow-2xs backdrop-blur-xl hover:bg-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Mediarulez
        </a>

        <OneUIReveal className="mt-6 mr-oneui-card p-6 sm:p-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-[12px] font-semibold text-rose-700">
            <ShieldAlert className="h-3.5 w-3.5" />
            DMCA &amp; Takedown Policy
          </div>
          <h1 className="font-display mt-4 text-[1.9rem] font-semibold text-[#0B0F19]">
            Copyright, DMCA &amp; Blocklist Notice
          </h1>
          <div className="mt-6 space-y-4 text-[14.5px] leading-relaxed text-[#334155]">
            <p>
              Mediarulez does not host, index, or permanently store third-party video, audio, or
              image files. Streams are fetched transiently upon user request solely from publicly
              accessible URLs.
            </p>
            <p>
              Rights holders may request immediate domain or URL pattern blocking via our API
              takedown blocklist (`BLOCKLIST_FILE` / `BLOCKLIST_DOMAINS`). Blocked origins return{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12.5px]">
                HTTP 451 TAKEDOWN_BLOCKED
              </code>{' '}
              for both inspection and download endpoints.
            </p>
            <p>
              To submit a copyright takedown notice, include the exact URL(s) or domain, contact
              details, and an attestation of ownership/authority so the origin can be added to the
              instance blocklist.
            </p>
          </div>
        </OneUIReveal>
      </div>
    </div>
  );
};
