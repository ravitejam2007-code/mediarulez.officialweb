import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { executeCommand } from '../src/commands.js';

test('help command displays Mediarulez CLI media downloader commands', () => {
  const res = executeCommand(['--help']);
  assert.equal(res.exitCode, 0);
  assert.match(res.output, /Mediarulez CLI/);
  assert.match(res.output, /video <url>/);
  assert.match(res.output, /audio <url>/);
  assert.match(res.output, /image <url>/);
});

test('version command outputs Mediarulez CLI v1.0.0', () => {
  const res = executeCommand(['--version']);
  assert.equal(res.exitCode, 0);
  assert.equal(res.output, 'Mediarulez CLI v1.0.0');
});

test('init and config set/get/reset persist .mediarulez/config.json', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mediarulez-cli-test-'));
  try {
    const initRes = executeCommand(['init', '--json'], { cwd: tmpDir });
    assert.equal(initRes.exitCode, 0);
    const initJson = JSON.parse(initRes.output);
    assert.equal(initJson.initialized, true);
    assert.equal(initJson.config.brand, 'Mediarulez');
    assert.equal(initJson.config.audioFormat, 'flac');

    const setRes = executeCommand(['config', 'set', 'audioFormat', 'mp3', '--json'], {
      cwd: tmpDir,
    });
    assert.equal(setRes.exitCode, 0);

    const getRes = executeCommand(['config', 'get', 'audioFormat'], { cwd: tmpDir });
    assert.equal(getRes.exitCode, 0);
    assert.equal(getRes.output, 'mp3');

    const resetRes = executeCommand(['config', 'reset', '--json'], { cwd: tmpDir });
    assert.equal(resetRes.exitCode, 0);
    const afterReset = executeCommand(['config', 'get', 'audioFormat'], { cwd: tmpDir });
    assert.equal(afterReset.output, 'flac');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('video, audio, image, and download commands prepare structured media plans', () => {
  const videoRes = executeCommand([
    'video',
    'https://media.example.com/reel',
    '--quality',
    '2160p',
    '--json',
  ]);
  assert.equal(videoRes.exitCode, 0);
  const videoJson = JSON.parse(videoRes.output);
  assert.equal(videoJson.mediaType, 'video');
  assert.equal(videoJson.quality, '2160p');

  const audioRes = executeCommand([
    'audio',
    'https://media.example.com/session',
    '--format',
    'mp3',
    '--json',
  ]);
  assert.equal(audioRes.exitCode, 0);
  assert.equal(JSON.parse(audioRes.output).format, 'mp3');

  const imageRes = executeCommand(['image', 'https://media.example.com/gallery', '--json']);
  assert.equal(imageRes.exitCode, 0);
  assert.equal(JSON.parse(imageRes.output).mediaType, 'image');

  const autoRes = executeCommand(['download', 'https://media.example.com/audio/track.flac', '--json']);
  assert.equal(autoRes.exitCode, 0);
  assert.equal(JSON.parse(autoRes.output).mediaType, 'audio');
});

test('inspect and doctor commands return valid output', () => {
  const inspectRes = executeCommand(['inspect', 'https://media.example.com/reel', '--json']);
  assert.equal(inspectRes.exitCode, 0);
  assert.equal(JSON.parse(inspectRes.output).streams.length, 5);

  const doctorRes = executeCommand(['doctor', '--json']);
  assert.equal(doctorRes.exitCode, 0);
  assert.equal(JSON.parse(doctorRes.output).healthy, true);
});

test('unknown command exits with code 1', () => {
  const res = executeCommand(['nonexistent-command']);
  assert.equal(res.exitCode, 1);
  assert.match(res.output, /Unknown command/);
  assert.match(res.output, /mediarulez --help/);
});
