import { OVERDRIVE_THRESHOLD, type AimState, type StrikeStyle } from './types';
import type { DragBasisXZ } from './camera';

export interface PointerControlsCallbacks {
  canAim: () => boolean;
  getStyle: () => StrikeStyle;
  getDragBasis: () => DragBasisXZ;
  /** Max angular hand-tremor sway in radians when pulling into Overdrive (>84% power) */
  getOverdriveTremorRad: () => number;
  onAimChange: (state: AimState) => void;
  onLaunch: (dirX: number, dirZ: number, power: number, style: StrikeStyle) => void;
  onFirstPointerDown?: () => void;
}

/**
 * Unified PC Mouse & Mobile Touch slingshot controls built strictly on Pointer Events.
 * Includes high-power "손끝 긴장 떨림" overdrive sway for skill-based full-power timing.
 */
export class PointerControls {
  private readonly element: HTMLElement;
  private readonly cb: PointerControlsCallbacks;

  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private currX = 0;
  private currY = 0;
  private tremorClock = 0;

  private lastAim: AimState = {
    active: false,
    cancelled: false,
    dirX: 1,
    dirZ: 0,
    power: 0,
    overdrive: false,
    style: 'push',
  };

  constructor(element: HTMLElement, callbacks: PointerControlsCallbacks) {
    this.element = element;
    this.cb = callbacks;

    this.element.addEventListener('pointerdown', this.handlePointerDown);
    this.element.addEventListener('pointermove', this.handlePointerMove);
    this.element.addEventListener('pointerup', this.handlePointerUp);
    this.element.addEventListener('pointercancel', this.handlePointerCancel);
    this.element.addEventListener('contextmenu', this.preventDefault);
    this.element.addEventListener('gesturestart', this.preventDefault);
    this.element.addEventListener('gesturechange', this.preventDefault);
  }

  public dispose(): void {
    this.element.removeEventListener('pointerdown', this.handlePointerDown);
    this.element.removeEventListener('pointermove', this.handlePointerMove);
    this.element.removeEventListener('pointerup', this.handlePointerUp);
    this.element.removeEventListener('pointercancel', this.handlePointerCancel);
    this.element.removeEventListener('contextmenu', this.preventDefault);
    this.element.removeEventListener('gesturestart', this.preventDefault);
    this.element.removeEventListener('gesturechange', this.preventDefault);
  }

  /**
   * Called each frame so overdrive hand-tremor animates live even when holding finger steady.
   */
  public tick(dt: number): void {
    if (this.activePointerId === null || !this.cb.canAim()) return;
    this.tremorClock += dt;
    if (this.lastAim.overdrive && this.cb.getOverdriveTremorRad() > 0.001) {
      this.computeAimFromPointer(this.currX, this.currY);
      this.cb.onAimChange(this.lastAim);
    }
  }

  public cancelActiveDrag(): void {
    if (this.activePointerId !== null) {
      try {
        this.element.releasePointerCapture(this.activePointerId);
      } catch {
        // Ignore if capture already released
      }
      this.activePointerId = null;
      this.lastAim = {
        active: false,
        cancelled: false,
        dirX: 1,
        dirZ: 0,
        power: 0,
        overdrive: false,
        style: this.cb.getStyle(),
      };
      this.cb.onAimChange(this.lastAim);
    }
  }

  private preventDefault = (e: Event): void => {
    e.preventDefault();
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.cb.onFirstPointerDown?.();

    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.activePointerId !== null) return;
    if (!this.cb.canAim()) return;

    e.preventDefault();
    this.activePointerId = e.pointerId;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.currX = e.clientX;
    this.currY = e.clientY;
    this.tremorClock = 0;

    try {
      this.element.setPointerCapture(e.pointerId);
    } catch {
      // Fallback if unsupported
    }

    this.lastAim = {
      active: true,
      cancelled: true,
      dirX: 1,
      dirZ: 0,
      power: 0,
      overdrive: false,
      style: this.cb.getStyle(),
    };
    this.cb.onAimChange(this.lastAim);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    if (!this.cb.canAim()) {
      this.cancelActiveDrag();
      return;
    }

    e.preventDefault();
    this.currX = e.clientX;
    this.currY = e.clientY;
    this.computeAimFromPointer(this.currX, this.currY);
    this.cb.onAimChange(this.lastAim);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    e.preventDefault();

    this.currX = e.clientX;
    this.currY = e.clientY;
    this.computeAimFromPointer(this.currX, this.currY);
    const shot = { ...this.lastAim };

    try {
      this.element.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    this.activePointerId = null;

    this.lastAim = {
      active: false,
      cancelled: false,
      dirX: shot.dirX,
      dirZ: shot.dirZ,
      power: 0,
      overdrive: false,
      style: this.cb.getStyle(),
    };
    this.cb.onAimChange(this.lastAim);

    if (!shot.cancelled && shot.power >= 0.05 && this.cb.canAim()) {
      this.cb.onLaunch(shot.dirX, shot.dirZ, shot.power, shot.style);
    }
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.cancelActiveDrag();
  };

  private computeAimFromPointer(clientX: number, clientY: number): void {
    const dx = clientX - this.startX;
    const dy = clientY - this.startY;
    const distPx = Math.hypot(dx, dy);

    const deadzonePx = 14;
    const minSide = Math.min(window.innerWidth, window.innerHeight);
    const maxPullPx = Math.max(108, Math.min(185, minSide * 0.3));

    const style = this.cb.getStyle();

    if (distPx < deadzonePx) {
      this.lastAim = {
        active: true,
        cancelled: true,
        dirX: this.lastAim.dirX,
        dirZ: this.lastAim.dirZ,
        power: 0,
        overdrive: false,
        style,
      };
      return;
    }

    const basis = this.cb.getDragBasis();
    const rawDirX = -dx * basis.rightX + dy * basis.forwardX;
    const rawDirZ = -dx * basis.rightZ + dy * basis.forwardZ;
    const len = Math.hypot(rawDirX, rawDirZ) || 1;

    const normalizedPower = Math.max(
      0.06,
      Math.min(1, (distPx - deadzonePx) / (maxPullPx - deadzonePx))
    );

    let dirX = rawDirX / len;
    let dirZ = rawDirZ / len;

    const maxTremor = this.cb.getOverdriveTremorRad();
    const overdrive = normalizedPower >= OVERDRIVE_THRESHOLD && maxTremor > 0.001;
    if (overdrive) {
      const intensity = (normalizedPower - OVERDRIVE_THRESHOLD) / (1 - OVERDRIVE_THRESHOLD);
      const sway =
        Math.sin(this.tremorClock * 11.5) * maxTremor * (0.45 + 0.55 * intensity) +
        Math.sin(this.tremorClock * 23.0) * maxTremor * 0.2 * intensity;
      const cosA = Math.cos(sway);
      const sinA = Math.sin(sway);
      const rotX = dirX * cosA - dirZ * sinA;
      const rotZ = dirX * sinA + dirZ * cosA;
      dirX = rotX;
      dirZ = rotZ;
    }

    this.lastAim = {
      active: true,
      cancelled: false,
      dirX,
      dirZ,
      power: normalizedPower,
      overdrive,
      style,
    };
  }
}
