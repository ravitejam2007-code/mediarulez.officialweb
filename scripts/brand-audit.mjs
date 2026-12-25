import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.vite']);
const FORBIDDEN_PATTERNS = [
  /google\s+antigravity/gi,
  /\bantigravity\b/gi,
];

const findings = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
      continue;
    }

    const relPath = path.relative(ROOT, fullPath);
    if (relPath === path.join('scripts', 'brand-audit.mjs')) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (!['.ts', '.tsx', '.js', '.mjs', '.jsx', '.json', '.md', '.html', '.css', '.svg'].includes(ext)) {
      continue;
    }

    const content = fs.readFileSync(fullPath, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const pattern of FORBIDDEN_PATTERNS) {
        pattern.lastIndex = 0;
        if (pattern.test(line)) {
          findings.push({ file: relPath, line: idx + 1, text: line.trim() });
        }
      }
    });
  }
}

walk(ROOT);

if (findings.length > 0) {
  console.error(`Brand audit failed: found ${findings.length} legacy reference(s):`);
  for (const f of findings) {
    console.error(`  ${f.file}:${f.line} -> ${f.text}`);
  }
  process.exit(1);
}

console.log('Mediarulez Brand Audit passed: 0 unintended legacy branding references found.');
