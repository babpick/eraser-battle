import * as THREE from 'three';
import {
  DESK,
  DESK_THEMES,
  GRAVITY,
  type DeskThemeId,
  type EraserSpec,
  type ObstacleKind,
  type StrikeStyle,
} from './types';
import {
  createDeskTopTexture,
  createEraserSleeveTexture,
  createGlueLabelTexture,
  createMonaniBarrelTexture,
  createRubberTexture,
  createRulerTexture,
  createSteelRulerTexture,
  createWoodTexture,
  createYellowPencilTexture,
} from './textures';

export interface ClassroomDeskRig {
  root: THREE.Group;
  applyTheme: (theme: DeskThemeId) => void;
}

export function createClassroomScene(initialTheme: DeskThemeId = 'classic_wood'): ClassroomDeskRig {
  const root = new THREE.Group();
  const topThickness = 0.34;

  const themeTexCache = new Map<
    DeskThemeId,
    { topTex: THREE.CanvasTexture; sideTex: THREE.CanvasTexture }
  >();

  const getThemeTextures = (id: DeskThemeId) => {
    let entry = themeTexCache.get(id);
    if (!entry) {
      const meta = DESK_THEMES[id];
      entry = {
        topTex: createDeskTopTexture(id),
        sideTex: createWoodTexture(meta.sideWoodHex, meta.sideDarkHex, id.length * 13 + 7),
      };
      themeTexCache.set(id, entry);
    }
    return entry;
  };

  const initialTex = getThemeTextures(initialTheme);
  const topMat = new THREE.MeshStandardMaterial({
    map: initialTex.topTex,
    roughness: 0.56,
    metalness: 0.04,
  });
  const sideMat = new THREE.MeshStandardMaterial({
    map: initialTex.sideTex,
    roughness: 0.65,
    metalness: 0.05,
  });

  const deskGeo = new THREE.BoxGeometry(DESK.width, topThickness, DESK.depth);
  const deskMesh = new THREE.Mesh(deskGeo, [
    sideMat,
    sideMat,
    topMat,
    sideMat,
    sideMat,
    sideMat,
  ]);
  deskMesh.position.set(0, -topThickness * 0.5, 0);
  deskMesh.receiveShadow = true;
  deskMesh.castShadow = true;
  root.add(deskMesh);

  const trimMat = new THREE.MeshStandardMaterial({
    color: DESK_THEMES[initialTheme].trimHex,
    roughness: 0.6,
    metalness: 0.08,
  });
  const trimMesh = new THREE.Mesh(
    new THREE.BoxGeometry(DESK.width + 0.06, 0.14, DESK.depth + 0.06),
    trimMat
  );
  trimMesh.position.set(0, -topThickness + 0.07, 0);
  trimMesh.castShadow = true;
  trimMesh.receiveShadow = true;
  root.add(trimMesh);

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#6b7280',
    roughness: 0.42,
    metalness: 0.68,
  });

  const cubbyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(DESK.width - 1.2, 0.72, DESK.depth - 1.3),
    steelMat
  );
  cubbyMesh.position.set(0, -topThickness - 0.42, -0.1);
  cubbyMesh.castShadow = true;
  root.add(cubbyMesh);

  const bookMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.16, 1.9),
    new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.7 })
  );
  bookMesh.position.set(-1.5, -topThickness - 0.62, 1.75);
  bookMesh.rotation.y = 0.08;
  root.add(bookMesh);

  const legHeight = 3.9;
  const legGeo = new THREE.CylinderGeometry(0.14, 0.13, legHeight, 10);
  const legOffsetX = DESK.halfWidth - 0.65;
  const legOffsetZ = DESK.halfDepth - 0.65;
  for (const [lx, lz] of [
    [-legOffsetX, -legOffsetZ],
    [legOffsetX, -legOffsetZ],
    [-legOffsetX, legOffsetZ],
    [legOffsetX, legOffsetZ],
  ] as [number, number][]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, -topThickness - legHeight * 0.5, lz);
    leg.castShadow = true;
    root.add(leg);
  }

  const barGeo = new THREE.CylinderGeometry(0.08, 0.08, DESK.depth - 1.3, 8);
  barGeo.rotateX(Math.PI / 2);
  for (const sx of [-legOffsetX, legOffsetX]) {
    const bar = new THREE.Mesh(barGeo, steelMat);
    bar.position.set(sx, -3.2, 0);
    root.add(bar);
  }

  const floorTex = createWoodTexture('#b88959', '#734b25', 99);
  floorTex.repeat.set(8, 8);
  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 70),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.04 })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -4.24;
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const sunPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({
      color: '#fff3c4',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    })
  );
  sunPatch.rotation.x = -Math.PI / 2;
  sunPatch.rotation.z = 0.25;
  sunPatch.position.set(3.2, -4.22, -2.5);
  root.add(sunPatch);

  const applyTheme = (theme: DeskThemeId) => {
    const tex = getThemeTextures(theme);
    const meta = DESK_THEMES[theme];
    topMat.map = tex.topTex;
    topMat.needsUpdate = true;
    sideMat.map = tex.sideTex;
    sideMat.needsUpdate = true;
    trimMat.color.set(meta.trimHex);
  };

  return { root, applyTheme };
}

