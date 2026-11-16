// ============================================
// League Economy Lookup & Formula Engine
// Loads verified Season 2026 rules from gold-data.json
// and evaluates gold/CS rewards as functions of gameTime (x).
// ============================================

import fs from 'fs';

export const GOLD_DATA = JSON.parse(
  fs.readFileSync(new URL('./gold-data.json', import.meta.url), 'utf-8'),
);

function clampLevel(level) {
  const n = Number(level);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(18, n));
}

function resolveModeKey(gameMode) {
  return String(gameMode || '').toUpperCase() === 'ARAM' ? 'ARAM' : 'CLASSIC';
}

function compilePatterns(patterns = []) {
  return patterns.map((p) => new RegExp(p, 'i'));
}

const MINION_MATCHERS = Object.fromEntries(
  ['CLASSIC', 'ARAM'].map((mode) => {
    const units = GOLD_DATA.minions?.[mode]?.units ?? {};
    const list = Object.entries(units).map(([id, spec]) => ({
      id,
      spec,
      regexes: compilePatterns(spec.patterns?.length ? spec.patterns : [id]),
    }));
    return [mode, list];
  }),
);

// Ordered longest/most-specific keys first so _Mini / MiniMini match before base monster names
const MONSTER_ORDER = [
  'SRU_Murkwolf_Mini',
  'SRU_Murkwolf',
  'SRU_Razorbeak_Mini',
  'SRU_Razorbeak',
  'SRU_KrugMiniMini',
  'SRU_KrugMini',
  'SRU_Krug',
  'SRU_Horde_Mini',
  'SRU_RiftHerald_Mercenary',
  'SRU_Gromp',
  'SRU_Blue',
  'SRU_Red',
  'Sru_Crab',
];

const MONSTER_MATCHERS = MONSTER_ORDER
  .filter((id) => GOLD_DATA.monsters?.units?.[id])
  .map((id) => {
    const spec = GOLD_DATA.monsters.units[id];
    const hasMiniSuffix = /Mini/i.test(id);
    const regex = /^SRU_(Gromp|Blue|Red)$/i.test(id) && !hasMiniSuffix
      ? new RegExp(`^${id}(?!.*Mini)`, 'i')
      : new RegExp(`^${id}`, 'i');
    return { id, spec, regex };
  });

const WARD_MATCHERS = Object.entries(GOLD_DATA.wardsAndSummons?.wards ?? {})
  .filter(([, spec]) => spec && typeof spec === 'object' && typeof spec.baseGold === 'number')
  .map(([id, spec]) => ({ id, spec, regex: new RegExp(id, 'i') }));

const TRAP_SUMMON_REGEX_OVERRIDES = {
  Teemo_NoxiousTrap: [/Teemo.*(Trap|Mushroom)|NoxiousTrap|BantamTrap/i],
  Shaco_JackInTheBox: [/ShacoBox|JackInTheBox/i],
  Yorick_MistWalker: [/YorickGhoul|MistWalker/i],
  Yorick_MaidenOfTheMist: [/YorickBigGhoul|MaidenOfTheMist/i],
  Annie_Tibbers: [/AnnieTibbers|^Tibbers/i],
  Ivern_Daisy: [/IvernTotem|Daisy/i],
  BelVeth_VoidRemora: [/VoidRemora|Belveth.*(Minion|Spore|Voidling)/i],
  Illaoi_Tentacle: [/IllaoiTentacle/i],
  Gangplank_PowderKeg: [/GangplankBarrel|PowderKeg/i],
};

const TRAP_SUMMON_MATCHERS = Object.entries(GOLD_DATA.wardsAndSummons?.trapsAndSummons ?? {})
  .map(([id, spec]) => {
    const patterns = spec.patterns?.length
      ? compilePatterns(spec.patterns)
      : (TRAP_SUMMON_REGEX_OVERRIDES[id] ?? [new RegExp(id.replace(/_/g, '.*'), 'i')]);
    return { id, spec, regexes: patterns };
  });

