// ============================================
// Game State Store — Real-time game data
// ============================================

import { create } from 'zustand';
import type {
  GamePhase,
  ChampSelectState,
  InGameState,
  ConnectionState,
} from '../types';

export interface GameStoreState {
  phase: GamePhase;
  champSelect: ChampSelectState | null;
  inGame: InGameState | null;
  connection: ConnectionState;
  // Actions
  setPhase: (phase: GamePhase) => void;
  updateChampSelect: (data: ChampSelectState) => void;
  updateInGame: (data: InGameState) => void;
  updateConnection: (data: Partial<ConnectionState>) => void;
  reset: () => void;
}

const initialConnection: ConnectionState = {
  lcuConnected: false,
  liveClientConnected: false,
  lcuPort: null,
  lastUpdate: 0,
};

const initialState = {
  phase: 'idle' as GamePhase,
  champSelect: null,
  inGame: null,
  connection: initialConnection,
};

export const useGameStore = create<GameStoreState>()((set) => ({
  ...initialState,

  setPhase: (phase) => set({ phase }),

  updateChampSelect: (data) =>
    set({ champSelect: data, phase: 'champselect' }),

  updateInGame: (data) =>
    set({ inGame: data, phase: 'ingame' }),

  updateConnection: (data) =>
    set((state) => ({
      connection: { ...state.connection, ...data, lastUpdate: Date.now() },
    })),

  reset: () => set(initialState),
}));
