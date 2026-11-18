// ============================================
// Live Client Data Service
// ============================================
// Polls the in-game Live Client Data API at
// https://127.0.0.1:2999/liveclientdata/ to
// stream scoreboard / gold / objective data.
// ============================================

import { EventEmitter } from 'events';
import https from 'https';
import type {
  AllGameData,
  InGameState,
  PlayerState,
  TeamState,
  DragonKill,
  GameEventState,
} from '../types';

/** Accept the Riot self-signed certificate. */
const insecureAgent = new https.Agent({ rejectUnauthorized: false });

/**
 * LiveClientService polls the Riot Live Client Data API and transforms
 * the raw payload into a normalised `InGameState` for overlays.
 */
export class LiveClientService extends EventEmitter {
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private latestData: AllGameData | null = null;

  /** Polling interval in milliseconds. */
  private readonly POLL_INTERVAL_MS: number;

  constructor(pollIntervalMs = 1000) {
    super();
    this.POLL_INTERVAL_MS = pollIntervalMs;
  }

  // ----- public API -----

  /** Begin polling the Live Client Data API. */
  startPolling(): void {
    if (this.pollTimer) return; // already running

    this.pollTimer = setInterval(() => {
      this.fetchAllGameData().catch(() => {
        // Game may not be running — silently retry next tick
      });
    }, this.POLL_INTERVAL_MS);

    // Also fetch immediately
    this.fetchAllGameData().catch(() => {});
  }

  /** Stop polling. */
  stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /** Register a callback for every successful data update. */
  onUpdate(callback: (state: InGameState) => void): void {
    this.on('update', callback);
  }

  /** Return the most recent raw API data (or null). */
  getAllGameData(): AllGameData | null {
    return this.latestData;
  }

  // ----- internal fetching -----

  /** Fetch `/allgamedata` and emit a normalised update. */
  private async fetchAllGameData(): Promise<void> {
    const data = await this.httpGet<AllGameData>(
      'https://127.0.0.1:2999/liveclientdata/allgamedata',
    );
    this.latestData = data;

    const state = this.transformToInGameState(data);
    this.emit('update', state);
  }

  // ----- transform helpers -----

  /**
   * Convert raw Live Client Data into a unified `InGameState`
   * consumed by overlays and the WebSocket server.
   */
  private transformToInGameState(data: AllGameData): InGameState {
    const orderPlayers = data.allPlayers.filter((p) => p.team === 'ORDER');
    const chaosPlayers = data.allPlayers.filter((p) => p.team === 'CHAOS');

    const blueTeam = this.buildTeamState(orderPlayers, data, 'ORDER');
    const redTeam = this.buildTeamState(chaosPlayers, data, 'CHAOS');

    const players: PlayerState[] = data.allPlayers.map((p) => ({
      summonerName: p.summonerName,
      riotId: p.riotId ?? `${p.riotIdGameName}#${p.riotIdTagLine}`,
      championName: p.championName,
      championId: p.rawChampionName.replace('game_character_displayname_', ''),
      team: p.team === 'ORDER' ? 'blue' : 'red',
      position: p.position,
      level: p.level,
      kills: p.scores.kills,
      deaths: p.scores.deaths,
      assists: p.scores.assists,
      creepScore: p.scores.creepScore,
      gold: this.estimatePlayerGold(p),
      items: p.items.map((i) => ({
        itemId: i.itemID,
        name: i.displayName,
        slot: i.slot,
        count: i.count,
      })),
      isDead: p.isDead,
      respawnTimer: p.respawnTimer,
      summonerSpells: {
        spell1: p.summonerSpells.summonerSpellOne.displayName,
        spell2: p.summonerSpells.summonerSpellTwo.displayName,
      },
    }));

    const events: GameEventState[] = data.events.Events.map((e) => ({
      id: e.EventID,
      type: e.EventName,
      time: e.EventTime,
      data: {
        KillerName: e.KillerName,
        VictimName: e.VictimName,
        Assisters: e.Assisters,
        DragonType: e.DragonType,
        TurretKilled: e.TurretKilled,
        InhibKilled: e.InhibKilled,
        Stolen: e.Stolen,
      } as Record<string, unknown>,
    }));

    return {
      gameTime: data.gameData.gameTime,
      gameMode: data.gameData.gameMode,
      mapTerrain: data.gameData.mapTerrain,
      blueTeam,
      redTeam,
      players,
      events,
    };
  }

  /**
   * Build aggregate stats for one side of the game.
   */
  private buildTeamState(
    teamPlayers: typeof this.latestData extends null
      ? never
      : NonNullable<typeof this.latestData>['allPlayers'],
    data: AllGameData,
    teamId: 'ORDER' | 'CHAOS',
  ): TeamState {
    const totalGold = teamPlayers.reduce(
      (sum, p) => sum + this.estimatePlayerGold(p),
      0,
    );
    const totalKills = teamPlayers.reduce((sum, p) => sum + p.scores.kills, 0);
    const totalDeaths = teamPlayers.reduce((sum, p) => sum + p.scores.deaths, 0);

    // Derive objective counts from events
    const events = data.events.Events;
    const teamNames = new Set<string>();
    for (const p of teamPlayers) {
      for (const raw of [p.summonerName, p.riotIdGameName, p.riotId, p.riotId?.split('#')[0]]) {
        const key = raw?.trim().toLowerCase();
        if (key) teamNames.add(key);
      }
    }
    const matchesTeamName = (candidate?: string): boolean => {
      if (!candidate) return false;
      const trimmed = candidate.trim().toLowerCase();
      return teamNames.has(trimmed) || teamNames.has(trimmed.split('#')[0].trim());
    };

    const towers = events.filter(
      (e) => e.EventName === 'TurretKilled' && matchesTeamName(e.KillerName),
    ).length;

    const dragons: DragonKill[] = events
      .filter(
        (e) =>
          e.EventName === 'DragonKill' &&
          (matchesTeamName(e.KillerName) || e.Assisters?.some((a) => matchesTeamName(a))),
      )
      .map((e) => ({ type: e.DragonType ?? 'unknown', time: e.EventTime }));

    const barons = events.filter(
      (e) => e.EventName === 'BaronKill' && matchesTeamName(e.KillerName),
    ).length;

    const heralds = events.filter(
      (e) => e.EventName === 'HeraldKill' && matchesTeamName(e.KillerName),
    ).length;

    const inhibitors = events.filter(
      (e) => e.EventName === 'InhibKilled' && matchesTeamName(e.KillerName),
    ).length;

    return {
      totalGold,
      totalKills,
      totalDeaths,
      towers,
      dragons,
      barons,
      heralds,
      inhibitors,
    };
  }

  /**
   * Estimate total gold for a player by summing item sell values.
   * The Live Client API does not expose total earned gold directly,
   * so item price totals are used as a rough proxy.
   */
  private estimatePlayerGold(
    player: AllGameData['allPlayers'][number],
  ): number {
    return player.items.reduce((sum, item) => sum + item.price * item.count, 0);
  }

  // ----- HTTP helper -----

  /** Simple HTTPS GET that returns parsed JSON. */
  private httpGet<T>(url: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const req = https.get(url, { agent: insecureAgent }, (res) => {
        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error(`Live Client API ${res.statusCode}`));
          res.resume();
          return;
        }

        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')) as T);
          } catch (err) {
            reject(err);
          }
        });
      });
      req.on('error', reject);
    });
  }
}
