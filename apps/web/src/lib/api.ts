export type MediaCategory = 'video' | 'audio' | 'image' | 'more';

export interface ApiHealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  queue_mode: string;
  ffmpeg_available: boolean;
  ffprobe_available: boolean;
  ffmpeg_path: string | null;
  yt_dlp_available: boolean;
  gallery_dl_available: boolean;
  extractor_versions?: Record<string, string>;
  max_duration_seconds: number;
  max_file_size_mb: number;
  temp_ttl_seconds: number;
  warnings: string[];
}

export interface ExtractedMediaItem {
  id: string;
  kind: 'video' | 'audio' | 'image';
  title: string;
  ext: string;
  quality: string;
  size_bytes: number | null;
  size_label: string;
  filename: string;
  format_id: string;
  extractor: string;
  mode: 'direct' | 'job';
  requires_ffmpeg: boolean;
  item_index: number | null;
}

export interface InspectResponse {
  platform: string;
  title: string;
  author: string;
  thumbnail_url: string | null;
  source_url: string;
  extractor: string;
  duration_seconds: number | null;
  duration_label: string | null;
  is_playlist_or_carousel: boolean;
  ffmpeg_available: boolean;
  items: ExtractedMediaItem[];
}

export interface JobStatusResponse {
  job_id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  stage: string;
  filename: string | null;
  media_type: string | null;
  ext: string | null;
  size_bytes: number | null;
  extractor: string | null;
  download_url: string | null;
  downloaded: boolean;
  expires_at: number | null;
  error: { code: string; detail: string } | null;
}

export interface DownloadedBlobResult {
  blob: Blob;
  filename: string;
  ext: string;
  extractor: string;
  sizeBytes: number;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly detail: string;
  readonly status: number;

  constructor(code: string, detail: string, status: number) {
    super(detail);
    this.name = 'ApiClientError';
    this.code = code;
    this.detail = detail;
    this.status = status;
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalizedPath}`;
}

export function normalizeMediaUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const embedded = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (embedded && !/^https?:\/\//i.test(trimmed)) return embedded[0];
  if (
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) &&
    !/^\//.test(trimmed) &&
    /^[^\s/]+\.[a-zA-Z]{2,}/.test(trimmed)
  ) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function parseFilenameFromContentDisposition(
  disposition: string | null,
  fallbackName = 'mediarulez-media'
): string {
  if (!disposition) return fallbackName;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].replace(/^["']|["']$/g, ''));
    } catch {
      // fall back to basic filename param
    }
  }
  const plainMatch = disposition.match(/filename=["']?([^"';]+)["']?/i);
  return plainMatch?.[1]?.trim() || fallbackName;
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  const fallbackCode = `HTTP_${res.status}`;
  try {
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const payload = (await res.json()) as { code?: string; detail?: string; error?: string };
      return new ApiClientError(
        payload.code || fallbackCode,
        payload.detail || payload.error || `Request failed with HTTP ${res.status}.`,
        res.status
      );
    }
    const text = (await res.text()).slice(0, 200).trim();
    if (res.status >= 502) {
      return new ApiClientError(
        'BACKEND_UNREACHABLE',
        'Mediarulez API backend is not responding on port 8787. Run `npm run dev` and retry.',
        res.status
      );
    }
    return new ApiClientError(fallbackCode, text || `Server returned HTTP ${res.status}.`, res.status);
  } catch {
    return new ApiClientError(fallbackCode, `Server returned HTTP ${res.status}.`, res.status);
  }
}

async function responseToBlobResult(res: Response, fallbackName: string): Promise<DownloadedBlobResult> {
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new ApiClientError(
      'INVALID_MEDIA_STREAM',
      'API returned an unexpected webpage or JSON payload instead of a media stream.',
      502
    );
  }

  const blob = await res.blob();
  const headerName = res.headers.get('x-mediarulez-filename');
  const filename = parseFilenameFromContentDisposition(
    res.headers.get('content-disposition'),
    headerName || fallbackName
  );
  const extMatch = filename.match(/\.([a-z0-9]+)$/i);

  return {
    blob,
    filename,
    ext: (extMatch?.[1] || 'bin').toUpperCase(),
    extractor: res.headers.get('x-mediarulez-extractor') || 'api',
    sizeBytes: blob.size,
  };
}

export async function fetchApiHealth(signal?: AbortSignal): Promise<ApiHealthResponse> {
  let res: Response;
  try {
    res = await fetch(buildApiUrl('/api/health'), { signal });
  } catch {
    throw new ApiClientError(
      'BACKEND_UNREACHABLE',
      'Cannot reach Mediarulez API backend. Start `npm run dev:api` and refresh.',
      0
    );
  }
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as ApiHealthResponse;
}

export async function inspectMediaUrl(
  url: string,
  signal?: AbortSignal
): Promise<InspectResponse> {
  let res: Response;
  try {
    res = await fetch(buildApiUrl('/api/inspect'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal,
    });
  } catch {
    throw new ApiClientError(
      'BACKEND_UNREACHABLE',
      'Cannot reach Mediarulez API backend. Start `npm run dev:api` and retry.',
      0
    );
  }
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as InspectResponse;
}

export async function downloadMediaBlob(
  params: {
    url: string;
    category: MediaCategory;
    format: string;
    quality: string;
    format_id?: string | null;
    item_index?: number | null;
  },
  signal?: AbortSignal
): Promise<DownloadedBlobResult> {
  let res: Response;
  try {
    res = await fetch(buildApiUrl('/api/download'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: params.url,
        category: params.category,
        format: params.format,
        quality: params.quality,
        format_id: params.format_id ?? null,
        item_index: params.item_index ?? null,
      }),
      signal,
    });
  } catch {
    throw new ApiClientError(
      'BACKEND_UNREACHABLE',
      'Cannot reach Mediarulez API backend. Start `npm run dev:api` and retry.',
      0
    );
  }

  return responseToBlobResult(res, 'mediarulez-download');
}

export async function createDownloadJob(
  params: {
    url: string;
    category: MediaCategory;
    format: string;
    quality: string;
    format_id?: string | null;
    item_index?: number | null;
  },
  signal?: AbortSignal
): Promise<JobStatusResponse> {
  let res: Response;
  try {
    res = await fetch(buildApiUrl('/api/jobs'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: params.url,
        category: params.category,
        format: params.format,
        quality: params.quality,
        format_id: params.format_id ?? null,
        item_index: params.item_index ?? null,
      }),
      signal,
    });
  } catch {
    throw new ApiClientError(
      'BACKEND_UNREACHABLE',
      'Cannot reach Mediarulez API backend. Start `npm run dev:api` and retry.',
      0
    );
  }
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as JobStatusResponse;
}

export async function fetchJobStatus(
  jobId: string,
  signal?: AbortSignal
): Promise<JobStatusResponse> {
  let res: Response;
  try {
    res = await fetch(buildApiUrl(`/api/jobs/${encodeURIComponent(jobId)}`), { signal });
  } catch {
    throw new ApiClientError(
      'BACKEND_UNREACHABLE',
      'Lost connection while polling job progress.',
      0
    );
  }
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as JobStatusResponse;
}

export async function fetchOneTimeJobBlob(
  downloadUrl: string,
  fallbackFilename: string,
  signal?: AbortSignal
): Promise<DownloadedBlobResult> {
  let res: Response;
  try {
    res = await fetch(buildApiUrl(downloadUrl), { signal });
  } catch {
    throw new ApiClientError(
      'BACKEND_UNREACHABLE',
      'Failed retrieving completed download from API.',
      0
    );
  }
  return responseToBlobResult(res, fallbackFilename);
}
