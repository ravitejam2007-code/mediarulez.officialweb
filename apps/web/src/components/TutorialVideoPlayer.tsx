import React, { useEffect, useRef, useState } from 'react';

export type TutorialKind = 'website' | 'cli';

interface TutorialVideoPlayerProps {
  kind: TutorialKind;
}

const DURATION_SECONDS = 12;

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(x: number) {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#DCEBFF');
  bg.addColorStop(0.5, '#EEF5FF');
  bg.addColorStop(1, '#D3E6FF');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const orb = ctx.createRadialGradient(960, 180, 20, 960, 180, 440);
  orb.addColorStop(0, 'rgba(26, 109, 255, 0.2)');
  orb.addColorStop(1, 'rgba(26, 109, 255, 0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, w, h);
}

function drawSmoothCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rippleProgress: number
) {
  if (rippleProgress > 0 && rippleProgress < 1) {
    ctx.save();
    ctx.strokeStyle = `rgba(26, 109, 255, ${0.55 * (1 - rippleProgress)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 8 + rippleProgress * 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(11, 15, 25, 0.25)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#0B0F19';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 26);
  ctx.lineTo(7, 20);
  ctx.lineTo(13, 30);
  ctx.lineTo(18, 27);
  ctx.lineTo(12, 17);
  ctx.lineTo(20, 17);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function getCursorState(t: number) {
  const waypoints = [
    { t: 0.0, x: 220, y: 215 },
    { t: 0.12, x: 220, y: 215 },
    { t: 0.18, x: 336, y: 215 }, // Audio
    { t: 0.26, x: 336, y: 215 },
    { t: 0.32, x: 452, y: 215 }, // Images
    { t: 0.38, x: 452, y: 215 },
    { t: 0.44, x: 220, y: 215 }, // Back to Video
    { t: 0.52, x: 470, y: 318 }, // URL box
    { t: 0.62, x: 256, y: 408 }, // Format pill
    { t: 0.7, x: 1012, y: 316 }, // Download button
    { t: 0.94, x: 1012, y: 316 },
    { t: 1.0, x: 220, y: 215 },
  ];

  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    if (t >= a.t && t <= b.t) {
      const local = easeInOutCubic((t - a.t) / Math.max(0.0001, b.t - a.t));
      return { x: lerp(a.x, b.x, local), y: lerp(a.y, b.y, local) };
    }
  }
  return { x: 220, y: 215 };
}

function drawWebsiteTutorialFrame(ctx: CanvasRenderingContext2D, elapsed: number) {
  const w = 1280;
  const h = 720;
  const t = (elapsed % DURATION_SECONDS) / DURATION_SECONDS;

  drawBackdrop(ctx, w, h);

  // Main White Card Window
  ctx.save();
  ctx.shadowColor = 'rgba(11, 27, 64, 0.14)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#FFFFFF';
  roundRectPath(ctx, 110, 68, 1060, 584, 42);
  ctx.fill();
  ctx.restore();

  // Soft Sky Header
  const headerGrad = ctx.createLinearGradient(110, 68, 110, 148);
  headerGrad.addColorStop(0, 'rgba(199, 215, 255, 0.72)');
  headerGrad.addColorStop(1, 'rgba(248, 250, 255, 0.95)');
  ctx.save();
  roundRectPath(ctx, 110, 68, 1060, 82, 42);
  ctx.clip();
  ctx.fillStyle = headerGrad;
  ctx.fillRect(110, 68, 1060, 82);
  ctx.restore();

  ctx.fillStyle = '#0B0F19';
  ctx.font = '600 24px "Plus Jakarta Sans", Inter, sans-serif';
  ctx.fillText('Mediarulez Web Downloader', 156, 118);

  // Status Pill (no external branding)
  const statusText =
    t >= 0.89 ? 'Saved Cleanly' : t >= 0.7 ? 'Downloading...' : 'Mediarulez Ready';
  ctx.fillStyle = t >= 0.89 ? '#ECFDF5' : '#EAF2FF';
  roundRectPath(ctx, 914, 89, 212, 40, 20);
  ctx.fill();
  ctx.fillStyle = t >= 0.89 ? '#059669' : '#1A6DFF';
  ctx.font = '600 16px Inter, sans-serif';
  ctx.fillText(statusText, 946, 115);

  // Smooth Sliding Tab Pill (Video -> Audio -> Images -> Video)
  const tabs = ['Video', 'Audio', 'Images', 'More'];
  let tabPos = 0;
  if (t >= 0.14 && t < 0.2) tabPos = easeInOutCubic((t - 0.14) / 0.06);
  else if (t >= 0.2 && t < 0.28) tabPos = 1;
  else if (t >= 0.28 && t < 0.34) tabPos = 1 + easeInOutCubic((t - 0.28) / 0.06);
  else if (t >= 0.34 && t < 0.4) tabPos = 2;
  else if (t >= 0.4 && t < 0.46) tabPos = 2 * (1 - easeInOutCubic((t - 0.4) / 0.06));
  else tabPos = 0;

  const activeTabIdx = Math.round(tabPos);

  ctx.fillStyle = '#F1F5FC';
  roundRectPath(ctx, 156, 184, 480, 62, 31);
  ctx.fill();

  // Sliding obsidian pill
  ctx.fillStyle = '#0B0F19';
  roundRectPath(ctx, 164 + tabPos * 116, 192, 112, 46, 23);
  ctx.fill();

  tabs.forEach((tab, idx) => {
    const tx = 164 + idx * 116;
    ctx.fillStyle = Math.abs(tabPos - idx) < 0.45 ? '#FFFFFF' : '#475467';
    ctx.font = '600 18px Inter, sans-serif';
    ctx.fillText(tab, tx + 28, 221);
  });

  // URL Input Box + Smooth Typing
  ctx.fillStyle = '#F8FAFF';
  ctx.strokeStyle = t >= 0.46 && t < 0.7 ? '#1A6DFF' : '#E2E8F0';
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, 156, 278, 968, 76, 38);
  ctx.fill();
  ctx.stroke();

  const fullUrl = 'https://media.example.com/watch/alpine-cinematic-4k';
  const charCount =
    t < 0.44
      ? 24
      : t < 0.58
        ? Math.floor(24 + easeInOutCubic((t - 0.44) / 0.14) * (fullUrl.length - 24))
        : fullUrl.length;
  ctx.fillStyle = '#0B0F19';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(fullUrl.slice(0, charCount), 192, 323);

  // Download CTA button
  const btnPressed = t > 0.68 && t < 0.75;
  ctx.fillStyle = btnPressed ? '#1A6DFF' : '#0B0F19';
  roundRectPath(ctx, 916, 290, 194, 52, 26);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 18px Inter, sans-serif';
  ctx.fillText(t > 0.7 && t < 0.89 ? 'Downloading...' : 'Download', 954, 322);

  // Quality Pills
  const qualities = ['4K MP4 (2160p)', '1080p HD', 'FLAC Lossless', 'Original PNG'];
  const activeQualityIdx = activeTabIdx === 1 ? 2 : activeTabIdx === 2 ? 3 : 0;
  qualities.forEach((q, idx) => {
    const qx = 156 + idx * 214;
    const active = idx === activeQualityIdx;
    ctx.fillStyle = active ? '#EAF2FF' : '#FFFFFF';
    ctx.strokeStyle = active ? '#1A6DFF' : '#E2E8F0';
    ctx.lineWidth = 2;
    roundRectPath(ctx, qx, 384, 198, 46, 23);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = active ? '#1A6DFF' : '#475467';
    ctx.font = '600 16px Inter, sans-serif';
    ctx.fillText(q, qx + 22, 413);
  });

  // Output Card & Smooth Progress Bar
  ctx.fillStyle = '#F6F9FF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, 156, 460, 968, 152, 28);
  ctx.fill();
  ctx.stroke();

  const titles = [
    'Alpine Cinematic Reel — 4K 60fps HDR (284 MB)',
    'Midnight Studio Session — Master FLAC (68.4 MB)',
    'Architecture Collection — 12 PNG Photos (42.1 MB)',
  ];
  ctx.fillStyle = '#0B0F19';
  ctx.font = '600 21px "Plus Jakarta Sans", Inter, sans-serif';
  ctx.fillText(titles[activeTabIdx] ?? titles[0], 192, 508);

  const progress = t < 0.7 ? 0 : easeInOutCubic((t - 0.7) / 0.19);
  ctx.fillStyle = '#E2E8F0';
  roundRectPath(ctx, 192, 534, 896, 14, 7);
  ctx.fill();

  if (progress > 0) {
    const barGrad = ctx.createLinearGradient(192, 0, 1088, 0);
    barGrad.addColorStop(0, '#1A6DFF');
    barGrad.addColorStop(1, '#68A8FF');
    ctx.fillStyle = barGrad;
    roundRectPath(ctx, 192, 534, Math.max(24, 896 * progress), 14, 7);
    ctx.fill();
  }

  ctx.fillStyle = progress >= 0.99 ? '#059669' : '#475467';
  ctx.font = '600 17px Inter, sans-serif';
  ctx.fillText(
    progress >= 0.99
      ? '✓ Saved cleanly to Downloads folder'
      : progress > 0
        ? `Downloading media... ${Math.round(progress * 100)}%`
        : 'Select Video, Audio, or Images and click Download',
    192,
    586
  );

  // Smooth Cursor + Click Ripples
  const cursor = getCursorState(t);
  let ripple = 0;
  const clickTimes = [0.18, 0.32, 0.44, 0.62, 0.7];
  for (const ct of clickTimes) {
    if (t >= ct && t < ct + 0.06) {
      ripple = (t - ct) / 0.06;
      break;
    }
  }
  drawSmoothCursor(ctx, cursor.x, cursor.y, ripple);
}

function drawCliTutorialFrame(ctx: CanvasRenderingContext2D, elapsed: number) {
  const w = 1280;
  const h = 720;
  const t = (elapsed % DURATION_SECONDS) / DURATION_SECONDS;

  // Bright Luminous Sky-Blue Backdrop (Matches Website Video)
  drawBackdrop(ctx, w, h);

  // Crisp White Terminal Card Window
  ctx.save();
  ctx.shadowColor = 'rgba(11, 27, 64, 0.14)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#FFFFFF';
  roundRectPath(ctx, 90, 62, 1100, 596, 40);
  ctx.fill();
  ctx.restore();

  // Subtle Outer Border
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.9)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, 90, 62, 1100, 596, 40);
  ctx.stroke();

  // Soft Sky Title Bar
  const headerGrad = ctx.createLinearGradient(90, 62, 90, 140);
  headerGrad.addColorStop(0, 'rgba(199, 215, 255, 0.72)');
  headerGrad.addColorStop(1, 'rgba(248, 250, 255, 0.95)');
  ctx.save();
  roundRectPath(ctx, 90, 62, 1100, 78, 40);
  ctx.clip();
  ctx.fillStyle = headerGrad;
  ctx.fillRect(90, 62, 1100, 78);
  ctx.restore();

  const dots = ['#F43F5E', '#F59E0B', '#10B981'];
  dots.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(138 + i * 22, 101, 6.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#0B0F19';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('mediarulez-cli — terminal', 220, 107);

  ctx.fillStyle = '#EAF2FF';
  roundRectPath(ctx, 1020, 81, 134, 38, 19);
  ctx.fill();
  ctx.fillStyle = '#1A6DFF';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('mr v1.0.0', 1046, 105);

  // Light Inner Terminal Canvas Area
  ctx.fillStyle = '#F8FAFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, 126, 162, 1028, 462, 26);
  ctx.fill();
  ctx.stroke();

  // Terminal Lines Sequenced Smoothly
  ctx.font = '500 19px "JetBrains Mono", monospace';
  let y = 212;
  const lineH = 35;

  const writeLine = (prompt: string, text: string, color = '#0B0F19', alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    if (prompt) {
      ctx.fillStyle = '#1A6DFF';
      ctx.fillText(prompt, 162, y);
      ctx.fillStyle = '#0B0F19';
      ctx.fillText(text, 162 + ctx.measureText(prompt + ' ').width, y);
    } else {
      ctx.fillStyle = color;
      ctx.fillText(text, 162, y);
    }
    ctx.restore();
    y += lineH;
  };

  // Phase 1: Inspect
  const cmd1 = 'mediarulez inspect https://media.example.com/reel';
  const typed1 = t < 0.14 ? cmd1.slice(0, Math.floor(easeInOutCubic(t / 0.14) * cmd1.length)) : cmd1;
  writeLine('$', typed1);

  if (t >= 0.14) {
    const fade1 = (t - 0.14) / 0.06;
    writeLine('', '◆ Mediarulez CLI  v1.0.0 · Available Streams', '#1A6DFF', fade1);
    writeLine('', '  video   mp4    2160p 60fps          284 MB', '#475467', fade1);
    writeLine('', '  audio   flac   24-bit / 96kHz       68.4 MB', '#475467', fade1);
    writeLine('', '  image   png    6000x4000 original   14.2 MB', '#475467', fade1);
  }

  y += 14;

  // Phase 2: Video download with smooth rounded progress bar
  if (t >= 0.32) {
    const cmd2 = 'mediarulez video https://media.example.com/reel --quality 2160p';
    const typed2 =
      t < 0.46
        ? cmd2.slice(0, Math.floor(easeInOutCubic((t - 0.32) / 0.14) * cmd2.length))
        : cmd2;
    writeLine('$', typed2);

    if (t >= 0.46) {
      const dlPct = easeInOutCubic((t - 0.46) / 0.18);
      const barY = y - 15;
      ctx.fillStyle = '#E2E8F0';
      roundRectPath(ctx, 184, barY, 440, 12, 6);
      ctx.fill();

      if (dlPct > 0) {
        const barGrad = ctx.createLinearGradient(184, 0, 624, 0);
        barGrad.addColorStop(0, '#1A6DFF');
        barGrad.addColorStop(1, '#68A8FF');
        ctx.fillStyle = barGrad;
        roundRectPath(ctx, 184, barY, Math.max(18, 440 * dlPct), 12, 6);
        ctx.fill();
      }

      ctx.fillStyle = dlPct >= 0.99 ? '#059669' : '#1A6DFF';
      ctx.fillText(`${Math.round(dlPct * 100)}%  284.2 MB`, 642, y - 4);
      y += lineH;

      if (dlPct >= 0.99) {
        writeLine(
          '',
          '✓ Saved cleanly to ./downloads/mediarulez-video.mp4',
          '#059669',
          (t - 0.64) / 0.05
        );
      }
    }
  }

  y += 14;

  // Phase 3: Audio & Image commands
  if (t >= 0.68) {
    const cmd3 = 'mediarulez audio https://media.example.com/session --format flac';
    const typed3 =
      t < 0.8
        ? cmd3.slice(0, Math.floor(easeInOutCubic((t - 0.68) / 0.12) * cmd3.length))
        : cmd3;
    writeLine('$', typed3);
    if (t >= 0.81) {
      writeLine(
        '',
        '✓ Saved cleanly to ./downloads/mediarulez-audio.flac',
        '#059669',
        (t - 0.81) / 0.05
      );
    }
    if (t >= 0.88) {
      const cmd4 = 'mediarulez image https://media.example.com/gallery --format png';
      const typed4 = cmd4.slice(0, Math.floor(easeInOutCubic((t - 0.88) / 0.08) * cmd4.length));
      writeLine('$', typed4);
    }
  }
}

export const TutorialVideoPlayer: React.FC<TutorialVideoPlayerProps> = ({ kind }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [streamSupported, setStreamSupported] = useState(true);
  const elapsedRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const captureFn = (
      canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }
    ).captureStream;

    if (video && typeof captureFn === 'function') {
      try {
        const stream = captureFn.call(canvas, 60);
        video.srcObject = stream;
        void video.play().catch(() => {});
        setStreamSupported(true);
      } catch {
        setStreamSupported(false);
      }
    } else {
      setStreamSupported(false);
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      elapsedRef.current = (elapsedRef.current + dt) % DURATION_SECONDS;

      if (kind === 'website') {
        drawWebsiteTutorialFrame(ctx, elapsedRef.current);
      } else {
        drawCliTutorialFrame(ctx, elapsedRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [kind]);

  return (
    <div className="relative overflow-hidden rounded-[28px] border border-white/90 bg-[#EEF5FF] shadow-[0_24px_60px_-18px_rgba(11,27,64,0.18)]">
      <canvas
        ref={canvasRef}
        width={1280}
        height={720}
        className={streamSupported ? 'sr-only' : 'block aspect-video w-full object-cover'}
      />

      {streamSupported && (
        <video
          ref={videoRef}
          autoPlay
          muted
          loop
          playsInline
          aria-label={
            kind === 'website'
              ? 'Smooth auto-playing Website tutorial video showing how to select video, audio, or image files and download them'
              : 'Smooth auto-playing Mediarulez CLI reference guide video'
          }
          className="block aspect-video w-full object-cover"
        />
      )}
    </div>
  );
};
