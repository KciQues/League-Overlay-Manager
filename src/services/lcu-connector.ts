// ============================================
// LCU Connector — League Client Update API
// ============================================
// Connects to the local League Client via its
// internal REST/WebSocket API to read champion
// select state in real time.
// ============================================

import { EventEmitter } from 'events';
import https from 'https';
import WebSocket from 'ws';
import { execSync } from 'child_process';
import {
  LCUCredentials,
  ChampSelectSession,
} from '../types';

/** HTTPS agent that accepts the LCU's self-signed certificate. */
const insecureAgent = new https.Agent({ rejectUnauthorized: false });

/**
 * LCUConnector discovers the running League Client, authenticates
 * through the lockfile credentials, and subscribes to champion-select
 * events over a WebSocket.
 */
export class LCUConnector extends EventEmitter {
  private credentials: LCUCredentials | null = null;
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connected = false;

  /** How often (ms) to try reconnecting after a disconnect. */
  private readonly RECONNECT_INTERVAL = 5000;

  // ----- public API -----

  /**
   * Discover the running League Client and open a WebSocket subscription
   * for champion-select updates.
   */
  async connect(): Promise<void> {
    this.credentials = this.discoverCredentials();
    if (!this.credentials) {
      throw new Error(
        'Could not find running LeagueClientUx process. Is the client open?',
      );
    }

    await this.openWebSocket();
  }

  /** Tear down the WebSocket and stop any reconnect attempts. */
  disconnect(): void {
    this.stopReconnect();

    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.close();
      this.ws = null;
    }

    this.connected = false;
    this.credentials = null;
    this.emit('disconnected');
  }

  /**
   * Fetch the current champion-select session via HTTP.
   * Returns `null` when no session is active (404).
   */
  async getChampSelectSession(): Promise<ChampSelectSession | null> {
    if (!this.credentials) {
      throw new Error('LCUConnector is not connected');
    }

    try {
      const data = await this.lcuRequest<ChampSelectSession>(
        '/lol-champ-select/v1/session',
      );
      return data;
    } catch {
      // 404 means no active session
      return null;
    }
  }

  /**
   * Register a callback for champion-select state changes.
   * Fires every time the LCU pushes an update for the session.
   */
  onChampSelectUpdate(
    callback: (session: ChampSelectSession) => void,
  ): void {
    this.on('champSelectUpdate', callback);
  }

  /** Whether the connector currently has an active connection. */
  isConnected(): boolean {
    return this.connected;
  }

  /** Return the currently stored credentials, if any. */
  getCredentials(): LCUCredentials | null {
    return this.credentials;
  }

  // ----- credential discovery -----

  /**
   * Parse LCU credentials from the LeagueClientUx process command line.
   * Works on Windows by inspecting the WMIC output.
   */
  private discoverCredentials(): LCUCredentials | null {
    try {
      const stdout = execSync(
        'wmic PROCESS WHERE name=\'LeagueClientUx.exe\' GET CommandLine',
        { encoding: 'utf-8' },
      );

      const portMatch = stdout.match(/--app-port=(\d+)/);
      const tokenMatch = stdout.match(/--remoting-auth-token=([\w-]+)/);
      const pidMatch = stdout.match(/--app-pid=(\d+)/);

      if (!portMatch || !tokenMatch) {
        return null;
      }

      return {
        port: parseInt(portMatch[1], 10),
        password: tokenMatch[1],
        protocol: 'https',
        pid: pidMatch ? parseInt(pidMatch[1], 10) : 0,
      };
    } catch {
      // Process not found
      return null;
    }
  }

  // ----- HTTP helper -----

  /**
   * Perform an HTTPS request against the local LCU REST API.
   * Uses Basic auth with `riot:<password>`.
   */
  private lcuRequest<T>(path: string): Promise<T> {
    const { port, password } = this.credentials!;
    const url = `https://127.0.0.1:${port}${path}`;
    const auth = Buffer.from(`riot:${password}`).toString('base64');

    return new Promise<T>((resolve, reject) => {
      const req = https.get(
        url,
        {
          headers: { Authorization: `Basic ${auth}` },
          agent: insecureAgent,
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`LCU ${res.statusCode} on ${path}`));
            res.resume();
            return;
          }

          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            try {
              const body = Buffer.concat(chunks).toString('utf-8');
              resolve(JSON.parse(body) as T);
            } catch (err) {
              reject(err);
            }
          });
        },
      );
      req.on('error', reject);
    });
  }

  // ----- WebSocket -----

  /**
   * Open a WebSocket to the LCU and subscribe to champion-select events.
   * The LCU WebSocket uses the WAMP protocol (array-based messages).
   */
  private openWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      const { port, password } = this.credentials!;
      const auth = Buffer.from(`riot:${password}`).toString('base64');

      this.ws = new WebSocket(
        `wss://127.0.0.1:${port}/`,
        {
          headers: { Authorization: `Basic ${auth}` },
          rejectUnauthorized: false,
        },
      );

      this.ws.on('open', () => {
        this.connected = true;
        this.emit('connected', this.credentials);

        // Subscribe to champion select session events (WAMP subscribe = opcode 5)
        const subscribeMsg = JSON.stringify([
          5,
          'OnJsonApiEvent_lol-champ-select_v1_session',
        ]);
        this.ws!.send(subscribeMsg);

        resolve();
      });

      this.ws.on('message', (raw: WebSocket.Data) => {
        try {
          const msg = JSON.parse(raw.toString());
          // WAMP event messages have opcode 8
          if (Array.isArray(msg) && msg[0] === 8) {
            const payload = msg[2];
            if (payload?.data) {
              this.emit('champSelectUpdate', payload.data as ChampSelectSession);
            }
          }
        } catch {
          // Ignore unparsable frames
        }
      });

      this.ws.on('close', () => {
        this.connected = false;
        this.emit('disconnected');
        this.scheduleReconnect();
      });

      this.ws.on('error', (err: Error) => {
        this.emit('error', err);
        if (!this.connected) {
          reject(err);
        }
      });
    });
  }

  // ----- reconnect logic -----

  /** Schedule an automatic reconnect attempt. */
  private scheduleReconnect(): void {
    this.stopReconnect();

    this.reconnectTimer = setTimeout(async () => {
      try {
        this.credentials = this.discoverCredentials();
        if (this.credentials) {
          await this.openWebSocket();
        } else {
          this.scheduleReconnect();
        }
      } catch {
        this.scheduleReconnect();
      }
    }, this.RECONNECT_INTERVAL);
  }

  /** Cancel a pending reconnect timer. */
  private stopReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
