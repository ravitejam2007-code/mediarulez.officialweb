# Mediarulez Brand & Design Guidelines

## 1. Brand Identity
- **Product Name:** Mediarulez
- **Positioning:** Modern, fast, reliable media downloader for **Video, Images, and Audio** across **Website** and **CLI**.
- **Language:** English-only unified experience.
- **CLI Display Name:** `Mediarulez CLI` (`mediarulez` / `mr`)

## 2. Visual System (Samsung One UI 10 + Mediarulez Palette)
- **Preserved Color Tokens:**
  - Canvas Ice Blue: `#F4F8FF`
  - Hero Sky Gradient: `#DCEBFF` → `#EEF5FF` → `#FFFFFF` → `#D2E5FF`
  - Primary Ink / Obsidian CTA: `#0B0F19`
  - Muted Slate: `#475467`
  - Sapphire Primary: `#1A6DFF`
  - Sky Glow Accent: `#78A9FF`
- **One UI 10 Shape & Glass Language:**
  - Continuous squircle cards (`28px`–`36px` radius) and capsule pill controls (`9999px`).
  - Compact transparent liquid blur glass navigation bar (`backdrop-filter: blur(28px) saturate(210%)`) with specular rim highlights and clean centered `Website` & `CLI` navigation.
  - Spring-physics scroll reveals (`cubic-bezier(0.22, 1, 0.36, 1)`) and smooth scroll-linked depth motion.

## 3. Ecosystem Deliverables
1. **Mediarulez Website** (`apps/web`) — Interactive Web Media Downloader studio (Video, Audio, Images), format capabilities, and interactive CLI playground.
2. **Mediarulez CLI** (`packages/cli`) — Zero-dependency Node.js CLI for downloading video, audio, and images, inspecting formats, managing `.mediarulez/config.json`, and running diagnostics.
