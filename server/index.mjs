import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const CROSS_MATCH_WAIT_MS = Number(process.env.CROSS_MATCH_WAIT_MS || 4000);
const TURN_TIMEOUT_MS = Number(process.env.TURN_TIMEOUT_MS || 15000);
const MAX_CONNECTIONS = Number(process.env.MAX_CONNECTIONS || 1000);

const ERASER_POOL = ['aing', 'jumbo', 'half', 'modded'];
const DESK_THEME_POOL = ['classic_wood', 'retro_green', 'art_desk', 'study_cherry'];
const VALID_OBSTACLE_PREFS = new Set(['on', 'off', 'any']);
const VALID_STYLES = new Set(['push', 'jump', 'spin']);
const VALID_RPS = new Set(['rock', 'paper', 'scissors']);
const VALID_EMOTES = new Set([
  '레전드 ㅋㅋ',
  '폼 미쳤다',
  '어림도 없지',
  '럭키비키 🍀',
  '억까 ㄹㅇ;;',
  '중꺾마 🔥',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sanitizeNickname(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t<>]/g, '').trim().slice(0, 12);
  return cleaned || fallback;
}

function normalizeNickKey(name) {
  if (typeof name !== 'string') return '';
  return name.trim().replace(/\s+/g, '').toLowerCase();
}

function sanitizeToken(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
}

function sanitizeObstaclePref(raw) {
  if (raw === true) return 'on';
  if (raw === false) return 'off';
  return VALID_OBSTACLE_PREFS.has(raw) ? raw : 'any';
}

function pickRandom(pool, exclude = null) {
  const candidates = exclude && pool.length > 1 ? pool.filter((x) => x !== exclude) : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function resolveRpsWinner(c0, c1) {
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

function randomRps() {
  const list = ['rock', 'paper', 'scissors'];
  return list[Math.floor(Math.random() * list.length)];
}

// ============================================================
// Static HTTP Server (serves dist/ + /health)
// ============================================================

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(
      JSON.stringify({
        ok: true,
        online: clients.size,
        waiting: quickQueue.length,
        rooms: rooms.size,
        champion: sessionChampion,
        leaderboard: getTopLeaderboard(10),
      })
    );
    return;
  }

  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(DIST_DIR, relPath);
  if (!fullPath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const target =
    fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()
      ? fullPath
      : path.join(DIST_DIR, 'index.html');

  if (!fs.existsSync(target)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('dist/ not built yet. Run "npm run build" first.');
    return;
  }

  const ext = path.extname(target).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=86400';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
  });
  fs.createReadStream(target).pipe(res);
});

// ============================================================
// WebSocket Matchmaking, 15s Shot Clock & Session Hall of Fame
// ============================================================

const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });

let nextClientSeq = 1;
let nextRoomSeq = 1;

/** @type {Set<any>} */
const clients = new Set();
/** @type {Array<any>} */
const quickQueue = [];
/** @type {Map<string, any>} */
const rooms = new Map();
/** @type {Map<string, any>} */
const codeToRoom = new Map();

/** Session Hall-of-Fame Leaderboard & Nickname Registry (zero-DB in-memory) */
let sessionChampion = null; // { name: string, streak: number, active: boolean }
/** @type {Map<string, any>} active normKey -> ws */
const activeNickMap = new Map();
/** @type {Map<string, { key: string; name: string; token: string; currentStreak: number; bestStreak: number; wins: number; updatedAt: number }>} */
const leaderboardMap = new Map();

