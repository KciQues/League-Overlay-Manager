// ============================================
// Spectator LiveEvents TCP Reader
// Connects to League of Legends' local LiveEvents stream (TCP port 34243)
// to track ALL gold earned by each player and team (minions, jungle, wards,
// turret plates, epic monsters, structures, bounties, and direct gold events).
// ============================================

import net from 'net';
import {
  GOLD_DATA,
  epicKindForVictim as lookupEpicKind,
  getUnitEconomyAtTime,
  estimateCumulativeCsGold,
  getTurretPlateGoldAtTime,
  getTurretDestructionEconomy,
  getEpicObjectiveGold,
} from './gold-economy.js';

const DEFAULT_PORT = Number(process.env.LIVE_EVENTS_PORT) || 34243;
const RECONNECT_MS = 2000;
const MAX_SEEN_KEYS = 4000;

const SUPPORT_TIER1_IDS = new Set(GOLD_DATA.supportItems?.itemIDs?.tier1 ?? [3865]);
const SUPPORT_TIER2_IDS = new Set(GOLD_DATA.supportItems?.itemIDs?.tier2 ?? [3866]);
const SUPPORT_TIER3_IDS = new Set(GOLD_DATA.supportItems?.itemIDs?.tier3 ?? [3867, 3869, 3870, 3871, 3876, 3877]);
const BOT_ROLE_MINION_BONUS = GOLD_DATA.roleQuests?.roles?.BOTTOM?.bonusGoldPerMinion ?? 2;

function normalizeKey(name) {
  return String(name || '').trim().toLowerCase();
}

function playerAliases(p) {
  return [
    p.summonerName,
    p.riotId,
    p.riotIdGameName,
    p.riotId ? String(p.riotId).split('#')[0] : '',
    p.championName,
  ]
    .map(normalizeKey)
    .filter(Boolean);
}

function laneFromStructureName(name) {
  const m = /_([LCR])_/i.exec(String(name || ''));
  if (!m) return [];
  switch (m[1].toUpperCase()) {
    case 'L': return ['TOP'];
    case 'C': return ['MIDDLE'];
    case 'R': return ['BOTTOM', 'UTILITY'];
    default: return [];
  }
}

function destroyingTeamFromStructure(name) {
  // Turret_T1_* belongs to blue (ORDER), so red (CHAOS) destroyed it
  const m = /_T(1|2)_/i.exec(String(name || ''));
  if (!m) return null;
  return m[1] === '1' ? 'red' : 'blue';
}

function isNonChampionActor(name) {
  const s = String(name || '').trim();
  return !s || /^(SRU_|HA_|Turret_|Barracks_|Minion_|PracticeTool_)/i.test(s);
}

function isChampionKillVictim(victimName, aliasMap) {
  if (!victimName) return false;
  return aliasMap.has(normalizeKey(victimName));
}

function isEpicOrStructureVictim(v) {
  return /^Turret_|^Barracks_|Inhib/i.test(v) || lookupEpicKind(v) !== null;
}

const SPECTATOR_EPIC_HOOKS = [
  { pattern: /^OnKillDragon_Spectator/i, kind: 'Dragon', allDataType: 'DragonKill' },
  { pattern: /^OnKillRiftHerald_Spectator/i, kind: 'Herald', allDataType: 'HeraldKill' },
  { pattern: /^OnKillWorm_Spectator/i, kind: 'Worm', allDataType: 'HordeKill' },
  { pattern: /^OnKillBaron_Spectator/i, kind: 'Baron', allDataType: 'BaronKill' },
  { pattern: /^OnKillAtakhan/i, kind: 'Atakhan', allDataType: 'AtakhanKill' },
];

function extractDragonElement(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('chemtech')) return 'Chemtech';
  if (s.includes('hextech')) return 'Hextech';
  if (s.includes('infernal') || s.includes('fire')) return 'Fire';
  if (s.includes('ocean') || s.includes('water')) return 'Water';
  if (s.includes('mountain') || s.includes('earth')) return 'Earth';
  if (s.includes('cloud') || s.includes('air') || s.includes('wind')) return 'Air';
  if (s.includes('elder')) return 'Elder';
  return null;
}

/**
 * Returns the exact Creep Score (CS) delta for a killed unit on OnKill.
 * Queries gold-data.json via gold-economy.js to bypass Riot's 10-by-10 CS floor.
 */
