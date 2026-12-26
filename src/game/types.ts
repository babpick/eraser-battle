export type EraserId = 'aing' | 'jumbo' | 'half' | 'modded';

export type EraserPick = EraserId | 'random';

export type DeskThemeId = 'classic_wood' | 'retro_green' | 'art_desk' | 'study_cherry';

export type ObstacleKind = 'ruler' | 'pen' | 'pencil' | 'glue' | 'sharpener' | 'steel_ruler';

export type ObstaclePref = 'on' | 'off' | 'any';

export type StrikeStyle = 'push' | 'jump' | 'spin';

export type GameMode = 'ai' | 'local' | 'online';

export type AIDifficulty = 'easy' | 'normal' | 'boss';

export type CameraViewMode = 'default' | 'top';

export type PlayerIndex = 0 | 1;

export type RpsChoice = 'rock' | 'paper' | 'scissors';

export type EmoteText =
  | '레전드 ㅋㅋ'
  | '폼 미쳤다'
  | '어림도 없지'
  | '럭키비키 🍀'
  | '억까 ㄹㅇ;;'
  | '중꺾마 🔥';

export const EMOTE_LIST: EmoteText[] = [
  '레전드 ㅋㅋ',
  '폼 미쳤다',
  '어림도 없지',
  '럭키비키 🍀',
  '억까 ㄹㅇ;;',
  '중꺾마 🔥',
];

export interface DeskThemeMeta {
  id: DeskThemeId;
  name: string;
  shortName: string;
  tag: string;
  bgColor: string;
  sideWoodHex: string;
  sideDarkHex: string;
  trimHex: string;
  swatchHex: string;
}

export const DESK_THEMES: Record<DeskThemeId, DeskThemeMeta> = {
  classic_wood: {
    id: 'classic_wood',
    name: '국민 나무 책상',
    shortName: '나무 책상',
    tag: '2000년대 정석',
    bgColor: '#f3dec0',
    sideWoodHex: '#bd884d',
    sideDarkHex: '#7c4c1e',
    trimHex: '#8f5e2e',
    swatchHex: '#cfa064',
  },
  retro_green: {
    id: 'retro_green',
    name: '구형 청록 책상',
    shortName: '청록 책상',
    tag: '90~00초 레트로',
    bgColor: '#dfeadf',
    sideWoodHex: '#4f6d5a',
    sideDarkHex: '#2c4234',
    trimHex: '#355442',
    swatchHex: '#5c8369',
  },
  art_desk: {
    id: 'art_desk',
    name: '미술실 물감 책상',
    shortName: '미술실',
    tag: '수채화 얼룩',
    bgColor: '#f5efe6',
    sideWoodHex: '#d9cbb6',
    sideDarkHex: '#9e8f7a',
    trimHex: '#b3a38c',
    swatchHex: '#ebe1d0',
  },
  study_cherry: {
    id: 'study_cherry',
    name: '방과후 학원 책상',
    shortName: '학원 책상',
    tag: '체리우드·형광펜',
    bgColor: '#ebd8cc',
    sideWoodHex: '#874432',
    sideDarkHex: '#522216',
    trimHex: '#632c1d',
    swatchHex: '#9a4f3b',
  },
};

export const DESK_THEME_LIST: DeskThemeMeta[] = [
  DESK_THEMES.classic_wood,
  DESK_THEMES.retro_green,
  DESK_THEMES.art_desk,
  DESK_THEMES.study_cherry,
];

export type TurnPhase =
  | 'IDLE'          // Setup modal open
  | 'RPS'           // Rock-Paper-Scissors first-turn decider
  | 'ROUND_BREAK'   // Brief 2.2s celebration between BO3 rounds
  | 'AIMING'        // Active local human player can drag to launch
  | 'AI_THINKING'   // AI evaluating physics rollouts & telegraphing shot
  | 'REMOTE_WAIT'   // Waiting for online opponent to aim and shoot
  | 'MOVING'        // Erasers in motion after launch
  | 'GAME_OVER';    // Full BO3 match ended (first to 2 wins)

export type WinReason =
  | 'ringout'
  | 'self_ringout'
  | 'stack'
  | 'double_ringout'
  | 'opponent_left'
  | 'afk_forfeit';

export interface EraserSpec {
  id: EraserId;
  name: string;
  shortName: string;
  tag: string;
  description: string;
  size: [number, number, number];
  mass: number;
  deskFriction: number;
  deskRestitution: number;
  eraserFriction: number;
  eraserRestitution: number;
  linearDamping: number;
  angularDamping: number;
  pushScale: number;
  jumpScale: number;
  spinScale: number;
  accentColor: string;
  stats: {
    power: number;
    weight: number;
    jump: number;
    glide: number;
  };
}

