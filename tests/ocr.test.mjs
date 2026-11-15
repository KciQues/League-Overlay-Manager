import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';
import { SpectatorOcrReader } from '../spectator-ocr.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// 1. Unit tests for SpectatorOcrReader glitch filter, staleness, and onUpdate push
const updates = [];
const reader = new SpectatorOcrReader(undefined, (g) => updates.push(g));
const t0 = 1_000_000;

assert.equal(reader.feedReading({ blueGold: 83300, redGold: 87700 }, t0), true);
assert.equal(reader.feedReading({ blueGold: 83300, redGold: 87700 }, t0 + 200), true); // unchanged shouldn't re-notify
assert.equal(updates.length, 1);
assert.deepEqual(reader.getFreshGold(t0 + 1000), { blueGold: 83300, redGold: 87700 });

// Single-frame OCR glitch jump (> 12000) should be held back
assert.equal(reader.feedReading({ blueGold: 3300, redGold: 87700 }, t0 + 1200), false);
assert.deepEqual(reader.getFreshGold(t0 + 1200), { blueGold: 83300, redGold: 87700 });

// Two consecutive matching readings (e.g. replay seek) should be accepted
assert.equal(reader.feedReading({ blueGold: 25000, redGold: 26000 }, t0 + 2400), false);
assert.equal(reader.feedReading({ blueGold: 25100, redGold: 26200 }, t0 + 3600), true);
assert.deepEqual(reader.getFreshGold(t0 + 3600), { blueGold: 25100, redGold: 26200 });

// Freeze last synced value indefinitely when screen sync stops, then resume when sync returns
assert.deepEqual(reader.getLastGold(), { blueGold: 25100, redGold: 26200 });
assert.deepEqual(reader.getFreshGold(t0 + 600_000), { blueGold: 25100, redGold: 26200 });
assert.equal(reader.feedReading({ blueGold: 42000, redGold: 43000 }, t0 + 600_000), true);
assert.deepEqual(reader.getLastGold(), { blueGold: 42000, redGold: 43000 });

// 2. Integration test on the attached spectator HUD screenshot (if present)
const sampleImg = 'C:/Users/Pichau/.gemini/antigravity/brain/0fbfe968-3043-496a-80fb-68aaff746b4f/.user_uploaded/media_1794770026794_551e8bab.png';
if (fs.existsSync(sampleImg)) {
  const out = execFileSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', path.join(rootDir, 'spectator-ocr.ps1'),
    '-TestImage', sampleImg,
  ], { encoding: 'utf-8' }).trim();

  const parsed = JSON.parse(out);
  assert.equal(parsed.blueGold, 83300);
  assert.equal(parsed.redGold, 87700);
  console.log('OCR tests OK', parsed);
} else {
  console.log('OCR unit tests OK (sample image skipped)');
}
