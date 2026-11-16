import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';
import { SpectatorOcrReader, applyOcrToGameState, computeLaneDiffs } from '../spectator-ocr.js';
import { transformAllGameData } from '../live-transform.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const EXPECTED_BLUE = [
  { lane: 0, gold: 597, cs: 2 },
  { lane: 1, gold: 657, cs: 4 },
  { lane: 2, gold: 597, cs: 2 },
  { lane: 3, gold: 571, cs: 1 },
  { lane: 4, gold: 588, cs: 0 },
];
const EXPECTED_RED = [
  { lane: 0, gold: 631, cs: 4 },
  { lane: 1, gold: 647, cs: 4 },
  { lane: 2, gold: 611, cs: 3 },
  { lane: 3, gold: 639, cs: 5 },
  { lane: 4, gold: 588, cs: 1 },
];
const EXPECTED_DIFFS = [
  { lane: 0, blueGold: 597, redGold: 631, diff: 34, leader: 'red' },
  { lane: 1, blueGold: 657, redGold: 647, diff: 10, leader: 'blue' },
  { lane: 2, blueGold: 597, redGold: 611, diff: 14, leader: 'red' },
  { lane: 3, blueGold: 571, redGold: 639, diff: 68, leader: 'red' },
  { lane: 4, blueGold: 588, redGold: 588, diff: 0, leader: 'even' },
];

// 1. Unit tests for computeLaneDiffs (always max - min regardless of team side)
assert.deepEqual(computeLaneDiffs(EXPECTED_BLUE, EXPECTED_RED), EXPECTED_DIFFS);
assert.deepEqual(
  computeLaneDiffs([{ gold: 1200 }, { gold: null }, { gold: 900 }, { gold: 500 }, { gold: 500 }], EXPECTED_RED)[1],
  null,
);

// 2. Unit tests for SpectatorOcrReader glitch filter, missing-slot carry, replay seek & staleness
const updates = [];
const reader = new SpectatorOcrReader(undefined, (r) => updates.push(r));
const t0 = 1_000_000;

assert.equal(reader.feedReading({ blue: EXPECTED_BLUE, red: EXPECTED_RED }, t0), true);
assert.equal(reader.feedReading({ blue: EXPECTED_BLUE, red: EXPECTED_RED }, t0 + 250), true);
assert.equal(updates.length, 1);

const snap = reader.getFreshReading(10_000, t0 + 1000);
assert.equal(snap.blueTotalGold, 3010);
assert.equal(snap.redTotalGold, 3116);
assert.deepEqual(snap.laneDiffs, EXPECTED_DIFFS);

// Reject too few parenthesized tokens (< 4 means Gold scoreboard view is not visible)
assert.equal(
  reader.feedReading({ blue: [{ gold: 600 }, {}, {}, {}, {}], red: [{}, {}, {}, {}, {}] }, t0 + 1200),
  false,
);

// Single-frame OCR glitches (wild jump or backward drop) are held back on 1st tick
const glitchedBlue = EXPECTED_BLUE.map((r, i) => (i === 0 ? { lane: 0, gold: 9597, cs: 42 } : r));
assert.equal(reader.feedReading({ blue: glitchedBlue, red: EXPECTED_RED }, t0 + 1500), true);
const afterGlitch = reader.getFreshReading(10_000, t0 + 1500);
assert.equal(afterGlitch.blue[0].gold, 597);
assert.equal(afterGlitch.blue[0].cs, 2);

// Transient missed slot preserves previous confirmed CS/gold value
const partialRed = EXPECTED_RED.map((r, i) => (i === 4 ? { lane: 4, gold: 588, cs: null } : r));
assert.equal(reader.feedReading({ blue: EXPECTED_BLUE, red: partialRed }, t0 + 1800), true);
assert.equal(reader.getFreshReading(10_000, t0 + 1800).red[4].cs, 1);

