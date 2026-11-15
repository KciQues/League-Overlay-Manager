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

app.use('/overlay', express.static(overlaysDir));
app.use('/assets', express.static(assetsDir));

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
let simTime = 593;
let blueGold = 17000;
let redGold = 17400;

function generateMockData() {
  return {
    gameTime: simTime,
    gameMode: 'CLASSIC',
    mapTerrain: 'Infernal',
    ddVersion,
    blueTeam: {
      totalGold: blueGold,
      totalKills: 3,
      totalDeaths: 3,
      towers: 1,
      dragons: [{ type: 'chemtech', time: 320 }],
      barons: 0,
      heralds: 1,
    },
    redTeam: {
      totalGold: redGold,
      totalKills: 3,
      totalDeaths: 3,
      towers: 0,
      dragons: [{ type: 'ocean', time: 480 }],
      barons: 0,
      heralds: 0,
    },
    players: [
      { summonerName: 'Kiin', riotId: 'GEN Kiin', championName: 'Kennen', team: 'blue', position: 'TOP', level: 10, kills: 0, deaths: 0, assists: 0, creepScore: 90, gold: 4148, isDead: false, respawnTimer: 0, items: [{ itemId: 3006, slot: 0 }, { itemId: 3157, slot: 1 }] },
      { summonerName: 'Canyon', riotId: 'GEN Canyon', championName: 'Sejuani', team: 'blue', position: 'JUNGLE', level: 8, kills: 2, deaths: 0, assists: 1, creepScore: 74, gold: 3878, isDead: false, respawnTimer: 0, items: [{ itemId: 3047, slot: 0 }] },
      { summonerName: 'Chovy', riotId: 'GEN Chovy', championName: 'Sylas', team: 'blue', position: 'MID', level: 8, kills: 1, deaths: 0, assists: 1, creepScore: 88, gold: 3235, isDead: false, respawnTimer: 0, items: [{ itemId: 3158, slot: 0 }] },
      { summonerName: 'Ruler', riotId: 'GEN Ruler', championName: 'Ezreal', team: 'blue', position: 'ADC', level: 8, kills: 0, deaths: 1, assists: 2, creepScore: 102, gold: 3786, isDead: false, respawnTimer: 0, items: [{ itemId: 3078, slot: 0 }] },
      { summonerName: 'Duro', riotId: 'GEN Duro', championName: 'Rell', team: 'blue', position: 'SUPPORT', level: 6, kills: 0, deaths: 2, assists: 2, creepScore: 11, gold: 1897, isDead: false, respawnTimer: 0, items: [{ itemId: 3857, slot: 0 }] },
      { summonerName: 'Bin', riotId: 'BLG Bin', championName: 'Gnar', team: 'red', position: 'TOP', level: 9, kills: 0, deaths: 0, assists: 1, creepScore: 95, gold: 3400, isDead: false, respawnTimer: 0, items: [{ itemId: 3047, slot: 0 }, { itemId: 3078, slot: 1 }] },
      { summonerName: 'Xun', riotId: 'BLG Xun', championName: 'JarvanIV', team: 'red', position: 'JUNGLE', level: 8, kills: 2, deaths: 0, assists: 1, creepScore: 81, gold: 3878, isDead: false, respawnTimer: 0, items: [{ itemId: 3047, slot: 0 }] },
      { summonerName: 'Knight', riotId: 'BLG Knight', championName: 'Ahri', team: 'red', position: 'MID', level: 8, kills: 1, deaths: 0, assists: 1, creepScore: 92, gold: 3235, isDead: false, respawnTimer: 0, items: [{ itemId: 3158, slot: 0 }] },
      { summonerName: 'Viper', riotId: 'BLG Viper', championName: 'KogMaw', team: 'red', position: 'ADC', level: 8, kills: 0, deaths: 1, assists: 2, creepScore: 86, gold: 3362, isDead: false, respawnTimer: 0, items: [{ itemId: 3006, slot: 0 }] },
      { summonerName: 'ON', riotId: 'BLG ON', championName: 'Alistar', team: 'red', position: 'SUPPORT', level: 6, kills: 0, deaths: 2, assists: 2, creepScore: 12, gold: 1912, isDead: false, respawnTimer: 0, items: [{ itemId: 3857, slot: 0 }] },
    ],
  };
}

function startSimulation() {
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

  simulationInterval = setInterval(() => {
    simTime += 1;
    blueGold += Math.floor(Math.random() * 25) + 12;
    redGold += Math.floor(Math.random() * 25) + 12;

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

setInterval(() => {
  if (isSimulating) return;

  const req = https.get('https://127.0.0.1:2999/liveclientdata/allgamedata', { agent: insecureAgent, timeout: 800 }, (res) => {
    let raw = '';
    res.on('data', (c) => raw += c);
    res.on('end', () => {
      try {
        const json = JSON.parse(raw);
        const state = transformAllGameData(json, ddVersion);
        if (!state) return;
        latestGameState = state;
        broadcast('game_state_update', state);
        broadcast('connection_status', { liveClientConnected: true });
      } catch (e) {
        console.error('[LiveClient] Failed to process payload:', e.message);
      }
    });
  });

  req.on('error', () => {
    // Game not active
  });
}, 1000);

console.log('League Overlay Manager Server initialized and waiting.');
