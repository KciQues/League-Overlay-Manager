// Sanity test: feeds a payload shaped like the real /allgamedata response
// (spectator mode: empty activePlayer, new riotId fields) through the transform.
import assert from 'node:assert/strict';
import { transformAllGameData } from '../live-transform.js';

const mkPlayer = (name, champ, team, kills, raw = champ) => ({
  championName: champ, rawChampionName: `game_character_displayname_${raw}`,
  isBot: false, isDead: false, level: 9, position: 'MIDDLE', respawnTimer: 0,
  riotId: `${name}#BR1`, riotIdGameName: name, riotIdTagLine: 'BR1', summonerName: name, team,
  scores: { assists: 1, creepScore: 80, deaths: 0, kills, wardScore: 5 },
  items: [{ itemID: 3006, count: 1, price: 1100, slot: 0, displayName: 'Boots' }],
});

const raw = {
  activePlayer: {},
  allPlayers: [mkPlayer('Kiin', "Kai'Sa", 'ORDER', 2, 'Kaisa'), mkPlayer('Bin', 'Gnar', 'CHAOS', 1)],
  events: { Events: [
    { EventID: 0, EventName: 'GameStart', EventTime: 0 },
    { EventID: 1, EventName: 'DragonKill', EventTime: 400, KillerName: 'Kiin', DragonType: 'Hextech' },
    { EventID: 2, EventName: 'TurretKilled', EventTime: 500, KillerName: 'Minion_T200L0S1', TurretKilled: 'Turret_T2_R_03_A' },
  ] },
  gameData: { gameMode: 'CLASSIC', gameTime: 620.5, mapName: 'Map11', mapNumber: 11, mapTerrain: 'Default' },
};

const s = transformAllGameData(raw, '15.1.1');
assert.equal(s.blueTeam.totalKills, 2);
assert.equal(s.redTeam.totalKills, 1);
assert.equal(s.blueTeam.dragons.length, 1);
assert.equal(s.redTeam.towers, 0);
assert.equal(s.blueTeam.towers, 1); // T2 turret destroyed -> blue got it
assert.equal(s.players[0].team, 'blue');
assert.equal(s.players[0].championName, 'Kaisa');
assert.equal(transformAllGameData({}, 'x'), null);
console.log('transform OK', JSON.stringify(s.blueTeam));
