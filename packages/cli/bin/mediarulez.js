#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { executeCommand, loadConfig } from '../src/commands.js';
import { download, inspect, FORMATS } from '../src/engine.js';

const argv = process.argv.slice(2);
const [cmd, ...rest] = argv;

const json = rest.includes('--json');
const hasUrl = rest.some((a) => /^https?:\/\//i.test(a));
const urlOf = () => rest.find((a) => /^https?:\/\//i.test(a));

function takeOpt(long, short) {
  const i = rest.findIndex((a) => a === long || a === short);
  if (i < 0) return undefined;
  const value = rest[i + 1];
  rest.splice(i, value === undefined ? 1 : 2);
  return value;
}

if (cmd === 'inspect' && hasUrl) {
  try {
    const streams = await inspect(urlOf());
    if (json) console.log(JSON.stringify({ streams }, null, 2));
    else console.table(streams);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
  process.exit();
}

if (['download', 'video', 'audio', 'image'].includes(cmd) && hasUrl) {
  const config = loadConfig();
  const wanted = takeOpt('--format', '-f');
  const quality = takeOpt('--quality', '-q');
  const out = takeOpt('--output', '-o') ?? config.outputDir;
  const url = urlOf();
  const pathExt = new URL(url).pathname.split('.').pop()?.toLowerCase().replace('jpeg', 'jpg');
  let category = cmd !== 'download' ? cmd : undefined;
  if (!category) {
    category = Object.keys(FORMATS).find((k) => FORMATS[k].includes(wanted?.toLowerCase() ?? pathExt));
    if (!category) category = cmd === 'download' ? 'video' : cmd;
  }
  const format = (wanted ?? config[`${category}Format`] ?? (cmd === 'download' && FORMATS[category].includes(pathExt) ? pathExt : FORMATS[category][0]))?.toLowerCase();
  const outDir = path.resolve(out);
  const tmpDir = path.join(outDir, `.mediarulez-tmp-${Date.now()}`);
  try {
    const downloaded = await download(
      { url, category, format, quality: quality ?? (category === 'video' ? config.videoQuality : '') },
      tmpDir,
      { onProgress: (p) => process.stderr.write(`\r${p.toFixed(0)}% `) },
    );
    fs.mkdirSync(outDir, { recursive: true });
    let dest = path.join(outDir, path.basename(downloaded));
    for (let n = 1; fs.existsSync(dest); n++) {
      const ext = path.extname(dest);
      dest = path.join(outDir, `${path.basename(downloaded, ext)}-${n}${ext}`);
    }
    fs.renameSync(downloaded, dest);
    if (!json) process.stderr.write('\n');
    console.log(json ? JSON.stringify({ file: dest, category, format }) : `Saved: ${dest}`);
  } catch (e) {
    console.error(`\n${e.message}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  process.exit();
}

const result = executeCommand(argv);
if (result.output) {
  const stream = result.exitCode === 0 ? process.stdout : process.stderr;
  stream.write(result.output + '\n');
}
process.exitCode = result.exitCode;
