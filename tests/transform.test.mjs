// Sanity & Season 2026 economy test: feeds /allgamedata payloads through transformAllGameData
// and verifies alignment, gold conservation, and gold-data.json rules.
import assert from 'node:assert/strict';
import { transformAllGameData } from '../live-transform.js';
import { parseLcuTimelineMatch } from '../lcu-replay-timeline.js';
import {
  getPassiveGoldAtTime,
  getBaseKillGoldForLevel,
  getEpicObjectiveGold,
  getTurretDestructionEconomy,
  getTurretPlateGoldAtTime,
  getSupportEconomyForItems,
} from '../gold-economy.js';

const mkPlayer = (name, champ, team, position, kills, cs, raw = champ, level = 9, items = null) => ({
  championName: champ, rawChampionName: `game_character_displayname_${raw}`,
  isBot: false, isDead: false, level, position, respawnTimer: 0,
  riotId: `${name}#BR1`, riotIdGameName: name, riotIdTagLine: 'BR1', summonerName: name, team,
  scores: { assists: 1, creepScore: cs, deaths: 0, kills, wardScore: 5 },
  items: items ?? [{ itemID: 3006, count: 1, price: 1100, slot: 0, displayName: 'Boots' }],
});

const raw = {
  activePlayer: {},
  // Intentionally pass BOTTOM before TOP to verify lane alignment sorting
  allPlayers: [
    mkPlayer('Ruler', 'Ezreal', 'ORDER', 'BOTTOM', 1, 100),
    mkPlayer('Kiin', "Kai'Sa", 'ORDER', 'TOP', 2, 80, 'Kaisa'),
    mkPlayer('Bin', 'Gnar', 'CHAOS', 'TOP', 1, 90),
    mkPlayer('Viper', 'Ziggs', 'CHAOS', 'BOTTOM', 0, 85),
  ],
  events: { Events: [
    { EventID: 0, EventName: 'GameStart', EventTime: 0 },
    { EventID: 1, EventName: 'ChampionKill', EventTime: 250, KillerName: 'Kiin', Assisters: ['Ruler'] },
    { EventID: 2, EventName: 'DragonKill', EventTime: 400, KillerName: 'Kiin', DragonType: 'Hextech' },
    { EventID: 3, EventName: 'TurretKilled', EventTime: 500, KillerName: 'Minion_T200L0S1', TurretKilled: 'Turret_T2_R_03_A' },
  ] },
  gameData: { gameMode: 'CLASSIC', gameTime: 620.5, mapName: 'Map11', mapNumber: 11, mapTerrain: 'Default' },
};

const s = transformAllGameData(raw, '26.1.1');
assert.equal(s.blueTeam.totalKills, 3);
assert.equal(s.redTeam.totalKills, 1);
assert.equal(s.blueTeam.dragons.length, 1);
assert.equal(s.redTeam.towers, 0);
assert.equal(s.blueTeam.towers, 1); // T2 turret destroyed -> blue got it

// Blue players must be sorted TOP then BOTTOM, matching Red's TOP then BOTTOM
const blue = s.players.filter((p) => p.team === 'blue');
const red = s.players.filter((p) => p.team === 'red');
assert.equal(blue[0].summonerName, 'Kiin');
assert.equal(blue[0].championName, 'Kaisa');
assert.equal(blue[1].summonerName, 'Ruler');
assert.equal(red[0].summonerName, 'Bin');
assert.equal(red[1].summonerName, 'Viper');

// Total gold must reflect earned gold (start + passive + CS + events), not just 1100g items
assert.ok(blue[0].gold > 3000, `Expected Kiin earned gold > 3000, got ${blue[0].gold}`);
assert.equal(s.blueTeam.totalGold, blue.reduce((sum, p) => sum + p.gold, 0));
assert.equal(s.redTeam.totalGold, red.reduce((sum, p) => sum + p.gold, 0));
assert.equal(transformAllGameData({}, 'x'), null);

// 2. Direct Season 2026 formula checks via gold-economy.js
assert.deepEqual(getPassiveGoldAtTime(65, 'CLASSIC'), { startGold: 500, passiveGold: 0 });
assert.ok(Math.abs(getPassiveGoldAtTime(165, 'CLASSIC').passiveGold - 204) < 1e-6);
assert.deepEqual(getPassiveGoldAtTime(70, 'ARAM'), { startGold: 1400, passiveGold: 55 });

assert.equal(getBaseKillGoldForLevel(1), 300);
assert.equal(getBaseKillGoldForLevel(6), 300);
assert.equal(getBaseKillGoldForLevel(9), 330);
assert.equal(getBaseKillGoldForLevel(18), 420);

assert.deepEqual(getEpicObjectiveGold('DragonKill', false), { killerBonus: 25, globalPerPlayer: 0, cs: 4 });
assert.deepEqual(getEpicObjectiveGold('DragonKill', true), { killerBonus: 100, globalPerPlayer: 150, cs: 4 });
assert.deepEqual(getEpicObjectiveGold('HordeKill'), { killerBonus: 20, globalPerPlayer: 10, cs: 2 });
assert.deepEqual(getEpicObjectiveGold('BaronKill'), { killerBonus: 100, globalPerPlayer: 150, cs: 4 });

