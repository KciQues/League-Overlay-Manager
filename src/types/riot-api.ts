// ============================================
// Riot API Types - League of Legends
// ============================================

// === LCU API Types (Champion Select) ===

export interface LCUCredentials {
  port: number;
  password: string;
  protocol: string;
  pid: number;
}

export interface ChampSelectSession {
  gameId: number;
  timer: ChampSelectTimer;
  actions: ChampSelectAction[][];
  myTeam: ChampSelectPlayer[];
  theirTeam: ChampSelectPlayer[];
  bans: ChampSelectBans;
  localPlayerCellId: number;
  isSpectating: boolean;
  benchChampionIds: number[];
  benchEnabled: boolean;
}

export interface ChampSelectTimer {
  adjustedTimeLeftInPhase: number;
  internalNowInEpochMs: number;
  isInfinite: boolean;
  phase: ChampSelectPhase;
  totalTimeInPhase: number;
}

export type ChampSelectPhase =
  | 'PLANNING'
  | 'BAN_PICK'
  | 'FINALIZATION'
  | 'GAME_STARTING';

export interface ChampSelectAction {
  actorCellId: number;
  championId: number;
  completed: boolean;
  id: number;
  isAllyAction: boolean;
  isInProgress: boolean;
  pickTurn: number;
  type: 'ban' | 'pick';
}

export interface ChampSelectPlayer {
  cellId: number;
  championId: number;
  championPickIntent: number;
  assignedPosition: string;
  summonerId: number;
  spell1Id: number;
  spell2Id: number;
  selectedSkinId: number;
  nameVisibilityType: string;
  puuid: string;
}

export interface ChampSelectBans {
  myTeamBans: number[];
  theirTeamBans: number[];
  numBans: number;
}

// === Live Client Data API Types (In-Game) ===

export interface AllGameData {
  activePlayer: ActivePlayer;
  allPlayers: PlayerData[];
  events: GameEvents;
  gameData: GameStats;
}

export interface ActivePlayer {
  summonerName: string;
  level: number;
  currentGold: number;
  fullRunes: FullRunes;
  abilities: Abilities;
  championStats: ChampionStats;
}

export interface FullRunes {
  generalRunes: Rune[];
  keystone: Rune;
  primaryRuneTree: RuneTree;
  secondaryRuneTree: RuneTree;
  statRunes: StatRune[];
}

export interface Rune {
  displayName: string;
  id: number;
  rawDescription: string;
  rawDisplayName: string;
}

export interface RuneTree {
  displayName: string;
  id: number;
  rawDescription: string;
  rawDisplayName: string;
}

export interface StatRune {
  id: number;
  rawDescription: string;
}

export interface Abilities {
  [key: string]: Ability;
}

export interface Ability {
  abilityLevel: number;
  displayName: string;
  id: string;
  rawDescription: string;
  rawDisplayName: string;
}

export interface ChampionStats {
  abilityHaste: number;
  abilityPower: number;
  armor: number;
  armorPenetrationFlat: number;
  armorPenetrationPercent: number;
  attackDamage: number;
  attackRange: number;
  attackSpeed: number;
  bonusArmorPenetrationPercent: number;
  bonusMagicPenetrationPercent: number;
  critChance: number;
  critDamage: number;
  currentHealth: number;
  healShieldPower: number;
  healthRegenRate: number;
  lifeSteal: number;
  magicLethality: number;
  magicPenetrationFlat: number;
  magicPenetrationPercent: number;
  magicResist: number;
  maxHealth: number;
  moveSpeed: number;
  omnivamp: number;
  physicalLethality: number;
  physicalVamp: number;
  resourceMax: number;
  resourceRegenRate: number;
  resourceType: string;
  resourceValue: number;
  spellVamp: number;
  tenacity: number;
}

export interface PlayerData {
  championName: string;
  isBot: boolean;
  isDead: boolean;
  items: ItemData[];
  level: number;
  position: string;
  rawChampionName: string;
  rawSkinName: string;
  respawnTimer: number;
  riotId: string;
  riotIdGameName: string;
  riotIdTagLine: string;
  runes: PlayerRunes;
  scores: PlayerScores;
  skinID: number;
  skinName: string;
  summonerName: string;
  summonerSpells: SummonerSpells;
  team: TeamID;
}

export type TeamID = 'ORDER' | 'CHAOS';

export interface ItemData {
  canUse: boolean;
  consumable: boolean;
  count: number;
  displayName: string;
  itemID: number;
  price: number;
  rawDescription: string;
  rawDisplayName: string;
  slot: number;
}

export interface PlayerRunes {
  keystone: Rune;
  primaryRuneTree: RuneTree;
  secondaryRuneTree: RuneTree;
}

export interface PlayerScores {
  assists: number;
  creepScore: number;
  deaths: number;
  kills: number;
  wardScore: number;
}

export interface SummonerSpells {
  summonerSpellOne: SummonerSpell;
  summonerSpellTwo: SummonerSpell;
}

export interface SummonerSpell {
  displayName: string;
  rawDescription: string;
  rawDisplayName: string;
}

export interface GameEvents {
  Events: GameEvent[];
}

export interface GameEvent {
  EventID: number;
  EventName: string;
  EventTime: number;
  // Optional fields depending on event type
  KillerName?: string;
  VictimName?: string;
  Assisters?: string[];
  Stolen?: string;
  DragonType?: string;
  TurretKilled?: string;
  InhibKilled?: string;
  Acer?: string;
  AcingTeam?: string;
  Recipient?: string;
}

export interface GameStats {
  gameMode: string;
  gameTime: number;
  mapName: string;
  mapNumber: number;
  mapTerrain: string;
}

// === Data Dragon Types ===

export interface ChampionInfo {
  id: string;
  key: string;
  name: string;
  title: string;
  image: ImageInfo;
}

export interface ImageInfo {
  full: string;
  sprite: string;
  group: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ItemInfo {
  name: string;
  description: string;
  image: ImageInfo;
  gold: {
    base: number;
    purchasable: boolean;
    total: number;
    sell: number;
  };
}

export interface DataDragonVersions {
  versions: string[];
}
