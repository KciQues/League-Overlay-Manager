// ============================================
// WebSocket Server Service
// ============================================
// Pushes real-time game state and config
// updates to connected overlay browser sources
// (OBS Browser Source, etc.).
// ============================================

import { EventEmitter } from 'events';
import { WebSocketServer, WebSocket } from 'ws';
import type { WSMessage, WSMessageType } from '../types';

/** Default port the WebSocket server binds to. */
const DEFAULT_PORT = 8080;

/**
 * WebSocketService manages a WebSocket server that broadcasts
 * overlay updates to every connected browser source client.
 */
export class WebSocketService extends EventEmitter {
  private wss: WebSocketServer | null = null;
  private port: number;

  constructor(port: number = DEFAULT_PORT) {
    super();
    this.port = port;
  }

  // ----- lifecycle -----

  /** Start the WebSocket server on the configured port. */
  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.wss = new WebSocketServer({ port: this.port }, () => {
        console.log(`[WS] WebSocket server listening on port ${this.port}`);
        resolve();
      });

      this.wss.on('error', (err) => {
        this.emit('error', err);
        reject(err);
      });

      this.wss.on('connection', (socket, req) => {
        const clientIp = req.socket.remoteAddress ?? 'unknown';
        console.log(`[WS] Client connected: ${clientIp}`);
        this.emit('clientConnected', clientIp);

        socket.on('close', () => {
          console.log(`[WS] Client disconnected: ${clientIp}`);
          this.emit('clientDisconnected', clientIp);
        });

        socket.on('error', (err) => {
          console.error(`[WS] Client error (${clientIp}):`, err.message);
        });

        // Optionally handle incoming messages from overlay clients
        socket.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString());
            this.emit('clientMessage', msg, socket);
          } catch {
            // Ignore malformed messages
          }
        });
      });
    });
  }

  /** Gracefully close the server and all connections. */
  stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.wss) {
        resolve();
        return;
      }

      // Close every connected client
      for (const client of this.wss.clients) {
        client.close();
      }

      this.wss.close(() => {
        console.log('[WS] WebSocket server stopped');
        this.wss = null;
        resolve();
      });
    });
  }

  // ----- broadcasting -----

  /**
   * Broadcast a game-state update to all connected overlay clients.
   */
  broadcastGameState(payload: unknown): void {
    this.broadcast('game_state_update', payload);
  }

  /**
   * Broadcast a champion-select update to all connected overlay clients.
   */
  broadcastChampSelect(payload: unknown): void {
    this.broadcast('champ_select_update', payload);
  }

  /**
   * Send a config update (e.g. theme or team names changed) to all clients.
   */
  broadcastConfigUpdate(payload: unknown): void {
    this.broadcast('config_update', payload);
  }

  /**
   * Broadcast a connection-status update to all clients.
   */
  broadcastConnectionStatus(payload: unknown): void {
    this.broadcast('connection_status', payload);
  }

  /**
   * Broadcast a phase-change event (idle → champselect → ingame, etc.).
   */
  broadcastPhaseChange(payload: unknown): void {
    this.broadcast('phase_change', payload);
  }

  /** Return the number of currently connected clients. */
  getClientCount(): number {
    return this.wss?.clients.size ?? 0;
  }

  // ----- internals -----

  /**
   * Send a typed message to every connected client whose socket is open.
   */
  private broadcast(type: WSMessageType, payload: unknown): void {
    if (!this.wss) return;

    const message: WSMessage = {
      type,
      payload,
      timestamp: Date.now(),
    };

    const raw = JSON.stringify(message);

    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  }
}
