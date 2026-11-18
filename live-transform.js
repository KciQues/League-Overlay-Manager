// Converts the raw Live Client Data payload (/allgamedata) into the
// normalised InGameState consumed by the manager UI and the overlays,
// applying verified Season 2026 economy rules from gold-data.json.

import {
  GOLD_DATA,
  getPassiveGoldAtTime,
  estimateCumulativeCsGold,
  getTurretDestructionEconomy,
  getEpicObjectiveGold,
  getBaseKillGoldForLevel,
  getSupportEconomyForItems,
} from './gold-economy.js';

const DDRAGON_FIXES = { Fiddlesticks: 'FiddleSticks' };
const POSITION_ORDER = { TOP: 0, JUNGLE: 1, MIDDLE: 2, BOTTOM: 3, UTILITY: 4 };

function getBountyConfig() {
  const cb = GOLD_DATA.championsAndBounties ?? {};
  const pos = cb.positiveBounty ?? {};
  const posNum = pos.numericParameters ?? {};
  const neg = cb.negativeBountyDevaluation ?? {};
  const negNum = neg.numericParameters ?? {};
  return {
    firstBloodBonus: cb.firstBlood?.bonusGold ?? 100,
    assistRatio: cb.assistPool?.ratioOfEffectiveBaseKillGold ?? 0.5,
    killAssistBountyRate: posNum.killAssistBountyRate ?? 0.2925,
    farmBountyRate: posNum.farmBountyRate ?? 0.057,
    initialBuffer: posNum.initialBuffer ?? pos.patch14_21BaseRates?.initialBuffer ?? 100,
    displayMinGold: pos.displayMinimumGold ?? 150,
    displayStepGold: pos.displayStepGold ?? 50,
    devalueRate: negNum.devaluePerGoldGivenOnDeath ?? (1 / 3.5),
    reincrementRate: negNum.reincrementPerGoldEarned ?? (1 / 7),
    minKillFloor: neg.minimumKillGoldFloor ?? 100,
  };
}

function advancePlayerBounty(bounty, idx, eventTime, gameTime, cfg) {
  const t = Math.max(0, Number(eventTime) || 0);
  const prevT = bounty.lastTime[idx];
  const farmDelta = gameTime > 0 && t > prevT
    ? bounty.totalFarmGold[idx] * Math.min(1, (t - prevT) / gameTime)
    : 0;
  bounty.lastTime[idx] = Math.max(prevT, t);

  const kaGold = bounty.pendingKillAssist[idx];
  const otherGold = bounty.pendingOther[idx];
  bounty.pendingKillAssist[idx] = 0;
  bounty.pendingOther[idx] = 0;

  const totalEarned = farmDelta + kaGold + otherGold;
  if (totalEarned <= 0) return;

  let remainingFrac = 1;
  if (bounty.devaluation[idx] > 0) {
    const goldToClear = bounty.devaluation[idx] / cfg.reincrementRate;
    if (totalEarned <= goldToClear) {
      bounty.devaluation[idx] -= totalEarned * cfg.reincrementRate;
      return;
    }
    bounty.devaluation[idx] = 0;
    remainingFrac = (totalEarned - goldToClear) / totalEarned;
  }

  bounty.rawPositive[idx] +=
    kaGold * remainingFrac * cfg.killAssistBountyRate +
    farmDelta * remainingFrac * cfg.farmBountyRate;
}

function estimateVictimLevel(victimPlayer, eventTime, gameTime, recordedLevel) {
  if (typeof recordedLevel === 'number' && recordedLevel >= 1) return recordedLevel;
  const currentLvl = victimPlayer?.level ?? 1;
  if (gameTime <= 0 || currentLvl <= 1) return currentLvl;
  const ratio = Math.min(1, Math.max(0, (Number(eventTime) || 0) / gameTime));
  return Math.min(currentLvl, Math.max(1, Math.round(1 + ratio * (currentLvl - 1))));
}

