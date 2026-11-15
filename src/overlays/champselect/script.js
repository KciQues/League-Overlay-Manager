/**
 * Champion Select Overlay — script.js
 * Connects via WebSocket and renders live champion select data.
 */

'use strict';

// ───────────────────────── State ─────────────────────────
let state = {
  config: null,
  champSelect: null,
  ddVersion: '14.24.1',
};

// ─────────────────────── WebSocket ───────────────────────
const ws = connectWebSocket('ws://localhost:8080', {
  onMessage(msg) {
    switch (msg.type) {
      case 'config_update':
        state.config = msg.payload;
        applyConfig(msg.payload);
        break;
      case 'champ_select_update':
        state.champSelect = msg.payload;
        renderChampSelect(msg.payload);
        break;
      case 'game_state_update':
        if (msg.payload?.ddVersion) state.ddVersion = msg.payload.ddVersion;
        break;
    }
  },
});

// ─────────────────────── Config ───────────────────────────
function applyConfig(config) {
  if (!config) return;

  // Apply theme CSS variables
  if (config.theme) applyTheme(config.theme, config.teams);

  // Team info
  applyTeamInfo(config);

  // Visibility
  if (config.visibility) applyVisibility(config.visibility);

  // Match format / series score
  if (config.match) renderSeriesScore(config.match, config.teams);

  // Tournament
  if (config.tournament) applyTournament(config.tournament);
}

function applyTeamInfo(config) {
  const { teams, match } = config;
  if (!teams || !match) return;

  // Which config side is blue / red in-game?
  const blueTeam = teams.blue;
  const redTeam  = teams.red;

  // Names
  setText('blue-name', blueTeam.abbreviation || blueTeam.name);
  setText('red-name',  redTeam.abbreviation  || redTeam.name);

  // Logos
  setImage('blue-logo', blueTeam.logoPath);
  setImage('red-logo',  redTeam.logoPath);

  // Team colours
  document.documentElement.style.setProperty('--blue-color', blueTeam.primaryColor || '#0a84ff');
  document.documentElement.style.setProperty('--red-color',  redTeam.primaryColor  || '#e94560');

  // Coaches
  renderCoach('blue-coach', blueTeam.coach, 'COACH');
  renderCoach('red-coach',  redTeam.coach,  'COACH');
}

function renderCoach(elId, name, label) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!name) { el.style.display = 'none'; return; }
  el.style.display = '';
  el.innerHTML = `
    <span class="coach-badge__label">${label}</span>
    <span class="coach-badge__name">${name}</span>
  `;
}

function applyVisibility(vis) {
  toggle('patch-block',      vis.showPatchVersion);
  toggle('tournament-block', vis.showTournamentLogo);
  // Coach badges toggled individually in renderCoach
}

function applyTournament(tournament) {
  setText('tournament-name', tournament.name || '');
  if (tournament.logoPath) {
    setImage('tournament-logo', tournament.logoPath);
  } else {
    const img = document.getElementById('tournament-logo');
    if (img) img.style.display = 'none';
  }
}

function renderSeriesScore(match, teams) {
  const el = document.getElementById('series-score');
  if (!el) return;

  const wins = match.format === 'bo1' ? 1 : match.format === 'bo3' ? 2 : 3;
  el.innerHTML = '';

  // Blue dots (left)
  for (let i = 0; i < wins; i++) {
    const dot = document.createElement('div');
    dot.className = 'score-dot' + (i < match.blueScore ? ' score-dot--blue-filled' : '');
    el.appendChild(dot);
  }

  // Separator
  const sep = document.createElement('div');
  sep.style.cssText = 'width:4px;height:4px;background:rgba(255,255,255,0.2);border-radius:50%;margin:0 4px;';
  el.appendChild(sep);

  // Red dots (right)
  for (let i = 0; i < wins; i++) {
    const dot = document.createElement('div');
    dot.className = 'score-dot' + (i < match.redScore ? ' score-dot--red-filled' : '');
    el.appendChild(dot);
  }

  // Side labels
  const blueSideLabel = match.blueSide === 'blue' ? 'BLUE SIDE' : 'RED SIDE';
  const pickOrder     = match.blueScore === 0 && match.redScore === 0 ? '1ST PICK' : '';
  setText('blue-side-label',   blueSideLabel);
  setText('pick-order-label',  pickOrder);
}

