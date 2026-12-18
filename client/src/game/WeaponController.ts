import * as THREE from 'three';

interface ActiveBeam {
  group: THREE.Group;
  materials: THREE.MeshBasicMaterial[];
  age: number;
  lifetime: number;
}

/**
 * Builds and animates the first-person 3D virtual laser blaster anchored
 * to the bottom-right of the player's camera view.
 */
export class WeaponController {
  readonly root = new THREE.Group();
  private readonly blasterRig = new THREE.Group();
  private readonly muzzleAnchor = new THREE.Object3D();
  private readonly flashGroup = new THREE.Group();
  private readonly flashLight: THREE.PointLight;
  private readonly energyMat: THREE.MeshStandardMaterial;
  private readonly accentColor: THREE.Color;
  private readonly reloadColor = new THREE.Color(0xfbbf24);

  private readonly scene: THREE.Scene;
  private readonly activeBeams: ActiveBeam[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private baseOffset = new THREE.Vector3(0.32, -0.25, -0.58);
  private recoilAmount = 0;
  private flashTimer = 0;
  private isReloading = false;
  private reloadBlend = 0;

  constructor(scene: THREE.Scene, teamAccent: 'blue' | 'red' = 'blue') {
    this.scene = scene;
    this.accentColor = new THREE.Color(
      teamAccent === 'red' ? 0xff2a55 : 0x00e5ff,
    );

    this.energyMat = new THREE.MeshStandardMaterial({
      color: this.accentColor,
      emissive: this.accentColor,
      emissiveIntensity: 2.1,
      roughness: 0.2,
      metalness: 0.3,
    });
    this.disposables.push(this.energyMat);

    this.flashLight = new THREE.PointLight(this.accentColor, 0, 3.5);
    this.buildBlasterGeometry();

    this.root.position.copy(this.baseOffset);
    this.root.add(this.blasterRig);
  }

  private buildBlasterGeometry(): void {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x161f33,
      roughness: 0.38,
      metalness: 0.78,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x2a3754,
      roughness: 0.32,
      metalness: 0.85,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x090d18,
      roughness: 0.65,
      metalness: 0.4,
    });
    const sightGlassMat = new THREE.MeshBasicMaterial({
      color: this.accentColor,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });
    this.disposables.push(bodyMat, trimMat, darkMat, sightGlassMat);

    // Main chassis receiver
    const receiverGeo = new THREE.BoxGeometry(0.085, 0.105, 0.42);
    const receiver = new THREE.Mesh(receiverGeo, bodyMat);
    receiver.position.set(0, 0, 0);
    this.blasterRig.add(receiver);
    this.disposables.push(receiverGeo);

    // Upper shroud / top rail
    const shroudGeo = new THREE.BoxGeometry(0.072, 0.036, 0.44);
    const shroud = new THREE.Mesh(shroudGeo, trimMat);
    shroud.position.set(0, 0.068, -0.02);
    this.blasterRig.add(shroud);
    this.disposables.push(shroudGeo);

