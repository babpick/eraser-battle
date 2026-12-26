import './style.css';
import { ERASER_LIST, ERASER_SPECS } from './game/erasers';
import { createEraserSleeveTexture } from './game/textures';
import { GameEngine } from './game/engine';
import { OnlineClient, type ConnectionState, type OnlineServerStats } from './game/network';
import {
  DESK_THEMES,
  DESK_THEME_LIST,
  resolveRpsWinner,
  type AIDifficulty,
  type AimState,
  type DeskThemeId,
  type EmoteText,
  type EraserId,
  type EraserPick,
  type GameMode,
  type LeaderboardEntry,
  type MatchConfig,
  type MatchResult,
  type NickStatusResult,
  type ObstaclePref,
  type OnlineMatchFound,
  type OnlineRoundAdvance,
  type PlayerIndex,
  type RoundResult,
  type RpsChoice,
  type StackStatus,
  type StrikeStyle,
  type TurnPhase,
} from './game/types';

function qs<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Missing required DOM element: ${selector}`);
  }
  return el;
}

const RPS_EMOJI: Record<RpsChoice, string> = {
  scissors: '✌️',
  rock: '✊',
  paper: '🖐️',
};

const RPS_LABEL: Record<RpsChoice, string> = {
  scissors: '가위',
  rock: '바위',
  paper: '보',
};

const RANDOM_NICKNAMES = [
  '포텐지우개94',
  '5학년3반패왕',
  '불법개조장인',
  '쉬는시간고수',
  '아잉마스터',
  '점보탱커형님',
  '반토막점프왕',
  '문방구단골',
];

// Core containers
const canvasContainer = qs<HTMLDivElement>('#canvas-container');
const hudEl = qs<HTMLDivElement>('#hud');
const setupModal = qs<HTMLDivElement>('#setup-modal');
const rpsModal = qs<HTMLDivElement>('#rps-modal');
const resultModal = qs<HTMLDivElement>('#result-modal');

// HUD elements
const p1Card = qs<HTMLDivElement>('#p1-card');
const p2Card = qs<HTMLDivElement>('#p2-card');
const p1Label = qs<HTMLSpanElement>('#p1-label');
const p2Label = qs<HTMLSpanElement>('#p2-label');
const p1EraserName = qs<HTMLSpanElement>('#p1-eraser-name');
const p2EraserName = qs<HTMLSpanElement>('#p2-eraser-name');
const p1ScoreEl = qs<HTMLSpanElement>('#p1-score');
const p2ScoreEl = qs<HTMLSpanElement>('#p2-score');
const turnTextEl = qs<HTMLSpanElement>('#turn-text');
const shotClockEl = qs<HTMLSpanElement>('#shot-clock');
const turnSubEl = qs<HTMLSpanElement>('#turn-sub');

const btnCamera = qs<HTMLButtonElement>('#btn-camera');
const cameraLabel = qs<HTMLSpanElement>('#camera-label');
const btnBgm = qs<HTMLButtonElement>('#btn-bgm');
const bgmIcon = qs<HTMLSpanElement>('#bgm-icon');
const btnMute = qs<HTMLButtonElement>('#btn-mute');
const muteIcon = qs<HTMLSpanElement>('#mute-icon');
const muteLabel = qs<HTMLSpanElement>('#mute-label');
const btnMenu = qs<HTMLButtonElement>('#btn-menu');

const stackOverlay = qs<HTMLDivElement>('#stack-overlay');
const stackTitle = qs<HTMLDivElement>('#stack-title');
const stackBarFill = qs<HTMLDivElement>('#stack-bar-fill');
const stackTimerText = qs<HTMLDivElement>('#stack-timer-text');

const emoteBubble = qs<HTMLDivElement>('#emote-bubble');
const emoteBar = qs<HTMLDivElement>('#emote-bar');
const emoteButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.emote-btn'));

const roundBanner = qs<HTMLDivElement>('#round-banner');
const roundBannerTag = qs<HTMLDivElement>('#round-banner-tag');
const roundBannerTitle = qs<HTMLDivElement>('#round-banner-title');
const roundBannerSub = qs<HTMLDivElement>('#round-banner-sub');

const eventToast = qs<HTMLDivElement>('#event-toast');

const powerHud = qs<HTMLDivElement>('#power-hud');
const powerStyleTag = qs<HTMLSpanElement>('#power-style-tag');
const powerPercent = qs<HTMLSpanElement>('#power-percent');
const powerFill = qs<HTMLDivElement>('#power-fill');
const powerHint = qs<HTMLDivElement>('#power-hint');

const styleButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.style-btn'));

// Setup elements
const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#mode-selector .seg-btn'));
const difficultyWrap = qs<HTMLDivElement>('#difficulty-wrap');
const diffButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#diff-selector .diff-btn'));
const onlinePanel = qs<HTMLDivElement>('#online-panel');
const onlineFairBanner = qs<HTMLElement>('#online-fair-banner');
const onlineStatusDot = qs<HTMLSpanElement>('#online-status-dot');
const onlineStatusText = qs<HTMLSpanElement>('#online-status-text');
const onlineCountBadge = qs<HTMLSpanElement>('#online-count-badge');
const wakeHintEl = qs<HTMLDivElement>('#wake-hint');
const btnOpenRanking = qs<HTMLButtonElement>('#btn-open-ranking');
const rankingMiniList = qs<HTMLDivElement>('#ranking-mini-list');
const inputNickname = qs<HTMLInputElement>('#input-nickname');
const nickStatusMsg = qs<HTMLDivElement>('#nick-status-msg');

const rankingModal = qs<HTMLDivElement>('#ranking-modal');
const rankingFullList = qs<HTMLDivElement>('#ranking-full-list');
const btnCloseRanking = qs<HTMLButtonElement>('#btn-close-ranking');

const eraserSection = qs<HTMLElement>('#eraser-section');
const pickerTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('#picker-tabs .picker-tab'));
const eraserGrid = qs<HTMLDivElement>('#eraser-grid');

const offlineObstacleRow = qs<HTMLDivElement>('#offline-obstacle-row');
const onlineObstacleRow = qs<HTMLDivElement>('#online-obstacle-row');
const btnObstacles = qs<HTMLButtonElement>('#btn-obstacles');
const obstacleStateText = qs<HTMLSpanElement>('#obstacle-state-text');
const obsPrefButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#obs-pref-selector .obs-pref-btn'));

const btnStartGame = qs<HTMLButtonElement>('#btn-start-game');
const onlineFooterActions = qs<HTMLDivElement>('#online-footer-actions');
const btnQuickMatch = qs<HTMLButtonElement>('#btn-quick-match');
const roomWaitingBox = qs<HTMLDivElement>('#room-waiting-box');
const createdRoomCodeEl = qs<HTMLElement>('#created-room-code');
const btnCopyInvite = qs<HTMLButtonElement>('#btn-copy-invite');
const btnCancelRoom = qs<HTMLButtonElement>('#btn-cancel-room');
const roomControlsRow = qs<HTMLDivElement>('#room-controls-row');
const btnCreateRoom = qs<HTMLButtonElement>('#btn-create-room');
const inputRoomCode = qs<HTMLInputElement>('#input-room-code');
const btnJoinRoom = qs<HTMLButtonElement>('#btn-join-room');
const onlineErrorMsg = qs<HTMLDivElement>('#online-error-msg');

// RPS modal elements
const rpsSubtitle = qs<HTMLParagraphElement>('#rps-subtitle');
const rpsTimerWrap = qs<HTMLDivElement>('#rps-timer-wrap');
const rpsTimerFill = qs<HTMLDivElement>('#rps-timer-fill');
const rpsP1Name = qs<HTMLSpanElement>('#rps-p1-name');
const rpsP2Name = qs<HTMLSpanElement>('#rps-p2-name');
const rpsP1Hand = qs<HTMLDivElement>('#rps-p1-hand');
const rpsP2Hand = qs<HTMLDivElement>('#rps-p2-hand');
const rpsP1State = qs<HTMLSpanElement>('#rps-p1-state');
const rpsP2State = qs<HTMLSpanElement>('#rps-p2-state');
const rpsBanner = qs<HTMLDivElement>('#rps-banner');
const rpsChoiceBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#rps-choices .rps-btn'));
const btnRpsRandom = qs<HTMLButtonElement>('#btn-rps-random');

// Result modal elements
const resultBadge = qs<HTMLDivElement>('#result-badge');
const resultTitle = qs<HTMLHeadingElement>('#result-title');
const resultDesc = qs<HTMLParagraphElement>('#result-desc');
const rsP1Name = qs<HTMLSpanElement>('#rs-p1-name');
const rsP2Name = qs<HTMLSpanElement>('#rs-p2-name');
const rsP1Score = qs<HTMLElement>('#rs-p1-score');
const rsP2Score = qs<HTMLElement>('#rs-p2-score');
const rematchNotice = qs<HTMLDivElement>('#rematch-notice');
const btnRematch = qs<HTMLButtonElement>('#btn-rematch');
const btnNextOnline = qs<HTMLButtonElement>('#btn-next-online');
const btnResultRanking = qs<HTMLButtonElement>('#btn-result-ranking');
const btnBackSetup = qs<HTMLButtonElement>('#btn-back-setup');

// ============================================================
// State
// ============================================================

const draftConfig: MatchConfig = {
  mode: 'online',
  difficulty: 'normal',
  erasers: ['aing', 'jumbo'],
  obstacles: true,
  deskTheme: 'classic_wood',
};

// Supports 'random' eraser selection independently for 1P and 2P/AI!
const draftEraserPicks: [EraserPick, EraserPick] = ['aing', 'jumbo'];

let onlineObstaclePref: ObstaclePref = 'any';
let activePickerSlot: PlayerIndex = 0;
let toastTimer: number | null = null;
let resultModalTimer: number | null = null;
let emoteTimer: number | null = null;
let lastEmoteSentAt = 0;

let isSearchingQueue = false;
let waitingRoomCode: string | null = null;
let currentOnlineMatch: OnlineMatchFound | null = null;
let rematchRequestedByMe = false;

// Online 15s shot clock + Render cold-start wake-up hint timers
let shotClockInterval: number | null = null;
let shotClockLastUrgentSec = -1;
let wakeHintTimer: number | null = null;
let roundBreakTimer: number | null = null;

function cancelRoundBreak(): void {
  if (roundBreakTimer !== null) {
    window.clearTimeout(roundBreakTimer);
    roundBreakTimer = null;
  }
  roundBanner.classList.add('hidden');
}

let rpsLocked = false;
let local2pStep: 0 | 1 = 0;
let local2pP1Pick: RpsChoice | null = null;
let rpsStepTimer: number | null = null;
let rpsCountdownInterval: number | null = null;

// Persistent browser token so players keep ownership of their ranked nickname across refreshes
let playerToken = '';
try {
  const savedTok = localStorage.getItem('eraser_player_token');
  if (savedTok && savedTok.length >= 8) {
    playerToken = savedTok;
  } else {
    playerToken = `pt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('eraser_player_token', playerToken);
  }
} catch {
  playerToken = `pt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

let nicknameValid = true;
let nickCheckTimer: number | null = null;
let latestLeaderboard: LeaderboardEntry[] = [];

try {
  const savedNick = localStorage.getItem('eraser_nick');
  inputNickname.value =
    savedNick || RANDOM_NICKNAMES[Math.floor(Math.random() * RANDOM_NICKNAMES.length)];
} catch {
  inputNickname.value = RANDOM_NICKNAMES[0];
}

function getRawNickname(): string {
  return inputNickname.value.replace(/[\r\n\t<>]/g, '').trim().slice(0, 12);
}

function getNickname(): string {
  return getRawNickname() || '교실도전자';
}

function setNickStatusUI(kind: 'hidden' | 'ok' | 'error' | 'info', text = ''): void {
  if (kind === 'hidden') {
    nickStatusMsg.classList.add('hidden');
    nickStatusMsg.textContent = '';
    inputNickname.classList.remove('invalid');
    return;
  }
  nickStatusMsg.textContent = text;
  nickStatusMsg.className = `nick-status-msg ${kind}`;
  inputNickname.classList.toggle('invalid', kind === 'error');
}

function requestNicknameValidation(autoResolve = false): void {
  const raw = getRawNickname();
  if (!raw) {
    nicknameValid = false;
    setNickStatusUI('error', '❌ 닉네임을 1자 이상 입력해 주세요.');
    return;
  }
  if (net.getState() === 'connected') {
    net.setNickname(raw, playerToken, autoResolve);
  }
}

inputNickname.addEventListener('input', () => {
  const raw = getRawNickname();
  if (!raw) {
    nicknameValid = false;
    setNickStatusUI('error', '❌ 닉네임을 1자 이상 입력해 주세요.');
    return;
  }
  showOnlineError(null);
  if (nickCheckTimer !== null) window.clearTimeout(nickCheckTimer);
  nickCheckTimer = window.setTimeout(() => {
    nickCheckTimer = null;
    requestNicknameValidation(false);
  }, 320);
});

inputNickname.addEventListener('change', () => {
  const raw = getRawNickname();
  if (raw) {
    try {
      localStorage.setItem('eraser_nick', raw);
    } catch {
      // Ignore
    }
    requestNicknameValidation(false);
  }
});

function normalizeClientNick(name: string): string {
  return name.trim().replace(/\s+/g, '').toLowerCase();
}

function getRankMedal(idx: number): string {
  if (idx === 0) return '🥇';
  if (idx === 1) return '🥈';
  if (idx === 2) return '🥉';
  return `${idx + 1}`;
}

function renderLeaderboards(entries: LeaderboardEntry[]): void {
  latestLeaderboard = entries;
  const myKey = normalizeClientNick(getRawNickname());

  // 1. Mini TOP 3 Preview inside Online Panel
  rankingMiniList.innerHTML = '';
  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ranking-empty-mini';
    empty.textContent = '아직 연승 기록이 없어요 — 첫 교실 패왕에 도전하세요!';
    rankingMiniList.appendChild(empty);
  } else {
    const top3 = entries.slice(0, 3);
    top3.forEach((entry, idx) => {
      const row = document.createElement('div');
      row.className = 'ranking-mini-row';
      if (myKey && normalizeClientNick(entry.name) === myKey) {
        row.classList.add('is-me');
      }

      const left = document.createElement('div');
      left.className = 'ranking-mini-left';

      const medal = document.createElement('span');
      medal.className = 'ranking-medal';
      medal.textContent = getRankMedal(idx);
      left.appendChild(medal);

      if (entry.online) {
        const dot = document.createElement('span');
        dot.className = 'online-mini-dot';
        dot.title = '현재 접속 중';
        left.appendChild(dot);
      }

      const nick = document.createElement('span');
      nick.className = 'ranking-nick';
      nick.textContent = entry.name;
      left.appendChild(nick);

      const chip = document.createElement('span');
      if (entry.currentStreak > 0) {
        chip.className = 'streak-chip live';
        chip.textContent = `🔥 ${entry.currentStreak}연승 중`;
      } else {
        chip.className = 'streak-chip record';
        chip.textContent = `최고 ${entry.bestStreak}연승`;
      }

      row.appendChild(left);
      row.appendChild(chip);
      rankingMiniList.appendChild(row);
    });
  }

  // 2. Full TOP 10 Modal List
  rankingFullList.innerHTML = '';
  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ranking-empty-full';
    empty.innerHTML =
      '아직 연승 기록이 없습니다.<br />지금 매칭해서 초대 교실 패왕이 되어보세요!';
    rankingFullList.appendChild(empty);
    return;
  }

  entries.forEach((entry, idx) => {
    const isMe = Boolean(myKey && normalizeClientNick(entry.name) === myKey);
    const row = document.createElement('div');
    row.className = `ranking-row${idx < 3 ? ` rank-${idx + 1}` : ''}${isMe ? ' is-me' : ''}`;

    const left = document.createElement('div');
    left.className = 'ranking-row-left';

    const pos = document.createElement('span');
    pos.className = 'ranking-pos';
    pos.textContent = getRankMedal(idx);
    left.appendChild(pos);

    const userInfo = document.createElement('div');
    userInfo.className = 'ranking-user-info';

    const nameLine = document.createElement('div');
    nameLine.className = 'ranking-user-name-line';

    if (entry.online) {
      const dot = document.createElement('span');
      dot.className = 'online-mini-dot';
      dot.title = '현재 접속 중';
      nameLine.appendChild(dot);
    }

    const nameEl = document.createElement('span');
    nameEl.className = 'ranking-user-name';
    nameEl.textContent = entry.name;
    nameLine.appendChild(nameEl);

    if (isMe) {
      const meTag = document.createElement('span');
      meTag.className = 'ranking-me-tag';
      meTag.textContent = '나';
      nameLine.appendChild(meTag);
    }

    const sub = document.createElement('div');
    sub.className = 'ranking-sub-meta';
    sub.textContent = `최고 ${entry.bestStreak}연승 · 총 ${entry.wins}승${
      entry.online ? ' · 접속중' : ''
    }`;

    userInfo.appendChild(nameLine);
    userInfo.appendChild(sub);
    left.appendChild(userInfo);

    const right = document.createElement('div');
    right.className = 'ranking-row-right';

    const chip = document.createElement('span');
    if (entry.currentStreak > 0) {
      chip.className = 'streak-chip live';
      chip.textContent = `🔥 ${entry.currentStreak}연승 중`;
    } else {
      chip.className = 'streak-chip record';
      chip.textContent = `최고 ${entry.bestStreak}연승`;
    }
    right.appendChild(chip);

    row.appendChild(left);
    row.appendChild(right);
    rankingFullList.appendChild(row);
  });
}

function cancelPendingResultModal(): void {
  if (resultModalTimer !== null) {
    window.clearTimeout(resultModalTimer);
    resultModalTimer = null;
  }
}

function clearRpsTimers(): void {
  if (rpsStepTimer !== null) {
    window.clearTimeout(rpsStepTimer);
    rpsStepTimer = null;
  }
  if (rpsCountdownInterval !== null) {
    window.clearInterval(rpsCountdownInterval);
    rpsCountdownInterval = null;
  }
}

function stopShotClockUI(): void {
  if (shotClockInterval !== null) {
    window.clearInterval(shotClockInterval);
    shotClockInterval = null;
  }
  shotClockLastUrgentSec = -1;
  shotClockEl.classList.add('hidden');
  shotClockEl.classList.remove('urgent');
}

function startShotClockUI(durationMs: number): void {
  stopShotClockUI();
  const deadline = performance.now() + durationMs;
  shotClockEl.classList.remove('hidden');

  const tick = () => {
    const remainSec = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    shotClockEl.textContent = `⏱️ ${remainSec}초`;
    const urgent = remainSec <= 5 && remainSec > 0;
    shotClockEl.classList.toggle('urgent', urgent);
    if (urgent && remainSec !== shotClockLastUrgentSec) {
      shotClockLastUrgentSec = remainSec;
      engine.audio.playStackTick((6 - remainSec) / 5);
    }
    if (remainSec <= 0) {
      stopShotClockUI();
    }
  };

  tick();
  shotClockInterval = window.setInterval(tick, 180);
}

function getPlayerDisplayName(idx: PlayerIndex, cfg: MatchConfig, includeStreak = false): string {
  if (cfg.mode === 'online' && cfg.playerNames) {
    const myRole = engine.getOnlineRole();
    const base = cfg.playerNames[idx];
    const streak = cfg.playerStreaks?.[idx] ?? 0;
    const streakTag = includeStreak && streak >= 2 ? ` 🔥${streak}연승` : '';
    return `${myRole === idx ? `${base}(나)` : base}${streakTag}`;
  }
  if (idx === 0) return '1P';
  if (cfg.mode === 'local') return '2P';
  return cfg.difficulty === 'easy'
    ? 'AI(쉬움)'
    : cfg.difficulty === 'boss'
    ? '반장 AI'
    : 'AI(보통)';
}

function showToast(message: string, accent: 'neutral' | 'warn' | 'win' = 'neutral'): void {
  eventToast.textContent = message;
  eventToast.className = `event-toast ${accent}`;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    eventToast.classList.add('hidden');
  }, 1700);
}

function showEmoteBubble(senderName: string, text: string): void {
  emoteBubble.textContent = `💬 ${senderName}: ${text}`;
  emoteBubble.classList.remove('hidden');
  engine.audio.playEmotePop();
  if (emoteTimer !== null) window.clearTimeout(emoteTimer);
  emoteTimer = window.setTimeout(() => {
    emoteBubble.classList.add('hidden');
  }, 2100);
}

function showOnlineError(msg: string | null): void {
  if (!msg) {
    onlineErrorMsg.classList.add('hidden');
    onlineErrorMsg.textContent = '';
  } else {
    onlineErrorMsg.textContent = msg;
    onlineErrorMsg.classList.remove('hidden');
  }
}

function syncStyleButtons(style: StrikeStyle): void {
  for (const btn of styleButtons) {
    const active = btn.dataset.style === style;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  }
}

function updateHudMeta(config: MatchConfig, scores: [number, number]): void {
  p1Label.textContent = getPlayerDisplayName(0, config, true);
  p2Label.textContent = getPlayerDisplayName(1, config, true);
  p1EraserName.textContent = ERASER_SPECS[config.erasers[0]].shortName;
  p2EraserName.textContent = ERASER_SPECS[config.erasers[1]].shortName;
  p1ScoreEl.textContent = String(scores[0]);
  p2ScoreEl.textContent = String(scores[1]);
  emoteBar.classList.toggle('hidden', config.mode !== 'online');
}

function updateTurnUI(player: PlayerIndex, phase: TurnPhase): void {
  const cfg = engine.getConfig();
  p1Card.classList.toggle(
    'active',
    player === 0 && phase !== 'IDLE' && phase !== 'RPS' && phase !== 'ROUND_BREAK'
  );
  p2Card.classList.toggle(
    'active',
    player === 1 && phase !== 'IDLE' && phase !== 'RPS' && phase !== 'ROUND_BREAK'
  );

  if (
    phase === 'MOVING' ||
    phase === 'GAME_OVER' ||
    phase === 'IDLE' ||
    phase === 'RPS' ||
    phase === 'ROUND_BREAK'
  ) {
    stopShotClockUI();
  }

  const who = getPlayerDisplayName(player, cfg);
  const rNum = engine.getRoundNumber();
  const rTag = rNum >= 3 ? '최종 3R' : `${rNum}R`;

  if (phase === 'RPS') {
    turnTextEl.textContent = '3판 2선승 · 선공';
    turnSubEl.textContent = '가위·바위·보!';
  } else if (phase === 'ROUND_BREAK') {
    turnTextEl.textContent = `${rTag} 종료!`;
    turnSubEl.textContent = '다음 라운드 준비 중…';
  } else if (phase === 'AIMING') {
    turnTextEl.textContent = `${rTag} · ${who}`;
    turnSubEl.textContent = '화면을 뒤로 당겨 발사!';
  } else if (phase === 'AI_THINKING') {
    turnTextEl.textContent = `${rTag} · ${who}`;
    turnSubEl.textContent = '어디를 노릴까?';
  } else if (phase === 'REMOTE_WAIT') {
    turnTextEl.textContent = `${rTag} · ${who}`;
    turnSubEl.textContent = '상대가 각도 재는 중…';
  } else if (phase === 'MOVING') {
    turnTextEl.textContent = `${rTag} · ${who} 발사!`;
    turnSubEl.textContent = '지우개 움직이는 중…';
  } else if (phase === 'GAME_OVER') {
    turnTextEl.textContent = '경기 종료!';
    turnSubEl.textContent = '딩동댕동~';
  }
}

function updateAimHud(aim: AimState): void {
  if (!aim.active) {
    powerHud.classList.add('hidden');
    return;
  }

  powerHud.classList.remove('hidden');
  const styleLabel =
    aim.style === 'push'
      ? '💥 밀치기'
      : aim.style === 'jump'
      ? '🦘 점프 치기'
      : '🌀 모서리 스핀';
  powerStyleTag.textContent = styleLabel;

  if (aim.cancelled) {
    powerHud.classList.remove('overdrive');
    powerPercent.textContent = '취소';
    powerFill.style.width = '0%';
    powerHint.textContent = '더 뒤로 당기면 발사 / 지금 놓으면 취소';
  } else {
    const pct = Math.round(aim.power * 100);
    powerHud.classList.toggle('overdrive', aim.overdrive);
    powerPercent.textContent = aim.overdrive ? `⚡ ${pct}%` : `${pct}%`;
    powerFill.style.width = `${pct}%`;
    powerHint.textContent = aim.overdrive
      ? '🔥 풀파워 손떨림 존! 각도 타이밍을 맞춰 떼세요!'
      : '손을 떼면 발사! (85% 이상 풀파워 시 손떨림 주의)';
  }
}

function updateStackUI(status: StackStatus): void {
  if (!status.active || status.topPlayer === null) {
    stackOverlay.classList.add('hidden');
    return;
  }

  stackOverlay.classList.remove('hidden');
  const cfg = engine.getConfig();
  const who = getPlayerDisplayName(status.topPlayer, cfg);
  const pct = Math.min(100, (status.elapsed / status.required) * 100);

  stackTitle.textContent = `🔥 ${who} 올라타기! 따먹기 판정 중`;
  stackBarFill.style.width = `${pct.toFixed(1)}%`;
  stackTimerText.textContent = `${status.elapsed.toFixed(1)} / ${status.required.toFixed(1)}초`;
}

function showBo3RoundBanner(params: {
  winner: PlayerIndex | null;
  reason: RoundResult['reason'];
  scores: [number, number];
  completedRound: number;
  nextRoundNumber: number;
  nextFirstPlayer: PlayerIndex;
  extraNote?: string;
}): void {
  const cfg = engine.getConfig();
  updateHudMeta(cfg, params.scores);

  const isMatchPoint = params.scores[0] === 1 && params.scores[1] === 1;
  roundBannerTag.textContent = isMatchPoint
    ? '⚡ 1 : 1 매치포인트!!'
    : `ROUND ${params.completedRound} 종료 · 3판 2선승제`;

  const reasonStr =
    params.reason === 'stack'
      ? '🔥 따먹기 승!'
      : params.reason === 'self_ringout'
      ? '😱 자폭 장외 승!'
      : params.reason === 'double_ringout'
      ? '🤝 동시 장외 무승부!'
      : '💥 장외 승!';

  if (params.winner === null) {
    roundBannerTitle.textContent = `${reasonStr} (${params.scores[0]} : ${params.scores[1]})`;
  } else {
    const winName = getPlayerDisplayName(params.winner, cfg);
    roundBannerTitle.textContent = `${winName} ${reasonStr} (${params.scores[0]} : ${params.scores[1]})`;
  }

  const nextStarterName = getPlayerDisplayName(params.nextFirstPlayer, cfg);
  const nextLabel = isMatchPoint ? '최종 3라운드' : `${params.nextRoundNumber}라운드`;
  roundBannerSub.textContent = params.extraNote
    ? `잠시 후 ${nextLabel} (${nextStarterName} 선공) · ${params.extraNote}`
    : `잠시 후 ${nextLabel} 시작! (${nextStarterName} 선공)`;

  roundBanner.classList.remove('hidden');
}

function handleOfflineRoundOver(res: RoundResult): void {
  cancelRoundBreak();
  showBo3RoundBanner({
    winner: res.winner,
    reason: res.reason,
    scores: res.scores,
    completedRound: res.completedRound,
    nextRoundNumber: res.nextRoundNumber,
    nextFirstPlayer: res.nextFirstPlayer,
  });

  roundBreakTimer = window.setTimeout(() => {
    roundBreakTimer = null;
    roundBanner.classList.add('hidden');
    const cfg = engine.getConfig();
    cfg.deskTheme = pickRandomDeskTheme(cfg.deskTheme);
    cfg.erasers = [
      resolveEraserPick(draftEraserPicks[0]),
      resolveEraserPick(draftEraserPicks[1]),
    ];
    engine.startNextBo3Round(cfg, res.nextFirstPlayer, res.nextRoundNumber, res.scores);
    updateHudMeta(cfg, res.scores);
  }, 2200);
}

function showResultModal(result: MatchResult): void {
  cancelRoundBreak();
  stopShotClockUI();
  const cfg = engine.getConfig();
  updateHudMeta(cfg, result.scores);

  rsP1Name.textContent = getPlayerDisplayName(0, cfg, true);
  rsP2Name.textContent = getPlayerDisplayName(1, cfg, true);
  rsP1Score.textContent = String(result.scores[0]);
  rsP2Score.textContent = String(result.scores[1]);

  rematchRequestedByMe = false;
  rematchNotice.classList.add('hidden');

  const isOnline = cfg.mode === 'online';
  btnNextOnline.classList.toggle('hidden', !isOnline);
  btnResultRanking.classList.toggle('hidden', !isOnline);
  btnRematch.disabled = false;

  if (result.reason === 'opponent_left') {
    btnRematch.classList.add('hidden');
  } else {
    btnRematch.classList.remove('hidden');
    btnRematch.textContent = isOnline
      ? '🔄 3판 2선승 재대결 신청!'
      : '🔄 3판 2선승 한 판 더! (가위바위보)';
  }

  if (result.winner === null) {
    resultBadge.textContent = '🤝 무승부!';
    resultTitle.textContent = '팽팽한 승부!';
    resultDesc.textContent = '바로 한 판 더 승부를 가려보세요!';
  } else {
    const winnerName = getPlayerDisplayName(result.winner, cfg);
    const myRole = engine.getOnlineRole();
    if (isOnline && myRole !== null) {
      resultTitle.textContent =
        result.winner === myRole ? '🏆 3판 2선승 최종 승리!' : `😢 ${winnerName} 최종 승리`;
    } else {
      resultTitle.textContent = `🏆 ${winnerName} 최종 승리!`;
    }

    if (result.reason === 'opponent_left') {
      resultBadge.textContent = '🏃 상대 퇴장 부전승!';
      resultDesc.textContent = '상대방이 교실 밖으로 도망쳤습니다. 깔끔한 부전승!';
    } else if (result.reason === 'afk_forfeit') {
      resultBadge.textContent = '⏰ 2회 연속 잠수 기권승!';
      resultDesc.textContent = '15초 제한 시간을 연속 2회 초과해 자동 기권 처리되었습니다!';
    } else if (result.reason === 'stack') {
      resultBadge.textContent = '🔥 올라타기 승 (따먹기 피니시!)';
      resultDesc.textContent = `${winnerName} 지우개가 상대 위에서 1.5초를 버텨 3판 2선승 최종 승리를 확정했습니다!`;
    } else if (result.reason === 'self_ringout') {
      resultBadge.textContent = '😱 상대 자폭 장외 피니시!';
      resultDesc.textContent = `상대 지우개의 실수로 ${winnerName}이(가) 2승을 먼저 달성했습니다!`;
    } else {
      resultBadge.textContent = '💥 장외 KO 피니시!';
      resultDesc.textContent = `${winnerName} 지우개가 상대를 책상 밖으로 날려버리며 3판 2선승 최종 우승!`;
    }
  }

  cancelPendingResultModal();
  resultModalTimer = window.setTimeout(() => {
    resultModalTimer = null;
    resultModal.classList.remove('hidden');
  }, 620);
}

// ============================================================
// Rock-Paper-Scissors Flow
// ============================================================

function openRpsModal(timeoutMs?: number, onlineBannerNote?: string): void {
  clearRpsTimers();
  const cfg = engine.getConfig();
  rpsLocked = false;
  local2pStep = 0;
  local2pP1Pick = null;

  rpsP1Name.textContent = getPlayerDisplayName(0, cfg);
  rpsP2Name.textContent = getPlayerDisplayName(1, cfg);
  rpsP1Hand.textContent = '✊';
  rpsP2Hand.textContent = '✊';
  rpsP1Hand.classList.add('shaking');
  rpsP2Hand.classList.add('shaking');
  rpsBanner.classList.add('hidden');
  rpsBanner.className = 'rps-banner hidden';

  rpsChoiceBtns.forEach((b) => {
    b.disabled = false;
    b.classList.remove('picked');
  });

  if (cfg.mode === 'local') {
    rpsSubtitle.textContent = '1P부터 몰래 패를 골라주세요! (또는 아래 랜덤 뽑기)';
    rpsP1State.textContent = '1P 선택 차례!';
    rpsP2State.textContent = '잠시 눈 감기';
    btnRpsRandom.classList.remove('hidden');
    rpsTimerWrap.classList.add('hidden');
  } else if (cfg.mode === 'online') {
    const myRole = engine.getOnlineRole();
    const mirrorName = ERASER_SPECS[cfg.erasers[0]].shortName;
    const deskName = DESK_THEMES[cfg.deskTheme].shortName;
    rpsSubtitle.textContent =
      onlineBannerNote ??
      `🎲 동일 지우개 [${mirrorName}] · [${deskName}] · 장애물 ${cfg.obstacles ? 'ON' : 'OFF'}`;
    rpsP1State.textContent = myRole === 0 ? '내 선택 대기' : '상대 고르는 중…';
    rpsP2State.textContent = myRole === 1 ? '내 선택 대기' : '상대 고르는 중…';
    btnRpsRandom.classList.add('hidden');
    startRpsCountdownBar(timeoutMs ?? 10000);
  } else {
    rpsSubtitle.textContent = '이기는 쪽이 먼저 지우개를 튕깁니다!';
    rpsP1State.textContent = '패를 골라주세요';
    rpsP2State.textContent = 'AI 준비 완료';
    btnRpsRandom.classList.add('hidden');
    rpsTimerWrap.classList.add('hidden');
  }

  rpsModal.classList.remove('hidden');
}

function startRpsCountdownBar(durationMs: number): void {
  rpsTimerWrap.classList.remove('hidden');
  rpsTimerFill.style.width = '100%';
  const startedAt = performance.now();
  rpsCountdownInterval = window.setInterval(() => {
    const remain = Math.max(0, 1 - (performance.now() - startedAt) / durationMs);
    rpsTimerFill.style.width = `${(remain * 100).toFixed(1)}%`;
    if (remain <= 0 && rpsCountdownInterval !== null) {
      window.clearInterval(rpsCountdownInterval);
      rpsCountdownInterval = null;
    }
  }, 80);
}

function revealRpsOutcome(choices: [RpsChoice, RpsChoice], winner: PlayerIndex | null): void {
  clearRpsTimers();
  rpsLocked = true;
  rpsChoiceBtns.forEach((b) => (b.disabled = true));
  rpsTimerWrap.classList.add('hidden');

  rpsP1Hand.classList.remove('shaking');
  rpsP2Hand.classList.remove('shaking');
  rpsP1Hand.textContent = RPS_EMOJI[choices[0]];
  rpsP2Hand.textContent = RPS_EMOJI[choices[1]];
  rpsP1State.textContent = RPS_LABEL[choices[0]];
  rpsP2State.textContent = RPS_LABEL[choices[1]];

  const cfg = engine.getConfig();
  rpsBanner.classList.remove('hidden');

  if (winner === null) {
    rpsBanner.className = 'rps-banner';
    rpsBanner.textContent = '🤝 비겼다! 한 번 더 가위바위보!';
    engine.audio.playRpsResult('draw');

    if (cfg.mode !== 'online') {
      rpsStepTimer = window.setTimeout(() => {
        openRpsModal();
      }, 1250);
    }
    return;
  }

  const winnerName = getPlayerDisplayName(winner, cfg);
  const myRole = cfg.mode === 'online' ? engine.getOnlineRole() : 0;
  const iWon = cfg.mode === 'local' ? true : winner === myRole;

  rpsBanner.className = `rps-banner ${iWon ? 'win' : 'lose'}`;
  rpsBanner.textContent = `🎉 ${winnerName} 승리! 먼저 튕깁니다!`;
  engine.audio.playRpsResult(iWon ? 'win' : 'lose');

  rpsStepTimer = window.setTimeout(() => {
    rpsModal.classList.add('hidden');
    engine.beginMatchAfterRps(winner);
  }, 1250);
}

function randomRpsChoice(): RpsChoice {
  const arr: RpsChoice[] = ['scissors', 'rock', 'paper'];
  return arr[Math.floor(Math.random() * arr.length)];
}

rpsChoiceBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (rpsLocked) return;
    const choice = btn.dataset.rps as RpsChoice;
    if (!choice) return;
    engine.audio.unlock();
    engine.audio.playUiClick();

    const cfg = engine.getConfig();

    if (cfg.mode === 'online') {
      rpsLocked = true;
      rpsChoiceBtns.forEach((b) => {
        b.disabled = true;
        b.classList.toggle('picked', b === btn);
      });
      const myRole = engine.getOnlineRole();
      if (myRole === 0) rpsP1State.textContent = `${RPS_LABEL[choice]} 선택 완료!`;
      else rpsP2State.textContent = `${RPS_LABEL[choice]} 선택 완료!`;
      rpsSubtitle.textContent = '상대방의 선택을 기다리는 중…';
      net.sendRpsPick(choice);
      return;
    }

    if (cfg.mode === 'ai') {
      rpsLocked = true;
      rpsChoiceBtns.forEach((b) => {
        b.disabled = true;
        b.classList.toggle('picked', b === btn);
      });
      rpsP1State.textContent = `${RPS_LABEL[choice]} 선택!`;
      rpsStepTimer = window.setTimeout(() => {
        const aiPick = randomRpsChoice();
        revealRpsOutcome([choice, aiPick], resolveRpsWinner(choice, aiPick));
      }, 420);
      return;
    }

    if (local2pStep === 0) {
      local2pP1Pick = choice;
      local2pStep = 1;
      rpsP1State.textContent = '비밀 선택 완료 ✔';
      rpsP2State.textContent = '2P 선택 차례!';
      rpsSubtitle.textContent = '이제 2P가 패를 골라주세요!';
    } else if (local2pP1Pick) {
      rpsLocked = true;
      const p1Pick = local2pP1Pick;
      revealRpsOutcome([p1Pick, choice], resolveRpsWinner(p1Pick, choice));
    }
  });
});

btnRpsRandom.addEventListener('click', () => {
  if (rpsLocked) return;
  engine.audio.unlock();
  engine.audio.playUiClick();
  const c0 = randomRpsChoice();
  const c1 = randomRpsChoice();
  revealRpsOutcome([c0, c1], resolveRpsWinner(c0, c1));
});

// ============================================================
// Online Client & Game Engine Wiring
// ============================================================

let pendingRpsNote: string | undefined;

const net = new OnlineClient({
  onConnectionChange: (state: ConnectionState) => {
    onlineStatusDot.className = `status-dot ${state}`;
    if (wakeHintTimer !== null) {
      window.clearTimeout(wakeHintTimer);
      wakeHintTimer = null;
    }

    if (state === 'connected') {
      onlineStatusText.textContent = '온라인 교실 서버 연결됨';
      wakeHintEl.classList.add('hidden');
      showOnlineError(null);
      // Immediately claim unique nickname on connect (auto-resolving default collisions)
      requestNicknameValidation(true);
    } else if (state === 'connecting') {
      onlineStatusText.textContent = '교실 서버 연결 중…';
      // Show helpful cold-start wake-up guide if connecting takes > 1.8s (Render free tier sleep)
      wakeHintTimer = window.setTimeout(() => {
        wakeHintEl.classList.remove('hidden');
      }, 1800);
    } else {
      onlineStatusText.textContent = '서버 연결 대기 중 (AI·로컬 대전은 바로 가능!)';
      wakeHintEl.classList.remove('hidden');
      setSearchingUI(false);
      setRoomWaitingUI(null);
    }
  },

  onStats: (stats: OnlineServerStats) => {
    onlineCountBadge.textContent =
      stats.waiting > 0
        ? `접속 ${stats.online}명 · 대기 ${stats.waiting}명`
        : `접속 ${stats.online}명`;

    renderLeaderboards(stats.leaderboard);
  },

  onNickStatus: (status: NickStatusResult) => {
    nicknameValid = status.ok;
    if (status.ok) {
      if (status.autoRenamed && status.nickname) {
        inputNickname.value = status.nickname;
        try {
          localStorage.setItem('eraser_nick', status.nickname);
        } catch {
          // Ignore
        }
        setNickStatusUI('info', `ℹ️ ${status.message}`);
      } else {
        setNickStatusUI('ok', `✔ ${status.message}`);
      }
      renderLeaderboards(latestLeaderboard);
    } else {
      setNickStatusUI('error', `❌ ${status.message}`);
    }
  },

  onQueueJoined: () => {
    showOnlineError(null);
    setSearchingUI(true);
  },

  onQueueLeft: () => {
    setSearchingUI(false);
  },

  onRoomCreated: (code: string) => {
    showOnlineError(null);
    setSearchingUI(false);
    setRoomWaitingUI(code);
  },

  onRoomError: (message: string) => {
    showOnlineError(message);
  },

  onMatchFound: (info: OnlineMatchFound) => {
    currentOnlineMatch = info;
    setSearchingUI(false);
    setRoomWaitingUI(null);
    showOnlineError(null);
    cancelPendingResultModal();

    engine.audio.playMatchFound();

    const onlineCfg: MatchConfig = {
      mode: 'online',
      difficulty: 'normal',
      erasers: [info.mirrorEraser, info.mirrorEraser],
      obstacles: info.obstacles,
      deskTheme: info.deskTheme,
      playerNames: [info.players[0].name, info.players[1].name],
      playerStreaks: [info.players[0].streak ?? 0, info.players[1].streak ?? 0],
      layoutIndex: info.layoutIndex,
    };

    const mirrorName = ERASER_SPECS[info.mirrorEraser].shortName;
    const deskName = DESK_THEMES[info.deskTheme].shortName;
    pendingRpsNote =
      info.obstacleReason === 'coinflip'
        ? `⚖️ 선호가 달라 50:50 추첨 → 장애물 ${info.obstacles ? 'ON' : 'OFF'}! · [${mirrorName} 미러전]`
        : `🎲 랜덤 미러전 [${mirrorName}] · [${deskName}] · 장애물 ${info.obstacles ? 'ON' : 'OFF'}`;

    setupModal.classList.add('hidden');
    resultModal.classList.add('hidden');
    hudEl.classList.remove('hidden');

    engine.prepareRoundForRps(onlineCfg, {
      onlineRole: info.role,
      syncedScores: info.scores,
    });
    updateHudMeta(onlineCfg, info.scores);
  },

  onRpsStart: (timeoutMs: number) => {
    openRpsModal(timeoutMs, pendingRpsNote);
    pendingRpsNote = undefined;
  },

  onRpsOpponentReady: () => {
    const myRole = engine.getOnlineRole();
    if (myRole === 0) rpsP2State.textContent = '상대 선택 완료 ✔';
    else rpsP1State.textContent = '상대 선택 완료 ✔';
  },

  onRpsResult: (choices, winner) => {
    revealRpsOutcome(choices, winner);
  },

  onTurnClock: (_player, durationMs) => {
    startShotClockUI(durationMs);
  },

  onTurnTimeout: (timedOutPlayer, nextPlayer) => {
    stopShotClockUI();
    const cfg = engine.getConfig();
    const who = getPlayerDisplayName(timedOutPlayer, cfg);
    showToast(`⏰ ${who} 시간 초과! 턴 넘어감 (2회 잠수 시 기권)`, 'warn');
    engine.applyServerTurnTimeout(nextPlayer);
  },

  onRemoteShot: (shot) => {
    stopShotClockUI();
    engine.applyRemoteShot(shot.player, shot.dirX, shot.dirZ, shot.power, shot.style);
  },

  onStateSync: (packet) => {
    engine.applyRemoteState(packet);
  },

  onFxSync: (packet) => {
    engine.applyRemoteFx(packet);
  },

  onRoundAdvance: (data: OnlineRoundAdvance) => {
    cancelRoundBreak();
    stopShotClockUI();
    if (engine.isOnlineGuest()) {
      engine.enterOnlineRoundBreak(data.scores, data.reason);
    }

    const mirrorName = ERASER_SPECS[data.mirrorEraser].shortName;
    const deskName = DESK_THEMES[data.deskTheme].shortName;
    showBo3RoundBanner({
      winner: data.winner,
      reason: data.reason,
      scores: data.scores,
      completedRound: data.completedRound,
      nextRoundNumber: data.nextRoundNumber,
      nextFirstPlayer: data.nextFirstPlayer,
      extraNote: `[${mirrorName} 미러전 · ${deskName}]`,
    });

    roundBreakTimer = window.setTimeout(() => {
      roundBreakTimer = null;
      roundBanner.classList.add('hidden');
      const cfg = engine.getConfig();
      cfg.layoutIndex = data.layoutIndex;
      cfg.deskTheme = data.deskTheme;
      cfg.erasers = [data.mirrorEraser, data.mirrorEraser];
      cfg.obstacles = data.obstacles;
      engine.startNextBo3Round(cfg, data.nextFirstPlayer, data.nextRoundNumber, data.scores);
      updateHudMeta(cfg, data.scores);
    }, 2200);
  },

  onRemoteMatchOver: (data) => {
    stopShotClockUI();
    if (data.streaks) {
      engine.updateConfigStreaks(data.streaks);
    }
    engine.applyRemoteMatchOver(data.winner, data.reason, data.scores);
  },

  onStreaksUpdate: (streaks) => {
    engine.updateConfigStreaks(streaks);
    updateHudMeta(engine.getConfig(), engine.getScores());
    if (!resultModal.classList.contains('hidden')) {
      rsP1Name.textContent = getPlayerDisplayName(0, engine.getConfig(), true);
      rsP2Name.textContent = getPlayerDisplayName(1, engine.getConfig(), true);
    }
  },

  onRematchOffered: () => {
    rematchNotice.textContent = '🔥 상대가 재대결을 신청했습니다!';
    rematchNotice.classList.remove('hidden');
    engine.audio.playMatchFound();
  },

  onRematchStart: (data) => {
    if (!currentOnlineMatch) return;
    cancelPendingResultModal();
    stopShotClockUI();
    resultModal.classList.add('hidden');
    const cfg = engine.getConfig();
    cfg.layoutIndex = data.layoutIndex;
    cfg.deskTheme = data.deskTheme;
    cfg.erasers = [data.mirrorEraser, data.mirrorEraser];
    cfg.obstacles = data.obstacles;
    if (data.streaks) {
      cfg.playerStreaks = data.streaks;
    }

    const mirrorName = ERASER_SPECS[data.mirrorEraser].shortName;
    const deskName = DESK_THEMES[data.deskTheme].shortName;
    pendingRpsNote = `🔄 새 판 미러전 [${mirrorName}] · [${deskName}] · 장애물 ${data.obstacles ? 'ON' : 'OFF'}`;

    engine.prepareRoundForRps(cfg, {
      onlineRole: currentOnlineMatch.role,
      syncedScores: data.scores,
    });
    updateHudMeta(cfg, data.scores);
  },

  onOpponentLeft: (myStreak) => {
    clearRpsTimers();
    cancelRoundBreak();
    stopShotClockUI();
    rpsModal.classList.add('hidden');
    if (engine.getConfig().mode === 'online') {
      if (typeof myStreak === 'number') {
        const myRole = engine.getOnlineRole() ?? 0;
        const nextStreaks: [number, number] = myRole === 0 ? [myStreak, 0] : [0, myStreak];
        engine.updateConfigStreaks(nextStreaks);
      }
      if (!resultModal.classList.contains('hidden')) {
        btnRematch.classList.add('hidden');
        rematchNotice.textContent = '🏃 상대가 방을 나갔습니다. 다른 상대를 찾아보세요!';
        rematchNotice.classList.remove('hidden');
      } else {
        engine.handleOpponentLeft();
      }
    }
  },

  onEmote: (data) => {
    showEmoteBubble(data.name, data.text);
  },
});

const engine = new GameEngine(canvasContainer, {
  onTurnChanged: updateTurnUI,
  onAimChanged: updateAimHud,
  onStackProgress: updateStackUI,
  onToast: showToast,
  onRoundOver: handleOfflineRoundOver,
  onMatchOver: showResultModal,
  onStyleSynced: syncStyleButtons,
  onSendShot: (dirX, dirZ, power, style) => net.sendShot(dirX, dirZ, power, style),
  onSendNetState: (packet) => net.sendState(packet),
  onSendNetFx: (packet) => net.sendFx(packet),
  onSendRoundOver: (winner, reason) => net.sendRoundOver(winner, reason),
  onSendMatchOver: (winner, reason, scores) => net.sendMatchOver(winner, reason, scores),
});

// ============================================================
// Online Queue, Desk Picker & Eraser Grid Renderers
// ============================================================

function setSearchingUI(searching: boolean): void {
  isSearchingQueue = searching;
  btnQuickMatch.classList.toggle('searching', searching);
  btnQuickMatch.textContent = searching
    ? '🔍 상대 찾는 중… (눌러서 취소)'
    : '⚡ 빠른 랜덤 매칭 시작!';
  roomControlsRow.classList.toggle('hidden', searching || waitingRoomCode !== null);
}

function setRoomWaitingUI(code: string | null): void {
  waitingRoomCode = code;
  if (code) {
    createdRoomCodeEl.textContent = code;
    roomWaitingBox.classList.remove('hidden');
    roomControlsRow.classList.add('hidden');
  } else {
    roomWaitingBox.classList.add('hidden');
    roomControlsRow.classList.toggle('hidden', isSearchingQueue);
  }
}

function pickRandomDeskTheme(exclude?: DeskThemeId): DeskThemeId {
  const candidates = exclude
    ? DESK_THEME_LIST.filter((t) => t.id !== exclude)
    : DESK_THEME_LIST;
  return candidates[Math.floor(Math.random() * candidates.length)].id;
}

const eraserThumbUrls = new Map<EraserId, string>();
for (const spec of ERASER_LIST) {
  const tex = createEraserSleeveTexture(spec.id);
  const srcCanvas = tex.image as HTMLCanvasElement;
  eraserThumbUrls.set(spec.id, srcCanvas.toDataURL('image/png'));
  tex.dispose();
}

function renderStatBar(label: string, val: number, color: string): string {
  const pct = (val / 5) * 100;
  return `
    <div class="stat-row">
      <span>${label}</span>
      <div class="stat-track">
        <div class="stat-fill" style="width:${pct}%;background:${color};"></div>
      </div>
    </div>
  `;
}

function resolveEraserPick(pick: EraserPick): EraserId {
  if (pick === 'random') {
    return ERASER_LIST[Math.floor(Math.random() * ERASER_LIST.length)].id;
  }
  return pick;
}

function renderEraserGrid(): void {
  const p2Short = draftConfig.mode === 'ai' ? 'AI' : '2P';
  pickerTabs[0].textContent = '내 지우개 (1P)';
  pickerTabs[1].textContent = `상대 지우개 (${p2Short})`;

  pickerTabs.forEach((tab, idx) => {
    tab.classList.toggle('active', idx === activePickerSlot);
  });

  eraserGrid.innerHTML = '';
  for (const spec of ERASER_LIST) {
    const isP1 = draftEraserPicks[0] === spec.id;
    const isP2 = draftEraserPicks[1] === spec.id;

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'eraser-card';
    if (isP1 && isP2) card.classList.add('selected-both');
    else if (isP1) card.classList.add('selected-p1');
    else if (isP2) card.classList.add('selected-p2');

    const thumbUrl = eraserThumbUrls.get(spec.id) ?? '';
    const badgesHtml = `
      <div class="eraser-badges">
        ${isP1 ? '<span class="pick-badge p1">1P</span>' : ''}
        ${isP2 ? `<span class="pick-badge p2">${p2Short}</span>` : ''}
      </div>
    `;

    card.innerHTML = `
      ${badgesHtml}
      <div class="eraser-card-top">
        <img class="eraser-thumb" src="${thumbUrl}" alt="${spec.name}" draggable="false" />
        <div class="eraser-title-wrap">
          <span class="eraser-card-name">${spec.name}</span>
          <span class="eraser-card-tag" style="color:${spec.accentColor}">${spec.tag}</span>
        </div>
      </div>
      <div class="eraser-card-desc">${spec.description}</div>
      <div class="stat-bars">
        ${renderStatBar('무게', spec.stats.weight, '#15803d')}
        ${renderStatBar('점프', spec.stats.jump, '#0284c7')}
        ${renderStatBar('파워', spec.stats.power, '#ea580c')}
        ${renderStatBar('활주', spec.stats.glide, '#d97706')}
      </div>
    `;

    card.addEventListener('click', () => {
      engine.audio.unlock();
      engine.audio.playUiClick();
      draftEraserPicks[activePickerSlot] = spec.id;
      draftConfig.erasers[activePickerSlot] = spec.id;
      renderEraserGrid();
      engine.previewConfig(draftConfig);
    });

    eraserGrid.appendChild(card);
  }

  // 5th Card: Random Eraser option (🎲 랜덤 지우개)
  const isRandP1 = draftEraserPicks[0] === 'random';
  const isRandP2 = draftEraserPicks[1] === 'random';
  const randCard = document.createElement('button');
  randCard.type = 'button';
  randCard.className = 'eraser-card random-card';
  if (isRandP1 && isRandP2) randCard.classList.add('selected-both');
  else if (isRandP1) randCard.classList.add('selected-p1');
  else if (isRandP2) randCard.classList.add('selected-p2');

  randCard.innerHTML = `
    <div class="eraser-badges">
      ${isRandP1 ? '<span class="pick-badge p1">1P</span>' : ''}
      ${isRandP2 ? `<span class="pick-badge p2">${p2Short}</span>` : ''}
    </div>
    <div class="eraser-card-top">
      <div class="random-icon-box" aria-hidden="true">🎲</div>
      <div class="eraser-title-wrap">
        <span class="eraser-card-name">랜덤 지우개</span>
        <span class="eraser-card-tag" style="color:#d97706">매판 무작위 추첨!</span>
      </div>
    </div>
    <div class="eraser-card-desc">아잉·점보·반토막·불법개조 4종 중 매 판 랜덤으로 지급됩니다.</div>
  `;

  randCard.addEventListener('click', () => {
    engine.audio.unlock();
    engine.audio.playUiClick();
    draftEraserPicks[activePickerSlot] = 'random';
    draftConfig.erasers[activePickerSlot] = resolveEraserPick('random');
    renderEraserGrid();
    engine.previewConfig(draftConfig);
  });

  eraserGrid.appendChild(randCard);
}

function syncModeUI(): void {
  const isOnline = draftConfig.mode === 'online';
  const isAI = draftConfig.mode === 'ai';

  modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === draftConfig.mode));
  difficultyWrap.classList.toggle('hidden', !isAI);
  onlinePanel.classList.toggle('hidden', !isOnline);
  onlineFairBanner.classList.toggle('hidden', !isOnline);
  eraserSection.classList.toggle('hidden', isOnline);
  offlineObstacleRow.classList.toggle('hidden', isOnline);
  onlineObstacleRow.classList.toggle('hidden', !isOnline);
  onlineFooterActions.classList.toggle('hidden', !isOnline);
  btnStartGame.classList.toggle('hidden', isOnline);

  if (isOnline) {
    net.connect();
  } else {
    if (isSearchingQueue) net.leaveQueue();
    if (waitingRoomCode) {
      net.leaveRoom();
      setRoomWaitingUI(null);
    }
    renderEraserGrid();
  }
}

// ============================================================
// Event Listeners
// ============================================================

modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    engine.audio.unlock();
    engine.audio.playUiClick();
    draftConfig.mode = (btn.dataset.mode as GameMode) ?? 'online';
    syncModeUI();
  });
});

diffButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    engine.audio.unlock();
    engine.audio.playUiClick();
    draftConfig.difficulty = (btn.dataset.diff as AIDifficulty) ?? 'normal';
    diffButtons.forEach((b) => b.classList.toggle('active', b === btn));
  });
});

pickerTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    engine.audio.unlock();
    engine.audio.playUiClick();
    activePickerSlot = (Number(tab.dataset.slot) === 1 ? 1 : 0) as PlayerIndex;
    renderEraserGrid();
  });
});

btnObstacles.addEventListener('click', () => {
  engine.audio.unlock();
  engine.audio.playUiClick();
  draftConfig.obstacles = !draftConfig.obstacles;
  btnObstacles.setAttribute('aria-checked', String(draftConfig.obstacles));
  obstacleStateText.textContent = draftConfig.obstacles ? 'ON' : 'OFF';
  engine.previewConfig(draftConfig);
});

obsPrefButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    engine.audio.unlock();
    engine.audio.playUiClick();
    onlineObstaclePref = (btn.dataset.pref as ObstaclePref) ?? 'any';
    obsPrefButtons.forEach((b) => b.classList.toggle('active', b === btn));
  });
});

btnStartGame.addEventListener('click', () => {
  cancelPendingResultModal();
  engine.audio.unlock();
  engine.audio.playUiClick();
  setupModal.classList.add('hidden');
  resultModal.classList.add('hidden');
  hudEl.classList.remove('hidden');

  // Random nostalgic desk theme + resolve any 'random' eraser picks every match!
  draftConfig.deskTheme = pickRandomDeskTheme(draftConfig.deskTheme);
  draftConfig.erasers = [
    resolveEraserPick(draftEraserPicks[0]),
    resolveEraserPick(draftEraserPicks[1]),
  ];
  engine.prepareRoundForRps(draftConfig, { resetScore: true, onlineRole: null });
  updateHudMeta(draftConfig, engine.getScores());
  openRpsModal();
});

btnQuickMatch.addEventListener('click', () => {
  engine.audio.unlock();
  engine.audio.playUiClick();

  if (isSearchingQueue) {
    net.leaveQueue();
    setSearchingUI(false);
    return;
  }

  if (net.getState() !== 'connected') {
    net.connect();
    showOnlineError('서버에 연결 중입니다. 잠시 후 다시 눌러주세요! (서버 실행 필요)');
    return;
  }

  const nick = getRawNickname();
  if (!nick || !nicknameValid) {
    showOnlineError(!nick ? '닉네임을 입력해 주세요!' : '중복되지 않은 닉네임을 입력해 주세요!');
    inputNickname.focus();
    return;
  }

  setRoomWaitingUI(null);
  net.joinQueue(nick, onlineObstaclePref, playerToken);
});

btnCreateRoom.addEventListener('click', () => {
  engine.audio.unlock();
  engine.audio.playUiClick();
  if (net.getState() !== 'connected') {
    net.connect();
    showOnlineError('온라인 서버 연결 후 방을 만들 수 있습니다.');
    return;
  }
  const nick = getRawNickname();
  if (!nick || !nicknameValid) {
    showOnlineError(!nick ? '닉네임을 입력해 주세요!' : '중복되지 않은 닉네임을 입력해 주세요!');
    inputNickname.focus();
    return;
  }
  net.createRoom(nick, onlineObstaclePref, playerToken);
});

btnCancelRoom.addEventListener('click', () => {
  engine.audio.unlock();
  engine.audio.playUiClick();
  net.leaveRoom();
  setRoomWaitingUI(null);
});

btnCopyInvite.addEventListener('click', async () => {
  if (!waitingRoomCode) return;
  engine.audio.playUiClick();
  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${waitingRoomCode}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    btnCopyInvite.textContent = '✅ 복사됨!';
    window.setTimeout(() => {
      btnCopyInvite.textContent = '📋 링크 복사';
    }, 1500);
  } catch {
    showOnlineError(`방 코드 ${waitingRoomCode}를 친구에게 알려주세요!`);
  }
});

btnJoinRoom.addEventListener('click', () => {
  engine.audio.unlock();
  engine.audio.playUiClick();
  const code = inputRoomCode.value.replace(/\D/g, '').trim();
  if (code.length < 4) {
    showOnlineError('4자리 방 코드를 입력해 주세요.');
    return;
  }
  if (net.getState() !== 'connected') {
    net.connect();
    showOnlineError('온라인 서버에 연결 중입니다. 잠시 후 다시 시도하세요.');
    return;
  }
  const nick = getRawNickname();
  if (!nick || !nicknameValid) {
    showOnlineError(!nick ? '닉네임을 입력해 주세요!' : '중복되지 않은 닉네임을 입력해 주세요!');
    inputNickname.focus();
    return;
  }
  showOnlineError(null);
  net.joinRoom(code, nick, playerToken);
});

btnRematch.addEventListener('click', () => {
  cancelPendingResultModal();
  engine.audio.unlock();
  engine.audio.playUiClick();

  const cfg = engine.getConfig();
  if (cfg.mode === 'online') {
    if (rematchRequestedByMe) return;
    rematchRequestedByMe = true;
    btnRematch.disabled = true;
    btnRematch.textContent = '⏳ 상대방 수락 대기 중…';
    net.requestRematch();
    return;
  }

  resultModal.classList.add('hidden');
  // Fresh BO3 match -> reset round scores to 0:0 + fresh random desk & random erasers!
  cfg.deskTheme = pickRandomDeskTheme(cfg.deskTheme);
  cfg.erasers = [
    resolveEraserPick(draftEraserPicks[0]),
    resolveEraserPick(draftEraserPicks[1]),
  ];
  engine.prepareRoundForRps(cfg, { resetScore: true, onlineRole: null });
  updateHudMeta(cfg, engine.getScores());
  openRpsModal();
});

btnNextOnline.addEventListener('click', () => {
  cancelPendingResultModal();
  clearRpsTimers();
  engine.audio.unlock();
  engine.audio.playUiClick();

  net.leaveRoom();
  currentOnlineMatch = null;
  resultModal.classList.add('hidden');
  rpsModal.classList.add('hidden');
  hudEl.classList.add('hidden');
  setupModal.classList.remove('hidden');
  engine.returnToSetup();

  draftConfig.mode = 'online';
  syncModeUI();
  if (net.getState() === 'connected' && nicknameValid && getRawNickname()) {
    net.joinQueue(getNickname(), onlineObstaclePref, playerToken);
  }
});

btnOpenRanking.addEventListener('click', () => {
  engine.audio.unlock();
  engine.audio.playUiClick();
  renderLeaderboards(latestLeaderboard);
  rankingModal.classList.remove('hidden');
});

btnResultRanking.addEventListener('click', () => {
  engine.audio.unlock();
  engine.audio.playUiClick();
  renderLeaderboards(latestLeaderboard);
  rankingModal.classList.remove('hidden');
});

btnCloseRanking.addEventListener('click', () => {
  engine.audio.playUiClick();
  rankingModal.classList.add('hidden');
});

rankingModal.addEventListener('click', (e) => {
  if (e.target === rankingModal) {
    engine.audio.playUiClick();
    rankingModal.classList.add('hidden');
  }
});

function returnToMainMenu(): void {
  cancelPendingResultModal();
  cancelRoundBreak();
  clearRpsTimers();
  stopShotClockUI();
  engine.audio.unlock();
  engine.audio.playUiClick();

  if (engine.getConfig().mode === 'online') {
    net.leaveRoom();
    currentOnlineMatch = null;
  }
  resultModal.classList.add('hidden');
  rpsModal.classList.add('hidden');
  hudEl.classList.add('hidden');
  setupModal.classList.remove('hidden');
  engine.returnToSetup();
  syncModeUI();
}

btnBackSetup.addEventListener('click', returnToMainMenu);
btnMenu.addEventListener('click', returnToMainMenu);

emoteButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const now = performance.now();
    if (now - lastEmoteSentAt < 1100) return;
    lastEmoteSentAt = now;
    engine.audio.unlock();
    const text = btn.dataset.emote as EmoteText;
    if (!text) return;
    net.sendEmote(text);
    showEmoteBubble(getNickname(), text);
  });
});

styleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    engine.audio.unlock();
    const style = (btn.dataset.style as StrikeStyle) ?? 'push';
    engine.setStrikeStyle(style);
  });
});

btnCamera.addEventListener('click', () => {
  engine.audio.unlock();
  const mode = engine.toggleCameraView();
  cameraLabel.textContent = mode === 'top' ? '탑뷰' : '기본';
  btnCamera.classList.toggle('active-toggle', mode === 'top');
});

btnBgm.addEventListener('click', () => {
  const on = engine.audio.toggleBgm();
  bgmIcon.textContent = on ? '🎵' : '🔇';
  btnBgm.classList.toggle('muted', !on);
});

btnMute.addEventListener('click', () => {
  const muted = engine.audio.toggleMute();
  muteIcon.textContent = muted ? '🔇' : '🔊';
  muteLabel.textContent = muted ? '음소거' : '소리';
  btnMute.classList.toggle('muted', muted);
});

window.addEventListener('keydown', (e) => {
  if (!rankingModal.classList.contains('hidden')) {
    if (e.key === 'Escape') {
      rankingModal.classList.add('hidden');
    }
    return;
  }
  if (
    !setupModal.classList.contains('hidden') ||
    !resultModal.classList.contains('hidden') ||
    !rpsModal.classList.contains('hidden')
  ) {
    return;
  }
  if (e.key === '1') engine.setStrikeStyle('push');
  else if (e.key === '2') engine.setStrikeStyle('jump');
  else if (e.key === '3') engine.setStrikeStyle('spin');
  else if (e.key.toLowerCase() === 'v') btnCamera.click();
  else if (e.key.toLowerCase() === 'b') btnBgm.click();
  else if (e.key.toLowerCase() === 'm') btnMute.click();
});

document.addEventListener(
  'touchmove',
  (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.setup-body, .ranking-list')) return;
    e.preventDefault();
  },
  { passive: false }
);

const initialParams = new URLSearchParams(window.location.search);
const invitedRoom = initialParams.get('room');
if (invitedRoom) {
  inputRoomCode.value = invitedRoom.replace(/\D/g, '').slice(0, 6);
  draftConfig.mode = 'online';
}

syncModeUI();
