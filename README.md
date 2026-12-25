# Mediarulez

**Mediarulez** is a fast, modern media downloader for **Video, Images, and Audio**, built across **Website** and **CLI**.

## Workspace Structure

- [`apps/web`](apps/web) — Official Mediarulez landing page and interactive Web Downloader built with React, Vite, Tailwind CSS v4, and Framer Motion (Samsung One UI 10 aesthetic + compact transparent liquid blur glass navigation + smooth scroll animations).
- [`packages/cli`](packages/cli) — Mediarulez CLI (`mediarulez` / `mr`) for downloading video, audio, and image media, inspecting formats, and configuring `.mediarulez/config.json`.
- [`docs/BRAND_GUIDELINES.md`](docs/BRAND_GUIDELINES.md) — Brand identity and One UI 10 visual tokens.
- [`scripts/brand-audit.mjs`](scripts/brand-audit.mjs) — Automated brand audit verifying zero unintended legacy branding references.

## Quick Start

```bash
# Install dependencies
npm install

# Start the Mediarulez Website dev server
npm run dev

# Build production website bundle
npm run build

# Run Mediarulez CLI
npm run cli -- --help

# Run CLI unit tests and brand audit
npm test
```