function computeBotRoleQuestBonus(player, cs, gameMode, useLiveEvents, tracker) {
  if (player.position !== 'BOTTOM' || gameMode === 'ARAM') return 0;
  const itemList = player.items ?? [];
  const hasSeventhSlot = itemList.some((i) => i.slot === 6) || itemList.length >= 7;
  if (!hasSeventhSlot) return 0;

  const cfg = GOLD_DATA.roleQuests?.roles?.BOTTOM ?? {};
  const lumpSum = cfg.lumpSumGold ?? 300;
  const perMinion = cfg.bonusGoldPerMinion ?? 2;
  const perTakedown = cfg.bonusGoldPerTakedown ?? 40;
  const approxCompletionCs = 110;

  if (useLiveEvents && tracker) {
    const takedowns = (player.scores?.kills ?? 0) + (player.scores?.assists ?? 0);
    const postTakedowns = Math.max(0, takedowns - (tracker.botQuest?.takedownsAtCompletion ?? takedowns));
    const preAttachPostMinions = !tracker.botQuest?.observedBeforeCompletion
      ? Math.max(0, (tracker.baselineCs ?? cs) - approxCompletionCs)
      : 0;
    return lumpSum + postTakedowns * perTakedown + preAttachPostMinions * perMinion;
  }

  return lumpSum + Math.max(0, cs - approxCompletionCs) * perMinion;
}

function ddragonId(p) {
  const raw = String(p.rawChampionName || '').replace('game_character_displayname_', '');
  const id = raw || String(p.championName || '').replace(/[^a-zA-Z0-9]/g, '');
  return DDRAGON_FIXES[id] || id;
}

function playerKeys(p) {
  const keys = [p.summonerName, p.riotIdGameName, p.riotId, (p.riotId || '').split('#')[0]];
  return keys.map((k) => (typeof k === 'string' ? k.trim() : '')).filter(Boolean);
}

