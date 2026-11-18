// ============================================
// League Overlay Manager — Standalone Server
// Starts HTTP Overlay Server (port 3030) and
// WebSocket Server (port 8080) with Riot APIs + Mock Simulation
// ============================================

import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import { transformAllGameData } from './live-transform.js';
import { SpectatorLiveEventsReader } from './live-events.js';
import { SpectatorOcrReader, applyOcrToGameState } from './spectator-ocr.js';
import { LcuReplayTimelineProvider } from './lcu-replay-timeline.js';

// Latest Data Dragon version (needed for icon URLs); falls back if offline
let ddVersion = '15.1.1';
https.get('https://ddragon.leagueoflegends.com/api/versions.json', (res) => {
  let raw = '';
  res.on('data', (c) => (raw += c));
  res.on('end', () => {
    try { ddVersion = JSON.parse(raw)[0] || ddVersion; console.log('[DDragon] version', ddVersion); } catch {}
  });
}).on('error', () => {});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HTTP_PORT = 3030;
const WS_PORT = 8080;

// ─────────────────────── 1. HTTP Server ───────────────────────
const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());

const overlaysDir = path.resolve(__dirname, 'src', 'overlays');
const assetsDir = path.resolve(__dirname, 'assets');
const iconsDir = path.resolve(__dirname, 'Icons');

const noStoreHeaders = (res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
};

app.use('/overlay', express.static(overlaysDir, {
  etag: false,
  lastModified: false,
  setHeaders: noStoreHeaders,
}));
app.use('/assets', express.static(assetsDir));
// Dragon / objective icons (e.g. Icons/Drake_Soul_Icon_-_Infernal.webp)
app.use('/icons', express.static(iconsDir, {
  etag: false,
  lastModified: false,
  setHeaders: noStoreHeaders,
}));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: Date.now() });
});

app.listen(HTTP_PORT, () => {
  console.log(`[HTTP] Overlay server running at http://localhost:${HTTP_PORT}`);
  console.log(`[OBS URL] Champion Select: http://localhost:${HTTP_PORT}/overlay/champselect`);
  console.log(`[OBS URL] In-Game HUD:     http://localhost:${HTTP_PORT}/overlay/ingame`);
});

// ─────────────────────── 2. WebSocket Server ───────────────────────
const wss = new WebSocketServer({ port: WS_PORT }, () => {
  console.log(`[WS] WebSocket server running on port ${WS_PORT}`);
});

let latestConfig = null;
let latestGameState = null;
let latestChampSelect = null;
let isSimulating = false;
let simulationInterval = null;

function broadcast(type, payload) {
  const message = JSON.stringify({
    type,
    payload,
    timestamp: Date.now(),
  });

  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

wss.on('connection', (ws) => {
  console.log('[WS] Client connected (Overlay or Manager)');

  // Send current state immediately on connect
  if (latestConfig) {
    ws.send(JSON.stringify({ type: 'config_update', payload: latestConfig, timestamp: Date.now() }));
  }
  if (latestChampSelect) {
    ws.send(JSON.stringify({ type: 'champ_select_update', payload: latestChampSelect, timestamp: Date.now() }));
  }
  if (latestGameState) {
    ws.send(JSON.stringify({ type: 'game_state_update', payload: latestGameState, timestamp: Date.now() }));
  }

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(raw.toString());
      if (data.type === 'config_update') {
        latestConfig = data.payload;
        broadcast('config_update', latestConfig);
      } else if (data.type === 'toggle_simulation') {
        isSimulating = !isSimulating;
        if (isSimulating) {
          startSimulation();
        } else {
          stopSimulation();
        }
        broadcast('simulation_status', { isSimulating });
      }
    } catch (err) {
      console.error('[WS] Parse error:', err);
    }
  });
});

