// ============================================
// Data Dragon CDN Service
// ============================================
// Fetches champion and item metadata / images
// from Riot's Data Dragon CDN and caches them
// in memory for fast lookups.
// ============================================

import https from 'https';
import type { ChampionInfo, ItemInfo } from '../types';

/** Base URL for the Data Dragon CDN. */
const DDRAGON_BASE = 'https://ddragon.leagueoflegends.com';

/**
 * DataDragonService provides champion/item info and image URLs from
 * the Riot Data Dragon CDN with in-memory caching.
 */
export class DataDragonService {
  /** Currently loaded patch version (e.g. "14.10.1"). */
  private version: string | null = null;

  /** Map of champion key (string id like "Aatrox") → ChampionInfo. */
  private champByKey = new Map<string, ChampionInfo>();

  /** Map of numeric champion id → ChampionInfo. */
  private champById = new Map<number, ChampionInfo>();

  /** Map of numeric item id → ItemInfo. */
  private itemsById = new Map<number, ItemInfo>();

  /** Whether champion data has been loaded. */
  private championsLoaded = false;

  /** Whether item data has been loaded. */
  private itemsLoaded = false;

  // ----- initialisation -----

  /**
   * Fetch the latest patch version and preload champion data.
   * Call once at startup; safe to call again to refresh.
   */
  async initialize(): Promise<void> {
    this.version = await this.fetchLatestVersion();
    await Promise.all([this.loadChampions(), this.loadItems()]);
  }

  /** Return the current DDragon patch version. */
  getVersion(): string | null {
    return this.version;
  }

  // ----- champion lookups -----

  /** Get champion info by its numeric id (e.g. 266 → Aatrox). */
  getChampionById(id: number): ChampionInfo | undefined {
    return this.champById.get(id);
  }

  /** Get champion info by its string key (e.g. "Aatrox"). */
  getChampionByKey(key: string): ChampionInfo | undefined {
    return this.champByKey.get(key);
  }

  /** Return the champion display name for a numeric id. */
  getChampionName(id: number): string {
    return this.champById.get(id)?.name ?? 'Unknown';
  }

  // ----- image URL builders -----

  /** Square champion icon URL (48 × 48). */
  getChampionIconUrl(championKey: string): string {
    return `${DDRAGON_BASE}/cdn/${this.version}/img/champion/${championKey}.png`;
  }

  /** Full champion splash art URL. */
  getChampionSplashUrl(championKey: string, skinNum = 0): string {
    return `${DDRAGON_BASE}/cdn/img/champion/splash/${championKey}_${skinNum}.jpg`;
  }

  /** Item icon URL by numeric id. */
  getItemIconUrl(itemId: number): string {
    return `${DDRAGON_BASE}/cdn/${this.version}/img/item/${itemId}.png`;
  }

  /** Spell / summoner spell icon URL. */
  getSpellIconUrl(spellKey: string): string {
    return `${DDRAGON_BASE}/cdn/${this.version}/img/spell/${spellKey}.png`;
  }

  // ----- item lookups -----

  /** Get item info by numeric id. */
  getItemById(id: number): ItemInfo | undefined {
    return this.itemsById.get(id);
  }

  // ----- data loading -----

  /** Fetch the latest DDragon version string from the versions API. */
  private async fetchLatestVersion(): Promise<string> {
    const versions = await this.httpGetJson<string[]>(
      `${DDRAGON_BASE}/api/versions.json`,
    );
    if (!versions || versions.length === 0) {
      throw new Error('Could not retrieve Data Dragon versions');
    }
    return versions[0];
  }

  /** Download and index champion data. */
  private async loadChampions(): Promise<void> {
    const url = `${DDRAGON_BASE}/cdn/${this.version}/data/en_US/champion.json`;
    const response = await this.httpGetJson<{ data: Record<string, ChampionInfo> }>(url);

    this.champByKey.clear();
    this.champById.clear();

    for (const champ of Object.values(response.data)) {
      this.champByKey.set(champ.id, champ);
      // `key` in DDragon is the numeric id stored as a string
      this.champById.set(parseInt(champ.key, 10), champ);
    }

    this.championsLoaded = true;
  }

  /** Download and index item data. */
  private async loadItems(): Promise<void> {
    const url = `${DDRAGON_BASE}/cdn/${this.version}/data/en_US/item.json`;
    const response = await this.httpGetJson<{ data: Record<string, ItemInfo> }>(url);

    this.itemsById.clear();

    for (const [idStr, item] of Object.entries(response.data)) {
      this.itemsById.set(parseInt(idStr, 10), item);
    }

    this.itemsLoaded = true;
  }

  // ----- HTTP helper -----

  /** Simple HTTPS GET that returns parsed JSON. */
  private httpGetJson<T>(url: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      https.get(url, (res) => {
        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error(`DDragon ${res.statusCode} for ${url}`));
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
      }).on('error', reject);
    });
  }
}
