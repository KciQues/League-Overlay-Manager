// Sanity test: feeds a payload shaped like the real /allgamedata response
// (spectator mode: empty activePlayer, new riotId fields) through the transform.
import assert from 'node:assert/strict';
import { transformAllGameData } from '../live-transform.js';

const mkPlayer = (name, champ, team, position, kills, cs, raw = champ) => ({
  championName: champ, rawChampionName: `game_character_displayname_${raw}`,
  isBot: false, isDead: false, level: 9, position, respawnTimer: 0,
  riotId: `${name}#BR1`, riotIdGameName: name, riotIdTagLine: 'BR1', summonerName: name, team,
  scores: { assists: 1, creepScore: cs, deaths: 0, kills, wardScore: 5 },
  items: [{ itemID: 3006, count: 1, price: 1100, slot: 0, displayName: 'Boots' }],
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

const s = transformAllGameData(raw, '15.1.1');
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
console.log('transform OK', JSON.stringify({
  blueTotal: s.blueTeam.totalGold,
  redTotal: s.redTeam.totalGold,
  topDiff: blue[0].gold - red[0].gold,
  botDiff: blue[1].gold - red[1].gold,
}));
