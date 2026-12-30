import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { Readable } from 'node:stream';
import vm from 'node:vm';
import Innertube, { Platform } from 'youtubei.js';

const execFileAsync = promisify(execFile);

const STREAMING_PLATFORM_HOSTS = [
  'youtube.com',
  'youtu.be',
  'vimeo.com',
  'tiktok.com',
  'instagram.com',
  'facebook.com',
  'fb.watch',
  'x.com',
  'twitter.com',
  'soundcloud.com',
  'twitch.tv',
];

function isStreamingPlatformUrl(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return STREAMING_PLATFORM_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

async function resolveYtDlpBin() {
  const candidates = ['yt-dlp'];
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe'));
  }
  for (const bin of candidates) {
    if (bin !== 'yt-dlp' && !fs.existsSync(bin)) continue;
    try {
      await execFileAsync(bin, ['--version'], { timeout: 3000 });
      return bin;
    } catch {
      // try next candidate
    }
  }
  return null;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MIME_TO_EXT = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/webm': 'webm',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

export function isPrivateOrUnsafeHost(hostname) {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  const m172 = host.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function validateExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    const err = new Error('Please provide a valid URL.');
    err.statusCode = 400;
    throw err;
  }

  let trimmed = rawUrl.trim();
  const embeddedMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (embeddedMatch && !/^https?:\/\//i.test(trimmed)) {
    trimmed = embeddedMatch[0];
  } else if (
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) &&
    !/^\//.test(trimmed) &&
    /^[^\s/]+\.[a-zA-Z]{2,}/.test(trimmed)
  ) {
    trimmed = `https://${trimmed}`;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    const err = new Error('Invalid URL format. Make sure it starts with https:// or http://.');
    err.statusCode = 400;
    throw err;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    const err = new Error('Only http:// and https:// URLs are supported.');
    err.statusCode = 400;
    throw err;
  }
  if (isPrivateOrUnsafeHost(parsed.hostname)) {
    const err = new Error('Local or private network URLs are blocked for security.');
    err.statusCode = 400;
    throw err;
  }
  return parsed;
}

function cleanMime(raw) {
  return (raw || '').split(';')[0].trim().toLowerCase();
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\\u002F/gi, '/')
    .replace(/\\\//g, '/');
}