const STRUCTURE_OR_EPIC_REGEXES = [
  /^Turret_/i,
  /^Barracks_/i,
  /Inhib/i,
];

const EPIC_PATTERNS = [
  { kind: 'Dragon', regex: /^SRU_Dragon/i, defaultKey: 'elementalDragon', elderKey: 'elderDragon', defaultCs: 4 },
  { kind: 'Herald', regex: /^SRU_RiftHerald$/i, defaultKey: 'riftHerald', defaultCs: 4 },
  { kind: 'Worm', regex: /^SRU_Horde(?!_Mini)/i, defaultKey: 'voidgrubs', defaultCs: 2 },
  { kind: 'Baron', regex: /^SRU_Baron/i, defaultKey: 'baronNashor', defaultCs: 4 },
  { kind: 'Atakhan', regex: /^SRU_Atakhan/i, defaultKey: 'atakhanLegacy2025', defaultCs: 4 },
];

const AVERAGE_JUNGLE_GOLD_PER_CS = (() => {
  const m = GOLD_DATA.monsters?.units ?? {};
  const fullCampGold =
    (m.SRU_Gromp?.baseGold ?? 80) +
    (m.SRU_Blue?.baseGold ?? 90) +
    (m.SRU_Red?.baseGold ?? 90) +
    (m.SRU_Murkwolf?.campTotalGold ?? 85) +
    (m.SRU_Razorbeak?.campTotalGold ?? 75) +
    (m.SRU_Krug?.campTotalGold ?? 109);
  const fullCampCs = 6 * 4;
  return fullCampGold / fullCampCs;
})();

/**
 * Evaluate starting and ambient/passive gold at gameTime (seconds).
 */
export function getPassiveGoldAtTime(gameTime, gameMode = 'CLASSIC') {
  const modeKey = resolveModeKey(gameMode);
  const cfg = GOLD_DATA.startingAndPassiveGold?.[modeKey] ?? GOLD_DATA.startingAndPassiveGold.CLASSIC;
  const startGold = cfg.startGold ?? 500;
  const startTime = cfg.passiveGold?.startTime ?? 65;
  const rate = cfg.passiveGold?.goldPerSecond ?? 2.04;
  const passiveGold = Math.max(0, (Number(gameTime) || 0) - startTime) * rate;
  return { startGold, passiveGold };
}

/**
 * Evaluate cannon/siege (and super) minion gold at gameTime (seconds).
 */
export function getCannonGoldAtTime(gameTime, gameMode = 'CLASSIC') {
  const modeKey = resolveModeKey(gameMode);
  const spec = GOLD_DATA.minions?.[modeKey]?.units?.MinionSiege;
  if (!spec) return 50;
  if (!spec.scaleByTime) return spec.baseGold ?? 60;
  const start = spec.startTime ?? 30;
  const interval = spec.upgradeIntervalSeconds ?? 90;
  const step = spec.goldPerUpgrade ?? 1;
  const upgrades = Math.floor(Math.max(0, (Number(gameTime) || 0) - start) / interval);
  const raw = (spec.baseGold ?? 50) + upgrades * step;
  return typeof spec.maxGold === 'number' ? Math.min(spec.maxGold, raw) : raw;
}

/**
 * Identify epic objective kind ('Dragon' | 'Herald' | 'Worm' | 'Baron' | 'Atakhan') from victim unit name.
 */
export function epicKindForVictim(victimName) {
  const v = String(victimName || '');
  for (const entry of EPIC_PATTERNS) {
    if (entry.regex.test(v)) return entry.kind;
  }
  return null;
}

/**
 * Return gold/CS for a non-champion killed unit at gameTime (seconds), querying gold-data.json.
 */
