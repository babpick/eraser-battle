import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import {
  DESK,
  GRAVITY,
  type EraserSpec,
  type ImpactSoundMaterial,
  type ObstacleKind,
  type PlayerIndex,
  type StrikeStyle,
} from './types';

export interface ImpactEvent {
  kind: ImpactSoundMaterial;
  intensity: number; // 0..1
  position: THREE.Vector3;
}

export interface StackEvaluation {
  /** Confirmed solid stack-on (>=35% body coverage & top-face support) */
  winner: PlayerIndex | null;
  /** Barely grazed/leaned corner (<35% coverage) — triggers "아깝다!" toast */
  nearMiss: PlayerIndex | null;
  /** Effective horizontal footprint coverage ratio (0..1) */
  coverage: number;
}

export interface ObstacleBody {
  uid: string;
  kind: ObstacleKind;
  soundMaterial: ImpactSoundMaterial;
  body: CANNON.Body;
  size: [number, number, number];
}

export interface BodyPoseSnapshot {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

export interface ObstacleSnapshot {
  uid: string;
  kind: ObstacleKind;
  size: [number, number, number];
  mass: number;
  pose: BodyPoseSnapshot;
}

interface ObstacleSpecDef {
  size: [number, number, number];
  mass: number;
  linearDamping: number;
  angularDamping: number;
  sound: ImpactSoundMaterial;
}

export const OBSTACLE_SPECS: Record<ObstacleKind, ObstacleSpecDef> = {
  ruler: {
    size: [3.8, 0.14, 0.6],
    mass: 1.95,
    linearDamping: 0.34,
    angularDamping: 0.44,
    sound: 'plastic',
  },
  steel_ruler: {
    size: [2.7, 0.09, 0.48],
    mass: 2.35,
    linearDamping: 0.38,
    angularDamping: 0.46,
    sound: 'metal',
  },
  pen: {
    size: [3.0, 0.22, 0.22],
    mass: 0.48,
    linearDamping: 0.26,
    angularDamping: 0.36,
    sound: 'plastic',
  },
  pencil: {
    size: [3.15, 0.2, 0.2],
    mass: 0.42,
    linearDamping: 0.25,
    angularDamping: 0.35,
    sound: 'wood_prop',
  },
  glue: {
    size: [0.58, 0.92, 0.58],
    mass: 1.32,
    linearDamping: 0.3,
    angularDamping: 0.36,
    sound: 'plastic',
  },
  sharpener: {
    size: [0.72, 0.42, 0.58],
    mass: 0.95,
    linearDamping: 0.32,
    angularDamping: 0.42,
    sound: 'metal',
  },
};

export interface ObstaclePlacement {
  kind: ObstacleKind;
  x: number;
  z: number;
  rotY: number;
}

export interface ObstacleLayoutDef {
  name: string;
  items: ObstaclePlacement[];
}

const OBSTACLE_KIND_POOL: ObstacleKind[] = [
  'ruler',
  'steel_ruler',
  'pen',
  'pencil',
  'glue',
  'sharpener',
];

function createSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates a collision-free random stationery obstacle placement spread across the ENTIRE desk
 * (corners, flanks, edges, and center — never fixed to the middle!).
 * Deterministic for a given `seed` so Online Host & Guest always spawn identical layouts.
 */
export function generateRandomObstacleLayout(seed: number): ObstacleLayoutDef {
  const rand = createSeededRng(seed);
  const targetCount = rand() < 0.45 ? 3 : 4;

  // Shuffle all 6 stationery kinds and place until targetCount (3~4) props succeed!
  const pool = [...OBSTACLE_KIND_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Starting eraser centers (diagonal inward stance — 5.15u gap guarantees zero Turn-1 one-shot KOs!)
  const startZones = [
    { x: -2.35, z: 1.05, r: 1.32 },
    { x: 2.35, z: -1.05, r: 1.32 },
  ];

  const placed: (ObstaclePlacement & { r: number })[] = [];

  for (const kind of pool) {
    if (placed.length >= targetCount) break;
    const spec = OBSTACLE_SPECS[kind];
    const effectiveR = Math.max(0.42, (spec.size[0] + spec.size[2]) * 0.34);

    let success: (ObstaclePlacement & { r: number }) | null = null;
    for (let attempt = 0; attempt < 64; attempt++) {
      const rotY = rand() * Math.PI * 2;
      const cosR = Math.abs(Math.cos(rotY));
      const sinR = Math.abs(Math.sin(rotY));
      const halfSpanX = spec.size[0] * 0.5 * cosR + spec.size[2] * 0.5 * sinR;
      const halfSpanZ = spec.size[0] * 0.5 * sinR + spec.size[2] * 0.5 * cosR;

      const maxX = Math.max(0.35, DESK.halfWidth - halfSpanX - 0.24);
      const maxZ = Math.max(0.35, DESK.halfDepth - halfSpanZ - 0.24);
      const x = (rand() * 2 - 1) * maxX;
      const z = (rand() * 2 - 1) * maxZ;

      let overlaps = false;
      for (const sz of startZones) {
        if (Math.hypot(x - sz.x, z - sz.z) < sz.r + effectiveR * 0.82) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      for (const other of placed) {
        if (Math.hypot(x - other.x, z - other.z) < other.r + effectiveR + 0.16) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      success = { kind, x, z, rotY, r: effectiveR };
      break;
    }

    if (success) {
      placed.push(success);
    }
  }

  const labels: Record<ObstacleKind, string> = {
    ruler: '30cm 자',
    steel_ruler: '15cm 쇠자',
    pen: '모나니 볼펜',
    pencil: '2B 연필',
    glue: '딱풀',
    sharpener: '연필깎이',
  };
  const summary = placed
    .slice(0, 3)
    .map((p) => labels[p.kind])
    .join(' · ');

  return {
    name: summary ? `${summary} 랜덤 배치` : '필통 장애물 랜덤 배치',
    items: placed.map(({ kind, x, z, rotY }) => ({ kind, x, z, rotY })),
  };
}

export const FIXED_TIME_STEP = 1 / 60;
export const MAX_SUB_STEPS = 8;

/**
 * Shared launch velocity calculation used by 3D aim preview, real physics launch,
 * and the AI's internal physics rollout simulator.
 */
export function computeStrikeKinematics(
  spec: EraserSpec,
  dirX: number,
  dirZ: number,
  power: number,
  style: StrikeStyle
): {
  linearVelocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
} {
  const clampedPower = Math.max(0.05, Math.min(1, power));
  const len = Math.hypot(dirX, dirZ) || 1;
  const nx = dirX / len;
  const nz = dirZ / len;

  const massSpeedFactor = Math.pow(spec.mass, -0.16);

  if (style === 'push') {
    // Balanced for intense 4~6 turn cliff rallies (punchy hit feel without instant knockouts)
    const horiz = (2.22 + clampedPower * 6.08) * massSpeedFactor * spec.pushScale;
    const vy = 0.19 + clampedPower * 0.23;
    return {
      linearVelocity: new THREE.Vector3(nx * horiz, vy, nz * horiz),
      angularVelocity: new THREE.Vector3(nz * 0.34, 0, -nx * 0.34),
    };
  }

  if (style === 'jump') {
    // Max flight ~3.45u: requires closing distance first before pulling off a clutch 따먹기 jump!
    const horiz = (0.95 + clampedPower * 3.15) * massSpeedFactor * spec.jumpScale;
    const vy = (4.45 + clampedPower * 3.75) * spec.jumpScale;
    const pitch = (0.45 + clampedPower * 0.75) * spec.jumpScale;
    return {
      linearVelocity: new THREE.Vector3(nx * horiz, vy, nz * horiz),
      angularVelocity: new THREE.Vector3(nz * pitch, 0, -nx * pitch),
    };
  }

  // Corner Spin: tactical curve & torque whip around obstacles & cliff edges
  const horiz = (1.55 + clampedPower * 3.85) * massSpeedFactor * spec.spinScale;
  const perpX = -nz;
  const perpZ = nx;
  const curveBias = 0.18;
  const vx = (nx + perpX * curveBias) * horiz;
  const vz = (nz + perpZ * curveBias) * horiz;
  const vy = (0.7 + clampedPower * 0.92) * spec.spinScale;

  const yawSpin = (14.5 + clampedPower * 21.0) * spec.spinScale;
  const flipSpin = (4.8 + clampedPower * 8.8) * spec.spinScale;

  return {
    linearVelocity: new THREE.Vector3(vx, vy, vz),
    angularVelocity: new THREE.Vector3(
      (nz * 0.75 + nx * 0.45) * flipSpin,
      yawSpin,
      (-nx * 0.75 + nz * 0.45) * flipSpin
    ),
  };
}

export class PhysicsWorld {
  public readonly world: CANNON.World;
  public readonly deskBody: CANNON.Body;
  public readonly floorBody: CANNON.Body;
  public readonly eraserBodies: [CANNON.Body | null, CANNON.Body | null] = [null, null];
  public readonly eraserSpecs: [EraserSpec | null, EraserSpec | null] = [null, null];
  public readonly obstacles: ObstacleBody[] = [];

  private readonly deskMaterial: CANNON.Material;
  private readonly obstacleMaterial: CANNON.Material;
  private readonly floorMaterial: CANNON.Material;
  private eraserMaterials: [CANNON.Material | null, CANNON.Material | null] = [null, null];
  private activeContactMaterials: CANNON.ContactMaterial[] = [];

  private onImpact: ((ev: ImpactEvent) => void) | null = null;
  private lastImpactTimes: Record<ImpactSoundMaterial, number> = {
    desk: 0,
    eraser: 0,
    plastic: 0,
    metal: 0,
    wood_prop: 0,
  };
  private lastLayoutSeed = 200309;

  constructor(onImpact?: (ev: ImpactEvent) => void) {
    this.onImpact = onImpact ?? null;

    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, GRAVITY, 0),
      frictionGravity: new CANNON.Vec3(0, GRAVITY * FIXED_TIME_STEP * 0.24, 0),
    });

    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = false;

    const solver = this.world.solver as CANNON.GSSolver;
    solver.iterations = 16;
    solver.tolerance = 0.0005;

    this.deskMaterial = new CANNON.Material('desk');
    this.obstacleMaterial = new CANNON.Material('obstacle');
    this.floorMaterial = new CANNON.Material('floor');

    const deskHalfThickness = 0.6;
    this.deskBody = new CANNON.Body({
      mass: 0,
      material: this.deskMaterial,
      shape: new CANNON.Box(new CANNON.Vec3(DESK.halfWidth, deskHalfThickness, DESK.halfDepth)),
      position: new CANNON.Vec3(0, -deskHalfThickness, 0),
    });
    this.world.addBody(this.deskBody);

    this.floorBody = new CANNON.Body({
      mass: 0,
      material: this.floorMaterial,
      shape: new CANNON.Plane(),
      position: new CANNON.Vec3(0, -4.24, 0),
    });
    this.floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.floorBody);

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.deskMaterial, this.obstacleMaterial, {
        friction: 0.65,
        restitution: 0.2,
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3.5,
      })
    );
  }

  public clearDynamicBodies(): void {
    for (let i = 0; i < 2; i++) {
      const b = this.eraserBodies[i];
      if (b) {
        this.world.removeBody(b);
        this.eraserBodies[i] = null;
      }
      this.eraserSpecs[i] = null;
      this.eraserMaterials[i] = null;
    }

    for (const obs of this.obstacles) {
      this.world.removeBody(obs.body);
    }
    this.obstacles.length = 0;

    for (const cm of this.activeContactMaterials) {
      this.world.removeContactMaterial(cm);
    }
    this.activeContactMaterials = [];
  }

  public setupMatch(
    specs: [EraserSpec, EraserSpec],
    enableObstacles: boolean,
    advanceLayout = true,
    fixedLayoutIndex?: number
  ): string | null {
    this.clearDynamicBodies();

    const startPositions: [number, number][] = [
      [-2.35, 1.05],
      [2.35, -1.05],
    ];

    for (let idx = 0; idx < 2; idx++) {
      const spec = specs[idx];
      const [w, h, d] = spec.size;
      const mat = new CANNON.Material(`eraser-${idx}-${spec.id}`);
      this.eraserMaterials[idx] = mat;
      this.eraserSpecs[idx] = spec;

      const body = new CANNON.Body({
        mass: spec.mass,
        material: mat,
        shape: new CANNON.Box(new CANNON.Vec3(w * 0.5, h * 0.5, d * 0.5)),
        position: new CANNON.Vec3(startPositions[idx][0], h * 0.5 + 0.015, startPositions[idx][1]),
        linearDamping: spec.linearDamping,
        angularDamping: spec.angularDamping,
      });

      body.quaternion.setFromEuler(0, idx === 0 ? 0.06 : Math.PI + 0.06, 0);

      body.addEventListener('collide', (event: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
        if (!this.onImpact) return;
        const relVel = Math.abs(event.contact.getImpactVelocityAlongNormal());
        if (relVel < 0.75) return;

        let kind: ImpactSoundMaterial = 'desk';
        if (event.body === this.eraserBodies[0] || event.body === this.eraserBodies[1]) {
          kind = 'eraser';
        } else {
          const hitObs = this.obstacles.find((o) => o.body === event.body);
          if (hitObs) {
            kind = hitObs.soundMaterial;
          } else if (event.body === this.deskBody || event.body === this.floorBody) {
            kind = 'desk';
          } else {
            return;
          }
        }

        const now = performance.now();
        const cooldown = kind === 'eraser' ? 65 : 75;
        if (now - this.lastImpactTimes[kind] < cooldown) return;
        this.lastImpactTimes[kind] = now;

        const worldContact = new CANNON.Vec3();
        event.contact.bi.position.vadd(event.contact.ri, worldContact);
        const intensity = Math.min(1, (relVel - 0.5) / 9.0);
        this.onImpact({
          kind,
          intensity,
          position: new THREE.Vector3(worldContact.x, worldContact.y, worldContact.z),
        });
      });

      this.world.addBody(body);
      this.eraserBodies[idx] = body;

      const deskCm = new CANNON.ContactMaterial(this.deskMaterial, mat, {
        friction: spec.deskFriction,
        restitution: spec.deskRestitution,
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3.4,
      });
      this.world.addContactMaterial(deskCm);
      this.activeContactMaterials.push(deskCm);

      const obsCm = new CANNON.ContactMaterial(this.obstacleMaterial, mat, {
        friction: Math.min(0.45, spec.deskFriction + 0.08),
        restitution: Math.max(0.28, spec.deskRestitution),
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3.4,
      });
      this.world.addContactMaterial(obsCm);
      this.activeContactMaterials.push(obsCm);
    }

    if (this.eraserMaterials[0] && this.eraserMaterials[1]) {
      const avgFric = (specs[0].eraserFriction + specs[1].eraserFriction) * 0.5 * 3.6;
      const avgRest = (specs[0].eraserRestitution + specs[1].eraserRestitution) * 0.5;
      const eeCm = new CANNON.ContactMaterial(this.eraserMaterials[0], this.eraserMaterials[1], {
        friction: avgFric,
        restitution: avgRest,
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 3.6,
      });
      this.world.addContactMaterial(eeCm);
      this.activeContactMaterials.push(eeCm);
    }

    if (enableObstacles) {
      let seed: number;
      if (typeof fixedLayoutIndex === 'number') {
        seed = fixedLayoutIndex;
      } else if (advanceLayout) {
        seed = Math.floor(Math.random() * 900000) + 1000;
        this.lastLayoutSeed = seed;
      } else {
        seed = this.lastLayoutSeed;
      }
      const layout = generateRandomObstacleLayout(seed);

      layout.items.forEach((item, i) => {
        const spec = OBSTACLE_SPECS[item.kind];
        const [w, h, d] = spec.size;
        const body = new CANNON.Body({
          mass: spec.mass,
          material: this.obstacleMaterial,
          shape: new CANNON.Box(new CANNON.Vec3(w * 0.5, h * 0.5, d * 0.5)),
          position: new CANNON.Vec3(item.x, h * 0.5 + 0.01, item.z),
          linearDamping: spec.linearDamping,
          angularDamping: spec.angularDamping,
        });
        body.quaternion.setFromEuler(0, item.rotY, 0);
        this.world.addBody(body);

        this.obstacles.push({
          uid: `obs-${i}`,
          kind: item.kind,
          soundMaterial: spec.sound,
          body,
          size: spec.size,
        });
      });

      return layout.name;
    }

    return null;
  }

  public captureSnapshot(): {
    erasers: [BodyPoseSnapshot, BodyPoseSnapshot];
    obstacles: ObstacleSnapshot[];
  } | null {
    const b0 = this.eraserBodies[0];
    const b1 = this.eraserBodies[1];
    if (!b0 || !b1) return null;

    const toPose = (b: CANNON.Body): BodyPoseSnapshot => ({
      x: b.position.x,
      y: b.position.y,
      z: b.position.z,
      qx: b.quaternion.x,
      qy: b.quaternion.y,
      qz: b.quaternion.z,
      qw: b.quaternion.w,
    });

    return {
      erasers: [toPose(b0), toPose(b1)],
      obstacles: this.obstacles
        .filter((o) => o.body.position.y > -0.3)
        .map((o) => ({
          uid: o.uid,
          kind: o.kind,
          size: o.size,
          mass: o.body.mass,
          pose: toPose(o.body),
        })),
    };
  }

  public launchEraser(
    player: PlayerIndex,
    dirX: number,
    dirZ: number,
    power: number,
    style: StrikeStyle
  ): void {
    const body = this.eraserBodies[player];
    const spec = this.eraserSpecs[player];
    if (!body || !spec) return;

    const { linearVelocity, angularVelocity } = computeStrikeKinematics(
      spec,
      dirX,
      dirZ,
      power,
      style
    );

    body.wakeUp();
    body.velocity.set(linearVelocity.x, linearVelocity.y, linearVelocity.z);
    body.angularVelocity.set(angularVelocity.x, angularVelocity.y, angularVelocity.z);
  }

  public step(rawDt: number): void {
    const clampedDt = Math.min(rawDt, 0.05);
    this.world.step(FIXED_TIME_STEP, clampedDt, MAX_SUB_STEPS);

    for (let i = 0; i < 2; i++) {
      const b = this.eraserBodies[i];
      if (!b) continue;
      const linSpeed = b.velocity.length();
      const angSpeed = b.angularVelocity.length();
      const nearDesk = b.position.y >= -0.05 && b.position.y < 0.8;
      if (nearDesk && linSpeed < 0.14 && angSpeed < 0.28) {
        b.velocity.scale(0.84, b.velocity);
        b.angularVelocity.scale(0.8, b.angularVelocity);
        if (linSpeed < 0.025 && angSpeed < 0.05) {
          b.velocity.set(0, Math.min(0, b.velocity.y), 0);
          b.angularVelocity.set(0, 0, 0);
        }
      }
    }
  }

  public areErasersSettled(): boolean {
    for (let i = 0; i < 2; i++) {
      const b = this.eraserBodies[i];
      if (!b) continue;
      if (b.position.y < -0.15) return false;
      if (b.velocity.length() > 0.09) return false;
      if (b.angularVelocity.length() > 0.2) return false;
    }
    return true;
  }

  public settleOnTimeout(): void {
    for (let i = 0; i < 2; i++) {
      const b = this.eraserBodies[i];
      if (!b) continue;
      if (
        b.position.y >= -0.1 &&
        Math.abs(b.position.x) <= DESK.halfWidth + 0.45 &&
        Math.abs(b.position.z) <= DESK.halfDepth + 0.45
      ) {
        b.velocity.scale(0.15, b.velocity);
        b.angularVelocity.scale(0.15, b.angularVelocity);
      }
    }
  }

  /**
   * Computes exact 2D horizontal footprint overlap between two arbitrarily rotated erasers
   * using a 5x5 local sample grid projected into the other body's local XZ frame.
   * Returns max(fraction of top over bottom, fraction of bottom covered by top).
   */
  private static readonly _wPt = new CANNON.Vec3();
  private static readonly _lPt = new CANNON.Vec3();

  private computeFootprintCoverage(
    topBody: CANNON.Body,
    topSpec: EraserSpec,
    botBody: CANNON.Body,
    botSpec: EraserSpec
  ): { coverage: number; centerOverBottom: boolean } {
    const sampleGrid = [-0.42, -0.21, 0, 0.21, 0.42];
    const wPt = PhysicsWorld._wPt;
    const lPt = PhysicsWorld._lPt;

    const botHalfX = botSpec.size[0] * 0.5 + 0.02;
    const botHalfZ = botSpec.size[2] * 0.5 + 0.02;
    let topOverBot = 0;

    for (const u of sampleGrid) {
      for (const v of sampleGrid) {
        wPt.set(u * topSpec.size[0], 0, v * topSpec.size[2]);
        topBody.pointToWorldFrame(wPt, wPt);
        botBody.pointToLocalFrame(wPt, lPt);
        if (Math.abs(lPt.x) <= botHalfX && Math.abs(lPt.z) <= botHalfZ) {
          topOverBot++;
        }
      }
    }

    // Check whether top eraser's center of mass projects directly inside bottom eraser's footprint
    botBody.pointToLocalFrame(topBody.position, lPt);
    const centerOverBottom =
      Math.abs(lPt.x) <= botSpec.size[0] * 0.5 && Math.abs(lPt.z) <= botSpec.size[2] * 0.5;

    // Also measure how much of bottom eraser is covered (handles big Jumbo crushing small Half!)
    const topHalfX = topSpec.size[0] * 0.5 + 0.02;
    const topHalfZ = topSpec.size[2] * 0.5 + 0.02;
    let botCoveredByTop = 0;

    for (const u of sampleGrid) {
      for (const v of sampleGrid) {
        wPt.set(u * botSpec.size[0], 0, v * botSpec.size[2]);
        botBody.pointToWorldFrame(wPt, wPt);
        topBody.pointToLocalFrame(wPt, lPt);
        if (Math.abs(lPt.x) <= topHalfX && Math.abs(lPt.z) <= topHalfZ) {
          botCoveredByTop++;
        }
      }
    }

    const total = sampleGrid.length * sampleGrid.length;
    return {
      coverage: Math.max(topOverBot / total, botCoveredByTop / total),
      centerOverBottom,
    };
  }

  /**
   * Evaluates stack-on (올라타기 / 따먹기) with the balanced "확실한 걸침 (35%+)" rule:
   * - Allows tilted landings where one tail touches the desk as long as >=35% of the body
   *   covers the opponent's top face (or the top center of mass rests directly over it).
   * - Rejects shallow corner grazes / side-leaning clips (<35%) and reports them as `nearMiss`.
   */
  public evaluateStack(): StackEvaluation {
    const b0 = this.eraserBodies[0];
    const b1 = this.eraserBodies[1];
    const s0 = this.eraserSpecs[0];
    const s1 = this.eraserSpecs[1];
    if (!b0 || !b1 || !s0 || !s1) return { winner: null, nearMiss: null, coverage: 0 };

    if (b0.position.y < -0.1 || b1.position.y < -0.1) {
      return { winner: null, nearMiss: null, coverage: 0 };
    }

    if (
      b0.velocity.length() > 0.45 ||
      b1.velocity.length() > 0.45 ||
      b0.angularVelocity.length() > 2.0 ||
      b1.angularVelocity.length() > 2.0
    ) {
      return { winner: null, nearMiss: null, coverage: 0 };
    }

    const dy01 = b0.position.y - b1.position.y;
    if (Math.abs(dy01) < 0.12) return { winner: null, nearMiss: null, coverage: 0 };

    const topIdx: PlayerIndex = dy01 > 0 ? 0 : 1;
    const topBody = topIdx === 0 ? b0 : b1;
    const botBody = topIdx === 0 ? b1 : b0;
    const topSpec = topIdx === 0 ? s0 : s1;
    const botSpec = topIdx === 0 ? s1 : s0;

    topBody.updateAABB();
    botBody.updateAABB();

    const overlapX =
      Math.min(topBody.aabb.upperBound.x, botBody.aabb.upperBound.x) -
      Math.max(topBody.aabb.lowerBound.x, botBody.aabb.lowerBound.x);
    const overlapZ =
      Math.min(topBody.aabb.upperBound.z, botBody.aabb.upperBound.z) -
      Math.max(topBody.aabb.lowerBound.z, botBody.aabb.lowerBound.z);

    if (overlapX < 0.06 || overlapZ < 0.06) {
      return { winner: null, nearMiss: null, coverage: 0 };
    }
    if (topBody.aabb.upperBound.y < botBody.aabb.upperBound.y + 0.08) {
      return { winner: null, nearMiss: null, coverage: 0 };
    }

    // Contact inspection between the two erasers
    let maxUpwardNormal = -1;
    let hasAnyContact = false;

    for (const c of this.world.contacts) {
      const matchForward = c.bi === botBody && c.bj === topBody;
      const matchReverse = c.bi === topBody && c.bj === botBody;
      if (!matchForward && !matchReverse) continue;

      hasAnyContact = true;
      const ny = matchForward ? c.ni.y : -c.ni.y;
      if (ny > maxUpwardNormal) {
        maxUpwardNormal = ny;
      }
    }

    const verticalGap = topBody.aabb.lowerBound.y - botBody.aabb.upperBound.y;
    const physicallySupported =
      hasAnyContact || (verticalGap <= 0.04 && verticalGap >= -0.35);
    if (!physicallySupported) {
      return { winner: null, nearMiss: null, coverage: 0 };
    }

    // Exact rotation-aware 2D footprint coverage (0..1)
    const { coverage, centerOverBottom } = this.computeFootprintCoverage(
      topBody,
      topSpec,
      botBody,
      botSpec
    );

    // Size-normalized elevation ratio (1.0 = flat full stack, ~0.55..0.75 = solid tilted mount)
    const fullStackDy = (botSpec.size[1] + topSpec.size[1]) * 0.5;
    const elevRatio = (topBody.position.y - botBody.position.y) / fullStackDy;

    const hasSolidTopSupport =
      maxUpwardNormal > 0.52 || (verticalGap <= 0.04 && verticalGap >= -0.32 && elevRatio >= 0.62);

    const isSolidStack =
      hasSolidTopSupport &&
      elevRatio >= 0.52 &&
      (coverage >= 0.35 || (centerOverBottom && coverage >= 0.24));

    if (isSolidStack) {
      return { winner: topIdx, nearMiss: null, coverage };
    }

    // Grazing/shallow corner lean: close enough to feel exciting, not enough to win!
    const isNearMiss =
      (hasAnyContact || verticalGap <= 0.04) &&
      coverage >= 0.08 &&
      elevRatio >= 0.26;

    return {
      winner: null,
      nearMiss: isNearMiss ? topIdx : null,
      coverage,
    };
  }

  public detectStackCandidate(): PlayerIndex | null {
    return this.evaluateStack().winner;
  }

  public isRingOut(player: PlayerIndex): boolean {
    const b = this.eraserBodies[player];
    return b ? b.position.y < DESK.ringOutY : false;
  }
}
