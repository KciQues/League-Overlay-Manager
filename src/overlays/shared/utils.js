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
   * Apply OverlayTheme CSS variables to the document root
   * @param {object} theme
   * @param {object} teams
   */
  function applyTheme(theme, teams) {
    const root = document.documentElement;

    if (teams?.blue?.primaryColor) {
      root.style.setProperty('--blue-color', teams.blue.primaryColor);
    }
    if (teams?.blue?.secondaryColor) {
      root.style.setProperty('--blue-color-dark', teams.blue.secondaryColor);
    }
    if (teams?.red?.primaryColor) {
      root.style.setProperty('--red-color', teams.red.primaryColor);
    }
    if (teams?.red?.secondaryColor) {
      root.style.setProperty('--red-color-dark', teams.red.secondaryColor);
    }

    if (!theme) return;

    if (theme.primaryColor) root.style.setProperty('--bg-primary', theme.primaryColor);
    if (theme.secondaryColor) root.style.setProperty('--bg-secondary', theme.secondaryColor);
    if (theme.accentColor) root.style.setProperty('--accent-color', theme.accentColor);
    if (theme.textColor) root.style.setProperty('--text-color', theme.textColor);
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
