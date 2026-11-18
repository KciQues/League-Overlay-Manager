// ============================================
// Overlay Configuration Types
// ============================================

export interface OverlayConfig {
  id: string;
  name: string;
  type: OverlayType;
  theme: OverlayTheme;
  teams: TeamsConfig;
  match: MatchConfig;
  tournament: TournamentConfig;
  visibility: VisibilityConfig;
  hudLayout?: HudLayoutConfig;
  resolution: Resolution;
  createdAt: string;
  updatedAt: string;
}

export type OverlayType = 'champselect' | 'ingame' | 'scoreboard';

export interface OverlayTheme {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  mutedTextColor?: string;
  goldColor?: string;
  borderColor?: string;
  fontFamily: string;
  fontFamilySecondary: string;
  fontSize: FontSizeConfig;
  borderRadius: number;
  opacity: number;
  backgroundOpacity?: number;
}

export type HudElementKey =
  | 'teamAbbr'
  | 'teamSub'
  | 'kills'
  | 'teamGold'
  | 'teamGoldDiff'
  | 'towers'
  | 'barons'
  | 'dragons'
  | 'timer'
  | 'playerName'
  | 'level'
  | 'cs'
  | 'kda'
  | 'laneDiff';

export interface HudPanelTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface HudElementStyle {
  fontSize: number;
  offsetX: number;
  offsetY: number;
  gap?: number;
}

export interface HudLayoutConfig {
  scoreboardHeader: HudPanelTransform;
  championsPanel: HudPanelTransform;
  elements: Record<HudElementKey, HudElementStyle>;
}

export interface FontSizeConfig {
  playerName: number;
  teamName: number;
  score: number;
  stats: number;
  timer: number;
  label: number;
}

export interface TeamsConfig {
  blue: TeamConfig;
  red: TeamConfig;
}

export interface TeamConfig {
  name: string;
  abbreviation: string;
  logoPath: string | null;
  primaryColor: string;
  secondaryColor: string;
  players: PlayerConfig[];
  coach: string;
}

export interface PlayerConfig {
  name: string;
  position: PlayerPosition;
  customName?: string; // Override from API
}

export type PlayerPosition = 'top' | 'jungle' | 'mid' | 'adc' | 'support';

export interface MatchConfig {
  format: MatchFormat;
  blueScore: number;
  redScore: number;
  blueSide: 'blue' | 'red'; // Which team config is on blue side
}

export type MatchFormat = 'bo1' | 'bo3' | 'bo5';

export interface TournamentConfig {
  name: string;
  logoPath: string | null;
  showLogo: boolean;
}

export interface VisibilityConfig {
  showPatchVersion: boolean;
  showTournamentLogo: boolean;
  showCoachName: boolean;
  showPlayerNames: boolean;
  showGoldDifference: boolean;
  showItemsInScoreboard: boolean;
  showCSInScoreboard: boolean;
  showKDAInScoreboard: boolean;
}

export interface Resolution {
  width: number;
  height: number;
}

// === Editor Types ===

export interface EditorState {
  selectedOverlayId: string | null;
  selectedElement: string | null;
  isDragging: boolean;
  zoom: number;
  showGrid: boolean;
}

// === Template Types ===

export interface OverlayTemplate {
  id: string;
  name: string;
  description: string;
  preview: string;
  config: Partial<OverlayConfig>;
}
