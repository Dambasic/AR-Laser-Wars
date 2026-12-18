import * as THREE from 'three';
import type { TrackedPerson } from '../ar/types';
import { WeaponController } from './WeaponController';

interface IndicatorEntry {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  diamondMat: THREE.MeshBasicMaterial;
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  hitFlashTimer: number;
}

/**
 * Manages the transparent Three.js WebGL scene rendered above the live camera feed,
 * including the first-person laser weapon, screen-space projected person-detection
 * indicators, and an optional local dummy test target.
 */
export class ThreeScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly weapon: WeaponController;

  private readonly screenTargetGroup = new THREE.Group();
  private readonly indicators = new Map<string, IndicatorEntry>();
  private readonly indicatorRingGeo: THREE.RingGeometry;
  private readonly indicatorDiamondGeo: THREE.RingGeometry;
  private overlaysVisible = true;

  private readonly dummyTargetGroup = new THREE.Group();
  private readonly targetCoreMat: THREE.MeshStandardMaterial;
  private readonly targetRingMat: THREE.MeshBasicMaterial;
  private readonly targetHitMeshes: THREE.Object3D[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private rafId: number | null = null;
  private lastTimeMs = 0;
  private elapsedSeconds = 0;
  private hitFlashTimer = 0;
  private resizeObserver: ResizeObserver | null = null;
  private onFrameCallback:
    | ((width: number, height: number, nowMs: number) => void)
    | null = null;
  private onVisibilityPauseCallback: ((paused: boolean) => void) | null = null;
  private disposed = false;

  constructor(container: HTMLElement, teamAccent: 'blue' | 'red' = 'blue') {
    this.container = container;

    this.scene = new THREE.Scene();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.05, 60);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.pointerEvents = 'none';
    container.appendChild(this.renderer.domElement);

    const ambient = new THREE.AmbientLight(0xdbeafe, 1.15);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
    keyLight.position.set(1.5, 2.5, 2.0);
    const rimLight = new THREE.DirectionalLight(
      teamAccent === 'red' ? 0xff2a55 : 0x00e5ff,
      1.1,
    );
    rimLight.position.set(-2.0, 1.0, -1.5);
    this.scene.add(ambient, keyLight, rimLight);

    // Weapon & screen-space detection indicators live in camera space
    this.weapon = new WeaponController(this.scene, teamAccent);
    this.weapon.setViewportAspect(width / height);
    this.camera.add(this.weapon.root);
    this.camera.add(this.screenTargetGroup);

    // Shared geometries for screen-space 3D detection indicators
    this.indicatorRingGeo = new THREE.RingGeometry(0.16, 0.185, 4);
    this.indicatorRingGeo.rotateZ(Math.PI / 4);
    this.indicatorDiamondGeo = new THREE.RingGeometry(0.05, 0.075, 4);
    this.disposables.push(this.indicatorRingGeo, this.indicatorDiamondGeo);

    // Build optional local Dummy Test Target
    this.targetCoreMat = new THREE.MeshStandardMaterial({
      color: 0xff2a55,
      emissive: 0xff2a55,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.4,
    });
    this.targetRingMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.disposables.push(this.targetCoreMat, this.targetRingMat);
    this.buildDummyTarget();

    this.setupListeners();
    this.lastTimeMs = performance.now();
    this.loop(this.lastTimeMs);
  }

  private buildDummyTarget(): void {
    const outerRingGeo = new THREE.TorusGeometry(0.46, 0.028, 12, 36);
    const outerRing = new THREE.Mesh(outerRingGeo, this.targetRingMat);

    const coreGeo = new THREE.OctahedronGeometry(0.22, 0);
    const coreMesh = new THREE.Mesh(coreGeo, this.targetCoreMat);

    const hitboxGeo = new THREE.SphereGeometry(0.54, 12, 12);
    const hitboxMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);

    this.dummyTargetGroup.add(outerRing, coreMesh, hitbox);
    this.dummyTargetGroup.position.set(0, 0.04, -4.6);
    this.scene.add(this.dummyTargetGroup);

    this.targetHitMeshes.push(hitbox, coreMesh, outerRing);
    this.disposables.push(outerRingGeo, coreGeo, hitboxGeo, hitboxMat);
  }

  setFrameCallback(
    cb: ((width: number, height: number, nowMs: number) => void) | null,
  ): void {
    this.onFrameCallback = cb;
  }

  setVisibilityPauseCallback(cb: ((paused: boolean) => void) | null): void {
    this.onVisibilityPauseCallback = cb;
  }

  setDetectionOverlaysVisible(visible: boolean): void {
    this.overlaysVisible = visible;
    this.screenTargetGroup.visible = visible;
  }

  setDummyTargetVisible(visible: boolean): void {
    this.dummyTargetGroup.visible = visible;
  }

  isDummyTargetVisible(): boolean {
    return this.dummyTargetGroup.visible;
  }

  /**
   * Projects 2D screen-space person detections onto a fixed camera-HUD plane (z = -3.0)
   * with smooth interpolation. Does NOT invent 3D world coordinates.
   */
  updateTrackedTargets(persons: TrackedPerson[]): void {
    const activeIds = new Set<string>();
    const planeZ = -3.0;
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * Math.abs(planeZ);
    const halfW = halfH * this.camera.aspect;

    for (const person of persons) {
      activeIds.add(person.id);

      const ndcX = person.centerX * 2 - 1;
      const ndcY = -(person.centerY * 2 - 1);
      const projX = ndcX * halfW;
      const projY = ndcY * halfH;

      let entry = this.indicators.get(person.id);
      if (!entry) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthTest: false,
        });
        const diamondMat = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthTest: false,
        });

        const group = new THREE.Group();
        group.add(
          new THREE.Mesh(this.indicatorRingGeo, ringMat),
          new THREE.Mesh(this.indicatorDiamondGeo, diamondMat),
        );
        group.position.set(projX, projY, planeZ);
        this.screenTargetGroup.add(group);

        entry = {
          group,
          ringMat,
          diamondMat,
          currentPos: new THREE.Vector3(projX, projY, planeZ),
          targetPos: new THREE.Vector3(projX, projY, planeZ),
          hitFlashTimer: 0,
        };
        this.indicators.set(person.id, entry);
      }

      entry.targetPos.set(projX, projY, planeZ);

      // Visual state feedback: Hit > Locked > Lost > Tracked
      if (entry.hitFlashTimer > 0) {
        entry.ringMat.color.setHex(0xffffff);
        entry.diamondMat.color.setHex(0x10b981);
        entry.ringMat.opacity = 1;
        entry.diamondMat.opacity = 1;
      } else if (person.status === 'lost') {
        const fade = Math.max(0.2, 1 - person.missedMs / 650);
        entry.ringMat.color.setHex(0xfbbf24);
        entry.diamondMat.color.setHex(0xfbbf24);
        entry.ringMat.opacity = fade * 0.8;
        entry.diamondMat.opacity = fade * 0.65;
      } else if (person.isCenteredInCrosshair) {
        entry.ringMat.color.setHex(0xff2a55);
        entry.diamondMat.color.setHex(0xff2a55);
        entry.ringMat.opacity = 0.98;
        entry.diamondMat.opacity = 0.98;
      } else {
        entry.ringMat.color.setHex(0x00e5ff);
        entry.diamondMat.color.setHex(0x00e5ff);
        entry.ringMat.opacity = 0.82;
        entry.diamondMat.opacity = 0.82;
      }

      const targetScale = Math.max(
        0.75,
        Math.min(1.8, Math.min(person.width * 3.5, person.height * 2.2)),
      );
      entry.group.scale.setScalar(
        entry.hitFlashTimer > 0 ? targetScale * 1.25 : targetScale,
      );
    }

    // Remove pruned tracks
    for (const [id, entry] of this.indicators.entries()) {
      if (!activeIds.has(id)) {
        this.screenTargetGroup.remove(entry.group);
        entry.ringMat.dispose();
        entry.diamondMat.dispose();
        this.indicators.delete(id);
      }
    }

    this.screenTargetGroup.visible = this.overlaysVisible;
  }

  getScreenTargetWorldPosition(id: string): THREE.Vector3 | null {
    const entry = this.indicators.get(id);
    if (!entry) return null;
    const world = new THREE.Vector3();
    entry.group.getWorldPosition(world);
    return world;
  }

  triggerPersonIndicatorHit(id: string): void {
    const entry = this.indicators.get(id);
    if (entry) {
      entry.hitFlashTimer = 0.25;
    }
  }

  private setupListeners(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.handleWindowResize);
    window.addEventListener('orientationchange', this.handleWindowResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private handleWindowResize = (): void => {
    this.resize();
  };

  private handleVisibilityChange = (): void => {
    if (this.disposed) return;
    if (document.hidden) {
      this.onVisibilityPauseCallback?.(true);
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else {
      this.onVisibilityPauseCallback?.(false);
      if (this.rafId === null) {
        this.lastTimeMs = performance.now();
        this.loop(this.lastTimeMs);
      }
    }
  };

  resize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.weapon.setViewportAspect(aspect);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
  }

  getCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  getWeaponController(): WeaponController {
    return this.weapon;
  }

  getDummyTargetMeshes(): THREE.Object3D[] {
    return this.targetHitMeshes;
  }

  triggerTargetHitFlash(): void {
    this.hitFlashTimer = 0.24;
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.elapsedSeconds += dt;

    // Drive detection & motion tracking callback synchronized to active frame loop
    if (this.onFrameCallback) {
      this.onFrameCallback(
        Math.max(1, this.container.clientWidth),
        Math.max(1, this.container.clientHeight),
        nowMs,
      );
    }

    // Smooth indicator interpolation
    const lerpAlpha = Math.min(1, dt * 14);
    for (const entry of this.indicators.values()) {
      entry.currentPos.lerp(entry.targetPos, lerpAlpha);
      entry.group.position.copy(entry.currentPos);
      entry.group.rotation.z = this.elapsedSeconds * 0.7;
      if (entry.hitFlashTimer > 0) {
        entry.hitFlashTimer = Math.max(0, entry.hitFlashTimer - dt);
      }
    }

    // Optional Dummy Test Target hover
    if (this.dummyTargetGroup.visible) {
      this.dummyTargetGroup.position.x = Math.sin(this.elapsedSeconds * 0.85) * 0.9;
      this.dummyTargetGroup.position.y =
        0.06 + Math.sin(this.elapsedSeconds * 1.7) * 0.14;
      this.dummyTargetGroup.rotation.y = this.elapsedSeconds * 0.9;

      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
        const t = this.hitFlashTimer / 0.24;
        this.targetCoreMat.emissive.setHex(0xffffff);
        this.targetCoreMat.emissiveIntensity = 2.0 + t * 3.0;
        this.targetRingMat.color.setHex(0x10b981);
        this.dummyTargetGroup.scale.setScalar(1 + t * 0.24);
      } else {
        this.targetCoreMat.emissive.setHex(0xff2a55);
        this.targetCoreMat.emissiveIntensity = 1.4;
        this.targetRingMat.color.setHex(0x00e5ff);
        this.dummyTargetGroup.scale.setScalar(1);
      }
    }

    this.weapon.update(dt, this.elapsedSeconds);
    this.renderer.render(this.scene, this.camera);

    this.rafId = requestAnimationFrame(this.loop);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleWindowResize);
    window.removeEventListener('orientationchange', this.handleWindowResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    for (const entry of this.indicators.values()) {
      this.screenTargetGroup.remove(entry.group);
      entry.ringMat.dispose();
      entry.diamondMat.dispose();
    }
    this.indicators.clear();

    this.weapon.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
