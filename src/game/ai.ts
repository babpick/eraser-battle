import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import {
  DESK,
  GRAVITY,
  type AIDifficulty,
  type EraserSpec,
  type StrikeStyle,
} from './types';
import {
  FIXED_TIME_STEP,
  computeStrikeKinematics,
  type BodyPoseSnapshot,
  type ObstacleSnapshot,
} from './physics';

export interface AIShotPlan {
  dirX: number;
  dirZ: number;
  power: number;
  style: StrikeStyle;
  /** Debug/intent tag for fun classroom AI personality toasts */
  intent?: 'knockout' | 'stack' | 'cut' | 'escape' | 'pressure';
}

interface CandidateShot {
  angle: number;
  power: number;
  style: StrikeStyle;
  intent: NonNullable<AIShotPlan['intent']>;
}

/**
 * Solves ballistic jump power (0.1..1.0) whose landing matches `targetDist`.
 */
function solveJumpPowerForDistance(spec: EraserSpec, targetDist: number): number {
  let lo = 0.08;
  let hi = 1.0;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    const { linearVelocity } = computeStrikeKinematics(spec, 1, 0, mid, 'jump');
    const flightTime = (2 * linearVelocity.y) / Math.abs(GRAVITY);
    const landingDist = linearVelocity.x * flightTime;
    if (landingDist < targetDist) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

/**
 * Distance to the nearest desk cliff edge from (x, z). Negative if already off desk!
 */
function edgeMargin(x: number, z: number): number {
  return Math.min(DESK.halfWidth - Math.abs(x), DESK.halfDepth - Math.abs(z));
}

/**
 * Computes unit vector from (px, pz) toward its nearest desk cliff edge (used for lethal cut shots!).
 */
function directionToNearestCliff(px: number, pz: number): [number, number] {
  const distLeft = DESK.halfWidth + px;
  const distRight = DESK.halfWidth - px;
  const distTop = DESK.halfDepth + pz;
  const distBottom = DESK.halfDepth - pz;
  const minD = Math.min(distLeft, distRight, distTop, distBottom);

  if (minD === distLeft) return [-1, 0];
  if (minD === distRight) return [1, 0];
  if (minD === distTop) return [0, -1];
  return [0, 1];
}

/**
 * Runs a fast, exact headless cannon-es rollout of a single candidate AI shot
 * (90 frames = 1.5s of real physics) and returns a tactical evaluation score.
 */
function evaluateShotRollout(params: {
  candidate: CandidateShot;
  playerPose: BodyPoseSnapshot;
  aiPose: BodyPoseSnapshot;
  playerSpec: EraserSpec;
  aiSpec: EraserSpec;
  obstacles: ObstacleSnapshot[];
}): { score: number; lethal: boolean } {
  const { candidate, playerPose, aiPose, playerSpec, aiSpec, obstacles } = params;

  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, GRAVITY, 0),
    frictionGravity: new CANNON.Vec3(0, GRAVITY * FIXED_TIME_STEP * 0.24, 0),
  });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = false;
  const solver = world.solver as CANNON.GSSolver;
  solver.iterations = 6;

  const deskMat = new CANNON.Material('s-desk');
  const obsMat = new CANNON.Material('s-obs');
  const pMat = new CANNON.Material('s-p0');
  const aiMat = new CANNON.Material('s-p1');

  const deskBody = new CANNON.Body({
    mass: 0,
    material: deskMat,
    shape: new CANNON.Box(new CANNON.Vec3(DESK.halfWidth, 0.6, DESK.halfDepth)),
    position: new CANNON.Vec3(0, -0.6, 0),
  });
  world.addBody(deskBody);

  const makeEraser = (spec: EraserSpec, pose: BodyPoseSnapshot, mat: CANNON.Material) => {
    const b = new CANNON.Body({
      mass: spec.mass,
      material: mat,
      shape: new CANNON.Box(new CANNON.Vec3(spec.size[0] * 0.5, spec.size[1] * 0.5, spec.size[2] * 0.5)),
      position: new CANNON.Vec3(pose.x, pose.y, pose.z),
      linearDamping: spec.linearDamping,
      angularDamping: spec.angularDamping,
    });
    b.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
    world.addBody(b);
    return b;
  };

  const pBody = makeEraser(playerSpec, playerPose, pMat);
  const aiBody = makeEraser(aiSpec, aiPose, aiMat);

  world.addContactMaterial(
    new CANNON.ContactMaterial(deskMat, pMat, {
      friction: playerSpec.deskFriction,
      restitution: playerSpec.deskRestitution,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3.4,
    })
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(deskMat, aiMat, {
      friction: aiSpec.deskFriction,
      restitution: aiSpec.deskRestitution,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3.4,
    })
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(pMat, aiMat, {
      friction: (playerSpec.eraserFriction + aiSpec.eraserFriction) * 0.5 * 3.6,
      restitution: (playerSpec.eraserRestitution + aiSpec.eraserRestitution) * 0.5,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3.6,
    })
  );

  if (obstacles.length > 0) {
    world.addContactMaterial(
      new CANNON.ContactMaterial(deskMat, obsMat, { friction: 0.65, restitution: 0.2 })
    );
    world.addContactMaterial(
      new CANNON.ContactMaterial(obsMat, aiMat, {
        friction: Math.min(0.45, aiSpec.deskFriction + 0.08),
        restitution: Math.max(0.28, aiSpec.deskRestitution),
      })
    );
    world.addContactMaterial(
      new CANNON.ContactMaterial(obsMat, pMat, {
        friction: Math.min(0.45, playerSpec.deskFriction + 0.08),
        restitution: Math.max(0.28, playerSpec.deskRestitution),
      })
    );

    for (const obs of obstacles) {
      const ob = new CANNON.Body({
        mass: obs.mass,
        material: obsMat,
        shape: new CANNON.Box(
          new CANNON.Vec3(obs.size[0] * 0.5, obs.size[1] * 0.5, obs.size[2] * 0.5)
        ),
        position: new CANNON.Vec3(obs.pose.x, obs.pose.y, obs.pose.z),
        linearDamping: 0.3,
        angularDamping: 0.4,
      });
      ob.quaternion.set(obs.pose.qx, obs.pose.qy, obs.pose.qz, obs.pose.qw);
      world.addBody(ob);
    }
  }

  // Launch AI eraser in simulation
  const dirX = Math.cos(candidate.angle);
  const dirZ = Math.sin(candidate.angle);
  const kin = computeStrikeKinematics(aiSpec, dirX, dirZ, candidate.power, candidate.style);
  aiBody.velocity.set(kin.linearVelocity.x, kin.linearVelocity.y, kin.linearVelocity.z);
  aiBody.angularVelocity.set(kin.angularVelocity.x, kin.angularVelocity.y, kin.angularVelocity.z);

  let playerOut = false;
  let aiOut = false;
  let aiStackFrames = 0;
  let playerStackFrames = 0;
  let maxPlayerDisp = 0;

  const STEPS = 86; // 1.43s of real physics + velocity projection
  for (let i = 0; i < STEPS; i++) {
    world.step(FIXED_TIME_STEP);

    if (pBody.position.y < -0.45 || edgeMargin(pBody.position.x, pBody.position.z) < -0.35) {
      playerOut = true;
    }
    if (aiBody.position.y < -0.45 || edgeMargin(aiBody.position.x, aiBody.position.z) < -0.35) {
      aiOut = true;
    }

    if (aiOut && i > 18) {
      break;
    }
    if (playerOut && !aiOut && i > 20 && aiBody.velocity.length() < 1.2) {
      break;
    }
    if (i > 32 && !playerOut && !aiOut && aiBody.velocity.length() < 0.12 && pBody.velocity.length() < 0.12) {
      // Early settle exit when both erasers stopped moving
      if (aiStackFrames >= 12 || Math.abs(aiBody.position.y - pBody.position.y) < 0.12) {
        break;
      }
    }

    const disp = Math.hypot(pBody.position.x - playerPose.x, pBody.position.z - playerPose.z);
    if (disp > maxPlayerDisp) maxPlayerDisp = disp;

    // Detect solid stack stability (>=35% body coverage) in second half of rollout
    if (i > 22 && !playerOut && !aiOut) {
      const dy = aiBody.position.y - pBody.position.y;
      const hDist = Math.hypot(aiBody.position.x - pBody.position.x, aiBody.position.z - pBody.position.z);
      const maxOverlapR =
        (Math.max(aiSpec.size[0], aiSpec.size[2]) + Math.max(playerSpec.size[0], playerSpec.size[2])) * 0.34;
      const minStackDy = (aiSpec.size[1] + playerSpec.size[1]) * 0.27;
      if (hDist < maxOverlapR && aiBody.velocity.length() < 0.7 && pBody.velocity.length() < 0.7) {
        if (dy > minStackDy) aiStackFrames++;
        else if (dy < -minStackDy) playerStackFrames++;
      }
    }
  }

  // Also check if either body still carries enough outward momentum to fall off right after rollout
  const pProjT = playerSpec.deskFriction < 0.15 ? 0.9 : 0.32;
  const aiProjT = aiSpec.deskFriction < 0.15 ? 1.35 : 0.45;
  const pProjX = pBody.position.x + pBody.velocity.x * pProjT;
  const pProjZ = pBody.position.z + pBody.velocity.z * pProjT;
  const aiProjX = aiBody.position.x + aiBody.velocity.x * aiProjT;
  const aiProjZ = aiBody.position.z + aiBody.velocity.z * aiProjT;

  if (edgeMargin(pProjX, pProjZ) < -0.22) playerOut = true;
  if (edgeMargin(aiProjX, aiProjZ) < (aiSpec.deskFriction < 0.15 ? 0.4 : 0.0)) aiOut = true;

  // Hard vetoes: never commit suicide or jump underneath the player!
  if (aiOut) {
    return { score: playerOut ? -600 : -3500, lethal: false };
  }
  if (playerStackFrames >= 8) {
    return { score: -2600, lethal: false };
  }

  // Immediate Lethal Victory Outcomes!
  if (playerOut) {
    // Prefer knockouts where AI finishes safely away from the cliff too!
    const aiSafeBonus = Math.min(2.0, Math.max(0, edgeMargin(aiBody.position.x, aiBody.position.z))) * 60;
    return { score: 2200 + aiSafeBonus, lethal: true };
  }
  if (aiStackFrames >= 12) {
    return { score: 1950 + aiStackFrames * 8, lethal: true };
  }

  // Tactical Positional Scoring when no instant KO exists:
  const prevPlayerEdge = edgeMargin(playerPose.x, playerPose.z);
  const newPlayerEdge = edgeMargin(pBody.position.x, pBody.position.z);
  const newAiEdge = edgeMargin(aiBody.position.x, aiBody.position.z);
  const prevAiEdge = edgeMargin(aiPose.x, aiPose.z);

  let score = 0;

  // 1. Reward pushing the player closer to the cliff edge (exponential danger bonus!)
  const dangerGain = prevPlayerEdge - newPlayerEdge;
  score += dangerGain * 140;
  if (newPlayerEdge < 1.2) {
    score += (1.2 - newPlayerEdge) * 260;
  }

  // 2. Reward solid physical contact with the player
  if (maxPlayerDisp > 0.12) {
    score += 110 + Math.min(1.5, maxPlayerDisp) * 45;
  } else {
    // Penalize complete whiff unless escaping severe cliff danger
    score -= prevAiEdge < 0.85 ? 40 : 220;
  }

  // 3. AI self-preservation (don't leave AI dangling near cliff!)
  if (newAiEdge < 0.9) {
    score -= (0.9 - newAiEdge) * 420;
  } else {
    score += Math.min(1.8, newAiEdge) * 45;
  }

  // 4. Bonus for escaping cliff danger when AI started dangerously close to the edge
  if (prevAiEdge < 0.95 && newAiEdge > prevAiEdge + 0.4) {
    score += 190;
  }

  // 5. Partial climb / close pressure bonus
  if (aiStackFrames >= 4) {
    score += 220;
  }

  return { score, lethal: false };
}

