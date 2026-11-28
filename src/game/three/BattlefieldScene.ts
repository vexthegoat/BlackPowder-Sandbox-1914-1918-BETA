import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MAP_CONFIGS } from '../maps';
import { getBloodParticleCountForGore } from '../physics';
import type { BattlefieldSimulation } from '../simulation';
import type { Faction, FortificationKind, ImpactMaterial, ToolMode, UnitKind } from '../types';
import { createSharedMaterials, type SharedMaterials } from './materials';
import {
  type ArtilleryRig,
  type BiplaneRig,
  createArtilleryRig,
  createBiplaneRig,
  createFortificationMesh,
  createPropMesh,
  createSoldierRig,
  disposeBiplaneRig,
  disposeSoldierRig,
  type SoldierRig,
  syncSoldierLoadoutVisuals,
  updateArtilleryRigAnimation,
  updateBiplaneRigAnimation,
  updateSoldierRigAnimation,
} from './models';

export interface SceneCallbacks {
  onUnitSelected: (unitId: string | null) => void;
  onMapClick: (worldX: number, worldZ: number) => void;
  onContextLost: (reason: string) => void;
  onSnapshotTick: () => void;
}

interface ActiveParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  color: THREE.Color;
  size: number;
  gravity: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxRadius: number;
}

interface FlashLightEntry {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  peakIntensity: number;
}

interface ExplosionCloud {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  vy: number;
  baseOpacity: number;
}

const _cloudSphereGeo = new THREE.SphereGeometry(0.65, 10, 8);
const _scorchGeo = new THREE.CircleGeometry(1.0, 14);
_scorchGeo.rotateX(-Math.PI / 2);
const _scorchMat = new THREE.MeshBasicMaterial({
  color: 0x14100d,
  transparent: true,
  opacity: 0.52,
  depthWrite: false,
});

export class BattlefieldScene {
  private container: HTMLElement;
  private sim: BattlefieldSimulation;
  private callbacks: SceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private mats: SharedMaterials;
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private terrainMesh: THREE.Mesh;
  private terrainGeo: THREE.PlaneGeometry;
  private terrainMat: THREE.MeshStandardMaterial;

  private soldierRigs = new Map<string, SoldierRig>();
  private artilleryRigs = new Map<string, ArtilleryRig>();
  private biplaneRigs = new Map<string, BiplaneRig>();
  private fortMeshes = new Map<string, THREE.Group>();
  private propMeshes = new Map<string, THREE.Group>();

  private projectileMesh: THREE.InstancedMesh;
  private particleMesh: THREE.InstancedMesh;
  private particles: ActiveParticle[] = [];
  private particleCursor = 0;

  private weatherPoints: THREE.Points;
  private weatherPositions: Float32Array;
  private shockwaves: ShockwaveRing[] = [];
  private explosionClouds: ExplosionCloud[] = [];
  private flashLights: FlashLightEntry[] = [];
  private flashCursor = 0;
  private bloodDecals: THREE.Mesh[] = [];
  private scorchDecals: THREE.Mesh[] = [];
  private placementCursor: THREE.Group;
  private placementCursorMat: THREE.MeshBasicMaterial;

  private raycaster = new THREE.Raycaster();
  private mouseNdc = new THREE.Vector2();
  private keysPressed = new Set<string>();

  // Camera state
  public camTarget = new THREE.Vector3(0, 0, 4);
  public camDistance = 42;
  public camPitch = 0.72; // radians from horizontal
  public camYaw = 0;
  private desiredTarget = new THREE.Vector3(0, 0, 4);
  private desiredDistance = 42;
  private desiredPitch = 0.72;
  private desiredYaw = 0;

  public mode: 'title' | 'playing' = 'title';
  public selectedUnitId: string | null = null;
  public activeFaction: Faction = 'entente';
  public activeTool: ToolMode = 'place_unit';
  public activeFortKind: FortificationKind = 'trench';
  public activeUnitKind: UnitKind = 'rifleman';

  private isPanning = false;
  private pointerInside = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private panLastX = 0;
  private panLastY = 0;
  private frameId = 0;
  private lastTime = performance.now();
  private snapshotAccum = 0;
  private destroyed = false;

  // Scratch objects to avoid GC in render loop
  private readonly _dummy = new THREE.Object3D();
  private readonly _color = new THREE.Color();
  private readonly _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly _hitVec = new THREE.Vector3();
  private readonly _camRight = new THREE.Vector3();
  private readonly _upVec = new THREE.Vector3(0, 1, 0);
  private readonly _normalVec = new THREE.Vector3();
  private readonly _cursorQuat = new THREE.Quaternion();

  constructor(
    container: HTMLElement,
    sim: BattlefieldSimulation,
    callbacks: SceneCallbacks,
  ) {
    this.container = container;
    this.sim = sim;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && sim.settings.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const mapCfg = MAP_CONFIGS[sim.mapId];
    this.scene.background = new THREE.Color(mapCfg.skyColor);
    this.scene.fog = new THREE.FogExp2(mapCfg.fogColor, mapCfg.fogDensity);

    // Studio/outdoor PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 260);
    this.mats = createSharedMaterials(
      this.renderer.capabilities.getMaxAnisotropy(),
    );

    // Lighting rig: warm sun + cool hemisphere sky/mud fill
    this.hemiLight = new THREE.HemisphereLight(0x9fb3c8, 0x3b3226, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe7c2, 1.85);
    this.sunLight.position.set(28, 42, 24);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.left = -56;
    this.sunLight.shadow.camera.right = 56;
    this.sunLight.shadow.camera.top = 42;
    this.sunLight.shadow.camera.bottom = -42;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 120;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    // Pooled dynamic lights for muzzle flashes & explosion fireballs
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(0xffaa33, 0, 16, 1.5);
      pl.position.set(0, -50, 0);
      this.scene.add(pl);
      this.flashLights.push({ light: pl, age: 1, maxAge: 1, peakIntensity: 0 });
    }