export function createEraserMesh(
  spec: EraserSpec,
  playerLabel: string,
  playerColor: string
): THREE.Group {
  const [w, h, d] = spec.size;
  const group = new THREE.Group();

  const rubberMat = new THREE.MeshStandardMaterial({
    map: createRubberTexture(spec.id),
    roughness: 0.85,
    metalness: 0.02,
  });
  const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rubberMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  group.add(coreMesh);

  const sleeveCoverage = spec.id === 'half' ? 0.56 : spec.id === 'jumbo' ? 0.74 : 0.7;
  const sleeveW = w * sleeveCoverage;
  const sleeveOffset = spec.id === 'half' ? -w * 0.12 : -w * 0.04;
  const sleeveMat = new THREE.MeshStandardMaterial({
    map: createEraserSleeveTexture(spec.id, {
      label: playerLabel,
      color: playerColor,
    }),
    roughness: 0.48,
    metalness: 0.06,
  });
  const openEndMat = new THREE.MeshStandardMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  const sleeveMesh = new THREE.Mesh(new THREE.BoxGeometry(sleeveW, h + 0.012, d + 0.012), [
    openEndMat,
    openEndMat,
    sleeveMat,
    sleeveMat,
    sleeveMat,
    sleeveMat,
  ]);
  sleeveMesh.position.x = sleeveOffset;
  sleeveMesh.castShadow = true;
  sleeveMesh.receiveShadow = true;
  group.add(sleeveMesh);

  const bandMat = new THREE.MeshStandardMaterial({
    color: playerColor,
    roughness: 0.35,
    metalness: 0.1,
  });
  const bandMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, h + 0.024, d + 0.024), bandMat);
  bandMesh.position.x = sleeveOffset + sleeveW * 0.5 - 0.04;
  group.add(bandMesh);

  if (spec.id === 'modded') {
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#e5e7eb',
      roughness: 0.18,
      metalness: 0.92,
    });
    const graphiteMat = new THREE.MeshStandardMaterial({
      color: '#27272a',
      roughness: 0.25,
      metalness: 0.65,
    });

    const pinGeo = new THREE.BoxGeometry(w * 0.72, 0.022, 0.04);
    for (const pz of [-d * 0.32, d * 0.32]) {
      const pin = new THREE.Mesh(pinGeo, metalMat);
      pin.position.set(0, -h * 0.5 + 0.008, pz);
      group.add(pin);
    }

    const crossPinGeo = new THREE.BoxGeometry(0.036, 0.055, d * 0.76);
    for (const px of [-w * 0.34, 0, w * 0.34]) {
      const cpin = new THREE.Mesh(crossPinGeo, metalMat);
      cpin.position.set(px, -h * 0.5 + 0.022, 0);
      group.add(cpin);
    }

    const leadGeo = new THREE.CylinderGeometry(0.018, 0.018, w * 0.88, 6);
    leadGeo.rotateZ(Math.PI / 2);
    for (const lz of [-d * 0.12, d * 0.12]) {
      const lead = new THREE.Mesh(leadGeo, graphiteMat);
      lead.position.set(0.04, -h * 0.5 + 0.012, lz);
      group.add(lead);
    }

    const tackHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.024, 12),
      metalMat
    );
    tackHead.position.set(w * 0.39, h * 0.5 + 0.008, 0);
    group.add(tackHead);
  }

  return group;
}

export function createObstacleMesh(kind: ObstacleKind): THREE.Group {
  switch (kind) {
    case 'ruler':
      return createRulerMesh();
    case 'steel_ruler':
      return createSteelRulerMesh();
    case 'pen':
      return createMonaniPenMesh();
    case 'pencil':
      return createYellowPencilMesh();
    case 'glue':
      return createGlueStickMesh();
    case 'sharpener':
      return createSharpenerMesh();
  }
}

