// ============================================
// Overlay HTTP Server
// ============================================
// Serves overlay HTML pages and static assets
// so OBS (or any browser) can load them as a
// Browser Source via http://localhost:3030/...
// ============================================

import express, { Express } from 'express';
import cors from 'cors';
import path from 'path';
import http from 'http';

/** Default HTTP port for the overlay server. */
const DEFAULT_PORT = 3030;

/**
 * OverlayServer hosts the overlay HTML files and user-uploaded
 * assets (team logos, tournament logos, etc.) over HTTP.
 */
export class OverlayServer {
  private app: Express;
  private server: http.Server | null = null;
  private port: number;

  /** Absolute path to the directory containing overlay HTML files. */
  private overlaysDir: string;

  /** Absolute path to the directory containing uploaded assets. */
  private assetsDir: string;

  /**
   * @param port       - HTTP port to listen on (default 3030).
   * @param overlaysDir - Directory containing overlay HTML pages.
   * @param assetsDir   - Directory containing user-uploaded assets.
   */
  constructor(
    port: number = DEFAULT_PORT,
    overlaysDir?: string,
    assetsDir?: string,
  ) {
    this.port = port;

    // Default directories relative to project root
    this.overlaysDir = overlaysDir ?? path.resolve(process.cwd(), 'src', 'overlays');
    this.assetsDir = assetsDir ?? path.resolve(process.cwd(), 'assets');

    this.app = express();
    this.configureMiddleware();
    this.configureRoutes();
  }

  // ----- lifecycle -----

  /** Start the HTTP server. */
  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = this.app.listen(this.port, () => {
        console.log(`[HTTP] Overlay server listening on http://localhost:${this.port}`);
        resolve();
      });

      this.server.on('error', (err) => {
        reject(err);
      });
    });
  }

  /** Stop the HTTP server. */
  stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.server) {
        resolve();
        return;
      }

      this.server.close(() => {
        console.log('[HTTP] Overlay server stopped');
        this.server = null;
        resolve();
      });
    });
  }

  /** Return the Express instance (useful for testing or adding routes). */
  getApp(): Express {
    return this.app;
  }

  // ----- configuration -----

  /** Set up global middleware. */
  private configureMiddleware(): void {
    // Enable CORS for all origins so any OBS browser source can load
    this.app.use(cors({ origin: '*' }));

    // Parse JSON request bodies (for potential future config POST endpoints)
    this.app.use(express.json());
  }

  /** Register routes for overlays and assets. */
  private configureRoutes(): void {
    // Health-check endpoint
    this.app.get('/health', (_req, res) => {
      res.json({ status: 'ok', uptime: process.uptime() });
    });

    // Serve individual overlay pages:
    //   /overlay/champselect  → overlaysDir/champselect/index.html
    //   /overlay/ingame       → overlaysDir/ingame/index.html
    //   /overlay/scoreboard   → overlaysDir/scoreboard/index.html
    this.app.use('/overlay', express.static(this.overlaysDir));

    // Serve uploaded assets (team logos, tournament logos, etc.)
    this.app.use('/assets', express.static(this.assetsDir));

    // Serve dragon / objective icons (Icons/Drake_Soul_Icon_-_<Element>.webp)
    this.app.use('/icons', express.static(path.resolve(process.cwd(), 'Icons')));

    // Serve a directory listing of available overlays (convenience)
    this.app.get('/overlays', (_req, res) => {
      res.json({
        available: [
          { name: 'champselect', url: `/overlay/champselect` },
          { name: 'ingame', url: `/overlay/ingame` },
          { name: 'scoreboard', url: `/overlay/scoreboard` },
        ],
        port: this.port,
      });
    });
  }
}
