// ============================================
// Spectator Scoreboard OCR Reader
// Reads per-player CS and parenthesized total earned gold CURR(TOTAL)
// from the League of Legends Spectator bottom scoreboard on Windows
// via PowerShell + Windows.Media.Ocr, and computes per-lane max-min gold diff.
// ============================================

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JUMP_WINDOW_MS = 15_000;
const DEFAULT_FRESH_MS = 10_000;
const MAX_SINGLE_GOLD_JUMP = 3_000;
const MAX_SINGLE_CS_JUMP = 15;
const MAX_GOLD_DROP_GLITCH = 20;

function isValidGold(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 50 && v <= 150_000;
}

function isValidCs(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 2_000;
}

export function computeLaneDiffs(blueRows, redRows) {
  const diffs = [];
  for (let lane = 0; lane < 5; lane++) {
    const bg = blueRows[lane]?.gold;
    const rg = redRows[lane]?.gold;
    if (isValidGold(bg) && isValidGold(rg)) {
      const hi = Math.max(bg, rg);
      const lo = Math.min(bg, rg);
      const diff = hi - lo;
      const leader = diff === 0 ? 'even' : (bg > rg ? 'blue' : 'red');
      diffs.push({ lane, blueGold: bg, redGold: rg, diff, leader });
    } else {
      diffs.push(null);
    }
  }
  return diffs;
}

export class SpectatorOcrReader {
  constructor(scriptPath = path.join(__dirname, 'spectator-ocr.ps1'), onUpdate = null) {
    this.scriptPath = scriptPath;
    this.onUpdate = onUpdate;
    this.proc = null;
    this.buffer = '';
    this.last = null;
    this.pendingSlots = new Array(10).fill(null);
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
          if (Array.isArray(parsed.blue) && Array.isArray(parsed.red)) {
            this.feedReading(parsed);
          }
        } catch {
          // Ignore non-JSON output
        }
      }
    });

    this.proc.on('exit', () => {
      this.proc = null;
      this.buffer = '';
    });

    console.log('[SpectatorOCR] Started scoreboard OCR reader (CS + Parenthesized Gold)');
  }

  stop() {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
      this.buffer = '';
      console.log('[SpectatorOCR] Stopped scoreboard OCR reader');
    }
    this.resetMatchState();
  }

  resetMatchState() {
    this.last = null;
    this.pendingSlots.fill(null);
  }

  /**
   * Validates and stabilizes a 5v5 scoreboard reading.
   * Rejects single-frame OCR misreads while still accepting legitimate
   * replay seeks after two consecutive matching frames.
   */
  feedReading(reading, now = Date.now()) {
    if (!reading || !Array.isArray(reading.blue) || !Array.isArray(reading.red)) {
      return false;
    }

    const inBlue = reading.blue.slice(0, 5);
    const inRed = reading.red.slice(0, 5);
    while (inBlue.length < 5) inBlue.push({});
    while (inRed.length < 5) inRed.push({});

    const incoming = [...inBlue, ...inRed];
    const validGoldInFrame = incoming.filter((r) => isValidGold(r?.gold)).length;
    if (validGoldInFrame < 4) {
      return false;
    }

    const nextBlue = new Array(5);
    const nextRed = new Array(5);
    const withinWindow = Boolean(this.last && now - this.last.updatedAt < JUMP_WINDOW_MS);

    let changed = !this.last;

    for (let slot = 0; slot < 10; slot++) {
      const isBlue = slot < 5;
      const lane = isBlue ? slot : slot - 5;
      const prevRow = this.last
        ? (isBlue ? this.last.blue[lane] : this.last.red[lane])
        : null;

      const rawGold = incoming[slot]?.gold;
      const rawCs = incoming[slot]?.cs;

      let nextGold = isValidGold(rawGold) ? Math.round(rawGold) : (prevRow?.gold ?? null);
      let nextCs = isValidCs(rawCs) ? Math.round(rawCs) : (prevRow?.cs ?? null);

      const pending = this.pendingSlots[slot];

      if (withinWindow && prevRow) {
        const goldAnomalous =
          isValidGold(rawGold) &&
          isValidGold(prevRow.gold) &&
          (rawGold < prevRow.gold - MAX_GOLD_DROP_GLITCH ||
            rawGold - prevRow.gold > MAX_SINGLE_GOLD_JUMP);

        const csAnomalous =
          isValidCs(rawCs) &&
          isValidCs(prevRow.cs) &&
          (rawCs < prevRow.cs || rawCs - prevRow.cs > MAX_SINGLE_CS_JUMP);

        if (goldAnomalous || csAnomalous) {
          const goldMatchesPending =
            !goldAnomalous ||
            (pending && isValidGold(pending.gold) && Math.abs(rawGold - pending.gold) <= 500);
          const csMatchesPending =
            !csAnomalous ||
            (pending && isValidCs(pending.cs) && Math.abs(rawCs - pending.cs) <= 3);

          if (goldMatchesPending && csMatchesPending) {
            this.pendingSlots[slot] = null;
          } else {
            this.pendingSlots[slot] = {
              gold: isValidGold(rawGold) ? Math.round(rawGold) : null,
              cs: isValidCs(rawCs) ? Math.round(rawCs) : null,
            };
            if (goldAnomalous) nextGold = prevRow.gold;
            if (csAnomalous) nextCs = prevRow.cs;
          }
        } else {
          this.pendingSlots[slot] = null;
        }
      } else {
        this.pendingSlots[slot] = null;
      }

      const rowObj = { lane, gold: nextGold, cs: nextCs };
      if (!prevRow || prevRow.gold !== rowObj.gold || prevRow.cs !== rowObj.cs) {
        changed = true;
      }
      if (isBlue) nextBlue[lane] = rowObj;
      else nextRed[lane] = rowObj;
    }

    const laneDiffs = computeLaneDiffs(nextBlue, nextRed);
    const blueAllGold = nextBlue.every((r) => isValidGold(r.gold));
    const redAllGold = nextRed.every((r) => isValidGold(r.gold));
    const blueTotalGold = blueAllGold ? nextBlue.reduce((s, r) => s + r.gold, 0) : null;
    const redTotalGold = redAllGold ? nextRed.reduce((s, r) => s + r.gold, 0) : null;

    this.last = {
      blue: nextBlue,
      red: nextRed,
      laneDiffs,
      blueTotalGold,
      redTotalGold,
      updatedAt: now,
    };

    if (changed && typeof this.onUpdate === 'function') {
      this.onUpdate(this.getLastReading());
    }

    return true;
  }

  getLastReading() {
    if (!this.last) return null;
    return {
      blue: this.last.blue.map((r) => ({ ...r })),
      red: this.last.red.map((r) => ({ ...r })),
      laneDiffs: this.last.laneDiffs.map((d) => (d ? { ...d } : null)),
      blueTotalGold: this.last.blueTotalGold,
      redTotalGold: this.last.redTotalGold,
      updatedAt: this.last.updatedAt,
    };
  }

  getFreshReading(maxAgeMs = DEFAULT_FRESH_MS, now = Date.now()) {
    if (!this.last) return null;
    if (maxAgeMs >= 0 && now - this.last.updatedAt > maxAgeMs) {
      return null;
    }
    return this.getLastReading();
  }
}

