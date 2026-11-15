/**
 * In-Game Spectator Overlay — script.js
 * Connects via WebSocket and updates HUD stats in real time.
 */

'use strict';

let state = {
  config: null,
  inGame: null,
  ddVersion: '14.24.1',
};

// ─────────────────────── WebSocket Connection ───────────────────────
const ws = connectWebSocket('ws://localhost:8080', {
  onMessage(msg) {
    switch (msg.type) {
      case 'config_update':
        state.config = msg.payload;
        applyConfig(msg.payload);
        break;
      case 'game_state_update':
        if (msg.payload) {
          state.inGame = msg.payload;
          if (msg.payload.ddVersion) state.ddVersion = msg.payload.ddVersion;
          renderInGame(msg.payload);
        }
        break;
    }
  },
});

// ─────────────────────── Apply Config ───────────────────────
function applyConfig(config) {
  if (!config) return;

  if (config.theme) applyTheme(config.theme, config.teams);

  // Apply team info
  const teams = config.teams;
  if (teams) {
    const blue = teams.blue;
    const red = teams.red;

    setText('hdr-blue-abbr', blue.abbreviation || blue.name || 'BLU');
    setText('hdr-red-abbr', red.abbreviation || red.name || 'RED');

    setImage('hdr-blue-logo', blue.logoPath);
    setImage('hdr-red-logo', red.logoPath);
  }

  // Match / Series score
  if (config.match) {
    renderMatchScore(config.match);
  }

  // Scoreboard visibility toggles
  if (config.visibility) {
    toggleScoreboardColumns(config.visibility);
  }
}

function renderMatchScore(match) {
  const blueBoxContainer = document.getElementById('hdr-score-blue');
  const redBoxContainer = document.getElementById('hdr-score-red');
  if (!blueBoxContainer || !redBoxContainer) return;

  const winsNeeded = match.format === 'bo1' ? 1 : match.format === 'bo3' ? 2 : 3;

  // Blue score boxes
  blueBoxContainer.innerHTML = '';
  for (let i = 0; i < winsNeeded; i++) {
    const box = document.createElement('div');
    box.className = 'score-box' + (i < match.blueScore ? ' score-box--blue-won' : '');
    blueBoxContainer.appendChild(box);
  }

  // Red score boxes
  redBoxContainer.innerHTML = '';
  for (let i = 0; i < winsNeeded; i++) {
    const box = document.createElement('div');
    box.className = 'score-box' + (i < match.redScore ? ' score-box--red-won' : '');
    redBoxContainer.appendChild(box);
  }
}

function toggleScoreboardColumns(vis) {
  const goldDiffEl = document.getElementById('gold-diff');
  if (goldDiffEl && vis.showGoldDifference === false) {
    goldDiffEl.style.display = 'none';
  }
}

// ─────────────────────── Render In-Game Stats ───────────────────────
function renderInGame(data) {
  if (!data) return;

  // 1. Game Time
  if (typeof data.gameTime === 'number') {
    setText('hdr-timer', formatTime(data.gameTime));
  }

  // 2. Header Team Totals (Gold & Kills)
  const blueTeam = data.blueTeam || {};
  const redTeam = data.redTeam || {};

  setText('hdr-blue-gold', formatGold(blueTeam.totalGold || 0));
  setText('hdr-blue-kills', String(blueTeam.totalKills || 0));

  setText('hdr-red-gold', formatGold(redTeam.totalGold || 0));
  setText('hdr-red-kills', String(redTeam.totalKills || 0));

  // 3. Gold Difference
  renderGoldDifference(blueTeam.totalGold || 0, redTeam.totalGold || 0);

  // 4. Objectives (Drakes)
  renderObjectives('hdr-blue-drakes', blueTeam.dragons || []);
  renderObjectives('hdr-red-drakes', redTeam.dragons || []);

  // 5. Scoreboard Players
  if (Array.isArray(data.players)) {
    const bluePlayers = data.players.filter((p) => p.team === 'blue');
    const redPlayers = data.players.filter((p) => p.team === 'red');

    renderTeamScoreboard('sb-blue', bluePlayers, 'blue');
    renderTeamScoreboard('sb-red', redPlayers, 'red');
  }
}