/**
 * Generates candidate shots tailored to board geometry, nearest cliff cut-angles,
 * jump-stack trajectories, obstacle-bypass spins, and cliff-escape saves.
 */
function buildCandidates(params: {
  difficulty: AIDifficulty;
  aiPose: BodyPoseSnapshot;
  playerPose: BodyPoseSnapshot;
  aiSpec: EraserSpec;
  playerSpec: EraserSpec;
}): CandidateShot[] {
  const { difficulty, aiPose, playerPose, aiSpec, playerSpec } = params;
  const dx = playerPose.x - aiPose.x;
  const dz = playerPose.z - aiPose.z;
  const dist = Math.max(0.3, Math.hypot(dx, dz));
  const baseAngle = Math.atan2(dz, dx);

  const candidates: CandidateShot[] = [];

  // 1. Direct Push power sweep
  const pushPowers =
    difficulty === 'easy'
      ? [0.55, 0.82]
      : difficulty === 'normal'
      ? [0.46, 0.68, 0.88]
      : [0.42, 0.62, 0.80, 1.0];
  for (const p of pushPowers) {
    candidates.push({ angle: baseAngle, power: p, style: 'push', intent: 'knockout' });
  }

  // 2. Billiard Cut-Angle Shots aimed to deflect player straight toward their NEAREST cliff!
  const [cliffX, cliffZ] = directionToNearestCliff(playerPose.x, playerPose.z);
  const ghostOffset = (Math.max(playerSpec.size[0], playerSpec.size[2]) + Math.max(aiSpec.size[0], aiSpec.size[2])) * 0.32;
  const ghostX = playerPose.x - cliffX * ghostOffset;
  const ghostZ = playerPose.z - cliffZ * ghostOffset;
  const cutAngle = Math.atan2(ghostZ - aiPose.z, ghostX - aiPose.x);

  if (difficulty !== 'easy') {
    const cutPowers = difficulty === 'boss' ? [0.64, 0.84, 1.0] : [0.76];
    for (const p of cutPowers) {
      candidates.push({ angle: cutAngle, power: p, style: 'push', intent: 'cut' });
    }
  }

  if (difficulty === 'boss') {
    // Extra left/right flank cut angles for slick side-cliff deflections & obstacle squeezes
    for (const deg of [-14, -7, 7, 14]) {
      const rad = baseAngle + THREE.MathUtils.degToRad(deg);
      candidates.push({ angle: rad, power: 0.78, style: 'push', intent: 'cut' });
      candidates.push({ angle: rad, power: 0.95, style: 'push', intent: 'cut' });
    }
  }

  // 3. Precision Ballistic Jump Shots (올라타기 / 따먹기 + obstacle vaulting!)
  const exactJumpPower = solveJumpPowerForDistance(aiSpec, dist);
  const jumpScales =
    difficulty === 'easy'
      ? [1.0]
      : difficulty === 'normal'
      ? [0.94, 1.0, 1.06]
      : [0.88, 0.94, 0.98, 1.02, 1.07];
  for (const sc of jumpScales) {
    const p = Math.max(0.14, Math.min(1.0, exactJumpPower * sc));
    candidates.push({ angle: baseAngle, power: p, style: 'jump', intent: 'stack' });
  }
  if (difficulty === 'boss') {
    // Slight angular spread for Jump in case opponent is rotated obliquely
    for (const deg of [-6, 6]) {
      candidates.push({
        angle: baseAngle + THREE.MathUtils.degToRad(deg),
        power: Math.max(0.14, Math.min(1.0, exactJumpPower * 0.97)),
        style: 'jump',
        intent: 'stack',
      });
    }
  }

  // 4. Corner Spin Whip Shots (curve around obstacles & twist heavy Jumbo erasers!)
  const spinBaseAngle = baseAngle - 0.16; // compensates for spin's perpendicular whip curve
  if (difficulty === 'easy') {
    candidates.push({ angle: baseAngle, power: 0.65, style: 'spin', intent: 'pressure' });
  } else if (difficulty === 'normal') {
    candidates.push({ angle: spinBaseAngle, power: 0.65, style: 'spin', intent: 'pressure' });
    candidates.push({ angle: spinBaseAngle - 0.12, power: 0.82, style: 'spin', intent: 'pressure' });
  } else {
    for (const offset of [-0.18, -0.06, 0.08]) {
      candidates.push({ angle: spinBaseAngle + offset, power: 0.62, style: 'spin', intent: 'pressure' });
      candidates.push({ angle: spinBaseAngle + offset, power: 0.86, style: 'spin', intent: 'pressure' });
    }
  }

  // 5. Defensive Cliff-Escape Shots if AI itself is dangling near the edge!
  const aiEdge = edgeMargin(aiPose.x, aiPose.z);
  if (aiEdge < 1.15 && difficulty !== 'easy') {
    const inwardAngle = Math.atan2(-aiPose.z, -aiPose.x);
    candidates.push({ angle: inwardAngle, power: 0.42, style: 'push', intent: 'escape' });
    candidates.push({ angle: inwardAngle, power: 0.48, style: 'jump', intent: 'escape' });
  }

  return candidates;
}

