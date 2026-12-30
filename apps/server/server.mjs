import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { download, inspectFull, assertPublic, binaryAvailable, FORMATS } from '../../packages/cli/src/engine.js';

const PORT = process.env.PORT || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web/dist');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mediarulez-'));
const jobs = new Map();
const waiting = [];
let active = 0;

// Sliding-window rate limit: 30 requests per IP per 10 minutes.
const WINDOW_MS = 10 * 60_000, MAX_REQ = 30;
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 10000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= WINDOW_MS) hits.delete(k);
  return arr.length > MAX_REQ;
}

const [ffmpegOk, ytDlpOk] = await Promise.all([binaryAvailable('ffmpeg'), binaryAvailable('yt-dlp')]).catch(() => [false, false]);

function pump() {
  while (active < 3 && waiting.length) {
    const job = waiting.shift();
    const dir = path.join(TMP, job.id);
    active++;
    job.status = 'running';
    job.stage = 'Downloading';
    download(job.input, dir, { check: true, onProgress: (p) => { job.progress = Math.min(100, Math.round(p)); } })
      .then((file) => {
        job.status = 'done'; job.stage = 'Ready';
        job.file = file; job.name = path.basename(file);
        job.size = fs.statSync(file).size;
        job.progress = 100;
      })
      .catch((e) => { job.status = 'error'; job.stage = 'Failed'; job.error = e.message; })
      .finally(() => {
        active--;
        const timer = setTimeout(() => { jobs.delete(job.id); fs.rmSync(dir, { recursive: true, force: true }); }, 15 * 60_000);
        timer.unref();
        pump();
      });
  }
}

const STATUS_MAP = { queued: 'queued', running: 'processing', done: 'completed', error: 'failed' };
function serialize(job) {
  return {
    // Spec fields
    id: job.id, status: STATUS_MAP[job.status], progress: job.progress ?? 0,
    name: job.name ?? null, size: job.size ?? null,
    error: job.status === 'error' ? { code: 'JOB_FAILED', detail: job.error || 'Download failed' } : null,
    // Fields used by the current website page (apps/web/src/lib/api.ts)
    job_id: job.id, stage: job.stage ?? job.status, filename: job.name ?? null,
    media_type: job.input.category, ext: job.name ? path.extname(job.name).slice(1) : null,
    size_bytes: job.size ?? null,
    download_url: job.status === 'done' ? `/api/jobs/${job.id}/file` : null,
    downloaded: false, expires_at: null,
  };
}

const send = (res, code, body) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json' };

function clientIp(req) {
  // Set TRUST_PROXY=1 only behind a host's proxy, so each visitor gets their own limit
  if (process.env.TRUST_PROXY === '1') {
    const xff = req.headers['x-forwarded-for'];
    if (xff) { const last = String(xff).split(',').pop().trim(); if (last) return last; }
  }
  return req.socket.remoteAddress || 'unknown';
}

async function readJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) {
    const e = new Error('JSON only'); e.status = 415; throw e;
  }
  let body = '';
  for await (const c of req) {
    body += c;
    if (body.length > 1e4) { const e = new Error('Request body too large'); e.status = 413; throw e; }
  }
  try { return JSON.parse(body || '{}'); } catch { const e = new Error('Invalid JSON'); e.status = 400; throw e; }
}

const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'];
function inspectItems(url, info) {
  const items = [];
  const push = (kind, ext, quality, sizeBytes, formatId) => items.push({
    id: `${kind}-${formatId}-${items.length}`, kind, title: info.title || url,
    ext: String(ext || '').toLowerCase(), quality, size_bytes: sizeBytes ?? null,
    size_label: sizeBytes ? `${(sizeBytes / 1048576).toFixed(1)} MB` : 'unknown size',
    filename: '', format_id: String(formatId ?? ''), extractor: info.extractor_key || info.extractor || 'yt-dlp',
    url, mode: 'job', requires_ffmpeg: kind !== 'image', item_index: null,
  });
  const formats = (info.formats ?? []).filter((f) => f.ext !== 'mhtml' && !/storyboard/i.test(f.format_note ?? ''));
  for (const f of formats) {
    // Only offer formats the shared engine can actually produce.
    if (!FORMATS.video.includes(f.ext) && !FORMATS.audio.includes(f.ext)) continue;
    const hasV = f.vcodec && f.vcodec !== 'none', hasA = f.acodec && f.acodec !== 'none';
    if (hasV && !FORMATS.video.includes(f.ext)) continue;
    if (!hasV && hasA && !FORMATS.audio.includes(f.ext)) continue;
    const size = f.filesize || f.filesize_approx || null;
    if (hasV) push('video', f.ext, `${f.height ? f.height + 'p' : 'unknown'}${f.fps ? ' ' + Math.round(f.fps) + 'fps' : ''}`, size, f.format_id);
    else if (hasA) push('audio', f.ext, f.abr ? `${Math.round(f.abr)}kbps` : 'unknown', size, f.format_id);
  }
  if (!items.length && info.webpage_url) push('video', 'mp4', 'best available', info.filesize || info.filesize_approx || null, 'best');
  return items;
}