function send(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getTopLeaderboard(limit = 10) {
  const entries = [];
  for (const entry of leaderboardMap.values()) {
    if (entry.bestStreak <= 0 && entry.wins <= 0) continue;
    const activeWs = activeNickMap.get(entry.key);
    entries.push({
      name: entry.name,
      currentStreak: activeWs ? activeWs.winStreak || 0 : 0,
      bestStreak: entry.bestStreak,
      wins: entry.wins,
      online: Boolean(activeWs && activeWs.readyState === WebSocket.OPEN),
      updatedAt: entry.updatedAt,
    });
  }

  entries.sort((a, b) => {
    if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
    if (b.currentStreak !== a.currentStreak) return b.currentStreak - a.currentStreak;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return b.updatedAt - a.updatedAt;
  });

  return entries.slice(0, limit).map(({ name, currentStreak, bestStreak, wins, online }) => ({
    name,
    currentStreak,
    bestStreak,
    wins,
    online,
  }));
}

function refreshSessionChampion() {
  const top = getTopLeaderboard(1);
  if (top.length > 0) {
    sessionChampion = {
      name: top[0].name,
      streak: top[0].bestStreak,
      currentStreak: top[0].currentStreak,
      online: top[0].online,
    };
  } else {
    sessionChampion = null;
  }
}

function releaseClientNickname(ws) {
  if (ws.nickKey && activeNickMap.get(ws.nickKey) === ws) {
    activeNickMap.delete(ws.nickKey);
  }
  ws.nickKey = '';
}

function isNicknameTaken(normKey, ws) {
  if (!normKey) return { taken: true, reason: '닉네임을 1자 이상 입력해 주세요.' };

  const holder = activeNickMap.get(normKey);
  if (holder && holder !== ws && holder.readyState === WebSocket.OPEN) {
    return {
      taken: true,
      reason: '이미 접속 중인 다른 유저가 사용 중인 닉네임입니다!',
    };
  }

  const ranked = leaderboardMap.get(normKey);
  if (ranked && ranked.token && ws.playerToken && ranked.token !== ws.playerToken) {
    return {
      taken: true,
      reason: '이미 패왕 랭킹에 등록된 닉네임입니다! 다른 닉네임을 입력해 주세요.',
    };
  }

  return { taken: false, reason: '' };
}

function claimNickname(ws, rawName, rawToken, { autoResolve = false } = {}) {
  const tok = sanitizeToken(rawToken);
  if (tok) ws.playerToken = tok;

  const cleaned = sanitizeNickname(rawName, '');
  if (!cleaned) {
    if (!autoResolve) {
      return { ok: false, message: '닉네임을 1자 이상 입력해 주세요.' };
    }
    return claimNickname(ws, `교실도전자${ws.clientId.slice(1)}`, ws.playerToken, {
      autoResolve: true,
    });
  }

  let candidate = cleaned;
  let normKey = normalizeNickKey(candidate);
  let check = isNicknameTaken(normKey, ws);

  if (check.taken) {
    if (!autoResolve) {
      return { ok: false, message: check.reason };
    }
    // Auto-resolve collision on initial connection by appending numeric suffix
    const base = cleaned.slice(0, 9);
    for (let suffix = 2; suffix < 999; suffix++) {
      const trial = `${base}${suffix}`.slice(0, 12);
      const trialKey = normalizeNickKey(trial);
      if (!isNicknameTaken(trialKey, ws).taken) {
        candidate = trial;
        normKey = trialKey;
        check = { taken: false, reason: '' };
        break;
      }
    }
    if (check.taken) {
      return { ok: false, message: check.reason };
    }
  }

  // If switching away from an old claimed nickname, release it and reset active streak for fairness
  if (ws.nickKey && ws.nickKey !== normKey) {
    const prevEntry = leaderboardMap.get(ws.nickKey);
    if (prevEntry) prevEntry.currentStreak = 0;
    releaseClientNickname(ws);
    ws.winStreak = 0;
  }

  ws.nickname = candidate;
  ws.nickKey = normKey;
  activeNickMap.set(normKey, ws);

  // Sync display name casing if same token reclaimed its own ranked nickname
  const existing = leaderboardMap.get(normKey);
  if (existing && (!existing.token || existing.token === ws.playerToken)) {
    existing.name = candidate;
    if (ws.playerToken) existing.token = ws.playerToken;
  }

  return { ok: true, nickname: candidate, autoRenamed: candidate !== cleaned };
}

function recordWinStreak(winnerWs, loserWs) {
  const now = Date.now();
  if (winnerWs) {
    winnerWs.winStreak = (winnerWs.winStreak || 0) + 1;
    const key = winnerWs.nickKey || normalizeNickKey(winnerWs.nickname);
    if (key) {
      let entry = leaderboardMap.get(key);
      if (!entry) {
        entry = {
          key,
          name: winnerWs.nickname,
          token: winnerWs.playerToken || '',
          currentStreak: 0,
          bestStreak: 0,
          wins: 0,
          updatedAt: now,
        };
        leaderboardMap.set(key, entry);
      }
      entry.name = winnerWs.nickname;
      if (winnerWs.playerToken) entry.token = winnerWs.playerToken;
      entry.currentStreak = winnerWs.winStreak;
      entry.bestStreak = Math.max(entry.bestStreak, winnerWs.winStreak);
      entry.wins += 1;
      entry.updatedAt = now;

      // Bound memory at 500 entries by pruning lowest-ranked offline records
      if (leaderboardMap.size > 500) {
        let worstKey = null;
        let worstScore = Infinity;
        for (const [k, e] of leaderboardMap.entries()) {
          if (activeNickMap.has(k)) continue;
          const sc = e.bestStreak * 10000 + e.wins;
          if (sc < worstScore) {
            worstScore = sc;
            worstKey = k;
          }
        }
        if (worstKey) leaderboardMap.delete(worstKey);
      }
    }
  }
  if (loserWs) {
    loserWs.winStreak = 0;
    const lKey = loserWs.nickKey || normalizeNickKey(loserWs.nickname);
    const lEntry = lKey ? leaderboardMap.get(lKey) : null;
    if (lEntry) {
      lEntry.currentStreak = 0;
      lEntry.updatedAt = now;
    }
  }
  refreshSessionChampion();
  scheduleStatsBroadcast();
}

let statsScheduled = false;
function scheduleStatsBroadcast() {
  if (statsScheduled) return;
  statsScheduled = true;
  setTimeout(() => {
    statsScheduled = false;
    refreshSessionChampion();
    const msg = JSON.stringify({
      type: 'stats',
      online: clients.size,
      waiting: quickQueue.length,
      activeMatches: rooms.size,
      champion: sessionChampion,
      leaderboard: getTopLeaderboard(10),
    });
    for (const c of clients) {
      if (c.readyState === WebSocket.OPEN) {
        c.send(msg);
      }
    }
  }, 350);
}

function removeFromQueue(ws) {
  const idx = quickQueue.indexOf(ws);
  if (idx !== -1) {
    quickQueue.splice(idx, 1);
    scheduleStatsBroadcast();
  }
}

function generateRoomCode() {
  for (let i = 0; i < 40; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!codeToRoom.has(code)) return code;
  }
  return String(10000 + Math.floor(Math.random() * 89999));
}

