// Converts the raw Live Client Data payload (/allgamedata) into the
// normalised InGameState consumed by the manager UI and the overlays.

const DDRAGON_FIXES = { Fiddlesticks: 'FiddleSticks' };

function ddragonId(p) {
  const raw = String(p.rawChampionName || '').replace('game_character_displayname_', '');
  const id = raw || String(p.championName || '').replace(/[^a-zA-Z0-9]/g, '');
  return DDRAGON_FIXES[id] || id;
}

function playerKeys(p) {
  const keys = [p.summonerName, p.riotIdGameName, p.riotId, (p.riotId || '').split('#')[0]];
  return keys.filter(Boolean);
}

export function transformAllGameData(data, ddVersion) {
  if (!data || !Array.isArray(data.allPlayers)) return null;

  const events = data.events?.Events ?? [];
  const nameToTeam = new Map();
  for (const p of data.allPlayers) {
    for (const k of playerKeys(p)) nameToTeam.set(k, p.team);
  }

  const teamState = () => ({
    totalGold: 0, totalKills: 0, totalDeaths: 0, towers: 0,
    dragons: [], barons: 0, heralds: 0, inhibitors: 0,
  });
  const blue = teamState();
  const red = teamState();
  const sideOf = (orderOrChaos) => (orderOrChaos === 'ORDER' ? blue : red);

  const players = data.allPlayers.map((p) => {
    const items = (p.items ?? []).map((i) => ({
      itemId: i.itemID, name: i.displayName, slot: i.slot, count: i.count,
    }));
    // The API does not expose earned gold for other players: use item value.
    const gold = (p.items ?? []).reduce((s, i) => s + (i.price || 0) * (i.count || 1), 0);
    const s = p.scores ?? {};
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

  for (const e of events) {
    const killerTeam = nameToTeam.get(e.KillerName);
    switch (e.EventName) {
      case 'TurretKilled': {
        // Turret_T1_* belongs to ORDER, so CHAOS destroyed it (and vice versa)
        const m = /_T(1|2)_/.exec(e.TurretKilled || '');
        if (m) (m[1] === '1' ? red : blue).towers++;
        break;
      }
      case 'InhibKilled': {
        const m = /_T(1|2)_/.exec(e.InhibKilled || '');
        if (m) (m[1] === '1' ? red : blue).inhibitors++;
        break;
      }
      case 'DragonKill':
        if (killerTeam) sideOf(killerTeam).dragons.push({ type: e.DragonType || 'unknown', time: e.EventTime });
        break;
      case 'BaronKill':
        if (killerTeam) sideOf(killerTeam).barons++;
        break;
      case 'HeraldKill':
        if (killerTeam) sideOf(killerTeam).heralds++;
        break;
    }
  }

  return {
    gameTime: data.gameData?.gameTime ?? 0,
    gameMode: data.gameData?.gameMode ?? '',
    mapTerrain: data.gameData?.mapTerrain ?? '',
    ddVersion,
    blueTeam: blue,
    redTeam: red,
    players,
    events: events.map((e) => ({ id: e.EventID, type: e.EventName, time: e.EventTime, data: e })),
  };
}