export function getUnitEconomyAtTime(victimName, gameTime = 0, options = {}) {
  const v = String(victimName || '');
  if (!v) return { gold: 0, cs: 0, isWard: false, epicKind: null };

  for (const r of STRUCTURE_OR_EPIC_REGEXES) {
    if (r.test(v)) return { gold: 0, cs: 0, isWard: false, epicKind: null };
  }

  for (const epic of EPIC_PATTERNS) {
    if (epic.regex.test(v)) {
      const obj = GOLD_DATA.epicObjectives?.[epic.defaultKey];
      const cs = obj?.csPerGrub ?? obj?.cs ?? epic.defaultCs;
      return { gold: 0, cs, isWard: false, epicKind: epic.kind };
    }
  }

  const modeKey = resolveModeKey(options.gameMode);
  for (const { spec, regexes } of MINION_MATCHERS[modeKey] ?? MINION_MATCHERS.CLASSIC) {
    if (regexes.some((r) => r.test(v))) {
      const gold = spec.scaleByTime ? getCannonGoldAtTime(gameTime, modeKey) : (spec.baseGold ?? 0);
      return { gold, cs: spec.cs ?? 1, isWard: false, epicKind: null };
    }
  }

  for (const { id, spec, regex } of MONSTER_MATCHERS) {
    if (regex.test(v)) {
      let gold = spec.baseGold ?? 0;
      if (id === 'Sru_Crab' && spec.scaleByTime) {
        const fallbackLevel = Math.floor(1 + Math.max(0, (Number(gameTime) || 0) - (spec.spawnTime ?? 175)) / 100);
        const lvl = clampLevel(options.avgChampionLevel ?? fallbackLevel);
        const minG = spec.minGold ?? spec.baseGold ?? 55;
        const maxG = spec.maxGold ?? 121;
        gold = Math.round(minG + (maxG - minG) * ((lvl - 1) / 17));
      }
      return { gold, cs: spec.cs ?? 0, isWard: false, epicKind: null };
    }
  }

  for (const { spec, regex } of WARD_MATCHERS) {
    if (regex.test(v)) {
      return { gold: spec.baseGold ?? 0, cs: spec.cs ?? 0, isWard: true, epicKind: null };
    }
  }

  for (const { spec, regexes } of TRAP_SUMMON_MATCHERS) {
    if (regexes.some((r) => r.test(v))) {
      return { gold: spec.baseGold ?? 0, cs: 0, isWard: false, epicKind: null };
    }
  }

  if (/VoidSpawn/i.test(v)) {
    return { gold: GOLD_DATA.monsters?.units?.SRU_Horde_Mini?.baseGold ?? 1, cs: 0, isWard: false, epicKind: null };
  }

  return { gold: 0, cs: 0, isWard: false, epicKind: null };
}

/**
 * Evaluate average gold per CS at a given gameTime, reading wave segments from gold-data.json.
 */
export function getGoldPerCsAtTime(gameTime, gameMode = 'CLASSIC', position = '') {
  if (String(position || '').toUpperCase() === 'JUNGLE' && resolveModeKey(gameMode) === 'CLASSIC') {
    return AVERAGE_JUNGLE_GOLD_PER_CS;
  }

  const modeKey = resolveModeKey(gameMode);
  if (modeKey === 'ARAM') {
    const u = GOLD_DATA.minions?.ARAM?.units;
    const melee = u?.MinionMelee?.baseGold ?? 20;
    const ranged = u?.MinionRanged?.baseGold ?? 14;
    const cannon = u?.MinionSiege?.baseGold ?? 60;
    // ARAM spawns 3 melee + 3 caster every wave, cannon every 2 waves (13 CS per 2 waves)
    return (6 * melee + 6 * ranged + cannon) / 13;
  }

  const segments = GOLD_DATA.minions?.CLASSIC?.averageGoldPerCsByTime?.segments ?? [];
  const t = Math.max(30, Number(gameTime) || 0);
  const seg = segments.find((s) => t >= s.startTime && (s.endTime === null || t < s.endTime))
    ?? segments[segments.length - 1];
  if (!seg) return 19;

  const cannonGold = getCannonGoldAtTime(t, 'CLASSIC');
  const baseNonCannon = seg.nonCannonCycleGold ?? 306;
  const cannons = seg.cannonsPerCycle ?? 1;
  return (baseNonCannon + cannons * cannonGold) / seg.csPerCycle;
}

