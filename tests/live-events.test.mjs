import assert from 'node:assert/strict';
import net from 'node:net';
import { SpectatorLiveEventsReader, unitGoldForVictim, unitCsForVictim } from '../live-events.js';
import { transformAllGameData } from '../live-transform.js';

function assertTeamMatchesPlayerSum(state) {
  const blueSum = state.players.filter((p) => p.team === 'blue').reduce((s, p) => s + p.gold, 0);
  const redSum = state.players.filter((p) => p.team === 'red').reduce((s, p) => s + p.gold, 0);
  assert.equal(state.blueTeam.totalGold, blueSum, 'blueTeam.totalGold must equal sum of blue player golds');
  assert.equal(state.redTeam.totalGold, redSum, 'redTeam.totalGold must equal sum of red player golds');
}

// 1. Unit bounty & CS table checks (Season 2026 values from gold-data.json)
assert.equal(unitGoldForVictim('SRU_OrderMinionMelee', 150), 20);
assert.equal(unitGoldForVictim('SRU_ChaosMinionRanged', 150), 14);
assert.equal(unitGoldForVictim('SRU_OrderMinionSiege', 150), 51);  // 50 + floor((150-30)/90) = 51
assert.equal(unitGoldForVictim('SRU_OrderMinionSiege', 1200), 63); // 50 + floor((1200-30)/90) = 63
assert.equal(unitGoldForVictim('SRU_Gromp', 200), 80);
assert.equal(unitGoldForVictim('SRU_Blue', 200), 90);
assert.equal(unitGoldForVictim('SRU_Murkwolf', 200) + 2 * unitGoldForVictim('SRU_Murkwolf_Mini', 200), 85);
assert.equal(unitGoldForVictim('SRU_Razorbeak', 200) + 5 * unitGoldForVictim('SRU_Razorbeak_Mini', 200), 75);
assert.equal(unitGoldForVictim('SRU_Krug', 200) + unitGoldForVictim('SRU_KrugMini', 200) + 6 * unitGoldForVictim('SRU_KrugMiniMini', 200), 109);
assert.equal(unitGoldForVictim('Sru_Crab', 200, { avgChampionLevel: 1 }), 55);
assert.equal(unitGoldForVictim('Sru_Crab', 1800, { avgChampionLevel: 18 }), 121);
assert.equal(unitGoldForVictim('SightWard', 200), 30);
assert.equal(unitGoldForVictim('YellowTrinket', 200), 10);
assert.equal(unitGoldForVictim('SRU_Dragon_Air', 500), 0); // Handled cleanly via dragon dedupe

assert.equal(unitCsForVictim('SRU_OrderMinionMelee'), 1);
assert.equal(unitCsForVictim('HA_ChaosMinionRanged'), 1);
assert.equal(unitCsForVictim('SRU_Gromp'), 4);
assert.equal(unitCsForVictim('SightWard'), 0);
assert.equal(unitCsForVictim('SRU_Horde_Mini'), 0);
assert.equal(unitCsForVictim('SRU_Horde'), 2);
const raptorsTotal = unitCsForVictim('SRU_Razorbeak') + 5 * unitCsForVictim('SRU_Razorbeak_Mini');
const krugsTotal = unitCsForVictim('SRU_Krug') + unitCsForVictim('SRU_KrugMini') + 6 * unitCsForVictim('SRU_KrugMiniMini');
const wolvesTotal = unitCsForVictim('SRU_Murkwolf') + 2 * unitCsForVictim('SRU_Murkwolf_Mini');
assert.ok(Math.abs(raptorsTotal - 4) < 1e-6, `Raptors total CS ${raptorsTotal}`);
assert.ok(Math.abs(krugsTotal - 4) < 1e-6, `Krugs total CS ${krugsTotal}`);
assert.equal(wolvesTotal, 4);

