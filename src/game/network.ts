import type {
  DeskThemeId,
  EmoteText,
  EraserId,
  HallOfFameChampion,
  LeaderboardEntry,
  NetFxPacket,
  NetStatePacket,
  NickStatusResult,
  ObstaclePref,
  OnlineMatchFound,
  OnlineRoundAdvance,
  PlayerIndex,
  RpsChoice,
  StrikeStyle,
  WinReason,
} from './types';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';

export interface OnlineServerStats {
  online: number;
  waiting: number;
  activeMatches: number;
  champion: HallOfFameChampion | null;
  leaderboard: LeaderboardEntry[];
}

export interface NetworkEvents {
  onConnectionChange: (state: ConnectionState) => void;
  onStats: (stats: OnlineServerStats) => void;
  onNickStatus: (status: NickStatusResult) => void;
  onQueueJoined: (waiting: number) => void;
  onQueueLeft: () => void;
  onRoomCreated: (code: string) => void;
  onRoomError: (message: string) => void;
  onMatchFound: (info: OnlineMatchFound) => void;
  onRpsStart: (timeoutMs: number) => void;
  onRpsOpponentReady: () => void;
  onRpsResult: (choices: [RpsChoice, RpsChoice], winner: PlayerIndex | null) => void;
  onTurnClock: (player: PlayerIndex, durationMs: number) => void;
  onTurnTimeout: (timedOutPlayer: PlayerIndex, nextPlayer: PlayerIndex) => void;
  onRemoteShot: (shot: {
    player: PlayerIndex;
    dirX: number;
    dirZ: number;
    power: number;
    style: StrikeStyle;
  }) => void;
  onStateSync: (packet: NetStatePacket) => void;
  onFxSync: (packet: NetFxPacket) => void;
  onRoundAdvance: (data: OnlineRoundAdvance) => void;
  onRemoteMatchOver: (data: {
    winner: PlayerIndex | null;
    reason: WinReason;
    scores: [number, number];
    streaks?: [number, number];
  }) => void;
  onStreaksUpdate: (streaks: [number, number]) => void;
  onRematchOffered: () => void;
  onRematchStart: (data: {
    layoutIndex: number;
    deskTheme: DeskThemeId;
    mirrorEraser: EraserId;
    obstacles: boolean;
    scores: [number, number];
    streaks?: [number, number];
  }) => void;
  onOpponentLeft: (myStreak?: number) => void;
  onEmote: (data: { from: PlayerIndex; name: string; text: EmoteText }) => void;
}

/**
 * Resolves the WebSocket URL automatically:
 * 1. Explicit VITE_WS_URL env var (if frontend & WS server are deployed separately)
 * 2. Same-origin ws(s)://<host>/ws (works in Vite dev proxy AND single-repo Render/Fly deploy!)
 */