/**
 * Integrate cumulative CS gold over game phases [firstWave .. gameTime] for fallback estimation
 * when unit-by-unit LiveEvents are unavailable.
 */
export function estimateCumulativeCsGold(cs, gameTime, gameMode = 'CLASSIC', position = '') {
  const totalCs = Math.max(0, Number(cs) || 0);
  if (totalCs <= 0) return 0;

  if (String(position || '').toUpperCase() === 'JUNGLE' || resolveModeKey(gameMode) === 'ARAM') {
    return totalCs * getGoldPerCsAtTime(gameTime, gameMode, position);
  }

  const tNow = Math.max(30, Number(gameTime) || 0);
  const schedule = GOLD_DATA.minions?.CLASSIC?.waveSchedule ?? [];
  const segments = GOLD_DATA.minions?.CLASSIC?.averageGoldPerCsByTime?.segments ?? [];
  if (segments.length === 0 || schedule.length === 0) {
    return totalCs * getGoldPerCsAtTime(tNow, gameMode, position);
  }

  let weightedGold = 0;
  let weightedCs = 0;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (tNow <= seg.startTime) break;
    const segEnd = seg.endTime === null ? tNow : Math.min(tNow, seg.endTime);
    const dt = Math.max(0, segEnd - seg.startTime);
    if (dt <= 0) continue;

    const waveInterval = schedule[i]?.waveIntervalSeconds ?? 30;
    const csPerCycle = seg.csPerCycle || 1;
    const wavesPerCycle = seg.wavesPerCycle || 1;
    const csRate = csPerCycle / (wavesPerCycle * waveInterval);
    const midTime = (seg.startTime + segEnd) / 2;
    const rateGoldPerCs = getGoldPerCsAtTime(midTime, 'CLASSIC', '');
    const segCsWeight = dt * csRate;

    weightedCs += segCsWeight;
    weightedGold += segCsWeight * rateGoldPerCs;
  }

  if (weightedCs <= 0) return totalCs * getGoldPerCsAtTime(tNow, 'CLASSIC', position);
  return totalCs * (weightedGold / weightedCs);
}

/**
 * Return local turret plate gold at gameTime (seconds) from gold-data.json.
 * In Patch 26.1, Outer plates start at 120g and decay -10g/min from 11:00 (660s) to a 80g floor;
 * Inner and Inhibitor plates stay at 120g permanently.
 */
export function getTurretPlateGoldAtTime(turretName, gameTime = 0) {
  const name = String(turretName || '');
  const plates = GOLD_DATA.structures?.turretPlates ?? {};

  if (/_02_/.test(name)) return plates.inner?.baseGoldPerPlate ?? 120;
  if (/_01_/.test(name)) return plates.inhibitor?.baseGoldPerPlate ?? 120;
  if (/_0[45]_/.test(name)) return 0;

  const outer = plates.outer ?? {};
  const base = outer.baseGoldPerPlate ?? 120;
  const minGold = outer.minGoldPerPlate ?? 80;
  const decayStart = outer.decayStartTime ?? 660;
  const decayInterval = outer.decayIntervalSeconds ?? 60;
  const decayAmount = outer.decayGoldPerMinute ?? 10;
  const maxDecay = outer.maxDecayPerPlate ?? 40;

  const decaySteps = Math.floor(Math.max(0, (Number(gameTime) || 0) - decayStart) / decayInterval);
  const decay = Math.min(maxDecay, decaySteps * decayAmount);
  return Math.max(minGold, base - decay);
}

/**
 * Return turret destruction gold parameters from gold-data.json.
 * When includePlateFallback is true (e.g. without LiveEvents plate telemetry), localGold equals
 * the remaining/tier 5-plate gold pool evaluated at gameTime so destroyed towers still account for plate income.
 */
