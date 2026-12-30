import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { buildAlpineTown, TownSceneBundle } from './models/alpineTown';
import { createPlowTruck, PlowTruckRig } from './models/plowTruck';
import {
  createPropFactory,
  DriftPileEntity,
  IcePatchEntity,
  SharedPropAssets,
  SnowmanEntity,
} from './models/props';
import { createGoldenSkyDome, GoldenSkyDome } from './models/skyDome';
import { AlpineParticleSystem, RoadTrackLayer } from './particles';
import { SnowSurface } from './snowSurface';
import { loadSave, persistSave } from './storage';
import { createProceduralTextures, RoadTextureBundle } from './textures';
import {
  buildStaticColliders,
  CircleCollider,
  createRng,
  DISTRICTS,
  isPointInDistrict,
  pickRoadPoint,
  RectCollider,
  SNOW_WORLD_SIZE,
  SpatialColliderGrid,
  TOWN_HALF_SIZE,
} from './townLayout';
import {
  CameraMode,
  FloatingPopup,
  GamePhase,
  HudSnapshot,
  SaveData,
  ShiftConfig,
  ShiftSummary,
  UpgradeId,
} from './types';
import { getShiftConfig, getTruckStats, getUpgradeCost, UPGRADE_CATALOG } from './upgrades';

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _v3C = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scaleVec = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  rot: number;
}

const SPARK_PARTICLE_MAX = 48;
const TRUCK_RADIUS = 1.32;

const SHADOW_MAP_SIZE = 1024;
const SHADOW_HALF_EXTENT = 26;

interface QualityTier {
  dprCap: number;
  sprayScale: number;
  flakeBudget: number;
  shadowRadius: number;
  uploadInterval: number;
  chimneyCullDist: number;
}

const QUALITY_TIERS: readonly QualityTier[] = [
  { dprCap: 1.0, sprayScale: 0.58, flakeBudget: 135, shadowRadius: 1.1, uploadInterval: 0.06, chimneyCullDist: 28 },
  { dprCap: 1.35, sprayScale: 0.78, flakeBudget: 195, shadowRadius: 1.45, uploadInterval: 0.045, chimneyCullDist: 36 },
  { dprCap: 1.75, sprayScale: 1.0, flakeBudget: 260, shadowRadius: 1.9, uploadInterval: 0.036, chimneyCullDist: 46 },
];