function createRulerMesh(): THREE.Group {
  const group = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({
    map: createRulerTexture(),
    roughness: 0.36,
    metalness: 0.06,
  });
  const sideMat = new THREE.MeshStandardMaterial({
    color: '#e5be70',
    roughness: 0.42,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.6), [
    sideMat,
    sideMat,
    topMat,
    sideMat,
    sideMat,
    sideMat,
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function createSteelRulerMesh(): THREE.Group {
  const group = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({
    map: createSteelRulerTexture(),
    roughness: 0.22,
    metalness: 0.85,
  });
  const sideMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.2,
    metalness: 0.9,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.09, 0.48), [
    sideMat,
    sideMat,
    topMat,
    sideMat,
    sideMat,
    sideMat,
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function createMonaniPenMesh(): THREE.Group {
  const group = new THREE.Group();
  const barrelLen = 2.2;
  const radius = 0.11;

  const whiteMat = new THREE.MeshStandardMaterial({
    map: createMonaniBarrelTexture(),
    roughness: 0.32,
    metalness: 0.05,
  });
  const blackMat = new THREE.MeshStandardMaterial({
    color: '#18181b',
    roughness: 0.35,
    metalness: 0.15,
  });
  const steelTipMat = new THREE.MeshStandardMaterial({
    color: '#d4d4d8',
    roughness: 0.2,
    metalness: 0.9,
  });

  const barrelGeo = new THREE.CylinderGeometry(radius, radius, barrelLen, 6);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, whiteMat);
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  group.add(barrel);

  const coneGeo = new THREE.ConeGeometry(radius * 0.96, 0.42, 12);
  coneGeo.rotateZ(-Math.PI / 2);
  const cone = new THREE.Mesh(coneGeo, blackMat);
  cone.position.x = barrelLen * 0.5 + 0.21;
  cone.castShadow = true;
  group.add(cone);

  const nibGeo = new THREE.ConeGeometry(0.028, 0.1, 8);
  nibGeo.rotateZ(-Math.PI / 2);
  const nib = new THREE.Mesh(nibGeo, steelTipMat);
  nib.position.x = barrelLen * 0.5 + 0.45;
  group.add(nib);

  const capGeo = new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 0.22, 6);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, blackMat);
  cap.position.x = -barrelLen * 0.5 - 0.11;
  cap.castShadow = true;
  group.add(cap);

  const clickerGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.2, 8);
  clickerGeo.rotateZ(Math.PI / 2);
  const clicker = new THREE.Mesh(clickerGeo, blackMat);
  clicker.position.x = -barrelLen * 0.5 - 0.28;
  group.add(clicker);

  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.03, 0.05), blackMat);
  clip.position.set(-barrelLen * 0.5 + 0.35, radius + 0.025, 0);
  group.add(clip);

  return group;
}

function createYellowPencilMesh(): THREE.Group {
  const group = new THREE.Group();
  const barrelLen = 2.35;
  const radius = 0.1;

  const bodyMat = new THREE.MeshStandardMaterial({
    map: createYellowPencilTexture(),
    roughness: 0.42,
    metalness: 0.05,
  });
  const woodConeMat = new THREE.MeshStandardMaterial({
    color: '#e6c596',
    roughness: 0.72,
  });
  const leadMat = new THREE.MeshStandardMaterial({
    color: '#27272a',
    roughness: 0.3,
    metalness: 0.5,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#d4d4d8',
    roughness: 0.22,
    metalness: 0.85,
  });
  const pinkEraserMat = new THREE.MeshStandardMaterial({
    color: '#fb7185',
    roughness: 0.8,
  });

  const barrelGeo = new THREE.CylinderGeometry(radius, radius, barrelLen, 6);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, bodyMat);
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  group.add(barrel);

  const coneGeo = new THREE.ConeGeometry(radius * 0.96, 0.42, 10);
  coneGeo.rotateZ(-Math.PI / 2);
  const cone = new THREE.Mesh(coneGeo, woodConeMat);
  cone.position.x = barrelLen * 0.5 + 0.21;
  cone.castShadow = true;
  group.add(cone);

  const tipGeo = new THREE.ConeGeometry(0.036, 0.14, 8);
  tipGeo.rotateZ(-Math.PI / 2);
  const tip = new THREE.Mesh(tipGeo, leadMat);
  tip.position.x = barrelLen * 0.5 + 0.43;
  group.add(tip);

  const ferruleGeo = new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.2, 12);
  ferruleGeo.rotateZ(Math.PI / 2);
  const ferrule = new THREE.Mesh(ferruleGeo, metalMat);
  ferrule.position.x = -barrelLen * 0.5 - 0.1;
  ferrule.castShadow = true;
  group.add(ferrule);

  const eraserGeo = new THREE.CylinderGeometry(radius * 0.94, radius * 0.94, 0.22, 12);
  eraserGeo.rotateZ(Math.PI / 2);
  const backEraser = new THREE.Mesh(eraserGeo, pinkEraserMat);
  backEraser.position.x = -barrelLen * 0.5 - 0.3;
  backEraser.castShadow = true;
  group.add(backEraser);

  return group;
}

