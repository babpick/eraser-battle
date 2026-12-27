import * as THREE from 'three';
import {
  BO3_WINS_REQUIRED,
  DESK,
  DESK_THEMES,
  MAX_TURN_DURATION,
  STACK_WIN_SECONDS,
  type AimState,
  type CameraViewMode,
  type CompactPose,
  type DeskThemeId,
  type ImpactSoundMaterial,
  type MatchConfig,
  type MatchResult,
  type NetFxPacket,
  type NetStatePacket,
  type ObstacleKind,
  type PlayerIndex,
  type RoundResult,
  type StackStatus,
  type StrikeStyle,
  type TurnPhase,
  type WinReason,
} from './types';
import { ERASER_SPECS } from './erasers';
import {
  AimVisualizer,
  ImpactParticles,
  createClassroomScene,
  createEraserMesh,
  createObstacleMesh,
  type ClassroomDeskRig,
} from './models';
import { PhysicsWorld, computeStrikeKinematics } from './physics';
import { CameraRig } from './camera';
import { PointerControls } from './controls';
import { SoundSynth } from './audio';
import { computeAIShot, type AIShotPlan } from './ai';

export interface EngineCallbacks {
  onTurnChanged: (player: PlayerIndex, phase: TurnPhase) => void;
  onAimChanged: (aim: AimState) => void;
  onStackProgress: (status: StackStatus) => void;
  onToast: (message: string, accent?: 'neutral' | 'warn' | 'win') => void;
  onRoundOver: (result: RoundResult) => void;
  onMatchOver: (result: MatchResult) => void;
  onStyleSynced: (style: StrikeStyle) => void;
  // Online network emitters (wired in main.ts to OnlineClient)
  onSendShot?: (dirX: number, dirZ: number, power: number, style: StrikeStyle) => void;
  onSendNetState?: (packet: NetStatePacket) => void;
  onSendNetFx?: (packet: NetFxPacket) => void;
  onSendRoundOver?: (winner: PlayerIndex | null, reason: WinReason) => void;
  onSendMatchOver?: (winner: PlayerIndex | null, reason: WinReason, scores: [number, number]) => void;
}

const PLAYER_COLORS: [string, string] = ['#2563eb', '#e11d48'];

interface PoseTarget {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraRig: CameraRig;
  private readonly physics: PhysicsWorld;
  private readonly aimVis: AimVisualizer;
  private readonly particles: ImpactParticles;
  private readonly controls: PointerControls;
  public readonly audio: SoundSynth;
  private readonly cb: EngineCallbacks;

  private readonly deskRig: ClassroomDeskRig;
  private dynamicGroup = new THREE.Group();
  private eraserMeshes: [THREE.Group | null, THREE.Group | null] = [null, null];
  private obstacleMeshes: { uid: string; kind: ObstacleKind; mesh: THREE.Group }[] = [];

  private config: MatchConfig = {
    mode: 'ai',
    difficulty: 'normal',
    erasers: ['aing', 'jumbo'],
    obstacles: true,
    deskTheme: 'classic_wood',
  };

  private scores: [number, number] = [0, 0];
  private roundNumber = 1;
  private activePlayer: PlayerIndex = 0;
  private phase: TurnPhase = 'IDLE';
  private selectedStyle: StrikeStyle = 'push';
  private lastLayoutName: string | null = null;

  // Online role (null = offline AI/local, 0 = host authoritative, 1 = guest interpolated)
  private onlineRole: PlayerIndex | null = null;
  private netSyncAccum = 0;
  private guestEraserTargets: [PoseTarget | null, PoseTarget | null] = [null, null];
  private guestObsTargets: Map<string, PoseTarget> = new Map();
  private guestLastTickBucket = -1;

  private turnElapsed = 0;
  private settledHoldTime = 0;

  // Stack-on (올라타기) tracking
  private stackTopPlayer: PlayerIndex | null = null;
  private stackElapsed = 0;
  private stackGrace = 0;
  private lastTickBucket = -1;

  // AI thinking animation
  private aiTimer = 0;
  private aiPlannedShot: AIShotPlan | null = null;

  // Frame loop
  private rafId = 0;
  private lastFrameMs = 0;
  private resizeTimer: number | null = null;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.cb = callbacks;
    this.audio = new SoundSynth();

