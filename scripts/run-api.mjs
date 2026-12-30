import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const API_VENV_PY =
  process.platform === 'win32'
    ? path.join(ROOT, 'apps', 'api', '.venv', 'Scripts', 'python.exe')
    : path.join(ROOT, 'apps', 'api', '.venv', 'bin', 'python');

function resolvePythonBin() {
  if (fs.existsSync(API_VENV_PY)) return API_VENV_PY;
  return process.platform === 'win32' ? 'python' : 'python3';
}

const mode = process.argv[2] || 'dev';
const pythonBin = resolvePythonBin();

function spawnNodeServer() {
  return spawn(process.execPath, [path.join(ROOT, 'apps', 'server', 'server.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, PORT: process.env.PORT || '8787', HOST: process.env.HOST || '127.0.0.1' },
  });
}

if (mode === 'test') {
  // Legacy Python backend tests (apps/api) still pass; kept for reference.
  const child = spawn(pythonBin, ['-m', 'pytest', 'apps/api/tests', '-v'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  child.on('exit', (code) => process.exit(code ?? 1));
} else if (mode === 'worker' || mode === 'update') {
  // Legacy Python worker/updater modes, retained unchanged.
  const args = mode === 'worker' ? ['-m', 'arq', 'apps.api.worker.WorkerSettings'] : ['-m', 'apps.api.updater', ...process.argv.slice(3)];
  const child = spawn(pythonBin, args, { cwd: ROOT, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (mode === 'dev') {
  const child = spawnNodeServer();
  child.on('exit', (code) => process.exit(code ?? 0));
} else if (mode === 'both') {
  const apiChild = spawnNodeServer();

  const viteEntry = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const viteAlt = path.join(ROOT, 'apps', 'web', 'node_modules', 'vite', 'bin', 'vite.js');
  const viteBin = fs.existsSync(viteAlt) ? viteAlt : viteEntry;

  const webChild = spawn(process.execPath, [viteBin], {
    cwd: path.join(ROOT, 'apps', 'web'),
    stdio: 'inherit',
  });

  const shutdown = (signal) => {
    apiChild.kill(signal);
    webChild.kill(signal);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  let exiting = false;
  const onChildExit = (code) => {
    if (exiting) return;
    exiting = true;
    shutdown('SIGTERM');
    process.exit(code ?? 0);
  };
  apiChild.on('exit', onChildExit);
  webChild.on('exit', onChildExit);
} else {
  console.error(`Unknown mode '${mode}'. Use: dev | worker | test | update | both`);
  process.exit(1);
}
