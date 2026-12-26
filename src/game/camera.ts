import * as THREE from 'three';
import { DESK, type CameraViewMode } from './types';

export interface DragBasisXZ {
  rightX: number;
  rightZ: number;
  forwardX: number;
  forwardZ: number;
}

/**
 * Responsive auto-framing camera controller.
 * Automatically adjusts FOV and distance on resize / orientationchange / visualViewport
 * so the entire school desk stays cleanly visible on portrait phones, tablets, and desktop monitors.
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  private viewMode: CameraViewMode = 'default';

  private targetPos = new THREE.Vector3(0, 10, 10);
  private targetLookAt = new THREE.Vector3(0, 0, 0);
  private currentPos = new THREE.Vector3(0, 10, 10);
  private currentLookAt = new THREE.Vector3(0, 0, 0);

  private shakeMagnitude = 0;
  private viewportWidth = 1;
  private viewportHeight = 1;
  private initialized = false;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.2, 120);
  }

  public getViewMode(): CameraViewMode {
    return this.viewMode;
  }

  public setViewMode(mode: CameraViewMode): void {
    this.viewMode = mode;
    this.recomputeFraming(false);
  }

  public toggleViewMode(): CameraViewMode {
    this.setViewMode(this.viewMode === 'default' ? 'top' : 'default');
    return this.viewMode;
  }

  public addShake(amount: number): void {
    this.shakeMagnitude = Math.min(0.28, this.shakeMagnitude + amount);
  }

  public resize(width: number, height: number, snap = false): void {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
    this.camera.aspect = this.viewportWidth / this.viewportHeight;
    this.recomputeFraming(snap || !this.initialized);
    this.initialized = true;
  }

  /**
   * Computes exact distance needed so the padded desk bounding box fits within both
   * horizontal and vertical frustums across portrait and landscape screens.
   */
  private recomputeFraming(snap: boolean): void {
    const aspect = this.viewportWidth / this.viewportHeight;
    const isPortrait = aspect < 0.95;

    // Gentle FOV adaptation: slightly wider in narrow portrait so distance stays natural
    const vFovDeg = this.viewMode === 'top' ? (isPortrait ? 44 : 38) : isPortrait ? 46 : 40;
    this.camera.fov = vFovDeg;
    this.camera.updateProjectionMatrix();

    const vFovRad = THREE.MathUtils.degToRad(vFovDeg);
    const tanHalfV = Math.tan(vFovRad * 0.5);
    const tanHalfH = tanHalfV * aspect;

    // Viewing direction unit vector (from target toward camera)
    const dirToCam = new THREE.Vector3();
    if (this.viewMode === 'top') {
      // Nearly straight overhead (+0.025 Z keeps camera.up=(0,1,0) completely singularity-free)
      dirToCam.set(0, 0.999, 0.045).normalize();
    } else {
      // Slightly steeper angle on portrait phones so desk fills vertical viewport nicely
      const elevationDeg = isPortrait ? 50 : 42;
      const rad = THREE.MathUtils.degToRad(elevationDeg);
      dirToCam.set(0, Math.sin(rad), Math.cos(rad)).normalize();
    }

    // Shift look-at target slightly toward +Z to leave comfortable room for bottom strike buttons
    const lookTarget = new THREE.Vector3(
      0,
      this.viewMode === 'top' ? 0 : -0.15,
      this.viewMode === 'top' ? (isPortrait ? 0.35 : 0.25) : isPortrait ? 0.45 : 0.32
    );

    // Camera local orthonormal basis at target
    const camRight = new THREE.Vector3(1, 0, 0);
    const camForward = dirToCam.clone().negate(); // from cam toward target
    const camUp = new THREE.Vector3().crossVectors(camRight, camForward).normalize();

    // Padded desk bounding box (ensures entire tabletop + slight margin around edges never clip)
    const padX = isPortrait ? 0.65 : 0.85;
    const padZ = isPortrait ? 0.9 : 0.8;
    const hx = DESK.halfWidth + padX;
    const hz = DESK.halfDepth + padZ;
    const yMin = -0.35;
    const yMax = 0.65;

    // Usable screen fill ratios (reserving space for top bar & bottom buttons)
    const fillX = isPortrait ? 0.92 : 0.88;
    const fillY = isPortrait ? 0.72 : 0.76;

    let requiredDist = 8.0;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const cy of [yMin, yMax]) {
          const offset = new THREE.Vector3(sx * hx, cy, sz * hz).sub(lookTarget);
          const rx = Math.abs(offset.dot(camRight));
          const ry = Math.abs(offset.dot(camUp));
          // Depth offset along dirToCam (positive means corner is closer to camera!)
          const towardCam = offset.dot(dirToCam);

          const distH = rx / (tanHalfH * fillX) + towardCam;
          const distV = ry / (tanHalfV * fillY) + towardCam;
          requiredDist = Math.max(requiredDist, distH, distV);
        }
      }
    }

    this.targetLookAt.copy(lookTarget);
    this.targetPos.copy(lookTarget).addScaledVector(dirToCam, requiredDist);

    if (snap) {
      this.currentPos.copy(this.targetPos);
      this.currentLookAt.copy(this.targetLookAt);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
    }
  }

  public update(dt: number): void {
    const smooth = 1 - Math.exp(-8.5 * dt);
    this.currentPos.lerp(this.targetPos, smooth);
    this.currentLookAt.lerp(this.targetLookAt, smooth);

    this.camera.position.copy(this.currentPos);
    if (this.shakeMagnitude > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeMagnitude;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeMagnitude;
      this.shakeMagnitude *= Math.exp(-14 * dt);
    } else {
      this.shakeMagnitude = 0;
    }

    this.camera.lookAt(this.currentLookAt);
  }

  /**
   * Returns screen-aligned horizontal right & forward unit vectors on the desk XZ plane.
   * Works identically in both default 3/4 view and overhead top view!
   */
  public getDragBasisXZ(): DragBasisXZ {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    right.y = 0;
    if (right.lengthSq() < 1e-4) {
      right.set(1, 0, 0);
    } else {
      right.normalize();
    }
    // Cross worldUp (0,1,0) with right -> points forward into screen (-Z when right is +X)
    const forward = new THREE.Vector3(0, 1, 0).cross(right).normalize();
    return {
      rightX: right.x,
      rightZ: right.z,
      forwardX: forward.x,
      forwardZ: forward.z,
    };
  }
}
