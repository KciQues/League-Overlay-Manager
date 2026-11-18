// ============================================
// LCU Replay Timeline Fallback Provider
// Resolves match elite monster & tower events from the local League Client
// Match History Timeline API when watching a .rofl Replay (because Riot's
// port 2999 /liveclientdata/allgamedata API omits DragonKill events in Replays).
// ============================================

import fs from 'fs';
import path from 'path';
import os from 'os';
import https from 'https';

const insecureAgent = new https.Agent({ rejectUnauthorized: false });

const DRAGON_SUBTYPE_MAP = {
  CHEMTECH_DRAGON: 'Chemtech',
  HEXTECH_DRAGON: 'Hextech',
  FIRE_DRAGON: 'Fire',
  INFERNAL_DRAGON: 'Fire',
  WATER_DRAGON: 'Water',
  OCEAN_DRAGON: 'Water',
  EARTH_DRAGON: 'Earth',
  MOUNTAIN_DRAGON: 'Earth',
  AIR_DRAGON: 'Air',
  CLOUD_DRAGON: 'Air',
  ELDER_DRAGON: 'Elder',
};

const RETRY_MISS_COOLDOWN_MS = 20_000;
const REQUEST_TIMEOUT_MS = 2_500;

function normalizeName(name) {
  return String(name || '').split('#')[0].trim().toLowerCase();
}

function candidateLockfilePaths() {
  const paths = [];
  if (process.env.LOL_LOCKFILE_PATH) paths.push(process.env.LOL_LOCKFILE_PATH);
  paths.push(
    'C:/Riot Games/League of Legends/lockfile',
    'D:/Riot Games/League of Legends/lockfile',
    'E:/Riot Games/League of Legends/lockfile',
  );
  return paths;
}

function readLcuCredentials() {
  for (const p of candidateLockfilePaths()) {
    try {
      if (!fs.existsSync(p)) continue;
      const raw = fs.readFileSync(p, 'utf8').trim();
      const parts = raw.split(':');
      if (parts.length >= 5) {
        const port = Number(parts[2]);
        const password = parts[3];
        if (port > 0 && password) {
          return { port, password };
        }
      }
    } catch {
      // Ignore locked/unreadable paths
    }
  }
  return null;
}

