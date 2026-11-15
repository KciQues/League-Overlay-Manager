// Converts the raw Live Client Data payload (/allgamedata) into the
// normalised InGameState consumed by the manager UI and the overlays.

const DDRAGON_FIXES = { Fiddlesticks: 'FiddleSticks' };
const POSITION_ORDER = { TOP: 0, JUNGLE: 1, MIDDLE: 2, BOTTOM: 3, UTILITY: 4 };
const SUPPORT_ITEM_IDS = new Set([3865, 3866, 3867, 3869, 3870, 3871, 3876, 3877]);

function ddragonId(p) {
  const raw = String(p.rawChampionName || '').replace('game_character_displayname_', '');
  const id = raw || String(p.championName || '').replace(/[^a-zA-Z0-9]/g, '');
  return DDRAGON_FIXES[id] || id;
}

function playerKeys(p) {
  const keys = [p.summonerName, p.riotIdGameName, p.riotId, (p.riotId || '').split('#')[0]];
  return keys.filter(Boolean);
}

function sortByPosition(players) {
  const hasPositions = players.some((p) => POSITION_ORDER[p.position] !== undefined);
  if (!hasPositions) return players;
  return [...players].sort((a, b) => {
    const pa = POSITION_ORDER[a.position] ?? 99;
    const pb = POSITION_ORDER[b.position] ?? 99;
    return pa - pb;
  });
}