function clearRpsTimer(room) {
  if (room.rpsTimer) {
    clearTimeout(room.rpsTimer);
    room.rpsTimer = null;
  }
}

function clearTurnTimer(room) {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
}

/**
 * Starts the authoritative 15-second online shot clock for `activePlayer`.
 * 1st timeout skips turn; 2nd consecutive timeout awards instant AFK forfeit victory!
 */
function startTurnClock(room, activePlayer) {
  clearTurnTimer(room);
  if (!rooms.has(room.id) || room.state !== 'playing') return;

  room.activePlayer = activePlayer;
  room.turnClockRunning = true;

  for (let i = 0; i < 2; i++) {
    send(room.players[i], {
      type: 'turn_clock',
      player: activePlayer,
      durationMs: TURN_TIMEOUT_MS,
    });
  }

  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    if (!rooms.has(room.id) || room.state !== 'playing') return;

    const timedOut = room.activePlayer;
    const other = timedOut === 0 ? 1 : 0;
    room.consecutiveTimeouts[timedOut] = (room.consecutiveTimeouts[timedOut] || 0) + 1;

    if (room.consecutiveTimeouts[timedOut] >= 2) {
      // 2 consecutive AFK timeouts -> automatic forfeit loss!
      room.state = 'over';
      room.turnClockRunning = false;
      room.scores[other] = (room.scores[other] || 0) + 1;
      recordWinStreak(room.players[other], room.players[timedOut]);

      for (let i = 0; i < 2; i++) {
        send(room.players[i], {
          type: 'match_over',
          winner: other,
          reason: 'afk_forfeit',
          scores: room.scores,
          streaks: [room.players[0].winStreak || 0, room.players[1].winStreak || 0],
        });
      }
      return;
    }

    // 1st timeout -> notify both clients and pass turn safely
    for (let i = 0; i < 2; i++) {
      send(room.players[i], {
        type: 'turn_timeout',
        timedOutPlayer: timedOut,
        nextPlayer: other,
      });
    }
    startTurnClock(room, other);
  }, TURN_TIMEOUT_MS + 250);
}