// 2. TCP stream + all gold forms (minions, ward assist, shared & lane plates, explicit champion bounty,
//    direct gold grants, epic monsters + dedupe) credited to BOTH player.gold and team.totalGold
await new Promise((resolve, reject) => {
  const server = net.createServer((socket) => {
    socket.write(
      JSON.stringify({ EventName: 'OnKill', EventID: 1, EventTime: 622, source: 'Kiin', other: 'SRU_ChaosMinionSiege' }) + '\n' +
      JSON.stringify({ EventName: 'OnDie', EventID: 2, EventTime: 622, source: 'SRU_ChaosMinionSiege', other: 'Kiin' }) + '\n' +
      JSON.stringify({ EventName: 'OnKill', EventID: 1, EventTime: 622, source: 'Kiin', other: 'SRU_ChaosMinionSiege' }) + '\n' +
      JSON.stringify({ EventName: 'OnKill', EventID: 3, EventTime: 625, EventData: { KillerName: 'Bin', VictimName: 'SRU_OrderMinionRanged' } }) + '\n' +
      // Explicit champion kill bounty overrides base estimate
      JSON.stringify({ EventName: 'OnKill', EventID: 4, EventTime: 626, EventData: { KillerName: 'Kiin', VictimName: 'Bin', GoldEarned: 750 } }) + '\n' +
      // Shared turret plate between Blue ADC & Support (62.5 each = 125 total)
      JSON.stringify({ EventName: 'OnTurretPlateDestroyed', EventID: 5, EventTime: 628, EventData: { KillerName: 'Ruler', Assisters: ['Duro'], Turret: 'Turret_T2_R_01_A', GoldEarned: 125 } }) + '\n' +
      // Unattributed turret plate on Blue Top outer turret -> goes to Red Top (Bin)
      JSON.stringify({ EventName: 'OnTurretPlateDestroyed', EventID: 6, EventTime: 629, EventData: { Turret: 'Turret_T1_L_01_A', GoldEarned: 125 } }) + '\n' +
      // Direct gold grant event + ward kill with spotter assist
      JSON.stringify({ EventName: 'OnGainGold', EventID: 7, EventTime: 630, EventData: { KillerName: 'Duro', Amount: 45 } }) + '\n' +
      JSON.stringify({ EventName: 'OnKill', EventID: 8, EventTime: 631, EventData: { KillerName: 'Ruler', VictimName: 'SightWard', Assisters: ['Duro'] } }) + '\n' +
      // Spectator dragon before /allgamedata receives DragonKill (Season 2026 elemental dragon = 25g default from gold-data.json)
      JSON.stringify({ EventName: 'OnKillDragon_Spectator', EventID: 9, EventTime: 635, EventData: { KillerName: 'Kiin' } }) + '\n',
    );
  });

  server.on('error', reject);
  server.listen(0, '127.0.0.1', async () => {
    const { port } = server.address();
    const reader = new SpectatorLiveEventsReader(port);

    const mkP = (name, champ, team, pos, cs, items = []) => ({
      championName: champ,
      rawChampionName: `game_character_displayname_${champ}`,
      isDead: false,
      level: 9,
      position: pos,
      respawnTimer: 0,
      riotId: `${name}#BR1`,
      riotIdGameName: name,
      summonerName: name,
      team,
      scores: { assists: 0, creepScore: cs, deaths: 0, kills: 0 },
      items,
    });

    const payload = {
      activePlayer: {},
      allPlayers: [
        mkP('Kiin', 'Kaisa', 'ORDER', 'TOP', 80),
        mkP('Ruler', 'Ezreal', 'ORDER', 'BOTTOM', 100),
        mkP('Duro', 'Karma', 'ORDER', 'UTILITY', 15, [{ itemID: 3870, count: 1, price: 400, slot: 0 }]),
        mkP('Bin', 'Gnar', 'CHAOS', 'TOP', 80),
      ],
      events: {
        Events: [
          { EventID: 0, EventName: 'GameStart', EventTime: 0 },
          { EventID: 10, EventName: 'ChampionKill', EventTime: 626, KillerName: 'Kiin', VictimName: 'Bin', Assisters: [] },
        ],
      },
      gameData: { gameMode: 'CLASSIC', gameTime: 635, mapTerrain: 'Default' },
    };

    try {
      reader.syncPlayers(payload.allPlayers);
      // Snapshot baseline CS before events fire
      const baselineState = transformAllGameData(payload, '15.1.1');
      assertTeamMatchesPlayerSum(baselineState);

      reader.start();
      await new Promise((r) => setTimeout(r, 150));

      const withLiveEvents = transformAllGameData(payload, '15.1.1', reader);
      assertTeamMatchesPlayerSum(withLiveEvents);

      const getPlayer = (state, name) => state.players.find((p) => p.summonerName === name);
      const getGold = (state, name) => getPlayer(state, name).gold;

      // Exact real-time CS on all players (without Riot's 10-by-10 floor limit):
      // Kiin: 80 + 1 siege + 4 dragon = 85; Ruler: 100 + 0 ward = 100; Bin: 80 + 1 ranged = 81
      assert.equal(getPlayer(withLiveEvents, 'Kiin').creepScore, 85);
      assert.equal(getPlayer(withLiveEvents, 'Ruler').creepScore, 100);
      assert.equal(getPlayer(withLiveEvents, 'Bin').creepScore, 81);

      // Kiin: +56g siege (t=622 -> 50 + 6) +420g shutdown override (750 vs 330 L9 base) +25g dragon = +501g
      assert.equal(getGold(withLiveEvents, 'Kiin') - getGold(baselineState, 'Kiin'), 501);
      // Ruler: +62.5 shared plate + 30g ward = +92.5 -> rounded +92 or +93
      const rulerDelta = getGold(withLiveEvents, 'Ruler') - getGold(baselineState, 'Ruler');
      assert.ok(rulerDelta === 92 || rulerDelta === 93, `Unexpected Ruler delta ${rulerDelta}`);
      // Duro: +62.5 shared plate + 45g direct gold + 30g ward reveal assist (100% bounty) = +137.5 -> rounded +137 or +138
      const duroDelta = getGold(withLiveEvents, 'Duro') - getGold(baselineState, 'Duro');
      assert.ok(duroDelta === 137 || duroDelta === 138, `Unexpected Duro delta ${duroDelta}`);
      // Bin: +14g ranged minion + 125g top plate = +139g
      assert.equal(getGold(withLiveEvents, 'Bin') - getGold(baselineState, 'Bin'), 139);

      // Once /allgamedata receives DragonKill at 635, must NOT double-count dragon gold OR duplicate dragon icons
      payload.events.Events.push({ EventID: 11, EventName: 'DragonKill', EventTime: 635, KillerName: 'Kiin', DragonType: 'Air' });
      const afterMirror = transformAllGameData(payload, '15.1.1', reader);
      assertTeamMatchesPlayerSum(afterMirror);
      assert.equal(getGold(afterMirror, 'Kiin'), getGold(withLiveEvents, 'Kiin'));
      assert.deepEqual(afterMirror.blueTeam.dragons, [{ type: 'Air', time: 635 }]);

      // If LiveEvents sees OnKill SRU_Dragon_Chemtech without /allgamedata DragonKill, Blue/Red dragons still update
      reader.feedEvent({ EventName: 'OnKill', EventID: 99, EventTime: 640, EventData: { KillerName: 'Bin', VictimName: 'SRU_Dragon_Chemtech' } });
      payload.gameData.gameTime = 642;
      const withTcpDragon = transformAllGameData(payload, '15.1.1', reader);
      assert.deepEqual(withTcpDragon.redTeam.dragons, [{ type: 'Chemtech', time: 640 }]);

      reader.stop();
      server.close();
      console.log('LiveEvents TCP + Gold tests OK', {
        blueTotal: afterMirror.blueTeam.totalGold,
        redTotal: afterMirror.redTeam.totalGold,
        kiinDelta: getGold(withLiveEvents, 'Kiin') - getGold(baselineState, 'Kiin'),
        binDelta: getGold(withLiveEvents, 'Bin') - getGold(baselineState, 'Bin'),
      });
      resolve();
    } catch (err) {
      reader.stop();
      server.close();
      reject(err);
    }
  });
});