// Turret plate decay (Outer: 120 before 11:00 -> 110 at 12:00 -> floor 80 at 15:00+; Inner stays 120)
assert.equal(getTurretPlateGoldAtTime('Turret_T2_C_03_A', 600), 120);
assert.equal(getTurretPlateGoldAtTime('Turret_T2_C_03_A', 720), 110);
assert.equal(getTurretPlateGoldAtTime('Turret_T2_C_03_A', 960), 80);
assert.equal(getTurretPlateGoldAtTime('Turret_T2_C_02_A', 960), 120);
assert.equal(getTurretDestructionEconomy('Turret_T2_C_03_A', 600, false).localGold, 0);
assert.equal(getTurretDestructionEconomy('Turret_T2_C_03_A', 600, true).localGold, 600);
assert.equal(getTurretDestructionEconomy('Turret_T2_C_02_A', 600, false).globalPerPlayer, 25);

// Tier 3 support item passive 0.9 g/s check (9 GP10 in Patch 26.1)
const sup = getSupportEconomyForItems([{ itemID: 3870 }], 960, 'CLASSIC', { t1Start: 65, t2Start: 360, t3Start: 860 });
assert.equal(sup.questGold, 1200);
assert.ok(Math.abs(sup.passiveGp10 - ((360 - 65) * 0.3 + (860 - 360) * 0.5 + (960 - 860) * 0.9)) < 1e-6);

// 3. HordeKill global gold (+20g killer + 10g/teammate) & Bot Role Quest 7th-slot lump sum (+300g)
const hordeNoBot = {
  activePlayer: {},
  allPlayers: [
    mkPlayer('Oner', 'LeeSin', 'ORDER', 'JUNGLE', 0, 100, 'LeeSin', 9),
    mkPlayer('Gumayusi', 'Jhin', 'ORDER', 'BOTTOM', 0, 110, 'Jhin', 10, [{ itemID: 3006, count: 1, price: 1100, slot: 0 }]),
    mkPlayer('Canyon', 'Nidalee', 'CHAOS', 'JUNGLE', 0, 100, 'Nidalee', 9),
  ],
  events: { Events: [{ EventID: 1, EventName: 'HordeKill', EventTime: 500, KillerName: 'Oner' }] },
  gameData: { gameMode: 'CLASSIC', gameTime: 600, mapTerrain: 'Default' },
};
const stateBeforeSeventh = transformAllGameData(hordeNoBot, '26.1.1');
const gumaBefore = stateBeforeSeventh.players.find((p) => p.summonerName === 'Gumayusi').gold;

// Move Gumayusi boots to slot 6 (7th slot unlocked on Bot Role Quest completion -> +300g)
const hordeWithBotQuest = structuredClone(hordeNoBot);
hordeWithBotQuest.allPlayers[1].items = [{ itemID: 3006, count: 1, price: 1100, slot: 6 }];
const stateWithSeventh = transformAllGameData(hordeWithBotQuest, '26.1.1');
assert.equal(stateWithSeventh.players.find((p) => p.summonerName === 'Gumayusi').gold - gumaBefore, 300);

// Negative bounty devaluation: repeated victim kills without farming devalue kill reward toward 100g floor
const devalPayload = {
  activePlayer: {},
  allPlayers: [
    mkPlayer('Chovy', 'Ahri', 'ORDER', 'MIDDLE', 4, 150, 'Ahri', 6),
    mkPlayer('Bdd', 'Syndra', 'CHAOS', 'MIDDLE', 0, 0, 'Syndra', 6),
  ],
  events: { Events: [
    { EventID: 1, EventName: 'ChampionKill', EventTime: 200, KillerName: 'Chovy', VictimName: 'Bdd', Assisters: [] },
    { EventID: 2, EventName: 'ChampionKill', EventTime: 210, KillerName: 'Chovy', VictimName: 'Bdd', Assisters: [] },
    { EventID: 3, EventName: 'ChampionKill', EventTime: 220, KillerName: 'Chovy', VictimName: 'Bdd', Assisters: [] },
  ] },
  gameData: { gameMode: 'CLASSIC', gameTime: 225, mapTerrain: 'Default' },
};
const chovyNoKills = transformAllGameData({ ...devalPayload, events: { Events: [] } }, '26.1.1').players[0].gold;
const chovyAfter3 = transformAllGameData(devalPayload, '26.1.1').players[0].gold;
// 1st death = 300g, 2nd ~= 214.3g, 3rd ~= 153.1g -> ~667g (significantly below old 3*300 or static 900)
assert.ok(chovyAfter3 - chovyNoKills >= 660 && chovyAfter3 - chovyNoKills <= 675, `Expected ~667g devalued kills, got ${chovyAfter3 - chovyNoKills}`);

