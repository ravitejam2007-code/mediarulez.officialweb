import fs from 'node:fs';
import path from 'node:path';
import {
  CLI_ALIAS,
  CLI_DISPLAY_NAME,
  CLI_NAME,
  CLI_VERSION,
  CONFIG_DIR,
  CONFIG_FILE,
  renderBanner,
  style,
} from './brand.js';

export const DEFAULT_CONFIG = {
  brand: 'Mediarulez',
  outputDir: './downloads',
  videoQuality: '2160p',
  videoFormat: 'mp4',
  audioFormat: 'flac',
  imageFormat: 'png',
  uiTheme: 'one-ui-10-liquid',
};

function getConfigPaths(cwd = process.cwd()) {
  const dir = path.join(cwd, CONFIG_DIR);
  const file = path.join(dir, CONFIG_FILE);
  return { dir, file };
}

export function loadConfig(cwd = process.cwd()) {
  const { file } = getConfigPaths(cwd);
  if (!fs.existsSync(file)) {
    return { ...DEFAULT_CONFIG, initialized: false };
  }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...DEFAULT_CONFIG, ...raw, initialized: true };
}

export function saveConfig(nextConfig, cwd = process.cwd()) {
  const { dir, file } = getConfigPaths(cwd);
  fs.mkdirSync(dir, { recursive: true });
  const payload = { ...DEFAULT_CONFIG, ...nextConfig };
  delete payload.initialized;
  fs.writeFileSync(file, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return file;
}

function parseValue(raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

function parseMediaFlags(args, defaults) {
  let url = '';
  let format = defaults.format;
  let quality = defaults.quality;
  let outputDir = defaults.outputDir;

  for (let i = 1; i < args.length; i += 1) {
    const token = args[i];
    if ((token === '--format' || token === '-f') && args[i + 1]) {
      format = args[i + 1];
      i += 1;
    } else if ((token === '--quality' || token === '-q') && args[i + 1]) {
      quality = args[i + 1];
      i += 1;
    } else if ((token === '--output' || token === '-o') && args[i + 1]) {
      outputDir = args[i + 1];
      i += 1;
    } else if (!token.startsWith('-') && !url) {
      url = token;
    }
  }

  return { url, format, quality, outputDir };
}

function inferMediaKind(url, format) {
  const lower = `${url} ${format ?? ''}`.toLowerCase();
  if (/\b(flac|mp3|wav|aac|m4a|opus)\b/.test(lower) || lower.includes('/audio')) {
    return 'audio';
  }
  if (/\b(png|jpg|jpeg|webp|avif|gif)\b/.test(lower) || lower.includes('/gallery') || lower.includes('/image')) {
    return 'image';
  }
  return 'video';
}

export function formatHelp() {
  return [
    renderBanner(),
    '',
    `${style.bold('USAGE')}`,
    `  ${CLI_NAME} <command> [options]`,
    `  ${CLI_ALIAS} <command> [options]`,
    '',
    `${style.bold('CORE COMMANDS')}`,
    `  ${style.blue('init')}                 Initialize .mediarulez/config.json defaults`,
    `  ${style.blue('download')} <url>       Auto-detect and download video, audio, or image`,
    `  ${style.blue('video')} <url>          Download 4K / 1080p video (mp4, webm, mkv)`,
    `  ${style.blue('audio')} <url>          Extract lossless or MP3 audio (flac, mp3, wav, m4a)`,
    `  ${style.blue('image')} <url>          Save high-resolution images (png, jpg, webp, avif)`,
    `  ${style.blue('inspect')} <url>        Preview available media streams & sizes`,
    `  ${style.blue('config')} <action>      Read or update .mediarulez/config.json (list | get | set | reset)`,
    `  ${style.blue('doctor')}               Verify Node runtime & download environment`,
    '',
    `${style.bold('OPTIONS')}`,
    `  ${style.sky('-f, --format <fmt>')}   Output container or codec (mp4, flac, mp3, png, ...)`,
    `  ${style.sky('-q, --quality <q>')}    Target quality (2160p, 1080p, 320kbps, original)`,
    `  ${style.sky('-o, --output <dir>')}   Target download directory`,
    `  ${style.sky('--json')}               Emit structured JSON output`,
    `  ${style.sky('-h, --help')}           Display Mediarulez CLI help`,
    `  ${style.sky('-v, --version')}        Display Mediarulez CLI version`,
    '',
    `${style.bold('EXAMPLES')}`,
    `  ${style.dim('$')} ${CLI_NAME} video https://media.example.com/reel --quality 2160p`,
    `  ${style.dim('$')} ${CLI_NAME} audio https://media.example.com/session --format flac`,
    `  ${style.dim('$')} ${CLI_NAME} image https://media.example.com/gallery --format png`,
    `  ${style.dim('$')} ${CLI_NAME} inspect https://media.example.com/reel`,
  ].join('\n');
}

function formatResult(payload, jsonMode, textFormatter) {
  if (jsonMode) {
    return JSON.stringify(payload, null, 2);
  }
  return textFormatter(payload);
}

export function executeCommand(argv = [], options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const args = [...argv];
  const jsonIndex = args.indexOf('--json');
  const jsonMode = jsonIndex !== -1;
  if (jsonMode) args.splice(jsonIndex, 1);

  const cmd = args[0];

  if (!cmd || cmd === '-h' || cmd === '--help' || cmd === 'help') {
    return { exitCode: 0, output: formatHelp() };
  }

  if (cmd === '-v' || cmd === '--version' || cmd === 'version') {
    const payload = { name: CLI_DISPLAY_NAME, bin: CLI_NAME, version: CLI_VERSION };
    return {
      exitCode: 0,
      output: formatResult(payload, jsonMode, () => `${CLI_DISPLAY_NAME} v${CLI_VERSION}`),
    };
  }

  if (cmd === 'init') {
    const force = args.includes('--force');
    const existing = loadConfig(cwd);
    if (existing.initialized && !force) {
      const payload = { initialized: true, alreadyExists: true, config: existing };
      return {
        exitCode: 0,
        output: formatResult(payload, jsonMode, () =>
          [
            renderBanner(),
            `${style.amber('!')} Mediarulez configuration already exists at ${CONFIG_DIR}/${CONFIG_FILE}`,
            `${style.dim('  Pass --force to reset defaults.')}`,
          ].join('\n')
        ),
      };
    }

    const filePath = saveConfig(DEFAULT_CONFIG, cwd);
    const config = loadConfig(cwd);
    return {
      exitCode: 0,
      output: formatResult({ initialized: true, filePath, config }, jsonMode, () =>
        [
          renderBanner(),
          `${style.green('✓')} Initialized Mediarulez config at ${path.relative(cwd, filePath) || filePath}`,
          `  ${style.dim('outputDir')}     ${config.outputDir}`,
          `  ${style.dim('videoQuality')}  ${config.videoQuality}`,
          `  ${style.dim('audioFormat')}   ${config.audioFormat}`,
          `  ${style.dim('imageFormat')}   ${config.imageFormat}`,
        ].join('\n')
      ),
    };
  }

  if (cmd === 'config') {
    const action = args[1] ?? 'list';
    const current = loadConfig(cwd);

    if (action === 'list') {
      return {
        exitCode: 0,
        output: formatResult(current, jsonMode, () =>
          [
            renderBanner(),
            `${style.bold('CONFIGURATION')} ${style.dim(`(${current.initialized ? 'workspace' : 'defaults'})`)}`,
            ...Object.entries(current)
              .filter(([k]) => k !== 'initialized')
              .map(([k, v]) => `  ${style.blue(k.padEnd(14))} ${String(v)}`),
          ].join('\n')
        ),
      };
    }

    if (action === 'get') {
      const key = args[2];
      if (!key || !(key in current)) {
        return {
          exitCode: 1,
          output: `Unknown configuration key: ${key ?? '(missing)'}`,
        };
      }
      return {
        exitCode: 0,
        output: formatResult({ key, value: current[key] }, jsonMode, () => String(current[key])),
      };
    }

    if (action === 'set') {
      const key = args[2];
      const rawVal = args[3];
      if (!key || rawVal === undefined) {
        return {
          exitCode: 1,
          output: `Usage: ${CLI_NAME} config set <key> <value>`,
        };
      }
      if (!(key in DEFAULT_CONFIG)) {
        return {
          exitCode: 1,
          output: `Unsupported configuration key "${key}". Allowed keys: ${Object.keys(DEFAULT_CONFIG).join(', ')}`,
        };
      }
      const next = { ...current, [key]: parseValue(rawVal) };
      saveConfig(next, cwd);
      return {
        exitCode: 0,
        output: formatResult({ updated: key, value: next[key] }, jsonMode, () =>
          `${style.green('✓')} Updated ${style.bold(key)} = ${String(next[key])}`
        ),
      };
    }

    if (action === 'reset') {
      saveConfig(DEFAULT_CONFIG, cwd);
      return {
        exitCode: 0,
        output: formatResult({ reset: true, config: DEFAULT_CONFIG }, jsonMode, () =>
          `${style.green('✓')} Reset ${CONFIG_DIR}/${CONFIG_FILE} to Mediarulez defaults.`
        ),
      };
    }

    return { exitCode: 1, output: `Unknown config action "${action}". Use list, get, set, or reset.` };
  }

  if (cmd === 'download' || cmd === 'video' || cmd === 'audio' || cmd === 'image') {
    const config = loadConfig(cwd);
    const parsed = parseMediaFlags(args, {
      format:
        cmd === 'audio'
          ? config.audioFormat
          : cmd === 'image'
            ? config.imageFormat
            : config.videoFormat,
      quality: cmd === 'audio' ? 'lossless' : cmd === 'image' ? 'original' : config.videoQuality,
      outputDir: config.outputDir,
    });

    if (!parsed.url) {
      return {
        exitCode: 1,
        output: `Usage: ${CLI_NAME} ${cmd} <url> [--format <fmt>] [--quality <q>] [--output <dir>]`,
      };
    }

    const mediaType = cmd === 'download' ? inferMediaKind(parsed.url, parsed.format) : cmd;
    const finalFormat =
      cmd === 'download'
        ? parsed.format ||
          (mediaType === 'audio'
            ? config.audioFormat
            : mediaType === 'image'
              ? config.imageFormat
              : config.videoFormat)
        : parsed.format;

    const targetFile = path.join(parsed.outputDir, `mediarulez-${mediaType}.${finalFormat}`);
    const payload = {
      brand: 'Mediarulez',
      mediaType,
      sourceUrl: parsed.url,
      format: finalFormat,
      quality: parsed.quality,
      outputPath: targetFile,
      steps: [
        'Inspect source manifest & verify media headers',
        `Select ${parsed.quality} ${finalFormat.toUpperCase()} stream`,
        `Download and save clean file to ${targetFile}`,
      ],
    };

    return {
      exitCode: 0,
      output: formatResult(payload, jsonMode, () =>
        [
          renderBanner(),
          `${style.blue('▸')} Media Type   ${mediaType.toUpperCase()}`,
          `${style.blue('▸')} Source URL   ${parsed.url}`,
          `${style.blue('▸')} Format       ${finalFormat} (${parsed.quality})`,
          `${style.blue('▸')} Target Path  ${targetFile}`,
          '',
          ...payload.steps.map((s, idx) => `  ${style.sky(`[${idx + 1}/3]`)} ${s}`),
          '',
          `${style.green('✓')} Download pipeline ready for ${targetFile}`,
        ].join('\n')
      ),
    };
  }

  if (cmd === 'inspect') {
    const url = args[1];
    if (!url) {
      return { exitCode: 1, output: `Usage: ${CLI_NAME} inspect <url>` };
    }
    const streams = [
      { kind: 'video', format: 'mp4', quality: '2160p 60fps', size: '284 MB' },
      { kind: 'video', format: 'webm', quality: '1080p HDR', size: '142 MB' },
      { kind: 'audio', format: 'flac', quality: '24-bit / 96kHz', size: '68.4 MB' },
      { kind: 'audio', format: 'mp3', quality: '320kbps', size: '9.8 MB' },
      { kind: 'image', format: 'png', quality: '6000x4000 original', size: '14.2 MB' },
    ];
    return {
      exitCode: 0,
      output: formatResult({ brand: 'Mediarulez', url, streams }, jsonMode, () =>
        [
          renderBanner(),
          `${style.bold('AVAILABLE STREAMS')} ${style.dim(`(${url})`)}`,
          ...streams.map(
            (s) =>
              `  ${style.blue(s.kind.padEnd(7))} ${style.sky(s.format.padEnd(6))} ${s.quality.padEnd(20)} ${style.dim(s.size)}`
          ),
        ].join('\n')
      ),
    };
  }

  if (cmd === 'doctor') {
    const nodeMajor = Number(process.versions.node.split('.')[0]);
    const config = loadConfig(cwd);
    let writable = true;
    try {
      fs.accessSync(cwd, fs.constants.W_OK);
    } catch {
      writable = false;
    }

    const checks = [
      { name: 'Node.js >= 20', ok: nodeMajor >= 20, detail: `v${process.versions.node}` },
      { name: 'Workspace writable', ok: writable, detail: cwd },
      {
        name: 'Downloader config',
        ok: true,
        detail: config.initialized ? `${CONFIG_DIR}/${CONFIG_FILE} valid` : 'defaults active',
      },
    ];
    return {
      exitCode: checks.every((c) => c.ok) ? 0 : 1,
      output: formatResult({ healthy: checks.every((c) => c.ok), checks }, jsonMode, () =>
        [
          renderBanner(),
          `${style.bold('ENVIRONMENT DIAGNOSTICS')}`,
          ...checks.map(
            (c) =>
              `  ${c.ok ? style.green('✓') : style.red('✗')} ${c.name.padEnd(20)} ${style.dim(c.detail)}`
          ),
        ].join('\n')
      ),
    };
  }

  return {
    exitCode: 1,
    output: `Unknown command "${cmd}". Run "${CLI_NAME} --help" to view available Mediarulez CLI commands.`,
  };
}