function startRoomRps(room) {
  clearRpsTimer(room);
  clearTurnTimer(room);
  room.state = 'rps';
  room.rpsChoices = [null, null];
  room.consecutiveTimeouts = [0, 0];
  const deadlineMs = 10000;

  for (let i = 0; i < 2; i++) {
    send(room.players[i], {
      type: 'rps_start',
      timeoutMs: deadlineMs,
    });
  }

  room.rpsTimer = setTimeout(() => {
    room.rpsTimer = null;
    if (!rooms.has(room.id) || room.state !== 'rps') return;
    if (!room.rpsChoices[0]) room.rpsChoices[0] = randomRps();
    if (!room.rpsChoices[1]) room.rpsChoices[1] = randomRps();
    finalizeRoomRps(room);
  }, deadlineMs + 350);
}

function finalizeRoomRps(room) {
  clearRpsTimer(room);
  const [c0, c1] = room.rpsChoices;
  if (!c0 || !c1) return;

  const winner = resolveRpsWinner(c0, c1);
  for (let i = 0; i < 2; i++) {
    send(room.players[i], {
      type: 'rps_result',
      choices: [c0, c1],
      winner,
    });
  }

  if (winner === null) {
    room.rpsChoices = [null, null];
    room.rpsTimer = setTimeout(() => {
      if (!rooms.has(room.id) || room.state !== 'rps') return;
      startRoomRps(room);
    }, 1450);
  } else {
    room.state = 'playing';
    room.activePlayer = winner;
    // Start 15s shot clock right after the 1.25s RPS reveal banner finishes!
    room.turnTimer = setTimeout(() => {
      startTurnClock(room, winner);
    }, 1300);
  }
}

function createMatchedRoom(p0, p1, obstacles, obstacleReason = 'matched', existingCode = null) {
  const id = `r${nextRoomSeq++}`;
  const layoutIndex = Math.floor(Math.random() * 900000) + 1000;
  const deskTheme = pickRandom(DESK_THEME_POOL);
  const mirrorEraser = pickRandom(ERASER_POOL);

  const room = {
    id,
    code: existingCode,
    players: [p0, p1],
    obstacles: Boolean(obstacles),
    obstacleReason,
    layoutIndex,
    deskTheme,
    mirrorEraser,
    scores: [0, 0],
    roundNumber: 1,
    state: 'rps',
    activePlayer: 0,
    turnClockRunning: false,
    consecutiveTimeouts: [0, 0],
    rpsChoices: [null, null],
    rpsTimer: null,
    turnTimer: null,
    rematchReady: [false, false],
  };

  rooms.set(id, room);
  if (existingCode) {
    codeToRoom.delete(existingCode);
  }

  p0.roomId = id;
  p0.playerIndex = 0;
  p1.roomId = id;
  p1.playerIndex = 1;

  const meta = [
    { name: p0.nickname, eraser: mirrorEraser, streak: p0.winStreak || 0 },
    { name: p1.nickname, eraser: mirrorEraser, streak: p1.winStreak || 0 },
  ];

  for (let i = 0; i < 2; i++) {
    send(room.players[i], {
      type: 'match_found',
      roomId: id,
      role: i,
      obstacles: room.obstacles,
      obstacleReason: room.obstacleReason,
      layoutIndex: room.layoutIndex,
      deskTheme: room.deskTheme,
      mirrorEraser: room.mirrorEraser,
      players: meta,
      scores: room.scores,
    });
  }

  startRoomRps(room);
  scheduleStatsBroadcast();
}

function leaveRoom(ws, notifyOpponent = true) {
  if (ws.waitingCode) {
    codeToRoom.delete(ws.waitingCode);
    ws.waitingCode = null;
  }

  if (!ws.roomId) return;
  const room = rooms.get(ws.roomId);
  ws.roomId = null;
  const leavingIdx = ws.playerIndex;
  ws.playerIndex = -1;

  if (!room) return;
  clearRpsTimer(room);
  clearTurnTimer(room);
  rooms.delete(room.id);

  const otherIdx = leavingIdx === 0 ? 1 : 0;
  const other = room.players[otherIdx];

  // Award win streak if leaver disconnected mid-match!
  if (other && room.state !== 'over') {
    recordWinStreak(other, ws);
  }

  if (other) {
    other.roomId = null;
    other.playerIndex = -1;
    if (notifyOpponent) {
      send(other, {
        type: 'opponent_left',
        myStreak: other.winStreak || 0,
      });
    }
  }
  scheduleStatsBroadcast();
}