// ─────────────────────── 3. Mock Simulation ───────────────────────
let simTime = 1945; // 32:25
const mockPlayers = [
  { summonerName: 'Kiin', riotId: 'Kiin', championName: 'Kennen', team: 'blue', position: 'TOP', level: 17, kills: 3, deaths: 4, assists: 3, creepScore: 273, gold: 11520, isDead: false, respawnTimer: 0, items: [{ itemId: 3157, slot: 0 }, { itemId: 3020, slot: 1 }, { itemId: 3089, slot: 2 }] },
  { summonerName: 'Canyon', riotId: 'Canyon', championName: 'Sejuani', team: 'blue', position: 'JUNGLE', level: 15, kills: 2, deaths: 3, assists: 2, creepScore: 208, gold: 9200, isDead: false, respawnTimer: 0, items: [{ itemId: 3047, slot: 0 }, { itemId: 3068, slot: 1 }] },
  { summonerName: 'Chovy', riotId: 'Chovy', championName: 'Orianna', team: 'blue', position: 'MID', level: 15, kills: 2, deaths: 4, assists: 4, creepScore: 248, gold: 11000, isDead: false, respawnTimer: 0, items: [{ itemId: 3158, slot: 0 }, { itemId: 6655, slot: 1 }] },
  { summonerName: 'Ruler', riotId: 'Ruler', championName: 'Ezreal', team: 'blue', position: 'ADC', level: 16, kills: 5, deaths: 1, assists: 5, creepScore: 335, gold: 14800, isDead: false, respawnTimer: 0, items: [{ itemId: 3078, slot: 0 }, { itemId: 3042, slot: 1 }, { itemId: 3158, slot: 2 }] },
  { summonerName: 'Duro', riotId: 'Duro', championName: 'Karma', team: 'blue', position: 'SUPPORT', level: 12, kills: 1, deaths: 1, assists: 10, creepScore: 33, gold: 7871, isDead: false, respawnTimer: 0, items: [{ itemId: 3870, slot: 0 }, { itemId: 3158, slot: 1 }] },
  { summonerName: 'Bin', riotId: 'Bin', championName: 'Gnar', team: 'red', position: 'TOP', level: 18, kills: 2, deaths: 1, assists: 4, creepScore: 270, gold: 12000, isDead: false, respawnTimer: 0, items: [{ itemId: 3047, slot: 0 }, { itemId: 3078, slot: 1 }, { itemId: 3053, slot: 2 }] },
  { summonerName: 'Xun', riotId: 'Xun', championName: 'Skarner', team: 'red', position: 'JUNGLE', level: 17, kills: 6, deaths: 1, assists: 6, creepScore: 262, gold: 13000, isDead: false, respawnTimer: 0, items: [{ itemId: 3047, slot: 0 }, { itemId: 3083, slot: 1 }, { itemId: 3068, slot: 2 }] },
  { summonerName: 'Knight', riotId: 'Knight', championName: 'Cassiopeia', team: 'red', position: 'MID', level: 17, kills: 4, deaths: 1, assists: 6, creepScore: 284, gold: 13200, isDead: false, respawnTimer: 0, items: [{ itemId: 3040, slot: 0 }, { itemId: 3116, slot: 1 }, { itemId: 3157, slot: 2 }] },
  { summonerName: 'Viper', riotId: 'Viper', championName: 'Ziggs', team: 'red', position: 'ADC', level: 16, kills: 1, deaths: 2, assists: 9, creepScore: 304, gold: 13000, isDead: false, respawnTimer: 0, items: [{ itemId: 3020, slot: 0 }, { itemId: 6655, slot: 1 }, { itemId: 4628, slot: 2 }] },
  { summonerName: 'ON', riotId: 'ON', championName: 'Alistar', team: 'red', position: 'SUPPORT', level: 10, kills: 0, deaths: 8, assists: 5, creepScore: 47, gold: 7600, isDead: false, respawnTimer: 0, items: [{ itemId: 3869, slot: 0 }, { itemId: 3117, slot: 1 }] },
];

function generateMockData() {
  const bluePlayers = mockPlayers.filter((p) => p.team === 'blue');
  const redPlayers = mockPlayers.filter((p) => p.team === 'red');
  const blueTotalGold = bluePlayers.reduce((s, p) => s + p.gold, 0);
  const redTotalGold = redPlayers.reduce((s, p) => s + p.gold, 0);

  return {
    gameTime: simTime,
    gameMode: 'CLASSIC',
    mapTerrain: 'Cloud',
    ddVersion,
    blueTeam: {
      totalGold: blueTotalGold,
      totalKills: bluePlayers.reduce((s, p) => s + p.kills, 0),
      totalDeaths: bluePlayers.reduce((s, p) => s + p.deaths, 0),
      towers: 3,
      dragons: [{ type: 'cloud', time: 400 }, { type: 'cloud', time: 760 }, { type: 'cloud', time: 1120 }],
      barons: 1,
      heralds: 1,
    },
    redTeam: {
      totalGold: redTotalGold,
      totalKills: redPlayers.reduce((s, p) => s + p.kills, 0),
      totalDeaths: redPlayers.reduce((s, p) => s + p.deaths, 0),
      towers: 6,
      dragons: [{ type: 'chemtech', time: 1480 }, { type: 'mountain', time: 1840 }],
      barons: 2,
      heralds: 0,
    },
    players: mockPlayers.map((p) => ({ ...p })),
  };
}