/**
 * Applies validated OCR CS & parenthesized Gold readings over a transformed InGameState.
 * Computes lane difference strictly as max(blueGold, redGold) - min(blueGold, redGold)
 * per lane (regardless of whether left or right leads) and updates team gold totals.
 */
export function applyOcrToGameState(state, ocrReading) {
  if (!state || !ocrReading || !Array.isArray(state.players)) return state;

  const bluePlayers = state.players.filter((p) => p.team === 'blue');
  const redPlayers = state.players.filter((p) => p.team === 'red');

  let appliedGoldCount = 0;
  let appliedCsCount = 0;

  bluePlayers.forEach((p, idx) => {
    const row = ocrReading.blue?.[idx];
    if (!row) return;
    if (isValidGold(row.gold)) {
      p.gold = row.gold;
      appliedGoldCount++;
    }
    if (isValidCs(row.cs)) {
      p.creepScore = row.cs;
      appliedCsCount++;
    }
  });

  redPlayers.forEach((p, idx) => {
    const row = ocrReading.red?.[idx];
    if (!row) return;
    if (isValidGold(row.gold)) {
      p.gold = row.gold;
      appliedGoldCount++;
    }
    if (isValidCs(row.cs)) {
      p.creepScore = row.cs;
      appliedCsCount++;
    }
  });

  if (appliedGoldCount > 0) {
    state.blueTeam.totalGold = bluePlayers.reduce((sum, p) => sum + (p.gold || 0), 0);
    state.redTeam.totalGold = redPlayers.reduce((sum, p) => sum + (p.gold || 0), 0);
    state.goldSource = 'ocr';
  }

  if (appliedCsCount > 0) {
    state.csSource = 'ocr';
  }

  if (Array.isArray(ocrReading.laneDiffs)) {
    state.laneDiffs = ocrReading.laneDiffs;
  }

  return state;
}