function lookupPlayer(exactMap, lowerMap, rawName) {
  if (typeof rawName !== 'string') return undefined;
  const trimmed = rawName.trim();
  if (!trimmed) return undefined;
  if (exactMap.has(trimmed)) return exactMap.get(trimmed);
  const tagless = trimmed.split('#')[0].trim();
  if (tagless && exactMap.has(tagless)) return exactMap.get(tagless);
  const lower = trimmed.toLowerCase();
  if (lowerMap.has(lower)) return lowerMap.get(lower);
  const lowerTagless = tagless.toLowerCase();
  return lowerTagless ? lowerMap.get(lowerTagless) : undefined;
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

function mergeSupplementalDragons(blueDragons, redDragons, entries, maxTime = Infinity) {
  if (!Array.isArray(entries) || entries.length === 0) return;
  for (const ev of entries) {
    const evTime = Number(ev?.time) || 0;
    if (evTime > maxTime) continue;
    const list = ev?.team === 'blue' ? blueDragons : ev?.team === 'red' ? redDragons : null;
    if (!list) continue;
    const match = list.find((d) => Math.abs((Number(d.time) || 0) - evTime) <= 15);
    if (match) {
      if ((!match.type || match.type === 'unknown') && ev.type && ev.type !== 'unknown') {
        match.type = ev.type;
      }
    } else {
      list.push({ type: ev.type || 'unknown', time: evTime });
    }
  }
}

export function transformAllGameData(data, ddVersion, liveEvents = null, replayTimeline = null) {
  if (!data || !Array.isArray(data.allPlayers)) return null;

  const gameTime = data.gameData?.gameTime ?? 0;
  const gameMode = data.gameData?.gameMode ?? '';
  const events = data.events?.Events ?? [];

  if (liveEvents && typeof liveEvents.syncPlayers === 'function') {
    liveEvents.syncPlayers(data.allPlayers, gameTime, gameMode, events);
  }
  const useLiveEvents = Boolean(liveEvents && typeof liveEvents.isActive === 'function' && liveEvents.isActive());

  const n = data.allPlayers.length;
  const nameToIndex = new Map();
  const nameToIndexLower = new Map();
  const nameToTeam = new Map();
  const nameToTeamLower = new Map();
  const eventBonus = new Array(n).fill(0);

  data.allPlayers.forEach((p, idx) => {
    for (const k of playerKeys(p)) {
      if (!nameToIndex.has(k)) nameToIndex.set(k, idx);
      if (!nameToTeam.has(k)) nameToTeam.set(k, p.team);
      const lk = k.toLowerCase();
      if (!nameToIndexLower.has(lk)) nameToIndexLower.set(lk, idx);
      if (!nameToTeamLower.has(lk)) nameToTeamLower.set(lk, p.team);
    }
  });

  const cfg = getBountyConfig();
  const bounty = {
    lastTime: new Array(n).fill(0),
    devaluation: new Array(n).fill(0),
    rawPositive: new Array(n).fill(0),
    pendingKillAssist: new Array(n).fill(0),
    pendingOther: new Array(n).fill(0),
    totalFarmGold: data.allPlayers.map((p) => {
      const apiCs = p.scores?.creepScore ?? 0;
      return estimateCumulativeCsGold(apiCs, gameTime, gameMode, p.position || '');
    }),
  };

  const creditPlayer = (idx, amount, bucket = 'other') => {
    if (idx === undefined || amount <= 0) return;
    eventBonus[idx] += amount;
    if (bucket === 'killAssist') bounty.pendingKillAssist[idx] += amount;
    else bounty.pendingOther[idx] += amount;
  };

  const creditTeam = (orderOrChaos, amount, bucket = 'other') => {
    if (!orderOrChaos || amount <= 0) return;
    data.allPlayers.forEach((p, idx) => {
      if (p.team === orderOrChaos) creditPlayer(idx, amount, bucket);
    });
  };

  const teamState = () => ({
    totalGold: 0, totalKills: 0, totalDeaths: 0, towers: 0,
    dragons: [], barons: 0, heralds: 0, inhibitors: 0,
  });
  const blue = teamState();
  const red = teamState();
  const sideOf = (orderOrChaos) => (orderOrChaos === 'ORDER' ? blue : red);

  const fallbackAdj = useLiveEvents && typeof liveEvents.getFallbackAdjustments === 'function'
    ? liveEvents.getFallbackAdjustments(events, gameTime)
    : null;

  const firstLiveTime = useLiveEvents ? liveEvents.firstLiveEventTime : null;
  const observedPlates = Boolean(useLiveEvents && liveEvents.hasObservedTurretPlates);
  let firstBrickAwarded = false;

  const awardEpic = (kindOrEventName, killerIdx, killerTeam, isElder = false) => {
    const payout = getEpicObjectiveGold(kindOrEventName, isElder);
    if (killerIdx !== undefined) creditPlayer(killerIdx, payout.killerBonus, 'other');
    if (killerTeam) creditTeam(killerTeam, payout.globalPerPlayer, 'other');
  };

  for (const e of events) {
    const killerTeam = lookupPlayer(nameToTeam, nameToTeamLower, e.KillerName);
    const killerIdx = lookupPlayer(nameToIndex, nameToIndexLower, e.KillerName);
    const victimIdx = lookupPlayer(nameToIndex, nameToIndexLower, e.VictimName);

    switch (e.EventName) {
      case 'FirstBlood': {
        creditPlayer(lookupPlayer(nameToIndex, nameToIndexLower, e.Recipient), cfg.firstBloodBonus, 'killAssist');
        break;
      }
      case 'ChampionKill': {
        const explicitKillGold = useLiveEvents && typeof liveEvents.getChampionKillExplicitGold === 'function'
          ? liveEvents.getChampionKillExplicitGold(e.KillerName, e.VictimName, e.EventTime)
          : null;

        let baseForLvl = getBaseKillGoldForLevel(1);
        let effectiveBase = baseForLvl;
        let positiveShutdown = 0;

        if (victimIdx !== undefined) {
          advancePlayerBounty(bounty, victimIdx, e.EventTime, gameTime, cfg);
          const recordedLvl = liveEvents?.recordedKillLevels?.get(e.EventID);
          const vLvl = estimateVictimLevel(data.allPlayers[victimIdx], e.EventTime, gameTime, recordedLvl);
          baseForLvl = getBaseKillGoldForLevel(vLvl);
          effectiveBase = Math.max(cfg.minKillFloor, Math.min(baseForLvl, baseForLvl - bounty.devaluation[victimIdx]));

          const netBounty = bounty.rawPositive[victimIdx] - cfg.initialBuffer;
          if (netBounty >= cfg.displayMinGold) {
            positiveShutdown = Math.floor(netBounty / cfg.displayStepGold) * cfg.displayStepGold;
          }
        }

        const totalKillGold = explicitKillGold !== null ? explicitKillGold : effectiveBase + positiveShutdown;
        const effectiveBaseForAssist = explicitKillGold !== null
          ? Math.min(baseForLvl, explicitKillGold)
          : effectiveBase;

        creditPlayer(killerIdx, totalKillGold, 'killAssist');

        const assisters = Array.isArray(e.Assisters) ? e.Assisters : [];
        if (assisters.length > 0) {
          const share = (cfg.assistRatio * effectiveBaseForAssist) / assisters.length;
          for (const a of assisters) creditPlayer(lookupPlayer(nameToIndex, nameToIndexLower, a), share, 'killAssist');
        }

        if (victimIdx !== undefined) {
          bounty.rawPositive[victimIdx] = 0;
          if (positiveShutdown <= 0 && (explicitKillGold === null || explicitKillGold <= baseForLvl)) {
            bounty.devaluation[victimIdx] += effectiveBaseForAssist * cfg.devalueRate;
          }
        }
        break;
      }
      case 'TurretKilled': {
        // Turret_T1_* belongs to ORDER, so CHAOS destroyed it (and vice versa)
        const turretName = String(e.TurretKilled || '');
        const m = /_T(1|2)_/.exec(turretName);
        const destroyingTeam = m ? (m[1] === '1' ? 'CHAOS' : 'ORDER') : killerTeam;
        if (m) (m[1] === '1' ? red : blue).towers++;

        const includePlateFallback = !useLiveEvents || !observedPlates ||
          (firstLiveTime !== null && e.EventTime <= firstLiveTime);
        const turretEcon = getTurretDestructionEconomy(turretName, e.EventTime, includePlateFallback);

        if (destroyingTeam) {
          creditTeam(destroyingTeam, turretEcon.globalPerPlayer, 'other');
        }

        const firstTowerBonus = !firstBrickAwarded ? turretEcon.firstTurretBonus : 0;
        firstBrickAwarded = true;
        const localTotal = turretEcon.localGold + firstTowerBonus;

        const localParticipants = [];
        if (killerIdx !== undefined) localParticipants.push(killerIdx);
        for (const a of e.Assisters ?? []) {
          const aIdx = lookupPlayer(nameToIndex, nameToIndexLower, a);
          if (aIdx !== undefined && !localParticipants.includes(aIdx)) localParticipants.push(aIdx);
        }
        if (localParticipants.length > 0) {
          const share = localTotal / localParticipants.length;
          for (const idx of localParticipants) creditPlayer(idx, share, 'other');
        } else if (firstTowerBonus > 0 && destroyingTeam) {
          creditTeam(destroyingTeam, firstTowerBonus / 5, 'other');
        }
        break;
      }
      case 'InhibKilled': {
        const m = /_T(1|2)_/.exec(e.InhibKilled || '');
        if (m) (m[1] === '1' ? red : blue).inhibitors++;
        const inhibCfg = GOLD_DATA.structures?.inhibitor;
        creditPlayer(killerIdx, inhibCfg?.killerGold ?? 50, 'other');
        creditTeam(killerTeam, inhibCfg?.globalGoldPerPlayer ?? 0, 'other');
        break;
      }
      case 'DragonKill': {
        const eventTime = Number(e.EventTime) || 0;
        if (gameTime > 0 && eventTime > gameTime + 2) break;

        let dragonTeam = killerTeam ?? lookupPlayer(nameToTeam, nameToTeamLower, e.Recipient);
        if (!dragonTeam && Array.isArray(e.Assisters)) {
          for (const a of e.Assisters) {
            const t = lookupPlayer(nameToTeam, nameToTeamLower, a);
            if (t) {
              dragonTeam = t;
              break;
            }
          }
        }
        const dragonType = e.DragonType || 'unknown';
        if (dragonTeam) {
          const list = sideOf(dragonTeam).dragons;
          const dup = list.some(
            (d) =>
              Math.abs((Number(d.time) || 0) - eventTime) <= 10 &&
              String(d.type || '').toLowerCase() === String(dragonType).toLowerCase(),
          );
          if (!dup) list.push({ type: dragonType, time: eventTime });
        }
        const isElder = String(e.DragonType || '').toLowerCase() === 'elder';
        awardEpic('DragonKill', killerIdx, dragonTeam, isElder);
        break;
      }
      case 'BaronKill':
        if (killerTeam) sideOf(killerTeam).barons++;
        awardEpic('BaronKill', killerIdx, killerTeam);
        break;
      case 'HeraldKill':
        if (killerTeam) sideOf(killerTeam).heralds++;
        awardEpic('HeraldKill', killerIdx, killerTeam);
        break;
      case 'HordeKill':
        awardEpic('HordeKill', killerIdx, killerTeam);
        break;
      case 'AtakhanKill':
        awardEpic('AtakhanKill', killerIdx, killerTeam);
        break;
    }
  }

  const maxTimelineTime = gameTime > 0 ? gameTime + 1.5 : 0;
  if (useLiveEvents && typeof liveEvents.getDragonKills === 'function') {
    mergeSupplementalDragons(blue.dragons, red.dragons, liveEvents.getDragonKills(gameTime), Infinity);
  }
  if (replayTimeline) {
    mergeSupplementalDragons(blue.dragons, red.dragons, replayTimeline.dragons, maxTimelineTime);
    const countUpTo = (arr, team) =>
      Array.isArray(arr) ? arr.filter((ev) => ev?.team === team && (Number(ev.time) || 0) <= maxTimelineTime).length : 0;
    blue.barons = Math.max(blue.barons, countUpTo(replayTimeline.barons, 'blue'));
    red.barons = Math.max(red.barons, countUpTo(replayTimeline.barons, 'red'));
    blue.heralds = Math.max(blue.heralds, countUpTo(replayTimeline.heralds, 'blue'));
    red.heralds = Math.max(red.heralds, countUpTo(replayTimeline.heralds, 'red'));
    blue.towers = Math.max(blue.towers, countUpTo(replayTimeline.towers, 'blue'));
    red.towers = Math.max(red.towers, countUpTo(replayTimeline.towers, 'red'));
  }

  blue.dragons.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
  red.dragons.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));

  const { startGold, passiveGold } = getPassiveGoldAtTime(gameTime, gameMode);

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
    const itemList = p.items ?? [];

    const tierTimes = useLiveEvents && typeof liveEvents.getPlayerSupportTierTimes === 'function'
      ? liveEvents.getPlayerSupportTierTimes(p)
      : null;
    const supportEcon = getSupportEconomyForItems(itemList, gameTime, gameMode, tierTimes);
    const supportQuestGold = supportEcon.questGold + supportEcon.passiveGp10;

    const cs = s.creepScore ?? 0;
    const csGold = useLiveEvents
      ? liveEvents.getPlayerTrackedGold(p, cs, gameTime, gameMode, p.position || '')
      : estimateCumulativeCsGold(cs, gameTime, gameMode, p.position || '');

    const tracker = useLiveEvents && typeof liveEvents.findTrackerForPlayer === 'function'
      ? liveEvents.findTrackerForPlayer(p)
      : null;
    const botQuestGold = computeBotRoleQuestBonus(p, cs, gameMode, useLiveEvents, tracker);
    const fallbackDelta = fallbackAdj ? fallbackAdj.getForPlayer(p) : 0;
    const earnedGold = startGold + passiveGold + supportQuestGold + botQuestGold + csGold + eventBonus[idx] + fallbackDelta;

    // If activePlayer gold is available (non-spectator), floor with inventory + unspent gold
    let floorGold = itemGold;
    if (activeCurrentGold !== null && activeName && playerKeys(p).includes(activeName)) {
      floorGold = Math.max(floorGold, itemGold + activeCurrentGold);
    }

    const gold = Math.round(Math.max(earnedGold, floorGold));

    const trackedCs = useLiveEvents && typeof liveEvents.getPlayerTrackedCs === 'function'
      ? liveEvents.getPlayerTrackedCs(p, cs)
      : cs;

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
      creepScore: trackedCs,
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