// Two consecutive matching jumps (e.g. replay seek) commit cleanly
const seekBlue = EXPECTED_BLUE.map((r, i) => ({ lane: i, gold: r.gold + 5000, cs: r.cs + 45 }));
const seekRed = EXPECTED_RED.map((r, i) => ({ lane: i, gold: r.gold + 5000, cs: r.cs + 45 }));
assert.equal(reader.feedReading({ blue: seekBlue, red: seekRed }, t0 + 2200), true);
assert.equal(reader.getFreshReading(10_000, t0 + 2200).blue[0].gold, 597); // 1st frame held
assert.equal(reader.feedReading({ blue: seekBlue, red: seekRed }, t0 + 2450), true);
assert.equal(reader.getFreshReading(10_000, t0 + 2450).blue[0].gold, 5597); // 2nd consecutive accepted
assert.equal(reader.getFreshReading(10_000, t0 + 2450).blue[0].cs, 47);

// Freshness expiry & reset
assert.equal(reader.getFreshReading(10_000, t0 + 25_000), null);
assert.notEqual(reader.getLastReading(), null);
reader.resetMatchState();
assert.equal(reader.getLastReading(), null);

// 3. Integration test: applyOcrToGameState over transformAllGameData
const positions = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
const makePlayer = (idx, team, pos) => ({
  summonerName: `${team}_${pos}`,
  championName: `Champ${idx}`,
  rawChampionName: `game_character_displayname_Champ${idx}`,
  team,
  position: pos,
  level: 2,
  isDead: false,
  respawnTimer: 0,
  scores: { kills: 0, deaths: 0, assists: 0, creepScore: 0, wardScore: 0 },
  items: [],
});

const rawAllGame = {
  gameData: { gameTime: 130, gameMode: 'CLASSIC', mapTerrain: 'Default' },
  events: { Events: [] },
  allPlayers: [
    ...positions.map((pos, i) => makePlayer(i, 'ORDER', pos)),
    ...positions.map((pos, i) => makePlayer(i + 5, 'CHAOS', pos)),
  ],
};

const state = transformAllGameData(rawAllGame, '15.1.1');
applyOcrToGameState(state, {
  blue: EXPECTED_BLUE,
  red: EXPECTED_RED,
  laneDiffs: EXPECTED_DIFFS,
});

assert.equal(state.goldSource, 'ocr');
assert.equal(state.csSource, 'ocr');
assert.equal(state.blueTeam.totalGold, 3010);
assert.equal(state.redTeam.totalGold, 3116);
assert.deepEqual(state.laneDiffs, EXPECTED_DIFFS);
assert.deepEqual(state.players.slice(0, 5).map((p) => p.creepScore), [2, 4, 2, 1, 0]);
assert.deepEqual(state.players.slice(5, 10).map((p) => p.creepScore), [4, 4, 3, 5, 1]);
assert.deepEqual(state.players.slice(0, 5).map((p) => p.gold), [597, 657, 597, 571, 588]);
assert.deepEqual(state.players.slice(5, 10).map((p) => p.gold), [631, 647, 611, 639, 588]);

// 4. End-to-end OCR script test on attached scoreboard screenshot (all 10 CS + all 10 parenthesized gold)
const sampleImg = 'C:/Users/Pichau/.gemini/antigravity/brain/0fbfe968-3043-496a-80fb-68aaff746b4f/.user_uploaded/media_1794777712615_591add8e.png';
if (fs.existsSync(sampleImg)) {
  const out = execFileSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', path.join(rootDir, 'spectator-ocr.ps1'),
    '-TestImage', sampleImg,
  ], { encoding: 'utf-8' }).trim();

  const parsed = JSON.parse(out);
  assert.deepEqual(parsed.blue.map((r) => r.cs), [2, 4, 2, 1, 0]);
  assert.deepEqual(parsed.red.map((r) => r.cs), [4, 4, 3, 5, 1]);
  assert.deepEqual(parsed.blue.map((r) => r.gold), [597, 657, 597, 571, 588]);
  assert.deepEqual(parsed.red.map((r) => r.gold), [631, 647, 611, 639, 588]);
  assert.equal(parsed.blueTotalGold, 3010);
  assert.equal(parsed.redTotalGold, 3116);
  assert.deepEqual(parsed.laneDiffs, EXPECTED_DIFFS);
  console.log('OCR tests OK (10/10 CS, 10/10 Gold, 5/5 laneDiffs verified on image)');
} else {
  console.log('OCR unit tests OK (sample image skipped)');
}