export function getTurretDestructionEconomy(turretName, gameTime = 0, includePlateFallback = false) {
  const name = String(turretName || '');
  const td = GOLD_DATA.structures?.turretDestruction ?? {};
  const tp = GOLD_DATA.structures?.turretPlates ?? {};
  const firstTurretBonus = td.firstTurretBonus?.bonusLocalGold ?? 300;

  let tierKey = 'outer';
  if (/_02_/.test(name)) tierKey = 'inner';
  else if (/_01_/.test(name)) tierKey = 'inhibitor';
  else if (/_0[45]_/.test(name)) tierKey = 'nexus';

  const spec = td[tierKey] ?? {};
  const globalPerPlayer = spec.globalGoldPerPlayer ?? 0;

  let localGold = spec.localGoldOnDestruction ?? 0;
  if (includePlateFallback && tierKey !== 'nexus') {
    const plateCount = tp[tierKey]?.platesPerTurret ?? 5;
    localGold = plateCount * getTurretPlateGoldAtTime(name, gameTime);
  }

  return { tier: tierKey, globalPerPlayer, localGold, firstTurretBonus };
}

/**
 * Return epic objective gold & CS payout from gold-data.json.
 */
export function getEpicObjectiveGold(kindOrEventName, isElder = false) {
  const epics = GOLD_DATA.epicObjectives ?? {};
  const key = String(kindOrEventName || '');

  if (key === 'DragonKill' || key === 'Dragon') {
    const spec = isElder ? epics.elderDragon : epics.elementalDragon;
    return {
      killerBonus: spec?.killerGold ?? (isElder ? 100 : 25),
      globalPerPlayer: spec?.globalGoldPerPlayer ?? (isElder ? 150 : 0),
      cs: 4,
    };
  }
  if (key === 'HordeKill' || key === 'Worm') {
    const spec = epics.voidgrubs;
    return {
      killerBonus: spec?.killerBonusGold ?? 20,
      globalPerPlayer: spec?.globalGoldPerPlayer ?? 10,
      cs: spec?.csPerGrub ?? 2,
    };
  }
  if (key === 'HeraldKill' || key === 'Herald') {
    const spec = epics.riftHerald;
    return {
      killerBonus: spec?.killerGold ?? 100,
      globalPerPlayer: spec?.globalGoldPerPlayer ?? 0,
      cs: spec?.cs ?? 4,
    };
  }
  if (key === 'BaronKill' || key === 'Baron') {
    const spec = epics.baronNashor;
    return {
      killerBonus: spec?.killerGold ?? 100,
      globalPerPlayer: spec?.globalGoldPerPlayer ?? 150,
      cs: spec?.cs ?? 4,
    };
  }
  if (key === 'AtakhanKill' || key === 'Atakhan') {
    const spec = epics.atakhanLegacy2025?.legacySeason2025;
    return {
      killerBonus: spec?.killerGold ?? 100,
      globalPerPlayer: 0,
      cs: 4,
    };
  }
  return { killerBonus: 0, globalPerPlayer: 0, cs: 0 };
}

/**
 * Return champion kill base gold scaling by victim level (300g L1-6, +10g/lvl L7-18 up to 420g).
 */
export function getBaseKillGoldForLevel(victimLevel = 1) {
  const cfg = GOLD_DATA.championsAndBounties?.baseKillGoldByLevel ?? {};
  const lvl = clampLevel(victimLevel);
  const base = cfg.levels1To6 ?? 300;
  const max = cfg.maxBaseGold ?? 420;
  return Math.min(max, base + Math.max(0, lvl - 6) * 10);
}

/**
 * Return support item passive & quest progression rules from gold-data.json.
 */
