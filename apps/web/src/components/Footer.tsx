import React from 'react';
import { MediarulezLogo } from './MediarulezLogo';

export const Footer: React.FC = () => {
  return (
    <footer className="border-t border-slate-200/70 bg-gradient-to-b from-[#F4F8FF] to-[#E6F0FF] py-14 sm:py-16">
      <div className="mx-auto max-w-[1220px] px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-6">
            <MediarulezLogo size={28} />
            <p className="mt-4 max-w-sm text-[14px] leading-relaxed text-[#475467]">
              Official Mediarulez Media Downloader. Save high-resolution video, lossless audio, and
              crisp images across Website and CLI.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 md:col-span-6">
            <div>
              <h4 className="font-display text-[13.5px] font-semibold text-[#0B0F19]">Product</h4>
              <ul className="mt-3 space-y-2.5 text-[13.5px] text-[#475467]">
                <li>
                  <a href="/downloader/" className="hover:text-[#1A6DFF]">
                    Web Downloader
                  </a>
                </li>
                <li>
                  <a href="/#website" className="hover:text-[#1A6DFF]">
                    Tutorial Guides
                  </a>
                </li>
                <li>
                  <a href="/#cli" className="hover:text-[#1A6DFF]">
                    Mediarulez CLI
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-[13.5px] font-semibold text-[#0B0F19]">
                Media Types
              </h4>
              <ul className="mt-3 space-y-2.5 text-[13.5px] text-[#475467]">
                <li>
                  <a href="/#formats" className="hover:text-[#1A6DFF]">
                    4K &amp; 8K Video
                  </a>
                </li>
                <li>
                  <a href="/#formats" className="hover:text-[#1A6DFF]">
                    FLAC &amp; MP3 Audio
                  </a>
                </li>
                <li>
                  <a href="/#formats" className="hover:text-[#1A6DFF]">
                    High-Res Images
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-slate-200/80 pt-7 text-[13px] text-[#64748B] sm:flex-row">
          <p>© {new Date().getFullYear()} Mediarulez. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <a href="/#top" className="hover:text-[#0B0F19]">
              Privacy
            </a>
            <a href="/#top" className="hover:text-[#0B0F19]">
              Terms
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