export function transformAllGameData(data, ddVersion) {
  if (!data || !Array.isArray(data.allPlayers)) return null;

  const gameTime = data.gameData?.gameTime ?? 0;
  const gameMode = data.gameData?.gameMode ?? '';
  const events = data.events?.Events ?? [];

  const nameToIndex = new Map();
  const nameToTeam = new Map();
  const eventBonus = new Array(data.allPlayers.length).fill(0);

  data.allPlayers.forEach((p, idx) => {
    for (const k of playerKeys(p)) {
      nameToIndex.set(k, idx);
      nameToTeam.set(k, p.team);
    }
  });

  const addTeamGold = (orderOrChaos, amount) => {
    data.allPlayers.forEach((p, idx) => {
      if (p.team === orderOrChaos) eventBonus[idx] += amount;
    });
  };

  const teamState = () => ({
    totalGold: 0, totalKills: 0, totalDeaths: 0, towers: 0,
    dragons: [], barons: 0, heralds: 0, inhibitors: 0,
  });
  const blue = teamState();
  const red = teamState();
  const sideOf = (orderOrChaos) => (orderOrChaos === 'ORDER' ? blue : red);

  let firstBrickAwarded = false;

  for (const e of events) {
    const killerTeam = nameToTeam.get(e.KillerName);
    const killerIdx = nameToIndex.get(e.KillerName);

    switch (e.EventName) {
      case 'FirstBlood': {
        const recIdx = nameToIndex.get(e.Recipient);
        if (recIdx !== undefined) eventBonus[recIdx] += 100;
        break;
      }
      case 'ChampionKill': {
        if (killerIdx !== undefined) eventBonus[killerIdx] += 300;
        const assisters = Array.isArray(e.Assisters) ? e.Assisters : [];
        if (assisters.length > 0) {
          const share = 150 / assisters.length;
          for (const a of assisters) {
            const aIdx = nameToIndex.get(a);
            if (aIdx !== undefined) eventBonus[aIdx] += share;
          }
        }
        break;
      }
      case 'TurretKilled': {
        // Turret_T1_* belongs to ORDER, so CHAOS destroyed it (and vice versa)
        const m = /_T(1|2)_/.exec(e.TurretKilled || '');
        const destroyingTeam = m ? (m[1] === '1' ? 'CHAOS' : 'ORDER') : killerTeam;
        if (m) (m[1] === '1' ? red : blue).towers++;

        if (destroyingTeam) {
          addTeamGold(destroyingTeam, 50); // global turret gold per player
        }
        const localTotal = firstBrickAwarded ? 250 : 400; // +150g first tower bonus
        firstBrickAwarded = true;
        const localParticipants = [];
        if (killerIdx !== undefined) localParticipants.push(killerIdx);
        for (const a of e.Assisters ?? []) {
          const aIdx = nameToIndex.get(a);
          if (aIdx !== undefined) localParticipants.push(aIdx);
        }
        if (localParticipants.length > 0) {
          const share = localTotal / localParticipants.length;
          for (const idx of localParticipants) eventBonus[idx] += share;
        }
        break;
      }
      case 'InhibKilled': {
        const m = /_T(1|2)_/.exec(e.InhibKilled || '');
        if (m) (m[1] === '1' ? red : blue).inhibitors++;
        if (killerIdx !== undefined) eventBonus[killerIdx] += 50;
        break;
      }
      case 'DragonKill':
        if (killerTeam) sideOf(killerTeam).dragons.push({ type: e.DragonType || 'unknown', time: e.EventTime });
        if (killerIdx !== undefined) eventBonus[killerIdx] += 25;
        break;
      case 'BaronKill':
        if (killerTeam) {
          sideOf(killerTeam).barons++;
          addTeamGold(killerTeam, 300);
        }
        if (killerIdx !== undefined) eventBonus[killerIdx] += 25;
        break;
      case 'HeraldKill':
        if (killerTeam) sideOf(killerTeam).heralds++;
        if (killerIdx !== undefined) eventBonus[killerIdx] += 100;
        break;
      case 'HordeKill':
        if (killerTeam) addTeamGold(killerTeam, 10);
        if (killerIdx !== undefined) eventBonus[killerIdx] += 20;
        break;
    }
  }

  // Starting & passive gold rules (Summoner's Rift vs ARAM)
  const isAram = gameMode === 'ARAM';
  const startGold = isAram ? 1400 : 500;
  const passiveStart = isAram ? 60 : 110;
  const passiveRate = isAram ? 5.0 : 2.04;
  const passiveGold = Math.max(0, gameTime - passiveStart) * passiveRate;

  const activeName = data.activePlayer?.summonerName;
  const activeCurrentGold = typeof data.activePlayer?.currentGold === 'number'
    ? data.activePlayer.currentGold
    : null;

  const rawPlayers = data.allPlayers.map((p, idx) => {
    const items = (p.items ?? []).map((i) => ({
      itemId: i.itemID, name: i.displayName, slot: i.slot, count: i.count,
    }));
    const itemGold = (p.items ?? []).reduce((s, i) => s + (i.price || 0) * (i.count || 1), 0);
    const s = p.scores ?? {};

    // Estimate total earned gold since Riot's local spectator API does not expose player gold directly
    const isSupport = p.position === 'UTILITY' || (p.items ?? []).some((i) => SUPPORT_ITEM_IDS.has(i.itemID));
    const supportQuestGold = isSupport && !isAram
      ? Math.min(800, Math.max(0, gameTime - 120) * 1.35) + Math.max(0, gameTime - 110) * 0.3
      : 0;
    const csGold = (s.creepScore ?? 0) * 21;
    let earnedGold = startGold + passiveGold + supportQuestGold + csGold + eventBonus[idx];

    // If activePlayer gold is available (non-spectator), floor with inventory + unspent gold
    let floorGold = itemGold;
    if (activeCurrentGold !== null && activeName && playerKeys(p).includes(activeName)) {
      floorGold = Math.max(floorGold, itemGold + activeCurrentGold);
    }

    const gold = Math.round(Math.max(earnedGold, floorGold));

    const side = sideOf(p.team);
    side.totalGold += gold;
    side.totalKills += s.kills ?? 0;
    side.totalDeaths += s.deaths ?? 0;
    return {
      summonerName: p.riotIdGameName || p.summonerName || '',
      riotId: p.riotIdGameName || p.summonerName || p.riotId || '',
      championName: ddragonId(p),
      displayName: p.championName,
      championId: ddragonId(p),
      team: p.team === 'ORDER' ? 'blue' : 'red',
      position: p.position || '',
      level: p.level ?? 1,
      kills: s.kills ?? 0,
      deaths: s.deaths ?? 0,
      assists: s.assists ?? 0,
      creepScore: s.creepScore ?? 0,
      gold,
      items,
      isDead: !!p.isDead,
      respawnTimer: p.respawnTimer ?? 0,
    };
  });

  const bluePlayers = sortByPosition(rawPlayers.filter((p) => p.team === 'blue'));
  const redPlayers = sortByPosition(rawPlayers.filter((p) => p.team === 'red'));

  return {
    gameTime,
    gameMode,
    mapTerrain: data.gameData?.mapTerrain ?? '',
    ddVersion,
    blueTeam: blue,
    redTeam: red,
    players: [...bluePlayers, ...redPlayers],
    events: events.map((e) => ({ id: e.EventID, type: e.EventName, time: e.EventTime, data: e })),
  };
}