export interface MatchConfig {
  mode: GameMode;
  difficulty: AIDifficulty;
  erasers: [EraserId, EraserId];
  obstacles: boolean;
  deskTheme: DeskThemeId;
  /** Optional custom player display names (populated in online matches) */
  playerNames?: [string, string];
  /** Optional live win streaks per player in online matches */
  playerStreaks?: [number, number];
  /** Optional fixed obstacle layout index (synced between host & guest online) */
  layoutIndex?: number;
}

export interface AimState {
  active: boolean;
  cancelled: boolean;
  dirX: number;
  dirZ: number;
  power: number;
  overdrive: boolean;
  style: StrikeStyle;
}

export interface StackStatus {
  active: boolean;
  topPlayer: PlayerIndex | null;
  elapsed: number;
  required: number;
}

export interface RoundResult {
  winner: PlayerIndex | null;
  reason: WinReason;
  scores: [number, number];
  completedRound: number;
  nextRoundNumber: number;
  nextFirstPlayer: PlayerIndex;
}

export interface OnlineRoundAdvance {
  winner: PlayerIndex | null;
  reason: WinReason;
  scores: [number, number];
  completedRound: number;
  nextRoundNumber: number;
  nextFirstPlayer: PlayerIndex;
  layoutIndex: number;
  deskTheme: DeskThemeId;
  mirrorEraser: EraserId;
  obstacles: boolean;
}

export interface MatchResult {
  winner: PlayerIndex | null;
  reason: WinReason;
  scores: [number, number];
}

export interface OnlinePlayerMeta {
  name: string;
  eraser: EraserId;
  streak: number;
}

export interface HallOfFameChampion {
  name: string;
  streak: number;
  currentStreak?: number;
  online?: boolean;
}

export interface LeaderboardEntry {
  name: string;
  currentStreak: number;
  bestStreak: number;
  wins: number;
  online: boolean;
}

export interface NickStatusResult {
  ok: boolean;
  nickname: string;
  autoRenamed?: boolean;
  message: string;
}

export interface OnlineMatchFound {
  roomId: string;
  role: PlayerIndex;
  obstacles: boolean;
  obstacleReason?: 'matched' | 'coinflip' | 'room';
  layoutIndex: number;
  deskTheme: DeskThemeId;
  mirrorEraser: EraserId;
  players: [OnlinePlayerMeta, OnlinePlayerMeta];
  scores: [number, number];
}

export type CompactPose = [number, number, number, number, number, number, number];

export interface NetStatePacket {
  type: 'state';
  erasers: [CompactPose, CompactPose];
  obstacles: { uid: string; kind: ObstacleKind; pose: CompactPose }[];
  phase: 'AIMING' | 'REMOTE_WAIT' | 'MOVING';
  activePlayer: PlayerIndex;
  stack: StackStatus;
}

export type ImpactSoundMaterial = 'desk' | 'eraser' | 'plastic' | 'metal' | 'wood_prop';

export interface NetFxPacket {
  type: 'fx';
  kind: 'flick' | 'toast' | ImpactSoundMaterial;
  intensity: number;
  x: number;
  y: number;
  z: number;
  shooter?: PlayerIndex;
  style?: StrikeStyle;
  isModded?: boolean;
  toast?: string;
}

export interface DeskBounds {
  width: number;
  depth: number;
  halfWidth: number;
  halfDepth: number;
  topY: number;
  ringOutY: number;
}

export const DESK: DeskBounds = {
  width: 10.6,
  depth: 7.2,
  halfWidth: 5.3,
  halfDepth: 3.6,
  topY: 0,
  ringOutY: -2.0,
};

export const GRAVITY = -20.0;
export const STACK_WIN_SECONDS = 1.5;
export const MAX_TURN_DURATION = 4.0;
export const OVERDRIVE_THRESHOLD = 0.84;
export const BO3_WINS_REQUIRED = 2;

export function resolveRpsWinner(c0: RpsChoice, c1: RpsChoice): PlayerIndex | null {
  if (c0 === c1) return null;
  if (
    (c0 === 'rock' && c1 === 'scissors') ||
    (c0 === 'scissors' && c1 === 'paper') ||
    (c0 === 'paper' && c1 === 'rock')
  ) {
    return 0;
  }
  return 1;
}