function resolveCompatibleObstacles(prefA, prefB) {
  if (prefA === 'on' && prefB === 'on') return { compatible: true, obstacles: true, reason: 'matched' };
  if (prefA === 'off' && prefB === 'off') return { compatible: true, obstacles: false, reason: 'matched' };
  if (prefA === 'any' && prefB === 'on') return { compatible: true, obstacles: true, reason: 'matched' };
  if (prefA === 'on' && prefB === 'any') return { compatible: true, obstacles: true, reason: 'matched' };
  if (prefA === 'any' && prefB === 'off') return { compatible: true, obstacles: false, reason: 'matched' };
  if (prefA === 'off' && prefB === 'any') return { compatible: true, obstacles: false, reason: 'matched' };
  if (prefA === 'any' && prefB === 'any') {
    return { compatible: true, obstacles: Math.random() < 0.5, reason: 'matched' };
  }
  return { compatible: false, obstacles: false, reason: 'coinflip' };
}

function tryMatchQueue() {
  for (let i = quickQueue.length - 1; i >= 0; i--) {
    if (quickQueue[i].readyState !== WebSocket.OPEN) {
      quickQueue.splice(i, 1);
    }
  }

  let matchedAny = true;
  while (matchedAny && quickQueue.length >= 2) {
    matchedAny = false;
    outer: for (let i = 0; i < quickQueue.length; i++) {
      for (let j = i + 1; j < quickQueue.length; j++) {
        const a = quickQueue[i];
        const b = quickQueue[j];
        const check = resolveCompatibleObstacles(a.obstaclePref, b.obstaclePref);
        if (check.compatible) {
          quickQueue.splice(j, 1);
          quickQueue.splice(i, 1);
          createMatchedRoom(a, b, check.obstacles, check.reason);
          matchedAny = true;
          break outer;
        }
      }
    }
  }

  const now = Date.now();
  while (quickQueue.length >= 2) {
    const oldest = quickQueue[0];
    if (now - oldest.queuedAt < CROSS_MATCH_WAIT_MS) break;
    const p0 = quickQueue.shift();
    const p1 = quickQueue.shift();
    if (!p0 || !p1 || p0 === p1) continue;
    createMatchedRoom(p0, p1, Math.random() < 0.5, 'coinflip');
  }
}

const queueSweep = setInterval(() => {
  if (quickQueue.length >= 2) {
    tryMatchQueue();
  }
}, 500);

wss.on('error', (err) => {
  console.error('[Eraser Battle WSS error]', err.message);
});