function lcuGetJson(creds, apiPath) {
  const auth = Buffer.from(`riot:${creds.password}`).toString('base64');
  return new Promise((resolve) => {
    const req = https.get(
      `https://127.0.0.1:${creds.port}${apiPath}`,
      {
        headers: { Authorization: `Basic ${auth}` },
        agent: insecureAgent,
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        if (!res.statusCode || res.statusCode >= 400) {
          res.resume();
          resolve(null);
          return;
        }
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

function listRoflGameIds(extraDir = null) {
  const dirs = [];
  if (extraDir) dirs.push(extraDir);
  const home = os.homedir();
  dirs.push(
    path.join(home, 'Documents', 'League of Legends', 'Replays'),
    path.join(home, 'Downloads'),
    path.join(home, 'Desktop'),
  );

  const found = [];
  const seenDirs = new Set();
  for (const dir of dirs) {
    if (!dir) continue;
    const normDir = path.resolve(dir);
    if (seenDirs.has(normDir)) continue;
    seenDirs.add(normDir);
    try {
      if (!fs.existsSync(normDir)) continue;
      for (const entry of fs.readdirSync(normDir, { withFileTypes: true })) {
        if (!entry.isFile() || !/\.rofl$/i.test(entry.name)) continue;
        const m = /(?:^|[-_])(\d{6,})\.rofl$/i.exec(entry.name);
        if (!m) continue;
        const full = path.join(normDir, entry.name);
        try {
          const stat = fs.statSync(full);
          found.push({ gameId: m[1], mtimeMs: stat.mtimeMs });
        } catch {
          found.push({ gameId: m[1], mtimeMs: 0 });
        }
      }
    } catch {
      // Ignore unreadable directory
    }
  }

  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.map((f) => f.gameId);
}

/**
 * Parse LCU match summary + timeline JSON into normalized objective arrays
 * keyed by match timestamp in seconds (`time`).
 */
export function parseLcuTimelineMatch(gameSummary, timelineData) {
  if (!gameSummary || !timelineData || !Array.isArray(timelineData.frames)) {
    return null;
  }

  const participantTeam = new Map();
  for (const p of gameSummary.participants || []) {
    if (p?.participantId !== undefined && (p.teamId === 100 || p.teamId === 200)) {
      participantTeam.set(p.participantId, p.teamId === 100 ? 'blue' : 'red');
    }
  }

  const dragons = [];
  const barons = [];
  const heralds = [];
  const towers = [];

  for (const frame of timelineData.frames) {
    for (const ev of frame?.events || []) {
      if (!ev || typeof ev.timestamp !== 'number') continue;
      const timeSec = ev.timestamp / 1000;

      if (ev.type === 'ELITE_MONSTER_KILL') {
        let killerTeam = participantTeam.get(ev.killerId) ?? null;
        if (!killerTeam && (ev.killerTeamId === 100 || ev.killerTeamId === 200)) {
          killerTeam = ev.killerTeamId === 100 ? 'blue' : 'red';
        }
        if (!killerTeam && (ev.teamId === 100 || ev.teamId === 200)) {
          killerTeam = ev.teamId === 100 ? 'blue' : 'red';
        }

        if (ev.monsterType === 'DRAGON' && killerTeam) {
          const mappedType = DRAGON_SUBTYPE_MAP[String(ev.monsterSubType || '').toUpperCase()] || null;
          if (mappedType) {
            dragons.push({ type: mappedType, team: killerTeam, time: timeSec });
          }
        } else if (ev.monsterType === 'BARON_NASHOR' && killerTeam) {
          barons.push({ team: killerTeam, time: timeSec });
        } else if (ev.monsterType === 'RIFTHERALD' && killerTeam) {
          heralds.push({ team: killerTeam, time: timeSec });
        }
      } else if (ev.type === 'BUILDING_KILL' && ev.buildingType === 'TOWER_BUILDING') {
        // In BUILDING_KILL, ev.teamId is the team that owned the destroyed tower.
        if (ev.teamId === 100 || ev.teamId === 200) {
          towers.push({ team: ev.teamId === 100 ? 'red' : 'blue', time: timeSec });
        }
      }
    }
  }

  dragons.sort((a, b) => a.time - b.time);
  barons.sort((a, b) => a.time - b.time);
  heralds.sort((a, b) => a.time - b.time);
  towers.sort((a, b) => a.time - b.time);

  return { gameId: String(gameSummary.gameId || ''), dragons, barons, heralds, towers };
}

function matchPlayersOverlap(allPlayers, gameSummary) {
  if (!Array.isArray(allPlayers) || allPlayers.length === 0) return false;
  const sideMap = new Map();
  for (const p of gameSummary?.participants || []) {
    sideMap.set(p.participantId, p.teamId === 100 ? 'ORDER' : 'CHAOS');
  }

  const lcuPlayers = new Map();
  for (const pi of gameSummary?.participantIdentities || []) {
    const team = sideMap.get(pi.participantId);
    const names = [pi.player?.gameName, pi.player?.summonerName]
      .map(normalizeName)
      .filter(Boolean);
    for (const n of names) {
      if (team && !lcuPlayers.has(n)) lcuPlayers.set(n, team);
    }
  }

  if (lcuPlayers.size === 0) return false;

  let hits = 0;
  for (const p of allPlayers) {
    const names = [p.riotIdGameName, p.summonerName, p.riotId].map(normalizeName).filter(Boolean);
    for (const n of names) {
      if (lcuPlayers.get(n) === p.team) {
        hits++;
        break;
      }
    }
  }

  return hits >= Math.min(4, allPlayers.length);
}

export class LcuReplayTimelineProvider {
  constructor(onResolved = null) {
    this.onResolved = onResolved;
    this.currentSignature = '';
    this.cachedTimeline = null;
    this.resolvingSignature = null;
    this.lastAttemptAt = 0;
  }

  reset() {
    this.currentSignature = '';
    this.cachedTimeline = null;
    this.resolvingSignature = null;
    this.lastAttemptAt = 0;
  }

  static buildSignature(allPlayers) {
    if (!Array.isArray(allPlayers) || allPlayers.length === 0) return '';
    return allPlayers
      .map((p) => `${p.team || ''}:${normalizeName(p.riotIdGameName || p.summonerName || p.championName)}`)
      .sort()
      .join('|');
  }

  syncAndGet(allPlayers) {
    const sig = LcuReplayTimelineProvider.buildSignature(allPlayers);
    if (!sig) return null;

    if (sig !== this.currentSignature) {
      this.currentSignature = sig;
      this.cachedTimeline = null;
      this.lastAttemptAt = 0;
    }

    if (this.cachedTimeline) return this.cachedTimeline;
    if (this.resolvingSignature === sig) return null;

    const now = Date.now();
    if (now - this.lastAttemptAt < RETRY_MISS_COOLDOWN_MS) return null;

    this.lastAttemptAt = now;
    this.resolvingSignature = sig;
    this.resolveInBackground(sig, allPlayers).finally(() => {
      if (this.resolvingSignature === sig) {
        this.resolvingSignature = null;
      }
    });

    return null;
  }

  async resolveInBackground(sig, allPlayers) {
    const creds = readLcuCredentials();
    if (!creds) return;

    const roflDir = await lcuGetJson(creds, '/lol-replays/v1/rofls/path');
    const candidateIds = new Set(listRoflGameIds(typeof roflDir === 'string' ? roflDir : null));

    const recentMatches = await lcuGetJson(
      creds,
      '/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=10',
    );
    for (const g of recentMatches?.games?.games || []) {
      if (g?.gameId) candidateIds.add(String(g.gameId));
    }

    let checked = 0;
    for (const gameId of candidateIds) {
      if (this.currentSignature !== sig) return;
      if (++checked > 12) break;

      const summary = await lcuGetJson(creds, `/lol-match-history/v1/games/${gameId}`);
      if (!summary || !matchPlayersOverlap(allPlayers, summary)) continue;

      const timeline = await lcuGetJson(creds, `/lol-match-history/v1/game-timelines/${gameId}`);
      const parsed = parseLcuTimelineMatch(summary, timeline);
      if (!parsed) continue;

      if (this.currentSignature !== sig) return;
      this.cachedTimeline = parsed;
      console.log(
        `[LCU Timeline] Matched Replay gameId=${gameId} (dragons=${parsed.dragons.length}, barons=${parsed.barons.length}, towers=${parsed.towers.length})`,
      );
      if (typeof this.onResolved === 'function') {
        this.onResolved(parsed);
      }
      return;
    }
  }
}
