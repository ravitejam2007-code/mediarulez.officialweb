import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Clock,
  Cpu,
  Download,
  FileArchive,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  Music,
  User,
  Zap,
} from 'lucide-react';
import type { ExtractedMediaItem, InspectResponse } from '../lib/api';
import { ONE_UI_EASE } from './OneUIMotion';

interface FormatPickerProps {
  inspectData: InspectResponse;
  busyOptionId: string | null;
  onDownloadOption: (item: ExtractedMediaItem) => void;
  onDownloadCarouselZip?: () => void;
}

export const FormatPicker: React.FC<FormatPickerProps> = ({
  inspectData,
  busyOptionId,
  onDownloadOption,
  onDownloadCarouselZip,
}) => {
  const [thumbFailed, setThumbFailed] = useState(false);

  const videos = inspectData.items.filter((i) => i.kind === 'video');
  const audios = inspectData.items.filter((i) => i.kind === 'audio');
  const images = inspectData.items.filter((i) => i.kind === 'image');

  const groups: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    items: ExtractedMediaItem[];
  }> = [
    { key: 'video', label: 'Video (MP4)', icon: <Film className="h-4 w-4 text-[#1A6DFF]" />, items: videos },
    { key: 'audio', label: 'Audio (MP3 / M4A)', icon: <Music className="h-4 w-4 text-[#1A6DFF]" />, items: audios },
    { key: 'image', label: 'Images', icon: <ImageIcon className="h-4 w-4 text-[#1A6DFF]" />, items: images },
  ].filter((g) => g.items.length > 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.35, ease: ONE_UI_EASE }}
      className="mt-8 mr-oneui-card p-4 sm:p-8"
    >
      {/* Metadata Card Header */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-center">
        <div className="relative h-28 w-full shrink-0 overflow-hidden rounded-[20px] border border-slate-200/80 bg-[#EAF2FF] sm:h-24 sm:w-40">
          {inspectData.thumbnail_url && !thumbFailed ? (
            <img
              src={inspectData.thumbnail_url}
              alt={inspectData.title}
              referrerPolicy="no-referrer"
              onError={() => setThumbFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[#1A6DFF]">
              <Globe className="h-7 w-7 opacity-70" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF2FF] px-3 py-0.5 text-[11.5px] font-semibold text-[#1A6DFF]">
              {inspectData.platform}
            </span>
            <span className="inline-flex items-center gap-1 text-[12px] text-[#475467]">
              <User className="h-3.5 w-3.5 text-slate-400" />
              {inspectData.author}
            </span>
            {inspectData.duration_label && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11.5px] text-slate-700">
                <Clock className="h-3 w-3 text-slate-500" />
                {inspectData.duration_label}
              </span>
            )}
          </div>

          <h2 className="font-display mt-2 line-clamp-2 text-[1.1rem] font-semibold leading-snug text-[#0B0F19] sm:text-[1.25rem]">
            {inspectData.title}
          </h2>
          <p className="mt-1 truncate font-mono text-[11.5px] text-slate-400">
            {inspectData.source_url}
          </p>
        </div>

        {images.length > 1 && onDownloadCarouselZip && (
          <button
            type="button"
            disabled={busyOptionId !== null}
            onClick={onDownloadCarouselZip}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-[#1A6DFF]/25 bg-[#EAF2FF] px-4 py-2.5 text-[13px] font-semibold text-[#1A6DFF] transition-colors hover:bg-[#DCEBFF] disabled:opacity-60 cursor-pointer"
          >
            {busyOptionId === 'carousel-zip' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileArchive className="h-4 w-4" />
            )}
            Download All ({images.length}) ZIP
          </button>
        )}
      </div>

      {/* Format Selection Rows */}
      <div className="mt-6 space-y-6">
        {groups.map((group) => (
          <div key={group.key}>
            <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-[#0B0F19]">
              {group.icon}
              <span>{group.label}</span>
              <span className="text-[12px] font-normal text-slate-400">({group.items.length})</span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {group.items.map((item) => {
                const isBusy = busyOptionId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-[20px] border border-slate-200/80 bg-[#F8FAFF] px-4 py-3 transition-colors hover:border-[#1A6DFF]/30 hover:bg-white"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-[#0B0F19] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-white">
                          {item.ext}
                        </span>
                        <span className="text-[13.5px] font-semibold text-[#0B0F19]">
                          {item.quality}
                        </span>
                        <span className="text-[12px] text-slate-500">· {item.size_label}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-slate-500">
                        {item.mode === 'job' ? (
                          <>
                            <Cpu className="h-3 w-3 text-[#1A6DFF]" />
                            <span>
                              {item.kind === 'audio'
                                ? 'FFmpeg audio transcode job'
                                : 'FFmpeg HD merge job'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Zap className="h-3 w-3 text-emerald-600" />
                            <span>Direct stream</span>
                          </>
                        )}
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      disabled={busyOptionId !== null}
                      onClick={() => onDownloadOption(item)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0B0F19] px-4 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-[#1A6DFF] disabled:opacity-60 cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {isBusy ? 'Preparing' : 'Download'}
                    </motion.button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
};
