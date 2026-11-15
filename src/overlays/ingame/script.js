/**
 * In-Game Spectator Overlay — script.js
 * Connects via WebSocket and updates HUD stats in real time.
 */

'use strict';

const POSITION_ORDER = { TOP: 0, JUNGLE: 1, MIDDLE: 2, BOTTOM: 3, UTILITY: 4 };

let state = {
  config: null,
  inGame: null,
  ddVersion: '15.1.1',
};

// ─────────────────────── WebSocket Connection ───────────────────────
const ws = connectWebSocket('ws://localhost:8080', {
  onMessage(msg) {
    switch (msg.type) {
      case 'config_update':
        state.config = msg.payload;
        applyConfig(msg.payload);
        if (state.inGame) renderInGame(state.inGame);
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

  const teams = config.teams;
  if (teams) {
    const blue = teams.blue;
    const red = teams.red;

    setText('hdr-blue-abbr', blue.abbreviation || blue.name || 'BLU');
    setText('hdr-red-abbr', red.abbreviation || red.name || 'RED');

    setImage('hdr-blue-logo', blue.logoPath);
    setImage('hdr-red-logo', red.logoPath);
  }

  if (config.match) {
    renderMatchScore(config.match);
  }

  if (config.visibility) {
    toggleScoreboardColumns(config.visibility);
  }
}

function renderMatchScore(match) {
  const blueBoxContainer = document.getElementById('hdr-score-blue');
  const redBoxContainer = document.getElementById('hdr-score-red');
  if (!blueBoxContainer || !redBoxContainer) return;

  const winsNeeded = match.format === 'bo1' ? 1 : match.format === 'bo3' ? 2 : 3;

  blueBoxContainer.innerHTML = '';
  for (let i = 0; i < winsNeeded; i++) {
    const box = document.createElement('div');
    box.className = 'score-box' + (i < match.blueScore ? ' score-box--blue-won' : '');
    blueBoxContainer.appendChild(box);
  }

  redBoxContainer.innerHTML = '';
  for (let i = 0; i < winsNeeded; i++) {
    const box = document.createElement('div');
    box.className = 'score-box' + (i < match.redScore ? ' score-box--red-won' : '');
    redBoxContainer.appendChild(box);
  }
}

function toggleScoreboardColumns(vis) {
  const diffCol = document.getElementById('sb-diff');
  if (diffCol) {
    diffCol.style.display = vis.showGoldDifference === false ? 'none' : '';
  }

  if (vis.showGoldDifference === false) {
    hideEl('hdr-blue-gold-diff');
    hideEl('hdr-red-gold-diff');
  }
}

// ─────────────────────── Render In-Game Stats ───────────────────────
function sortByLane(players) {
  const hasPositions = players.some((p) => POSITION_ORDER[p.position] !== undefined);
  if (!hasPositions) return players;
  return [...players].sort((a, b) => {
    const pa = POSITION_ORDER[a.position] ?? 99;
    const pb = POSITION_ORDER[b.position] ?? 99;
    return pa - pb;
  });
}

function renderInGame(data) {
  if (!data) return;

  // 1. Game Time
  if (typeof data.gameTime === 'number') {
    setText('hdr-timer', formatTime(data.gameTime));
  }

  // 2. Header Team Totals (Gold & Kills)
  const blueTeam = data.blueTeam || {};
  const redTeam = data.redTeam || {};

  const blueGold = blueTeam.totalGold || 0;
  const redGold = redTeam.totalGold || 0;

  setText('hdr-blue-gold', formatGold(blueGold));
  setText('hdr-blue-kills', String(blueTeam.totalKills || 0));

  setText('hdr-red-gold', formatGold(redGold));
  setText('hdr-red-kills', String(redTeam.totalKills || 0));

  // 3. Team Gold Difference (>= 500 threshold, under leading team's total gold)
  renderTeamGoldDifference(blueGold, redGold);

  // 4. Objectives (Drakes)
  renderObjectives('hdr-blue-drakes', blueTeam.dragons || []);
  renderObjectives('hdr-red-drakes', redTeam.dragons || []);

  // 5. Scoreboard Players & Lane Gold Differences
  if (Array.isArray(data.players)) {
    const bluePlayers = sortByLane(data.players.filter((p) => p.team === 'blue'));
    const redPlayers = sortByLane(data.players.filter((p) => p.team === 'red'));

    renderTeamScoreboard('sb-blue', bluePlayers, 'blue');
    renderTeamScoreboard('sb-red', redPlayers, 'red');
    renderLaneGoldDiffs(bluePlayers, redPlayers);
  }
}

function renderTeamGoldDifference(blueGold, redGold) {
  const blueDiffEl = document.getElementById('hdr-blue-gold-diff');
  const redDiffEl = document.getElementById('hdr-red-gold-diff');
  if (!blueDiffEl || !redDiffEl) return;

  blueDiffEl.classList.remove('is-visible');
  redDiffEl.classList.remove('is-visible');

  if (state.config?.visibility?.showGoldDifference === false) {
    return;
  }

  const diff = blueGold - redGold;
  const absDiff = Math.round(Math.abs(diff));

  // Only show team gold difference when >= 500
  if (absDiff < 500) {
    return;
  }

  const formatted = `+${formatGold(absDiff)}`;
  if (diff > 0) {
    blueDiffEl.textContent = formatted;
    blueDiffEl.classList.add('is-visible');
  } else {
    redDiffEl.textContent = formatted;
    redDiffEl.classList.add('is-visible');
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

  const vis = state.config?.visibility || {};

  // Build 5 player rows if not present (without individual player gold)
  while (container.children.length < 5) {
    const row = document.createElement('div');
    row.className = `sb-row sb-row--${side}`;
    row.innerHTML = `
      <div class="sb-items">
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
        <div class="sb-item-slot"></div>
      </div>
      <span class="sb-level">--</span>
      <div class="sb-champ-container">
        <img class="sb-champ-img" src="" alt="" />
        <span class="sb-respawn-timer" style="display:none;"></span>
      </div>
      <span class="sb-player-name">---</span>
      <span class="sb-cs">0</span>
      <span class="sb-kda">0/0/0</span>
    `;
    container.appendChild(row);
  }

  const rows = container.querySelectorAll('.sb-row');
  for (let index = 0; index < 5; index++) {
    const row = rows[index];
    const p = players[index];
    if (!row) continue;

    if (!p) {
      row.style.visibility = 'hidden';
      continue;
    }
    row.style.visibility = 'visible';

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

    // Player Name (from Riot API)
    const nameEl = row.querySelector('.sb-player-name');
    if (nameEl) {
      const name = p.riotId || p.summonerName || 'Player';
      nameEl.textContent = name;
      nameEl.title = name;
    }

    // CS
    const csEl = row.querySelector('.sb-cs');
    if (csEl) {
      csEl.style.display = vis.showCSInScoreboard === false ? 'none' : '';
      csEl.textContent = String(p.creepScore || 0);
    }

    // KDA
    const kdaEl = row.querySelector('.sb-kda');
    if (kdaEl) {
      kdaEl.style.display = vis.showKDAInScoreboard === false ? 'none' : '';
      kdaEl.textContent = `${p.kills || 0}/${p.deaths || 0}/${p.assists || 0}`;
    }

    // Items (6 standard slots)
    const itemsContainer = row.querySelector('.sb-items');
    if (itemsContainer) {
      itemsContainer.style.display = vis.showItemsInScoreboard === false ? 'none' : 'flex';
      const itemSlots = itemsContainer.querySelectorAll('.sb-item-slot');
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
    }
  }
}

function renderLaneGoldDiffs(bluePlayers, redPlayers) {
  const container = document.getElementById('sb-diff');
  if (!container) return;

  if (state.config?.visibility?.showGoldDifference === false) {
    container.style.display = 'none';
    return;
  }
  container.style.display = '';

  while (container.children.length < 5) {
    const cell = document.createElement('div');
    cell.className = 'sb-diff-cell sb-diff-cell--even';
    cell.textContent = '-';
    container.appendChild(cell);
  }

  const cells = container.querySelectorAll('.sb-diff-cell');
  for (let i = 0; i < 5; i++) {
    const cell = cells[i];
    const bp = bluePlayers[i];
    const rp = redPlayers[i];
    if (!cell) continue;

    if (!bp || !rp) {
      cell.className = 'sb-diff-cell sb-diff-cell--even';
      cell.textContent = '-';
      continue;
    }

    const diff = (bp.gold || 0) - (rp.gold || 0);
    const absDiff = Math.round(Math.abs(diff));

    if (absDiff === 0) {
      cell.className = 'sb-diff-cell sb-diff-cell--even';
      cell.textContent = '0';
    } else if (diff > 0) {
      cell.className = 'sb-diff-cell sb-diff-cell--blue';
      cell.textContent = formatGold(absDiff);
    } else {
      cell.className = 'sb-diff-cell sb-diff-cell--red';
      cell.textContent = formatGold(absDiff);
    }
  }
}

// ─────────────────────── DOM Helpers ───────────────────────
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text ?? '';
}

function hideEl(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('is-visible');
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
