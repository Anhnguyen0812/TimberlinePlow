import * as THREE from 'three';
import { SNOW_WORLD_SIZE, TOWN_HALF_SIZE } from './townLayout';

// Pre-allocated scratch helpers (zero GC inside animation loops)
const _tempColor = new THREE.Color();

// ---------------------------------------------------------------------------
// 1. Procedural Soft Sprite Textures (100% Canvas, Zero External Assets)
// ---------------------------------------------------------------------------

function createCloudPuffTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Overlapping soft multi-lobe cloud puffs so plumes feel organic & billowing
  const lobes: Array<[number, number, number, number]> = [
    [0.5, 0.52, 0.34, 0.56],
    [0.36, 0.48, 0.24, 0.42],
    [0.64, 0.5, 0.25, 0.44],
    [0.44, 0.37, 0.23, 0.48],
    [0.58, 0.38, 0.22, 0.46],
    [0.48, 0.62, 0.24, 0.32],
    [0.31, 0.58, 0.17, 0.26],
    [0.68, 0.59, 0.17, 0.26],
  ];

  for (const [lx, ly, lr, alpha] of lobes) {
    const cx = lx * size;
    const cy = ly * size;
    const r = lr * size;
    const grad = ctx.createRadialGradient(cx, cy - r * 0.18, r * 0.06, cx, cy, r);
    // Warm sunlit top crown fading gently into softer cooler underside
    const topL = ly < 0.46 ? 255 : 244;
    const botL = ly > 0.56 ? 210 : 226;
    grad.addColorStop(0, `rgba(${topL}, ${topL}, ${Math.min(255, topL + 2)}, ${alpha})`);
    grad.addColorStop(0.55, `rgba(${botL + 10}, ${botL + 12}, ${botL + 18}, ${alpha * 0.55})`);
    grad.addColorStop(1, `rgba(${botL}, ${botL + 4}, ${botL + 12}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createMistTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.32, 'rgba(246, 250, 255, 0.42)');
  grad.addColorStop(0.68, 'rgba(225, 236, 250, 0.12)');
  grad.addColorStop(1, 'rgba(215, 228, 245, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSnowflakeTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // Soft translucent outer glow halo
  const halo = ctx.createRadialGradient(half, half, 0, half, half, half * 0.92);
  halo.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
  halo.addColorStop(0.28, 'rgba(255, 252, 245, 0.65)');
  halo.addColorStop(0.62, 'rgba(232, 242, 255, 0.22)');
  halo.addColorStop(1, 'rgba(220, 236, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.92, 0, Math.PI * 2);
  ctx.fill();

  // Delicate feathered 6-point crystal star inside the soft glow
  ctx.save();
  ctx.translate(half, half);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.lineWidth = size * 0.032;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -size * 0.36);
    ctx.stroke();

    ctx.lineWidth = size * 0.018;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.2);
    ctx.lineTo(-size * 0.09, -size * 0.28);
    ctx.moveTo(0, -size * 0.2);
    ctx.lineTo(size * 0.09, -size * 0.28);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// 2. Dynamic Fading Wet Road Tire Tracks & Skid Marks Layer
// ---------------------------------------------------------------------------

interface WheelHistory {
  x: number;
  z: number;
  valid: boolean;
}

export class RoadTrackLayer {
  readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly size = 1024;
  private readonly prevWheels: WheelHistory[] = [
    { x: 0, z: 0, valid: false },
    { x: 0, z: 0, valid: false },
    { x: 0, z: 0, valid: false },
    { x: 0, z: 0, valid: false },
  ];
  private dirty = false;
  private uploadTimer = 0;
  private fadeTimer = 0;
  private hasInk = false;

  constructor(maxAnisotropy: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.size;
    this.canvas.height = this.size;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.clearRect(0, 0, this.size, this.size);

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.anisotropy = maxAnisotropy;

    const geo = new THREE.PlaneGeometry(SNOW_WORLD_SIZE, SNOW_WORLD_SIZE, 1, 1);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    // Sits cleanly between the wet road (y=0.0) and dynamic snow layer (y=0.036)
    // so cleared road exposes fading dark tracks while snow covers them naturally!
    this.mesh.position.y = 0.018;
    this.mesh.renderOrder = 1;
  }

  private worldToPx(wx: number, wz: number): [number, number] {
    const px = ((wx + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * this.size;
    const py = ((wz + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * this.size;
    return [px, py];
  }

  stampWheel(
    wheelIdx: number,
    wx: number,
    wz: number,
    onClearedRoad: boolean,
    drifting: boolean,
    braking: boolean,
    speedNorm: number
  ): void {
    const prev = this.prevWheels[wheelIdx];
    if (!onClearedRoad || speedNorm < 0.04) {
      prev.valid = false;
      return;
    }

    const [cx, cy] = this.worldToPx(wx, wz);
    if (cx < 0 || cx >= this.size || cy < 0 || cy >= this.size) {
      prev.valid = false;
      return;
    }

    if (!prev.valid) {
      prev.x = wx;
      prev.z = wz;
      prev.valid = true;
      return;
    }

    const jump = Math.hypot(wx - prev.x, wz - prev.z);
    if (jump < 0.05) return;
    if (jump > 2.8) {
      prev.x = wx;
      prev.z = wz;
      return;
    }

    const [px, py] = this.worldToPx(prev.x, prev.z);
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const heavy = drifting || braking;
    const alpha = drifting ? 0.56 : braking ? 0.44 : 0.24 + speedNorm * 0.08;
    // Heavy truck winter tire width scaled cleanly for the 220m city map (1024px canvas)
    const widthPx = drifting ? 3.8 : braking ? 3.2 : 2.4;

    // Soft outer damp sheen edge
    ctx.strokeStyle = heavy ? `rgba(12, 14, 18, ${alpha * 0.48})` : `rgba(18, 22, 28, ${alpha * 0.42})`;
    ctx.lineWidth = widthPx + 1.4;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(cx, cy);
    ctx.stroke();

    // Rich dark rubber track / skid streak core
    ctx.strokeStyle = heavy ? `rgba(6, 7, 10, ${alpha})` : `rgba(14, 16, 20, ${alpha * 0.85})`;
    ctx.lineWidth = widthPx;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(cx, cy);
    ctx.stroke();

    ctx.restore();

    prev.x = wx;
    prev.z = wz;
    this.dirty = true;
    this.hasInk = true;
  }

  breakAll(): void {
    for (let i = 0; i < this.prevWheels.length; i++) {
      this.prevWheels[i].valid = false;
    }
  }

  reset(): void {
    this.ctx.clearRect(0, 0, this.size, this.size);
    this.breakAll();
    this.texture.needsUpdate = true;
    this.dirty = false;
    this.hasInk = false;
    this.fadeTimer = 0;
  }

  update(dt: number, minUploadInterval = 0.036): void {
    // Gradually fade older wet tire tracks so glistening pavement recovers over time (~12-16s)
    if (this.hasInk) {
      this.fadeTimer += dt;
      if (this.fadeTimer >= 0.16) {
        this.fadeTimer = 0;
        const ctx = this.ctx;
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.028)';
        ctx.fillRect(0, 0, this.size, this.size);
        ctx.restore();
        this.dirty = true;
      }
    }

    if (!this.dirty) return;
    this.uploadTimer += dt;
    if (this.uploadTimer < minUploadInterval) return;
    this.uploadTimer = 0;
    this.texture.needsUpdate = true;
    this.dirty = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

// ---------------------------------------------------------------------------
// 3. Instanced Camera-Facing Soft Billboard Renderer (Zero GC, No PointSize Cap)
// ---------------------------------------------------------------------------

class BillboardPool {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly count: number;

  private readonly posAttr: THREE.InstancedBufferAttribute;
  private readonly paramAttr: THREE.InstancedBufferAttribute; // scale, rot, alpha, rim
  private readonly colorAttr: THREE.InstancedBufferAttribute;

  readonly posArr: Float32Array;
  readonly paramArr: Float32Array;
  readonly colorArr: Float32Array;
  private lastActiveCount = -1;

  constructor(
    count: number,
    texture: THREE.Texture,
    fogColor: THREE.Color,
    fogDensity: number,
    sunDir: THREE.Vector3,
    renderOrder: number,
    blending: THREE.Blending = THREE.NormalBlending
  ) {
    this.count = count;

    const baseGeo = new THREE.PlaneGeometry(1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;
    instGeo.attributes.uv = baseGeo.attributes.uv;
    instGeo.instanceCount = 0;
    baseGeo.dispose();

    this.posArr = new Float32Array(count * 3);
    this.paramArr = new Float32Array(count * 4);
    this.colorArr = new Float32Array(count * 3);

    this.posAttr = new THREE.InstancedBufferAttribute(this.posArr, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.paramAttr = new THREE.InstancedBufferAttribute(this.paramArr, 4);
    this.paramAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.InstancedBufferAttribute(this.colorArr, 3);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);

    instGeo.setAttribute('aPos', this.posAttr);
    instGeo.setAttribute('aParams', this.paramAttr);
    instGeo.setAttribute('aColor', this.colorAttr);
    this.geometry = instGeo;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uSunDir: { value: sunDir.clone().normalize() },
        uFogColor: { value: fogColor.clone() },
        uFogDensity: { value: fogDensity },
      },
      vertexShader: `
        attribute vec3 aPos;
        attribute vec4 aParams;
        attribute vec3 aColor;
        varying vec2 vUv;
        varying float vAlpha;
        varying vec3 vColor;
        varying float vRim;
        varying float vDist;

        void main() {
          vUv = uv;
          vAlpha = aParams.z;
          vColor = aColor;
          vRim = aParams.w;

          float sc = aParams.x;
          float rot = aParams.y;
          float cs = cos(rot);
          float sn = sin(rot);
          vec2 rPos = vec2(
            position.x * cs - position.y * sn,
            position.x * sn + position.y * cs
          ) * sc;

          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = aPos + camRight * rPos.x + camUp * rPos.y;
          vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
          vDist = -mvPos.z;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec2 vUv;
        varying float vAlpha;
        varying vec3 vColor;
        varying float vRim;
        varying float vDist;

        void main() {
          if (vAlpha <= 0.004) discard;
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vAlpha;
          if (a <= 0.005) discard;
          vec3 lit = vColor * tex.rgb + vec3(1.0, 0.90, 0.72) * (vRim * (0.25 + 0.75 * vUv.y));
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist);
          vec3 finalCol = mix(lit, uFogColor, clamp(fogFactor, 0.0, 0.88));
          gl_FragColor = vec4(finalCol, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
  }

  setSunDirection(dir: THREE.Vector3): void {
    this.material.uniforms.uSunDir.value.copy(dir).normalize();
  }

  upload(activeCount: number): void {
    this.geometry.instanceCount = activeCount;
    if (activeCount === 0 && this.lastActiveCount === 0) return;
    this.lastActiveCount = activeCount;
    if (activeCount === 0) return;
    this.posAttr.needsUpdate = true;
    this.paramAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

// ---------------------------------------------------------------------------
// 4. Unified Particle Effects System
//    - Billowing snow spray plumes & translucent mist off the curved plow wing
//    - Diesel exhaust smoke puffs from dual chrome stack tips + chimney smoke
//    - Soft sunlit ambient snowflakes drifting on a gentle village breeze
// ---------------------------------------------------------------------------

interface SoftParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  gravity: number;
  age: number;
  life: number;
  startSize: number;
  endSize: number;
  rot: number;
  rotSpeed: number;
  opacity: number;
  r: number;
  g: number;
  b: number;
  rim: number;
}

const SNOW_SPRAY_MAX = 200;
const SNOW_MIST_MAX = 90;
const SMOKE_MAX = 96;
const SNOWFLAKE_MAX = 260;

function makeEmptyParticle(): SoftParticle {
  return {
    active: false,
    x: 0,
    y: -50,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    drag: 2.0,
    gravity: 0,
    age: 0,
    life: 1,
    startSize: 0.4,
    endSize: 1.0,
    rot: 0,
    rotSpeed: 0,
    opacity: 0,
    r: 1,
    g: 1,
    b: 1,
    rim: 0,
  };
}

export class AlpineParticleSystem {
  readonly group = new THREE.Group();

  private readonly cloudTex: THREE.CanvasTexture;
  private readonly mistTex: THREE.CanvasTexture;
  private readonly flakeTex: THREE.CanvasTexture;

  private readonly sprayPool: BillboardPool;
  private readonly sprayData: SoftParticle[] = [];
  private sprayCursor = 0;

  private readonly mistPool: BillboardPool;
  private readonly mistData: SoftParticle[] = [];
  private mistCursor = 0;

  private readonly smokePool: BillboardPool;
  private readonly smokeData: SoftParticle[] = [];
  private smokeCursor = 0;
  private chimneyTimer = 0;

  private readonly flakePool: BillboardPool;
  private readonly flakePos: Float32Array;
  private readonly flakeSpeed: Float32Array;
  private readonly flakePhase: Float32Array;
  private readonly flakeSize: Float32Array;
  private readonly flakeRot: Float32Array;
  private readonly flakeSpin: Float32Array;
  private readonly flakeShimmer: Float32Array;

  private clock = 0;
  private windX = 0.72;
  private windZ = -0.34;

  constructor(fogColor: THREE.Color, fogDensity: number, sunDir: THREE.Vector3) {
    this.cloudTex = createCloudPuffTexture(128);
    this.mistTex = createMistTexture(128);
    this.flakeTex = createSnowflakeTexture(128);

    this.sprayPool = new BillboardPool(SNOW_SPRAY_MAX, this.cloudTex, fogColor, fogDensity, sunDir, 4);
    this.mistPool = new BillboardPool(SNOW_MIST_MAX, this.mistTex, fogColor, fogDensity, sunDir, 4);
    this.smokePool = new BillboardPool(SMOKE_MAX, this.cloudTex, fogColor, fogDensity, sunDir, 3);
    this.flakePool = new BillboardPool(SNOWFLAKE_MAX, this.flakeTex, fogColor, fogDensity * 0.72, sunDir, 5);

    for (let i = 0; i < SNOW_SPRAY_MAX; i++) this.sprayData.push(makeEmptyParticle());
    for (let i = 0; i < SNOW_MIST_MAX; i++) this.mistData.push(makeEmptyParticle());
    for (let i = 0; i < SMOKE_MAX; i++) this.smokeData.push(makeEmptyParticle());

    this.flakePos = new Float32Array(SNOWFLAKE_MAX * 3);
    this.flakeSpeed = new Float32Array(SNOWFLAKE_MAX);
    this.flakePhase = new Float32Array(SNOWFLAKE_MAX);
    this.flakeSize = new Float32Array(SNOWFLAKE_MAX);
    this.flakeRot = new Float32Array(SNOWFLAKE_MAX);
    this.flakeSpin = new Float32Array(SNOWFLAKE_MAX);
    this.flakeShimmer = new Float32Array(SNOWFLAKE_MAX);

    for (let i = 0; i < SNOWFLAKE_MAX; i++) {
      this.flakePos[i * 3] = (Math.random() - 0.5) * 58;
      this.flakePos[i * 3 + 1] = Math.random() * 22;
      this.flakePos[i * 3 + 2] = (Math.random() - 0.5) * 58;
      this.flakeSpeed[i] = 1.05 + Math.random() * 1.45;
      this.flakePhase[i] = Math.random() * Math.PI * 2;
      this.flakeSize[i] = 0.17 + Math.random() * 0.25;
      this.flakeRot[i] = Math.random() * Math.PI * 2;
      this.flakeSpin[i] = (Math.random() - 0.5) * 1.4;
      this.flakeShimmer[i] = 0.45 + Math.random() * 0.55;
    }

    this.group.add(this.smokePool.mesh, this.sprayPool.mesh, this.mistPool.mesh, this.flakePool.mesh);
  }

  setSunDirection(dir: THREE.Vector3): void {
    this.sprayPool.setSunDirection(dir);
    this.mistPool.setSunDirection(dir);
    this.smokePool.setSunDirection(dir);
    this.flakePool.setSunDirection(dir);
  }

  emitSnowSpray(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    startSize: number,
    endSize: number,
    life: number,
    opacity = 0.86,
    rim = 0.16
  ): void {
    const p = this.sprayData[this.sprayCursor];
    this.sprayCursor = (this.sprayCursor + 1) % SNOW_SPRAY_MAX;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.drag = 2.0 + Math.random() * 0.7;
    p.gravity = 7.4 + Math.random() * 2.2;
    p.age = 0;
    p.life = life;
    p.startSize = startSize;
    p.endSize = endSize;
    p.rot = Math.random() * Math.PI * 2;
    p.rotSpeed = (Math.random() - 0.5) * 2.4;
    p.opacity = opacity;
    // Cool-tinted snow core that picks up warm golden sun scatter on top edge
    const cool = Math.random() * 0.08;
    p.r = 0.90 - cool * 0.5;
    p.g = 0.93 - cool * 0.25;
    p.b = 0.98;
    p.rim = rim;
  }

  emitSnowMist(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    startSize: number,
    endSize: number,
    life: number,
    opacity = 0.34
  ): void {
    const p = this.mistData[this.mistCursor];
    this.mistCursor = (this.mistCursor + 1) % SNOW_MIST_MAX;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.drag = 2.9;
    p.gravity = 2.2;
    p.age = 0;
    p.life = life;
    p.startSize = startSize;
    p.endSize = endSize;
    p.rot = Math.random() * Math.PI * 2;
    p.rotSpeed = (Math.random() - 0.5) * 1.1;
    p.opacity = opacity;
    p.r = 0.94;
    p.g = 0.96;
    p.b = 1.0;
    p.rim = 0.24;
  }

  emitExhaustPuff(
    x: number,
    y: number,
    z: number,
    truckVx: number,
    truckVz: number,
    loadNorm: number,
    isTurbo: boolean
  ): void {
    const p = this.smokeData[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % SMOKE_MAX;
    p.active = true;
    p.x = x + (Math.random() - 0.5) * 0.08;
    p.y = y;
    p.z = z + (Math.random() - 0.5) * 0.08;
    // Slight slipstream kick opposite truck velocity plus upward diesel burst
    p.vx = truckVx * 0.22 + (Math.random() - 0.5) * 0.55;
    p.vy = 1.65 + loadNorm * 1.85 + Math.random() * 0.65 + (isTurbo ? 1.1 : 0);
    p.vz = truckVz * 0.22 + (Math.random() - 0.5) * 0.55;
    p.drag = 1.85;
    p.gravity = -0.75; // buoyant warm exhaust rises smoothly
    p.age = 0;
    p.life = 1.05 + loadNorm * 0.75 + Math.random() * 0.45;
    p.startSize = 0.28 + loadNorm * 0.14;
    p.endSize = 1.35 + loadNorm * 0.95;
    p.rot = Math.random() * Math.PI * 2;
    p.rotSpeed = (Math.random() - 0.5) * 1.8;
    p.opacity = 0.24 + loadNorm * 0.26 + (isTurbo ? 0.1 : 0);

    // Rich warm diesel charcoal under heavy throttle -> lighter blue-grey wisps at idle
    if (isTurbo) {
      _tempColor.set('#5a4b42');
      p.rim = 0.18;
    } else if (loadNorm > 0.55) {
      _tempColor.set('#4c5056');
      p.rim = 0.05;
    } else {
      _tempColor.set('#7b828c');
      p.rim = 0.04;
    }
    p.r = _tempColor.r;
    p.g = _tempColor.g;
    p.b = _tempColor.b;
  }

  emitChimneyPuff(x: number, y: number, z: number): void {
    const p = this.smokeData[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % SMOKE_MAX;
    p.active = true;
    p.x = x;
    p.y = y + 0.12;
    p.z = z;
    p.vx = this.windX * 0.65 + (Math.random() - 0.5) * 0.25;
    p.vy = 1.15 + Math.random() * 0.4;
    p.vz = this.windZ * 0.65 + (Math.random() - 0.5) * 0.25;
    p.drag = 0.55;
    p.gravity = -0.18;
    p.age = 0;
    p.life = 3.6 + Math.random() * 1.6;
    p.startSize = 0.52;
    p.endSize = 2.65;
    p.rot = Math.random() * Math.PI * 2;
    p.rotSpeed = (Math.random() - 0.5) * 0.65;
    p.opacity = 0.28;
    p.r = 0.93;
    p.g = 0.89;
    p.b = 0.85;
    p.rim = 0.08;
  }

  private stepPool(data: SoftParticle[], pool: BillboardPool, dt: number, windFactor: number): void {
    const pos = pool.posArr;
    const prm = pool.paramArr;
    const col = pool.colorArr;
    let activeCount = 0;

    for (let i = 0; i < data.length; i++) {
      const p = data[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }

      const damp = Math.exp(-p.drag * dt);
      p.vx = p.vx * damp + this.windX * windFactor * dt;
      p.vz = p.vz * damp + this.windZ * windFactor * dt;
      p.vy -= p.gravity * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.14 && p.gravity > 0) {
        p.y = 0.14;
        p.vy = Math.abs(p.vy) * 0.12;
        p.vx *= 0.82;
        p.vz *= 0.82;
      }
      p.rot += p.rotSpeed * dt;

      const t = p.age / p.life;
      const easeOut = 1 - (1 - t) * (1 - t);
      const size = p.startSize + (p.endSize - p.startSize) * easeOut;

      // Smooth billow fade-in and gentle dissolve-out
      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = 1 - Math.pow(t, 1.55);
      const alpha = p.opacity * fadeIn * fadeOut;
      if (alpha <= 0.005) continue;

      // Pack live instances tightly into [0..activeCount) so dead particles incur zero GPU cost
      const pi3 = activeCount * 3;
      const pi4 = activeCount * 4;
      pos[pi3] = p.x;
      pos[pi3 + 1] = p.y;
      pos[pi3 + 2] = p.z;

      prm[pi4] = size;
      prm[pi4 + 1] = p.rot;
      prm[pi4 + 2] = alpha;
      prm[pi4 + 3] = p.rim * (1 - t * 0.65);

      col[pi3] = p.r;
      col[pi3 + 1] = p.g;
      col[pi3 + 2] = p.b;
      activeCount++;
    }

    pool.upload(activeCount);
  }

  update(
    dt: number,
    snowfallRate: number,
    chimneys: Array<{ x: number; y: number; z: number }>,
    focusX: number,
    focusZ: number,
    flakeBudget = SNOWFLAKE_MAX,
    chimneyCullDist = 46
  ): void {
    this.clock += dt;

    // Gentle shifting Alpine village breeze
    this.windX = 0.75 + Math.sin(this.clock * 0.28) * 0.55;
    this.windZ = -0.35 + Math.cos(this.clock * 0.22) * 0.38;

    // Cozy chalet chimney woodsmoke (skip distant off-camera chimneys)
    this.chimneyTimer += dt;
    if (this.chimneyTimer >= 0.26 && chimneys.length > 0) {
      this.chimneyTimer = 0;
      const ch = chimneys[Math.floor(Math.random() * chimneys.length)];
      if (Math.hypot(ch.x - focusX, ch.z - focusZ) <= chimneyCullDist) {
        this.emitChimneyPuff(ch.x, ch.y, ch.z);
      }
    }

    this.stepPool(this.sprayData, this.sprayPool, dt, 0.35);
    this.stepPool(this.mistData, this.mistPool, dt, 0.85);
    this.stepPool(this.smokeData, this.smokePool, dt, 0.58);

    // Ambient sunlit falling snowflakes concentrated inside visible camera volume
    const activeFlakes = Math.max(0, Math.min(SNOWFLAKE_MAX, flakeBudget));
    const fPos = this.flakePool.posArr;
    const fPrm = this.flakePool.paramArr;
    const fCol = this.flakePool.colorArr;
    const halfSpan = 29;
    const span = halfSpan * 2;

    for (let i = 0; i < activeFlakes; i++) {
      const i3 = i * 3;
      const i4 = i * 4;
      const ph = this.flakePhase[i];

      this.flakePos[i3 + 1] -= this.flakeSpeed[i] * snowfallRate * dt;
      this.flakePos[i3] += (this.windX * 0.9 + Math.sin(this.clock * 0.95 + ph) * 0.55) * dt;
      this.flakePos[i3 + 2] += (this.windZ * 0.9 + Math.cos(this.clock * 0.78 + ph) * 0.45) * dt;
      this.flakeRot[i] += this.flakeSpin[i] * dt;

      // Wrap horizontally inside the tighter village focus box so chase & iso views stay lush
      if (this.flakePos[i3] - focusX < -halfSpan) this.flakePos[i3] += span;
      else if (this.flakePos[i3] - focusX > halfSpan) this.flakePos[i3] -= span;
      if (this.flakePos[i3 + 2] - focusZ < -halfSpan) this.flakePos[i3 + 2] += span;
      else if (this.flakePos[i3 + 2] - focusZ > halfSpan) this.flakePos[i3 + 2] -= span;

      if (this.flakePos[i3 + 1] < 0.25) {
        this.flakePos[i3 + 1] = 20 + Math.random() * 4;
        this.flakePos[i3] = focusX + (Math.random() - 0.5) * span;
        this.flakePos[i3 + 2] = focusZ + (Math.random() - 0.5) * span;
      }

      // Soft ground & upper-sky alpha fade so flakes never pop abruptly
      const y = this.flakePos[i3 + 1];
      const yFade = Math.min(1, (y - 0.25) / 1.8) * Math.min(1, (24 - y) / 3.8);
      const glint = 0.55 + 0.45 * Math.sin(this.clock * 1.9 + ph * 2.1);

      fPos[i3] = this.flakePos[i3];
      fPos[i3 + 1] = y;
      fPos[i3 + 2] = this.flakePos[i3 + 2];

      fPrm[i4] = this.flakeSize[i];
      fPrm[i4 + 1] = this.flakeRot[i];
      fPrm[i4 + 2] = (0.44 + 0.36 * this.flakeShimmer[i]) * Math.max(0, yFade);
      fPrm[i4 + 3] = 0.14 * glint;

      // Soft pearl-white base with delicate warm golden-hour tint variation
      const warm = glint * 0.12;
      fCol[i3] = 0.96 + warm * 0.04;
      fCol[i3 + 1] = 0.97 + warm * 0.01;
      fCol[i3 + 2] = 1.0 - warm * 0.1;
    }

    this.flakePool.upload(activeFlakes);
  }

  dispose(): void {
    this.sprayPool.dispose();
    this.mistPool.dispose();
    this.smokePool.dispose();
    this.flakePool.dispose();
    this.cloudTex.dispose();
    this.mistTex.dispose();
    this.flakeTex.dispose();
  }
}
