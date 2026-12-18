import * as THREE from 'three';
import type { TrackedPerson } from '../ar/types';
import type { ThreeScene } from './ThreeScene';

export interface CombatHudSnapshot {
  health: number;
  maxHealth: number;
  ammo: number;
  maxAmmo: number;
  score: number;
  hits: number;
  shotsFired: number;
  isReloading: boolean;
  reloadProgress: number;
  hitMarkerActive: boolean;
  muzzleKickActive: boolean;
  lastEventLabel: string;
}

export type FireAttemptResult =
  | 'fired'
  | 'hit-detected-person'
  | 'hit-dummy'
  | 'reloading'
  | 'cooldown'
  | 'empty';

/**
 * Handles local shooting state, cooldowns, reloading, WebAudio laser SFX,
 * screen-space bounding-box target selection on detected people, and fallback
 * raycast hit detection against the Dummy Test Target.
 */
export class ShootingController {
  private readonly maxHealth = 100;
  private readonly maxAmmo = 12;
  private readonly cooldownMs = 220;
  private readonly reloadDurationMs = 1350;

  private health = 100;
  private ammo = 12;
  private score = 0;
  private hits = 0;
  private shotsFired = 0;
  private isReloading = false;
  private reloadProgress = 0;
  private hitMarkerActive = false;
  private muzzleKickActive = false;
  private lastEventLabel = 'WEAPON ARMED';

  private lastFireAtMs = 0;
  private reloadTimeoutId: number | null = null;
  private reloadIntervalId: number | null = null;
  private hitTimerId: number | null = null;
  private kickTimerId: number | null = null;
  private audioCtx: AudioContext | null = null;

  private readonly raycaster = new THREE.Raycaster();
  private readonly centerNdc = new THREE.Vector2(0, 0);
  private readonly onChange: (snapshot: CombatHudSnapshot) => void;

  constructor(onChange: (snapshot: CombatHudSnapshot) => void) {
    this.onChange = onChange;
  }

  getSnapshot(): CombatHudSnapshot {
    return {
      health: this.health,
      maxHealth: this.maxHealth,
      ammo: this.ammo,
      maxAmmo: this.maxAmmo,
      score: this.score,
      hits: this.hits,
      shotsFired: this.shotsFired,
      isReloading: this.isReloading,
      reloadProgress: this.reloadProgress,
      hitMarkerActive: this.hitMarkerActive,
      muzzleKickActive: this.muzzleKickActive,
      lastEventLabel: this.lastEventLabel,
    };
  }

  private emit(): void {
    this.onChange(this.getSnapshot());
  }

