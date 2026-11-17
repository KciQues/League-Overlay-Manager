/**
 * In-Game Spectator Overlay — script.js
 * Connects via WebSocket and updates HUD stats in real time.
 */

'use strict';

const POSITION_ORDER = {
  TOP: 0,
  JUNGLE: 1,
  MIDDLE: 2,
  MID: 2,
  BOTTOM: 3,
  BOT: 3,
  ADC: 3,
  UTILITY: 4,
  SUPPORT: 4,
  SUP: 4,
};

const DRAGON_TYPE_MAP = {
  fire: 'infernal',
  infernal: 'infernal',
  water: 'ocean',
  ocean: 'ocean',
  earth: 'mountain',
  mountain: 'mountain',
  air: 'cloud',
  cloud: 'cloud',
  chemtech: 'chemtech',
  hextech: 'hextech',
  elder: 'elder',
};

const DRAGON_SVG_PATHS = {
  cloud:
    '<path fill="currentColor" d="M4 17.4c4.5-.8 7.5-3.2 9.2-7.4 1.8-4.4 5-6.5 7.3-7-.8 2.8-1.5 5.4-3.7 8.4-2.2 3-5.6 5.4-12.8 6zm3.2 3c3.5-.6 6-2.4 7.7-5.6 1.5-2.8 3.6-4.4 5.4-5.1-.5 2.4-1.4 4.7-3.2 6.8-2.2 2.4-5.4 3.8-9.9 3.9z"/>',
  infernal:
    '<path fill="currentColor" d="M12.6 2c.3 3.4-1.4 5.3-3.2 7.2-1.8 1.9-2.8 3.7-2.3 6.3.4 2.1 2 3.8 4.2 4.5-.9-1.2-1.1-2.8-.2-4.2.8-1.2 2.2-2.1 2.7-3.8 1.1 1.3 1.7 2.8 1.3 4.5-.2 1-.8 2-1.7 2.8 2.9-.7 5-3.1 5.2-6.1.2-3.4-1.9-6.6-6.1-11.2z"/>',
  mountain:
    '<path fill="currentColor" d="M12 2.5L4.5 14 12 21.5 19.5 14 12 2.5zm0 4.2l3.8 6.8H8.2L12 6.7zm0 11.4l-3.4-3.3h6.8L12 18.1z"/>',
  ocean:
    '<path fill="currentColor" d="M12 2.5C9 7 6 10.5 6 14.3A6 6 0 0012 20.5a6 6 0 006-6.2c0-3.8-3-7.3-6-11.8zm-2.3 11.7c.7-1.6 1.7-3 2.3-4.3.7 1.3 1.6 2.7 2.3 4.3a2.6 2.6 0 01-2.3 3.8 2.6 2.6 0 01-2.3-3.8z"/>',
  chemtech:
    '<path fill="currentColor" d="M12 2L9.5 6.5 5 5l1.5 5.5L3 13l5 2.5L9.5 21h5L16 15.5l5-2.5-3.5-2.5L19 5l-4.5 1.5L12 2zm0 6.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7z"/>',
  hextech:
    '<path fill="currentColor" d="M12 2l7 4v5.5c0 4.5-3 8.4-7 10.5-4-2.1-7-6-7-10.5V6l7-4zm0 4.2L8.2 8.4v4.2L12 16.8l3.8-4.2V8.4L12 6.2z"/>',
  elder:
    '<path fill="currentColor" d="M12 2l2.6 4.4L20 5l-2 6 3.5 3-5 2.5L14 22h-4l-2.5-5.5-5-2.5L6 11 4 5l5.4 1.4L12 2zm0 6.8L9.6 13l2.4 4.2 2.4-4.2L12 8.8z"/>',
  unknown:
    '<path fill="currentColor" d="M12 3l6.5 9L12 21 5.5 12 12 3zm0 4.2L8.6 12 12 16.8 15.4 12 12 7.2z"/>',
};

let state = {
  config: null,
  inGame: null,
  ddVersion: '15.1.1',
};

// ─────────────────────── Message Handlers ───────────────────────
function handleOverlayMessage(msg) {
  if (!msg || !msg.type) return;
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
}

const ws = connectWebSocket('ws://localhost:8080', {
  onMessage: handleOverlayMessage,
});

window.addEventListener('message', (event) => {
  if (event?.data && typeof event.data === 'object' && event.data.type) {
    handleOverlayMessage(event.data);
  }
});