function resolveWsUrl(): string {
  const custom = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_WS_URL;
  if (custom && custom.trim()) return custom.trim();
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export class OnlineClient {
  private ws: WebSocket | null = null;
  private state: ConnectionState = 'disconnected';
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private shouldStayConnected = false;
  private readonly events: NetworkEvents;

  constructor(events: NetworkEvents) {
    this.events = events;
  }

  public getState(): ConnectionState {
    return this.state;
  }

  public connect(): void {
    this.shouldStayConnected = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.setState('connecting');
    const url = resolveWsUrl();

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.reconnectAttempt = 0;
        this.setState('connected');
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          this.handleMessage(msg);
        } catch {
          // Ignore malformed frame
        }
      });

      ws.addEventListener('close', () => {
        if (this.ws === ws) {
          this.ws = null;
        }
        this.setState('disconnected');
        if (this.shouldStayConnected) {
          this.scheduleReconnect();
        }
      });

      ws.addEventListener('error', () => {
        // Close event handles reconnect cleanly
      });
    } catch {
      this.setState('disconnected');
      if (this.shouldStayConnected) {
        this.scheduleReconnect();
      }
    }
  }

  public disconnect(): void {
    this.shouldStayConnected = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.setState('disconnected');
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    const delayMs = Math.min(8000, 1200 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt++;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldStayConnected) {
        this.connect();
      }
    }, delayMs);
  }

  private setState(next: ConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.events.onConnectionChange(next);
  }

  private send(payload: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  public setNickname(nickname: string, playerToken: string, autoResolve = false): boolean {
    return this.send({ type: 'set_nickname', nickname, playerToken, autoResolve });
  }

  public joinQueue(nickname: string, obstaclePref: ObstaclePref, playerToken: string): boolean {
    return this.send({ type: 'queue_join', nickname, obstaclePref, playerToken });
  }

  public leaveQueue(): void {
    this.send({ type: 'queue_leave' });
  }

  public createRoom(nickname: string, obstaclePref: ObstaclePref, playerToken: string): boolean {
    return this.send({ type: 'room_create', nickname, obstaclePref, playerToken });
  }

  public joinRoom(code: string, nickname: string, playerToken: string): boolean {
    return this.send({ type: 'room_join', code, nickname, playerToken });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
  }

  public sendRpsPick(choice: RpsChoice): void {
    this.send({ type: 'rps_pick', choice });
  }

  public sendShot(dirX: number, dirZ: number, power: number, style: StrikeStyle): void {
    this.send({ type: 'shot', dirX, dirZ, power, style });
  }

  public sendState(packet: NetStatePacket): void {
    this.send(packet);
  }

  public sendFx(packet: NetFxPacket): void {
    this.send(packet);
  }

  public sendRoundOver(winner: PlayerIndex | null, reason: WinReason): void {
    this.send({ type: 'round_over', winner, reason });
  }

  public sendMatchOver(
    winner: PlayerIndex | null,
    reason: WinReason,
    scores: [number, number]
  ): void {
    this.send({ type: 'match_over', winner, reason, scores });
  }

  public requestRematch(): void {
    this.send({ type: 'rematch_request' });
  }

  public sendEmote(text: EmoteText): void {
    this.send({ type: 'emote', text });
  }

  private handleMessage(msg: Record<string, unknown>): void {
    switch (msg.type) {
      case 'welcome':
      case 'stats': {
        const rawChamp = msg.champion as HallOfFameChampion | null | undefined;
        const rawBoard = Array.isArray(msg.leaderboard)
          ? (msg.leaderboard as Record<string, unknown>[])
          : [];
        const leaderboard: LeaderboardEntry[] = rawBoard
          .filter((e) => e && typeof e.name === 'string')
          .map((e) => ({
            name: String(e.name),
            currentStreak: Number(e.currentStreak) || 0,
            bestStreak: Number(e.bestStreak) || 0,
            wins: Number(e.wins) || 0,
            online: Boolean(e.online),
          }));

        this.events.onStats({
          online: Number(msg.online) || 1,
          waiting: Number(msg.waiting) || 0,
          activeMatches: Number(msg.activeMatches) || 0,
          champion:
            rawChamp && typeof rawChamp.name === 'string' && Number(rawChamp.streak) > 0
              ? {
                  name: rawChamp.name,
                  streak: Number(rawChamp.streak),
                  currentStreak: Number(rawChamp.currentStreak) || 0,
                  online: Boolean(rawChamp.online),
                }
              : null,
          leaderboard,
        });
        break;
      }
      case 'nick_status':
        this.events.onNickStatus({
          ok: Boolean(msg.ok),
          nickname: String(msg.nickname || ''),
          autoRenamed: Boolean(msg.autoRenamed),
          message: String(msg.message || ''),
        });
        break;
      case 'queue_joined':
        this.events.onQueueJoined(Number(msg.waiting) || 1);
        break;
      case 'queue_left':
        this.events.onQueueLeft();
        break;
      case 'room_created':
        this.events.onRoomCreated(String(msg.code || ''));
        break;
      case 'room_error':
        this.events.onRoomError(String(msg.message || '방 입장에 실패했습니다.'));
        break;
      case 'match_found':
        this.events.onMatchFound(msg as unknown as OnlineMatchFound);
        break;
      case 'rps_start':
        this.events.onRpsStart(Number(msg.timeoutMs) || 10000);
        break;
      case 'rps_opponent_ready':
        this.events.onRpsOpponentReady();
        break;
      case 'rps_result':
        this.events.onRpsResult(
          msg.choices as [RpsChoice, RpsChoice],
          msg.winner === 0 || msg.winner === 1 ? msg.winner : null
        );
        break;
      case 'turn_clock':
        this.events.onTurnClock(msg.player === 1 ? 1 : 0, Number(msg.durationMs) || 15000);
        break;
      case 'turn_timeout':
        this.events.onTurnTimeout(
          msg.timedOutPlayer === 1 ? 1 : 0,
          msg.nextPlayer === 1 ? 1 : 0
        );
        break;
      case 'shot':
        this.events.onRemoteShot({
          player: msg.player === 1 ? 1 : 0,
          dirX: Number(msg.dirX) || 1,
          dirZ: Number(msg.dirZ) || 0,
          power: Number(msg.power) || 0.5,
          style: (msg.style as StrikeStyle) || 'push',
        });
        break;
      case 'state':
        this.events.onStateSync(msg as unknown as NetStatePacket);
        break;
      case 'fx':
        this.events.onFxSync(msg as unknown as NetFxPacket);
        break;
      case 'round_advance':
        this.events.onRoundAdvance(msg as unknown as OnlineRoundAdvance);
        break;
      case 'match_over':
        this.events.onRemoteMatchOver({
          winner: msg.winner === 0 || msg.winner === 1 ? msg.winner : null,
          reason: (msg.reason as WinReason) || 'ringout',
          scores: (msg.scores as [number, number]) || [0, 0],
          streaks: Array.isArray(msg.streaks) ? (msg.streaks as [number, number]) : undefined,
        });
        break;
      case 'streaks_update':
        if (Array.isArray(msg.streaks) && msg.streaks.length === 2) {
          this.events.onStreaksUpdate([Number(msg.streaks[0]) || 0, Number(msg.streaks[1]) || 0]);
        }
        break;
      case 'rematch_offered':
        this.events.onRematchOffered();
        break;
      case 'rematch_start':
        this.events.onRematchStart({
          layoutIndex: Number(msg.layoutIndex) || 0,
          deskTheme: (msg.deskTheme as DeskThemeId) || 'classic_wood',
          mirrorEraser: (msg.mirrorEraser as EraserId) || 'aing',
          obstacles: Boolean(msg.obstacles),
          scores: (msg.scores as [number, number]) || [0, 0],
          streaks: Array.isArray(msg.streaks) ? (msg.streaks as [number, number]) : undefined,
        });
        break;
      case 'opponent_left':
        this.events.onOpponentLeft(
          typeof msg.myStreak === 'number' ? msg.myStreak : undefined
        );
        break;
      case 'emote':
        this.events.onEmote({
          from: msg.from === 1 ? 1 : 0,
          name: String(msg.name || '상대'),
          text: (msg.text as EmoteText) || '레전드 ㅋㅋ',
        });
        break;
    }
  }
}