function createGlueStickMesh(): THREE.Group {
  const group = new THREE.Group();
  const radius = 0.28;
  const totalH = 0.92;

  const bodyMat = new THREE.MeshStandardMaterial({
    map: createGlueLabelTexture(),
    roughness: 0.38,
    metalness: 0.05,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    roughness: 0.32,
    metalness: 0.06,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    roughness: 0.4,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.56, 18), bodyMat);
  body.position.y = -0.02;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.04, radius * 1.04, 0.22, 18),
    capMat
  );
  cap.position.y = totalH * 0.5 - 0.11;
  cap.castShadow = true;
  group.add(cap);

  const dial = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.16, 18),
    baseMat
  );
  dial.position.y = -totalH * 0.5 + 0.08;
  dial.castShadow = true;
  group.add(dial);

  return group;
}

function createSharpenerMesh(): THREE.Group {
  const group = new THREE.Group();
  const w = 0.72;
  const h = 0.42;
  const d = 0.58;

  const plasticMat = new THREE.MeshStandardMaterial({
    color: '#0ea5e9',
    roughness: 0.26,
    metalness: 0.08,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.16,
    metalness: 0.92,
  });
  const holeMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.9,
  });

  const block = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasticMat);
  block.castShadow = true;
  block.receiveShadow = true;
  group.add(block);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, 0.025, d * 0.42), bladeMat);
  blade.position.set(0, h * 0.5 + 0.01, -0.04);
  blade.rotation.y = 0.14;
  group.add(blade);

  const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 10), bladeMat);
  screw.position.set(0.12, h * 0.5 + 0.018, -0.04);
  group.add(screw);

  const holeGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14);
  holeGeo.rotateZ(Math.PI / 2);
  const hole = new THREE.Mesh(holeGeo, holeMat);
  hole.position.set(w * 0.5 - 0.01, 0, 0);
  group.add(hole);

  return group;
}

export class AimVisualizer {
  public readonly root = new THREE.Group();

  private readonly activeRing: THREE.Mesh;
  private readonly activeRingMat: THREE.MeshBasicMaterial;

  private readonly arrowGroup = new THREE.Group();
  private readonly arrowShaft: THREE.Mesh;
  private readonly arrowHead: THREE.Mesh;
  private readonly arrowMat: THREE.MeshBasicMaterial;

  private readonly arcGroup = new THREE.Group();
  private readonly arcDots: THREE.Mesh[] = [];
  private readonly arcMat: THREE.MeshBasicMaterial;
  private readonly landingRing: THREE.Mesh;
  private readonly landingRingMat: THREE.MeshBasicMaterial;

  private readonly spinHalo: THREE.Mesh;
  private readonly spinHaloMat: THREE.MeshBasicMaterial;

  private pulseTime = 0;

