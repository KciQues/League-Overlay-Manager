// ============================================
// Spectator HUD OCR Reader
// Reads exact team total gold from the League of Legends
// Spectator top bar on Windows via PowerShell + Windows.Media.Ocr.
// ============================================

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JUMP_WINDOW_MS = 15000;
const MAX_SINGLE_TICK_JUMP = 12000;

export class SpectatorOcrReader {
  constructor(scriptPath = path.join(__dirname, 'spectator-ocr.ps1'), onUpdate = null) {
    this.scriptPath = scriptPath;
    this.onUpdate = onUpdate;
    this.proc = null;
    this.buffer = '';
    this.last = null;
    this.pending = null;
  }

  start() {
    if (this.proc || process.platform !== 'win32') return;

    this.proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', this.scriptPath],
      { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
    );

    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk.toString('utf-8');
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (typeof parsed.blueGold === 'number' && typeof parsed.redGold === 'number') {
            this.feedReading(parsed);
          }
        } catch {
          // Ignore non-JSON lines
        }
      }
    });

    this.proc.on('exit', () => {
      this.proc = null;
      this.buffer = '';
    });

    console.log('[SpectatorOCR] Started HUD reader');
  }

  stop() {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
      this.buffer = '';
      console.log('[SpectatorOCR] Stopped HUD reader');
    }
    this.last = null;
    this.pending = null;
  }

  /**
   * Filters single-frame OCR misreads while still allowing legitimate
   * replay seeks or game resets after two consecutive matching reads.
   */
  feedReading(reading, now = Date.now()) {
    const { blueGold, redGold } = reading;
    if (!Number.isFinite(blueGold) || !Number.isFinite(redGold) || blueGold <= 0 || redGold <= 0) {
      return false;
    }

    if (this.last && now - this.last.updatedAt < JUMP_WINDOW_MS) {
      const jumpBlue = Math.abs(blueGold - this.last.blueGold);
      const jumpRed = Math.abs(redGold - this.last.redGold);

      if (jumpBlue > MAX_SINGLE_TICK_JUMP || jumpRed > MAX_SINGLE_TICK_JUMP) {
        const matchesPending =
          this.pending &&
          Math.abs(blueGold - this.pending.blueGold) <= 3000 &&
          Math.abs(redGold - this.pending.redGold) <= 3000;

        if (!matchesPending) {
          this.pending = { blueGold, redGold };
          return false;
        }
      }
    }

    const changed = !this.last || this.last.blueGold !== blueGold || this.last.redGold !== redGold;
    this.pending = null;
    this.last = { blueGold, redGold, updatedAt: now };
    if (changed && typeof this.onUpdate === 'function') {
      this.onUpdate({ blueGold, redGold });
    }
    return true;
  }

  /**
   * Returns the last synced OCR gold values indefinitely (never expires to an estimate),
   * keeping the value frozen if screen capture stops until synchronization resumes.
   */
  getLastGold() {
    if (!this.last) return null;
    return { blueGold: this.last.blueGold, redGold: this.last.redGold };
  }

  getFreshGold() {
    return this.getLastGold();
  }
}
