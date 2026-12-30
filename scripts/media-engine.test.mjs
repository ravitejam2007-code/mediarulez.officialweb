import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import {
  extractYouTubeVideoId,
  inspectMediaUrl,
  proxyMediaDownload,
  validateExternalUrl,
} from '../api/_mediaEngine.js';

test('validateExternalUrl blocks localhost and private IPv4 SSRF targets', () => {
  assert.throws(() => validateExternalUrl('http://127.0.0.1/secret'), /blocked/i);
  assert.throws(() => validateExternalUrl('http://localhost:5173/'), /blocked/i);
  assert.throws(() => validateExternalUrl('http://192.168.1.10/video.mp4'), /blocked/i);
  assert.throws(() => validateExternalUrl('file:///etc/passwd'), /http/i);
  assert.equal(validateExternalUrl('https://example.com/photo.jpg').hostname, 'example.com');
  assert.equal(validateExternalUrl('youtu.be/TdmEiMXdpBM').href, 'https://youtu.be/TdmEiMXdpBM');
});

test('inspectMediaUrl extracts real video, audio, and image URLs from an HTML page', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (init?.method === 'HEAD') {
      if (u.endsWith('.mp4')) {
        return new Response(null, {
          status: 200,
          headers: { 'content-type': 'video/mp4', 'content-length': '2048000' },
        });
      }
      if (u.endsWith('.mp3')) {
        return new Response(null, {
          status: 200,
          headers: { 'content-type': 'audio/mpeg', 'content-length': '512000' },
        });
      }
      return new Response(null, {
        status: 200,
        headers: { 'content-type': 'image/jpeg', 'content-length': '102400' },
      });
    }

    return new Response(
      `<!doctype html>
      <html>
        <head>
          <title>Bugatti Ultra Hypercar Showcase</title>
          <meta property="og:image" content="https://cdn.example.com/bugatti-hero.jpg">
        </head>
        <body>
          <video><source src="https://cdn.example.com/bugatti-lap.mp4" type="video/mp4"></video>
          <audio src="https://cdn.example.com/engine-exhaust.mp3"></audio>
        </body>
      </html>`,
      { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }
    );
  };

  try {
    const res = await inspectMediaUrl('https://editorial.example.com/bugatti-ultra-hypercar');
    assert.equal(res.title, 'Bugatti Ultra Hypercar Showcase');
    assert.equal(res.items.length, 3);
    assert.deepEqual(
      res.items.map((i) => ({ kind: i.kind, ext: i.ext, url: i.url })),
      [
        { kind: 'image', ext: 'jpg', url: 'https://cdn.example.com/bugatti-hero.jpg' },
        { kind: 'video', ext: 'mp4', url: 'https://cdn.example.com/bugatti-lap.mp4' },
        { kind: 'audio', ext: 'mp3', url: 'https://cdn.example.com/engine-exhaust.mp3' },
      ]
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('proxyMediaDownload streams real binary bytes with true MIME extension and rejects HTML', async () => {
  const originalFetch = globalThis.fetch;

  const makeMockRes = () => {
    const stream = new PassThrough();
    stream.statusCode = 0;
    stream.headers = {};
    stream.setHeader = (k, v) => {
      stream.headers[k.toLowerCase()] = v;
    };
    const chunks = [];
    stream.on('data', (c) => chunks.push(c));
    stream.collect = () =>
      new Promise((resolve) => stream.on('finish', () => resolve(Buffer.concat(chunks))));
    return stream;
  };

  try {
    // 1. Real MP4 binary stream
    const mp4Bytes = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    globalThis.fetch = async () =>
      new Response(mp4Bytes, {
        status: 200,
        headers: { 'content-type': 'video/mp4', 'content-length': String(mp4Bytes.length) },
      });

    const videoRes = makeMockRes();
    const collectedPromise = videoRes.collect();
    await proxyMediaDownload('https://cdn.example.com/clip', 'bugatti-video.mp4', videoRes);
    const outBytes = await collectedPromise;

    assert.equal(videoRes.statusCode, 200);
    assert.equal(videoRes.headers['content-type'], 'video/mp4');
    assert.match(videoRes.headers['content-disposition'], /attachment; filename="bugatti-video\.mp4"/);
    assert.deepEqual(outBytes, mp4Bytes);

    // 2. Reject HTML page disguised as media
    globalThis.fetch = async () =>
      new Response('<html><body>Not a video</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });

    const htmlRes = makeMockRes();
    const errPromise = htmlRes.collect();
    await proxyMediaDownload('https://example.com/article', 'bad.mp4', htmlRes);
    const errJson = JSON.parse((await errPromise).toString('utf8'));
    assert.equal(htmlRes.statusCode, 422);
    assert.match(errJson.error, /HTML webpage/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('inspectMediaUrl extracts JSON-escaped video links and flags platform links', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: { 'content-type': 'video/mp4', 'content-length': '1024' },
      });
    }
    if (String(url).includes('youtu.be')) {
      return new Response(
        '<html><head><title>YouTube Demo</title><meta property="og:image" content="https://i.ytimg.com/vi/abc/maxresdefault.jpg"></head></html>',
        { status: 200, headers: { 'content-type': 'text/html' } }
      );
    }
    return new Response(
      '<html><script>var cfg={"url":"https:\\/\\/cdn.example.com\\/media\\/escaped-clip.mp4"};</script></html>',
      { status: 200, headers: { 'content-type': 'text/html' } }
    );
  };

  try {
    const escaped = await inspectMediaUrl('https://editorial.example.com/escaped');
    assert.equal(escaped.items[0].kind, 'video');
    assert.equal(escaped.items[0].url, 'https://cdn.example.com/media/escaped-clip.mp4');

    const yt = await inspectMediaUrl('https://youtu.be/abc');
    assert.equal(yt.platformRequiresExtractor, true);
    assert.equal(yt.items[0].kind, 'image');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('extractYouTubeVideoId parses watch, youtu.be, shorts, live, and embed URLs', () => {
  assert.equal(
    extractYouTubeVideoId('https://youtu.be/TdmEiMXdpBM?si=AExwO9Zcbp7vTpRR'),
    'TdmEiMXdpBM'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s'),
    'dQw4w9WgXcQ'
  );
  assert.equal(
    extractYouTubeVideoId('https://youtube.com/shorts/abcdefghijk?feature=share'),
    'abcdefghijk'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/live/12345678901'),
    '12345678901'
  );
  assert.equal(extractYouTubeVideoId('https://vimeo.com/123456789'), null);
  assert.equal(extractYouTubeVideoId('https://youtu.be/short'), null);
});

test('proxyMediaDownload rejects invalid YouTube URL when source=youtubejs', async () => {
  const res = new PassThrough();
  res.statusCode = 0;
  res.headers = {};
  res.headersSent = false;
  res.setHeader = (k, v) => {
    res.headers[k.toLowerCase()] = v;
  };
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => res.on('finish', () => resolve(Buffer.concat(chunks))));

  await proxyMediaDownload('https://example.com/not-youtube', 'clip.mp4', res, {
    source: 'youtubejs',
    kind: 'video',
  });
  const body = JSON.parse((await done).toString('utf8'));
  assert.equal(res.statusCode, 400);
  assert.match(body.error, /Invalid YouTube video URL/i);
});

test('proxyMediaDownload produces ASCII-safe Content-Disposition for Unicode/emoji titles', async () => {
  const originalFetch = globalThis.fetch;
  const imgBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  globalThis.fetch = async () =>
    new Response(imgBytes, {
      status: 200,
      headers: { 'content-type': 'image/png', 'content-length': String(imgBytes.length) },
    });

  const res = new PassThrough();
  res.statusCode = 0;
  res.headers = {};
  res.setHeader = (k, v) => {
    if (/[^\x20-\x7e]/.test(String(v))) {
      throw new TypeError(`Invalid character in header content ["${k}"]`);
    }
    res.headers[k.toLowerCase()] = v;
  };
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => res.on('finish', () => resolve(Buffer.concat(chunks))));

  try {
    await proxyMediaDownload('https://cdn.example.com/photo.png', 'Ultra — Demo 🔥 v2.png', res);
    const body = await done;
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-disposition'], 'attachment; filename="Ultra-Demo-v2.png"');
    assert.deepEqual(body, imgBytes);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
