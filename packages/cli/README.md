# Mediarulez CLI

**Mediarulez CLI** (`mediarulez` / `mr`) lets you download 4K video, lossless or MP3 audio, and high-resolution images directly from your terminal.

## Installation

```bash
npm install -g @mediarulez/cli
```

Or run directly in this workspace:

```bash
npm run cli -- --help
```

## Commands

- `mediarulez init` — Initialize `.mediarulez/config.json` defaults
- `mediarulez download <url>` — Auto-detect and download video, audio, or image media
- `mediarulez video <url>` — Download video (`mp4`, `webm`, `mkv`)
- `mediarulez audio <url>` — Extract audio (`flac`, `mp3`, `wav`, `m4a`)
- `mediarulez image <url>` — Save high-resolution images (`png`, `jpg`, `webp`, `avif`)
- `mediarulez inspect <url>` — Preview available stream formats and sizes
- `mediarulez config list | get | set | reset` — Manage default output folder and preferred formats
- `mediarulez doctor` — Verify Node.js runtime and downloader readiness

Pass `--json` to any command for structured output.