/**
 * 3-Tier Physics-Rollout AI:
 * - easy (쉬움): Casual friend — basic rollouts + relaxed human error (±7.5° / ±12%)
 * - normal (보통): Skilled classmate — 15+ physics rollouts, avoids self-KO, jumps obstacles (±3° / ±5%)
 * - boss (반장급): Ruthless classroom champion — 30+ physics rollouts including billiard cliff cuts,
 *   sniper 올라타기 jumps, obstacle curve spins, & edge rescues (±0.65° / ±1.5%)!
 */
export function computeAIShot(params: {
  difficulty: AIDifficulty;
  playerPose: BodyPoseSnapshot;
  aiPose: BodyPoseSnapshot;
  aiSpec: EraserSpec;
  playerSpec: EraserSpec;
  obstacles: ObstacleSnapshot[];
}): AIShotPlan {
  const { difficulty, playerPose, aiPose, aiSpec, playerSpec, obstacles } = params;

  const candidates = buildCandidates({
    difficulty,
    aiPose,
    playerPose,
    aiSpec,
    playerSpec,
  });

  const scored = candidates.map((candidate) => {
    const res = evaluateShotRollout({
      candidate,
      playerPose,
      aiPose,
      playerSpec,
      aiSpec,
      obstacles,
    });
    return { candidate, score: res.score, lethal: res.lethal };
  });

  scored.sort((a, b) => b.score - a.score);

  // Pick candidate based on difficulty tier
  let chosen = scored[0].candidate;
  if (difficulty === 'easy' && scored.length >= 3) {
    // Easy occasionally picks 2nd or 3rd best shot instead of strictly optimal
    const pickIdx = Math.random() < 0.55 ? 0 : Math.random() < 0.7 ? 1 : 2;
    chosen = scored[pickIdx].candidate;
  } else if (difficulty === 'normal' && scored.length >= 2 && !scored[0].lethal) {
    // Normal almost always picks best, occasionally 2nd best when no instant KO
    if (Math.random() < 0.22 && scored[1].score > scored[0].score - 120) {
      chosen = scored[1].candidate;
    }
  }

  // Apply realistic execution precision per tier
  const angleSpreadDeg =
    difficulty === 'easy' ? 7.5 : difficulty === 'normal' ? 2.8 : 0.65;
  const powerSpread =
    difficulty === 'easy' ? 0.12 : difficulty === 'normal' ? 0.048 : 0.015;

  const jitterAngle = (Math.random() * 2 - 1) * THREE.MathUtils.degToRad(angleSpreadDeg);
  const jitterPower = (Math.random() * 2 - 1) * powerSpread;

  const finalAngle = chosen.angle + jitterAngle;
  const finalPower = Math.max(0.12, Math.min(1.0, chosen.power + jitterPower));

  return {
    dirX: Math.cos(finalAngle),
    dirZ: Math.sin(finalAngle),
    power: finalPower,
    style: chosen.style,
    intent: chosen.intent,
  };
}