    // Deformable 3D Terrain Mesh (subdivided grid for craters & trenches)
    this.terrainGeo = new THREE.PlaneGeometry(116, 80, 128, 88);
    this.terrainGeo.rotateX(-Math.PI / 2);
    const count = this.terrainGeo.attributes.position.count;
    this.terrainGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(count * 3), 3),
    );
    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.mats.mudDiffuse,
      bumpMap: this.mats.mudBump,
      bumpScale: 0.44,
      roughnessMap: this.mats.mudRoughness,
      roughness: 0.96,
      metalness: 0.06,
      envMapIntensity: 0.9,
    });
    this.terrainMesh = new THREE.Mesh(this.terrainGeo, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    // Perimeter distant hills (prevents rectangular void edge!)
    const skirtGeo = new THREE.RingGeometry(56, 130, 32);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMesh = new THREE.Mesh(
      skirtGeo,
      new THREE.MeshStandardMaterial({
        color: 0x2f2b24,
        roughness: 0.96,
        metalness: 0.02,
      }),
    );
    skirtMesh.position.y = -0.5;
    this.scene.add(skirtMesh);

    // Pooled InstancedMesh for Projectiles
    this.projectileMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.72),
      new THREE.MeshBasicMaterial({ color: 0xffd27a }),
      180,
    );
    this.projectileMesh.frustumCulled = false;
    this.projectileMesh.count = 0;
    this.scene.add(this.projectileMesh);

    // Pooled InstancedMesh for Particles (Blood, Sparks, Mud, Wood, Brass)
    const maxParticles = 420;
    this.particleMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.16, 0.16, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      maxParticles,
    );
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = maxParticles;
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        color: new THREE.Color(0xffffff),
        size: 1,
        gravity: 16,
      });
      this._dummy.position.set(0, -100, 0);
      this._dummy.scale.setScalar(0);
      this._dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this._dummy.matrix);
      this.particleMesh.setColorAt(i, this._color.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Weather Particle Cloud (Rain / Snow / Gas / Ash)
    const weatherCount = 1100;
    this.weatherPositions = new Float32Array(weatherCount * 3);
    for (let i = 0; i < weatherCount; i++) {
      this.weatherPositions[i * 3] = (Math.random() - 0.5) * 110;
      this.weatherPositions[i * 3 + 1] = Math.random() * 28;
      this.weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * 76;
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherPoints = new THREE.Points(
      wGeo,
      new THREE.PointsMaterial({
        color: 0xcfd9e3,
        size: 0.25,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    );
    this.scene.add(this.weatherPoints);

    // Terrain-hugging Placement Cursor (respects depth & surface slope!)
    this.placementCursorMat = new THREE.MeshBasicMaterial({
      color: 0x7fb069,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const outerRingGeo = new THREE.RingGeometry(0.62, 0.86, 28);
    outerRingGeo.rotateX(-Math.PI / 2);
    const centerPipGeo = new THREE.CircleGeometry(0.14, 14);
    centerPipGeo.rotateX(-Math.PI / 2);

    this.placementCursor = new THREE.Group();
    this.placementCursor.add(new THREE.Mesh(outerRingGeo, this.placementCursorMat));
    this.placementCursor.add(new THREE.Mesh(centerPipGeo, this.placementCursorMat));
    this.placementCursor.visible = false;
    this.scene.add(this.placementCursor);

    this.rebuildTerrainGeometry();
    this.bindEvents();
    this.startLoop();
  }

  public setCameraPreset(preset: 'tactical' | 'low' | 'overhead') {
    if (preset === 'overhead') {
      this.desiredPitch = 1.25;
      this.desiredDistance = 52;
      this.desiredYaw = 0;
    } else if (preset === 'low') {
      this.desiredPitch = 0.38;
      this.desiredDistance = 28;
      this.desiredYaw = 0.18;
    } else {
      this.desiredPitch = 0.72;
      this.desiredDistance = 42;
      this.desiredYaw = 0;
    }
  }

  public resetCamera() {
    this.desiredTarget.set(0, 0, 4);
    this.setCameraPreset('tactical');
  }

  public clearBloodDecals() {
    this.bloodDecals.forEach((d) => {
      this.scene.remove(d);
      d.geometry.dispose();
    });
    this.bloodDecals = [];
    this.scorchDecals.forEach((d) => {
      this.scene.remove(d);
    });
    this.scorchDecals = [];
  }

  public clearSceneEntities() {
    this.soldierRigs.forEach((rig) => {
      this.scene.remove(rig.root);
      disposeSoldierRig(rig);
    });
    this.soldierRigs.clear();
    this.artilleryRigs.forEach((rig) => this.scene.remove(rig.root));
    this.artilleryRigs.clear();
    this.biplaneRigs.forEach((rig) => {
      this.scene.remove(rig.root);
      disposeBiplaneRig(rig);
    });
    this.biplaneRigs.clear();
    this.fortMeshes.forEach((m) => this.scene.remove(m));
    this.fortMeshes.clear();
    this.propMeshes.forEach((m) => this.scene.remove(m));
    this.propMeshes.clear();
    this.explosionClouds.forEach((c) => {
      this.scene.remove(c.mesh);
      (c.mesh.material as THREE.Material).dispose();
    });
    this.explosionClouds = [];
    this.clearBloodDecals();
  }

  public rebuildTerrainGeometry() {
    const cfg = MAP_CONFIGS[this.sim.mapId];
    const baseCol = new THREE.Color(cfg.groundBaseColor);
    const accentCol = new THREE.Color(cfg.groundAccentColor);
    const clayHighlightCol = new THREE.Color(cfg.groundBaseColor).offsetHSL(0, -0.04, 0.07);
    const mudMireCol = new THREE.Color(0x211b14);
    const scorchCol = new THREE.Color(0x1a1511);

    const pos = this.terrainGeo.attributes.position;
    const col = this.terrainGeo.attributes.color;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.sim.getHeightAt(x, z);
      pos.setY(i, y);

      // Multi-scale organic mud clods & churned soil variation
      const macroPatch =
        0.5 +
        0.5 *
          (Math.sin(x * 0.22 + z * 0.17) * 0.55 +
            Math.cos(x * 0.43 - z * 0.34) * 0.45);
      const microMire =
        0.5 +
        0.5 *
          (Math.sin(x * 0.95 - z * 0.78) * 0.6 +
            Math.cos(x * 1.65 + z * 1.35) * 0.4);

      const t = THREE.MathUtils.clamp((y + 1.4) / 4.6 + (macroPatch - 0.5) * 0.38, 0, 1);
      this._color.copy(accentCol).lerp(baseCol, t);

      if (t > 0.68) {
        this._color.lerp(clayHighlightCol, (t - 0.68) * 0.75);
      }

      // Waterlogged mud pockets in low ground and churned trenches
      const wetness = THREE.MathUtils.clamp(
        (-y + 0.15) * 0.45 * cfg.mudFactor + (1 - microMire) * 0.24 * cfg.mudFactor,
        0,
        0.65,
      );
      this._color.lerp(mudMireCol, wetness);

      for (let c = 0; c < this.sim.craters.length; c++) {
        const cr = this.sim.craters[c];
        const d = Math.hypot(x - cr.x, z - cr.z);
        if (d < cr.radius * 1.15) {
          const s = 1 - d / (cr.radius * 1.15);
          this._color.lerp(scorchCol, s * 0.8);
        } else if (d < cr.radius * 1.5) {
          // Fresh upturned dirt around crater rim
          const rim = 1 - Math.abs(d - cr.radius * 1.25) / (cr.radius * 0.25);
          if (rim > 0) {
            this._color.lerp(clayHighlightCol, rim * 0.35);
          }
        }
      }

      col.setXYZ(i, this._color.r, this._color.g, this._color.b);
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();
    this.sim.terrainNeedsRebuild = false;
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    hexColor: number,
    size: number,
    maxAge: number,
    gravity = 16,
  ) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.maxAge = maxAge;
    p.color.setHex(hexColor);
    p.size = size;
    p.gravity = gravity;
  }

  private triggerFlashLight(
    x: number,
    y: number,
    z: number,
    hexColor: number,
    intensity: number,
    distance: number,
    maxAge: number,
  ) {
    const slot = this.flashLights[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.flashLights.length;
    slot.light.position.set(x, y, z);
    slot.light.color.setHex(hexColor);
    slot.light.distance = distance;
    slot.light.intensity = intensity;
    slot.peakIntensity = intensity;
    slot.age = 0;
    slot.maxAge = maxAge;
  }

  private spawnExplosionCloud(
    x: number,
    y: number,
    z: number,
    hexColor: number,
    startScale: number,
    endScale: number,
    maxAge: number,
    vy: number,
    baseOpacity: number,
  ) {
    if (this.explosionClouds.length > 32) {
      const old = this.explosionClouds.shift();
      if (old) {
        this.scene.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
    const mat = new THREE.MeshBasicMaterial({
      color: hexColor,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(_cloudSphereGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);
    this.explosionClouds.push({
      mesh,
      age: 0,
      maxAge,
      startScale,
      endScale,
      vy,
      baseOpacity,
    });
  }

  private spawnShockwave(
    x: number,
    y: number,
    z: number,
    maxRadius: number,
    hexColor = 0xffaa44,
    maxAge = 0.45,
  ) {
    const geo = new THREE.RingGeometry(0.4, 0.85, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: hexColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 0.15, z);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, age: 0, maxAge, maxRadius });
  }

  private spawnScorchDecal(x: number, y: number, z: number, radius: number) {
    if (this.scorchDecals.length > 36) {
      const oldest = this.scorchDecals.shift();
      if (oldest) this.scene.remove(oldest);
    }
    const mesh = new THREE.Mesh(_scorchGeo, _scorchMat);
    mesh.position.set(x, y + 0.04, z);
    mesh.scale.setScalar(Math.max(1.0, radius * 0.48));
    this.scene.add(mesh);
    this.scorchDecals.push(mesh);
  }

  private spawnBloodPool(x: number, y: number, z: number) {
    if (this.sim.settings.goreLevel === 'minimal') return;
    if (this.bloodDecals.length > 60) {
      const oldest = this.bloodDecals.shift();
      if (oldest) {
        this.scene.remove(oldest);
        oldest.geometry.dispose();
      }
    }
    const geo = new THREE.CircleGeometry(0.45 + Math.random() * 0.45, 12);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, this.mats.bloodPool);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.bloodDecals.push(mesh);
  }

  private processSimEvents() {
    while (this.sim.events.length > 0) {
      const ev = this.sim.events.shift()!;
      if (ev.type === 'muzzle_flash') {
        const isBig = (ev.radius ?? 0) > 0.8;
        this.triggerFlashLight(
          ev.x,
          ev.y + 0.35,
          ev.z,
          0xffb84d,
          isBig ? 7.5 : 3.2,
          isBig ? 14 : 7.5,
          isBig ? 0.22 : 0.12,
        );
        const dirX = ev.vx ?? 1;
        const dirZ = ev.vz ?? 0;
        const count = isBig ? 12 : 5;
        for (let i = 0; i < count; i++) {
          const speed = (isBig ? 9 : 6) + Math.random() * 6;
          this.spawnParticle(
            ev.x,
            ev.y,
            ev.z,
            dirX * speed + (Math.random() - 0.5) * 3.5,
            0.6 + Math.random() * 2.2,
            dirZ * speed + (Math.random() - 0.5) * 3.5,
            i % 2 === 0 ? 0xffe488 : 0xff8c24,
            isBig ? 0.95 : 0.48,
            0.14,
            2,
          );
        }
        // Directional muzzle gunsmoke puff
        const smokeCount = isBig ? 6 : 2;
        for (let i = 0; i < smokeCount; i++) {
          this.spawnParticle(
            ev.x + dirX * 0.2,
            ev.y + 0.05,
            ev.z + dirZ * 0.2,
            dirX * (2.2 + Math.random() * 2.0) + (Math.random() - 0.5) * 1.2,
            1.1 + Math.random() * 1.2,
            dirZ * (2.2 + Math.random() * 2.0) + (Math.random() - 0.5) * 1.2,
            0xb8bcc2,
            isBig ? 1.55 : 0.72,
            isBig ? 0.85 : 0.45,
            -0.8,
          );
        }
      } else if (ev.type === 'brass_casing') {
        this.spawnParticle(
          ev.x,
          ev.y,
          ev.z,
          ev.vx ?? 2,
          ev.vy ?? 3,
          ev.vz ?? 2,
          0xd9ae4f,
          0.35,
          0.85,
          18,
        );
      } else if (ev.type === 'blood_spray') {
        const count = getBloodParticleCountForGore(
          this.sim.settings.goreLevel,
          ev.count ?? 8,
        );
        for (let i = 0; i < count; i++) {
          this.spawnParticle(
            ev.x,
            ev.y,
            ev.z,
            (ev.vx ?? 0) + (Math.random() - 0.5) * 5,
            (ev.vy ?? 2) + Math.random() * 3.5,
            (ev.vz ?? 0) + (Math.random() - 0.5) * 5,
            0x8c0f0f,
            0.55 + Math.random() * 0.4,
            0.55,
            18,
          );
        }
      } else if (ev.type === 'gore_chunk') {
        const count = getBloodParticleCountForGore(
          this.sim.settings.goreLevel,
          ev.count ?? 7,
        );
        for (let i = 0; i < count; i++) {
          this.spawnParticle(
            ev.x + (Math.random() - 0.5) * 0.4,
            ev.y + 0.2,
            ev.z + (Math.random() - 0.5) * 0.4,
            (ev.vx ?? 0) + (Math.random() - 0.5) * 7,
            2.5 + Math.random() * 5.5,
            (ev.vz ?? 0) + (Math.random() - 0.5) * 7,
            i % 3 === 0 ? 0x5c0808 : 0xa31414,
            0.72 + Math.random() * 0.45,
            0.85,
            20,
          );
        }
        this.spawnBloodPool(ev.x, ev.y - 0.95, ev.z);
      } else if (ev.type === 'corpse_flies') {
        const count = ev.count ?? 2;
        for (let i = 0; i < count; i++) {
          this.spawnParticle(
            ev.x + (Math.random() - 0.5) * 0.6,
            ev.y + 0.12 + Math.random() * 0.25,
            ev.z + (Math.random() - 0.5) * 0.6,
            (Math.random() - 0.5) * 1.4,
            0.4 + Math.random() * 0.6,
            (Math.random() - 0.5) * 1.4,
            0x141512,
            0.22,
            0.42,
            0.2,
          );
        }
      } else if (ev.type === 'plane_smoke') {
        this.spawnParticle(
          ev.x + (Math.random() - 0.5) * 0.4,
          ev.y + (Math.random() - 0.5) * 0.3,
          ev.z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 1.8,
          1.2 + Math.random() * 1.8,
          (Math.random() - 0.5) * 1.8,
          ev.incendiary && Math.random() < 0.4 ? 0xff7722 : 0x2b2927,
          1.45,
          0.95,
          -0.6,
        );
      } else if (ev.type === 'blood_pool') {
        this.spawnBloodPool(ev.x, ev.y, ev.z);
      } else if (ev.type === 'helmet_fly') {
        this.spawnParticle(
          ev.x,
          ev.y,
          ev.z,
          ev.vx ?? 2,
          ev.vy ?? 5.5,
          ev.vz ?? 1,
          0x4a5240,
          1.25,
          1.1,
          16,
        );
      } else if (ev.type === 'heal_pulse') {
        const count = ev.count ?? 3;
        for (let i = 0; i < count; i++) {
          this.spawnParticle(
            ev.x + (Math.random() - 0.5) * 0.65,
            ev.y + Math.random() * 0.25,
            ev.z + (Math.random() - 0.5) * 0.65,
            (Math.random() - 0.5) * 0.9,
            1.1 + Math.random() * 1.4,
            (Math.random() - 0.5) * 0.9,
            i % 2 === 0 ? 0x5ce08b : 0xe8fff1,
            0.46,
            0.72,
            -1.4,
          );
        }
      } else if (ev.type === 'impact') {
        const mat: ImpactMaterial = ev.material ?? 'dirt';
        const colorHex =
          mat === 'steel'
            ? 0xffe28a
            : mat === 'wood'
              ? 0x8f6239
              : mat === 'sandbag'
                ? 0xc4b08b
                : mat === 'stone'
                  ? 0xa19e96
                  : 0x4f4232;
        const count = Math.min(14, ev.count ?? 6);
        for (let i = 0; i < count; i++) {
          this.spawnParticle(
            ev.x,
            ev.y,
            ev.z,
            (Math.random() - 0.5) * 6,
            2 + Math.random() * 5,
            (Math.random() - 0.5) * 6,
            ev.incendiary && i % 2 === 0 ? 0xff6a1a : colorHex,
            mat === 'steel' ? 0.35 : 0.65,
            0.42,
            18,
          );
        }
      } else if (ev.type === 'explosion') {
        const r = ev.radius ?? 5;
        this.triggerFlashLight(ev.x, ev.y + 1.5, ev.z, 0xff9933, 12, 22, 0.38);
        this.spawnShockwave(ev.x, ev.y, ev.z, r * 1.35, 0xffe099, 0.36);
        this.spawnShockwave(ev.x, ev.y + 0.05, ev.z, r * 1.05, 0xff7722, 0.6);
        this.spawnScorchDecal(ev.x, ev.y, ev.z, r);

        // Fireball core + rising dark mushroom smoke puffs
        this.spawnExplosionCloud(ev.x, ev.y + 0.5, ev.z, 0xffaa33, 0.8, r * 0.65, 0.32, 3.2, 0.88);
        this.spawnExplosionCloud(
          ev.x + (Math.random() - 0.5) * 0.6,
          ev.y + 0.8,
          ev.z + (Math.random() - 0.5) * 0.6,
          0x2e2a26,
          1.0,
          r * 0.85,
          1.25,
          3.4,
          0.62,
        );
        this.spawnExplosionCloud(
          ev.x + (Math.random() - 0.5) * 0.9,
          ev.y + 1.2,
          ev.z + (Math.random() - 0.5) * 0.9,
          0x4a453f,
          0.85,
          r * 0.72,
          1.45,
          4.2,
          0.48,
        );

        // Layered sparks, embers, mud clods, and billowing smoke particles
        for (let i = 0; i < 42; i++) {
          if (i < 12) {
            // Fast hot shrapnel & glowing embers
            this.spawnParticle(
              ev.x + (Math.random() - 0.5) * 0.8,
              ev.y + 0.4,
              ev.z + (Math.random() - 0.5) * 0.8,
              (Math.random() - 0.5) * 18,
              5 + Math.random() * 12,
              (Math.random() - 0.5) * 18,
              i % 2 === 0 ? 0xffe680 : 0xff6b1a,
              1.1,
              0.42,
              8,
            );
          } else if (i < 28) {
            // Heavy mud & debris clods flung upward
            this.spawnParticle(
              ev.x + (Math.random() - 0.5) * 1.4,
              ev.y + 0.25,
              ev.z + (Math.random() - 0.5) * 1.4,
              (Math.random() - 0.5) * 12,
              5.5 + Math.random() * 11,
              (Math.random() - 0.5) * 12,
              0x382c21,
              1.15,
              1.05,
              19,
            );
          } else {
            // Lingering smoke plume drifting upward
            this.spawnParticle(
              ev.x + (Math.random() - 0.5) * 1.8,
              ev.y + 0.7 + Math.random() * 0.8,
              ev.z + (Math.random() - 0.5) * 1.8,
              (Math.random() - 0.5) * 3.5,
              2.5 + Math.random() * 3.5,
              (Math.random() - 0.5) * 3.5,
              0x33302c,
              2.2,
              1.35,
              -1.2,
            );
          }
        }
      }
    }
  }

  private syncEntitiesToScene(dt: number) {
    // Compute camera right vector for 2D soldier left/right facing flip
    this._camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this._camRight.y = 0;
    if (this._camRight.lengthSq() > 0.0001) this._camRight.normalize();

    // 1. Units
    const activeIds = new Set<string>();
    for (const u of this.sim.units) {
      activeIds.add(u.id);
      if (u.kind === 'biplane') {
        let rig = this.biplaneRigs.get(u.id);
        if (!rig) {
          rig = createBiplaneRig(u, this.mats);
          this.biplaneRigs.set(u.id, rig);
          this.scene.add(rig.root);
        }
        rig.selectionRing.visible = u.id === this.selectedUnitId;
        updateBiplaneRigAnimation(rig, u, this.sim.getHeightAt(u.x, u.z));
      } else if (u.kind === 'artillery' || u.kind === 'mortar') {
        let rig = this.artilleryRigs.get(u.id);
        if (!rig) {
          rig = createArtilleryRig(u, this.mats);
          this.artilleryRigs.set(u.id, rig);
          this.scene.add(rig.root);
        }
        rig.selectionRing.visible = u.id === this.selectedUnitId;
        updateArtilleryRigAnimation(rig, u);
      } else {
        let rig = this.soldierRigs.get(u.id);
        if (!rig) {
          rig = createSoldierRig(u, this.mats);
          this.soldierRigs.set(u.id, rig);
          this.scene.add(rig.root);
        }
        rig.selectionRing.visible = u.id === this.selectedUnitId;
        updateSoldierRigAnimation(rig, u, this.camera.quaternion, this._camRight, dt);
      }
    }

    for (const [id, rig] of this.soldierRigs) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        disposeSoldierRig(rig);
        this.soldierRigs.delete(id);
      }
    }
    for (const [id, rig] of this.artilleryRigs) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        this.artilleryRigs.delete(id);
      }
    }
    for (const [id, rig] of this.biplaneRigs) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        disposeBiplaneRig(rig);
        this.biplaneRigs.delete(id);
      }
    }

    // 2. Fortifications
    const activeFortIds = new Set<string>();
    for (const f of this.sim.fortifications) {
      if (f.hp <= 0) continue;
      activeFortIds.add(f.id);
      let mesh = this.fortMeshes.get(f.id);
      if (!mesh) {
        mesh = createFortificationMesh(f, this.mats);
        this.fortMeshes.set(f.id, mesh);
        this.scene.add(mesh);
      }
      const dmgRatio = f.hp / f.maxHp;
      mesh.scale.y = f.kind === 'trench' ? 1 : 0.45 + 0.55 * dmgRatio;
    }
    for (const [id, m] of this.fortMeshes) {
      if (!activeFortIds.has(id)) {
        this.scene.remove(m);
        this.fortMeshes.delete(id);
      }
    }

    // 3. Destructible Props
    const activePropIds = new Set<string>();
    for (const prop of this.sim.props) {
      activePropIds.add(prop.id);
      let mesh = this.propMeshes.get(prop.id);
      if (!mesh) {
        mesh = createPropMesh(prop, this.mats);
        this.propMeshes.set(prop.id, mesh);
        this.scene.add(mesh);
      }
      if (prop.destroyed) {
        mesh.rotation.z = prop.fallAngle;
        mesh.rotation.y = prop.fallDir;
      }
    }
    for (const [id, m] of this.propMeshes) {
      if (!activePropIds.has(id)) {
        this.scene.remove(m);
        this.propMeshes.delete(id);
      }
    }

    // 4. Projectiles InstancedMesh
    let pCount = 0;
    for (const proj of this.sim.projectiles) {
      if (!proj.alive || pCount >= 180) continue;
      this._dummy.position.set(proj.x, proj.y, proj.z);
      this._dummy.lookAt(proj.x + proj.vx, proj.y + proj.vy, proj.z + proj.vz);
      const isShell = proj.kind === 'shell' || proj.kind === 'mortar_shell';
      this._dummy.scale.set(
        isShell ? 2.4 : 0.7,
        isShell ? 2.4 : 0.7,
        isShell ? 1.5 : 1.6,
      );
      this._dummy.updateMatrix();
      this.projectileMesh.setMatrixAt(pCount, this._dummy.matrix);
      pCount++;
    }
    this.projectileMesh.count = pCount;
    this.projectileMesh.instanceMatrix.needsUpdate = true;

    // 5. Update Pooled Particles
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      if (!pt.active) {
        this._dummy.position.set(0, -100, 0);
        this._dummy.scale.setScalar(0);
      } else {
        pt.age += dt;
        if (pt.age >= pt.maxAge) {
          pt.active = false;
          this._dummy.scale.setScalar(0);
        } else {
          pt.vy -= pt.gravity * dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.z += pt.vz * dt;
          const life = 1 - pt.age / pt.maxAge;
          this._dummy.position.set(pt.x, pt.y, pt.z);
          this._dummy.rotation.set(pt.age * 8, pt.age * 5, 0);
          this._dummy.scale.setScalar(pt.size * (0.4 + 0.6 * life));
          this.particleMesh.setColorAt(i, pt.color);
        }
      }
      this._dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }

    // 6. Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      } else {
        const t = sw.age / sw.maxAge;
        sw.mesh.scale.setScalar(1 + t * sw.maxRadius);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
    }

    // 7. Explosion Fireballs & Mushroom Smoke Plumes
    for (let i = this.explosionClouds.length - 1; i >= 0; i--) {
      const c = this.explosionClouds[i];
      c.age += dt;
      if (c.age >= c.maxAge) {
        this.scene.remove(c.mesh);
        (c.mesh.material as THREE.Material).dispose();
        this.explosionClouds.splice(i, 1);
      } else {
        const t = c.age / c.maxAge;
        const ease = 1 - (1 - t) * (1 - t);
        c.mesh.position.y += c.vy * dt * (1 - t * 0.55);
        c.mesh.scale.setScalar(c.startScale + (c.endScale - c.startScale) * ease);
        (c.mesh.material as THREE.MeshBasicMaterial).opacity = c.baseOpacity * (1 - t);
      }
    }

    // 8. Dynamic Muzzle & Explosion Point Lights
    for (const fl of this.flashLights) {
      if (fl.age < fl.maxAge) {
        fl.age += dt;
        const life = Math.max(0, 1 - fl.age / fl.maxAge);
        fl.light.intensity = fl.peakIntensity * life * life;
      } else {
        fl.light.intensity = 0;
      }
    }
  }

  public refreshSoldierVisual(unitId: string) {
    const u = this.sim.units.find((item) => item.id === unitId);
    const rig = this.soldierRigs.get(unitId);
    if (u && rig) {
      syncSoldierLoadoutVisuals(rig, u);
    }
  }

  private updateWeatherAndAtmosphere(dt: number) {
    const cfg = MAP_CONFIGS[this.sim.mapId];
    const w = this.sim.weather;
    const mat = this.weatherPoints.material as THREE.PointsMaterial;

    let fogDensity = cfg.fogDensity;
    let skyHex = cfg.skyColor;

    if (w.type === 'rain') {
      mat.color.setHex(0xb8cbe0);
      mat.size = 0.24;
      mat.opacity = 0.45 + 0.45 * w.intensity;
      this.weatherPoints.visible = true;
      fogDensity = 0.013 + 0.01 * w.intensity;
    } else if (w.type === 'snow') {
      mat.color.setHex(0xf1f5f9);
      mat.size = 0.36;
      mat.opacity = 0.65 + 0.3 * w.intensity;
      this.weatherPoints.visible = true;
      fogDensity = 0.012 + 0.01 * w.intensity;
      skyHex = '#76828f';
    } else if (w.type === 'fog') {
      mat.color.setHex(0xadb5bd);
      mat.size = 0.6;
      mat.opacity = 0.25 * w.intensity;
      this.weatherPoints.visible = true;
      fogDensity = 0.018 + 0.024 * w.intensity;
    } else if (w.type === 'gas') {
      mat.color.setHex(0xb8b542);
      mat.size = 0.75;
      mat.opacity = 0.35 + 0.35 * w.intensity;
      this.weatherPoints.visible = true;
      fogDensity = 0.016 + 0.018 * w.intensity;
      skyHex = '#6c7042';
    } else {
      this.weatherPoints.visible = false;
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = fogDensity;
      this.scene.fog.color.set(skyHex);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set(skyHex);
    }

    // Lightning flash boosts sun momentarily
    this.sunLight.intensity = 1.85 + w.lightningFlash * 3.2;

    // Rain makes terrain mud visibly wetter and slicker
    if (w.type === 'rain') {
      this.terrainMat.roughness = 0.76 - 0.14 * w.intensity;
      this.terrainMat.envMapIntensity = 1.25;
    } else {
      this.terrainMat.roughness = 0.96;
      this.terrainMat.envMapIntensity = 0.88;
    }

    if (!this.weatherPoints.visible) return;

    const windX = Math.cos(w.windAngle) * w.windSpeed;
    const windZ = Math.sin(w.windAngle) * w.windSpeed;
    const fallSpeed = w.type === 'rain' ? 28 : w.type === 'snow' ? 4.2 : 1.5;

    const pos = this.weatherPositions;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] += windX * dt;
      pos[i + 1] -= fallSpeed * dt;
      pos[i + 2] += windZ * dt;

      if (pos[i + 1] < 0) pos[i + 1] += 28;
      if (pos[i] > 55) pos[i] -= 110;
      if (pos[i] < -55) pos[i] += 110;
      if (pos[i + 2] > 38) pos[i + 2] -= 76;
      if (pos[i + 2] < -38) pos[i + 2] += 76;
    }
    this.weatherPoints.geometry.attributes.position.needsUpdate = true;
  }

  private updateCamera(dt: number) {
    if (this.mode === 'title') {
      const t = performance.now() * 0.00018;
      this.camTarget.set(Math.sin(t * 0.7) * 8, 1.0, Math.cos(t * 0.5) * 4);
      const radius = 38;
      this.camera.position.set(
        this.camTarget.x + Math.sin(t) * radius,
        18,
        this.camTarget.z + Math.cos(t) * radius,
      );
      this.camera.lookAt(this.camTarget);
      return;
    }

    // Keyboard WASD / Arrows panning in playing mode
    const panSpeed = 28 * dt;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) {
      this.desiredTarget.z -= panSpeed;
    }
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) {
      this.desiredTarget.z += panSpeed;
    }
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) {
      this.desiredTarget.x -= panSpeed;
    }
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) {
      this.desiredTarget.x += panSpeed;
    }

    this.desiredTarget.x = THREE.MathUtils.clamp(this.desiredTarget.x, -46, 46);
    this.desiredTarget.z = THREE.MathUtils.clamp(this.desiredTarget.z, -30, 30);

    const k = 1 - Math.exp(-10 * dt);
    this.camTarget.lerp(this.desiredTarget, k);
    this.camDistance += (this.desiredDistance - this.camDistance) * k;
    this.camPitch += (this.desiredPitch - this.camPitch) * k;
    this.camYaw += (this.desiredYaw - this.camYaw) * k;

    const shake = this.sim.cameraTrauma * this.sim.cameraTrauma;
    const shakeX = shake > 0.003 ? (Math.random() - 0.5) * shake * 0.42 : 0;
    const shakeY = shake > 0.003 ? (Math.random() - 0.5) * shake * 0.42 : 0;

    const horiz = Math.cos(this.camPitch) * this.camDistance;
    const vert = Math.sin(this.camPitch) * this.camDistance;

    this.camera.position.set(
      this.camTarget.x + Math.sin(this.camYaw) * horiz + shakeX,
      this.camTarget.y + vert + shakeY,
      this.camTarget.z + Math.cos(this.camYaw) * horiz,
    );
    this.camera.lookAt(this.camTarget);

    if (this.pointerInside && !this.isPanning) {
      this.updatePlacementCursor(this.lastPointerX, this.lastPointerY);
    }
  }

  private startLoop() {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.destroyed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(cb, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      } else {
        this.frameId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (this.destroyed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      this.sim.step(rawDt);
      if (this.sim.terrainNeedsRebuild) {
        this.rebuildTerrainGeometry();
      }
      this.processSimEvents();
      this.syncEntitiesToScene(rawDt);
      this.updateWeatherAndAtmosphere(rawDt);
      this.updateCamera(rawDt);

      this.snapshotAccum += rawDt;
      if (this.snapshotAccum >= 0.14) {
        this.snapshotAccum = 0;
        this.callbacks.onSnapshotTick();
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 30);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private getGroundPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }

    this.mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.mouseNdc, this.camera);

    const cfg = MAP_CONFIGS[this.sim.mapId];
    const halfW = cfg.width * 0.48;
    const halfD = cfg.depth * 0.47;

    let pt: THREE.Vector3 | null = null;
    const hits = this.raycaster.intersectObject(this.terrainMesh, false);
    if (hits.length > 0) {
      pt = hits[0].point.clone();
    } else if (
      this.raycaster.ray.direction.y < -0.035 &&
      this.raycaster.ray.intersectPlane(this._plane, this._hitVec)
    ) {
      pt = this._hitVec.clone();
    }

    if (!pt) return null;

    pt.x = THREE.MathUtils.clamp(pt.x, -halfW, halfW);
    pt.z = THREE.MathUtils.clamp(pt.z, -halfD, halfD);
    pt.y = this.sim.getStandHeightAt(pt.x, pt.z);
    return pt;
  }

  private updatePlacementCursor(clientX: number, clientY: number) {
    if (this.mode !== 'playing' || this.activeTool === 'inspect') {
      this.placementCursor.visible = false;
      return;
    }

    const pt = this.getGroundPoint(clientX, clientY);
    if (!pt) {
      this.placementCursor.visible = false;
      return;
    }

    // Align cursor ring to local ground slope so it hugs craters & hills cleanly
    const eps = 0.45;
    const hL = this.sim.getStandHeightAt(pt.x - eps, pt.z);
    const hR = this.sim.getStandHeightAt(pt.x + eps, pt.z);
    const hD = this.sim.getStandHeightAt(pt.x, pt.z - eps);
    const hU = this.sim.getStandHeightAt(pt.x, pt.z + eps);
    this._normalVec.set(hL - hR, 2 * eps, hD - hU).normalize();
    this._cursorQuat.setFromUnitVectors(this._upVec, this._normalVec);

    this.placementCursor.visible = true;
    this.placementCursor.position.set(pt.x, pt.y + 0.09, pt.z);
    this.placementCursor.quaternion.copy(this._cursorQuat);

    if (this.activeTool === 'artillery_strike') {
      this.placementCursorMat.color.setHex(0xe08a38);
      this.placementCursor.scale.setScalar(4.0);
    } else if (this.activeTool === 'build_fortification') {
      this.placementCursorMat.color.setHex(0xe6b85c);
      this.placementCursor.scale.setScalar(2.1);
    } else if (this.activeTool === 'erase') {
      this.placementCursorMat.color.setHex(0xd9534f);
      this.placementCursor.scale.setScalar(1.35);
    } else {
      this.placementCursorMat.color.setHex(
        this.activeFaction === 'entente' ? 0x7fb069 : 0xd46a55,
      );
      this.placementCursor.scale.setScalar(
        this.activeUnitKind === 'biplane'
          ? 1.55
          : this.activeUnitKind === 'artillery'
            ? 1.35
            : 1.0,
      );
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.mode !== 'playing') return;
    if (e.button === 2 || e.button === 1 || e.shiftKey) {
      this.isPanning = true;
      this.panLastX = e.clientX;
      this.panLastY = e.clientY;
      return;
    }
    if (e.button !== 0) return;

    const pt = this.getGroundPoint(e.clientX, e.clientY);
    if (!pt) return;

    // Pick existing unit (tight radius in place_unit mode so placing near allies/corpses/planes still spawns!)
    let clickedUnitId: string | null = null;
    const isPlacing = this.activeTool === 'place_unit';
    let closestD = isPlacing ? 0.45 : 1.05;
    const unitCenter = new THREE.Vector3();

    for (const u of this.sim.units) {
      const isDead =
        u.action === 'dead' ||
        u.action === 'dying' ||
        u.action === 'ragdoll' ||
        u.action === 'crashing';
      if (isPlacing && (isDead || u.kind === 'biplane')) {
        continue;
      }
      unitCenter.set(u.x, u.kind === 'biplane' ? u.y : u.y + 0.95, u.z);
      const rayDist = this.raycaster.ray.distanceToPoint(unitCenter);
      const pickRadius = u.kind === 'biplane' ? 2.1 : closestD;
      if (rayDist < pickRadius) {
        closestD = rayDist;
        clickedUnitId = u.id;
      }
    }

    if (this.activeTool === 'erase' && clickedUnitId) {
      this.sim.deleteUnit(clickedUnitId);
      if (this.selectedUnitId === clickedUnitId) {
        this.selectedUnitId = null;
        this.callbacks.onUnitSelected(null);
      }
      this.callbacks.onSnapshotTick();
      return;
    }

    if (this.activeTool === 'inspect' || (clickedUnitId && this.activeTool === 'place_unit')) {
      if (clickedUnitId) {
        this.selectedUnitId = clickedUnitId;
        this.callbacks.onUnitSelected(clickedUnitId);
        return;
      }
      if (this.activeTool === 'inspect') {
        this.selectedUnitId = null;
        this.callbacks.onUnitSelected(null);
        return;
      }
    }

    this.callbacks.onMapClick(pt.x, pt.z);
  };

  private onPointerMove = (e: PointerEvent) => {
    this.pointerInside = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.mode !== 'playing') {
      this.placementCursor.visible = false;
      return;
    }
    if (this.isPanning) {
      this.placementCursor.visible = false;
      const dx = e.clientX - this.panLastX;
      const dy = e.clientY - this.panLastY;
      this.panLastX = e.clientX;
      this.panLastY = e.clientY;
      this.desiredTarget.x -= dx * 0.08;
      this.desiredTarget.z -= dy * 0.08;
      return;
    }
    this.updatePlacementCursor(e.clientX, e.clientY);
  };

  private onPointerLeave = () => {
    this.pointerInside = false;
    this.placementCursor.visible = false;
  };

  private onPointerUp = () => {
    this.isPanning = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'playing') return;
    e.preventDefault();
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance + e.deltaY * 0.03,
      16,
      78,
    );
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.mode === 'playing') e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.keysPressed.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
  };

  private onBlur = () => {
    this.keysPressed.clear();
    this.isPanning = false;
    this.pointerInside = false;
    this.placementCursor.visible = false;
  };

  private onResize = () => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onWebglLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost('WebGL rendering context was lost by the browser.');
  };

  private bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onWebglLost);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
  }

  public setShadowsEnabled(enabled: boolean) {
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && enabled;
  }

  public dispose() {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onWebglLost);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);

    this.clearSceneEntities();
    this.placementCursor.children.forEach((c) => {
      if (c instanceof THREE.Mesh) c.geometry.dispose();
    });
    this.placementCursorMat.dispose();
    this.terrainGeo.dispose();
    this.terrainMat.dispose();
    this.mats.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