function renderGoldDifference(blueGold, redGold) {
  const diffEl = document.getElementById('gold-diff');
  if (!diffEl) return;

  if (state.config?.visibility?.showGoldDifference === false) {
    diffEl.style.display = 'none';
    return;
  }

  const diff = blueGold - redGold;
  const absDiff = Math.abs(diff);

  if (absDiff < 200) {
    diffEl.style.display = 'none';
    return;
  }

  const formatted = formatGold(absDiff);
  if (diff > 0) {
    diffEl.textContent = `+${formatted}`;
    diffEl.className = 'gold-diff gold-diff--blue';
  } else {
    diffEl.textContent = `+${formatted}`;
    diffEl.className = 'gold-diff gold-diff--red';
  }
}

function renderObjectives(containerId, dragons) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = '';
  dragons.forEach((d) => {
    const badge = document.createElement('span');
    const type = (d.type || '').toLowerCase();
    badge.className = `objective-badge objective-badge--${type}`;
    badge.title = d.type || 'Dragon';
    container.appendChild(badge);
  });
}

function renderTeamScoreboard(containerId, players, side) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Build 5 player rows if not present
  while (container.children.length < 5) {
    const row = document.createElement('div');
    row.className = `sb-row sb-row--${side}`;
    row.innerHTML = `
      <span class="sb-level">--</span>
      <div class="sb-champ-container">
        <img class="sb-champ-img" src="" alt="" />
        <span class="sb-respawn-timer" style="display:none;"></span>
      </div>
      <span class="sb-player-name">---</span>
      <div class="sb-stats">
        <span class="sb-gold-cs">0g</span>
        <span class="sb-cs">0 CS</span>
      </div>
      <span class="sb-kda">0/0/0</span>
      <div class="sb-items">
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
      </div>
    `;
    container.appendChild(row);
  }

  const rows = container.querySelectorAll('.sb-row');
  players.slice(0, 5).forEach((p, index) => {
    const row = rows[index];
    if (!row) return;

    // Dead state & respawn
    row.classList.toggle('sb-row--dead', !!p.isDead);
    const respawnEl = row.querySelector('.sb-respawn-timer');
    if (respawnEl) {
      if (p.isDead && p.respawnTimer > 0) {
        respawnEl.textContent = Math.ceil(p.respawnTimer);
        respawnEl.style.display = 'flex';
      } else {
        respawnEl.style.display = 'none';
      }
    }

    // Level
    const levelEl = row.querySelector('.sb-level');
    if (levelEl) levelEl.textContent = p.level || '-';

    // Champion Icon
    const champImg = row.querySelector('.sb-champ-img');
    if (champImg && p.championName) {
      const iconUrl = getChampionIconUrl(p.championName, state.ddVersion);
      if (champImg.src !== iconUrl) champImg.src = iconUrl;
    }

    // Player Name (comes directly from Riot API)
    const nameEl = row.querySelector('.sb-player-name');
    if (nameEl) {
      // Use summonerName or riotId
      const name = p.riotId || p.summonerName || 'Player';
      nameEl.textContent = name;
      nameEl.title = name;
    }

    // Gold & CS
    const goldCsEl = row.querySelector('.sb-gold-cs');
    if (goldCsEl) goldCsEl.textContent = `${formatGold(p.gold || 0)}`;

    const csEl = row.querySelector('.sb-cs');
    if (csEl) csEl.textContent = `${p.creepScore || 0} CS`;

    // KDA
    const kdaEl = row.querySelector('.sb-kda');
    if (kdaEl) kdaEl.textContent = `${p.kills || 0}/${p.deaths || 0}/${p.assists || 0}`;

    // Items (6 standard slots)
    const itemSlots = row.querySelectorAll('.sb-item-slot');
    const items = p.items || [];
    itemSlots.forEach((slot, sIdx) => {
      const item = items[sIdx];
      if (item && item.itemId) {
        const itemUrl = getItemIconUrl(item.itemId, state.ddVersion);
        let img = slot.querySelector('img');
        if (!img) {
          img = document.createElement('img');
          img.className = 'sb-item-img';
          slot.appendChild(img);
        }
        if (img.src !== itemUrl) img.src = itemUrl;
      } else {
        slot.innerHTML = '';
      }
    });
  });
}

// ─────────────────────── DOM Helpers ───────────────────────
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text ?? '';
}

function setImage(id, src) {
  const el = document.getElementById(id);
  if (!el) return;
  if (src) {
    el.src = src;
    el.style.display = '';
  } else {
    el.src = '';
    el.style.display = 'none';
  }
}