// 3. Direct CS unit-by-unit tracking (no 10-by-10 delay, mid-game calibration, dedupe, no minion tracker leak)
{
  const reader = new SpectatorLiveEventsReader();
  const mkPlayer = (name, team, pos, cs) => ({
    championName: name === 'Kiin' ? 'Kaisa' : 'Gnar',
    rawChampionName: `game_character_displayname_${name === 'Kiin' ? 'Kaisa' : 'Gnar'}`,
    isDead: false,
    level: 1,
    position: pos,
    respawnTimer: 0,
    riotId: `${name}#BR1`,
    riotIdGameName: name,
    summonerName: name,
    team,
    scores: { assists: 0, creepScore: cs, deaths: 0, kills: 0 },
    items: [],
  });

  const statePayload = {
    activePlayer: {},
    allPlayers: [mkPlayer('Kiin', 'ORDER', 'TOP', 0), mkPlayer('Bin', 'CHAOS', 'TOP', 80)],
    events: { Events: [{ EventID: 0, EventName: 'GameStart', EventTime: 0 }] },
    gameData: { gameMode: 'CLASSIC', gameTime: 100, mapTerrain: 'Default' },
  };

  reader.syncPlayers(statePayload.allPlayers, statePayload.gameData.gameTime);

  // Minion-vs-minion kill must not create phantom champion trackers
  reader.feedEvent({ EventName: 'OnKill', EventID: 100, EventTime: 101, source: 'SRU_OrderMinionMelee_99', other: 'SRU_ChaosMinionRanged_42' });
  assert.equal(reader.trackers.length, 2);

  // Early game: 1 -> 2 -> 3 CS while Riot API still reports 0
  reader.feedEvent({ EventName: 'OnKill', EventID: 101, EventTime: 102, source: 'Kiin', other: 'SRU_ChaosMinionMelee' });
  assert.equal(transformAllGameData(statePayload, '15.1.1', reader).players.find((p) => p.summonerName === 'Kiin').creepScore, 1);

  reader.feedEvent({ EventName: 'OnKill', EventID: 102, EventTime: 103, source: 'Kiin', other: 'SRU_ChaosMinionRanged' });
  assert.equal(transformAllGameData(statePayload, '15.1.1', reader).players.find((p) => p.summonerName === 'Kiin').creepScore, 2);

  // Full Raptor camp (+4 exact CS) + duplicate Dragon events (+4 CS once, not +8)
  reader.feedEvent({ EventName: 'OnKill', EventID: 103, EventTime: 104, source: 'Kiin', other: 'SRU_Razorbeak' });
  for (let i = 0; i < 5; i++) {
    reader.feedEvent({ EventName: 'OnKill', EventID: 104 + i, EventTime: 105 + i * 0.1, source: 'Kiin', other: 'SRU_Razorbeak_Mini' });
  }
  assert.equal(transformAllGameData(statePayload, '15.1.1', reader).players.find((p) => p.summonerName === 'Kiin').creepScore, 6);

  reader.feedEvent({ EventName: 'OnKill', EventID: 110, EventTime: 110, source: 'Kiin', other: 'SRU_Dragon_Air' });
  reader.feedEvent({ EventName: 'OnKillDragon_Spectator', EventID: 111, EventTime: 110.1, KillerName: 'Kiin' });
  assert.equal(transformAllGameData(statePayload, '15.1.1', reader).players.find((p) => p.summonerName === 'Kiin').creepScore, 10);

  // Mid-game attach for Bin (true CS was 87 when API showed 80):
  // After 3 kills -> /allgamedata jumps from 80 to 90 -> auto-calibrates to 90, next kill shows 91
  for (let i = 0; i < 3; i++) {
    reader.feedEvent({ EventName: 'OnKill', EventID: 200 + i, EventTime: 115 + i, source: 'Bin', other: 'SRU_OrderMinionMelee' });
  }
  statePayload.allPlayers[1].scores.creepScore = 90;
  statePayload.gameData.gameTime = 118;
  assert.equal(transformAllGameData(statePayload, '15.1.1', reader).players.find((p) => p.summonerName === 'Bin').creepScore, 90);

  reader.feedEvent({ EventName: 'OnKill', EventID: 205, EventTime: 119, source: 'Bin', other: 'SRU_OrderMinionMelee' });
  assert.equal(transformAllGameData(statePayload, '15.1.1', reader).players.find((p) => p.summonerName === 'Bin').creepScore, 91);

  console.log('LiveEvents tests OK (CS unit-by-unit + mid-game calibration + dedupe verified)');
}