const SCARF_COLORS = ['#c93b2b', '#2f6f9f', '#d98a1c', '#2e6e4e', '#7c4375'];

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly onSnapshot: (snap: HudSnapshot) => void;

  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly skyDome: GoldenSkyDome;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly sunDir = new THREE.Vector3(0.65, 0.32, 0.68).normalize();
  private readonly textures: RoadTextureBundle;
  private readonly snowSurface: SnowSurface;
  private readonly roadTracks: RoadTrackLayer;
  private readonly particles: AlpineParticleSystem;
  private readonly town: TownSceneBundle;
  private readonly truck: PlowTruckRig;
  private readonly propFactory: SharedPropAssets;
  private readonly sound: SoundEngine;

  // Golden spark instanced FX pool
  private readonly sparkParticles: Particle[] = [];
  private readonly sparkInstanced: THREE.InstancedMesh;
  private sparkCursor = 0;
  private lastSparkCount = -1;

  // Static colliders (O(1) spatial hash grid) & dynamic shift props
  private readonly colliderGrid: SpatialColliderGrid;
  private readonly nearbyRects: RectCollider[] = [];
  private readonly nearbyCircles: CircleCollider[] = [];
  private snowmen: SnowmanEntity[] = [];
  private driftPiles: DriftPileEntity[] = [];
  private icePatches: IcePatchEntity[] = [];
  private readonly propsGroup = new THREE.Group();

  // Persistent save & runtime state
  private save: SaveData;
  private phase: GamePhase = 'title';
  private shiftConfig: ShiftConfig;
  private timeRemaining = 100;
  private elapsedClock = 0;
  private hitstopTimer = 0;
  private shakeStrength = 0;
  private flashTimer = 0;

  // Shift economy tracking
  private snowCoinsThisShift = 0;
  private driftCoinsThisShift = 0;
  private bonusCoinsThisShift = 0;
  private snowmenKnockedThisShift = 0;
  private bestComboThisShift = 1;
  private pendingSnowCoinFrac = 0;
  private shiftSummary: ShiftSummary | null = null;
  private victoryDelayTimer = 0;
  private clearedAlreadyTriggered = false;

  // Vehicle physics state
  private px = 22;
  private pz = 88;
  private heading = -Math.PI * 0.5; // facing west along sunny south boulevard
  private vx = 0;
  private vz = 0;
  private steerAngle = 0;
  private wheelSpin = 0;
  private bodyRoll = 0;
  private bodyPitch = 0;
  private hornPulse = 0;
  private trackTimer = 0;
  private saltTimer = 0;
  private exhaustTimer = 0;
  private engineLoad = 0;

  // Arcade drift combo state
  private isDrifting = false;
  private driftTimer = 0;
  private driftCharge = 0; // 0..1
  private comboMultiplier = 1;
  private pendingDriftCoins = 0;
  private driftGraceTimer = 0;
  private turboTimer = 0;
  private onIce = false;

  // Camera mode & second-order spring physics state
  private cameraMode: CameraMode = 'chase';
  private camPos = new THREE.Vector3(14, 16, 36);
  private camVel = new THREE.Vector3();
  private camLook = new THREE.Vector3(0, 1.8, 12);
  private camLookVel = new THREE.Vector3();
  private camRoll = 0;

  // Floating coin popups (DOM projected)
  private popups: FloatingPopup[] = [];
  private popupNextId = 1;

  // Input state
  private readonly keysHeld = new Set<string>();
  private webglError: string | null = null;

  // Loop & silent adaptive quality auto-tuner state (no UI telemetry)
  private frameId = 0;
  private lastTimestamp = 0;
  private hudEmitTimer = 0;
  private disposed = false;
  private qualityTierIdx = 2; // High by default; auto-tunes smoothly to hold 60 FPS
  private avgFrameMs = 16.6;
  private slowAccum = 0;
  private fastAccum = 0;
  private tierCooldown = 2.0;

  constructor(container: HTMLElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;

    this.save = loadSave();
    this.cameraMode = this.save.cameraMode;
    this.shiftConfig = getShiftConfig(this.save.day);
    this.sound = new SoundEngine(this.save.muted);

    // Software WebGL probe (used strictly for rendering cost & pacing)
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, QUALITY_TIERS[this.qualityTierIdx].dprCap)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Scene + Golden-Hour Alpine Atmosphere & Procedural Sky Dome
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f0c89e');
    this.scene.fog = new THREE.FogExp2('#f0c89e', 0.004);

    this.skyDome = createGoldenSkyDome();
    this.scene.add(this.skyDome.mesh);

    // Studio RoomEnvironment PMREM map for crisp metallic plow & windshield reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera (PerspectiveCamera dynamically switching FOV between Chase & Isometric)
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.5, 480);

    // Balanced Golden-Hour 3-Point Lighting Rig with Cool Blue Snow Bounce
    const hemi = new THREE.HemisphereLight('#85b8ee', '#7d95b5', 0.88);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#ffcf86', 2.45);
    sun.castShadow = true;
    sun.shadow.mapSize.width = SHADOW_MAP_SIZE;
    sun.shadow.mapSize.height = SHADOW_MAP_SIZE;
    sun.shadow.camera.left = -SHADOW_HALF_EXTENT;
    sun.shadow.camera.right = SHADOW_HALF_EXTENT;
    sun.shadow.camera.top = SHADOW_HALF_EXTENT;
    sun.shadow.camera.bottom = -SHADOW_HALF_EXTENT;
    sun.shadow.camera.near = 15;
    sun.shadow.camera.far = 125;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.028;
    sun.shadow.radius = QUALITY_TIERS[this.qualityTierIdx].shadowRadius;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sunLight = sun;

    // Soft cool rim backlight separating chalet roofs and dark pine silhouettes
    const rim = new THREE.DirectionalLight('#9bc4fa', 0.58);
    rim.position.set(-48, 26, -44);
    this.scene.add(rim);

    // Procedural Textures & World
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.town = buildAlpineTown(this.textures, this.sunDir);
    this.scene.add(this.town.group);

    this.snowSurface = new SnowSurface(maxAniso, this.textures.snowMicroNormal, this.sunDir);
    this.scene.add(this.snowSurface.mesh);

    this.roadTracks = new RoadTrackLayer(maxAniso);
    this.scene.add(this.roadTracks.mesh);

    this.scene.add(this.propsGroup);
    this.propFactory = createPropFactory();

    const staticCols = buildStaticColliders();
    this.colliderGrid = staticCols.grid;

    // Player Truck
    this.truck = createPlowTruck(this.textures);
    this.truck.applyUpgrades(this.save.upgrades);
    this.scene.add(this.truck.root);

    // Unified soft billboard particle system (billowing snow spray, diesel exhaust, chimney smoke, sunlit flakes)
    this.particles = new AlpineParticleSystem(new THREE.Color('#f0c89e'), 0.004, this.sunDir);
    this.scene.add(this.particles.group);

    // Golden drift & bonus burst sparks
    const sparkGeo = new THREE.OctahedronGeometry(0.16, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffcb57' });
    this.sparkInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_PARTICLE_MAX);
    this.sparkInstanced.count = 0;
    this.sparkInstanced.frustumCulled = false;
    this.scene.add(this.sparkInstanced);
    for (let i = 0; i < SPARK_PARTICLE_MAX; i++) {
      this.sparkParticles.push({ active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 1, rot: 0 });
    }

    // Initialize Day world
    this.prepareShift(this.save.day);
    this.applySunPosition(this.shiftConfig.sunAzimuthDeg, this.shiftConfig.sunElevationDeg);

    // Pre-warm shaders on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    this.emitSnapshot();
    this.lastTimestamp = performance.now();
    this.scheduleNextTick();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.webglError = 'Graphics context was interrupted. Waiting to recover…';
    this.emitSnapshot();
  };

  private handleContextRestored = () => {
    this.webglError = null;
    this.emitSnapshot();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.isSoftwareGl) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY_TIERS[this.qualityTierIdx].dprCap));
    }
    this.renderer.setSize(w, h);
  };

  private handleBlur = () => {
    this.keysHeld.clear();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    const firstPress = !this.keysHeld.has(code);
    this.keysHeld.add(code);

    if (!firstPress) return;

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (code === 'Escape') {
      if (this.phase === 'playing') {
        this.setPhase('paused');
      } else if (this.phase === 'paused') {
        this.setPhase('playing');
      }
      return;
    }

    if (this.phase === 'playing' && code === 'KeyH') {
      this.sound.unlock();
      this.sound.playHorn();
      this.hornPulse = 0.55;
      this.spawnPopup(this.px, 3.0, this.pz, 'HONK!', '#ffe091');
    }

    if (this.phase === 'playing' && code === 'KeyM') {
      this.toggleMute();
    }

    if (code === 'KeyC' && (this.phase === 'playing' || this.phase === 'paused')) {
      this.toggleCameraMode();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.code);
  };

  private applySunPosition(azimuthDeg: number, elevationDeg: number): void {
    const az = THREE.MathUtils.degToRad(azimuthDeg);
    const el = THREE.MathUtils.degToRad(elevationDeg);
    this.sunDir.set(
      Math.cos(el) * Math.cos(az),
      Math.sin(el),
      Math.cos(el) * Math.sin(az)
    ).normalize();
    this.skyDome.setSunDirection(this.sunDir);
    this.snowSurface.setSunDirection(this.sunDir);
    this.town.setSunDirection(this.sunDir);
    this.particles.setSunDirection(this.sunDir);
    this.updateShadowFrustum();
  }

  private updateShadowFrustum(): void {
    // Texel-snap tight 1024px truck-centered shadow frustum to eliminate shadow edge shimmer
    const focusX = this.phase === 'title' ? 0 : this.px;
    const focusZ = this.phase === 'title' ? 0 : this.pz;
    const frustumWorldWidth = SHADOW_HALF_EXTENT * 2;
    const texelSize = frustumWorldWidth / SHADOW_MAP_SIZE;
    const snapX = Math.round(focusX / texelSize) * texelSize;
    const snapZ = Math.round(focusZ / texelSize) * texelSize;
    const dist = 62;
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position.set(
      snapX + this.sunDir.x * dist,
      this.sunDir.y * dist,
      snapZ + this.sunDir.z * dist
    );
    this.sunLight.target.updateMatrixWorld();
  }

  private applyQualityTier(nextIdx: number): void {
    const clamped = Math.max(0, Math.min(QUALITY_TIERS.length - 1, nextIdx));
    if (clamped === this.qualityTierIdx) return;
    this.qualityTierIdx = clamped;
    const tier = QUALITY_TIERS[clamped];
    if (!this.isSoftwareGl) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, tier.dprCap));
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.renderer.setSize(w, h);
    }
    this.sunLight.shadow.radius = tier.shadowRadius;
  }

  private updateAutoQuality(rawDt: number): void {
    if (this.isSoftwareGl || this.phase === 'paused') return;
    // Ignore tab switches, pauses, and initial shader compilation spikes
    if (rawDt > 0.1 || rawDt < 0.002) return;

    const frameMs = rawDt * 1000;
    this.avgFrameMs += (frameMs - this.avgFrameMs) * 0.08;

    if (this.tierCooldown > 0) {
      this.tierCooldown -= rawDt;
      return;
    }

    const downThreshold = this.qualityTierIdx === 2 ? 19.5 : 24.5;
    if (this.qualityTierIdx > 0 && this.avgFrameMs > downThreshold) {
      this.slowAccum += rawDt;
      this.fastAccum = 0;
      if (this.slowAccum >= 1.8) {
        this.slowAccum = 0;
        this.tierCooldown = 3.0;
        this.applyQualityTier(this.qualityTierIdx - 1);
      }
    } else if (this.qualityTierIdx < QUALITY_TIERS.length - 1 && this.avgFrameMs < 14.2) {
      this.fastAccum += rawDt;
      this.slowAccum = 0;
      if (this.fastAccum >= 5.0) {
        this.fastAccum = 0;
        this.tierCooldown = 5.0;
        this.applyQualityTier(this.qualityTierIdx + 1);
      }
    } else {
      this.slowAccum = Math.max(0, this.slowAccum - rawDt * 0.5);
      this.fastAccum = Math.max(0, this.fastAccum - rawDt * 0.5);
    }
  }

  private clearShiftProps(): void {
    while (this.propsGroup.children.length > 0) {
      this.propsGroup.remove(this.propsGroup.children[0]);
    }
    this.snowmen = [];
    this.driftPiles = [];
    this.icePatches = [];
  }

  private prepareShift(day: number): void {
    this.shiftConfig = getShiftConfig(day);
    this.timeRemaining = this.shiftConfig.duration;
    this.snowCoinsThisShift = 0;
    this.driftCoinsThisShift = 0;
    this.bonusCoinsThisShift = 0;
    this.snowmenKnockedThisShift = 0;
    this.bestComboThisShift = 1;
    this.pendingSnowCoinFrac = 0;
    this.shiftSummary = null;
    this.victoryDelayTimer = 0;
    this.clearedAlreadyTriggered = false;

    // Reset truck on the active district's wide open boulevard entry
    const activeDistrict = DISTRICTS[this.shiftConfig.districtId];
    this.px = activeDistrict.spawnX;
    this.pz = activeDistrict.spawnZ;
    this.heading = activeDistrict.spawnHeading;
    this.vx = 0;
    this.vz = 0;
    this.steerAngle = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.isDrifting = false;
    this.driftTimer = 0;
    this.driftCharge = 0;
    this.comboMultiplier = 1;
    this.pendingDriftCoins = 0;
    this.driftGraceTimer = 0;
    this.turboTimer = 0;
    this.onIce = false;
    this.popups = [];

    this.truck.applyUpgrades(this.save.upgrades);
    this.truck.root.position.set(this.px, 0, this.pz);
    this.truck.root.rotation.y = this.heading;
    this.truck.root.updateMatrixWorld(true);
    this.truck.setFlash(0);

    // Reset snow surface & wet road tire tracks for fresh snowfall
    this.snowSurface.reset(this.shiftConfig.snowThickness);
    this.roadTracks.reset();
    this.engineLoad = 0;
    this.applySunPosition(this.shiftConfig.sunAzimuthDeg, this.shiftConfig.sunElevationDeg);

    // Spawn dynamic shift props deterministically per day (~70% inside active district, ~30% roaming)
    this.clearShiftProps();
    const rng = createRng(day * 7919 + 42);

    const occupied: Array<[number, number, number]> = [
      [activeDistrict.spawnX, activeDistrict.spawnZ, 6.5],
    ];
    const isSpotClear = (x: number, z: number, minGap: number) => {
      for (const [ox, oz, og] of occupied) {
        if (Math.hypot(x - ox, z - oz) < og + minGap) return false;
      }
      return true;
    };

    // Ice patches on drivable curves & avenues
    for (let i = 0; i < this.shiftConfig.icePatchCount; i++) {
      const targetZone = i < Math.ceil(this.shiftConfig.icePatchCount * 0.7) ? this.shiftConfig.districtId : undefined;
      for (let t = 0; t < 25; t++) {
        const [x, z] = pickRoadPoint(rng, 2.0, targetZone);
        if (isSpotClear(x, z, 3.6)) {
          const r = 2.6 + rng() * 1.1;
          const ice = this.propFactory.createIcePatch(x, z, r);
          this.icePatches.push(ice);
          this.propsGroup.add(ice.mesh);
          occupied.push([x, z, r]);
          break;
        }
      }
    }

    // Golden bonus snowdrifts
    for (let i = 0; i < this.shiftConfig.driftPileCount; i++) {
      const targetZone = i < Math.ceil(this.shiftConfig.driftPileCount * 0.7) ? this.shiftConfig.districtId : undefined;
      for (let t = 0; t < 25; t++) {
        const [x, z] = pickRoadPoint(rng, 1.8, targetZone);
        if (isSpotClear(x, z, 2.4)) {
          const sc = 0.88 + rng() * 0.36;
          const pile = this.propFactory.createDriftPile(x, z, sc);
          this.driftPiles.push(pile);
          this.propsGroup.add(pile.group);
          occupied.push([x, z, 2.0]);
          break;
        }
      }
    }

    // Knockable cheerful snowmen
    for (let i = 0; i < this.shiftConfig.snowmanCount; i++) {
      const targetZone = i < Math.ceil(this.shiftConfig.snowmanCount * 0.7) ? this.shiftConfig.districtId : undefined;
      for (let t = 0; t < 25; t++) {
        const [x, z] = pickRoadPoint(rng, 1.6, targetZone);
        if (isSpotClear(x, z, 2.1)) {
          const sm = this.propFactory.createSnowman(x, z, SCARF_COLORS[i % SCARF_COLORS.length]);
          this.snowmen.push(sm);
          this.propsGroup.add(sm.group);
          occupied.push([x, z, 1.8]);
          break;
        }
      }
    }
  }

  // Public commands called from React UI
  startGame(): void {
    this.sound.unlock();
    this.prepareShift(this.save.day);
    this.setPhase('playing');
    this.sound.playHorn();
  }

  resumeGame(): void {
    if (this.phase === 'paused') {
      this.sound.unlock();
      this.setPhase('playing');
    }
  }

  togglePause(): void {
    if (this.phase === 'playing') this.setPhase('paused');
    else if (this.phase === 'paused') this.setPhase('playing');
  }

  restartShift(): void {
    this.sound.unlock();
    this.prepareShift(this.save.day);
    this.setPhase('playing');
  }

  openGarage(): void {
    this.sound.unlock();
    this.setPhase('garage');
  }

  startNextShift(): void {
    this.sound.unlock();
    this.prepareShift(this.save.day);
    this.setPhase('playing');
    this.sound.playHorn();
  }

  buyUpgrade(id: UpgradeId): boolean {
    const def = UPGRADE_CATALOG.find((u) => u.id === id);
    if (!def) return false;
    const current = this.save.upgrades[id];
    if (current >= def.maxLevel) return false;
    const cost = getUpgradeCost(id, current);
    if (this.save.coins < cost) return false;

    this.sound.unlock();
    this.save.coins -= cost;
    this.save.upgrades[id] = current + 1;
    persistSave(this.save);
    this.truck.applyUpgrades(this.save.upgrades);
    this.sound.playWrenchUpgrade();
    this.spawnBurstSparks(this.px, 1.6, this.pz, 14);
    this.emitSnapshot();
    return true;
  }

  toggleMute(): void {
    this.save.muted = !this.save.muted;
    this.sound.setMuted(this.save.muted);
    persistSave(this.save);
    this.emitSnapshot();
  }

  toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'isometric' : 'chase';
    this.save.cameraMode = this.cameraMode;
    persistSave(this.save);
    this.emitSnapshot();
  }

  resetProgress(): void {
    this.save = {
      day: 1,
      coins: 0,
      bestScore: 0,
      bestCombo: 1,
      muted: this.save.muted,
      cameraMode: this.cameraMode,
      totalClearedShifts: 0,
      upgrades: { blade: 0, engine: 0, tires: 0, turbo: 0, tips: 0, salt: 0 },
    };
    persistSave(this.save);
    this.prepareShift(1);
    this.setPhase('title');
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    if (next !== 'playing') {
      this.sound.updateContinuous(0, 0, 0, false);
    }
    this.emitSnapshot();
  }

  private spawnSnowPuff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number): void {
    this.particles.emitSnowSpray(
      x,
      y,
      z,
      vx,
      vy,
      vz,
      size * 0.52,
      size * 1.48,
      life * 1.15,
      0.82,
      0.16
    );
  }

  private spawnBurstSparks(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.sparkParticles[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_PARTICLE_MAX;
      const a = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 5.2;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(a) * spd;
      p.vy = 2.8 + Math.random() * 4.5;
      p.vz = Math.sin(a) * spd;
      p.age = 0;
      p.life = 0.45 + Math.random() * 0.35;
      p.size = 0.7 + Math.random() * 0.9;
      p.rot = Math.random() * Math.PI;
    }
  }

  private spawnPopup(wx: number, wy: number, wz: number, text: string, color: string): void {
    _v3A.set(wx, wy, wz);
    _v3A.project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const sx = (_v3A.x * 0.5 + 0.5) * w;
    const sy = (-_v3A.y * 0.5 + 0.5) * h;
    if (sx < 20 || sx > w - 20 || sy < 20 || sy > h - 20) return;

    this.popups.push({ id: this.popupNextId++, x: sx, y: sy, text, color });
    if (this.popups.length > 8) this.popups.shift();
  }

  private bankDriftCombo(triggerTurbo: boolean): void {
    if (this.pendingDriftCoins <= 0) {
      this.comboMultiplier = 1;
      this.driftCharge = 0;
      this.driftGraceTimer = 0;
      return;
    }

    const total = Math.round(this.pendingDriftCoins * this.comboMultiplier);
    this.save.coins += total;
    this.driftCoinsThisShift += total;
    if (this.comboMultiplier > this.bestComboThisShift) {
      this.bestComboThisShift = this.comboMultiplier;
    }
    if (this.comboMultiplier > this.save.bestCombo) {
      this.save.bestCombo = this.comboMultiplier;
    }
    persistSave(this.save);

    const big = this.comboMultiplier >= 3;
    this.sound.playCashBank(big);
    this.spawnPopup(
      this.px,
      3.1,
      this.pz,
      this.comboMultiplier > 1 ? `+$${total} (${this.comboMultiplier}x)` : `+$${total}`,
      big ? '#ffd166' : '#fff3d6'
    );
    if (big) {
      this.spawnBurstSparks(this.px, 1.1, this.pz, 12);
      this.shakeStrength = Math.max(this.shakeStrength, 0.22);
    }

    if (triggerTurbo && this.driftTimer > 0.35) {
      const stats = getTruckStats(this.save.upgrades);
      this.turboTimer = stats.turboDuration;
      this.sound.playTurboExit();
      // Crisp forward speed kick
      const fx = Math.sin(this.heading);
      const fz = Math.cos(this.heading);
      this.vx += fx * 4.5 * stats.turboPower;
      this.vz += fz * 4.5 * stats.turboPower;
    }

    this.pendingDriftCoins = 0;
    this.comboMultiplier = 1;
    this.driftCharge = 0;
    this.driftTimer = 0;
    this.driftGraceTimer = 0;
    this.emitSnapshot();
  }

  private completeShift(clearedPct: number): void {
    if (this.clearedAlreadyTriggered) return;
    this.clearedAlreadyTriggered = true;

    if (this.pendingDriftCoins > 0) {
      this.bankDriftCombo(false);
    }

    const baseBonus = 120 + this.shiftConfig.day * 45;
    const timeBonus = Math.round(Math.max(0, this.timeRemaining) * 3.2);
    const totalEarned = this.snowCoinsThisShift + this.driftCoinsThisShift + this.bonusCoinsThisShift + baseBonus + timeBonus;

    this.save.coins += baseBonus + timeBonus;
    this.save.totalClearedShifts += 1;
    const isNewBest = totalEarned > this.save.bestScore;
    if (isNewBest) this.save.bestScore = totalEarned;

    const completedDay = this.shiftConfig.day;
    this.save.day = completedDay + 1;
    persistSave(this.save);

    this.shiftSummary = {
      day: completedDay,
      districtName: this.shiftConfig.districtName,
      clearedPct: Math.round(clearedPct * 10) / 10,
      cityClearedPct: Math.round(this.snowSurface.getClearedPct() * 10) / 10,
      targetPct: this.shiftConfig.targetPct,
      timeRemaining: Math.max(0, Math.round(this.timeRemaining)),
      snowCoins: this.snowCoinsThisShift,
      driftCoins: this.driftCoinsThisShift,
      bonusCoins: this.bonusCoinsThisShift,
      timeBonusCoins: baseBonus + timeBonus,
      totalEarned,
      snowmenKnocked: this.snowmenKnockedThisShift,
      bestComboThisShift: this.bestComboThisShift,
      isNewBest,
    };

    this.sound.playVictoryFanfare();
    this.spawnBurstSparks(this.px, 2.2, this.pz, 28);
    this.setPhase('shiftComplete');
  }

  private failShift(clearedPct: number): void {
    if (this.pendingDriftCoins > 0) {
      this.bankDriftCombo(false);
    }
    const totalEarned = this.snowCoinsThisShift + this.driftCoinsThisShift + this.bonusCoinsThisShift;
    this.shiftSummary = {
      day: this.shiftConfig.day,
      districtName: this.shiftConfig.districtName,
      clearedPct: Math.round(clearedPct * 10) / 10,
      cityClearedPct: Math.round(this.snowSurface.getClearedPct() * 10) / 10,
      targetPct: this.shiftConfig.targetPct,
      timeRemaining: 0,
      snowCoins: this.snowCoinsThisShift,
      driftCoins: this.driftCoinsThisShift,
      bonusCoins: this.bonusCoinsThisShift,
      timeBonusCoins: 0,
      totalEarned,
      snowmenKnocked: this.snowmenKnockedThisShift,
      bestComboThisShift: this.bestComboThisShift,
      isNewBest: false,
    };
    this.sound.playShiftFail();
    this.setPhase('shiftFailed');
  }

  private updatePhysics(dt: number): void {
    const stats = getTruckStats(this.save.upgrades);

    // Input axes
    const forwardInput =
      (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? 1 : 0) -
      (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') ? 1 : 0);
    const turnInput =
      (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? 1 : 0) -
      (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0);
    const wantDrift = this.keysHeld.has('Space');

    // Forward & right vectors (heading 0 faces +Z)
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const rx = Math.cos(this.heading);
    const rz = -Math.sin(this.heading);

    let forwardSpeed = this.vx * fx + this.vz * fz;
    let lateralSpeed = this.vx * rx + this.vz * rz;

    // Check ice patch under truck
    this.onIce = false;
    for (let i = 0; i < this.icePatches.length; i++) {
      const ice = this.icePatches[i];
      if (Math.hypot(this.px - ice.x, this.pz - ice.z) < ice.r + 0.5) {
        this.onIce = true;
        break;
      }
    }

    // Turbo decay
    const turboBoost = this.turboTimer > 0 ? 1 + 0.28 * stats.turboPower : 1;
    if (this.turboTimer > 0) this.turboTimer = Math.max(0, this.turboTimer - dt);

    // Acceleration / reverse
    const maxSpd = stats.maxSpeed * turboBoost;
    if (forwardInput > 0) {
      forwardSpeed += stats.accel * turboBoost * dt;
    } else if (forwardInput < 0) {
      forwardSpeed -= stats.accel * 0.78 * dt;
    } else {
      // Natural coasting snow drag
      const drag = Math.exp(-2.8 * dt);
      forwardSpeed *= drag;
    }
    forwardSpeed = THREE.MathUtils.clamp(forwardSpeed, -maxSpd * 0.52, maxSpd);

    // Arcade Steering (forgiving responsiveness even at low speeds)
    const speedFactor = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / 4.2, 0, 1);
    const reverseSign = forwardSpeed < -0.5 ? -1 : 1;
    const driftTurnMult = wantDrift ? 1.38 : this.onIce ? 1.18 : 1.0;
    const headingDelta = turnInput * stats.turnRate * driftTurnMult * speedFactor * reverseSign * dt;
    this.heading += headingDelta;

    // Recompute basis after yaw
    const nfx = Math.sin(this.heading);
    const nfz = Math.cos(this.heading);
    const nrx = Math.cos(this.heading);
    const nrz = -Math.sin(this.heading);

    // Forgiving Arcade Drift Physics: lower lateral grip while Space held or on ice
    const activeSlip = wantDrift || this.onIce;
    const grip = activeSlip ? (this.onIce ? 1.15 : 1.75) : stats.driftGrip * 3.1;
    lateralSpeed *= Math.exp(-grip * dt);

    // Extra tail kick when initiating a turn with Space
    if (wantDrift && Math.abs(turnInput) > 0.1 && Math.abs(forwardSpeed) > 4.5) {
      lateralSpeed -= turnInput * 3.4 * dt;
    }

    // Recompose world velocity
    this.vx = nfx * forwardSpeed + nrx * lateralSpeed;
    this.vz = nfz * forwardSpeed + nrz * lateralSpeed;

    // Advance position
    this.px += this.vx * dt;
    this.pz += this.vz * dt;

    // Resolve collisions against city blocks, parked cars, roundabouts, streetlamps & outer snowbank rim
    let hitWall = false;
    let impactSpeed = 0;

    // Outer winter metro snowbank perimeter (220m × 220m playable grid)
    const rimLimit = 104.0;
    if (this.px < -rimLimit) {
      this.px = -rimLimit;
      if (this.vx < 0) impactSpeed = Math.max(impactSpeed, Math.abs(this.vx));
      this.vx *= -0.25;
      hitWall = true;
    } else if (this.px > rimLimit) {
      this.px = rimLimit;
      if (this.vx > 0) impactSpeed = Math.max(impactSpeed, Math.abs(this.vx));
      this.vx *= -0.25;
      hitWall = true;
    }
    if (this.pz < -rimLimit) {
      this.pz = -rimLimit;
      if (this.vz < 0) impactSpeed = Math.max(impactSpeed, Math.abs(this.vz));
      this.vz *= -0.25;
      hitWall = true;
    } else if (this.pz > rimLimit - 0.2) {
      this.pz = rimLimit - 0.2;
      if (this.vz > 0) impactSpeed = Math.max(impactSpeed, Math.abs(this.vz));
      this.vz *= -0.25;
      hitWall = true;
    }

    // O(1) spatial hash query for nearby solid buildings, vehicles, islands & street furniture
    this.colliderGrid.queryNearby(this.px, this.pz, this.nearbyRects, this.nearbyCircles);

    // Circle colliders (roundabout islands, streetlamps, traffic lights, hydrants, pines)
    for (let i = 0; i < this.nearbyCircles.length; i++) {
      const col = this.nearbyCircles[i];
      const dx = this.px - col.x;
      const dz = this.pz - col.z;
      const dist = Math.hypot(dx, dz);
      const minD = col.r + TRUCK_RADIUS;
      if (dist < minD && dist > 0.001) {
        const nx = dx / dist;
        const nz = dz / dist;
        this.px = col.x + nx * minD;
        this.pz = col.z + nz * minD;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          impactSpeed = Math.max(impactSpeed, -vn);
          this.vx -= 1.25 * vn * nx;
          this.vz -= 1.25 * vn * nz;
          hitWall = true;
        }
      }
    }

    // Rect colliders (apartments, brick storefronts, depot garage, bus stops, parked cars)
    for (let i = 0; i < this.nearbyRects.length; i++) {
      const rc = this.nearbyRects[i];
      const closestX = THREE.MathUtils.clamp(this.px, rc.x - rc.hw, rc.x + rc.hw);
      const closestZ = THREE.MathUtils.clamp(this.pz, rc.z - rc.hd, rc.z + rc.hd);
      const dx = this.px - closestX;
      const dz = this.pz - closestZ;
      const dist = Math.hypot(dx, dz);
      if (dist < TRUCK_RADIUS) {
        let nx = 0;
        let nz = 0;
        if (dist > 0.001) {
          nx = dx / dist;
          nz = dz / dist;
          this.px = closestX + nx * TRUCK_RADIUS;
          this.pz = closestZ + nz * TRUCK_RADIUS;
        } else {
          nz = -1;
          this.pz = rc.z - rc.hd - TRUCK_RADIUS;
        }
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          impactSpeed = Math.max(impactSpeed, -vn);
          this.vx -= 1.2 * vn * nx;
          this.vz -= 1.2 * vn * nz;
          hitWall = true;
        }
      }
    }

    if (hitWall && impactSpeed > 4.2) {
      this.sound.playBump(Math.min(1, impactSpeed / 14));
      this.shakeStrength = Math.max(this.shakeStrength, Math.min(0.4, impactSpeed * 0.025));
      this.flashTimer = 0.14;
      // Heavy slam cuts combo softly only if hit really hard
      if (impactSpeed > 10.5 && this.pendingDriftCoins > 0) {
        this.pendingDriftCoins = 0;
        this.comboMultiplier = 1;
        this.driftCharge = 0;
        this.driftGraceTimer = 0;
        this.spawnPopup(this.px, 2.8, this.pz, 'Bonk!', '#ff9b85');
      }
    }

    // Visual steering, wheel spin (matched to 0.5m tire radius), brake lights & chassis roll/pitch
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, turnInput * 0.52, 12, dt);
    this.wheelSpin += (forwardSpeed / 0.5) * dt;
    const isBraking = forwardInput < 0 || (wantDrift && Math.abs(forwardSpeed) > 1.2);
    this.truck.setBraking(isBraking);
    this.truck.updateDetails(dt, Math.hypot(this.vx, this.vz), stats.saltRadius > 0);
    const targetRoll = THREE.MathUtils.clamp(-lateralSpeed * 0.032 - turnInput * speedFactor * 0.08, -0.2, 0.2);
    const targetPitch = THREE.MathUtils.clamp(-forwardInput * 0.045, -0.08, 0.08);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 9, dt);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 9, dt);
    this.engineLoad = THREE.MathUtils.clamp(
      (forwardInput > 0 ? 0.65 : 0) + (this.turboTimer > 0 ? 0.35 : 0) + Math.min(0.45, Math.abs(forwardSpeed) / Math.max(1, stats.maxSpeed) * 0.45),
      0,
      1
    );

    // Sync truck world transform immediately so blade discharge, wheel contacts & exhaust tips match this exact frame
    this.truck.root.position.set(this.px, 0, this.pz);
    this.truck.root.rotation.y = this.heading;
    this.truck.body.rotation.z = this.bodyRoll;
    this.truck.body.rotation.x = this.bodyPitch;
    this.truck.frontWheelPivots.forEach((p) => (p.rotation.y = this.steerAngle));
    this.truck.wheels.forEach((w) => (w.rotation.x = this.wheelSpin));
    this.truck.root.updateMatrixWorld(true);

    // Clear snow directly under the front angled plow blade!
    const bladeDist = this.truck.bladeWorldCenterOffset;
    const bx = this.px + nfx * bladeDist;
    const bz = this.pz + nfz * bladeDist;
    // Blade axis rotated slightly (+0.12 rad) to match visual angle
    const bladeAngle = this.heading + 0.12;
    const bax = Math.cos(bladeAngle);
    const baz = -Math.sin(bladeAngle);

    const cleared = this.snowSurface.clearBladeSegment(
      bx,
      bz,
      bax,
      baz,
      stats.bladeWidth * 0.5,
      0.85,
      0.95,
      true
    );

    let extraSaltCleared = 0;
    if (stats.saltRadius > 0) {
      this.saltTimer += dt;
      if (this.saltTimer >= 0.06) {
        this.saltTimer = 0;
        extraSaltCleared = this.snowSurface.clearCircle(
          this.px - nfx * 1.65,
          this.pz - nfz * 1.65,
          stats.saltRadius * 0.55,
          0.6
        );
      }
    }

    const totalClearedStep = cleared + extraSaltCleared;
    const spd = Math.hypot(this.vx, this.vz);

    if (totalClearedStep > 0.04) {
      // Award snow-clearing coins scaled by Tip Jar upgrade + 35% active zone bonus
      const inActiveZone = isPointInDistrict(bx, bz, this.shiftConfig.districtId);
      const zoneBonusMult = inActiveZone ? 1.35 : 1.0;
      this.pendingSnowCoinFrac += totalClearedStep * 0.65 * stats.coinMultiplier * zoneBonusMult;
      if (this.pendingSnowCoinFrac >= 1) {
        const gain = Math.floor(this.pendingSnowCoinFrac);
        this.pendingSnowCoinFrac -= gain;
        this.save.coins += gain;
        this.snowCoinsThisShift += gain;
      }

      // Lush billowing snow spray & translucent mist shooting off the curved discharge side of the blade
      // Scaled proportionally to truck speed and local snow depth along the blade!
      const speedNormSpray = Math.min(1.4, spd / Math.max(1, stats.maxSpeed));
      const depthSample = Math.max(
        this.snowSurface.sampleDepthAt(bx + bax * (stats.bladeWidth * 0.25), bz + baz * (stats.bladeWidth * 0.25)),
        Math.min(1.4, totalClearedStep * 0.42)
      );
      if (forwardSpeed > -0.8 && (totalClearedStep > 0.06 || depthSample > 0.08)) {
        const tier = QUALITY_TIERS[this.qualityTierIdx];
        const intensity = Math.min(1.5, Math.max(0.2, speedNormSpray * 0.85 + Math.min(1.1, depthSample) * 0.55));
        const baseCount = intensity * (2.2 + totalClearedStep * 0.35) * tier.sprayScale;
        const puffCount = Math.min(6, Math.max(1, Math.ceil(baseCount)));
        const sizeBoost = 1 + (1 - tier.sprayScale) * 0.32; // slightly wider soft puffs keep plumes lush at lower counts
        this.truck.bladeDischargeAnchor.getWorldPosition(_v3B);

        for (let i = 0; i < puffCount; i++) {
          // Spread origins slightly along the trailing curved wing face
          const inwardOff = Math.random() * stats.bladeWidth * 0.32;
          const sx = _v3B.x - bax * inwardOff + (Math.random() - 0.5) * 0.16;
          const sz = _v3B.z - baz * inwardOff + (Math.random() - 0.5) * 0.16;
          const outVel = (3.4 + spd * 0.38 + Math.random() * 2.8) * (0.72 + Math.min(0.65, depthSample * 0.45));
          const upVel = (2.2 + spd * 0.22 + Math.random() * 2.2) * (0.68 + Math.min(0.55, depthSample * 0.4));
          const fwdCarry = 0.24 + Math.random() * 0.16;

          this.particles.emitSnowSpray(
            sx,
            0.34 + Math.random() * 0.34,
            sz,
            bax * outVel + nfx * forwardSpeed * fwdCarry + (Math.random() - 0.5) * 1.1,
            upVel,
            baz * outVel + nfz * forwardSpeed * fwdCarry + (Math.random() - 0.5) * 1.1,
            (0.42 + intensity * 0.22) * sizeBoost,
            (1.55 + intensity * 0.94) * sizeBoost,
            0.5 + Math.random() * 0.34 + intensity * 0.12,
            0.7 + Math.min(0.22, depthSample * 0.15),
            0.16 + Math.random() * 0.1
          );
        }

        // Translucent high-loft powder mist ribbon trailing above the denser snow plume
        if (spd > 2.4 && Math.random() < Math.min(0.82, (0.3 + intensity * 0.32) * tier.sprayScale)) {
          const outMist = 4.2 + spd * 0.42 + Math.random() * 2.4;
          this.particles.emitSnowMist(
            _v3B.x,
            0.55 + Math.random() * 0.35,
            _v3B.z,
            bax * outMist + nfx * forwardSpeed * 0.18,
            2.9 + spd * 0.2 + Math.random() * 1.8,
            baz * outMist + nfz * forwardSpeed * 0.18,
            0.92 + intensity * 0.36,
            2.65 + intensity * 1.3,
            0.66 + Math.random() * 0.3,
            0.26 + Math.min(0.16, intensity * 0.08)
          );
        }
      }
    }

    // Drift combo evaluation!
    const slipSpeed = Math.abs(lateralSpeed);
    const driftingNow = spd > 4.6 && (slipSpeed > 2.35 || (wantDrift && Math.abs(turnInput) > 0.1));
    this.isDrifting = driftingNow;

    if (driftingNow) {
      this.driftTimer += dt;
      this.driftGraceTimer = stats.graceDuration;
      const chargeRate = (0.34 + (this.onIce ? 0.28 : 0) + Math.min(0.28, slipSpeed * 0.04));
      this.driftCharge += chargeRate * dt;
      this.pendingDriftCoins += (9 + slipSpeed * 1.65) * stats.coinMultiplier * dt;

      if (this.driftCharge >= 1) {
        this.driftCharge -= 1;
        if (this.comboMultiplier < 5) {
          this.comboMultiplier += 1;
          this.sound.playComboStep(this.comboMultiplier);
          this.spawnPopup(this.px, 2.9, this.pz, `${this.comboMultiplier}x Drift!`, '#ffd166');
          this.spawnBurstSparks(this.px, 0.85, this.pz, 8);
        } else {
          this.pendingDriftCoins += 18 * stats.coinMultiplier;
          this.sound.playComboStep(5);
        }
      }

      // Sparks from rear wheels during high combos
      if (Math.random() < (this.comboMultiplier >= 2 ? 0.65 : 0.32)) {
        const side = Math.random() > 0.5 ? 0.9 : -0.9;
        this.spawnBurstSparks(
          this.px - nfx * 1.05 + nrx * side,
          0.25,
          this.pz - nfz * 1.05 + nrz * side,
          1
        );
      }
    } else if (this.driftGraceTimer > 0) {
      this.driftGraceTimer -= dt;
      if (this.driftGraceTimer <= 0 && this.pendingDriftCoins > 0) {
        this.bankDriftCombo(true);
      }
    }

    // Dual-surface tire tracks:
    // - Dark fading rubber tracks / drift skids across cleared wet asphalt & cobblestone
    // - Recessed cool-shaded tread ruts pressed into shallow/medium unplowed snow
    const speedNormTrack = Math.min(1, spd / Math.max(1, stats.maxSpeed));
    this.trackTimer += dt;
    const stampSnowNow = spd > 1.4 && this.trackTimer >= 0.036;
    if (stampSnowNow) this.trackTimer = 0;

    for (let wi = 0; wi < this.truck.wheelContactAnchors.length; wi++) {
      this.truck.wheelContactAnchors[wi].getWorldPosition(_v3C);
      const wx = _v3C.x;
      const wz = _v3C.z;
      const snowD = this.snowSurface.sampleDepthAt(wx, wz);
      const onClearedRoad = snowD < 0.14;

      this.roadTracks.stampWheel(wi, wx, wz, onClearedRoad, driftingNow, isBraking, speedNormTrack);

      if (!onClearedRoad && stampSnowNow) {
        this.snowSurface.stampTireTrack(wx, wz, driftingNow ? 0.44 : 0.3);
        if (driftingNow && wi >= 2 && Math.random() < 0.55) {
          this.particles.emitSnowSpray(
            wx,
            0.22,
            wz,
            -this.vx * 0.18 + (Math.random() - 0.5) * 2.4,
            1.2 + Math.random() * 1.4,
            -this.vz * 0.18 + (Math.random() - 0.5) * 2.4,
            0.28,
            0.92,
            0.38 + Math.random() * 0.2,
            0.52,
            0.12
          );
        }
      }
    }

    // Check Knockable Snowmen
    for (let i = 0; i < this.snowmen.length; i++) {
      const sm = this.snowmen[i];
      if (!sm.knocked) {
        const dist = Math.hypot(this.px + nfx * 1.15 - sm.x, this.pz + nfz * 1.15 - sm.z);
        if (dist < 1.5 + stats.bladeWidth * 0.25) {
          sm.knocked = true;
          sm.vx = this.vx * 1.1 + (sm.x - this.px) * 3.5;
          sm.vz = this.vz * 1.1 + (sm.z - this.pz) * 3.5;
          sm.vy = 6.5 + Math.random() * 2.5;
          sm.rotVx = (Math.random() - 0.5) * 9;
          sm.rotVz = (Math.random() - 0.5) * 9;
          this.snowmenKnockedThisShift += 1;
          const tip = Math.round(25 * stats.coinMultiplier);
          this.save.coins += tip;
          this.bonusCoinsThisShift += tip;
          this.hitstopTimer = 0.038;
          this.shakeStrength = Math.max(this.shakeStrength, 0.26);
          this.sound.playSnowmanKnock();
          this.spawnPopup(sm.x, 2.5, sm.z, `+$${tip} Snowman!`, '#ffe091');
          for (let k = 0; k < 10; k++) {
            this.spawnSnowPuff(
              sm.x,
              1.1,
              sm.z,
              (Math.random() - 0.5) * 7,
              2.5 + Math.random() * 4.5,
              (Math.random() - 0.5) * 7,
              0.7 + Math.random() * 0.7,
              0.6 + Math.random() * 0.35
            );
          }
        }
      } else if (sm.life < 2.2) {
        sm.life += dt;
        sm.vy -= 18 * dt;
        sm.group.position.x += sm.vx * dt;
        sm.group.position.y += sm.vy * dt;
        sm.group.position.z += sm.vz * dt;
        sm.group.rotation.x += sm.rotVx * dt;
        sm.group.rotation.z += sm.rotVz * dt;
        if (sm.group.position.y < 0.05) {
          sm.group.position.y = 0.05;
          sm.vy *= -0.35;
          sm.vx *= 0.72;
          sm.vz *= 0.72;
        }
        if (sm.life > 1.7) {
          sm.group.scale.setScalar(Math.max(0.01, 1 - (sm.life - 1.7) / 0.5));
        }
      }
    }

    // Check Golden Bonus Snowdrifts
    for (let i = 0; i < this.driftPiles.length; i++) {
      const dp = this.driftPiles[i];
      if (dp.collected) continue;
      dp.sparkle.rotation.y += dt * 2.4;
      dp.sparkle.position.y = 1.25 + Math.sin(this.elapsedClock * 3.5 + i) * 0.16;

      const dist = Math.hypot(bx - dp.x, bz - dp.z);
      if (dist < stats.bladeWidth * 0.52 + 0.95) {
        dp.collected = true;
        dp.group.visible = false;
        this.snowSurface.clearCircle(dp.x, dp.z, 3.0, 1.0);
        const reward = Math.round(45 * stats.coinMultiplier);
        this.save.coins += reward;
        this.bonusCoinsThisShift += reward;
        this.sound.playCashBank(true);
        this.spawnBurstSparks(dp.x, 1.0, dp.z, 14);
        this.spawnPopup(dp.x, 2.5, dp.z, `+$${reward} Drift!`, '#ffd166');
        for (let k = 0; k < 12; k++) {
          this.spawnSnowPuff(
            dp.x,
            0.6,
            dp.z,
            (Math.random() - 0.5) * 6.5,
            2.8 + Math.random() * 4.2,
            (Math.random() - 0.5) * 6.5,
            0.9 + Math.random() * 0.8,
            0.6 + Math.random() * 0.35
          );
        }
      }
    }

    // Update continuous audio synthesis
    const speedNorm = Math.min(1, spd / stats.maxSpeed);
    const plowAudio = Math.min(1, totalClearedStep * 2.2);
    const driftAudio = driftingNow ? Math.min(1, slipSpeed / 7.5) : 0;
    this.sound.updateContinuous(speedNorm, plowAudio, driftAudio, true);

    // Turbo exhaust flames synced to boost timer
    this.truck.exhaustFlames.forEach((f) => {
      f.visible = this.turboTimer > 0;
      if (f.visible) f.scale.y = 0.75 + Math.random() * 0.65;
    });

    // Shift timer & active district completion check (full metro remains open to roam)
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    const clearedPct = this.snowSurface.getDistrictClearedPct(this.shiftConfig.districtId);

    if (clearedPct >= this.shiftConfig.targetPct && !this.clearedAlreadyTriggered) {
      this.victoryDelayTimer += dt;
      if (this.victoryDelayTimer >= 0.35) {
        this.completeShift(clearedPct);
      }
    } else if (this.timeRemaining <= 0) {
      if (clearedPct >= this.shiftConfig.targetPct) {
        this.completeShift(clearedPct);
      } else {
        this.failShift(clearedPct);
      }
    }
  }

  private updateParticles(dt: number): void {
    const tier = QUALITY_TIERS[this.qualityTierIdx];

    // 1. Twin vertical stack diesel exhaust smoke puffs (gentle wisps at idle, thick dark plumes on throttle/boost)
    const activeLoad = this.phase === 'playing' ? this.engineLoad : 0.06;
    const isTurbo = this.phase === 'playing' && this.turboTimer > 0;
    const baseExhaust = isTurbo ? 0.044 : THREE.MathUtils.lerp(0.28, 0.068, activeLoad);
    const exhaustInterval = baseExhaust / Math.max(0.65, tier.sprayScale);
    this.exhaustTimer += dt;
    if (this.exhaustTimer >= exhaustInterval) {
      this.exhaustTimer = 0;
      for (let i = 0; i < this.truck.exhaustTips.length; i++) {
        this.truck.exhaustTips[i].getWorldPosition(_v3A);
        this.particles.emitExhaustPuff(
          _v3A.x,
          _v3A.y,
          _v3A.z,
          this.phase === 'playing' ? this.vx : 0,
          this.phase === 'playing' ? this.vz : 0,
          activeLoad,
          isTurbo
        );
      }
    }

    // 2. Golden drift & bonus burst sparks (compacted live instance count, zero upload when idle)
    let activeSparks = 0;
    for (let i = 0; i < SPARK_PARTICLE_MAX; i++) {
      const p = this.sparkParticles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const sc = p.size * (1 - p.age / p.life);
      _v3A.set(p.x, Math.max(0.08, p.y), p.z);
      _quat.setFromAxisAngle(_upAxis, p.age * 8 + p.rot);
      _scaleVec.setScalar(sc);
      _mat4.compose(_v3A, _quat, _scaleVec);
      this.sparkInstanced.setMatrixAt(activeSparks++, _mat4);
    }
    this.sparkInstanced.count = activeSparks;
    if (activeSparks > 0 || this.lastSparkCount > 0) {
      this.sparkInstanced.instanceMatrix.needsUpdate = true;
    }
    this.lastSparkCount = activeSparks;

    // 3. Soft billowing snow spray, mist, diesel/chimney smoke & gently drifting golden-hour snowflakes
    const focusX = this.phase === 'title' ? 0 : this.px;
    const focusZ = this.phase === 'title' ? 0 : this.pz;
    this.particles.update(
      dt,
      this.shiftConfig.snowfallRate,
      this.town.chimneyPositions,
      focusX,
      focusZ,
      tier.flakeBudget,
      tier.chimneyCullDist
    );
  }

  private isPointBlockedByChalet(x: number, y: number, z: number): boolean {
    if (y > 28) return false;
    const pad = 1.2;
    this.colliderGrid.queryNearby(x, z, this.nearbyRects, this.nearbyCircles);
    for (let i = 0; i < this.nearbyRects.length; i++) {
      const rc = this.nearbyRects[i];
      if (rc.kind === 'car' || rc.kind === 'busStop') continue;
      if (
        x > rc.x - rc.hw - pad &&
        x < rc.x + rc.hw + pad &&
        z > rc.z - rc.hd - pad &&
        z < rc.z + rc.hd + pad &&
        y < rc.height + 3.2
      ) {
        return true;
      }
    }
    return false;
  }

  private updateCamera(dt: number): void {
    const stepDt = Math.min(dt, 0.033);
    const spd = Math.hypot(this.vx, this.vz);
    const stats = getTruckStats(this.save.upgrades);
    const speedNorm = Math.min(1, spd / Math.max(1, stats.maxSpeed));

    let targetFov = 52;
    let targetRoll = 0;
    let stiffnessPos = 44;
    let dampingPos = 12.2;
    let stiffnessLook = 86;
    let dampingLook = 17.5;

    if (this.phase === 'title') {
      // Sweeping low-to-mid golden-hour orbit framing the glowing sun, mountain peaks & long shadows
      const a = this.elapsedClock * 0.13 + 0.85;
      _v3B.set(Math.cos(a) * 44, 15.5, Math.sin(a) * 44);
      _v3C.set(-2.0, 2.6, 0);
      targetFov = 41;
      stiffnessPos = 14;
      dampingPos = 7.4;
      stiffnessLook = 18;
      dampingLook = 8.4;
    } else if (this.phase === 'garage') {
      // Hero 3/4 showcase close-up of the upgraded truck outside the Alpine Garage bay
      const orbit = Math.sin(this.elapsedClock * 0.36) * 0.24;
      const a = this.heading + 0.62 + orbit;
      _v3B.set(this.px + Math.sin(a) * 9.8, 4.3, this.pz + Math.cos(a) * 9.8);
      _v3C.set(this.px, 1.35, this.pz);
      targetFov = 42;
      stiffnessPos = 24;
      dampingPos = 9.8;
      stiffnessLook = 32;
      dampingLook = 11.2;
    } else if (this.phase === 'shiftComplete') {
      const a = this.elapsedClock * 0.28;
      _v3B.set(this.px + Math.cos(a) * 24, 13.5, this.pz + Math.sin(a) * 24);
      _v3C.set(this.px, 1.5, this.pz);
      targetFov = 44;
      stiffnessPos = 16;
      dampingPos = 7.8;
    } else if (this.cameraMode === 'chase') {
      // Dynamic Third-Person Spring Chase Camera behind and slightly above the truck
      const fx = Math.sin(this.heading);
      const fz = Math.cos(this.heading);
      const lx = Math.cos(this.heading); // driver left vector
      const lz = -Math.sin(this.heading);

      const lateralVel = this.vx * lx + this.vz * lz;
      const turboExtra = this.turboTimer > 0 ? 1.55 : 0;

      // Elastic distance lag & dynamic FOV widening during acceleration and turbo drift exits
      const backDist = 10.6 + speedNorm * 1.45 + turboExtra;
      const height = 5.15 + speedNorm * 0.45;
      // Lateral swing reveals the drifting truck's full angled cab & golden sparks
      const driftSwing = THREE.MathUtils.clamp(-lateralVel * 0.26, -2.4, 2.4);

      _v3B.set(
        this.px - fx * backDist + lx * driftSwing,
        height,
        this.pz - fz * backDist + lz * driftSwing
      );
      _v3C.set(
        this.px + fx * (3.6 + speedNorm * 1.1) - lx * driftSwing * 0.22,
        1.65,
        this.pz + fz * (3.6 + speedNorm * 1.1) - lz * driftSwing * 0.22
      );

      // Gentle chalet roof clearance pull-in so walls never block sightline to the truck
      let blocked = false;
      for (const t of [0.38, 0.65, 0.9]) {
        const sx = THREE.MathUtils.lerp(_v3C.x, _v3B.x, t);
        const sy = THREE.MathUtils.lerp(_v3C.y, _v3B.y, t);
        const sz = THREE.MathUtils.lerp(_v3C.z, _v3B.z, t);
        if (this.isPointBlockedByChalet(sx, sy, sz)) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        _v3B.x = THREE.MathUtils.lerp(_v3C.x, _v3B.x, 0.64);
        _v3B.z = THREE.MathUtils.lerp(_v3C.z, _v3B.z, 0.64);
        _v3B.y += 3.2;
      }

      // Dynamic FOV widening & subtle turn banking roll
      targetFov = 52 + speedNorm * 7.2 + (this.turboTimer > 0 ? 5.8 : 0);
      targetRoll = THREE.MathUtils.clamp(lateralVel * 0.0055, -0.042, 0.042);

      stiffnessPos = 42;
      dampingPos = 11.4;
      stiffnessLook = 92;
      dampingLook = 17.8;
    } else {
      // Classic elevated isometric tactical overview toggled via C key
      const lookAheadX = THREE.MathUtils.clamp(this.vx * 0.34, -5.5, 5.5);
      const lookAheadZ = THREE.MathUtils.clamp(this.vz * 0.34, -5.5, 5.5);
      _v3B.set(this.px + 25.5 + lookAheadX * 0.55, 29.5, this.pz + 25.5 + lookAheadZ * 0.55);
      _v3C.set(this.px + lookAheadX * 0.5, 0.75, this.pz + lookAheadZ * 0.5);
      targetFov = 31;
      targetRoll = 0;
      stiffnessPos = 38;
      dampingPos = 12.6;
      stiffnessLook = 62;
      dampingLook = 15.8;
    }

    // Second-order spring-damper integration for camera position
    const ax = (_v3B.x - this.camPos.x) * stiffnessPos - this.camVel.x * dampingPos;
    const ay = (_v3B.y - this.camPos.y) * stiffnessPos - this.camVel.y * dampingPos;
    const az = (_v3B.z - this.camPos.z) * stiffnessPos - this.camVel.z * dampingPos;
    this.camVel.x += ax * stepDt;
    this.camVel.y += ay * stepDt;
    this.camVel.z += az * stepDt;
    this.camPos.x += this.camVel.x * stepDt;
    this.camPos.y = Math.max(1.8, this.camPos.y + this.camVel.y * stepDt);
    this.camPos.z += this.camVel.z * stepDt;

    // Second-order spring-damper integration for look-at target
    const lax = (_v3C.x - this.camLook.x) * stiffnessLook - this.camLookVel.x * dampingLook;
    const lay = (_v3C.y - this.camLook.y) * stiffnessLook - this.camLookVel.y * dampingLook;
    const laz = (_v3C.z - this.camLook.z) * stiffnessLook - this.camLookVel.z * dampingLook;
    this.camLookVel.x += lax * stepDt;
    this.camLookVel.y += lay * stepDt;
    this.camLookVel.z += laz * stepDt;
    this.camLook.x += this.camLookVel.x * stepDt;
    this.camLook.y += this.camLookVel.y * stepDt;
    this.camLook.z += this.camLookVel.z * stepDt;

    // Keep FOV and horizon roll silky smooth
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6.2, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    this.camRoll = THREE.MathUtils.damp(this.camRoll, targetRoll, 7.0, dt);

    // Keep sky dome centered on camera so horizon never shifts unnaturally
    this.skyDome.mesh.position.set(this.camPos.x, 0, this.camPos.z);

    // Decaying camera shake
    let sx = 0;
    let sy = 0;
    if (this.shakeStrength > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeStrength * 1.4;
      sy = (Math.random() - 0.5) * this.shakeStrength * 1.1;
      this.shakeStrength *= Math.exp(-9.5 * dt);
    } else {
      this.shakeStrength = 0;
    }

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
    if (Math.abs(this.camRoll) > 0.0005) {
      this.camera.rotateZ(this.camRoll);
    }

    // Update texel-snapped golden-hour shadow frustum each frame
    this.updateShadowFrustum();
  }

  renderMinimap(ctx: CanvasRenderingContext2D, size: number): void {
    this.snowSurface.drawMinimapRoads(ctx, size);

    const worldToMap = (wx: number, wz: number): [number, number] => [
      ((wx + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * size,
      ((wz + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * size,
    ];

    // Subtle quadrant divider lines
    ctx.strokeStyle = 'rgba(244, 214, 168, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();

    // Dashed warm highlight frame around the active shift district
    const d = DISTRICTS[this.shiftConfig.districtId];
    const [dx0, dz0] = worldToMap(d.minX, d.minZ);
    const [dx1, dz1] = worldToMap(d.maxX, d.maxZ);
    ctx.save();
    ctx.fillStyle = 'rgba(240, 168, 60, 0.08)';
    ctx.fillRect(dx0 + 1, dz0 + 1, dx1 - dx0 - 2, dz1 - dz0 - 2);
    ctx.strokeStyle = '#f0a83c';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(dx0 + 1, dz0 + 1, dx1 - dx0 - 2, dz1 - dz0 - 2);
    ctx.restore();

    // Uncollected golden drift piles as tiny beacon dots
    ctx.fillStyle = '#ffd166';
    for (let i = 0; i < this.driftPiles.length; i++) {
      const dp = this.driftPiles[i];
      if (dp.collected) continue;
      const [gx, gz] = worldToMap(dp.x, dp.z);
      ctx.fillRect(gx - 1.5, gz - 1.5, 3, 3);
    }

    // Crisp orange-red player arrow (heading 0 faces +Z, which is down on top-down canvas)
    const [mx, my] = worldToMap(this.px, this.pz);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-this.heading);
    ctx.fillStyle = '#e4572e';
    ctx.strokeStyle = '#fffaf1';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 6.2);
    ctx.lineTo(-4.4, -4.6);
    ctx.lineTo(0, -2.4);
    ctx.lineTo(4.4, -4.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private emitSnapshot(): void {
    const spd = Math.hypot(this.vx, this.vz);
    this.onSnapshot({
      phase: this.phase,
      cameraMode: this.cameraMode,
      day: this.shiftConfig.day,
      districtId: this.shiftConfig.districtId,
      districtName: this.shiftConfig.districtName,
      coins: this.save.coins,
      clearedPct: this.snowSurface.getDistrictClearedPct(this.shiftConfig.districtId),
      cityClearedPct: this.snowSurface.getClearedPct(),
      targetPct: this.shiftConfig.targetPct,
      timeRemaining: this.timeRemaining,
      shiftDuration: this.shiftConfig.duration,
      speedKmh: Math.round(spd * 3.6),
      isDrifting: this.isDrifting,
      driftCharge: this.driftCharge,
      comboMultiplier: this.comboMultiplier,
      pendingDriftCoins: Math.round(this.pendingDriftCoins),
      driftGracePct:
        this.driftGraceTimer > 0
          ? Math.min(1, this.driftGraceTimer / getTruckStats(this.save.upgrades).graceDuration)
          : 0,
      turboActive: this.turboTimer > 0,
      onIce: this.onIce,
      muted: this.save.muted,
      upgrades: { ...this.save.upgrades },
      bestScore: this.save.bestScore,
      bestCombo: this.save.bestCombo,
      shiftScore: this.snowCoinsThisShift + this.driftCoinsThisShift + this.bonusCoinsThisShift,
      snowmenKnocked: this.snowmenKnockedThisShift,
      shiftSummary: this.shiftSummary,
      popups: [...this.popups],
      webglError: this.webglError,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.phase !== 'paused') {
      this.elapsedClock += dt;

      // Amber roof beacon spins lively during play & faster on horn!
      this.truck.beaconSpinner.rotation.y += dt * (this.hornPulse > 0 ? 18 : 6.5);
      if (this.hornPulse > 0) this.hornPulse = Math.max(0, this.hornPulse - dt);

      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
        this.truck.setFlash(this.flashTimer / 0.14);
      } else {
        this.truck.setFlash(0);
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else if (this.phase === 'playing') {
        this.updatePhysics(dt);
      } else {
        // Gentle sparkle & salt-spreader idle animation on title / garage screens
        this.truck.setBraking(false);
        this.truck.updateDetails(dt, 0, this.save.upgrades.salt > 0);
        for (let i = 0; i < this.driftPiles.length; i++) {
          const dp = this.driftPiles[i];
          if (!dp.collected) {
            dp.sparkle.rotation.y += dt * 1.8;
            dp.sparkle.position.y = 1.25 + Math.sin(this.elapsedClock * 3 + i) * 0.14;
          }
        }
      }

      this.updateAutoQuality(rawDt);
      const uploadInterval = QUALITY_TIERS[this.qualityTierIdx].uploadInterval;
      this.snowSurface.flush(dt, false, uploadInterval);
      this.roadTracks.update(dt, uploadInterval);
      this.updateParticles(dt);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);

    // Emit throttled HUD snapshots (~15Hz) + purge expired popups cleanly
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.065) {
      this.hudEmitTimer = 0;
      if (this.phase === 'playing' || this.popups.length > 0) {
        this.emitSnapshot();
        if (this.popups.length > 0) {
          this.popups = [];
        }
      }
    }

    this.scheduleNextTick();
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.sound.dispose();
    this.skyDome.dispose();
    this.snowSurface.dispose();
    this.roadTracks.dispose();
    this.particles.dispose();
    this.town.dispose();
    this.truck.dispose();
    this.propFactory.dispose();
    this.textures.dispose();

    this.sparkInstanced.geometry.dispose();
    (this.sparkInstanced.material as THREE.Material).dispose();

    this.renderer.dispose();
    if (canvas.parentNode === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