function startSimulation() {
  liveEvents.stop();
  spectatorOcr.stop();
  replayTimeline.reset();
  latestRawLiveData = null;
  lastLiveGameTime = 0;
  console.log('[Simulation] Started mock game simulation');
  if (simulationInterval) clearInterval(simulationInterval);

  latestChampSelect = {
    phase: 'BAN_PICK',
    timer: 24,
    currentAction: 'pick',
    currentTeam: 'blue',
    isFinalized: false,
    blueBans: [
      { championId: 103, championName: 'Ahri', completed: true },
      { championId: 84, championName: 'Akali', completed: true },
      { championId: 119, championName: 'Draven', completed: true },
      { championId: 117, championName: 'Lulu', completed: true },
      { championId: 235, championName: 'Senna', completed: true },
    ],
    redBans: [
      { championId: 157, championName: 'Yasuo', completed: true },
      { championId: 58, championName: 'Renekton', completed: true },
      { championId: 777, championName: 'Yone', completed: true },
      { championId: 254, championName: 'Vi', completed: true },
      { championId: 126, championName: 'Jayce', completed: true },
    ],
    bluePicks: [
      { championId: 81, championName: 'Ezreal', playerName: 'KIIN', completed: true, isActive: false },
      { championId: 111, championName: 'Nautilus', playerName: 'CANYON', completed: true, isActive: false },
      { championId: 31, championName: 'Chogath', playerName: 'CHOVY', completed: true, isActive: false },
      { championId: 61, championName: 'Orianna', playerName: 'RULER', completed: true, isActive: false },
      { championId: 67, championName: 'Vayne', playerName: 'DURO', completed: true, isActive: false },
    ],
    redPicks: [
      { championId: 74, championName: 'Heimerdinger', playerName: 'BIN', completed: true, isActive: false },
      { championId: 164, championName: 'Camille', playerName: 'XUN', completed: true, isActive: false },
      { championId: 268, championName: 'Azir', playerName: 'KNIGHT', completed: true, isActive: false },
      { championId: 150, championName: 'Gnar', playerName: 'VIPER', completed: true, isActive: false },
      { championId: 115, championName: 'Ziggs', playerName: 'ON', completed: true, isActive: false },
    ],
  };
  broadcast('champ_select_update', latestChampSelect);

  latestGameState = generateMockData();
  broadcast('game_state_update', latestGameState);

  simulationInterval = setInterval(() => {
    simTime += 1;
    for (const p of mockPlayers) {
      p.gold += Math.floor(Math.random() * 6) + 2;
    }

    latestGameState = generateMockData();
    broadcast('game_state_update', latestGameState);
  }, 1000);
}

function stopSimulation() {
  console.log('[Simulation] Stopped');
  if (simulationInterval) {
    clearInterval(simulationInterval);
    simulationInterval = null;
  }
}

// ─────────────────────── 4. Live Client Data Poller ───────────────────────
const insecureAgent = new https.Agent({ rejectUnauthorized: false });
let latestRawLiveData = null;
let lastLiveGameTime = 0;
let lastLiveAt = 0;
let isPollingLive = false;

function publishLiveGameState(rawPayload) {
  const timeline = replayTimeline.syncAndGet(rawPayload?.allPlayers);
  const state = transformAllGameData(rawPayload, ddVersion, liveEvents, timeline);
  if (!state) return false;
  state.goldSource = liveEvents.isActive() ? 'live_events' : 'estimated';
  const ocrReading = spectatorOcr.getFreshReading();
  if (ocrReading) {
    applyOcrToGameState(state, ocrReading);
  }
  latestGameState = state;
  broadcast('game_state_update', state);
  return true;
}

const replayTimeline = new LcuReplayTimelineProvider(() => {
  if (isSimulating || !latestRawLiveData) return;
  publishLiveGameState(latestRawLiveData);
});

const liveEvents = new SpectatorLiveEventsReader(undefined, () => {
  if (isSimulating || !latestRawLiveData) return;
  publishLiveGameState(latestRawLiveData);
});

const spectatorOcr = new SpectatorOcrReader(undefined, () => {
  if (isSimulating || !latestRawLiveData) return;
  publishLiveGameState(latestRawLiveData);
});

setInterval(() => {
  if (isSimulating || isPollingLive) return;
  isPollingLive = true;

  const req = https.get('https://127.0.0.1:2999/liveclientdata/allgamedata', { agent: insecureAgent, timeout: 500 }, (res) => {
    let raw = '';
    res.on('data', (c) => raw += c);
    res.on('end', () => {
      isPollingLive = false;
      try {
        const json = JSON.parse(raw);
        if (!json || !Array.isArray(json.allPlayers)) return;

        const gameTime = json.gameData?.gameTime ?? 0;
        if (lastLiveGameTime > 0 && gameTime < lastLiveGameTime - 5) {
          liveEvents.resetMatchState();
          spectatorOcr.resetMatchState();
        }
        lastLiveGameTime = gameTime;
        latestRawLiveData = json;

        lastLiveAt = Date.now();
        liveEvents.start();
        spectatorOcr.start();

        if (publishLiveGameState(json)) {
          broadcast('connection_status', { liveClientConnected: true });
        }
      } catch (e) {
        console.error('[LiveClient] Failed to process payload:', e.message);
      }
    });
  });

  req.on('timeout', () => req.destroy());

  req.on('error', () => {
    isPollingLive = false;
    if (lastLiveAt && Date.now() - lastLiveAt > 10000) {
      liveEvents.stop();
      spectatorOcr.stop();
      replayTimeline.reset();
      latestRawLiveData = null;
      lastLiveGameTime = 0;
      lastLiveAt = 0;
      broadcast('connection_status', { liveClientConnected: false });
    }
  });
}, 250);

const cleanup = () => {
  liveEvents.stop();
  spectatorOcr.stop();
  process.exit(0);
};
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
process.on('exit', () => liveEvents.stop());

console.log('League Overlay Manager Server initialized and waiting.');