wss.on('connection', (ws) => {
  ws.on('error', () => {
    // Prevent uncaught socket errors on flaky mobile networks; 'close' cleans up state.
  });

  if (clients.size >= MAX_CONNECTIONS) {
    ws.close(1013, 'Classroom is full');
    return;
  }

  ws.clientId = `c${nextClientSeq++}`;
  ws.isAlive = true;
  ws.nickname = `교실도전자${ws.clientId.slice(1)}`;
  ws.nickKey = '';
  ws.playerToken = `t_${ws.clientId}_${Math.random().toString(36).slice(2, 8)}`;
  ws.obstaclePref = 'any';
  ws.queuedAt = 0;
  ws.winStreak = 0;
  ws.roomId = null;
  ws.playerIndex = -1;
  ws.waitingCode = null;
  ws.lastEmoteAt = 0;

  clients.add(ws);
  send(ws, {
    type: 'welcome',
    clientId: ws.clientId,
    online: clients.size,
    waiting: quickQueue.length,
    activeMatches: rooms.size,
    champion: sessionChampion,
    leaderboard: getTopLeaderboard(10),
  });
  scheduleStatsBroadcast();

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'set_nickname': {
        if (ws.roomId) {
          send(ws, {
            type: 'nick_status',
            ok: false,
            nickname: ws.nickname,
            message: '경기 중에는 닉네임을 변경할 수 없습니다.',
          });
          return;
        }
        const res = claimNickname(ws, msg.nickname, msg.playerToken, {
          autoResolve: Boolean(msg.autoResolve),
        });
        if (!res.ok) {
          send(ws, {
            type: 'nick_status',
            ok: false,
            nickname: ws.nickname,
            message: res.message,
          });
        } else {
          send(ws, {
            type: 'nick_status',
            ok: true,
            nickname: res.nickname,
            autoRenamed: Boolean(res.autoRenamed),
            message: res.autoRenamed
              ? `중복 방지로 [${res.nickname}]으로 자동 설정되었습니다.`
              : '사용 가능한 닉네임입니다.',
          });
          scheduleStatsBroadcast();
        }
        break;
      }

      case 'queue_join': {
        const nickRes = claimNickname(ws, msg.nickname, msg.playerToken, { autoResolve: false });
        if (!nickRes.ok) {
          send(ws, {
            type: 'nick_status',
            ok: false,
            nickname: ws.nickname,
            message: nickRes.message,
          });
          send(ws, { type: 'room_error', message: nickRes.message });
          return;
        }
        leaveRoom(ws, true);
        removeFromQueue(ws);
        ws.obstaclePref = sanitizeObstaclePref(msg.obstaclePref ?? msg.obstacles);
        ws.queuedAt = Date.now();

        quickQueue.push(ws);
        send(ws, {
          type: 'nick_status',
          ok: true,
          nickname: nickRes.nickname,
          message: '사용 가능한 닉네임입니다.',
        });
        send(ws, { type: 'queue_joined', waiting: quickQueue.length });
        tryMatchQueue();
        scheduleStatsBroadcast();
        break;
      }

      case 'queue_leave': {
        removeFromQueue(ws);
        send(ws, { type: 'queue_left' });
        break;
      }

      case 'room_create': {
        const nickRes = claimNickname(ws, msg.nickname, msg.playerToken, { autoResolve: false });
        if (!nickRes.ok) {
          send(ws, {
            type: 'nick_status',
            ok: false,
            nickname: ws.nickname,
            message: nickRes.message,
          });
          send(ws, { type: 'room_error', message: nickRes.message });
          return;
        }
        leaveRoom(ws, true);
        removeFromQueue(ws);
        ws.obstaclePref = sanitizeObstaclePref(msg.obstaclePref ?? msg.obstacles);

        const code = generateRoomCode();
        ws.waitingCode = code;
        codeToRoom.set(code, ws);
        send(ws, {
          type: 'nick_status',
          ok: true,
          nickname: nickRes.nickname,
          message: '사용 가능한 닉네임입니다.',
        });
        send(ws, { type: 'room_created', code });
        break;
      }

      case 'room_join': {
        const nickRes = claimNickname(ws, msg.nickname, msg.playerToken, { autoResolve: false });
        if (!nickRes.ok) {
          send(ws, {
            type: 'nick_status',
            ok: false,
            nickname: ws.nickname,
            message: nickRes.message,
          });
          send(ws, { type: 'room_error', message: nickRes.message });
          return;
        }
        const code = String(msg.code || '').replace(/\D/g, '').slice(0, 6);
        const hostWs = codeToRoom.get(code);
        if (!hostWs || hostWs === ws || hostWs.readyState !== WebSocket.OPEN) {
          send(ws, {
            type: 'room_error',
            message: '방 코드를 찾을 수 없거나 이미 시작된 방입니다.',
          });
          return;
        }
        leaveRoom(ws, true);
        removeFromQueue(ws);

        hostWs.waitingCode = null;
        const roomObstacles =
          hostWs.obstaclePref === 'any' ? Math.random() < 0.5 : hostWs.obstaclePref === 'on';
        createMatchedRoom(hostWs, ws, roomObstacles, 'room', code);
        break;
      }

      case 'leave_room': {
        removeFromQueue(ws);
        leaveRoom(ws, true);
        break;
      }

      case 'rps_pick': {
        if (!ws.roomId || !VALID_RPS.has(msg.choice)) return;
        const room = rooms.get(ws.roomId);
        if (!room || room.state !== 'rps') return;
        const idx = ws.playerIndex;
        if (idx !== 0 && idx !== 1) return;
        if (room.rpsChoices[idx] !== null) return;

        room.rpsChoices[idx] = msg.choice;
        const other = room.players[idx === 0 ? 1 : 0];
        send(other, { type: 'rps_opponent_ready' });

        if (room.rpsChoices[0] && room.rpsChoices[1]) {
          finalizeRoomRps(room);
        }
        break;
      }

      case 'shot': {
        if (!ws.roomId) return;
        const room = rooms.get(ws.roomId);
        if (!room || room.state !== 'playing') return;
        const dirX = Number(msg.dirX);
        const dirZ = Number(msg.dirZ);
        const power = Math.max(0.05, Math.min(1, Number(msg.power)));
        if (!Number.isFinite(dirX) || !Number.isFinite(dirZ) || !Number.isFinite(power)) return;
        if (!VALID_STYLES.has(msg.style)) return;

        // Valid shot fired -> stop shot clock & clear AFK counter for shooter!
        clearTurnTimer(room);
        room.turnClockRunning = false;
        room.consecutiveTimeouts[ws.playerIndex] = 0;

        const other = room.players[ws.playerIndex === 0 ? 1 : 0];
        send(other, {
          type: 'shot',
          player: ws.playerIndex,
          dirX,
          dirZ,
          power,
          style: msg.style,
        });
        break;
      }

      case 'state': {
        if (!ws.roomId || ws.playerIndex !== 0) return;
        const room = rooms.get(ws.roomId);
        if (!room) return;

        if (room.state === 'playing') {
          if (msg.phase === 'MOVING') {
            // Host launched or bodies moving -> pause shot clock & clear shooter's AFK count
            if (room.turnClockRunning) {
              clearTurnTimer(room);
              room.turnClockRunning = false;
              const shooter = msg.activePlayer === 1 ? 1 : 0;
              room.consecutiveTimeouts[shooter] = 0;
            }
          } else if (
            (msg.phase === 'AIMING' || msg.phase === 'REMOTE_WAIT') &&
            !room.turnClockRunning
          ) {
            // Turn settled onto next active player -> start fresh 15s shot clock!
            const nextPlayer = msg.activePlayer === 1 ? 1 : 0;
            startTurnClock(room, nextPlayer);
          }
        }

        send(room.players[1], msg);
        break;
      }

      case 'fx': {
        if (!ws.roomId || ws.playerIndex !== 0) return;
        const room = rooms.get(ws.roomId);
        if (!room) return;
        send(room.players[1], msg);
        break;
      }

      case 'round_over': {
        if (!ws.roomId || ws.playerIndex !== 0) return;
        const room = rooms.get(ws.roomId);
        if (!room || room.state !== 'playing') return;
        clearTurnTimer(room);
        room.turnClockRunning = false;

        const winner = msg.winner === 0 || msg.winner === 1 ? msg.winner : null;
        if (winner !== null) {
          room.scores[winner] = (room.scores[winner] || 0) + 1;
        }

        // Check BO3 match win (first to 2 rounds wins!)
        if (winner !== null && room.scores[winner] >= 2) {
          room.state = 'over';
          room.rematchReady = [false, false];
          const loser = winner === 0 ? 1 : 0;
          recordWinStreak(room.players[winner], room.players[loser]);
          const streaks = [room.players[0].winStreak || 0, room.players[1].winStreak || 0];

          send(room.players[1], {
            type: 'match_over',
            winner,
            reason: msg.reason,
            scores: room.scores,
            streaks,
          });
          send(room.players[0], {
            type: 'streaks_update',
            streaks,
          });
          break;
        }

        // Not 2 wins yet -> prepare next BO3 round with fresh desk, obstacles, mirror eraser & loser-first!
        const completedRound = room.roundNumber || 1;
        room.roundNumber = winner === null ? completedRound : completedRound + 1;
        const nextFirstPlayer = winner === null ? (room.activePlayer === 0 ? 1 : 0) : winner === 0 ? 1 : 0;

        room.layoutIndex = Math.floor(Math.random() * 900000) + 1000;
        room.mirrorEraser = pickRandom(ERASER_POOL, room.mirrorEraser);
        room.deskTheme = pickRandom(DESK_THEME_POOL, room.deskTheme);
        if (room.obstacleReason === 'coinflip') {
          room.obstacles = !room.obstacles;
        }
        room.consecutiveTimeouts = [0, 0];
        room.activePlayer = nextFirstPlayer;
        room.state = 'round_break';

        const advancePayload = {
          type: 'round_advance',
          winner,
          reason: msg.reason,
          scores: room.scores,
          completedRound,
          nextRoundNumber: room.roundNumber,
          nextFirstPlayer,
          layoutIndex: room.layoutIndex,
          deskTheme: room.deskTheme,
          mirrorEraser: room.mirrorEraser,
          obstacles: room.obstacles,
        };
        for (let i = 0; i < 2; i++) {
          send(room.players[i], advancePayload);
        }

        // Resume playing & 15s shot clock right after the 2.2s round celebration banner!
        room.turnTimer = setTimeout(() => {
          if (!rooms.has(room.id) || room.state !== 'round_break') return;
          room.state = 'playing';
          startTurnClock(room, nextFirstPlayer);
        }, 2350);
        break;
      }

      case 'match_over': {
        if (!ws.roomId || ws.playerIndex !== 0) return;
        const room = rooms.get(ws.roomId);
        if (!room || room.state === 'over') return;
        clearTurnTimer(room);
        room.state = 'over';
        room.turnClockRunning = false;
        room.rematchReady = [false, false];

        if (Array.isArray(msg.scores) && msg.scores.length === 2) {
          room.scores = [Number(msg.scores[0]) || 0, Number(msg.scores[1]) || 0];
        }

        const winner = msg.winner === 0 || msg.winner === 1 ? msg.winner : null;
        if (winner !== null) {
          const loser = winner === 0 ? 1 : 0;
          recordWinStreak(room.players[winner], room.players[loser]);
        }

        const streaks = [room.players[0].winStreak || 0, room.players[1].winStreak || 0];

        send(room.players[1], {
          type: 'match_over',
          winner,
          reason: msg.reason,
          scores: room.scores,
          streaks,
        });
        send(room.players[0], {
          type: 'streaks_update',
          streaks,
        });
        break;
      }

      case 'rematch_request': {
        if (!ws.roomId) return;
        const room = rooms.get(ws.roomId);
        if (!room) return;
        const idx = ws.playerIndex;
        if (idx !== 0 && idx !== 1) return;

        room.rematchReady[idx] = true;
        const otherIdx = idx === 0 ? 1 : 0;

        if (room.rematchReady[0] && room.rematchReady[1]) {
          room.rematchReady = [false, false];
          // Fresh BO3 match -> reset round scores to 0:0!
          room.scores = [0, 0];
          room.roundNumber = 1;
          room.layoutIndex = Math.floor(Math.random() * 900000) + 1000;
          room.mirrorEraser = pickRandom(ERASER_POOL, room.mirrorEraser);
          room.deskTheme = pickRandom(DESK_THEME_POOL, room.deskTheme);
          if (room.obstacleReason === 'coinflip') {
            room.obstacles = !room.obstacles;
          }

          const streaks = [room.players[0].winStreak || 0, room.players[1].winStreak || 0];
          for (let i = 0; i < 2; i++) {
            send(room.players[i], {
              type: 'rematch_start',
              layoutIndex: room.layoutIndex,
              deskTheme: room.deskTheme,
              mirrorEraser: room.mirrorEraser,
              obstacles: room.obstacles,
              scores: room.scores,
              streaks,
            });
          }
          startRoomRps(room);
        } else {
          send(room.players[otherIdx], { type: 'rematch_offered' });
        }
        break;
      }

      case 'emote': {
        if (!ws.roomId || !VALID_EMOTES.has(msg.text)) return;
        const now = Date.now();
        if (now - ws.lastEmoteAt < 1100) return;
        ws.lastEmoteAt = now;

        const room = rooms.get(ws.roomId);
        if (!room) return;
        const other = room.players[ws.playerIndex === 0 ? 1 : 0];
        send(other, {
          type: 'emote',
          from: ws.playerIndex,
          name: ws.nickname,
          text: msg.text,
        });
        break;
      }
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    removeFromQueue(ws);
    leaveRoom(ws, true);
    if (ws.nickKey) {
      const entry = leaderboardMap.get(ws.nickKey);
      if (entry) entry.currentStreak = 0;
    }
    releaseClientNickname(ws);
    scheduleStatsBroadcast();
  });
});

const heartbeat = setInterval(() => {
  for (const ws of clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

wss.on('close', () => {
  clearInterval(heartbeat);
  clearInterval(queueSweep);
});

server.listen(PORT, HOST, () => {
  console.log(`[Eraser Battle Server] Listening on http://${HOST}:${PORT} (WebSocket /ws ready)`);
});