// DragonKill side & element attribution checks (including RiotID #TAG, case mismatch, and pet assister fallback)
const drakePayload = {
  activePlayer: {},
  allPlayers: [
    mkPlayer('Kiin', 'Kaisa', 'ORDER', 'TOP', 0, 100),
    mkPlayer('Ruler', 'Ezreal', 'ORDER', 'BOTTOM', 0, 100),
    mkPlayer('Bin', 'Gnar', 'CHAOS', 'TOP', 0, 100),
    mkPlayer('Viper', 'Ziggs', 'CHAOS', 'BOTTOM', 0, 100),
  ],
  events: { Events: [
    { EventID: 1, EventName: 'DragonKill', EventTime: 320, KillerName: 'Kiin#BR1', DragonType: 'Chemtech', Assisters: [] },
    { EventID: 2, EventName: 'DragonKill', EventTime: 650, KillerName: 'bin', DragonType: 'Fire', Assisters: [] },
    { EventID: 3, EventName: 'DragonKill', EventTime: 980, KillerName: 'Voidspawn', DragonType: 'Water', Assisters: ['Viper'] },
  ] },
  gameData: { gameMode: 'CLASSIC', gameTime: 1000, mapName: 'Map11', mapNumber: 11, mapTerrain: 'Chemtech' },
};
const drakeState = transformAllGameData(drakePayload, '26.1.1');
assert.deepEqual(drakeState.blueTeam.dragons, [{ type: 'Chemtech', time: 320 }]);
assert.deepEqual(drakeState.redTeam.dragons, [{ type: 'Fire', time: 650 }, { type: 'Water', time: 980 }]);

// Replay rewind: duplicated EventID/timestamps and future dragons past gameTime must not appear
const rewindPayload = {
  ...drakePayload,
  events: { Events: [
    ...drakePayload.events.Events,
    { EventID: 99, EventName: 'DragonKill', EventTime: 321, KillerName: 'Kiin', DragonType: 'Chemtech', Assisters: [] },
    { EventID: 100, EventName: 'DragonKill', EventTime: 1300, KillerName: 'Bin', DragonType: 'Earth', Assisters: [] },
  ] },
};
const rewindState = transformAllGameData(rewindPayload, '26.1.1');
assert.deepEqual(rewindState.blueTeam.dragons, [{ type: 'Chemtech', time: 320 }]);
assert.deepEqual(rewindState.redTeam.dragons, [{ type: 'Fire', time: 650 }, { type: 'Water', time: 980 }]);

// LCU Replay Timeline fallback: supplies exact dragons/barons/towers by timestamp when /allgamedata omits DragonKill
const parsedTimeline = parseLcuTimelineMatch(
  {
    gameId: 3301209216,
    participants: [
      { participantId: 2, teamId: 100 },
      { participantId: 7, teamId: 200 },
    ],
  },
  {
    frames: [
      {
        events: [
          { type: 'ELITE_MONSTER_KILL', monsterType: 'DRAGON', monsterSubType: 'HEXTECH_DRAGON', killerId: 2, timestamp: 389577 },
          { type: 'ELITE_MONSTER_KILL', monsterType: 'DRAGON', monsterSubType: 'FIRE_DRAGON', killerId: 7, timestamp: 710720 },
          { type: 'ELITE_MONSTER_KILL', monsterType: 'BARON_NASHOR', killerId: 2, timestamp: 1531778 },
          { type: 'BUILDING_KILL', buildingType: 'TOWER_BUILDING', teamId: 200, timestamp: 964559 },
        ],
      },
    ],
  },
);
assert.equal(parsedTimeline.dragons.length, 2);

const replayNoApiEvents = {
  ...drakePayload,
  events: { Events: [{ EventID: 0, EventName: 'GameStart', EventTime: 0 }] },
  gameData: { gameMode: 'CLASSIC', gameTime: 395.8, mapName: 'Map11', mapNumber: 11, mapTerrain: 'Default' },
};
const at395 = transformAllGameData(replayNoApiEvents, '26.1.1', null, parsedTimeline);
assert.deepEqual(at395.blueTeam.dragons, [{ type: 'Hextech', time: 389.577 }]);
assert.deepEqual(at395.redTeam.dragons, []);
assert.equal(at395.blueTeam.towers, 0);

const at720 = transformAllGameData({ ...replayNoApiEvents, gameData: { ...replayNoApiEvents.gameData, gameTime: 720 } }, '26.1.1', null, parsedTimeline);
assert.deepEqual(at720.blueTeam.dragons, [{ type: 'Hextech', time: 389.577 }]);
assert.deepEqual(at720.redTeam.dragons, [{ type: 'Fire', time: 710.72 }]);

const at380Rewind = transformAllGameData({ ...replayNoApiEvents, gameData: { ...replayNoApiEvents.gameData, gameTime: 380 } }, '26.1.1', null, parsedTimeline);
assert.deepEqual(at380Rewind.blueTeam.dragons, []);
assert.deepEqual(at380Rewind.redTeam.dragons, []);

console.log('transform OK', JSON.stringify({
  blueTotal: s.blueTeam.totalGold,
  redTotal: s.redTeam.totalGold,
  topDiff: blue[0].gold - red[0].gold,
  botDiff: blue[1].gold - red[1].gold,
}));
