# Mediarulez

**Mediarulez** is a cleanly decoupled media downloader ecosystem for publicly accessible, non-DRM **Video, Audio, and Images** across a React/Vite web frontend (`apps/web`), a FastAPI + Redis + ARQ backend (`apps/api`), and the Mediarulez CLI (`packages/cli`).

## Monorepo Directory Structure

```text
Mediarulez/
├── .github/workflows/
│   └── update-extractors.yml # Weekly automated yt-dlp & gallery-dl upgrade check
├── apps/
│   ├── web/                    # React 19 + Vite 6 + Tailwind v4 + Framer Motion UI
│   │   ├── Dockerfile          # Nginx production container proxying /api -> api:8000
│   │   ├── nginx.conf
│   │   └── src/
│   │       ├── components/FormatPicker.tsx
│   │       ├── lib/api.ts      # Typed REST client (inspect, direct stream, job polling)
│   │       └── pages/          # Downloader Studio, Terms, DMCA pages
│   └── api/                    # Standalone FastAPI + ARQ + FFmpeg service
│       ├── Dockerfile          # Python 3.12 + system FFmpeg container
│       ├── main.py             # /api/health, /api/inspect, /api/download, /api/jobs/*
│       ├── worker.py           # ARQ background worker + 15-min cleanup & updater crons
│       ├── extractor.py        # yt-dlp + gallery-dl + direct HTTP media engines
│       ├── jobs.py             # Redis/ARQ job state + one-time download tokens
│       ├── ratelimit.py        # Per-IP Redis sliding-window rate limiter
│       ├── blocklist.py        # Domain/URL DMCA takedown blocklist check (HTTP 451)
│       ├── security.py         # URL scheme + DNS SSRF guard + filename sanitizer
│       ├── updater.py          # Automated yt-dlp & gallery-dl updater script
│       └── tests/test_api.py
├── packages/
│   └── cli/                    # Mediarulez CLI (`mediarulez` / `mr`)
├── docker-compose.yml          # Full stack: web, api, worker, redis
└── package.json
```

## Run with Docker Compose (Recommended Production Stack)

```bash
cp .env.example .env
docker compose up --build
```
- Web UI: `http://localhost:3000` (with `/downloader/`, `/terms/`, `/dmca/`)
- FastAPI Docs / Health: `http://localhost:8000/api/health`

## Run the Node Backend with Docker

```bash
docker build -t mediarulez .
docker run -d --cap-add=NET_ADMIN -p 127.0.0.1:8787:8787 -e HOST=0.0.0.0 -e TRUST_PROXY=1 mediarulez
```

Binds to loopback only — put your reverse proxy in front of `127.0.0.1:8787`.
`--cap-add=NET_ADMIN` lets the entrypoint drop egress traffic to private
address ranges, so a public URL cannot redirect yt-dlp/ffmpeg to internal
services or cloud-metadata endpoints (`169.254.169.254`).

## Run Locally Without Docker

### Windows (Node backend, recommended)

```powershell
winget install yt-dlp.yt-dlp
winget install Gyan.FFmpeg
npm install
npm run dev        # Node API on :8787 + Vite on :5173
```

### 1. Install Dependencies (legacy Python backend)
```bash
npm install
uv venv apps/api/.venv --python 3.12
uv pip install --python apps/api/.venv/Scripts/python.exe -r apps/api/requirements.txt
# (macOS/Linux: apps/api/.venv/bin/python)
```

### 2. Configure `.env` (optional locally)
- Copy `.env.example`, `apps/api/.env.example` -> `apps/api/.env`, and `apps/web/.env.example` -> `apps/web/.env`.
- Local defaults enable `ALLOW_MEMORY_FALLBACK=true` when no local Redis server is running; start Redis + `npm run dev:worker` (or `docker compose up redis`) for multi-process ARQ execution.

### 3. Start Servers
```bash
# Run FastAPI + Vite dev proxy together
npm run dev

# Or separately
npm run dev:api
npm run dev:worker
npm run dev:web
```

### 4. Keep Extractors Up to Date & Verify
```bash
npm run update:extractors
npm run build
npm test
```