http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://x');
    const method = req.method || 'GET';

    if (pathname === '/api/health') {
      return send(res, 200, {
        ok: true, status: ffmpegOk && ytDlpOk ? 'ok' : 'degraded', service: 'mediarulez',
        queue_mode: 'in-process', ffmpeg_available: ffmpegOk, ffprobe_available: ffmpegOk,
        ffmpeg_path: ffmpegOk ? 'ffmpeg' : null, yt_dlp_available: ytDlpOk, gallery_dl_available: false,
        max_duration_seconds: 0, max_file_size_mb: 1024, temp_ttl_seconds: 900,
        warnings: [!ffmpegOk && 'ffmpeg not found on PATH', !ytDlpOk && 'yt-dlp not found on PATH'].filter(Boolean),
      });
    }

    if (pathname === '/api/inspect' && method === 'POST') {
      if (rateLimited(clientIp(req))) return send(res, 429, { code: 'RATE_LIMITED', error: 'Too many requests, try again in 10 minutes' });
      const { url } = await readJson(req);
      if (!url || typeof url !== 'string') return send(res, 400, { code: 'INVALID_URL', error: 'Missing url' });
      await assertPublic(url);
      const ext = new URL(url).pathname.split('.').pop()?.toLowerCase();
      if (IMAGE_EXT.includes(ext)) {
        return send(res, 200, {
          platform: 'Direct image', title: path.basename(new URL(url).pathname) || url, author: '',
          thumbnail_url: url, source_url: url, duration_seconds: null, duration_label: null,
          is_playlist_or_carousel: false, ffmpeg_available: ffmpegOk,
          items: [{
            id: 'image-0', kind: 'image', title: url, ext: ext === 'jpeg' ? 'jpg' : ext, quality: 'original',
            size_bytes: null, size_label: 'unknown size', filename: '', format_id: '', extractor: 'direct',
            url, mode: 'job', requires_ffmpeg: true, item_index: null,
          }],
        });
      }
      const info = await inspectFull(url, { check: true });
      return send(res, 200, {
        platform: info.extractor_key || info.extractor || 'web', title: info.title || url,
        author: info.uploader || info.channel || '', thumbnail_url: info.thumbnail || null,
        source_url: info.webpage_url || url, duration_seconds: info.duration ?? null,
        duration_label: info.duration ? `${Math.floor(info.duration / 60)}:${String(Math.floor(info.duration % 60)).padStart(2, '0')}` : null,
        is_playlist_or_carousel: false, ffmpeg_available: ffmpegOk,
        items: inspectItems(url, info),
      });
    }

    if (pathname === '/api/jobs' && method === 'POST') {
      if (rateLimited(clientIp(req))) return send(res, 429, { code: 'RATE_LIMITED', error: 'Too many downloads, try again in 10 minutes' });
      const { url, category, format, quality } = await readJson(req);
      if (!url || typeof url !== 'string') return send(res, 400, { code: 'INVALID_URL', error: 'Missing url' });
      const fmt = String(format ?? '').toLowerCase().replace('jpeg', 'jpg');
      if (!FORMATS[category]?.includes(fmt)) return send(res, 400, { code: 'INVALID_FORMAT', error: `Unsupported format for ${category}: ${format}` });
      if (jobs.size >= 50) return send(res, 429, { code: 'SERVER_BUSY', error: 'Server busy, try later' });
      await assertPublic(url);
      if (jobs.size >= 50) return send(res, 429, { code: 'SERVER_BUSY', error: 'Server busy, try later' });
      const job = {
        id: randomUUID(), status: 'queued', progress: 0, stage: 'Queued',
        input: { url, category, format: fmt, quality: String(quality ?? '') },
      };
      jobs.set(job.id, job);
      waiting.push(job);
      pump();
      return send(res, 202, { id: job.id, ...serialize(job) });
    }

    const m = pathname.match(/^\/api\/jobs\/([\w-]+)(\/file)?$/);
    if (m && method === 'GET') {
      const job = jobs.get(m[1]);
      if (!job) return send(res, 404, { code: 'JOB_NOT_FOUND', error: 'Job expired or not found' });
      if (!m[2]) return send(res, 200, serialize(job));
      if (job.status !== 'done' || !job.file || !fs.existsSync(job.file)) return send(res, 409, { code: 'NOT_READY', error: 'Not ready' });
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream', 'Content-Length': job.size,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(job.name).replace(/['()*]/g, '_')}`,
        'x-mediarulez-filename': job.name,
      });
      fs.createReadStream(job.file).on('error', () => res.destroy()).pipe(res);
      return;
    }

    if (pathname.startsWith('/api/')) return send(res, 404, { code: 'NOT_FOUND', error: 'Unknown endpoint' });

    // Static web build (production: this server serves apps/web/dist)
    let rel;
    if (pathname === '/' || pathname === '/downloader' || pathname.startsWith('/downloader/')) rel = pathname.startsWith('/downloader') ? 'downloader/index.html' : 'index.html';
    else if (pathname.startsWith('/terms')) rel = 'terms/index.html';
    else if (pathname.startsWith('/dmca')) rel = 'dmca/index.html';
    else rel = path.normalize('.' + decodeURIComponent(pathname)).replace(/^(\.\.[-\\/])+/, '');
    const file = path.resolve(DIST, rel);
    if (file !== DIST && !file.startsWith(DIST + path.sep)) return send(res, 403, { error: 'Forbidden' });
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Not found (run npm run build)' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 400, { code: 'ERROR', error: e.message });
    else res.destroy();
  }
}).listen(PORT, HOST, () => console.log(`Mediarulez API on http://${HOST}:${PORT} (ffmpeg=${ffmpegOk}, yt-dlp=${ytDlpOk})`));
