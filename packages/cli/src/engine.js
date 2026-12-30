import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';

export const FORMATS = { video: ['mp4', 'webm', 'mkv'], audio: ['flac', 'mp3', 'wav', 'm4a'], image: ['png', 'jpg', 'webp', 'avif'], more: ['srt', 'json'] };

const YTDLP_BIN = process.env.YTDLP_BIN || 'yt-dlp';
const FFMPEG_BIN = process.env.FFMPEG_BIN || 'ffmpeg';

const blockedV4 = new net.BlockList();
for (const [a, p] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 29], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4], ['255.255.255.255', 32],
]) blockedV4.addSubnet(a, p);

const blockedV6 = new net.BlockList();
// 2001:0000::/32 is Teredo (embeds an IPv4); 2001:db8::/32 is documentation space.
for (const [a, p] of [['::', 127], ['100::', 64], ['2001:0::', 32], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]])
  blockedV6.addSubnet(a, p, 'ipv6');

function ipv4FromMappedV6(address) {
  const a = address.toLowerCase();
  if (!a.startsWith('::ffff:')) return null;
  const rest = a.slice('::ffff:'.length);
  if (net.isIPv4(rest)) return rest;
  // Hex form, e.g. ::ffff:7f00:0001
  const parts = rest.split(':');
  if (parts.length !== 2) return null;
  const hi = parseInt(parts[0], 16), lo = parseInt(parts[1], 16);
  if (Number.isNaN(hi) || Number.isNaN(lo)) return null;
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

function isBlockedAddress(address, family) {
  const isV6 = family === 6 || net.isIPv6(address);
  if (isV6) {
    const mapped = ipv4FromMappedV6(address);
    if (mapped) return blockedV4.check(mapped, 'ipv4');
    return blockedV6.check(address, 'ipv6');
  }
  return blockedV4.check(address, 'ipv4');
}

export async function assertPublic(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('Invalid URL'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Only http/https links are allowed');
  if (u.username || u.password) throw new Error('URLs with embedded credentials are not allowed');
  if (!u.hostname) throw new Error('Invalid URL');
  if (process.env.ALLOW_PRIVATE === '1') return;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  let records;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve host: ${host}`);
  }
  if (!records.length) throw new Error(`Could not resolve host: ${host}`);
  for (const { address, family } of records)
    if (isBlockedAddress(address, family)) throw new Error('Private addresses are not allowed');
}

// When ffmpeg lives at a custom path, yt-dlp must be told where to find it.
// Pass the executable path itself (yt-dlp accepts a file or a directory), so
// binaries with non-standard names still work.
function ffmpegLocationArgs() {
  return /[\\/]/.test(FFMPEG_BIN) ? ['--ffmpeg-location', FFMPEG_BIN] : [];
}

function run(cmd, args, onLine = () => {}) {
  const bin = cmd === 'yt-dlp' ? YTDLP_BIN : cmd === 'ffmpeg' ? FFMPEG_BIN : cmd;
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { timeout: 15 * 60_000, windowsHide: true });
    let err = '', raw = '';
    child.stdout.on('data', (d) => {
      raw += String(d);
      // onLine === null means "collect raw stdout only" (e.g. yt-dlp -J JSON,
      // where splitting/rejoining lines would corrupt strings at chunk edges).
      if (onLine) String(d).split(/[\r\n]+/).forEach((l) => l && onLine(l));
    });
    child.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
    child.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? `${bin} is not installed or not on PATH` : e.message)));
    child.on('close', (code) => {
      if (code === 0) return resolve(raw);
      const lines = err.trim().split('\n').map((s) => s.trim()).filter(Boolean);
      const msg = [...lines].reverse().find((l) => l.startsWith('ERROR:')) || lines.pop();
      reject(new Error(msg ? msg.replace(/^ERROR:\s*/, '') : `${bin} failed (exit ${code})`));
    });
  });
}

export function probeBinaries() {
  return { yt_dlp: YTDLP_BIN, ffmpeg: FFMPEG_BIN };
}

export async function binaryAvailable(cmd) {
  const bin = cmd === 'yt-dlp' ? YTDLP_BIN : cmd === 'ffmpeg' ? FFMPEG_BIN : cmd;
  try {
    await run(bin, cmd === 'ffmpeg' ? ['-version'] : ['--version']);
    return true;
  } catch { return false; }
}

async function image(url, format, quality, dir, check) {
  let res;
  for (let hop = 0; hop <= 5; hop++) {
    if (check) await assertPublic(url);
    res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
    if (res.status < 300 || res.status >= 400) break;
    const loc = res.headers.get('location');
    if (!loc) throw new Error('Redirect without a location');
    if (hop === 5) throw new Error('Too many redirects');
    url = new URL(loc, url).href;
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/') || type.includes('svg')) throw new Error('Link must point directly to an image file');
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > 50e6) throw new Error('Image is larger than 50 MB');
  if (!res.body) throw new Error('Link must point directly to an image file');
  const chunks = []; let size = 0;
  for await (const c of res.body) {
    size += c.length;
    if (size > 50e6) throw new Error('Image is larger than 50 MB');
    chunks.push(c);
  }
  const src = path.join(dir, 'source');
  fs.writeFileSync(src, Buffer.concat(chunks));
  const max = /web/i.test(quality) ? 1600 : /4k/i.test(quality) ? 3840 : 0;
  const out = path.join(dir, `image.${format}`);
  try {
    await run('ffmpeg', ['-y', '-protocol_whitelist', 'file', '-i', src, ...(max ? ['-vf', `scale='min(${max},iw)':-2`] : []), '-frames:v', '1', out]);
  } finally {
    fs.rmSync(src, { force: true });
  }
  return out;
}

export async function download({ url, category, format, quality = '' }, dir, { onProgress = () => {}, check = false } = {}) {
  format = String(format ?? '').toLowerCase().replace('jpeg', 'jpg');
  if (!FORMATS[category]?.includes(format)) throw new Error(`Unsupported format: ${format}`);
  if (!url) throw new Error('Missing URL');
  if (check) await assertPublic(url);
  fs.mkdirSync(dir, { recursive: true });
  if (category === 'image') return image(url, format, quality, dir, check);

  const args = ['--ignore-config', '--no-playlist', '--newline', '--js-runtimes', 'node', '--max-filesize', '1G', ...ffmpegLocationArgs(), '-P', dir, '-o', '%(title).80B.%(ext)s'];
  if (category === 'video') {
    const h = String(quality).match(/(\d{3,4})p/)?.[1] ?? '2160';
    // Prefer the requested container/codecs, then fall back to any stream at or below the height.
    const sel = format === 'webm'
      ? `bv*[height<=${h}][ext=webm]+ba*[ext=webm]/bv*[height<=${h}]+ba/best[height<=${h}]/best`
      : `bv*[height<=${h}][vcodec^=h264]+ba[acodec^=aac]/bv*[height<=${h}]+ba/best[height<=${h}]/best`;
    args.push('-f', sel, '-S', `res:${h}`,
      ...(format === 'webm' ? ['--recode-video', 'webm'] : ['--merge-output-format', format, '--remux-video', format]));
  } else if (category === 'audio') {
    args.push('-x', '--audio-format', format, '--audio-quality', String(quality).match(/(\d+)kbps/)?.[1]?.concat('K') ?? '0');
  } else if (format === 'srt') {
    args.push('--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', 'en.*', '--convert-subs', 'srt');
  } else {
    args.push('--skip-download', '--write-info-json');
  }
  await run('yt-dlp', [...args, '--', url], (line) => {
    const m = line.match(/([\d.]+)%/);
    if (m) onProgress(Number(m[1]));
  });
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !/\.(part|ytdl|tmp)$/.test(e.name))
    .map((e) => path.join(dir, e.name));
  if (!entries.length) throw new Error('Nothing was downloaded (no subtitles, or file over 1 GB)');
  if (category === 'more' && format === 'srt') {
    const srt = entries.find((f) => f.toLowerCase().endsWith('.srt'));
    if (srt) return srt;
  }
  if (category === 'more' && format === 'json') {
    const json = entries.find((f) => f.toLowerCase().endsWith('.info.json'));
    if (json) return json;
  }
  return entries.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
}

export async function inspectFull(url, { check = false } = {}) {
  if (!url) throw new Error('Missing URL');
  if (check) await assertPublic(url);
  const out = await run('yt-dlp', ['--ignore-config', '--no-playlist', '--js-runtimes', 'node', ...ffmpegLocationArgs(), '-J', '--', url], null);
  return JSON.parse(out);
}

export async function inspect(url, opts = {}) {
  const info = await inspectFull(url, opts);
  return (info.formats ?? [info]).filter((f) => f.ext !== 'mhtml' && !/storyboard/i.test(f.format_note ?? '')).map((f) => ({
    id: f.format_id, format: f.ext, quality: f.height ? `${f.height}p` : f.abr ? `${Math.round(f.abr)}kbps` : 'unknown',
    size: f.filesize || f.filesize_approx ? `${((f.filesize || f.filesize_approx) / 1048576).toFixed(1)} MB` : 'unknown',
  }));
}