// ──────────────────── Champ Select ────────────────────────
function renderChampSelect(data) {
  if (!data) return;

  renderBans('blue-bans', data.blueBans, 'blue');
  renderBans('red-bans',  data.redBans,  'red');
  renderPicks('blue-picks', data.bluePicks, 'blue');
  renderPicks('red-picks',  data.redPicks,  'red');

  // Timer
  renderTimer(data.timer, data.phase);
}

function renderBans(containerId, bans = [], side) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Keep existing DOM, update/add slots
  const slots = container.querySelectorAll('.ban-slot');
  const max = 5;

  for (let i = 0; i < max; i++) {
    let slot = slots[i];
    if (!slot) {
      slot = document.createElement('div');
      slot.className = `ban-slot ban-slot--${side} ban-slot--empty`;
      container.appendChild(slot);
    }

    const ban = bans[i];
    if (ban && ban.championId) {
      const wasEmpty = slot.classList.contains('ban-slot--empty');
      slot.classList.remove('ban-slot--empty');
      if (wasEmpty) slot.classList.add('ban-slot--new');

      const champName = ban.championName || '';
      const iconUrl   = getChampionIconUrl(champName, state.ddVersion);

      let img = slot.querySelector('img');
      if (!img) {
        img = document.createElement('img');
        slot.appendChild(img);
      }
      img.src = iconUrl;
      img.alt = champName;
      img.onerror = () => { img.style.display = 'none'; };
    } else {
      slot.classList.remove('ban-slot--new');
      slot.classList.add('ban-slot--empty');
      slot.innerHTML = '';
    }
  }
}

function renderPicks(containerId, picks = [], side) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Ensure 5 slots
  while (container.children.length < 5) {
    const slot = document.createElement('div');
    slot.className = `pick-slot pick-slot--${side} pick-slot--empty`;
    slot.innerHTML = `
      <img class="pick-slot__splash" alt="" />
      <div class="pick-slot__info">
        <div class="pick-slot__player"></div>
        <div class="pick-slot__champion"></div>
      </div>
    `;
    container.appendChild(slot);
  }

  const slots = container.querySelectorAll('.pick-slot');

  for (let i = 0; i < 5; i++) {
    const slot   = slots[i];
    const pick   = picks[i];
    const splash = slot.querySelector('.pick-slot__splash');
    const pName  = slot.querySelector('.pick-slot__player');
    const cName  = slot.querySelector('.pick-slot__champion');

    if (!pick || !pick.championId) {
      slot.classList.add('pick-slot--empty');
      slot.classList.remove('pick-slot--active', 'pick-slot--revealed');
      if (splash) { splash.src = ''; splash.classList.remove('loaded'); }
      if (pName) pName.textContent = '';
      if (cName) cName.textContent = '';
    } else {
      slot.classList.remove('pick-slot--empty');
      const champName = pick.championName || '';

      // Splash art
      if (splash && splash.dataset.champ !== champName) {
        splash.dataset.champ = champName;
        splash.classList.remove('loaded');
        splash.src = getChampionSplashUrl(champName, state.ddVersion);
        splash.onload = () => splash.classList.add('loaded');
        splash.onerror = () => {};
        if (pick.completed) slot.classList.add('pick-slot--revealed');
      }

      // Active highlight
      slot.classList.toggle('pick-slot--active', pick.isActive && !pick.completed);

      // Player name from API
      if (pName) pName.textContent = pick.playerName || '';
      if (cName) cName.textContent = pick.completed ? champName : '';
    }
  }
}

function renderTimer(seconds, phase) {
  const display = document.getElementById('timer-display');
  const label   = document.getElementById('phase-label');

  if (!display) return;

  const s = Math.max(0, Math.round(seconds || 0));
  display.textContent = String(s).padStart(2, '0');
  display.classList.toggle('timer-display--urgent', s <= 10);

  if (label) {
    const phaseMap = {
      PLANNING:      'PLANNING',
      BAN_PICK:      'PICK & BAN',
      FINALIZATION:  'FINALIZATION',
      GAME_STARTING: 'LOADING',
    };
    label.textContent = phaseMap[phase] || phase || 'PICK & BAN';
  }
}

// ──────────────────── DOM Helpers ─────────────────────────
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text || '';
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

function toggle(id, visible) {
  const el = document.getElementById(id);
  if (el) el.style.display = visible ? '' : 'none';
}

// ──────────────────── Init ────────────────────────────────
// Request initial state on connect
window.addEventListener('ws-open', () => {
  // The server will push the current state on connect
});