    // 1. Mobile & Laptop-optimized Three.js WebGLRenderer (60fps target)
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 768);
    this.renderer = new THREE.WebGLRenderer({
      antialias: !isCoarsePointer,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 1.75)
    );
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 2. Warm 2000s Afternoon Classroom Scene & Lighting
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f3dec0');
    this.scene.fog = new THREE.Fog('#f3dec0', 22, 54);

    const hemiLight = new THREE.HemisphereLight('#fff6e5', '#b07b46', 0.92);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff0d2', 1.65);
    sunLight.position.set(8.5, 14.5, 6.2);
    sunLight.castShadow = true;
    const shadowRes = isCoarsePointer ? 512 : 1024;
    sunLight.shadow.mapSize.width = shadowRes;
    sunLight.shadow.mapSize.height = shadowRes;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 36;
    const d = 8.4;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0007;
    sunLight.shadow.normalBias = 0.025;
    this.scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight('#dbeafe', 0.38);
    fillLight.position.set(-9, 7, -5);
    this.scene.add(fillLight);

    this.deskRig = createClassroomScene(this.config.deskTheme);
    this.scene.add(this.deskRig.root);
    this.scene.add(this.dynamicGroup);

    this.aimVis = new AimVisualizer();
    this.scene.add(this.aimVis.root);
    this.particles = new ImpactParticles();
    this.scene.add(this.particles.group);

    this.cameraRig = new CameraRig();

    this.physics = new PhysicsWorld((impact) => {
      if (this.isOnlineGuest()) return;
      this.playImpactVisuals(impact.kind, impact.intensity, impact.position);
      if (this.isOnlineHost()) {
        this.cb.onSendNetFx?.({
          type: 'fx',
          kind: impact.kind,
          intensity: round3(impact.intensity),
          x: round3(impact.position.x),
          y: round3(impact.position.y),
          z: round3(impact.position.z),
        });
      }
    });

    this.controls = new PointerControls(this.renderer.domElement, {
      canAim: () => this.canLocalPlayerAim(),
      getStyle: () => this.selectedStyle,
      getDragBasis: () => this.cameraRig.getDragBasisXZ(),
      getOverdriveTremorRad: () => this.getOverdriveTremorRad(),
      onFirstPointerDown: () => this.audio.unlock(),
      onAimChange: (aim) => this.handleAimChange(aim),
      onLaunch: (dirX, dirZ, power, style) => this.handleLocalLaunch(dirX, dirZ, power, style),
    });

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.addEventListener('resize', this.handleResize);

    this.setupRound(this.config, false);
    this.handleResize(true);

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public isOnlineHost(): boolean {
    return this.config.mode === 'online' && this.onlineRole === 0;
  }

  public isOnlineGuest(): boolean {
    return this.config.mode === 'online' && this.onlineRole === 1;
  }

  public getOnlineRole(): PlayerIndex | null {
    return this.onlineRole;
  }

  public updateConfigStreaks(streaks: [number, number]): void {
    this.config.playerStreaks = [streaks[0], streaks[1]];
  }

  public getConfig(): MatchConfig {
    return {
      ...this.config,
      erasers: [this.config.erasers[0], this.config.erasers[1]],
      playerNames: this.config.playerNames
        ? [this.config.playerNames[0], this.config.playerNames[1]]
        : undefined,
      playerStreaks: this.config.playerStreaks
        ? [this.config.playerStreaks[0], this.config.playerStreaks[1]]
        : undefined,
    };
  }

  public getScores(): [number, number] {
    return [this.scores[0], this.scores[1]];
  }

  public getRoundNumber(): number {
    return this.roundNumber;
  }

  public getLastLayoutName(): string | null {
    return this.lastLayoutName;
  }

  public setStrikeStyle(style: StrikeStyle): void {
    this.selectedStyle = style;
    this.audio.playUiClick();
    this.cb.onStyleSynced(style);
  }

  public toggleCameraView(): CameraViewMode {
    this.audio.playUiClick();
    return this.cameraRig.toggleViewMode();
  }

  /**
   * Builds the round board and enters 'RPS' phase so players decide first turn via 가위바위보!
   */
  public prepareRoundForRps(
    config: MatchConfig,
    options?: {
      resetScore?: boolean;
      onlineRole?: PlayerIndex | null;
      syncedScores?: [number, number];
    }
  ): void {
    this.config = {
      ...config,
      erasers: [config.erasers[0], config.erasers[1]],
      playerNames: config.playerNames
        ? [config.playerNames[0], config.playerNames[1]]
        : undefined,
    };
    this.onlineRole = options?.onlineRole ?? null;
    this.roundNumber = 1;
    if (options?.syncedScores) {
      this.scores = [options.syncedScores[0], options.syncedScores[1]];
    } else if (options?.resetScore) {
      this.scores = [0, 0];
    }

    this.setupRound(this.config, true);
    this.phase = 'RPS';
    this.aimVis.hideAim();
    this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[0]);
    this.cb.onTurnChanged(0, 'RPS');
  }

  /**
   * Starts round 2 or 3 of a BO3 match immediately (loser goes first!) without replaying RPS.
   */
  public startNextBo3Round(
    config: MatchConfig,
    firstPlayer: PlayerIndex,
    roundNumber: number,
    syncedScores?: [number, number]
  ): void {
    this.config = {
      ...config,
      erasers: [config.erasers[0], config.erasers[1]],
      playerNames: config.playerNames
        ? [config.playerNames[0], config.playerNames[1]]
        : undefined,
      playerStreaks: config.playerStreaks
        ? [config.playerStreaks[0], config.playerStreaks[1]]
        : undefined,
    };
    this.roundNumber = roundNumber;
    if (syncedScores) {
      this.scores = [syncedScores[0], syncedScores[1]];
    }

    this.setupRound(this.config, true);
    const deskLabel = DESK_THEMES[this.config.deskTheme].name;
    if (this.lastLayoutName) {
      this.cb.onToast(`🎨 ${deskLabel}\n📐 ${this.lastLayoutName}`, 'neutral');
    } else {
      this.cb.onToast(`🎨 ${deskLabel} · 순수 책상 대결!`, 'neutral');
    }
    this.beginTurn(firstPlayer);
    if (this.isOnlineHost()) {
      this.emitHostStatePacket();
    }
  }

  /** Puts Guest cleanly into ROUND_BREAK state during online BO3 celebration */
  public enterOnlineRoundBreak(scores: [number, number], reason: WinReason): void {
    this.phase = 'ROUND_BREAK';
    this.scores = [scores[0], scores[1]];
    this.controls.cancelActiveDrag();
    this.aimVis.hideAim();
    this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[0]);
    this.cb.onStackProgress({ active: false, topPlayer: null, elapsed: 0, required: STACK_WIN_SECONDS });

    if (reason === 'ringout' || reason === 'self_ringout' || reason === 'double_ringout') {
      this.audio.playFall();
    }
    this.audio.playMatchFound();
    this.cb.onTurnChanged(this.activePlayer, 'ROUND_BREAK');
  }

  /**
   * Starts active play right after 가위바위보 decides the first player!
   */
  public beginMatchAfterRps(firstPlayer: PlayerIndex): void {
    if (this.phase !== 'RPS') return;
    const deskLabel = DESK_THEMES[this.config.deskTheme].name;
    if (this.lastLayoutName) {
      this.cb.onToast(`🎨 ${deskLabel}\n📐 ${this.lastLayoutName}`, 'neutral');
    } else {
      this.cb.onToast(`🎨 ${deskLabel} · 순수 책상 대결!`, 'neutral');
    }
    this.beginTurn(firstPlayer);
    if (this.isOnlineHost()) {
      this.emitHostStatePacket();
    }
  }

  public previewConfig(config: MatchConfig): void {
    this.onlineRole = null;
    this.config = {
      ...config,
      erasers: [config.erasers[0], config.erasers[1]],
    };
    this.setupRound(this.config, false);
  }

  public returnToSetup(): void {
    this.controls.cancelActiveDrag();
    this.onlineRole = null;
    this.phase = 'IDLE';
    this.aimVis.hideAim();
    this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[0]);
    this.resetStackState();
    this.cb.onTurnChanged(this.activePlayer, this.phase);
  }

  // ============================================================
  // Online Network Receivers
  // ============================================================

  /** Host receives Guest's launch command and executes it in authoritative physics */
  public applyRemoteShot(
    player: PlayerIndex,
    dirX: number,
    dirZ: number,
    power: number,
    style: StrikeStyle
  ): void {
    if (!this.isOnlineHost()) return;
    if (this.phase !== 'REMOTE_WAIT' || this.activePlayer !== player) return;
    this.executeLaunch(player, dirX, dirZ, power, style);
  }

  /** Guest receives Host's 20Hz authoritative state snapshot */
  public applyRemoteState(packet: NetStatePacket): void {
    if (!this.isOnlineGuest()) return;

    for (let i = 0; i < 2; i++) {
      const p = packet.erasers[i];
      if (!p) continue;
      const target = this.guestEraserTargets[i];
      if (!target) {
        this.guestEraserTargets[i] = {
          pos: new THREE.Vector3(p[0], p[1], p[2]),
          quat: new THREE.Quaternion(p[3], p[4], p[5], p[6]),
        };
      } else {
        target.pos.set(p[0], p[1], p[2]);
        target.quat.set(p[3], p[4], p[5], p[6]);
      }
    }

    for (const obs of packet.obstacles) {
      const p = obs.pose;
      const existing = this.guestObsTargets.get(obs.uid);
      if (!existing) {
        this.guestObsTargets.set(obs.uid, {
          pos: new THREE.Vector3(p[0], p[1], p[2]),
          quat: new THREE.Quaternion(p[3], p[4], p[5], p[6]),
        });
      } else {
        existing.pos.set(p[0], p[1], p[2]);
        existing.quat.set(p[3], p[4], p[5], p[6]);
      }
    }

    // Sync stack-on countdown gauge + tick sound on Guest
    this.cb.onStackProgress(packet.stack);
    if (packet.stack.active) {
      const bucket = Math.floor(packet.stack.elapsed / 0.25);
      if (bucket > this.guestLastTickBucket && packet.stack.elapsed < STACK_WIN_SECONDS) {
        this.guestLastTickBucket = bucket;
        this.audio.playStackTick(packet.stack.elapsed / STACK_WIN_SECONDS);
      }
    } else {
      this.guestLastTickBucket = -1;
    }

    // Sync turn & phase (never overwrite active RPS or ROUND_BREAK overlays!)
    if (
      this.phase !== 'GAME_OVER' &&
      this.phase !== 'IDLE' &&
      this.phase !== 'RPS' &&
      this.phase !== 'ROUND_BREAK'
    ) {
      const prevPhase = this.phase;
      const prevPlayer = this.activePlayer;
      this.activePlayer = packet.activePlayer;

      if (packet.phase === 'MOVING') {
        this.phase = 'MOVING';
        this.aimVis.hideAim();
        this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[this.activePlayer]);
      } else {
        this.phase = packet.activePlayer === 1 ? 'AIMING' : 'REMOTE_WAIT';
      }

      if (prevPhase !== this.phase || prevPlayer !== this.activePlayer) {
        this.cb.onTurnChanged(this.activePlayer, this.phase);
      }
    }
  }

  /** Guest receives collision/flick audio & particle FX from Host */
  public applyRemoteFx(fx: NetFxPacket): void {
    if (!this.isOnlineGuest()) return;
    if (fx.kind === 'toast') {
      if (fx.toast) this.cb.onToast(fx.toast, 'warn');
      return;
    }
    const pos = new THREE.Vector3(fx.x, fx.y, fx.z);
    if (fx.kind === 'flick') {
      const style = fx.style ?? 'push';
      // Guest already played its own flick sound locally with 0ms latency; only play Host's flick here!
      if (fx.shooter !== 1) {
        this.audio.playFlick(style, fx.intensity, Boolean(fx.isModded));
      }
      this.particles.spawn(
        pos,
        7,
        style === 'jump' ? '#bae6fd' : style === 'spin' ? '#f5d0fe' : '#fde68a',
        2.8
      );
      if (fx.toast) this.cb.onToast(fx.toast, 'neutral');
    } else {
      this.playImpactVisuals(fx.kind, fx.intensity, pos);
    }
  }

  /** Handles server-authoritative 15s turn timeout by safely skipping to nextPlayer */
  public applyServerTurnTimeout(nextPlayer: PlayerIndex): void {
    if (this.config.mode !== 'online') return;
    if (this.phase === 'IDLE' || this.phase === 'GAME_OVER') return;
    this.controls.cancelActiveDrag();
    this.aimVis.hideAim();
    this.beginTurn(nextPlayer);
    if (this.isOnlineHost()) {
      this.emitHostStatePacket();
    }
  }

  /** Receives authoritative match result (Guest for normal wins, BOTH Host & Guest for AFK forfeit) */
  public applyRemoteMatchOver(
    winner: PlayerIndex | null,
    reason: WinReason,
    scores: [number, number]
  ): void {
    if (!this.isOnlineGuest() && reason !== 'afk_forfeit') return;
    if (this.phase === 'GAME_OVER') return;
    this.phase = 'GAME_OVER';
    this.scores = [scores[0], scores[1]];
    this.controls.cancelActiveDrag();
    this.aimVis.hideAim();
    this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[0]);
    this.cb.onStackProgress({ active: false, topPlayer: null, elapsed: 0, required: STACK_WIN_SECONDS });

    if (reason === 'ringout' || reason === 'self_ringout' || reason === 'double_ringout') {
      this.audio.playFall();
      if (winner !== null) {
        window.setTimeout(() => this.audio.playSchoolBell(), 420);
      }
    } else if (reason === 'stack' || reason === 'afk_forfeit') {
      this.audio.playSchoolBell();
    }

    this.cb.onMatchOver({ winner, reason, scores: [this.scores[0], this.scores[1]] });
  }

  /** Called when online opponent disconnects mid-match */
  public handleOpponentLeft(): void {
    if (this.config.mode !== 'online') return;
    if (this.phase === 'IDLE' || this.phase === 'GAME_OVER') return;
    const myRole = this.onlineRole ?? 0;
    this.phase = 'GAME_OVER';
    this.controls.cancelActiveDrag();
    this.aimVis.hideAim();
    this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[0]);
    this.resetStackState();
    this.scores[myRole] += 1;
    this.audio.playSchoolBell();
    this.cb.onToast('🏃 상대가 도망쳤습니다! 부전승!', 'win');
    this.cb.onMatchOver({
      winner: myRole,
      reason: 'opponent_left',
      scores: [this.scores[0], this.scores[1]],
    });
  }

  // ============================================================
  // Internal Helpers
  // ============================================================

  private canLocalPlayerAim(): boolean {
    if (this.phase !== 'AIMING') return false;
    if (this.config.mode === 'online') {
      return this.onlineRole === this.activePlayer;
    }
    return true;
  }

  private getOverdriveTremorRad(): number {
    if (this.config.mode === 'online') return THREE.MathUtils.degToRad(4.2);
    if (this.config.mode === 'local') return THREE.MathUtils.degToRad(3.2);
    if (this.config.difficulty === 'easy') return 0;
    if (this.config.difficulty === 'normal') return THREE.MathUtils.degToRad(4.0);
    return THREE.MathUtils.degToRad(7.2);
  }

  private getAimAssistLevel(): 'full' | 'partial' | 'pro' {
    if (this.config.mode === 'online') return 'partial';
    if (this.config.mode === 'local') return 'full';
    if (this.config.difficulty === 'easy') return 'full';
    if (this.config.difficulty === 'normal') return 'partial';
    return 'pro';
  }

  private playImpactVisuals(
    kind: ImpactSoundMaterial,
    intensity: number,
    pos: THREE.Vector3
  ): void {
    this.audio.playImpact(kind, intensity);
    if (kind === 'eraser') {
      this.particles.spawn(pos, 8, '#f8fafc', 3.4);
      if (intensity > 0.32) {
        this.cameraRig.addShake(intensity * 0.14);
      }
    } else if (kind === 'metal') {
      this.particles.spawn(pos, 6, '#e2e8f0', 2.8);
    } else if (kind === 'plastic' || kind === 'wood_prop') {
      this.particles.spawn(pos, 5, '#fef3c7', 2.4);
    } else if (intensity > 0.35) {
      this.particles.spawn(pos, 4, '#f5e1c0', 2.0);
    }
  }

  public applyDeskTheme(theme: DeskThemeId): void {
    this.deskRig.applyTheme(theme);
    const bg = new THREE.Color(DESK_THEMES[theme].bgColor);
    this.scene.background = bg;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(bg);
    }
  }

  private disposeObject3D(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (!m) continue;
        if ('map' in m && m.map instanceof THREE.Texture) {
          m.map.dispose();
        }
        m.dispose();
      }
    });
  }

  private setupRound(config: MatchConfig, advanceLayout: boolean): void {
    this.controls.cancelActiveDrag();
    this.applyDeskTheme(config.deskTheme);

    while (this.dynamicGroup.children.length > 0) {
      const child = this.dynamicGroup.children[0];
      this.dynamicGroup.remove(child);
      this.disposeObject3D(child);
    }
    this.eraserMeshes = [null, null];
    this.obstacleMeshes = [];
    this.guestEraserTargets = [null, null];
    this.guestObsTargets.clear();
    this.guestLastTickBucket = -1;

    const spec0 = ERASER_SPECS[config.erasers[0]];
    const spec1 = ERASER_SPECS[config.erasers[1]];

    this.lastLayoutName = this.physics.setupMatch(
      [spec0, spec1],
      config.obstacles,
      advanceLayout,
      config.layoutIndex
    );

    const p1Badge = config.mode === 'online' ? (this.onlineRole === 0 ? '나' : '상대') : '1P';
    const p2Badge =
      config.mode === 'online'
        ? this.onlineRole === 1
          ? '나'
          : '상대'
        : config.mode === 'ai'
        ? 'AI'
        : '2P';

    const mesh0 = createEraserMesh(spec0, p1Badge, PLAYER_COLORS[0]);
    const mesh1 = createEraserMesh(spec1, p2Badge, PLAYER_COLORS[1]);
    this.eraserMeshes = [mesh0, mesh1];
    this.dynamicGroup.add(mesh0, mesh1);

    if (config.obstacles) {
      for (const obs of this.physics.obstacles) {
        const mesh = createObstacleMesh(obs.kind);
        this.obstacleMeshes.push({ uid: obs.uid, kind: obs.kind, mesh });
        this.dynamicGroup.add(mesh);
      }
    }

    this.syncMeshesFromPhysics();
    this.resetStackState();
    this.aimVis.hideAim();

    this.activePlayer = 0;
    this.turnElapsed = 0;
    this.settledHoldTime = 0;
    this.aiPlannedShot = null;
    this.netSyncAccum = 0;
  }

  private beginTurn(player: PlayerIndex): void {
    this.activePlayer = player;
    this.turnElapsed = 0;
    this.settledHoldTime = 0;
    this.aimVis.hideAim();

    if (this.config.mode === 'online') {
      this.phase = this.onlineRole === player ? 'AIMING' : 'REMOTE_WAIT';
      this.cb.onTurnChanged(player, this.phase);
      return;
    }

    const isAI = this.config.mode === 'ai' && player === 1;
    if (isAI) {
      this.phase = 'AI_THINKING';
      this.aiTimer = 0;
      const snapshot = this.physics.captureSnapshot();
      const aiSpec = this.physics.eraserSpecs[1];
      const plSpec = this.physics.eraserSpecs[0];
      if (snapshot && aiSpec && plSpec) {
        this.aiPlannedShot = computeAIShot({
          difficulty: this.config.difficulty,
          playerPose: snapshot.erasers[0],
          aiPose: snapshot.erasers[1],
          aiSpec,
          playerSpec: plSpec,
          obstacles: snapshot.obstacles,
        });
      }
      this.cb.onTurnChanged(player, this.phase);
    } else {
      this.phase = 'AIMING';
      this.cb.onTurnChanged(player, this.phase);
    }
  }

  private handleLocalLaunch(
    dirX: number,
    dirZ: number,
    power: number,
    style: StrikeStyle
  ): void {
    if (this.isOnlineGuest()) {
      this.aimVis.hideAim();
      this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[1]);
      this.audio.playFlick(style, power, this.config.erasers[1] === 'modded');
      this.phase = 'MOVING';
      this.cb.onTurnChanged(1, 'MOVING');
      this.cb.onSendShot?.(dirX, dirZ, power, style);
      return;
    }

    this.executeLaunch(this.activePlayer, dirX, dirZ, power, style);
  }

  private handleAimChange(aim: AimState): void {
    this.cb.onAimChanged(aim);

    if (!aim.active || aim.cancelled || !this.canLocalPlayerAim()) {
      this.aimVis.hideAim();
      return;
    }

    const spec = ERASER_SPECS[this.config.erasers[this.activePlayer]];
    const mesh = this.eraserMeshes[this.activePlayer];
    const body = this.physics.eraserBodies[this.activePlayer];
    if (!spec) return;

    const origin =
      this.isOnlineGuest() && mesh
        ? mesh.position.clone()
        : body
        ? new THREE.Vector3(body.position.x, body.position.y, body.position.z)
        : new THREE.Vector3();

    const { linearVelocity } = computeStrikeKinematics(
      spec,
      aim.dirX,
      aim.dirZ,
      aim.power,
      aim.style
    );

    this.aimVis.updateAim({
      origin,
      dirX: aim.dirX,
      dirZ: aim.dirZ,
      power: aim.power,
      style: aim.style,
      predictedVel: linearVelocity,
      cancelled: aim.cancelled,
      overdrive: aim.overdrive,
      assistLevel: this.getAimAssistLevel(),
    });
  }

  private executeLaunch(
    player: PlayerIndex,
    dirX: number,
    dirZ: number,
    power: number,
    style: StrikeStyle
  ): void {
    this.aimVis.hideAim();
    this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[player]);
    const isModded = this.config.erasers[player] === 'modded';
    this.physics.launchEraser(player, dirX, dirZ, power, style);
    this.audio.playFlick(style, power, isModded);

    const body = this.physics.eraserBodies[player];
    const fxPos = body
      ? new THREE.Vector3(body.position.x, Math.max(0.05, body.position.y - 0.1), body.position.z)
      : new THREE.Vector3();

    this.particles.spawn(
      fxPos,
      7,
      style === 'jump' ? '#bae6fd' : style === 'spin' ? '#f5d0fe' : '#fde68a',
      2.8
    );

    const label =
      style === 'push' ? '탁! 밀치기!' : style === 'jump' ? '깡충! 점프 치기!' : '휘리릭! 모서리 스핀!';
    this.cb.onToast(label, 'neutral');

    if (this.isOnlineHost()) {
      this.cb.onSendNetFx?.({
        type: 'fx',
        kind: 'flick',
        shooter: player,
        intensity: round3(power),
        x: round3(fxPos.x),
        y: round3(fxPos.y),
        z: round3(fxPos.z),
        style,
        isModded,
        toast: label,
      });
    }

    this.phase = 'MOVING';
    this.turnElapsed = 0;
    this.settledHoldTime = 0;
    this.netSyncAccum = 0;
    this.cb.onTurnChanged(player, this.phase);

    if (this.isOnlineHost()) {
      this.emitHostStatePacket();
    }
  }

  private emitHostStatePacket(): void {
    const b0 = this.physics.eraserBodies[0];
    const b1 = this.physics.eraserBodies[1];
    if (!b0 || !b1) return;

    const pack = (b: { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number } }): CompactPose => [
      round3(b.position.x),
      round3(b.position.y),
      round3(b.position.z),
      round3(b.quaternion.x),
      round3(b.quaternion.y),
      round3(b.quaternion.z),
      round3(b.quaternion.w),
    ];

    const packet: NetStatePacket = {
      type: 'state',
      erasers: [pack(b0), pack(b1)],
      obstacles: this.physics.obstacles.map((o) => ({
        uid: o.uid,
        kind: o.kind,
        pose: pack(o.body),
      })),
      phase: this.phase === 'MOVING' ? 'MOVING' : this.activePlayer === 0 ? 'AIMING' : 'REMOTE_WAIT',
      activePlayer: this.activePlayer,
      stack: {
        active: this.stackTopPlayer !== null && this.stackElapsed > 0,
        topPlayer: this.stackTopPlayer,
        elapsed: round3(Math.min(STACK_WIN_SECONDS, this.stackElapsed)),
        required: STACK_WIN_SECONDS,
      },
    };
    this.cb.onSendNetState?.(packet);
  }

  private resetStackState(): void {
    const wasActive = this.stackTopPlayer !== null || this.stackElapsed > 0;
    this.stackTopPlayer = null;
    this.stackElapsed = 0;
    this.stackGrace = 0;
    this.lastTickBucket = -1;
    if (wasActive) {
      this.cb.onStackProgress({
        active: false,
        topPlayer: null,
        elapsed: 0,
        required: STACK_WIN_SECONDS,
      });
    }
  }

  private finishMatch(winner: PlayerIndex | null, reason: WinReason): void {
    if (this.phase === 'GAME_OVER' || this.phase === 'ROUND_BREAK') return;
    this.controls.cancelActiveDrag();
    this.aimVis.hideAim();
    this.aimVis.setActiveRing(false, 0, 0, PLAYER_COLORS[0]);

    if (winner !== null) {
      this.scores[winner] += 1;
    }

    const isMatchWin = winner !== null && this.scores[winner] >= BO3_WINS_REQUIRED;

    if (!isMatchWin) {
      // BO3 round won (not 2 wins yet) -> enter ROUND_BREAK celebration!
      this.phase = 'ROUND_BREAK';

      if (reason === 'ringout' || reason === 'self_ringout' || reason === 'double_ringout') {
        this.audio.playFall();
      }
      this.audio.playMatchFound();

      if (this.isOnlineHost()) {
        this.emitHostStatePacket();
        this.cb.onSendRoundOver?.(winner, reason);
        return;
      }

      const completedRound = this.roundNumber;
      const nextRoundNumber = winner === null ? completedRound : completedRound + 1;
      const nextFirstPlayer: PlayerIndex =
        winner === null ? (this.activePlayer === 0 ? 1 : 0) : winner === 0 ? 1 : 0;

      this.cb.onTurnChanged(this.activePlayer, 'ROUND_BREAK');
      this.cb.onRoundOver({
        winner,
        reason,
        scores: [this.scores[0], this.scores[1]],
        completedRound,
        nextRoundNumber,
        nextFirstPlayer,
      });
      return;
    }

    // First to 2 wins -> Final BO3 Match Victory!
    this.phase = 'GAME_OVER';

    if (reason === 'ringout' || reason === 'self_ringout' || reason === 'double_ringout') {
      this.audio.playFall();
      window.setTimeout(() => this.audio.playSchoolBell(), 420);
    } else if (reason === 'stack') {
      this.audio.playSchoolBell();
    }

    const result: MatchResult = {
      winner,
      reason,
      scores: [this.scores[0], this.scores[1]],
    };

    if (this.isOnlineHost()) {
      this.emitHostStatePacket();
      this.cb.onSendRoundOver?.(winner, reason);
    }

    this.cb.onMatchOver(result);
  }

  private updateAI(dt: number): void {
    if (!this.aiPlannedShot) {
      this.beginTurn(0);
      return;
    }

    this.aiTimer += dt;
    const body = this.physics.eraserBodies[1];
    const spec = this.physics.eraserSpecs[1];
    if (!body || !spec) return;

    const aimStart = this.config.difficulty === 'boss' ? 0.3 : 0.32;
    const fireTime = this.config.difficulty === 'boss' ? 0.88 : 1.15;

    if (this.aiTimer >= aimStart && this.aiTimer < fireTime) {
      const ramp = Math.min(1, (this.aiTimer - aimStart) / (fireTime - aimStart - 0.12));
      const shownPower = this.aiPlannedShot.power * ramp;
      const origin = new THREE.Vector3(body.position.x, body.position.y, body.position.z);
      const { linearVelocity } = computeStrikeKinematics(
        spec,
        this.aiPlannedShot.dirX,
        this.aiPlannedShot.dirZ,
        shownPower,
        this.aiPlannedShot.style
      );
      this.aimVis.updateAim({
        origin,
        dirX: this.aiPlannedShot.dirX,
        dirZ: this.aiPlannedShot.dirZ,
        power: shownPower,
        style: this.aiPlannedShot.style,
        predictedVel: linearVelocity,
        cancelled: false,
        assistLevel: this.config.difficulty === 'boss' ? 'pro' : 'partial',
      });
    } else if (this.aiTimer >= fireTime) {
      const shot = this.aiPlannedShot;
      this.aiPlannedShot = null;
      this.executeLaunch(1, shot.dirX, shot.dirZ, shot.power, shot.style);
      if (this.config.difficulty === 'boss') {
        if (shot.intent === 'cut') this.cb.onToast('😎 반장의 낭떠러지 컷 샷!', 'warn');
        else if (shot.intent === 'stack') this.cb.onToast('🔥 반장의 정밀 따먹기 점프!', 'warn');
        else if (shot.intent === 'escape') this.cb.onToast('🛡️ 반장의 위기 탈출!', 'neutral');
      }
    }
  }

  private updateGuestInterpolation(dt: number): void {
    // Smooth 30Hz-tuned exponential smoothing eliminates stop-start network micro-stutter
    const alpha = 1 - Math.exp(-15 * dt);

    for (let i = 0; i < 2; i++) {
      const mesh = this.eraserMeshes[i];
      const target = this.guestEraserTargets[i];
      if (mesh && target) {
        mesh.position.lerp(target.pos, alpha);
        mesh.quaternion.slerp(target.quat, alpha);
      }
    }

    for (const obs of this.obstacleMeshes) {
      const target = this.guestObsTargets.get(obs.uid);
      if (target) {
        obs.mesh.position.lerp(target.pos, alpha);
        obs.mesh.quaternion.slerp(target.quat, alpha);
      }
    }

    // Show pulsing active halo under current shooter on Guest
    if (this.phase === 'AIMING' || this.phase === 'REMOTE_WAIT') {
      const mesh = this.eraserMeshes[this.activePlayer];
      const spec = ERASER_SPECS[this.config.erasers[this.activePlayer]];
      if (mesh && spec) {
        const radScale = Math.max(spec.size[0], spec.size[2]) * 0.78;
        this.aimVis.setActiveRing(
          true,
          mesh.position.x,
          mesh.position.z,
          PLAYER_COLORS[this.activePlayer],
          radScale
        );
      }
    }
  }

  private updateGameplay(dt: number): void {
    this.particles.update(dt);
    this.aimVis.tick(dt);

    // Online Guest skips local cannon-es simulation and smoothly interpolates Host's authoritative stream
    if (this.isOnlineGuest()) {
      this.updateGuestInterpolation(dt);
      return;
    }

    // 1. Step authoritative physics with fixedTimeStep = 1/60 & substeps
    this.physics.step(dt);
    this.syncMeshesFromPhysics();

    if (this.phase === 'AIMING' || this.phase === 'AI_THINKING' || this.phase === 'REMOTE_WAIT') {
      const b = this.physics.eraserBodies[this.activePlayer];
      const spec = this.physics.eraserSpecs[this.activePlayer];
      if (b && spec) {
        const radScale = Math.max(spec.size[0], spec.size[2]) * 0.78;
        this.aimVis.setActiveRing(
          true,
          b.position.x,
          b.position.z,
          PLAYER_COLORS[this.activePlayer],
          radScale
        );
      }
    }

    if (this.phase === 'AI_THINKING') {
      this.updateAI(dt);
      return;
    }

    if (this.phase !== 'MOVING') return;

    this.turnElapsed += dt;

    // Stream 30Hz physics state snapshots to Online Guest while bodies move (silky-smooth online!)
    if (this.isOnlineHost()) {
      this.netSyncAccum += dt;
      if (this.netSyncAccum >= 0.033) {
        this.netSyncAccum = 0;
        this.emitHostStatePacket();
      }
    }

    // 2. Immediate Ring-Out Check (y < -2.0)
    const p0Out = this.physics.isRingOut(0);
    const p1Out = this.physics.isRingOut(1);

    if (p0Out || p1Out) {
      this.resetStackState();
      if (p0Out && p1Out) {
        this.cb.onToast('동시 장외!!', 'warn');
        this.finishMatch(null, 'double_ringout');
      } else if (p1Out) {
        const reason: WinReason = this.activePlayer === 0 ? 'ringout' : 'self_ringout';
        this.cb.onToast(reason === 'ringout' ? '💥 장외 승!' : '😱 자폭 장외!', 'win');
        this.finishMatch(0, reason);
      } else {
        const reason: WinReason = this.activePlayer === 1 ? 'ringout' : 'self_ringout';
        this.cb.onToast(reason === 'ringout' ? '💥 장외 승!' : '😱 자폭 장외!', 'win');
        this.finishMatch(1, reason);
      }
      return;
    }

    // 3. Stack-On (올라타기 / 따먹기) 1.5s Countdown Check
    const stackCandidate = this.physics.detectStackCandidate();
    if (stackCandidate !== null) {
      if (this.stackTopPlayer !== stackCandidate) {
        this.stackTopPlayer = stackCandidate;
        this.stackElapsed = 0;
        this.lastTickBucket = -1;
      }
      this.stackGrace = 0.14;
      this.stackElapsed += dt;

      const bucket = Math.floor(this.stackElapsed / 0.25);
      if (bucket > this.lastTickBucket && this.stackElapsed < STACK_WIN_SECONDS) {
        this.lastTickBucket = bucket;
        this.audio.playStackTick(this.stackElapsed / STACK_WIN_SECONDS);
      }

      this.cb.onStackProgress({
        active: true,
        topPlayer: stackCandidate,
        elapsed: Math.min(STACK_WIN_SECONDS, this.stackElapsed),
        required: STACK_WIN_SECONDS,
      });

      if (this.stackElapsed >= STACK_WIN_SECONDS) {
        this.cb.onToast('🔥 따먹기 성공!!', 'win');
        this.finishMatch(stackCandidate, 'stack');
        return;
      }

      return;
    } else if (this.stackTopPlayer !== null) {
      this.stackGrace -= dt;
      if (this.stackGrace <= 0) {
        this.resetStackState();
      } else {
        return;
      }
    }

    // 4. Turn Transition Stability (settled or max 4.0s)
    const b0 = this.physics.eraserBodies[0];
    const b1 = this.physics.eraserBodies[1];
    const eitherFallingOffEdge =
      (b0 &&
        (b0.position.y < -0.1 ||
          Math.abs(b0.position.x) > DESK.halfWidth + 0.2 ||
          Math.abs(b0.position.z) > DESK.halfDepth + 0.2)) ||
      (b1 &&
        (b1.position.y < -0.1 ||
          Math.abs(b1.position.x) > DESK.halfWidth + 0.2 ||
          Math.abs(b1.position.z) > DESK.halfDepth + 0.2));

    if (this.turnElapsed > 0.25 && this.physics.areErasersSettled()) {
      this.settledHoldTime += dt;
      if (this.settledHoldTime >= 0.32) {
        this.advanceTurn();
        return;
      }
    } else {
      this.settledHoldTime = 0;
    }

    if (this.turnElapsed >= MAX_TURN_DURATION && !eitherFallingOffEdge) {
      this.physics.settleOnTimeout();
      this.advanceTurn();
    }
  }

  private advanceTurn(): void {
    // Give clear tactile feedback when an eraser barely clipped/leaned on a corner (<35% coverage)
    const stackEval = this.physics.evaluateStack();
    if (stackEval.winner === null && stackEval.nearMiss !== null) {
      const msg = '🤏 아깝다! 조금 더 올라타야 따먹기 인정!';
      this.cb.onToast(msg, 'warn');
      if (this.isOnlineHost()) {
        this.cb.onSendNetFx?.({
          type: 'fx',
          kind: 'toast',
          intensity: 0,
          x: 0,
          y: 0,
          z: 0,
          toast: msg,
        });
      }
    }

    const nextPlayer: PlayerIndex = this.activePlayer === 0 ? 1 : 0;
    this.beginTurn(nextPlayer);
    if (this.isOnlineHost()) {
      this.emitHostStatePacket();
    }
  }

  private syncMeshesFromPhysics(): void {
    for (let i = 0; i < 2; i++) {
      const body = this.physics.eraserBodies[i];
      const mesh = this.eraserMeshes[i];
      if (body && mesh) {
        mesh.position.set(body.position.x, body.position.y, body.position.z);
        mesh.quaternion.set(
          body.quaternion.x,
          body.quaternion.y,
          body.quaternion.z,
          body.quaternion.w
        );
      }
    }

    for (const obsMesh of this.obstacleMeshes) {
      const obsBody = this.physics.obstacles.find((o) => o.uid === obsMesh.uid)?.body;
      if (obsBody) {
        obsMesh.mesh.position.set(obsBody.position.x, obsBody.position.y, obsBody.position.z);
        obsMesh.mesh.quaternion.set(
          obsBody.quaternion.x,
          obsBody.quaternion.y,
          obsBody.quaternion.z,
          obsBody.quaternion.w
        );
      }
    }
  }

  private handleResize = (eventOrSnap?: Event | boolean): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const isCoarsePointer =
      window.matchMedia?.('(pointer: coarse)').matches || width <= 768;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 1.75)
    );
    this.renderer.setSize(width, height, false);
    this.cameraRig.resize(width, height, eventOrSnap === true);
  };

  private handleOrientationChange = (): void => {
    this.handleResize(false);
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => this.handleResize(false), 180);
  };

  private loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.max(0.001, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;

    this.updateGameplay(rawDt);
    this.controls.tick(Math.min(rawDt, 0.05));
    this.cameraRig.update(Math.min(rawDt, 0.05));
    this.renderer.render(this.scene, this.cameraRig.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
