// ============================================
// Game State Types - Unified State
// ============================================

export type GamePhase = 'idle' | 'champselect' | 'loading' | 'ingame' | 'postgame';

export interface GameState {
  phase: GamePhase;
  champSelect: ChampSelectState | null;
  inGame: InGameState | null;
  connection: ConnectionState;
}

export interface ConnectionState {
  lcuConnected: boolean;
  liveClientConnected: boolean;
  lcuPort: number | null;
  lastUpdate: number;
}

export interface ChampSelectState {
  phase: string;
  timer: number;
  blueBans: ChampionPick[];
  redBans: ChampionPick[];
  bluePicks: ChampionPick[];
  redPicks: ChampionPick[];
  currentAction: 'ban' | 'pick';
  currentTeam: 'blue' | 'red';
  isFinalized: boolean;
}

export interface ChampionPick {
  championId: number;
  championName: string;
  championImage: string;
  splashUrl: string;
  playerName: string;
  position: string;
  completed: boolean;
  isActive: boolean;
}

export interface InGameState {
  gameTime: number;
  gameMode: string;
  mapTerrain: string;
  blueTeam: TeamState;
  redTeam: TeamState;
  players: PlayerState[];
  events: GameEventState[];
}

export interface TeamState {
  totalGold: number;
  totalKills: number;
  totalDeaths: number;
  towers: number;
  dragons: DragonKill[];
  barons: number;
  heralds: number;
  inhibitors: number;
}

export interface DragonKill {
  type: string;
  time: number;
}

export interface PlayerState {
  summonerName: string;
  riotId: string;
  championName: string;
  championId: string;
  team: 'blue' | 'red';
  position: string;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  creepScore: number;
  gold: number;
  items: ItemState[];
  isDead: boolean;
  respawnTimer: number;
  summonerSpells: {
    spell1: string;
    spell2: string;
  };
}

export interface ItemState {
  itemId: number;
  name: string;
  slot: number;
  count: number;
}

export interface GameEventState {
  id: number;
  type: string;
  time: number;
  data: Record<string, unknown>;
}

// === WebSocket Message Types ===

export type WSMessageType =
  | 'game_state_update'
  | 'champ_select_update'
  | 'config_update'
  | 'connection_status'
  | 'phase_change';

export interface WSMessage {
  type: WSMessageType;
  payload: unknown;
  timestamp: number;
}
