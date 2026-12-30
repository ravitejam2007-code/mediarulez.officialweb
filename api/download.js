import { proxyMediaDownload } from './_mediaEngine.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  try {
    const parsed = new URL(req.url, 'http://localhost');
    const targetUrl = parsed.searchParams.get('url') || '';
    const filename = parsed.searchParams.get('filename') || 'mediarulez-media';
    const inline = parsed.searchParams.get('preview') === '1';
    const source = parsed.searchParams.get('source') || '';
    const formatId = parsed.searchParams.get('formatId') || '';
    const ext = parsed.searchParams.get('ext') || '';
    const kind = parsed.searchParams.get('kind') || '';
    const ytClient = parsed.searchParams.get('client') || '';
    await proxyMediaDownload(targetUrl, filename, res, { inline, source, formatId, ext, kind, ytClient });
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = err && typeof err === 'object' && typeof err.statusCode === 'number' ? err.statusCode : 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Download failed' }));
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