// ─────────────────────── Apply Config ───────────────────────
function applyConfig(config) {
  if (!config) return;

  if (config.theme || config.teams || config.hudLayout) {
    applyTheme(config.theme, config.teams, config.hudLayout);
    applyDisplayFont(config.theme?.fontFamily);
  }

  if (config.teams) {
    applyTeamHeader('blue', config.teams.blue, config.visibility);
    applyTeamHeader('red', config.teams.red, config.visibility);
  }

  applyTournamentCenter(config);

  if (config.match) {
    renderMatchScore(config.match);
  }

  if (config.visibility) {
    toggleScoreboardColumns(config.visibility);
  }
}

function applyDisplayFont(fontFamily) {
  const isDefaultFont = !fontFamily || /^['"]?Inter\b/i.test(String(fontFamily).trim());
  document.documentElement.style.setProperty(
    '--font-display',
    isDefaultFont ? "'Barlow Condensed', 'Bahnschrift', var(--font-family)" : 'var(--font-family)'
  );
}

function applyTeamHeader(side, teamConfig, visibility) {
  if (!teamConfig) return;

  const fallbackTag = side === 'blue' ? 'BLU' : 'RED';
  const abbr = (teamConfig.abbreviation || teamConfig.name || fallbackTag).trim();
  setText(`hdr-${side}-abbr`, abbr);
  setImage(`hdr-${side}-logo`, teamConfig.logoPath);

  const subEl = document.getElementById(`hdr-${side}-sub`);
  if (!subEl) return;

  const showCoach = visibility?.showCoachName !== false;
  const coach = (teamConfig.coach || '').trim();
  const fullName = (teamConfig.name || '').trim();

  let subtitle = '';
  if (coach && showCoach) {
    subtitle = coach;
  } else if (fullName && fullName.toUpperCase() !== abbr.toUpperCase()) {
    subtitle = fullName;
  }

  subEl.textContent = subtitle;
  subEl.style.display = subtitle ? '' : 'none';
}

function applyTournamentCenter(config) {
  const logoEl = document.getElementById('hdr-tournament-logo');
  const emblemEl = document.getElementById('hdr-center-emblem');
  if (!logoEl || !emblemEl) return;

  const showLogo =
    config.visibility?.showTournamentLogo !== false &&
    config.tournament?.showLogo !== false;
  const logoPath = config.tournament?.logoPath;

  if (showLogo && logoPath) {
    if (logoEl.getAttribute('src') !== logoPath) logoEl.src = logoPath;
    logoEl.style.display = '';
    emblemEl.style.display = 'none';
  } else {
    logoEl.removeAttribute('src');
    logoEl.style.display = 'none';
    emblemEl.style.display = '';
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
  if (!vis) return;

  const diffCol = document.getElementById('sb-diff');
  if (diffCol) {
    diffCol.style.display = vis.showGoldDifference === false ? 'none' : '';
  }

  if (vis.showGoldDifference === false) {
    hideEl('hdr-blue-gold-diff');
    hideEl('hdr-red-gold-diff');
  }

  document.querySelectorAll('.sb-items').forEach((el) => {
    el.style.display = vis.showItemsInScoreboard === false ? 'none' : 'flex';
  });
  document.querySelectorAll('.sb-player-name').forEach((el) => {
    el.style.display = vis.showPlayerNames === false ? 'none' : '';
  });
  document.querySelectorAll('.sb-cs').forEach((el) => {
    el.style.display = vis.showCSInScoreboard === false ? 'none' : '';
  });
  document.querySelectorAll('.sb-kda').forEach((el) => {
    el.style.display = vis.showKDAInScoreboard === false ? 'none' : '';
  });
  document.querySelectorAll('.sb-stats-stack').forEach((el) => {
    const hideStack = vis.showCSInScoreboard === false && vis.showKDAInScoreboard === false;
    el.style.display = hideStack ? 'none' : 'flex';
  });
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

  // 2. Header Team Totals (Towers, Gold & Kills)
  const blueTeam = data.blueTeam || {};
  const redTeam = data.redTeam || {};

  const blueGold = blueTeam.totalGold || 0;
  const redGold = redTeam.totalGold || 0;

  setText('hdr-blue-towers', String(blueTeam.towers ?? 0));
  setText('hdr-blue-gold', formatGold(blueGold));
  setText('hdr-blue-kills', String(blueTeam.totalKills || 0));

  setText('hdr-red-towers', String(redTeam.towers ?? 0));
  setText('hdr-red-gold', formatGold(redGold));
  setText('hdr-red-kills', String(redTeam.totalKills || 0));

  // 3. Team Gold Difference (>= 500 threshold, under leading team's total gold)
  renderTeamGoldDifference(blueGold, redGold);

  // 4. Objectives (Barons & Elemental Drakes)
  renderBaronCount('hdr-blue-barons', 'hdr-blue-barons-count', blueTeam.barons ?? 0);
  renderBaronCount('hdr-red-barons', 'hdr-red-barons-count', redTeam.barons ?? 0);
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

function renderBaronCount(wrapperId, countId, count) {
  const wrapper = document.getElementById(wrapperId);
  const countEl = document.getElementById(countId);
  const numeric = Math.max(0, Number(count) || 0);
  if (countEl) countEl.textContent = String(numeric);
  if (wrapper) wrapper.classList.toggle('is-zero', numeric === 0);
}

function normalizeDragonType(rawType) {
  const key = String(rawType || '').trim().toLowerCase();
  return DRAGON_TYPE_MAP[key] || 'unknown';
}

function renderObjectives(containerId, dragons) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = '';
  dragons.forEach((d) => {
    const rawType = typeof d === 'string' ? d : d?.type;
    const normType = normalizeDragonType(rawType);
    const badge = document.createElement('span');
    badge.className = `objective-badge objective-badge--${normType}`;
    badge.title = rawType || 'Dragon';
    badge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${DRAGON_SVG_PATHS[normType] || DRAGON_SVG_PATHS.unknown}</svg>`;
    container.appendChild(badge);
  });
}

function mapPlayerItems(items) {
  const slots = new Array(7).fill(null);
  if (!Array.isArray(items) || items.length === 0) return slots;

  const hasSlotNumbers = items.some((it) => typeof it?.slot === 'number');
  if (!hasSlotNumbers) {
    items.slice(0, 7).forEach((it, idx) => {
      if (it && it.itemId) slots[idx] = it;
    });
    return slots;
  }

  const overflow = [];
  for (const it of items) {
    if (!it || !it.itemId) continue;
    const s = it.slot;
    if (typeof s === 'number' && s >= 0 && s <= 6 && !slots[s]) {
      slots[s] = it;
    } else {
      overflow.push(it);
    }
  }

  for (const it of overflow) {
    const freeIdx = slots.findIndex((x) => x === null);
    if (freeIdx !== -1) slots[freeIdx] = it;
  }

  return slots;
}

function renderTeamScoreboard(containerId, players, side) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const vis = state.config?.visibility || {};

  // Build 5 player rows if not present
  while (container.children.length < 5) {
    const row = document.createElement('div');
    row.className = `sb-row sb-row--${side}`;
    row.innerHTML = `
      <div class="sb-items">
        <div class="sb-item-slot" data-slot="0"></div>
        <div class="sb-item-slot" data-slot="1"></div>
        <div class="sb-item-slot" data-slot="2"></div>
        <div class="sb-item-slot" data-slot="3"></div>
        <div class="sb-item-slot" data-slot="4"></div>
        <div class="sb-item-slot" data-slot="5"></div>
        <div class="sb-item-slot sb-item-slot--trinket" data-slot="6"></div>
      </div>
      <div class="sb-champ-container">
        <img class="sb-champ-img" alt="" />
        <span class="sb-level">--</span>
        <span class="sb-respawn-timer" style="display:none;"></span>
      </div>
      <div class="sb-identity">
        <span class="sb-player-name">---</span>
        <div class="sb-bars" aria-hidden="true">
          <div class="sb-bar sb-bar--hp"><div class="sb-bar__fill"></div></div>
          <div class="sb-bar sb-bar--mp"><div class="sb-bar__fill"></div></div>
        </div>
      </div>
      <div class="sb-stats-stack">
        <span class="sb-cs">0</span>
        <span class="sb-kda">0/0/0</span>
      </div>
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
        respawnEl.textContent = String(Math.ceil(p.respawnTimer));
        respawnEl.style.display = 'flex';
      } else {
        respawnEl.style.display = 'none';
      }
    }

    // Level
    const levelEl = row.querySelector('.sb-level');
    if (levelEl) levelEl.textContent = p.level ? String(p.level) : '-';

    // Champion Icon
    const champImg = row.querySelector('.sb-champ-img');
    if (champImg) {
      if (p.championName) {
        const iconUrl = getChampionIconUrl(p.championName, state.ddVersion);
        if (champImg.getAttribute('src') !== iconUrl) champImg.src = iconUrl;
      } else {
        champImg.removeAttribute('src');
      }
    }

    // Player Name
    const nameEl = row.querySelector('.sb-player-name');
    if (nameEl) {
      const name = p.riotId || p.summonerName || 'Player';
      nameEl.textContent = name;
      nameEl.title = name;
      nameEl.style.display = vis.showPlayerNames === false ? 'none' : '';
    }

    // CS + KDA Stack
    const statsStackEl = row.querySelector('.sb-stats-stack');
    const csEl = row.querySelector('.sb-cs');
    const kdaEl = row.querySelector('.sb-kda');

    if (csEl) {
      csEl.style.display = vis.showCSInScoreboard === false ? 'none' : '';
      csEl.textContent = String(p.creepScore || 0);
    }
    if (kdaEl) {
      kdaEl.style.display = vis.showKDAInScoreboard === false ? 'none' : '';
      kdaEl.textContent = `${p.kills || 0}/${p.deaths || 0}/${p.assists || 0}`;
    }
    if (statsStackEl) {
      const hideStack = vis.showCSInScoreboard === false && vis.showKDAInScoreboard === false;
      statsStackEl.style.display = hideStack ? 'none' : 'flex';
    }

    // Items (slots 0..5 + slot 6 trinket)
    const itemsContainer = row.querySelector('.sb-items');
    if (itemsContainer) {
      itemsContainer.style.display = vis.showItemsInScoreboard === false ? 'none' : 'flex';
      const itemSlots = itemsContainer.querySelectorAll('.sb-item-slot');
      const mappedItems = mapPlayerItems(p.items);

      itemSlots.forEach((slotEl, sIdx) => {
        const item = mappedItems[sIdx];
        if (item && item.itemId) {
          const itemUrl = getItemIconUrl(item.itemId, state.ddVersion);
          let img = slotEl.querySelector('img');
          if (!img) {
            img = document.createElement('img');
            img.className = 'sb-item-img';
            img.alt = '';
            slotEl.appendChild(img);
          }
          if (img.getAttribute('src') !== itemUrl) img.src = itemUrl;

          let countEl = slotEl.querySelector('.sb-item-count');
          if (item.count > 1) {
            if (!countEl) {
              countEl = document.createElement('span');
              countEl.className = 'sb-item-count';
              slotEl.appendChild(countEl);
            }
            countEl.textContent = String(item.count);
          } else if (countEl) {
            countEl.remove();
          }
        } else {
          slotEl.innerHTML = '';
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
    cell.innerHTML = '<span class="sb-diff-val">-</span>';
    container.appendChild(cell);
  }

  const cells = container.querySelectorAll('.sb-diff-cell');
  for (let i = 0; i < 5; i++) {
    const cell = cells[i];
    const bp = bluePlayers[i];
    const rp = redPlayers[i];
    if (!cell) continue;

    let valEl = cell.querySelector('.sb-diff-val');
    if (!valEl) {
      cell.innerHTML = '<span class="sb-diff-val"></span>';
      valEl = cell.querySelector('.sb-diff-val');
    }

    if (!bp || !rp) {
      cell.className = 'sb-diff-cell sb-diff-cell--even';
      valEl.textContent = '-';
      continue;
    }

    const diff = (bp.gold || 0) - (rp.gold || 0);
    const absDiff = Math.round(Math.abs(diff));

    if (absDiff === 0) {
      cell.className = 'sb-diff-cell sb-diff-cell--even';
      valEl.textContent = '0';
    } else if (diff > 0) {
      cell.className = 'sb-diff-cell sb-diff-cell--blue';
      valEl.textContent = formatGold(absDiff);
    } else {
      cell.className = 'sb-diff-cell sb-diff-cell--red';
      valEl.textContent = formatGold(absDiff);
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
    if (el.getAttribute('src') !== src) el.src = src;
    el.style.display = '';
  } else {
    el.removeAttribute('src');
    el.style.display = 'none';
  }
}
