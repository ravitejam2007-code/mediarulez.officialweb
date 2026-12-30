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
    { t: 0.0, x: 145, y: 185 },
    { t: 0.12, x: 145, y: 185 },
    { t: 0.18, x: 280, y: 185 },
    { t: 0.26, x: 280, y: 185 },
    { t: 0.32, x: 415, y: 185 },
    { t: 0.38, x: 415, y: 185 },
    { t: 0.44, x: 145, y: 185 },
    { t: 0.52, x: 470, y: 312 },
    { t: 0.62, x: 180, y: 422 },
    { t: 0.7, x: 1090, y: 312 },
    { t: 0.94, x: 1090, y: 312 },
    { t: 1.0, x: 145, y: 185 },
  ];

  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    if (t >= a.t && t <= b.t) {
      const local = easeInOutCubic((t - a.t) / Math.max(0.0001, b.t - a.t));
      return { x: lerp(a.x, b.x, local), y: lerp(a.y, b.y, local) };
    }
  }
  return { x: 145, y: 185 };
}

function drawWebsiteTutorialFrame(ctx: CanvasRenderingContext2D, elapsed: number) {
  const w = 1280;
  const h = 720;
  const t = (elapsed % DURATION_SECONDS) / DURATION_SECONDS;

  // Clean edge-to-edge white surface (no extra double outer box)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  // Luminous sky-blue top header fade
  const headerGrad = ctx.createLinearGradient(0, 0, 0, 114);
  headerGrad.addColorStop(0, '#DCEBFF');
  headerGrad.addColorStop(0.55, '#EEF5FF');
  headerGrad.addColorStop(1, '#FFFFFF');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, w, 114);

  ctx.fillStyle = '#0B0F19';
  ctx.font = '600 26px "Plus Jakarta Sans", Inter, sans-serif';
  ctx.fillText('Mediarulez Web Downloader', 68, 66);

  // Status Pill
  const statusText =
    t >= 0.89 ? 'Saved Cleanly' : t >= 0.7 ? 'Downloading...' : 'Mediarulez Ready';
  ctx.fillStyle = t >= 0.89 ? '#ECFDF5' : '#EAF2FF';
  roundRectPath(ctx, 982, 36, 230, 44, 22);
  ctx.fill();
  ctx.fillStyle = t >= 0.89 ? '#059669' : '#1A6DFF';
  ctx.font = '600 17px Inter, sans-serif';
  ctx.fillText(statusText, 1018, 64);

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
  roundRectPath(ctx, 68, 150, 554, 68, 34);
  ctx.fill();

  ctx.fillStyle = '#0B0F19';
  roundRectPath(ctx, 76 + tabPos * 135, 158, 132, 52, 26);
  ctx.fill();

  tabs.forEach((tab, idx) => {
    const tx = 76 + idx * 135;
    ctx.fillStyle = Math.abs(tabPos - idx) < 0.45 ? '#FFFFFF' : '#475467';
    ctx.font = '600 19px Inter, sans-serif';
    ctx.fillText(tab, tx + 36, 191);
  });

  // URL Input Bar + Smooth Typing
  ctx.fillStyle = '#F8FAFF';
  ctx.strokeStyle = t >= 0.46 && t < 0.7 ? '#1A6DFF' : '#E2E8F0';
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, 68, 266, 1144, 88, 44);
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
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(fullUrl.slice(0, charCount), 108, 318);

  // Download CTA button
  const btnPressed = t > 0.68 && t < 0.75;
  ctx.fillStyle = btnPressed ? '#1A6DFF' : '#0B0F19';
  roundRectPath(ctx, 976, 280, 218, 60, 30);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 19px Inter, sans-serif';
  ctx.fillText(t > 0.7 && t < 0.89 ? 'Downloading...' : 'Download', 1020, 317);

  // Quality Pills
  const qualities = ['4K MP4 (2160p)', '1080p HD', 'FLAC Lossless', 'Original PNG'];
  const activeQualityIdx = activeTabIdx === 1 ? 2 : activeTabIdx === 2 ? 3 : 0;
  qualities.forEach((q, idx) => {
    const qx = 68 + idx * 246;
    const active = idx === activeQualityIdx;
    ctx.fillStyle = active ? '#EAF2FF' : '#FFFFFF';
    ctx.strokeStyle = active ? '#1A6DFF' : '#E2E8F0';
    ctx.lineWidth = 2;
    roundRectPath(ctx, qx, 396, 226, 52, 26);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = active ? '#1A6DFF' : '#475467';
    ctx.font = '600 17px Inter, sans-serif';
    ctx.fillText(q, qx + 26, 428);
  });

  // Output Card & Progress Bar
  ctx.fillStyle = '#F6F9FF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, 68, 492, 1144, 168, 32);
  ctx.fill();
  ctx.stroke();

  const titles = [
    'Alpine Cinematic Reel — 4K 60fps HDR (284 MB)',
    'Midnight Studio Session — Master FLAC (68.4 MB)',
    'Architecture Collection — 12 PNG Photos (42.1 MB)',
  ];
  ctx.fillStyle = '#0B0F19';
  ctx.font = '600 23px "Plus Jakarta Sans", Inter, sans-serif';
  ctx.fillText(titles[activeTabIdx] ?? titles[0], 108, 544);

  const progress = t < 0.7 ? 0 : easeInOutCubic((t - 0.7) / 0.19);
  ctx.fillStyle = '#E2E8F0';
  roundRectPath(ctx, 108, 574, 1064, 14, 7);
  ctx.fill();

  if (progress > 0) {
    const barGrad = ctx.createLinearGradient(108, 0, 1172, 0);
    barGrad.addColorStop(0, '#1A6DFF');
    barGrad.addColorStop(1, '#68A8FF');
    ctx.fillStyle = barGrad;
    roundRectPath(ctx, 108, 574, Math.max(24, 1064 * progress), 14, 7);
    ctx.fill();
  }

  ctx.fillStyle = progress >= 0.99 ? '#059669' : '#475467';
  ctx.font = '600 18px Inter, sans-serif';
  ctx.fillText(
    progress >= 0.99
      ? '✓ Saved cleanly to Downloads folder'
      : progress > 0
        ? `Downloading media... ${Math.round(progress * 100)}%`
        : 'Select Video, Audio, or Images and click Download',
    108,
    628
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

  // Clean edge-to-edge white surface (no extra double outer box)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  // Luminous sky-blue top header fade
  const headerGrad = ctx.createLinearGradient(0, 0, 0, 104);
  headerGrad.addColorStop(0, '#DCEBFF');
  headerGrad.addColorStop(0.55, '#EEF5FF');
  headerGrad.addColorStop(1, '#FFFFFF');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, w, 104);

  const dots = ['#F43F5E', '#F59E0B', '#10B981'];
  dots.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(68 + i * 24, 52, 7.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#0B0F19';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('mediarulez-cli — terminal', 160, 59);

  ctx.fillStyle = '#EAF2FF';
  roundRectPath(ctx, 1068, 32, 148, 40, 20);
  ctx.fill();
  ctx.fillStyle = '#1A6DFF';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText('mr v1.0.0', 1098, 58);

  // Single Clean Sky-White Terminal Viewport
  ctx.fillStyle = '#F8FAFF';
  ctx.strokeStyle = '#DCEBFF';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, 48, 114, 1184, 558, 28);
  ctx.fill();
  ctx.stroke();

  // Terminal Lines Sequenced Smoothly
  ctx.font = '500 21px "JetBrains Mono", monospace';
  let y = 174;
  const lineH = 40;

  const writeLine = (prompt: string, text: string, color = '#0B0F19', alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    if (prompt) {
      ctx.fillStyle = '#1A6DFF';
      ctx.fillText(prompt, 92, y);
      ctx.fillStyle = '#0B0F19';
      ctx.fillText(text, 92 + ctx.measureText(prompt + ' ').width, y);
    } else {
      ctx.fillStyle = color;
      ctx.fillText(text, 92, y);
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
    writeLine('', '  audio   flac   lossless             68.4 MB', '#475467', fade1);
    writeLine('', '  image   png    6000x4000 original   14.2 MB', '#475467', fade1);
  }

  y += 18;

  // Phase 2: Video download with smooth sky-blue progress bar
  if (t >= 0.32) {
    const cmd2 = 'mediarulez video https://media.example.com/reel --quality 2160p';
    const typed2 =
      t < 0.46
        ? cmd2.slice(0, Math.floor(easeInOutCubic((t - 0.32) / 0.14) * cmd2.length))
        : cmd2;
    writeLine('$', typed2);

    if (t >= 0.46) {
      const dlPct = easeInOutCubic((t - 0.46) / 0.18);
      const barY = y - 16;
      ctx.fillStyle = '#E2E8F0';
      roundRectPath(ctx, 114, barY, 500, 14, 7);
      ctx.fill();

      if (dlPct > 0) {
        const barGrad = ctx.createLinearGradient(114, 0, 614, 0);
        barGrad.addColorStop(0, '#1A6DFF');
        barGrad.addColorStop(1, '#68A8FF');
        ctx.fillStyle = barGrad;
        roundRectPath(ctx, 114, barY, Math.max(18, 500 * dlPct), 14, 7);
        ctx.fill();
      }

      ctx.fillStyle = dlPct >= 0.99 ? '#059669' : '#1A6DFF';
      ctx.fillText(`${Math.round(dlPct * 100)}%  284.2 MB`, 634, y - 4);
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

  y += 18;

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
    <div className="relative overflow-hidden rounded-[22px] sm:rounded-[28px] border border-[#DCEBFF]/80 bg-white shadow-[0_18px_46px_-18px_rgba(26,109,255,0.16)]">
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