export function getSupportEconomyForItems(itemList, gameTime, gameMode = 'CLASSIC', tierTimes = null) {
  const sup = GOLD_DATA.supportItems ?? {};
  const t2Ids = new Set(sup.itemIDs?.tier2 ?? [3866]);
  const t3Ids = new Set(sup.itemIDs?.tier3 ?? [3867, 3869, 3870, 3871, 3876, 3877]);
  const allSupIds = new Set([...(sup.itemIDs?.tier1 ?? [3865]), ...t2Ids, ...t3Ids]);

  const hasTier3 = itemList.some((i) => t3Ids.has(i.itemID));
  const hasTier2 = itemList.some((i) => t2Ids.has(i.itemID));
  const hasSupportItem = itemList.some((i) => allSupIds.has(i.itemID));
  if (!hasSupportItem || resolveModeKey(gameMode) === 'ARAM') {
    return { isSupportItemHolder: hasSupportItem, questGold: 0, passiveGp10: 0, tier: 0 };
  }

  const tier = hasTier3 ? 3 : hasTier2 ? 2 : 1;
  const t1Cfg = sup.tiers?.WorldAtlas ?? {};
  const t2Cfg = sup.tiers?.RunicCompass ?? {};
  const t3Cfg = sup.tiers?.BountyOfWorldsAndTier3 ?? {};

  const t1Rate = t1Cfg.passiveGoldPerSecond ?? 0.3;
  const t2Rate = t2Cfg.passiveGoldPerSecond ?? 0.5;
  const t3Rate = t3Cfg.passiveGoldPerSecond ?? 0.9;
  const t1Cap = t1Cfg.questThresholdGold ?? 400;
  const t2TotalCap = t2Cfg.cumulativeQuestThreshold ?? 1200;

  const t = Math.max(0, Number(gameTime) || 0);
  const startPassive = GOLD_DATA.startingAndPassiveGold?.CLASSIC?.passiveGold?.startTime ?? 65;

  // Approximate quest progression curve (~1.45 g/s active charge usage from ~85s minion clash)
  const approxQuest = Math.max(0, t - 85) * 1.45;
  const questGold = tier === 3
    ? t2TotalCap
    : tier === 2
      ? Math.max(t1Cap, Math.min(t2TotalCap, approxQuest))
      : Math.min(t1Cap, approxQuest);

  let passiveGp10 = 0;
  if (tierTimes && typeof tierTimes.t1Start === 'number') {
    const tStart = Math.max(startPassive, tierTimes.t1Start);
    const t2Start = typeof tierTimes.t2Start === 'number' ? Math.max(tStart, tierTimes.t2Start) : t;
    const t3Start = typeof tierTimes.t3Start === 'number' ? Math.max(t2Start, tierTimes.t3Start) : t;

    if (tier === 1) {
      passiveGp10 = Math.max(0, t - tStart) * t1Rate;
    } else if (tier === 2) {
      passiveGp10 = Math.max(0, t2Start - tStart) * t1Rate + Math.max(0, t - t2Start) * t2Rate;
    } else {
      passiveGp10 =
        Math.max(0, t2Start - tStart) * t1Rate +
        Math.max(0, t3Start - t2Start) * t2Rate +
        Math.max(0, t - t3Start) * t3Rate;
    }
  } else {
    const activeDur = Math.max(0, t - startPassive);
    if (tier === 1) {
      passiveGp10 = activeDur * t1Rate;
    } else if (tier === 2) {
      const estT2Start = Math.min(t, Math.max(startPassive, 360));
      passiveGp10 = (estT2Start - startPassive) * t1Rate + Math.max(0, t - estT2Start) * t2Rate;
    } else {
      const estT2Start = Math.min(t, Math.max(startPassive, 360));
      const estT3Start = Math.min(t, Math.max(estT2Start, 860));
      passiveGp10 =
        (estT2Start - startPassive) * t1Rate +
        (estT3Start - estT2Start) * t2Rate +
        Math.max(0, t - estT3Start) * t3Rate;
    }
  }

  return { isSupportItemHolder: true, questGold, passiveGp10, tier };
}