function sanitizeFilename(name, fallback = 'mediarulez-file') {
  const cleaned = (name || fallback)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

function inferExtFromUrl(urlStr, fallbackExt = 'bin') {
  try {
    const pathname = new URL(urlStr).pathname;
    const match = pathname.match(/\.([a-zA-Z0-9]{2,5})$/);
    if (match) return match[1].toLowerCase();
  } catch {
    // ignore
  }
  return fallbackExt;
}

function classifyFromMimeAndUrl(mimeType, urlStr) {
  const mime = cleanMime(mimeType);
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('image/')) return 'image';

  const lower = urlStr.toLowerCase();
  if (/\.(mp4|webm|mkv|mov|m4v|avi)(\?|#|$)/.test(lower)) return 'video';
  if (/\.(mp3|wav|flac|m4a|aac|ogg|opus)(\?|#|$)/.test(lower)) return 'audio';
  if (/\.(png|jpe?g|webp|avif|gif)(\?|#|$)/.test(lower)) return 'image';
  return null;
}

function formatBytes(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return 'Stream';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function resolveCandidate(raw, baseUrl) {
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return null;
  try {
    const decoded = decodeHtmlEntities(raw.trim());
    const resolved = new URL(decoded, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    if (isPrivateOrUnsafeHost(resolved.hostname)) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function extractMetaMap(html) {
  const metas = [];
  const tagRe = /<meta\b([^>]+)>/gi;
  let m;
  while ((m = tagRe.exec(html)) !== null) {
    const attrs = m[1];
    const keyMatch = attrs.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i);
    const valMatch = attrs.match(/content\s*=\s*["']([^"']*)["']/i);
    if (keyMatch && valMatch) {
      metas.push({ key: keyMatch[1].toLowerCase(), value: decodeHtmlEntities(valMatch[1]) });
    }
  }
  return metas;
}

function extractTitle(html, fallbackUrl) {
  const metas = extractMetaMap(html);
  const ogTitle =
    metas.find((m) => m.key === 'og:title')?.value ||
    metas.find((m) => m.key === 'twitter:title')?.value;
  if (ogTitle) return ogTitle.trim();

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) return decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim();

  try {
    const slug = new URL(fallbackUrl).pathname.split('/').filter(Boolean).pop();
    if (slug) return slug.replace(/[-_]+/g, ' ');
  } catch {
    // ignore
  }
  return 'Mediarulez Media';
}

function extractMediaFromHtml(html, baseUrl) {
  const title = extractTitle(html, baseUrl);
  const metas = extractMetaMap(html);
  const items = [];
  const seen = new Set();

  const addItem = (rawUrl, kind, sourceLabel, qualityLabel = 'Original') => {
    const resolved = resolveCandidate(rawUrl, baseUrl);
    if (!resolved || seen.has(resolved)) return;
    if (/favicon|sprite|pixel|1x1|blank\.gif|spacer|tracking/i.test(resolved)) return;
    seen.add(resolved);

    const ext = inferExtFromUrl(
      resolved,
      kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'jpg'
    );
    items.push({
      id: `${kind}-${items.length + 1}`,
      kind,
      title,
      url: resolved,
      ext,
      quality: qualityLabel,
      source: sourceLabel,
      filename: `${sanitizeFilename(title)}.${ext}`,
    });
  };

  // 1. Meta tags (og:video, og:audio, og:image, twitter:image)
  for (const meta of metas) {
    if (
      meta.key === 'og:video' ||
      meta.key === 'og:video:url' ||
      meta.key === 'og:video:secure_url' ||
      meta.key === 'twitter:player:stream'
    ) {
      addItem(meta.value, 'video', meta.key, 'HD Stream');
    } else if (
      meta.key === 'og:audio' ||
      meta.key === 'og:audio:url' ||
      meta.key === 'og:audio:secure_url'
    ) {
      addItem(meta.value, 'audio', meta.key, 'Audio Stream');
    } else if (
      meta.key === 'og:image' ||
      meta.key === 'og:image:secure_url' ||
      meta.key === 'og:image:url' ||
      meta.key === 'twitter:image' ||
      meta.key === 'twitter:image:src'
    ) {
      addItem(meta.value, 'image', meta.key, 'Featured Image');
    }
  }

  // 2. <video>, <audio>, and <source> elements (src or lazy data-src/data-video)
  const videoTagRe =
    /<(?:video|source)\b[^>]*\b(?:src|data-src|data-video)\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let vm;
  while ((vm = videoTagRe.exec(html)) !== null) {
    const tag = vm[0].toLowerCase();
    const src = vm[1];
    const kind =
      tag.includes('audio/') || /\.(mp3|wav|flac|m4a|ogg|aac)(\?|$)/i.test(src)
        ? 'audio'
        : tag.includes('image/') || /\.(png|jpe?g|webp|avif|gif)(\?|$)/i.test(src)
          ? 'image'
          : 'video';
    addItem(src, kind, 'media-tag', kind === 'video' ? 'Video Stream' : 'Original');
  }

  const audioTagRe = /<audio\b[^>]*\b(?:src|data-src)\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let am;
  while ((am = audioTagRe.exec(html)) !== null) {
    addItem(am[1], 'audio', 'audio-tag', 'Audio Stream');
  }

  // 3. Direct media URLs embedded in scripts/JSON-LD (including JSON-escaped \/)
  const embeddedVideoRe =
    /https?:(?:\\?\/){2}[^"'\s<>]+\.(?:mp4|webm|mov)(?:\?[^"'\s<>]*)?/gi;
  let ev;
  while ((ev = embeddedVideoRe.exec(html)) !== null && items.length < 18) {
    addItem(ev[0], 'video', 'embedded-stream', 'Direct Video');
  }

  const embeddedAudioRe =
    /https?:(?:\\?\/){2}[^"'\s<>]+\.(?:mp3|m4a|wav|flac|ogg)(?:\?[^"'\s<>]*)?/gi;
  let ea;
  while ((ea = embeddedAudioRe.exec(html)) !== null && items.length < 18) {
    addItem(ea[0], 'audio', 'embedded-audio', 'Direct Audio');
  }

  // 4. High-res <img> & srcset candidates
  const imgTagRe = /<img\b([^>]+)>/gi;
  let im;
  while ((im = imgTagRe.exec(html)) !== null && items.length < 20) {
    const attrs = im[1];
    const srcsetMatch = attrs.match(/\b(?:srcset|data-srcset)\s*=\s*["']([^"']+)["']/i);
    if (srcsetMatch?.[1]) {
      const candidates = srcsetMatch[1]
        .split(',')
        .map((part) => {
          const [u, descriptor] = part.trim().split(/\s+/);
          const score = descriptor ? parseInt(descriptor, 10) || 1 : 1;
          return { u, score };
        })
        .filter((c) => c.u);
      candidates.sort((a, b) => b.score - a.score);
      if (candidates[0]) {
        addItem(candidates[0].u, 'image', 'srcset-hd', 'High Resolution');
        continue;
      }
    }
    const srcMatch = attrs.match(/\b(?:data-src|data-original|src)\s*=\s*["']([^"']+)["']/i);
    if (srcMatch?.[1] && !/\.svg(\?|$)/i.test(srcMatch[1])) {
      addItem(srcMatch[1], 'image', 'img-tag', 'Page Image');
    }
  }

  return { title, items };
}

async function tryYtDlpInspect(ytDlpBin, targetUrl) {
  if (!ytDlpBin) return null;
  try {
    const { stdout } = await execFileAsync(
      ytDlpBin,
      ['-J', '--no-playlist', '--no-warnings', targetUrl],
      { timeout: 15000, maxBuffer: 8 * 1024 * 1024 }
    );
    const info = JSON.parse(stdout);
    const title = info.title || 'Mediarulez Media';
    const formats = Array.isArray(info.formats) ? info.formats : [];
    const items = [];
    const seen = new Set();

    // Best progressive video+audio MP4/WebM formats
    const videoFormats = formats
      .filter((f) => f.url && f.vcodec && f.vcodec !== 'none' && f.acodec && f.acodec !== 'none')
      .sort((a, b) => (b.height || 0) - (a.height || 0));

    for (const vf of videoFormats.slice(0, 4)) {
      if (seen.has(vf.url)) continue;
      seen.add(vf.url);
      const ext = vf.ext || 'mp4';
      items.push({
        id: `yt-v-${items.length + 1}`,
        kind: 'video',
        title,
        url: targetUrl,
        formatId: vf.format_id,
        ext,
        quality: vf.height ? `${vf.height}p` : vf.format_note || 'Video',
        sizeLabel: formatBytes(vf.filesize || vf.filesize_approx),
        source: 'yt-dlp',
        filename: `${sanitizeFilename(title)}.${ext}`,
      });
    }

    // Best audio-only formats
    const audioFormats = formats
      .filter((f) => f.url && (!f.vcodec || f.vcodec === 'none') && f.acodec && f.acodec !== 'none')
      .sort((a, b) => (b.abr || 0) - (a.abr || 0));

    for (const af of audioFormats.slice(0, 3)) {
      if (seen.has(af.url)) continue;
      seen.add(af.url);
      const ext = af.ext || 'm4a';
      items.push({
        id: `yt-a-${items.length + 1}`,
        kind: 'audio',
        title,
        url: targetUrl,
        formatId: af.format_id,
        ext,
        quality: af.abr ? `${Math.round(af.abr)}kbps` : 'Audio',
        sizeLabel: formatBytes(af.filesize || af.filesize_approx),
        source: 'yt-dlp',
        filename: `${sanitizeFilename(title)}.${ext}`,
      });
    }

    if (info.thumbnail && !seen.has(info.thumbnail)) {
      items.push({
        id: `yt-i-1`,
        kind: 'image',
        title,
        url: info.thumbnail,
        ext: inferExtFromUrl(info.thumbnail, 'jpg'),
        quality: 'Thumbnail',
        sizeLabel: 'Image',
        source: 'direct-url',
        filename: `${sanitizeFilename(title)}-thumbnail.${inferExtFromUrl(info.thumbnail, 'jpg')}`,
      });
    }

    return { title, items };
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const isYtShort = host === 'youtu.be' || host.endsWith('.youtu.be');
    const isYtDomain =
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtube-nocookie.com' ||
      host.endsWith('.youtube-nocookie.com');

    let id = '';
    if (isYtShort) {
      id = u.pathname.split('/').filter(Boolean)[0] || '';
    } else if (isYtDomain) {
      const v = u.searchParams.get('v');
      if (v) {
        id = v;
      } else {
        const parts = u.pathname.split('/').filter(Boolean);
        if (['shorts', 'live', 'embed', 'v'].includes(parts[0]) && parts[1]) {
          id = parts[1];
        }
      }
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

let evalConfigured = false;
function ensureYoutubeEvaluator() {
  if (evalConfigured) return;
  evalConfigured = true;
  Platform.shim.eval = async (data, env) => {
    const props = Object.entries(env || {}).map(
      ([k, v]) => `const ${k} = ${JSON.stringify(v)};`
    );
    const wrapped = `(() => {\n${props.join('\n')}\n${data.output}\n})()`;
    return vm.runInNewContext(
      wrapped,
      { URL, URLSearchParams, TextEncoder, TextDecoder, atob, btoa },
      { timeout: 2500 }
    );
  };
}

let innertubePromise = null;
async function getInnertubeClient() {
  ensureYoutubeEvaluator();
  if (!innertubePromise) {
    innertubePromise = Innertube.create({ retrieve_player: true }).catch((err) => {
      innertubePromise = null;
      throw err;
    });
  }
  return innertubePromise;
}

function collectClientFormats(info) {
  return [
    ...(info?.streaming_data?.formats || []),
    ...(info?.streaming_data?.adaptive_formats || []),
  ].filter((f) => !f.is_type_otf && (f.url || f.signature_cipher || f.cipher));
}

async function tryYoutubeJsInspect(targetUrl) {
  const videoId = extractYouTubeVideoId(targetUrl);
  if (!videoId) return null;

  try {
    const yt = await getInnertubeClient();
    const [mwebSettled, visionSettled] = await Promise.allSettled([
      yt.getBasicInfo(videoId, { client: 'MWEB' }),
      yt.getBasicInfo(videoId, { client: 'VISIONOS' }),
    ]);

    let videoClient = 'MWEB';
    let videoInfo = mwebSettled.status === 'fulfilled' ? mwebSettled.value : null;
    const visionInfo = visionSettled.status === 'fulfilled' ? visionSettled.value : null;

    let videoCandidates = collectClientFormats(videoInfo).filter(
      (f) => f.has_video && f.has_audio
    );

    if (videoCandidates.length === 0) {
      try {
        const tvInfo = await yt.getBasicInfo(videoId, { client: 'TV_SIMPLY' });
        const tvProg = collectClientFormats(tvInfo).filter((f) => f.has_video && f.has_audio);
        if (tvProg.length > 0) {
          videoInfo = tvInfo;
          videoClient = 'TV_SIMPLY';
          videoCandidates = tvProg;
        }
      } catch {
        // ignore fallback failure
      }
    }

    const primaryInfo = videoInfo || visionInfo;
    if (!primaryInfo) {
      const errReason =
        mwebSettled.status === 'rejected'
          ? mwebSettled.reason?.message
          : visionSettled.status === 'rejected'
            ? visionSettled.reason?.message
            : 'Unable to fetch YouTube video metadata.';
      return { title: 'YouTube Media', items: [], error: errReason };
    }

    const status = primaryInfo.playability_status?.status;
    if (status && status !== 'OK' && videoCandidates.length === 0 && collectClientFormats(visionInfo).length === 0) {
      const reason = primaryInfo.playability_status?.reason || `YouTube status: ${status}`;
      return { title: primaryInfo.basic_info?.title || 'YouTube Media', items: [], error: reason };
    }

    const title = primaryInfo.basic_info?.title || visionInfo?.basic_info?.title || 'YouTube Media';
    const items = [];
    const seenVideoItags = new Set();

    videoCandidates.sort(
      (a, b) => (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0)
    );

    for (const vf of videoCandidates.slice(0, 6)) {
      if (seenVideoItags.has(vf.itag)) continue;
      seenVideoItags.add(vf.itag);
      const mime = cleanMime(vf.mime_type) || 'video/mp4';
      const ext = MIME_TO_EXT[mime] || 'mp4';
      const estBytes =
        vf.content_length ||
        (vf.bitrate && vf.approx_duration_ms ? Math.round((vf.bitrate * vf.approx_duration_ms) / 8000) : 0);
      items.push({
        id: `ytjs-v-${vf.itag}`,
        kind: 'video',
        title,
        url: targetUrl,
        formatId: String(vf.itag),
        ytClient: videoClient,
        mimeType: mime,
        ext,
        quality: vf.quality_label || (vf.height ? `${vf.height}p` : 'Video'),
        sizeLabel: formatBytes(estBytes),
        source: 'youtubejs',
        filename: `${sanitizeFilename(title)}.${ext}`,
      });
    }

    // Prefer VISIONOS audio streams (proven direct HTTP 200 downloads); prioritize M4A before WebM
    const audioClient = visionInfo ? 'VISIONOS' : videoClient;
    const audioPool = collectClientFormats(visionInfo || videoInfo).filter(
      (f) => !f.has_video && f.has_audio
    );
    audioPool.sort((a, b) => {
      const origA = a.is_original === false ? 0 : 1;
      const origB = b.is_original === false ? 0 : 1;
      if (origA !== origB) return origB - origA;
      const mp4A = cleanMime(a.mime_type) === 'audio/mp4' ? 1 : 0;
      const mp4B = cleanMime(b.mime_type) === 'audio/mp4' ? 1 : 0;
      if (mp4A !== mp4B) return mp4B - mp4A;
      return (b.bitrate || 0) - (a.bitrate || 0);
    });

    const seenAudioItags = new Set();
    for (const af of audioPool.slice(0, 6)) {
      if (seenAudioItags.has(af.itag)) continue;
      seenAudioItags.add(af.itag);
      const mime = cleanMime(af.mime_type) || 'audio/mp4';
      const ext = MIME_TO_EXT[mime] || (mime.includes('webm') ? 'webm' : 'm4a');
      const estBytes =
        af.content_length ||
        (af.bitrate && af.approx_duration_ms ? Math.round((af.bitrate * af.approx_duration_ms) / 8000) : 0);
      items.push({
        id: `ytjs-a-${af.itag}`,
        kind: 'audio',
        title,
        url: targetUrl,
        formatId: String(af.itag),
        ytClient: audioClient,
        mimeType: mime,
        ext,
        quality: af.bitrate ? `${Math.round(af.bitrate / 1000)}kbps` : 'Audio',
        sizeLabel: formatBytes(estBytes),
        source: 'youtubejs',
        filename: `${sanitizeFilename(title)}.${ext}`,
      });
    }

    const thumbs = primaryInfo.basic_info?.thumbnail || visionInfo?.basic_info?.thumbnail;
    if (Array.isArray(thumbs) && thumbs.length > 0) {
      const sortedThumbs = [...thumbs].sort((a, b) => (b.width || 0) - (a.width || 0));
      const bestThumb = sortedThumbs[0]?.url;
      if (bestThumb) {
        items.push({
          id: 'ytjs-i-1',
          kind: 'image',
          title,
          url: bestThumb,
          ext: inferExtFromUrl(bestThumb, 'jpg'),
          quality: 'Thumbnail',
          sizeLabel: 'Image',
          source: 'direct-url',
          filename: `${sanitizeFilename(title)}-thumbnail.${inferExtFromUrl(bestThumb, 'jpg')}`,
        });
      }
    }

    return {
      title,
      items,
      error: items.length === 0 ? 'No direct downloadable streams returned for this YouTube video.' : undefined,
    };
  } catch (err) {
    return {
      title: 'YouTube Media',
      items: [],
      error: err instanceof Error ? err.message : 'Failed to inspect YouTube streams.',
    };
  }
}

async function enrichCandidate(item) {
  try {
    const headRes = await fetch(item.url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(3500),
      headers: { 'User-Agent': BROWSER_UA },
    });
    if (!headRes.ok) return item;
    const mime = cleanMime(headRes.headers.get('content-type'));
    if (mime.startsWith('text/html')) return null; // skip HTML pages masquerading as media
    const ext = MIME_TO_EXT[mime] || item.ext;
    const sizeBytes = headRes.headers.get('content-length');
    const baseName = item.filename.replace(/\.[^.]+$/, '');
    return {
      ...item,
      url: headRes.url || item.url,
      mimeType: mime || undefined,
      ext,
      sizeLabel: formatBytes(sizeBytes),
      filename: `${baseName}.${ext}`,
    };
  } catch {
    return { ...item, sizeLabel: item.sizeLabel || 'Ready' };
  }
}

export async function inspectMediaUrl(rawUrl) {
  const parsed = validateExternalUrl(rawUrl);
  const directYtId = extractYouTubeVideoId(parsed.toString());

  if (directYtId) {
    const ytJsResult = await tryYoutubeJsInspect(parsed.toString());
    if (ytJsResult && ytJsResult.items.length > 0) {
      return {
        title: ytJsResult.title,
        sourceUrl: parsed.toString(),
        ytDlpAvailable: false,
        extractorAvailable: true,
        platformRequiresExtractor: true,
        platformNote: ytJsResult.error,
        items: ytJsResult.items,
      };
    }
  }

  let res;
  try {
    res = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,video/*,audio/*,image/*;q=0.9,*/*;q=0.8',
      },
    });
  } catch (err) {
    const upstreamErr = new Error(
      err instanceof Error ? `Could not reach source URL: ${err.message}` : 'Could not reach source URL.'
    );
    upstreamErr.statusCode = 502;
    throw upstreamErr;
  }

  if (!res.ok) {
    const upstreamErr = new Error(`Source returned HTTP ${res.status} (${res.statusText || 'Error'}).`);
    upstreamErr.statusCode = 502;
    throw upstreamErr;
  }

  const finalUrl = res.url || parsed.toString();
  const contentType = cleanMime(res.headers.get('content-type'));
  const contentLength = res.headers.get('content-length');
  const directKind = classifyFromMimeAndUrl(contentType, finalUrl);

  // Direct binary media URL (image, video, audio)
  if (directKind && !contentType.includes('text/html')) {
    await res.body?.cancel();
    const ext = MIME_TO_EXT[contentType] || inferExtFromUrl(finalUrl, 'bin');
    const urlSlug = new URL(finalUrl).pathname.split('/').filter(Boolean).pop() || `mediarulez-${directKind}`;
    const baseName = sanitizeFilename(urlSlug.replace(/\.[^.]+$/, ''));
    return {
      title: baseName.replace(/-/g, ' '),
      sourceUrl: finalUrl,
      items: [
        {
          id: `${directKind}-direct`,
          kind: directKind,
          title: baseName.replace(/-/g, ' '),
          url: finalUrl,
          mimeType: contentType || undefined,
          ext,
          quality: 'Original',
          sizeLabel: formatBytes(contentLength),
          source: 'direct-url',
          filename: `${baseName}.${ext}`,
        },
      ],
    };
  }

  // HTML page -> extract embedded media + optional yt-dlp
  const html = await res.text();
  const extracted = extractMediaFromHtml(html, finalUrl);

  const enrichedRaw = await Promise.all(extracted.items.slice(0, 10).map(enrichCandidate));
  let items = enrichedRaw.filter(Boolean);

  const hasPlayableStream = items.some((i) => i.kind === 'video' || i.kind === 'audio');
  let ytDlpAvailable = false;
  const isYouTube = Boolean(extractYouTubeVideoId(finalUrl));
  const platformRequiresExtractor = isStreamingPlatformUrl(finalUrl);
  let resolvedTitle = extracted.title;
  let platformNote;

  if (!hasPlayableStream && isYouTube) {
    const ytJsResult = await tryYoutubeJsInspect(finalUrl);
    if (ytJsResult?.title && ytJsResult.title !== 'YouTube Media') {
      resolvedTitle = ytJsResult.title;
    }
    if (ytJsResult?.error) {
      platformNote = ytJsResult.error;
    }
    if (ytJsResult && ytJsResult.items.length > 0) {
      const merged = [...ytJsResult.items, ...items];
      const unique = [];
      const seen = new Set();
      for (const item of merged) {
        const key = `${item.kind}#${item.url}#${item.formatId || ''}`;
        if (!seen.has(key)) {
          seen.add(key);
          unique.push(item);
        }
      }
      items = unique;
    }
  }

  const stillNoStream = !items.some((i) => i.kind === 'video' || i.kind === 'audio');
  if (stillNoStream) {
    const ytDlpBin = await resolveYtDlpBin();
    ytDlpAvailable = Boolean(ytDlpBin);
    const ytdlpResult = await tryYtDlpInspect(ytDlpBin, finalUrl);
    if (ytdlpResult && ytdlpResult.items.length > 0) {
      const merged = [...ytdlpResult.items, ...items];
      const unique = [];
      const seen = new Set();
      for (const item of merged) {
        const key = `${item.kind}#${item.url}#${item.formatId || ''}`;
        if (!seen.has(key)) {
          seen.add(key);
          unique.push(item);
        }
      }
      items = unique;
      platformNote = undefined;
    }
  }

  return {
    title: resolvedTitle,
    sourceUrl: finalUrl,
    ytDlpAvailable,
    extractorAvailable: Boolean(ytDlpAvailable || isYouTube),
    platformRequiresExtractor,
    platformNote,
    items,
  };
}

export async function proxyMediaDownload(
  rawMediaUrl,
  requestedFilename,
  nodeRes,
  options = {}
) {
  const parsed = validateExternalUrl(rawMediaUrl);

  if (options.source === 'youtubejs') {
    const videoId = extractYouTubeVideoId(parsed.toString());
    if (!videoId) {
      nodeRes.statusCode = 400;
      nodeRes.setHeader('Content-Type', 'application/json');
      nodeRes.end(JSON.stringify({ error: 'Invalid YouTube video URL.' }));
      return;
    }

    try {
      const yt = await getInnertubeClient();
      const isAudio = options.kind === 'audio';
      const client = options.ytClient || (isAudio ? 'VISIONOS' : 'MWEB');
      const info = await yt.getBasicInfo(videoId, { client });
      const itag = options.formatId ? Number(options.formatId) : undefined;
      const downloadOpts = itag
        ? { itag, type: isAudio ? 'audio' : 'video+audio', format: 'any' }
        : { type: isAudio ? 'audio' : 'video+audio', quality: 'best', format: 'any' };

      const format = info.chooseFormat(downloadOpts);
      const mime = cleanMime(format.mime_type) || (isAudio ? 'audio/mp4' : 'video/mp4');
      const trueExt = MIME_TO_EXT[mime] || (isAudio ? 'm4a' : 'mp4');
      const baseRequested = sanitizeFilename(
        (requestedFilename || info.basic_info?.title || 'mediarulez-download').replace(/\.[^.]+$/, '')
      );
      const finalFilename = `${baseRequested}.${trueExt}`;

      const webStream = await info.download(downloadOpts);
      const reader = webStream.getReader();
      nodeRes.once('close', () => {
        reader.cancel().catch(() => {});
      });

      const firstChunk = await reader.read();
      if (firstChunk.done || !firstChunk.value || firstChunk.value.byteLength === 0) {
        throw new Error('Upstream media stream returned empty data.');
      }

      nodeRes.statusCode = 200;
      nodeRes.setHeader('Content-Type', mime);
      nodeRes.setHeader(
        'Content-Disposition',
        options.inline
          ? `inline; filename="${finalFilename}"`
          : `attachment; filename="${finalFilename}"`
      );
      nodeRes.setHeader('Cache-Control', options.inline ? 'public, max-age=300' : 'no-store');
      if (format.content_length) {
        nodeRes.setHeader('Content-Length', String(format.content_length));
      }

      nodeRes.write(Buffer.from(firstChunk.value));
      while (!nodeRes.destroyed && !nodeRes.writableEnded) {
        const { done, value } = await reader.read();
        if (done || nodeRes.destroyed || nodeRes.writableEnded) break;
        if (value && value.byteLength > 0) {
          const ok = nodeRes.write(Buffer.from(value));
          if (!ok && !nodeRes.destroyed && !nodeRes.writableEnded) {
            await new Promise((resolve) => nodeRes.once('drain', resolve));
          }
        }
      }
      if (!nodeRes.destroyed && !nodeRes.writableEnded) nodeRes.end();
      return;
    } catch (err) {
      if (!nodeRes.headersSent && !nodeRes.destroyed) {
        nodeRes.statusCode = 502;
        nodeRes.setHeader('Content-Type', 'application/json');
        nodeRes.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : 'Failed streaming YouTube media.',
          })
        );
      } else if (!nodeRes.destroyed && !nodeRes.writableEnded) {
        nodeRes.end();
      }
      return;
    }
  }

  if (options.source === 'yt-dlp') {
    const ytDlpBin = await resolveYtDlpBin();
    if (!ytDlpBin) {
      nodeRes.statusCode = 422;
      nodeRes.setHeader('Content-Type', 'application/json');
      nodeRes.end(
        JSON.stringify({
          error: 'yt-dlp is not installed on this server/PC to stream this platform video.',
        })
      );
      return;
    }

    const baseRequested = sanitizeFilename(
      (requestedFilename || 'mediarulez-download').replace(/\.[^.]+$/, '')
    );
    const ext = (options.ext || 'mp4').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp4';
    const finalFilename = `${baseRequested}.${ext}`;
    const formatArg = options.formatId || 'best[ext=mp4]/best';

    nodeRes.statusCode = 200;
    nodeRes.setHeader(
      'Content-Type',
      ext === 'm4a' ? 'audio/mp4' : ext === 'webm' ? 'video/webm' : 'video/mp4'
    );
    nodeRes.setHeader('Content-Disposition', `attachment; filename="${finalFilename}"`);
    nodeRes.setHeader('Cache-Control', 'no-store');

    const child = spawn(ytDlpBin, ['-f', formatArg, '--no-playlist', '-o', '-', parsed.toString()], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.pipe(nodeRes);
    child.on('error', () => {
      if (!nodeRes.writableEnded) nodeRes.end();
    });
    return;
  }

  let upstream;
  try {
    upstream = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
      headers: {
        'User-Agent': BROWSER_UA,
        Referer: parsed.origin + '/',
        Accept: '*/*',
      },
    });
  } catch (err) {
    nodeRes.statusCode = 502;
    nodeRes.setHeader('Content-Type', 'application/json');
    nodeRes.end(
      JSON.stringify({
        error: err instanceof Error ? `Failed reaching media URL: ${err.message}` : 'Upstream fetch failed.',
      })
    );
    return;
  }

  if (!upstream.ok) {
    nodeRes.statusCode = 502;
    nodeRes.setHeader('Content-Type', 'application/json');
    nodeRes.end(JSON.stringify({ error: `Upstream returned HTTP ${upstream.status}` }));
    return;
  }

  const mime = cleanMime(upstream.headers.get('content-type'));
  if (mime.includes('text/html') || mime.includes('application/xhtml+xml')) {
    await upstream.body?.cancel();
    nodeRes.statusCode = 422;
    nodeRes.setHeader('Content-Type', 'application/json');
    nodeRes.end(
      JSON.stringify({
        error:
          'Source returned an HTML webpage instead of a binary media stream. Pick one of the extracted direct media items.',
      })
    );
    return;
  }

  const trueExt =
    MIME_TO_EXT[mime] || inferExtFromUrl(upstream.url || parsed.toString(), 'bin');
  const baseRequested = sanitizeFilename(
    (requestedFilename || 'mediarulez-download').replace(/\.[^.]+$/, '')
  );
  const finalFilename = `${baseRequested}.${trueExt}`;

  nodeRes.statusCode = 200;
  nodeRes.setHeader('Content-Type', mime || 'application/octet-stream');
  nodeRes.setHeader(
    'Content-Disposition',
    options.inline ? `inline; filename="${finalFilename}"` : `attachment; filename="${finalFilename}"`
  );
  nodeRes.setHeader('Cache-Control', options.inline ? 'public, max-age=300' : 'no-store');

  const len = upstream.headers.get('content-length');
  if (len) nodeRes.setHeader('Content-Length', len);

  if (!upstream.body) {
    nodeRes.end();
    return;
  }

  const readable = Readable.fromWeb(upstream.body);
  readable.on('error', () => {
    if (!nodeRes.writableEnded) nodeRes.end();
  });
  readable.pipe(nodeRes);
}