    // Barrel extension
    const barrelGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.24, 14);
    barrelGeo.rotateX(Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, darkMat);
    barrel.position.set(0, 0.02, -0.3);
    this.blasterRig.add(barrel);
    this.disposables.push(barrelGeo);

    // Glowing muzzle ring
    const muzzleRingGeo = new THREE.TorusGeometry(0.025, 0.0055, 8, 20);
    const muzzleRing = new THREE.Mesh(muzzleRingGeo, this.energyMat);
    muzzleRing.position.set(0, 0.02, -0.42);
    this.blasterRig.add(muzzleRing);
    this.disposables.push(muzzleRingGeo);

    // Twin side neon energy conduits
    const conduitGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.32, 10);
    conduitGeo.rotateX(Math.PI / 2);
    const leftConduit = new THREE.Mesh(conduitGeo, this.energyMat);
    leftConduit.position.set(-0.045, 0.022, -0.05);
    const rightConduit = new THREE.Mesh(conduitGeo, this.energyMat);
    rightConduit.position.set(0.045, 0.022, -0.05);
    this.blasterRig.add(leftConduit, rightConduit);
    this.disposables.push(conduitGeo);

    // Holographic sight housing
    const sightFrameGeo = new THREE.BoxGeometry(0.046, 0.036, 0.06);
    const sightFrame = new THREE.Mesh(sightFrameGeo, trimMat);
    sightFrame.position.set(0, 0.1, 0.05);
    this.blasterRig.add(sightFrame);
    this.disposables.push(sightFrameGeo);

    const sightGlassGeo = new THREE.PlaneGeometry(0.034, 0.024);
    const sightGlass = new THREE.Mesh(sightGlassGeo, sightGlassMat);
    sightGlass.position.set(0, 0.102, 0.05);
    this.blasterRig.add(sightGlass);
    this.disposables.push(sightGlassGeo);

    // Angled grip
    const gripGeo = new THREE.BoxGeometry(0.062, 0.15, 0.078);
    const grip = new THREE.Mesh(gripGeo, darkMat);
    grip.position.set(0, -0.1, 0.11);
    grip.rotation.x = 0.26;
    this.blasterRig.add(grip);
    this.disposables.push(gripGeo);

    // Muzzle anchor & flash
    this.muzzleAnchor.position.set(0, 0.02, -0.43);
    this.blasterRig.add(this.muzzleAnchor);

    const flashCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashHaloMat = new THREE.MeshBasicMaterial({
      color: this.accentColor,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashCoreGeo = new THREE.OctahedronGeometry(0.045, 0);
    const flashHaloGeo = new THREE.ConeGeometry(0.075, 0.18, 12);
    flashHaloGeo.rotateX(-Math.PI / 2);

    const flashCore = new THREE.Mesh(flashCoreGeo, flashCoreMat);
    const flashHalo = new THREE.Mesh(flashHaloGeo, flashHaloMat);
    flashHalo.position.z = -0.06;

    this.flashGroup.add(flashCore, flashHalo, this.flashLight);
    this.flashGroup.position.copy(this.muzzleAnchor.position);
    this.flashGroup.visible = false;
    this.blasterRig.add(this.flashGroup);

    this.disposables.push(flashCoreMat, flashHaloMat, flashCoreGeo, flashHaloGeo);

    // Angle slightly inward toward screen center crosshair
    this.blasterRig.rotation.set(0.03, 0.11, 0);
  }

  /**
   * Keeps the blaster well-framed on both portrait phones and landscape screens.
   */
  setViewportAspect(aspect: number): void {
    if (aspect < 0.85) {
      this.baseOffset.set(0.22, -0.26, -0.57);
    } else {
      this.baseOffset.set(0.32, -0.25, -0.58);
    }
  }

  setReloading(reloading: boolean): void {
    this.isReloading = reloading;
  }

  triggerFire(targetWorldPoint: THREE.Vector3): void {
    this.recoilAmount = 1;
    this.flashTimer = 0.085;
    this.flashGroup.visible = true;
    this.flashGroup.rotation.z = Math.random() * Math.PI * 2;
    this.flashLight.intensity = 5.5;

    const muzzleWorld = new THREE.Vector3();
    this.muzzleAnchor.getWorldPosition(muzzleWorld);
    this.spawnLaserBeam(muzzleWorld, targetWorldPoint);
  }

  private spawnLaserBeam(start: THREE.Vector3, end: THREE.Vector3): void {
    const delta = new THREE.Vector3().subVectors(end, start);
    const length = Math.max(0.2, delta.length());
    const midpoint = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

    const group = new THREE.Group();
    group.position.copy(midpoint);
    group.lookAt(end);

    const outerGeo = new THREE.CylinderGeometry(0.022, 0.022, length, 8, 1, true);
    outerGeo.rotateX(Math.PI / 2);
    const outerMat = new THREE.MeshBasicMaterial({
      color: this.accentColor,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const coreGeo = new THREE.CylinderGeometry(0.008, 0.008, length, 6, 1, true);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    group.add(new THREE.Mesh(outerGeo, outerMat), new THREE.Mesh(coreGeo, coreMat));
    this.scene.add(group);

    this.activeBeams.push({
      group,
      materials: [outerMat, coreMat],
      age: 0,
      lifetime: 0.15,
    });
  }

  update(dt: number, elapsed: number): void {
    // Recoil decay
    this.recoilAmount = Math.max(0, this.recoilAmount - dt * 7.5);

    // Reload transition
    const reloadTarget = this.isReloading ? 1 : 0;
    this.reloadBlend += (reloadTarget - this.reloadBlend) * Math.min(1, dt * 10);

    // Idle breathing + recoil + reload pose
    const idleBobX = Math.sin(elapsed * 1.9) * 0.005;
    const idleBobY = Math.cos(elapsed * 3.1) * 0.006;

    this.root.position.set(
      this.baseOffset.x + idleBobX,
      this.baseOffset.y + idleBobY - this.reloadBlend * 0.14,
      this.baseOffset.z + this.recoilAmount * 0.075,
    );

    this.root.rotation.set(
      this.recoilAmount * 0.16 - this.reloadBlend * 0.55,
      0,
      this.reloadBlend * 0.35,
    );

    // Energy core pulse during reload
    if (this.isReloading) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 14);
      this.energyMat.color.copy(this.reloadColor).lerp(this.accentColor, pulse * 0.35);
      this.energyMat.emissive.copy(this.energyMat.color);
      this.energyMat.emissiveIntensity = 1.0 + pulse * 1.4;
    } else {
      this.energyMat.color.copy(this.accentColor);
      this.energyMat.emissive.copy(this.accentColor);
      this.energyMat.emissiveIntensity = 2.0 + this.recoilAmount * 1.6;
    }

    // Muzzle flash decay
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const t = Math.max(0, this.flashTimer / 0.085);
      this.flashGroup.scale.setScalar(0.75 + t * 0.65);
      this.flashLight.intensity = t * 5.5;
      if (this.flashTimer <= 0) {
        this.flashGroup.visible = false;
        this.flashLight.intensity = 0;
      }
    }

    // Laser beam fade & cleanup
    for (let i = this.activeBeams.length - 1; i >= 0; i--) {
      const beam = this.activeBeams[i];
      beam.age += dt;
      const remaining = Math.max(0, 1 - beam.age / beam.lifetime);
      beam.materials[0].opacity = remaining * 0.72;
      beam.materials[1].opacity = remaining * 0.95;

      if (beam.age >= beam.lifetime) {
        this.scene.remove(beam.group);
        beam.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
          }
        });
        for (const mat of beam.materials) {
          mat.dispose();
        }
        this.activeBeams.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const beam of this.activeBeams) {
      this.scene.remove(beam.group);
      beam.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      for (const mat of beam.materials) {
        mat.dispose();
      }
    }
    this.activeBeams.length = 0;

    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }
}