  fire(
    sceneCtrl: ThreeScene | null,
    trackedPersons: TrackedPerson[] = [],
  ): FireAttemptResult {
    if (this.isReloading) {
      this.lastEventLabel = 'RELOADING — HOLD FIRE';
      this.emit();
      return 'reloading';
    }

    const now = performance.now();
    if (now - this.lastFireAtMs < this.cooldownMs) {
      return 'cooldown';
    }

    if (this.ammo <= 0) {
      this.playEmptySfx();
      this.lastEventLabel = 'ENERGY DEPLETED — TAP RELOAD';
      this.emit();
      return 'empty';
    }

    this.lastFireAtMs = now;
    this.ammo -= 1;
    this.shotsFired += 1;
    this.muzzleKickActive = true;
    if (this.kickTimerId !== null) window.clearTimeout(this.kickTimerId);
    this.kickTimerId = window.setTimeout(() => {
      this.muzzleKickActive = false;
      this.emit();
    }, 120);

    this.playLaserSfx();

    // 1. Check screen-space detected person bounding boxes centered under crosshair
    const lockedPerson = trackedPersons
      .filter((p) => p.status === 'tracked' && p.isCenteredInCrosshair)
      .sort((a, b) => b.confidence - a.confidence)[0];

    let struckTarget: 'person' | 'dummy' | null = null;
    if (sceneCtrl) {
      const camera = sceneCtrl.getCamera();
      this.raycaster.setFromCamera(this.centerNdc, camera);

      let impactPoint: THREE.Vector3 = camera.position
        .clone()
        .add(this.raycaster.ray.direction.clone().multiplyScalar(20));

      if (lockedPerson) {
        const personWorld = sceneCtrl.getScreenTargetWorldPosition(lockedPerson.id);
        if (personWorld) {
          impactPoint = personWorld;
        }
        sceneCtrl.triggerPersonIndicatorHit(lockedPerson.id);
        struckTarget = 'person';
      } else if (sceneCtrl.isDummyTargetVisible()) {
        const hits = this.raycaster.intersectObjects(
          sceneCtrl.getDummyTargetMeshes(),
          false,
        );
        if (hits.length > 0) {
          impactPoint = hits[0].point.clone();
          sceneCtrl.triggerTargetHitFlash();
          struckTarget = 'dummy';
        }
      }

      sceneCtrl.getWeaponController().triggerFire(impactPoint);
    }

    if (struckTarget === 'person' && lockedPerson) {
      this.hits += 1;
      this.score += 100;
      this.hitMarkerActive = true;
      this.lastEventLabel = `DETECTED ${lockedPerson.id} HIT (+100)`;
      this.playHitSfx();

      if (this.hitTimerId !== null) window.clearTimeout(this.hitTimerId);
      this.hitTimerId = window.setTimeout(() => {
        this.hitMarkerActive = false;
        this.emit();
      }, 280);

      this.emit();
      return 'hit-detected-person';
    }

    if (struckTarget === 'dummy') {
      this.hits += 1;
      this.score += 100;
      this.hitMarkerActive = true;
      this.lastEventLabel = 'DUMMY TARGET HIT (+100)';
      this.playHitSfx();

      if (this.hitTimerId !== null) window.clearTimeout(this.hitTimerId);
      this.hitTimerId = window.setTimeout(() => {
        this.hitMarkerActive = false;
        this.emit();
      }, 260);

      this.emit();
      return 'hit-dummy';
    }

    this.lastEventLabel =
      this.ammo === 0 ? 'MAGAZINE EMPTY — RELOAD' : 'LASER FIRED';
    this.emit();
    return 'fired';
  }

  reload(sceneCtrl: ThreeScene | null): boolean {
    if (this.isReloading || this.ammo >= this.maxAmmo) {
      return false;
    }

    this.isReloading = true;
    this.reloadProgress = 0;
    this.lastEventLabel = 'RECHARGING CELL...';
    sceneCtrl?.getWeaponController().setReloading(true);
    this.playReloadSfx();
    this.emit();

    const startedAt = performance.now();
    this.reloadIntervalId = window.setInterval(() => {
      const pct = Math.min(
        1,
        (performance.now() - startedAt) / this.reloadDurationMs,
      );
      this.reloadProgress = pct;
      this.emit();
    }, 60);

    this.reloadTimeoutId = window.setTimeout(() => {
      if (this.reloadIntervalId !== null) {
        window.clearInterval(this.reloadIntervalId);
        this.reloadIntervalId = null;
      }
      this.reloadTimeoutId = null;
      this.isReloading = false;
      this.reloadProgress = 1;
      this.ammo = this.maxAmmo;
      this.lastEventLabel = 'CELL CHARGED (12/12)';
      sceneCtrl?.getWeaponController().setReloading(false);
      this.emit();
    }, this.reloadDurationMs);

    return true;
  }

  private ensureAudio(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) return null;

    if (!this.audioCtx) {
      this.audioCtx = new AudioCtor();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private playLaserSfx(): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.14);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  private playHitSfx(): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now + 0.03);
    osc.frequency.setValueAtTime(1180, now + 0.08);

    gain.gain.setValueAtTime(0.16, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + 0.03);
    osc.stop(now + 0.21);
  }

  private playReloadSfx(): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.25);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  private playEmptySfx(): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(140, now);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  dispose(): void {
    if (this.reloadTimeoutId !== null) window.clearTimeout(this.reloadTimeoutId);
    if (this.reloadIntervalId !== null) window.clearInterval(this.reloadIntervalId);
    if (this.hitTimerId !== null) window.clearTimeout(this.hitTimerId);
    if (this.kickTimerId !== null) window.clearTimeout(this.kickTimerId);

    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
  }
}