export function unitCsForVictim(victimName, gameTime = 0) {
  return getUnitEconomyAtTime(victimName, gameTime).cs;
}

/**
 * Returns the gold bounty for a killed non-champion / non-epic-objective unit.
 * Queries gold-data.json via gold-economy.js as a function of gameTime (and avgLevel for Scuttler).
 */
export function unitGoldForVictim(victimName, gameTime = 0, options = {}) {
  return getUnitEconomyAtTime(victimName, gameTime, options).gold;
}

function resolveSupportTier(itemList = []) {
  if (itemList.some((i) => SUPPORT_TIER3_IDS.has(i.itemID))) return 3;
  if (itemList.some((i) => SUPPORT_TIER2_IDS.has(i.itemID))) return 2;
  if (itemList.some((i) => SUPPORT_TIER1_IDS.has(i.itemID))) return 1;
  return 0;
}

export class SpectatorLiveEventsReader {
  constructor(port = DEFAULT_PORT, onUpdate = null) {
    this.port = port;
    this.onUpdate = onUpdate;
    this.socket = null;
    this.running = false;
    this.connected = false;
    this.receivedAnyEvent = false;
    this.reconnectTimer = null;
    this.loggedUnavailable = false;
    this.buffer = '';

    this.aliasToTracker = new Map();
    this.trackers = [];
    this.hasSyncedPlayers = false;
    this.seenKeys = new Set();
    // Exact payouts from LiveEvents for events that also appear in /allgamedata (keyed to override estimates)
    this.championKillPayouts = new Map();
    this.pendingSpectatorObjectives = [];
    this.pendingSpectatorStructures = [];
    this.observedDragons = [];
    this.pendingEpicCsMatch = new Map();
    this.gameMode = 'CLASSIC';
    this.lastGameTime = 0;
    this.avgChampionLevel = 1;
    this.hasObservedTurretPlates = false;
    this.firstLiveEventTime = null;
    this.recordedKillLevels = new Map();
    this.seenAllGameEventIds = new Set();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.connect();
  }

  stop() {
    this.running = false;
    this.connected = false;
    this.loggedUnavailable = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    this.buffer = '';
    this.resetMatchState();
  }

  resetMatchState() {
    this.receivedAnyEvent = false;
    this.aliasToTracker.clear();
    this.trackers = [];
    this.hasSyncedPlayers = false;
    this.seenKeys.clear();
    this.championKillPayouts.clear();
    this.pendingSpectatorObjectives = [];
    this.pendingSpectatorStructures = [];
    this.observedDragons = [];
    this.pendingEpicCsMatch.clear();
    this.gameMode = 'CLASSIC';
    this.lastGameTime = 0;
    this.avgChampionLevel = 1;
    this.hasObservedTurretPlates = false;
    this.firstLiveEventTime = null;
    this.recordedKillLevels.clear();
    this.seenAllGameEventIds.clear();
  }

  isActive() {
    return this.receivedAnyEvent;
  }

