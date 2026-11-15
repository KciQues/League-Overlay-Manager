// ============================================
// Mock Match Simulation Service
// Generates realistic LoL spectator data for testing overlays
// without requiring an active League game.
// ============================================

import type { ChampSelectState, InGameState, PlayerState } from '../types';

export class MockSimulationService {
  private timer: ReturnType<typeof setInterval> | null = null;
  private gameTime = 593; // 09:53 like reference image
  private blueGold = 17000;
  private redGold = 17400;

  generateMockChampSelect(): ChampSelectState {
    return {
      phase: 'BAN_PICK',
      timer: 24,
      currentAction: 'pick',
      currentTeam: 'blue',
      isFinalized: false,
      blueBans: [
        { championId: 103, championName: 'Ahri', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
        { championId: 84, championName: 'Akali', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
        { championId: 119, championName: 'Draven', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
        { championId: 117, championName: 'Lulu', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
        { championId: 235, championName: 'Senna', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
      ],
      redBans: [
        { championId: 157, championName: 'Yasuo', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
        { championId: 58, championName: 'Renekton', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
        { championId: 777, championName: 'Yone', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
        { championId: 254, championName: 'Vi', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
        { championId: 126, championName: 'Jayce', championImage: '', splashUrl: '', playerName: '', position: '', completed: true, isActive: false },
      ],
      bluePicks: [
        { championId: 81, championName: 'Ezreal', championImage: '', splashUrl: '', playerName: 'KIIN', position: 'TOP', completed: true, isActive: false },
        { championId: 111, championName: 'Nautilus', championImage: '', splashUrl: '', playerName: 'CANYON', position: 'JUNGLE', completed: true, isActive: false },
        { championId: 31, championName: 'Chogath', championImage: '', splashUrl: '', playerName: 'CHOVY', position: 'MID', completed: true, isActive: false },
        { championId: 61, championName: 'Orianna', championImage: '', splashUrl: '', playerName: 'RULER', position: 'ADC', completed: true, isActive: false },
        { championId: 67, championName: 'Vayne', championImage: '', splashUrl: '', playerName: 'DURO', position: 'SUPPORT', completed: true, isActive: false },
      ],
      redPicks: [
        { championId: 74, championName: 'Heimerdinger', championImage: '', splashUrl: '', playerName: 'BIN', position: 'TOP', completed: true, isActive: false },
        { championId: 164, championName: 'Camille', championImage: '', splashUrl: '', playerName: 'XUN', position: 'JUNGLE', completed: true, isActive: false },
        { championId: 268, championName: 'Azir', championImage: '', splashUrl: '', playerName: 'KNIGHT', position: 'MID', completed: true, isActive: false },
        { championId: 150, championName: 'Gnar', championImage: '', splashUrl: '', playerName: 'VIPER', position: 'ADC', completed: true, isActive: false },
        { championId: 115, championName: 'Ziggs', championImage: '', splashUrl: '', playerName: 'ON', position: 'SUPPORT', completed: true, isActive: false },
      ],
    };
  }

  generateMockInGame(): InGameState {
    return {
      gameTime: this.gameTime,
      gameMode: 'CLASSIC',
      mapTerrain: 'Infernal',
      blueTeam: {
        totalGold: this.blueGold,
        totalKills: 3,
        totalDeaths: 3,
        towers: 1,
        dragons: [{ type: 'chemtech', time: 320 }],
        barons: 0,
        heralds: 1,
        inhibitors: 0,
      },
      redTeam: {
        totalGold: this.redGold,
        totalKills: 3,
        totalDeaths: 3,
        towers: 0,
        dragons: [{ type: 'ocean', time: 480 }],
        barons: 0,
        heralds: 0,
        inhibitors: 0,
      },
      players: this.generateMockPlayers(),
      events: [],
    };
  }

  private generateMockPlayers(): PlayerState[] {
    const blueNames = ['Kiin', 'Canyon', 'Chovy', 'Ruler', 'Duro'];
    const blueChamps = ['Kennen', 'Sejuani', 'Sylas', 'Varus', 'Rell'];

    const redNames = ['Bin', 'Xun', 'Knight', 'Viper', 'ON'];
    const redChamps = ['Gnar', 'JarvanIV', 'Ahri', 'KaiSa', 'Alistar'];

    const players: PlayerState[] = [];

    // Blue Team
    for (let i = 0; i < 5; i++) {
      players.push({
        summonerName: blueNames[i],
        riotId: blueNames[i],
        championName: blueChamps[i],
        championId: blueChamps[i],
        team: 'blue',
        position: ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'][i],
        level: 8 + (i % 3),
        kills: i === 1 ? 2 : i === 2 ? 1 : 0,
        deaths: i === 0 ? 1 : i === 3 ? 1 : 0,
        assists: i === 1 ? 1 : i === 4 ? 2 : 0,
        creepScore: i === 4 ? 12 : 75 + i * 10,
        gold: 3200 + i * 400,
        isDead: false,
        respawnTimer: 0,
        items: [
          { itemId: 3006, name: 'Berserker\'s Greaves', slot: 0, count: 1 },
          { itemId: 6672, name: 'Kraken Slayer', slot: 1, count: 1 },
          { itemId: 1055, name: 'Doran\'s Blade', slot: 2, count: 1 },
        ],
        summonerSpells: { spell1: 'Flash', spell2: 'Teleport' },
      });
    }

    // Red Team
    for (let i = 0; i < 5; i++) {
      players.push({
        summonerName: redNames[i],
        riotId: redNames[i],
        championName: redChamps[i],
        championId: redChamps[i],
        team: 'red',
        position: ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'][i],
        level: 8 + (i % 3),
        kills: i === 0 ? 1 : i === 3 ? 2 : 0,
        deaths: i === 1 ? 1 : i === 2 ? 1 : 0,
        assists: i === 0 ? 1 : i === 4 ? 2 : 0,
        creepScore: i === 4 ? 15 : 80 + i * 8,
        gold: 3300 + i * 420,
        isDead: false,
        respawnTimer: 0,
        items: [
          { itemId: 3047, name: 'Plated Steelcaps', slot: 0, count: 1 },
          { itemId: 6632, name: 'Divine Sunderer', slot: 1, count: 1 },
          { itemId: 1054, name: 'Doran\'s Shield', slot: 2, count: 1 },
        ],
        summonerSpells: { spell1: 'Flash', spell2: 'Ignite' },
      });
    }

    return players;
  }

  startSimulation(onUpdate: (state: InGameState) => void) {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.gameTime += 1;
      this.blueGold += Math.floor(Math.random() * 20) + 10;
      this.redGold += Math.floor(Math.random() * 20) + 10;
      onUpdate(this.generateMockInGame());
    }, 1000);
  }

  stopSimulation() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
