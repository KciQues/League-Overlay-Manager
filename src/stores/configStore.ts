// ============================================
// Overlay Configuration Store — Persisted settings
// ============================================

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  OverlayConfig,
  OverlayTheme,
  TeamConfig,
  MatchConfig,
  VisibilityConfig,
  TournamentConfig,
} from '../types';

// --------------------------------------------------
// Default overlay factory
// --------------------------------------------------

function createDefaultOverlay(overrides: Partial<OverlayConfig> = {}): OverlayConfig {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: 'Default Overlay',
    type: 'champselect',
    theme: {
      primaryColor: '#1a1a2e',
      secondaryColor: '#16213e',
      accentColor: '#e94560',
      backgroundColor: '#0f0f1a',
      textColor: '#ffffff',
      fontFamily: 'Inter',
      fontFamilySecondary: 'Inter',
      fontSize: {
        playerName: 14,
        teamName: 18,
        score: 32,
        stats: 12,
        timer: 24,
        label: 11,
      },
      borderRadius: 4,
      opacity: 1,
    },
    teams: {
      blue: {
        name: 'Blue Team',
        abbreviation: 'BLU',
        logoPath: null,
        primaryColor: '#0a84ff',
        secondaryColor: '#003d7a',
        players: [],
        coach: '',
      },
      red: {
        name: 'Red Team',
        abbreviation: 'RED',
        logoPath: null,
        primaryColor: '#e94560',
        secondaryColor: '#7a0020',
        players: [],
        coach: '',
      },
    },
    match: {
      format: 'bo1',
      blueScore: 0,
      redScore: 0,
      blueSide: 'blue',
    },
    tournament: {
      name: '',
      logoPath: null,
      showLogo: true,
    },
    visibility: {
      showPatchVersion: true,
      showTournamentLogo: true,
      showCoachName: true,
      showPlayerNames: true,
      showGoldDifference: true,
      showItemsInScoreboard: true,
      showCSInScoreboard: true,
      showKDAInScoreboard: true,
    },
    resolution: { width: 1920, height: 1080 },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

// --------------------------------------------------
// Store interface
// --------------------------------------------------

export interface ConfigStoreState {
  overlays: OverlayConfig[];
  activeOverlayId: string | null;
  // Actions
  getActiveOverlay: () => OverlayConfig | null;
  createOverlay: (config: Partial<OverlayConfig>) => string;
  updateOverlay: (id: string, updates: Partial<OverlayConfig>) => void;
  deleteOverlay: (id: string) => void;
  setActiveOverlay: (id: string) => void;
  updateTeamConfig: (team: 'blue' | 'red', config: Partial<TeamConfig>) => void;
  updateMatchConfig: (config: Partial<MatchConfig>) => void;
  updateTheme: (theme: Partial<OverlayTheme>) => void;
  updateVisibility: (visibility: Partial<VisibilityConfig>) => void;
  updateTournament: (config: Partial<TournamentConfig>) => void;
  exportConfig: (id: string) => string;
  importConfig: (json: string) => string;
}

// --------------------------------------------------
// Store creation with persist middleware
// --------------------------------------------------

export const useConfigStore = create<ConfigStoreState>()(
  persist(
    (set, get) => {
      // Helper: update the active overlay's fields
      const patchActive = (patch: Partial<OverlayConfig>) => {
        const { activeOverlayId, overlays } = get();
        if (!activeOverlayId) return;
        set({
          overlays: overlays.map((o) =>
            o.id === activeOverlayId
              ? { ...o, ...patch, updatedAt: new Date().toISOString() }
              : o,
          ),
        });
      };

      return {
        overlays: [],
        activeOverlayId: null,

        getActiveOverlay: () => {
          const { overlays, activeOverlayId } = get();
          return overlays.find((o) => o.id === activeOverlayId) ?? null;
        },

        createOverlay: (config) => {
          const overlay = createDefaultOverlay(config);
          set((state) => ({
            overlays: [...state.overlays, overlay],
            activeOverlayId: state.activeOverlayId ?? overlay.id,
          }));
          return overlay.id;
        },

        updateOverlay: (id, updates) =>
          set((state) => ({
            overlays: state.overlays.map((o) =>
              o.id === id
                ? { ...o, ...updates, updatedAt: new Date().toISOString() }
                : o,
            ),
          })),

        deleteOverlay: (id) =>
          set((state) => ({
            overlays: state.overlays.filter((o) => o.id !== id),
            activeOverlayId:
              state.activeOverlayId === id ? null : state.activeOverlayId,
          })),

        setActiveOverlay: (id) => set({ activeOverlayId: id }),

        updateTeamConfig: (team, config) => {
          const active = get().getActiveOverlay();
          if (!active) return;
          patchActive({
            teams: {
              ...active.teams,
              [team]: { ...active.teams[team], ...config },
            },
          });
        },

        updateMatchConfig: (config) => {
          const active = get().getActiveOverlay();
          if (!active) return;
          patchActive({ match: { ...active.match, ...config } });
        },

        updateTheme: (theme) => {
          const active = get().getActiveOverlay();
          if (!active) return;
          patchActive({ theme: { ...active.theme, ...theme } });
        },

        updateVisibility: (visibility) => {
          const active = get().getActiveOverlay();
          if (!active) return;
          patchActive({
            visibility: { ...active.visibility, ...visibility },
          });
        },

        updateTournament: (config) => {
          const active = get().getActiveOverlay();
          if (!active) return;
          patchActive({
            tournament: { ...active.tournament, ...config },
          });
        },

        exportConfig: (id) => {
          const overlay = get().overlays.find((o) => o.id === id);
          if (!overlay) return '{}';
          return JSON.stringify(overlay, null, 2);
        },

        importConfig: (json) => {
          const parsed = JSON.parse(json) as OverlayConfig;
          const id = crypto.randomUUID();
          const now = new Date().toISOString();
          const imported: OverlayConfig = {
            ...parsed,
            id,
            name: `${parsed.name ?? 'Imported'} (Copy)`,
            createdAt: now,
            updatedAt: now,
          };
          set((state) => ({ overlays: [...state.overlays, imported] }));
          return id;
        },
      };
    },
    {
      name: 'league-overlay-config',
    },
  ),
);
