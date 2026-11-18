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
  HudLayoutConfig,
  HudPanelTransform,
  HudElementKey,
  HudElementStyle,
} from '../types';

export const DEFAULT_HUD_LAYOUT: HudLayoutConfig = {
  scoreboardHeader: { scale: 1, offsetX: 0, offsetY: 0 },
  championsPanel: { scale: 1, offsetX: 0, offsetY: 0 },
  elements: {
    teamAbbr: { fontSize: 28, offsetX: 0, offsetY: 0 },
    teamSub: { fontSize: 11, offsetX: 0, offsetY: 0 },
    kills: { fontSize: 36, offsetX: 0, offsetY: 0 },
    teamGold: { fontSize: 25, offsetX: 0, offsetY: 0 },
    teamGoldDiff: { fontSize: 11, offsetX: 0, offsetY: 0 },
    towers: { fontSize: 24, offsetX: 0, offsetY: 0 },
    barons: { fontSize: 17, offsetX: 0, offsetY: 0 },
    dragons: { fontSize: 16, offsetX: 0, offsetY: 0, gap: 6 },
    timer: { fontSize: 21, offsetX: 0, offsetY: 0 },
    playerName: { fontSize: 14, offsetX: 0, offsetY: 0 },
    level: { fontSize: 11, offsetX: 0, offsetY: 0 },
    cs: { fontSize: 16, offsetX: 0, offsetY: 0 },
    kda: { fontSize: 14, offsetX: 0, offsetY: 0 },
    laneDiff: { fontSize: 16, offsetX: 0, offsetY: 0 },
  },
};

export const DEFAULT_OVERLAY_THEME: OverlayTheme = {
  primaryColor: '#0e121e',
  secondaryColor: '#090c14',
  accentColor: '#e94560',
  backgroundColor: '#070910',
  textColor: '#ffffff',
  mutedTextColor: '#cbd5e1',
  goldColor: '#e8a838',
  borderColor: '#ffffff',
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
  backgroundOpacity: 0.99,
};

function cloneHudLayout(layout?: Partial<HudLayoutConfig>): HudLayoutConfig {
  const elements = {} as Record<HudElementKey, HudElementStyle>;
  (Object.keys(DEFAULT_HUD_LAYOUT.elements) as HudElementKey[]).forEach((key) => {
    elements[key] = {
      ...DEFAULT_HUD_LAYOUT.elements[key],
      ...(layout?.elements?.[key] ?? {}),
    };
  });
  return {
    scoreboardHeader: {
      ...DEFAULT_HUD_LAYOUT.scoreboardHeader,
      ...(layout?.scoreboardHeader ?? {}),
    },
    championsPanel: {
      ...DEFAULT_HUD_LAYOUT.championsPanel,
      ...(layout?.championsPanel ?? {}),
    },
    elements,
  };
}

export function normalizeOverlayConfig(overlay: OverlayConfig): OverlayConfig {
  return {
    ...overlay,
    theme: {
      ...DEFAULT_OVERLAY_THEME,
      ...(overlay.theme ?? {}),
      fontSize: {
        ...DEFAULT_OVERLAY_THEME.fontSize,
        ...(overlay.theme?.fontSize ?? {}),
      },
    },
    hudLayout: cloneHudLayout(overlay.hudLayout),
  };
}

// --------------------------------------------------
// Default overlay factory
// --------------------------------------------------

function createDefaultOverlay(overrides: Partial<OverlayConfig> = {}): OverlayConfig {
  const now = new Date().toISOString();
  const base: OverlayConfig = {
    id: crypto.randomUUID(),
    name: 'Default Overlay',
    type: 'champselect',
    theme: {
      ...DEFAULT_OVERLAY_THEME,
      fontSize: { ...DEFAULT_OVERLAY_THEME.fontSize },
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
    hudLayout: cloneHudLayout(),
    resolution: { width: 1920, height: 1080 },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
  return normalizeOverlayConfig(base);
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
  resetTheme: () => void;
  updateHudPanel: (panel: 'scoreboardHeader' | 'championsPanel', patch: Partial<HudPanelTransform>) => void;
  updateHudElement: (element: HudElementKey, patch: Partial<HudElementStyle>) => void;
  resetHudLayout: () => void;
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
          const found = overlays.find((o) => o.id === activeOverlayId);
          return found ? normalizeOverlayConfig(found) : null;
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
                ? normalizeOverlayConfig({ ...o, ...updates, updatedAt: new Date().toISOString() })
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
          patchActive({
            theme: {
              ...active.theme,
              ...theme,
              fontSize: {
                ...active.theme.fontSize,
                ...(theme.fontSize ?? {}),
              },
            },
          });
        },

        resetTheme: () => {
          const active = get().getActiveOverlay();
          if (!active) return;
          patchActive({
            theme: {
              ...DEFAULT_OVERLAY_THEME,
              fontSize: { ...DEFAULT_OVERLAY_THEME.fontSize },
            },
          });
        },

        updateHudPanel: (panel, patch) => {
          const active = get().getActiveOverlay();
          if (!active) return;
          const currentLayout = cloneHudLayout(active.hudLayout);
          patchActive({
            hudLayout: {
              ...currentLayout,
              [panel]: {
                ...currentLayout[panel],
                ...patch,
              },
            },
          });
        },

        updateHudElement: (element, patch) => {
          const active = get().getActiveOverlay();
          if (!active) return;
          const currentLayout = cloneHudLayout(active.hudLayout);
          patchActive({
            hudLayout: {
              ...currentLayout,
              elements: {
                ...currentLayout.elements,
                [element]: {
                  ...currentLayout.elements[element],
                  ...patch,
                },
              },
            },
          });
        },

        resetHudLayout: () => {
          const active = get().getActiveOverlay();
          if (!active) return;
          patchActive({ hudLayout: cloneHudLayout() });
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
          return JSON.stringify(normalizeOverlayConfig(overlay), null, 2);
        },

        importConfig: (json) => {
          const parsed = JSON.parse(json) as OverlayConfig;
          const id = crypto.randomUUID();
          const now = new Date().toISOString();
          const imported = normalizeOverlayConfig({
            ...parsed,
            id,
            name: `${parsed.name ?? 'Imported'} (Copy)`,
            createdAt: now,
            updatedAt: now,
          });
          set((state) => ({ overlays: [...state.overlays, imported] }));
          return id;
        },
      };
    },
    {
      name: 'league-overlay-config',
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<ConfigStoreState> | undefined;
        if (!persisted) return currentState;
        return {
          ...currentState,
          ...persisted,
          overlays: Array.isArray(persisted.overlays)
            ? persisted.overlays.map(normalizeOverlayConfig)
            : currentState.overlays,
        };
      },
    },
  ),
);