  constructor() {
    this.activeRingMat = new THREE.MeshBasicMaterial({
      color: '#2563eb',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringGeo = new THREE.RingGeometry(0.68, 0.86, 36);
    ringGeo.rotateX(-Math.PI / 2);
    this.activeRing = new THREE.Mesh(ringGeo, this.activeRingMat);
    this.activeRing.position.y = 0.025;
    this.root.add(this.activeRing);

    this.arrowMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });

    const shaftGeo = new THREE.BoxGeometry(0.22, 0.05, 1.0);
    shaftGeo.translate(0, 0, 0.5);
    this.arrowShaft = new THREE.Mesh(shaftGeo, this.arrowMat);

    const headGeo = new THREE.ConeGeometry(0.32, 0.56, 3);
    headGeo.rotateX(Math.PI / 2);
    this.arrowHead = new THREE.Mesh(headGeo, this.arrowMat);

    this.arrowGroup.add(this.arrowShaft, this.arrowHead);
    this.arrowGroup.visible = false;
    this.root.add(this.arrowGroup);

    this.arcMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.92,
    });
    const dotGeo = new THREE.SphereGeometry(0.085, 10, 10);
    for (let i = 0; i < 16; i++) {
      const dot = new THREE.Mesh(dotGeo, this.arcMat);
      dot.visible = false;
      this.arcDots.push(dot);
      this.arcGroup.add(dot);
    }

    this.landingRingMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const landGeo = new THREE.RingGeometry(0.28, 0.44, 28);
    landGeo.rotateX(-Math.PI / 2);
    this.landingRing = new THREE.Mesh(landGeo, this.landingRingMat);
    this.landingRing.visible = false;
    this.arcGroup.add(this.landingRing);
    this.arcGroup.visible = false;
    this.root.add(this.arcGroup);

    this.spinHaloMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const spinGeo = new THREE.RingGeometry(0.56, 0.72, 24, 1, 0, Math.PI * 1.45);
    spinGeo.rotateX(-Math.PI / 2);
    this.spinHalo = new THREE.Mesh(spinGeo, this.spinHaloMat);
    this.spinHalo.visible = false;
    this.root.add(this.spinHalo);
  }

  public setActiveRing(visible: boolean, x: number, z: number, colorHex: string, radiusScale = 1): void {
    this.activeRing.visible = visible;
    if (!visible) return;
    this.activeRing.position.set(x, 0.025, z);
    this.activeRingMat.color.set(colorHex);
    const pulse = 1 + Math.sin(this.pulseTime * 5.2) * 0.07;
    this.activeRing.scale.setScalar(radiusScale * pulse);
  }

  public tick(dt: number): void {
    this.pulseTime += dt;
    if (this.spinHalo.visible) {
      this.spinHalo.rotation.y -= dt * 8.5;
    }
  }

  public hideAim(): void {
    this.arrowGroup.visible = false;
    this.arcGroup.visible = false;
    this.spinHalo.visible = false;
  }

  public updateAim(params: {
    origin: THREE.Vector3;
    dirX: number;
    dirZ: number;
    power: number;
    style: StrikeStyle;
    predictedVel: THREE.Vector3;
    cancelled: boolean;
    overdrive?: boolean;
    assistLevel?: 'full' | 'partial' | 'pro';
  }): void {
    const {
      origin,
      dirX,
      dirZ,
      power,
      style,
      predictedVel,
      cancelled,
      overdrive = false,
      assistLevel = 'full',
    } = params;

    if (cancelled || power < 0.03) {
      this.hideAim();
      return;
    }

    const angle = Math.atan2(dirX, dirZ);

    if (style === 'push') {
      this.arcGroup.visible = false;
      this.spinHalo.visible = false;
      this.arrowGroup.visible = true;

      const color = overdrive
        ? new THREE.Color('#ef4444')
        : new THREE.Color().setHSL(0.13 - power * 0.12, 0.96, 0.54);
      this.arrowMat.color.copy(color);

      const maxLen = assistLevel === 'pro' ? 2.15 : assistLevel === 'partial' ? 2.65 : 3.1;
      const length = 0.72 + power * maxLen;
      this.arrowGroup.position.set(origin.x, Math.max(0.06, origin.y * 0.45), origin.z);
      this.arrowGroup.rotation.set(0, angle, 0);

      const startOffset = 0.52;
      this.arrowShaft.position.set(0, 0, startOffset);
      this.arrowShaft.scale.set(1 + power * 0.35, 1, length);
      this.arrowHead.position.set(0, 0, startOffset + length + 0.24);
      this.arrowHead.scale.setScalar(0.85 + power * 0.45);
    } else if (style === 'jump') {
      this.arrowGroup.visible = false;
      this.spinHalo.visible = false;
      this.arcGroup.visible = true;

      const color = overdrive
        ? new THREE.Color('#f43f5e')
        : new THREE.Color().setHSL(0.55 - power * 0.14, 0.92, 0.56);
      this.arcMat.color.copy(color);
      this.landingRingMat.color.copy(color);

      const vy = Math.max(0.5, predictedVel.y);
      const flightTime = (2 * vy) / Math.abs(GRAVITY);
      const count = this.arcDots.length;
      const visibleLimit =
        assistLevel === 'pro' ? 0.52 : assistLevel === 'partial' ? 0.72 : 1.0;

      for (let i = 0; i < count; i++) {
        const frac = (i + 1) / (count + 1);
        const dot = this.arcDots[i];
        if (frac > visibleLimit) {
          dot.visible = false;
          continue;
        }
        const t = frac * flightTime;
        const px = origin.x + predictedVel.x * t;
        const py = origin.y + vy * t + 0.5 * GRAVITY * t * t;
        const pz = origin.z + predictedVel.z * t;

        dot.visible = true;
        dot.position.set(px, Math.max(0.05, py), pz);
        const fade = assistLevel === 'full' ? 1 : Math.max(0.35, 1 - (frac / visibleLimit) * 0.65);
        dot.scale.setScalar((0.68 + Math.sin(frac * Math.PI) * 0.52) * fade);
      }

      if (assistLevel === 'full') {
        const landX = origin.x + predictedVel.x * flightTime;
        const landZ = origin.z + predictedVel.z * flightTime;
        const onDesk = Math.abs(landX) <= DESK.halfWidth && Math.abs(landZ) <= DESK.halfDepth;
        this.landingRing.visible = true;
        this.landingRing.position.set(landX, 0.035, landZ);
        this.landingRingMat.color.set(onDesk ? color : new THREE.Color('#ef4444'));
        this.landingRing.scale.setScalar(0.95 + Math.sin(this.pulseTime * 8) * 0.12);
      } else {
        this.landingRing.visible = false;
      }
    } else {
      this.arrowGroup.visible = true;
      this.arcGroup.visible = true;
      this.spinHalo.visible = true;

      const spinColor = overdrive ? new THREE.Color('#f43f5e') : new THREE.Color('#c026d3');
      this.arrowMat.color.copy(spinColor);
      this.arcMat.color.set(overdrive ? '#fb7185' : '#d946ef');
      this.landingRing.visible = false;

      const length = 0.55 + power * (assistLevel === 'pro' ? 1.45 : 1.9);
      this.arrowGroup.position.set(origin.x, Math.max(0.06, origin.y * 0.45), origin.z);
      this.arrowGroup.rotation.set(0, angle, 0);
      this.arrowShaft.position.set(0, 0, 0.5);
      this.arrowShaft.scale.set(0.85, 1, length);
      this.arrowHead.position.set(0, 0, 0.5 + length + 0.2);
      this.arrowHead.scale.setScalar(0.9);

      const perpX = -dirZ;
      const perpZ = dirX;
      const count = assistLevel === 'pro' ? 6 : 10;
      for (let i = 0; i < this.arcDots.length; i++) {
        const dot = this.arcDots[i];
        if (i >= count) {
          dot.visible = false;
          continue;
        }
        dot.visible = true;
        const frac = (i + 1) / count;
        const dist = 0.7 + frac * (1.1 + power * 2.5);
        const curve = frac * frac * (0.45 + power * 0.9);
        dot.position.set(
          origin.x + dirX * dist + perpX * curve,
          0.14 + Math.sin(frac * Math.PI) * (0.28 * power),
          origin.z + dirZ * dist + perpZ * curve
        );
        dot.scale.setScalar(0.65 + (1 - frac) * 0.4);
      }

      this.spinHalo.position.set(origin.x, 0.04, origin.z);
      this.spinHalo.scale.setScalar(0.95 + power * 0.35);
    }
  }
}

export class ImpactParticles {
  public readonly group = new THREE.Group();
  private readonly particles: {
    mesh: THREE.Mesh;
    vel: THREE.Vector3;
    life: number;
    maxLife: number;
  }[] = [];

  private readonly geo = new THREE.BoxGeometry(0.08, 0.05, 0.08);
  private readonly matCache = new Map<string, THREE.MeshBasicMaterial>();

  private getMaterial(colorHex: string): THREE.MeshBasicMaterial {
    let mat = this.matCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      this.matCache.set(colorHex, mat);
    }
    return mat;
  }

  public spawn(pos: THREE.Vector3, count = 10, colorHex = '#fffbeb', spread = 3.2): void {
    const mat = this.getMaterial(colorHex);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.position.copy(pos);
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.4 + Math.random() * 0.8) * spread;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        1.4 + Math.random() * 2.6,
        Math.sin(angle) * speed
      );
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
      });
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y += GRAVITY * 0.65 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 10;
      p.mesh.rotation.z += dt * 8;
      p.mesh.scale.setScalar(Math.max(0.01, 1 - p.life / p.maxLife));
    }
  }
}
