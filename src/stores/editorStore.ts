// ============================================
// Editor UI State Store
// ============================================

import { create } from 'zustand';

export type EditorTab = 'teams' | 'theme' | 'match' | 'visibility';

export interface EditorStoreState {
  selectedElement: string | null;
  zoom: number;
  showGrid: boolean;
  previewMode: boolean;
  activeTab: EditorTab;
  // Actions
  setSelectedElement: (element: string | null) => void;
  setZoom: (zoom: number) => void;
  toggleGrid: () => void;
  togglePreview: () => void;
  setActiveTab: (tab: EditorTab) => void;
}

export const useEditorStore = create<EditorStoreState>()((set) => ({
  selectedElement: null,
  zoom: 1,
  showGrid: true,
  previewMode: false,
  activeTab: 'teams',

  setSelectedElement: (element) => set({ selectedElement: element }),

  setZoom: (zoom) => set({ zoom: Math.max(0.25, Math.min(3, zoom)) }),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),

  togglePreview: () =>
    set((state) => ({ previewMode: !state.previewMode, selectedElement: null })),

  setActiveTab: (tab) => set({ activeTab: tab }),
}));