// 4. Patch 26.1 LiveEvents economy: decaying plates (no double count on TurretKilled),
//    Voidgrub global gold (+20g killer + 10g team), and Bot Role Quest live progression
{
  const reader = new SpectatorLiveEventsReader();
  const mkP = (name, champ, team, pos, cs, items = []) => ({
    championName: champ,
    rawChampionName: `game_character_displayname_${champ}`,
    isDead: false,
    level: 6,
    position: pos,
    respawnTimer: 0,
    riotId: `${name}#BR1`,
    riotIdGameName: name,
    summonerName: name,
    team,
    scores: { assists: 0, creepScore: cs, deaths: 0, kills: 0 },
    items,
  });

  const payload = {
    activePlayer: {},
    allPlayers: [
      mkP('Gumayusi', 'Jhin', 'ORDER', 'BOTTOM', 100, [{ itemID: 3006, count: 1, price: 1100, slot: 0 }]),
      mkP('Keria', 'Thresh', 'ORDER', 'UTILITY', 15, []),
      mkP('Viper', 'Ziggs', 'CHAOS', 'BOTTOM', 90, []),
    ],
    events: { Events: [{ EventID: 0, EventName: 'GameStart', EventTime: 0 }] },
    gameData: { gameMode: 'CLASSIC', gameTime: 600, mapTerrain: 'Default' },
  };

  reader.syncPlayers(payload.allPlayers, 600, 'CLASSIC', payload.events.Events);
  const startState = transformAllGameData(payload, '26.1.1', reader);
  const guma0 = startState.players.find((p) => p.summonerName === 'Gumayusi').gold;
  const keria0 = startState.players.find((p) => p.summonerName === 'Keria').gold;

  // Outer plate without explicit gold at 600s = 120g; Voidgrub spectator hook = +20g killer + 10g global
  reader.feedEvent({ EventName: 'OnTurretPlateDestroyed', EventID: 301, EventTime: 600, EventData: { KillerName: 'Gumayusi', Turret: 'Turret_T2_R_03_A' } });
  reader.feedEvent({ EventName: 'OnKillWorm_Spectator', EventID: 302, EventTime: 600, EventData: { KillerName: 'Keria' } });

  const afterPlateAndGrub = transformAllGameData(payload, '26.1.1', reader);
  assert.equal(afterPlateAndGrub.players.find((p) => p.summonerName === 'Gumayusi').gold - guma0, 130); // 120 plate + 10 grub global
  assert.equal(afterPlateAndGrub.players.find((p) => p.summonerName === 'Keria').gold - keria0, 30);    // 20 grub + 10 grub global
  assertTeamMatchesPlayerSum(afterPlateAndGrub);

  // Outer plate decay at 720s (110g) and 960s (80g floor) + TurretKilled must not double-count plates
  reader.feedEvent({ EventName: 'OnTurretPlateDestroyed', EventID: 303, EventTime: 720, EventData: { KillerName: 'Gumayusi', Turret: 'Turret_T2_R_03_A' } });
  reader.feedEvent({ EventName: 'OnTurretPlateDestroyed', EventID: 304, EventTime: 960, EventData: { KillerName: 'Gumayusi', Turret: 'Turret_T2_R_03_A' } });
  payload.events.Events.push({ EventID: 305, EventName: 'TurretKilled', EventTime: 960, KillerName: 'Gumayusi', TurretKilled: 'Turret_T2_R_03_A', Assisters: [] });
  payload.events.Events.push({ EventID: 306, EventName: 'HordeKill', EventTime: 600, KillerName: 'Keria' });

  const afterTower = transformAllGameData(payload, '26.1.1', reader);
  const afterTowerPassive = transformAllGameData({ ...payload, events: { Events: [{ EventID: 0, EventName: 'GameStart', EventTime: 0 }] } }, '26.1.1');
  assertTeamMatchesPlayerSum(afterTower);

  // Verify Guma did not get double-counted for Horde or 600g fallback plate pool on TurretKilled:
  // Gumayusi extra over empty-events at 600s: 120 + 110 + 80 plates + 50 outer global + 300 first turret + 10 grub global = +670
  assert.equal(
    afterTower.players.find((p) => p.summonerName === 'Gumayusi').gold -
    afterTowerPassive.players.find((p) => p.summonerName === 'Gumayusi').gold,
    670,
  );

  // Bot Role Quest unlocks live when Jhin gets 7th slot -> +300g, next melee = +22g, next takedown = +40g bonus
  payload.allPlayers[0].items = [{ itemID: 3006, count: 1, price: 1100, slot: 6 }];
  const gumaPreQuest = transformAllGameData({ ...payload, gameData: { ...payload.gameData } }, '26.1.1', reader);
  const baseGumaQuest = gumaPreQuest.players.find((p) => p.summonerName === 'Gumayusi').gold;

  reader.feedEvent({ EventName: 'OnKill', EventID: 307, EventTime: 605, source: 'Gumayusi', other: 'SRU_ChaosMinionMelee' });
  payload.allPlayers[0].scores.kills = 1;
  const gumaAfterMinionAndKill = transformAllGameData(payload, '26.1.1', reader).players.find((p) => p.summonerName === 'Gumayusi').gold;
  assert.equal(gumaAfterMinionAndKill - baseGumaQuest, 22 + 40); // 20g melee + 2g bot quest + 40g takedown bonus

  console.log('Season 2026 Patch 26.1 LiveEvents economy checks OK');
}