  connect() {
    if (!this.running || this.socket) return;

    const socket = net.createConnection({ host: '127.0.0.1', port: this.port });
    this.socket = socket;

    socket.on('connect', () => {
      this.connected = true;
      this.loggedUnavailable = false;
      console.log(`[LiveEvents] Connected to tcp://127.0.0.1:${this.port}`);
    });

    socket.on('data', (chunk) => {
      this.buffer += chunk.toString('utf-8');
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? '';
      let updated = false;
      for (const line of lines) {
        if (this.feedLine(line)) updated = true;
      }
      if (updated && typeof this.onUpdate === 'function') {
        this.onUpdate();
      }
    });

    socket.on('error', (err) => {
      if (err.code === 'ECONNREFUSED' && !this.loggedUnavailable) {
        this.loggedUnavailable = true;
        console.log(`[LiveEvents] Waiting for client socket on port ${this.port} (ensure [LiveEvents] Enable=1 in game.cfg)`);
      }
    });

    socket.on('close', () => {
      this.socket = null;
      this.connected = false;
      this.buffer = '';
      if (this.running && !this.reconnectTimer) {
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, RECONNECT_MS);
      }
    });
  }

  createTracker(team = null, position = '', apiCs = 0, gameTime = null) {
    const validTime = typeof gameTime === 'number' && Number.isFinite(gameTime) ? gameTime : null;
    return {
      team,
      position,
      killGold: 0,
      plateGold: 0,
      extraGold: 0,
      baselineCs: null,
      baselineTime: validTime,
      lastCs: apiCs,
      csBaseline: apiCs,
      csFromEvents: 0,
      lastApiCs: apiCs,
      lastPollGameTime: validTime,
      overApiSinceTime: null,
      supportTierTimes: null,
      botQuest: {
        completed: false,
        observedBeforeCompletion: false,
        completedAtTime: null,
        takedownsAtCompletion: 0,
        csAtCompletion: 0,
      },
    };
  }

  updateSupportTierTimes(tracker, itemList, gameTime) {
    if (this.gameMode === 'ARAM' || typeof gameTime !== 'number' || !Number.isFinite(gameTime)) return;
    const tier = resolveSupportTier(itemList);
    if (tier === 0) return;
    const startPassive = GOLD_DATA.startingAndPassiveGold?.CLASSIC?.passiveGold?.startTime ?? 65;

    if (!tracker.supportTierTimes) {
      tracker.supportTierTimes = {
        t1Start: startPassive,
        t2Start: tier >= 2 ? Math.min(gameTime, 360) : null,
        t3Start: tier >= 3 ? Math.min(gameTime, 860) : null,
      };
      return;
    }
    if (tier >= 2 && tracker.supportTierTimes.t2Start === null) {
      tracker.supportTierTimes.t2Start = gameTime;
    }
    if (tier >= 3 && tracker.supportTierTimes.t3Start === null) {
      tracker.supportTierTimes.t3Start = gameTime;
    }
  }

  updateBotQuestState(tracker, player, gameTime, currentTrackedCs) {
    if (this.gameMode === 'ARAM' || player.position !== 'BOTTOM') return;
    const items = Array.isArray(player.items) ? player.items : [];
    const hasSeventhSlot = items.some((i) => i.slot === 6) || items.length >= 7;

    if (!tracker.botQuest.completed) {
      if (!hasSeventhSlot) {
        tracker.botQuest.observedBeforeCompletion = true;
        return;
      }
      tracker.botQuest.completed = true;
      tracker.botQuest.completedAtTime = typeof gameTime === 'number' ? gameTime : this.lastGameTime;
      tracker.botQuest.csAtCompletion = currentTrackedCs;
      tracker.botQuest.takedownsAtCompletion = (player.scores?.kills ?? 0) + (player.scores?.assists ?? 0);
    }
  }

  snapshotKillVictimLevels(allPlayers, gameTime, allGameEvents) {
    if (!Array.isArray(allGameEvents) || allGameEvents.length === 0) return;
    const levelByKey = new Map();
    for (const p of allPlayers) {
      const lvl = Number(p.level) || 1;
      for (const a of playerAliases(p)) levelByKey.set(a, lvl);
    }
    for (const e of allGameEvents) {
      if (e?.EventID === undefined || e?.EventID === null) continue;
      if (this.seenAllGameEventIds.has(e.EventID)) continue;
      if (this.seenAllGameEventIds.size >= MAX_SEEN_KEYS) this.seenAllGameEventIds.clear();
      this.seenAllGameEventIds.add(e.EventID);

      if (e.EventName === 'ChampionKill' && e.VictimName) {
        const vLvl = levelByKey.get(normalizeKey(e.VictimName));
        if (vLvl && typeof gameTime === 'number' && Math.abs(gameTime - (Number(e.EventTime) || 0)) <= 6) {
          this.recordedKillLevels.set(e.EventID, vLvl);
        }
      }
    }
  }

  syncPlayers(allPlayers, gameTime = null, gameMode = '', allGameEvents = null) {
    if (!Array.isArray(allPlayers)) return;
    if (allPlayers.length > 0) this.hasSyncedPlayers = true;
    if (gameMode) this.gameMode = gameMode;
    if (typeof gameTime === 'number' && Number.isFinite(gameTime)) {
      this.lastGameTime = gameTime;
    }
    if (allPlayers.length > 0) {
      const totalLevel = allPlayers.reduce((sum, p) => sum + (Number(p.level) || 1), 0);
      this.avgChampionLevel = totalLevel / allPlayers.length;
    }
    this.snapshotKillVictimLevels(allPlayers, gameTime, allGameEvents);

    for (const p of allPlayers) {
      const aliases = playerAliases(p);
      if (aliases.length === 0) continue;

      const apiCs = Math.max(0, Number(p.scores?.creepScore ?? 0) || 0);
      let tracker = aliases.map((a) => this.aliasToTracker.get(a)).find(Boolean);
      if (!tracker) {
        tracker = this.createTracker(p.team === 'ORDER' ? 'blue' : 'red', p.position || '', apiCs, gameTime);
        this.trackers.push(tracker);
      } else {
        if (p.position) tracker.position = p.position;
        if (!this.receivedAnyEvent) {
          tracker.lastCs = apiCs;
          tracker.csBaseline = apiCs;
          tracker.lastApiCs = apiCs;
          if (tracker.baselineCs !== null) tracker.baselineCs = apiCs;
          if (typeof gameTime === 'number') {
            tracker.lastPollGameTime = gameTime;
            tracker.baselineTime = gameTime;
          }
        } else if (tracker.csBaseline === null) {
          tracker.csBaseline = apiCs;
          tracker.lastApiCs = apiCs;
          if (typeof gameTime === 'number') {
            tracker.lastPollGameTime = gameTime;
            if (tracker.baselineTime === null) tracker.baselineTime = gameTime;
          }
        } else {
          if (tracker.baselineTime === null && typeof gameTime === 'number') {
            tracker.baselineTime = gameTime;
          }
          if (apiCs < tracker.lastApiCs) {
            tracker.csBaseline = apiCs;
            tracker.csFromEvents = 0;
            tracker.overApiSinceTime = null;
            tracker.baselineCs = apiCs;
            if (typeof gameTime === 'number') tracker.baselineTime = gameTime;
          }

          const floored = Math.floor(tracker.csBaseline + tracker.csFromEvents + 1e-6);
          if (floored < apiCs) {
            // Auto-calibrate when Riot's 10-step CS floor steps past our pre-attach estimate
            const oldCsBaseline = tracker.csBaseline;
            tracker.csBaseline = apiCs - tracker.csFromEvents;
            const calDelta = tracker.csBaseline - oldCsBaseline;
            if (calDelta > 0 && tracker.baselineCs !== null) tracker.baselineCs += calDelta;
            tracker.overApiSinceTime = null;
          } else if (
            floored >= apiCs + 10 &&
            typeof gameTime === 'number' &&
            tracker.lastPollGameTime !== null &&
            gameTime > tracker.lastPollGameTime
          ) {
            if (tracker.overApiSinceTime === null) {
              tracker.overApiSinceTime = gameTime;
            } else if (gameTime - tracker.overApiSinceTime >= 2.5) {
              const oldCsBaseline = tracker.csBaseline;
              tracker.csBaseline = (apiCs + 9) - tracker.csFromEvents;
              const calDelta = tracker.csBaseline - oldCsBaseline;
              if (calDelta > 0 && tracker.baselineCs !== null) tracker.baselineCs += calDelta;
              tracker.overApiSinceTime = null;
            }
          } else if (floored < apiCs + 10) {
            tracker.overApiSinceTime = null;
          }

          tracker.lastApiCs = apiCs;
          if (typeof gameTime === 'number' && (tracker.lastPollGameTime === null || gameTime > tracker.lastPollGameTime)) {
            tracker.lastPollGameTime = gameTime;
          }
        }
      }

      const trackedCs = Math.max(apiCs, Math.floor((tracker.csBaseline ?? apiCs) + tracker.csFromEvents + 1e-6));
      this.updateSupportTierTimes(tracker, p.items ?? [], gameTime);
      this.updateBotQuestState(tracker, p, gameTime, trackedCs);

      for (const a of aliases) {
        this.aliasToTracker.set(a, tracker);
      }
    }
  }

  findTracker(name) {
    const key = normalizeKey(name);
    if (!key) return null;
    return this.aliasToTracker.get(key) ?? null;
  }

  resolveTeamForActors(killer, assisters = []) {
    const kt = this.findTracker(killer);
    if (kt?.team) return kt.team;
    for (const a of assisters) {
      const at = this.findTracker(a);
      if (at?.team) return at.team;
    }
    return null;
  }

  recordDragonKill(killer, assisters, rawElement, eventTime) {
    const element = extractDragonElement(rawElement);
    const time = Number(eventTime) || 0;
    const team = this.resolveTeamForActors(killer, assisters);

    for (const entry of this.observedDragons) {
      const entryTeam = entry.team ?? this.resolveTeamForActors(entry.killer, entry.assisters);
      const sameTeam = team && entryTeam ? team === entryTeam : (killer && normalizeKey(killer) === normalizeKey(entry.killer));
      if (sameTeam && Math.abs((entry.time ?? 0) - time) <= 15) {
        if (!entry.team && team) entry.team = team;
        if ((!entry.type || entry.type === 'unknown') && element) entry.type = element;
        return;
      }
    }

    this.observedDragons.push({
      killer: killer || '',
      assisters: Array.isArray(assisters) ? [...assisters] : [],
      team,
      type: element || 'unknown',
      time,
    });
  }

  getDragonKills(gameTime = Infinity) {
    const limit = typeof gameTime === 'number' && Number.isFinite(gameTime) ? gameTime + 2 : Infinity;
    const out = [];
    for (const entry of this.observedDragons) {
      if ((entry.time ?? 0) > limit) continue;
      const team = entry.team ?? this.resolveTeamForActors(entry.killer, entry.assisters);
      if (!team) continue;
      out.push({ team, type: entry.type || 'unknown', time: entry.time ?? 0 });
    }
    return out;
  }

  getOrCreateTrackerByName(name) {
    const existing = this.findTracker(name);
    if (existing) return existing;
    if (this.hasSyncedPlayers || isNonChampionActor(name)) return null;
    const key = normalizeKey(name);
    if (!key) return null;
    const tracker = this.createTracker(null, '', 0, null);
    tracker.csBaseline = null;
    this.trackers.push(tracker);
    this.aliasToTracker.set(key, tracker);
    return tracker;
  }

  creditEpicCsOnce(tracker, kind, csDelta, eventTime, sourceTag) {
    if (!tracker || !kind || csDelta <= 0) return false;
    const otherSource = sourceTag === 'onkill' ? 'spectator' : 'onkill';
    const bucket = Math.round(Number(eventTime) || 0);

    for (const dt of [0, -1, 1]) {
      const peerKey = `${otherSource}:${kind}:${bucket + dt}`;
      const pending = this.pendingEpicCsMatch.get(peerKey) || 0;
      if (pending > 0) {
        if (pending === 1) this.pendingEpicCsMatch.delete(peerKey);
        else this.pendingEpicCsMatch.set(peerKey, pending - 1);
        return false;
      }
    }

    if (this.pendingEpicCsMatch.size >= MAX_SEEN_KEYS) {
      this.pendingEpicCsMatch.clear();
    }
    const ownKey = `${sourceTag}:${kind}:${bucket}`;
    this.pendingEpicCsMatch.set(ownKey, (this.pendingEpicCsMatch.get(ownKey) || 0) + 1);
    tracker.csFromEvents += csDelta;
    return true;
  }

  distributeTeamGold(teamSide, amount, preferredPositions = []) {
    if (!teamSide || amount <= 0) return false;
    const teamTrackers = this.trackers.filter((t) => t.team === teamSide);
    if (teamTrackers.length === 0) return false;

    const laneTrackers = preferredPositions.length > 0
      ? teamTrackers.filter((t) => preferredPositions.includes(t.position))
      : [];
    const targets = laneTrackers.length > 0 ? laneTrackers : teamTrackers;
    const share = amount / targets.length;
    for (const t of targets) {
      t.extraGold += share;
    }
    return true;
  }

  findTrackerForPlayer(player) {
    for (const a of playerAliases(player)) {
      const tracker = this.aliasToTracker.get(a);
      if (tracker) return tracker;
    }
    return null;
  }

  getPlayerSupportTierTimes(player) {
    return this.findTrackerForPlayer(player)?.supportTierTimes ?? null;
  }

  getPlayerBotQuestState(player) {
    return this.findTrackerForPlayer(player)?.botQuest ?? null;
  }

  /**
   * Returns individual unit-kill + plate + direct gold accumulated for a player
   * by LiveEvents (plus pre-attach CS baseline priced via gold-data.json).
   */
  getPlayerTrackedGold(player, currentCs = 0, gameTime = this.lastGameTime, gameMode = this.gameMode, position = '') {
    const tracker = this.findTrackerForPlayer(player);
    const resolvedPos = position || player?.position || tracker?.position || '';
    const resolvedMode = gameMode || this.gameMode || 'CLASSIC';

    if (!tracker) {
      return estimateCumulativeCsGold(currentCs, gameTime, resolvedMode, resolvedPos);
    }
    if (tracker.baselineCs === null) {
      tracker.baselineCs = tracker.lastCs ?? currentCs;
      if (tracker.baselineTime === null && typeof gameTime === 'number' && gameTime > 0) {
        tracker.baselineTime = gameTime;
      }
    }
    const baseEvalTime = tracker.baselineTime ?? gameTime ?? 0;
    const baseGold = estimateCumulativeCsGold(tracker.baselineCs, baseEvalTime, resolvedMode, resolvedPos);
    return baseGold + tracker.killGold + tracker.plateGold + tracker.extraGold;
  }

  /**
   * Returns exact real-time Creep Score (CS) tracked via LiveEvents
   * without Riot's /allgamedata 10-by-10 rounding limitation.
   */
  getPlayerTrackedCs(player, currentApiCs = 0) {
    const tracker = this.findTrackerForPlayer(player);
    if (!tracker) {
      return currentApiCs;
    }
    const base = tracker.csBaseline !== null ? tracker.csBaseline : currentApiCs;
    return Math.max(currentApiCs, Math.floor(base + tracker.csFromEvents + 1e-6));
  }

  // Alias preserved for compatibility
  getPlayerUnitGold(player, currentCs = 0, gameTime = this.lastGameTime, gameMode = this.gameMode, position = '') {
    return this.getPlayerTrackedGold(player, currentCs, gameTime, gameMode, position);
  }

  /**
   * Returns explicit kill gold payout from LiveEvents for a champion kill if reported.
   */
  getChampionKillExplicitGold(killerName, victimName, eventTime) {
    const kKey = normalizeKey(killerName);
    const vKey = normalizeKey(victimName);
    const bucket = Math.round(Number(eventTime) || 0);
    for (let dt = -2; dt <= 2; dt++) {
      const hit = this.championKillPayouts.get(`${kKey}:${vKey}:${bucket + dt}`);
      if (typeof hit === 'number' && hit > 0) return hit;
    }
    return null;
  }

  /**
   * Credits any unattributed objective / structure gold reported on LiveEvents
   * that was not yet mirrored in /allgamedata events, guaranteeing no double count.
   */
  getFallbackAdjustments(allGameEvents, gameTime = this.lastGameTime) {
    const existingKeys = new Set();
    let fallbackFirstBrickAwarded = false;
    for (const e of allGameEvents || []) {
      const t = Math.round(Number(e.EventTime) || 0);
      existingKeys.add(`${e.EventName}:${t}`);
      existingKeys.add(`${e.EventName}:${t - 1}`);
      existingKeys.add(`${e.EventName}:${t + 1}`);
      if (e.TurretKilled) existingKeys.add(`Turret:${e.TurretKilled}`);
      if (e.EventName === 'TurretKilled') fallbackFirstBrickAwarded = true;
    }

    const perPlayerDelta = new Map();
    const addToTracker = (tracker, amount) => {
      if (!tracker || amount <= 0) return;
      perPlayerDelta.set(tracker, (perPlayerDelta.get(tracker) || 0) + amount);
    };

    for (const obj of this.pendingSpectatorObjectives) {
      const mapped = obj.allDataType;
      const t = Math.round(obj.eventTime);
      if (mapped && existingKeys.has(`${mapped}:${t}`)) continue;

      const tracker = this.findTracker(obj.killer);
      if (!tracker) continue;
      const payout = getEpicObjectiveGold(obj.kind, Boolean(obj.isElder));
      const killerBonus = obj.gold > 0 ? obj.gold : payout.killerBonus;
      addToTracker(tracker, killerBonus);
      if (payout.globalPerPlayer > 0 && tracker.team) {
        for (const mate of this.trackers) {
          if (mate.team === tracker.team) addToTracker(mate, payout.globalPerPlayer);
        }
      }
    }

    for (const st of this.pendingSpectatorStructures) {
      if (existingKeys.has(`Turret:${st.structure}`)) continue;
      const side = destroyingTeamFromStructure(st.structure);
      if (!side) continue;
      const evTime = st.eventTime || gameTime || 0;
      const includePlateFallback = !this.hasObservedTurretPlates ||
        (this.firstLiveEventTime !== null && evTime <= this.firstLiveEventTime);
      const econ = getTurretDestructionEconomy(st.structure, evTime, includePlateFallback);

      for (const mate of this.trackers) {
        if (mate.team === side) addToTracker(mate, econ.globalPerPlayer);
      }

      const firstBonus = !fallbackFirstBrickAwarded ? econ.firstTurretBonus : 0;
      fallbackFirstBrickAwarded = true;
      const tracker = this.findTracker(st.killer);
      const localTotal = (st.gold > 0 ? st.gold : econ.localGold) + firstBonus;
      if (tracker) {
        addToTracker(tracker, localTotal);
      } else if (firstBonus > 0) {
        const teamTrackers = this.trackers.filter((t) => t.team === side);
        if (teamTrackers.length > 0) {
          const share = firstBonus / teamTrackers.length;
          for (const mate of teamTrackers) addToTracker(mate, share);
        }
      }
    }

    return {
      getForPlayer: (player) => {
        const tracker = this.findTrackerForPlayer(player);
        return tracker ? (perPlayerDelta.get(tracker) || 0) : 0;
      },
    };
  }

  feedLine(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed) return false;
    try {
      const parsed = JSON.parse(trimmed);
      return this.feedEvent(parsed);
    } catch {
      return false;
    }
  }

  feedEvent(rawEvent) {
    if (!rawEvent || typeof rawEvent !== 'object') return false;
    this.receivedAnyEvent = true;

    const eventName = String(
      rawEvent.eventname ?? rawEvent.EventName ?? rawEvent.type ?? '',
    ).trim();
    if (!eventName || /^OnDie$/i.test(eventName)) return false;

    const data = rawEvent.EventData && typeof rawEvent.EventData === 'object'
      ? rawEvent.EventData
      : rawEvent;

    const rawTime = Number(rawEvent.EventTime ?? rawEvent.eventtime ?? data.EventTime ?? 0) || 0;
    const eventTime = rawTime > 0 ? rawTime : this.lastGameTime;
    if (this.firstLiveEventTime === null && eventTime > 0) {
      this.firstLiveEventTime = eventTime;
    }
    const eventId = rawEvent.EventID ?? rawEvent.eventid ?? null;
    const killer = String(
      data.source ?? data.Source ?? data.KillerName ?? data.Receiver ?? data.PlayerName ?? '',
    );
    const victim = String(
      data.other ?? data.Other ?? data.VictimName ?? data.Turret ?? data.Target ?? '',
    );
    const assisters = Array.isArray(data.Assisters ?? data.Participants)
      ? (data.Assisters ?? data.Participants).map(String)
      : [];

    const dedupeKey = eventId !== null && eventId !== undefined
      ? `id:${eventId}:${eventName}`
      : `${eventName}:${eventTime.toFixed(2)}:${killer}:${victim}`;
    if (this.seenKeys.has(dedupeKey)) return false;
    if (this.seenKeys.size >= MAX_SEEN_KEYS) this.seenKeys.clear();
    this.seenKeys.add(dedupeKey);

    const explicitGold = Number(data.gold ?? data.Gold ?? data.GoldEarned ?? data.Amount ?? 0);
    const hasExplicitGold = Number.isFinite(explicitGold) && explicitGold > 0;

    // 1. Direct gold / bounty grant events (attributed to individual player)
    if (/^On(Gold|GainGold|GoldEarned|Bounty)/i.test(eventName) && hasExplicitGold) {
      const tracker = this.getOrCreateTrackerByName(killer);
      if (tracker) {
        tracker.extraGold += explicitGold;
        return true;
      }
      return false;
    }

    // 2. Champion kill event with explicit bounty/gold payout
    if (/^On(ChampionKill|KillChampion)/i.test(eventName) ||
        (/^OnKill$/i.test(eventName) && isChampionKillVictim(victim, this.aliasToTracker))) {
      if (hasExplicitGold && killer && victim) {
        const key = `${normalizeKey(killer)}:${normalizeKey(victim)}:${Math.round(eventTime)}`;
        this.championKillPayouts.set(key, explicitGold);
        return true;
      }
      return false;
    }

    // 3. Unit kill (minions, jungle monsters, wards, pets, epic CS)
    if (/^OnKill$/i.test(eventName)) {
      if (/^Turret_/i.test(victim)) {
        this.pendingSpectatorStructures.push({
          structure: victim,
          killer,
          eventTime,
          gold: hasExplicitGold ? explicitGold : 0,
        });
        return true;
      }

      const econ = getUnitEconomyAtTime(victim, eventTime, {
        avgChampionLevel: this.avgChampionLevel,
        gameMode: this.gameMode,
      });
      const bounty = hasExplicitGold ? explicitGold : econ.gold;
      const csDelta = econ.cs;
      if (bounty <= 0 && csDelta <= 0) return false;

      if (econ.epicKind === 'Dragon' || /^SRU_Dragon/i.test(victim)) {
        this.recordDragonKill(killer, assisters, victim, eventTime);
      }

      const tracker = this.getOrCreateTrackerByName(killer);
      let credited = false;
      if (tracker) {
        if (bounty > 0) {
          tracker.killGold += bounty;
          credited = true;
        }
        if (!hasExplicitGold && tracker.botQuest?.completed && /Minion(Melee|Ranged|Wizard|Siege|Super)/i.test(victim)) {
          tracker.extraGold += BOT_ROLE_MINION_BONUS;
          credited = true;
        }
        if (csDelta > 0) {
          if (econ.epicKind) {
            if (this.creditEpicCsOnce(tracker, econ.epicKind, csDelta, eventTime, 'onkill')) {
              credited = true;
            }
          } else {
            tracker.csFromEvents += csDelta;
            credited = true;
          }
        }
      }

      // Ward reveal assist: killer + spotter each receive 100% of remaining ward bounty (gold-data.json)
      if (econ.isWard && bounty > 0 && assisters.length > 0) {
        const assistGold = bounty / assisters.length;
        for (const a of assisters) {
          const aTracker = this.findTracker(a);
          if (aTracker) {
            aTracker.killGold += assistGold;
            credited = true;
          }
        }
      }
      return credited;
    }

    // 4. Turret plates (time-decaying on Outer in Patch 26.1, fixed 120g on Inner/Inhib)
    if (/^OnTurretPlateDestroyed/i.test(eventName)) {
      this.hasObservedTurretPlates = true;
      const plateGold = hasExplicitGold ? explicitGold : getTurretPlateGoldAtTime(victim, eventTime);
      const participants = [];
      const killerTracker = this.findTracker(killer);
      if (killerTracker) participants.push(killerTracker);
      for (const a of assisters) {
        const aTracker = this.findTracker(a);
        if (aTracker && !participants.includes(aTracker)) participants.push(aTracker);
      }

      if (participants.length > 0) {
        const share = plateGold / participants.length;
        for (const t of participants) t.plateGold += share;
        return true;
      }

      const side = destroyingTeamFromStructure(victim);
      const lanes = laneFromStructureName(victim);
      return this.distributeTeamGold(side, plateGold, lanes);
    }

    // 5. Spectator epic objective hooks (deduped against /allgamedata at render time)
    for (const spec of SPECTATOR_EPIC_HOOKS) {
      if (spec.pattern.test(eventName)) {
        if (spec.kind === 'Dragon') {
          this.recordDragonKill(
            killer,
            assisters,
            data.DragonType ?? data.dragonType ?? data.Element ?? victim,
            eventTime,
          );
        }
        const payout = getEpicObjectiveGold(spec.kind);
        this.pendingSpectatorObjectives.push({
          kind: spec.kind,
          allDataType: spec.allDataType,
          killer,
          eventTime,
          gold: hasExplicitGold ? explicitGold : payout.killerBonus,
        });
        const tracker = killer ? this.getOrCreateTrackerByName(killer) : null;
        if (tracker && payout.cs > 0) {
          this.creditEpicCsOnce(tracker, spec.kind, payout.cs, eventTime, 'spectator');
        }
        return true;
      }
    }

    return false;
  }
}
