// ============================================
// Shared Overlay Utilities
// Compatible both as standard script tag and ES module
// ============================================

(function (global) {
  'use strict';

  /**
   * Format gold value to K notation (e.g., 17000 -> "17.0K")
   * @param {number} gold
   * @returns {string}
   */
  function formatGold(gold) {
    if (gold === null || gold === undefined || isNaN(gold)) return '0.0K';
    if (gold < 1000) return gold.toString();
    return (gold / 1000).toFixed(1) + 'K';
  }

  /**
   * Format game time in seconds to MM:SS
   * @param {number} seconds
   * @returns {string}
   */
  function formatTime(seconds) {
    if (seconds === null || seconds === undefined || seconds < 0) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  /**
   * Build Data Dragon champion splash art URL
   * @param {string} championName
   * @returns {string}
   */
  function getChampionSplashUrl(championName) {
    if (!championName) return '';
    const cleanName = championName.replace(/[^a-zA-Z0-9]/g, '');
    return `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${cleanName}_0.jpg`;
  }

  /**
   * Build Data Dragon champion icon URL
   * @param {string} championName
   * @param {string} version
   * @returns {string}
   */
  function getChampionIconUrl(championName, version = '14.24.1') {
    if (!championName) return '';
    const cleanName = championName.replace(/[^a-zA-Z0-9]/g, '');
    return `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${cleanName}.png`;
  }

  /**
   * Build Data Dragon item icon URL
   * @param {number} itemId
   * @param {string} version
   * @returns {string}
   */
  function getItemIconUrl(itemId, version = '14.24.1') {
    if (!itemId || itemId === 0) return '';
    return `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${itemId}.png`;
  }

  /**
   * Convert hex color (#RGB or #RRGGBB) to rgba(r, g, b, alpha)
   */
  function hexToRgba(hex, alpha = 1, fallback = 'rgba(7, 9, 16, 0.99)') {
    if (typeof hex !== 'string') return fallback;
    let clean = hex.trim().replace(/^#/, '');
    if (clean.length === 3) {
      clean = clean.split('').map((c) => c + c).join('');
    }
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const a = Math.max(0, Math.min(1, Number(alpha)));
    return `rgba(${r}, ${g}, ${b}, ${Number.isFinite(a) ? a : 1})`;
  }

  const HUD_ELEMENT_CSS_MAP = {
    teamAbbr: 'team-abbr',
    teamSub: 'team-sub',
    kills: 'kills',
    teamGold: 'team-gold',
    teamGoldDiff: 'team-gold-diff',
    towers: 'towers',
    barons: 'barons',
    dragons: 'dragons',
    timer: 'timer',
    playerName: 'player-name',
    level: 'level',
    cs: 'cs',
    kda: 'kda',
    laneDiff: 'lane-diff',
  };

  /**
   * Apply per-panel scales/offsets and per-element font sizes & offsets
   * @param {object} hudLayout
   */
  function applyHudLayout(hudLayout) {
    if (!hudLayout) return;
    const root = document.documentElement;

    const header = hudLayout.scoreboardHeader;
    if (header) {
      if (typeof header.scale === 'number') root.style.setProperty('--hud-header-scale', String(header.scale));
      if (typeof header.offsetX === 'number') root.style.setProperty('--pos-header-x', `${header.offsetX}px`);
      if (typeof header.offsetY === 'number') root.style.setProperty('--pos-header-y', `${header.offsetY}px`);
    }

    const champs = hudLayout.championsPanel;
    if (champs) {
      if (typeof champs.scale === 'number') root.style.setProperty('--hud-scoreboard-scale', String(champs.scale));
      if (typeof champs.offsetX === 'number') root.style.setProperty('--pos-scoreboard-x', `${champs.offsetX}px`);
      if (typeof champs.offsetY === 'number') root.style.setProperty('--pos-scoreboard-y', `${champs.offsetY}px`);
    }

    const elements = hudLayout.elements;
    if (elements && typeof elements === 'object') {
      Object.entries(HUD_ELEMENT_CSS_MAP).forEach(([key, cssKey]) => {
        const cfg = elements[key];
        if (!cfg) return;
        if (typeof cfg.fontSize === 'number') {
          root.style.setProperty(`--fs-${cssKey}`, `${cfg.fontSize}px`);
        }
        if (typeof cfg.offsetX === 'number') {
          root.style.setProperty(`--pos-${cssKey}-x`, `${cfg.offsetX}px`);
        }
        if (typeof cfg.offsetY === 'number') {
          root.style.setProperty(`--pos-${cssKey}-y`, `${cfg.offsetY}px`);
        }
        if (typeof cfg.gap === 'number') {
          root.style.setProperty(`--${cssKey}-gap`, `${cfg.gap}px`);
        }
      });
    }
  }

  /**
   * Apply OverlayTheme CSS variables (and optional hudLayout) to the document root
   * @param {object} theme
   * @param {object} teams
   * @param {object} hudLayout
   */
  function applyTheme(theme, teams, hudLayout) {
    const root = document.documentElement;

    if (teams?.blue?.primaryColor) {
      root.style.setProperty('--blue-color', teams.blue.primaryColor);
      root.style.setProperty('--blue-tint-rgba', hexToRgba(teams.blue.primaryColor, 0.14));
    }
    if (teams?.blue?.secondaryColor) {
      root.style.setProperty('--blue-color-dark', teams.blue.secondaryColor);
    }
    if (teams?.red?.primaryColor) {
      root.style.setProperty('--red-color', teams.red.primaryColor);
      root.style.setProperty('--red-tint-rgba', hexToRgba(teams.red.primaryColor, 0.14));
    }
    if (teams?.red?.secondaryColor) {
      root.style.setProperty('--red-color-dark', teams.red.secondaryColor);
    }

    if (hudLayout) {
      applyHudLayout(hudLayout);
    }

    if (!theme) return;

    const bgOpacity = typeof theme.backgroundOpacity === 'number'
      ? Math.max(0, Math.min(1, theme.backgroundOpacity))
      : 0.99;

    const baseBgHex = theme.backgroundColor || '#070910';
    const primaryBgHex = theme.primaryColor || '#0e121e';
    const secondaryBgHex = theme.secondaryColor || '#090c14';
    const borderHex = theme.borderColor || '#ffffff';

    root.style.setProperty('--hud-bg-opacity', String(bgOpacity));
    root.style.setProperty('--bg-primary', primaryBgHex);
    root.style.setProperty('--bg-secondary', secondaryBgHex);
    root.style.setProperty('--hud-bg-base-rgba', hexToRgba(baseBgHex, bgOpacity));
    root.style.setProperty('--hud-bg-primary-rgba', hexToRgba(primaryBgHex, bgOpacity));
    root.style.setProperty('--hud-bg-subbar-rgba', hexToRgba(secondaryBgHex, bgOpacity));
    root.style.setProperty('--hud-bg-diff-rgba', hexToRgba(secondaryBgHex, Math.min(1, bgOpacity + 0.02)));
    root.style.setProperty('--hud-border-rgba', hexToRgba(borderHex, 0.14));
    root.style.setProperty('--hud-border-subtle-rgba', hexToRgba(borderHex, 0.08));

    if (theme.accentColor) root.style.setProperty('--accent-color', theme.accentColor);
    if (theme.textColor) root.style.setProperty('--text-color', theme.textColor);
    if (theme.mutedTextColor) root.style.setProperty('--text-muted', theme.mutedTextColor);
    if (theme.goldColor) root.style.setProperty('--gold-color', theme.goldColor);
    if (theme.fontFamily) root.style.setProperty('--font-family', theme.fontFamily);

    if (theme.fontSize) {
      if (theme.fontSize.playerName) root.style.setProperty('--font-size-player', `${theme.fontSize.playerName}px`);
      if (theme.fontSize.teamName) root.style.setProperty('--font-size-team', `${theme.fontSize.teamName}px`);
      if (theme.fontSize.score) root.style.setProperty('--font-size-score', `${theme.fontSize.score}px`);
      if (theme.fontSize.stats) root.style.setProperty('--font-size-stats', `${theme.fontSize.stats}px`);
      if (theme.fontSize.timer) root.style.setProperty('--font-size-timer', `${theme.fontSize.timer}px`);
      if (theme.fontSize.label) root.style.setProperty('--font-size-label', `${theme.fontSize.label}px`);
    }

    if (theme.opacity !== undefined) root.style.setProperty('--overlay-opacity', theme.opacity);
    if (theme.borderRadius !== undefined) root.style.setProperty('--border-radius', `${theme.borderRadius}px`);
  }

  /**
   * Create a robust WebSocket connection with auto-reconnect
   * @param {string} url
   * @param {object} callbacks - { onMessage, onOpen, onClose, onError } OR message type handlers
   */
  function connectWebSocket(url, callbacks = {}) {
    let ws = null;
    let reconnectTimer = null;
    let isClosedManually = false;
    const RECONNECT_INTERVAL = 2500;

    function connect() {
      if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) {
        return;
      }

      try {
        ws = new WebSocket(url);
      } catch (err) {
        console.warn('[Overlay WS] Connection failed, retrying in 2.5s...', err);
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        console.log('[Overlay WS] Connected to server:', url);
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        if (callbacks.onOpen) callbacks.onOpen();
        window.dispatchEvent(new CustomEvent('ws-open'));
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          // 1. Generic onMessage callback
          if (typeof callbacks.onMessage === 'function') {
            callbacks.onMessage(message);
          }
          // 2. Type-specific callback
          if (message.type && typeof callbacks[message.type] === 'function') {
            callbacks[message.type](message.payload, message);
          }
        } catch (err) {
          console.error('[Overlay WS] Parse error:', err);
        }
      };

      ws.onclose = (event) => {
        console.log('[Overlay WS] Disconnected');
        if (callbacks.onClose) callbacks.onClose(event);
        if (!isClosedManually) scheduleReconnect();
      };

      ws.onerror = (err) => {
        console.error('[Overlay WS] Socket error:', err);
        if (callbacks.onError) callbacks.onError(err);
      };
    }

    function scheduleReconnect() {
      if (reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, RECONNECT_INTERVAL);
    }

    function send(data) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(typeof data === 'string' ? data : JSON.stringify(data));
      }
    }

    function close() {
      isClosedManually = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    }

    connect();
    return { send, close, getWebSocket: () => ws };
  }

  // Export to global window scope
  const utils = {
    formatGold,
    formatTime,
    getChampionSplashUrl,
    getChampionIconUrl,
    getItemIconUrl,
    hexToRgba,
    applyHudLayout,
    applyTheme,
    connectWebSocket,
  };

  if (typeof window !== 'undefined') {
    Object.assign(window, utils);
    window.OverlayUtils = utils;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = utils;
  }
})(typeof window !== 'undefined' ? window : this);
