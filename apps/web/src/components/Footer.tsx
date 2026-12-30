import React from 'react';
import { MediarulezLogo } from './MediarulezLogo';

interface FooterProps {
  onNavigate?: (path: string, e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  return (
    <footer className="bg-transparent pt-12 pb-10 sm:pt-20 sm:pb-16">
      <div className="mx-auto max-w-[1220px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:gap-10 md:grid-cols-12">
          <div className="md:col-span-6">
            <MediarulezLogo size={28} />
            <p className="mt-4 max-w-sm text-[14px] leading-relaxed text-[#475467]">
              Official Mediarulez Media Downloader. Save public, non-DRM video, lossless audio, and
              high-resolution images across Website and CLI.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 md:col-span-6">
            <div>
              <h4 className="font-display text-[13.5px] font-semibold text-[#0B0F19]">Product</h4>
              <ul className="mt-3 space-y-2.5 text-[13.5px] text-[#475467]">
                <li>
                  <a
                    href="/downloader/"
                    onClick={(e) => onNavigate?.('/downloader/', e)}
                    className="hover:text-[#1A6DFF]"
                  >
                    Web Downloader
                  </a>
                </li>
                <li>
                  <a
                    href="/#website"
                    onClick={(e) => onNavigate?.('/#website', e)}
                    className="hover:text-[#1A6DFF]"
                  >
                    Tutorial Guides
                  </a>
                </li>
                <li>
                  <a
                    href="/#cli"
                    onClick={(e) => onNavigate?.('/#cli', e)}
                    className="hover:text-[#1A6DFF]"
                  >
                    Mediarulez CLI
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-[13.5px] font-semibold text-[#0B0F19]">
                Media &amp; Policy
              </h4>
              <ul className="mt-3 space-y-2.5 text-[13.5px] text-[#475467]">
                <li>
                  <a
                    href="/#formats"
                    onClick={(e) => onNavigate?.('/#formats', e)}
                    className="hover:text-[#1A6DFF]"
                  >
                    MP4 · MP3 · Images
                  </a>
                </li>
                <li>
                  <a
                    href="/terms/"
                    onClick={(e) => onNavigate?.('/terms/', e)}
                    className="hover:text-[#1A6DFF]"
                  >
                    Terms of Use
                  </a>
                </li>
                <li>
                  <a
                    href="/dmca/"
                    onClick={(e) => onNavigate?.('/dmca/', e)}
                    className="hover:text-[#1A6DFF]"
                  >
                    DMCA &amp; Takedown Notice
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/60 pt-7 text-[13px] text-[#64748B] sm:flex-row">
          <p>© {new Date().getFullYear()} Mediarulez. Public, non-DRM media only.</p>
          <div className="flex items-center gap-6">
            <a
              href="/terms/"
              onClick={(e) => onNavigate?.('/terms/', e)}
              className="hover:text-[#0B0F19]"
            >
              Terms
            </a>
            <a
              href="/dmca/"
              onClick={(e) => onNavigate?.('/dmca/', e)}
              className="hover:text-[#0B0F19]"
            >
              DMCA
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
