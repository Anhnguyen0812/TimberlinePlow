import * as THREE from 'three';
import { getDistrictAt, getRoadSDF, SNOW_WORLD_SIZE, TOWN_HALF_SIZE } from './townLayout';
import { DistrictId } from './types';

const GRID_RES = 256; // Crisp ~0.86m logical snow clearing cells across 220m city
const TEX_RES = 1024; // Crisp visual snow overlay resolution
const DISTRICT_INDEX: Record<DistrictId, number> = { nw: 0, ne: 1, sw: 2, se: 3 };

export interface SnowShaderUniforms {
  uSunDir: { value: THREE.Vector3 };
  uMicroNormal: { value: THREE.Texture };
}

/**
 * Attaches packed-snow micro-normal relief, subtle sunlit diamond glints,
 * soft cool-warm subsurface scattering, and optional crisp metallic icy edge
 * rim highlights onto any MeshPhysicalMaterial while preserving real-time
 * PCFSoftShadowMap, RoomEnvironment IBL, and horizon FogExp2.
 */
export function enhanceSnowMaterial(
  mat: THREE.MeshPhysicalMaterial,
  microNormalTex: THREE.Texture,
  sunDirInit: THREE.Vector3,
  withPlowEdgeRim: boolean,
  microTileScale: number
): SnowShaderUniforms {
  const uniforms: SnowShaderUniforms = {
    uSunDir: { value: sunDirInit.clone().normalize() },
    uMicroNormal: { value: microNormalTex },
  };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uMicroNormal = uniforms.uMicroNormal;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSnowWorldPos;
        varying vec3 vSnowWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vSnowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vSnowWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform sampler2D uMicroNormal;
        varying vec3 vSnowWorldPos;
        varying vec3 vSnowWorldNormal;

        float snowHash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float snowEdgeMask = 0.0;
        ${
          withPlowEdgeRim
            ? `
          // Crisp compacted icy transition band right along freshly plowed edges
          snowEdgeMask = smoothstep(0.05, 0.30, diffuseColor.a) * (1.0 - smoothstep(0.36, 0.86, diffuseColor.a));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.86, 0.96), snowEdgeMask * 0.58);
        `
            : ''
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.14, snowEdgeMask * 0.88);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.58, snowEdgeMask * 0.82);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 mUvA = vSnowWorldPos.xz * ${microTileScale.toFixed(4)};
        vec2 mUvB = vSnowWorldPos.xz * ${(microTileScale * 2.13).toFixed(4)} + vec2(0.37, 0.71);
        vec3 mnA = texture2D(uMicroNormal, mUvA).xyz * 2.0 - 1.0;
        vec3 mnB = texture2D(uMicroNormal, mUvB).xyz * 2.0 - 1.0;
        vec3 microPerturb = normalize(vec3((mnA.x + mnB.x * 0.5) * 0.24, (mnA.y + mnB.y * 0.5) * 0.24, 1.0));
        normal = normalize(normal + vec3(microPerturb.x, microPerturb.y, 0.0) * (1.0 - snowEdgeMask * 0.45));`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        vec3 sViewDir = normalize(cameraPosition - vSnowWorldPos);
        vec3 sSunDir = normalize(uSunDir);
        vec3 sWorldN = normalize(vSnowWorldNormal);

        // 1. Subtle warm/cool subsurface scattering across sunlit packed snow
        float backScatter = pow(clamp(dot(sViewDir, -sSunDir), 0.0, 1.0), 2.8);
        float wrapSun = clamp((dot(sWorldN, sSunDir) + 0.55) / 1.55, 0.0, 1.0);
        vec3 warmSSS = vec3(1.0, 0.83, 0.64) * (backScatter * 0.16 + wrapSun * 0.055);
        vec3 coolBounce = vec3(0.56, 0.73, 0.96) * (1.0 - wrapSun) * 0.095;
        outgoingLight += (warmSSS + coolBounce) * diffuseColor.a;

        // 2. Subtle sunlit crystal micro-glints dancing organically as camera moves
        vec2 sparkCell = floor(vSnowWorldPos.xz * 7.8);
        float cellRand = snowHash21(sparkCell);
        float cellActive = step(0.84, cellRand);
        vec3 cellOffset = normalize(vec3(
          snowHash21(sparkCell + 1.3) - 0.5,
          1.4 + snowHash21(sparkCell + 5.7) * 0.7,
          snowHash21(sparkCell + 9.1) - 0.5
        ));
        vec3 halfV = normalize(sSunDir + sViewDir);
        float specGlint = pow(max(dot(cellOffset, halfV), 0.0), 42.0) * cellActive;
        float sunFacing = smoothstep(-0.05, 0.35, dot(sWorldN, sSunDir));
        outgoingLight += vec3(1.0, 0.96, 0.86) * specGlint * sunFacing * 0.78 * diffuseColor.a;

        // 3. Crisp cool-metallic rim glint tracing freshly plowed icy edge banks
        ${
          withPlowEdgeRim
            ? `
          float edgeFresnel = pow(1.0 - max(dot(sWorldN, sViewDir), 0.0), 2.4);
          float edgeSunSpec = pow(max(dot(sWorldN, halfV), 0.0), 24.0);
          vec3 iceRimCol = mix(vec3(0.76, 0.90, 1.0), vec3(1.0, 0.92, 0.76), edgeSunSpec);
          outgoingLight += iceRimCol * snowEdgeMask * (0.28 + edgeFresnel * 0.35 + edgeSunSpec * 0.42);
        `
            : ''
        }

        #include <opaque_fragment>`
      );
  };
  mat.customProgramCacheKey = () => `snow-pbr-${withPlowEdgeRim ? 'edge' : 'terrain'}`;
  return uniforms;
}

/**
 * Dynamic sparkling snow blanket layered smoothly over wet asphalt & cobblestone roads.
 * Carving snow lowers depth in the logical grid, exposes high-gloss wet road beneath,
 * raises subtle berms alongside the blade, and gleams along icy carved transition rims.
 */
export class SnowSurface {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshPhysicalMaterial;
  readonly texture: THREE.CanvasTexture;
  readonly bumpTexture: THREE.CanvasTexture;
  private readonly shaderUniforms: SnowShaderUniforms;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly bumpCanvas: HTMLCanvasElement;
  private readonly bumpCtx: CanvasRenderingContext2D;

  private readonly roadMask: Uint8Array;
  private readonly districtMask: Uint8Array;
  private readonly depth: Float32Array;
  private readonly initialDepth: Float32Array;
  private readonly imgData: ImageData;
  private readonly bumpData: ImageData;
  private remainingSum = 0;
  private initialSum = 0;
  private readonly districtRemaining = new Float64Array(4);
  private readonly districtInitial = new Float64Array(4);
  private dirty = false;
  private uploadTimer = 0;

  private readonly snowNoise: Float32Array;
  private minimapImg: ImageData | null = null;
  private minimapSize = 0;

  constructor(maxAnisotropy: number, microNormalTex: THREE.Texture, sunDirInit: THREE.Vector3) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = TEX_RES;
    this.canvas.height = TEX_RES;
    this.ctx = this.canvas.getContext('2d')!;
    this.imgData = this.ctx.createImageData(TEX_RES, TEX_RES);

    this.bumpCanvas = document.createElement('canvas');
    this.bumpCanvas.width = TEX_RES;
    this.bumpCanvas.height = TEX_RES;
    this.bumpCtx = this.bumpCanvas.getContext('2d')!;
    this.bumpData = this.bumpCtx.createImageData(TEX_RES, TEX_RES);

    this.roadMask = new Uint8Array(GRID_RES * GRID_RES);
    this.districtMask = new Uint8Array(GRID_RES * GRID_RES);
    this.depth = new Float32Array(GRID_RES * GRID_RES);
    this.initialDepth = new Float32Array(GRID_RES * GRID_RES);
    this.snowNoise = new Float32Array(TEX_RES * TEX_RES);

    for (let gz = 0; gz < GRID_RES; gz++) {
      const wz = ((gz + 0.5) / GRID_RES) * SNOW_WORLD_SIZE - TOWN_HALF_SIZE;
      for (let gx = 0; gx < GRID_RES; gx++) {
        const wx = ((gx + 0.5) / GRID_RES) * SNOW_WORLD_SIZE - TOWN_HALF_SIZE;
        const idx = gz * GRID_RES + gx;
        this.roadMask[idx] = getRoadSDF(wx, wz) < 0 ? 1 : 0;
        this.districtMask[idx] = DISTRICT_INDEX[getDistrictAt(wx, wz)];
      }
    }

    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < this.snowNoise.length; i++) {
      this.snowNoise[i] = rand();
    }

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.anisotropy = maxAnisotropy;

    this.bumpTexture = new THREE.CanvasTexture(this.bumpCanvas);
    this.bumpTexture.minFilter = THREE.LinearFilter;
    this.bumpTexture.magFilter = THREE.LinearFilter;

    const geo = new THREE.PlaneGeometry(SNOW_WORLD_SIZE, SNOW_WORLD_SIZE, 1, 1);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.MeshPhysicalMaterial({
      map: this.texture,
      bumpMap: this.bumpTexture,
      bumpScale: 0.24,
      transparent: true,
      roughness: 0.72,
      metalness: 0.04,
      clearcoat: 0.28,
      clearcoatRoughness: 0.48,
      envMapIntensity: 1.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });

    this.shaderUniforms = enhanceSnowMaterial(this.material, microNormalTex, sunDirInit, true, 0.22);

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = 0.036;
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;

    this.reset(1.0);
  }

  setSunDirection(dir: THREE.Vector3): void {
    this.shaderUniforms.uSunDir.value.copy(dir).normalize();
  }

  reset(thickness = 1.0): void {
    this.remainingSum = 0;
    this.initialSum = 0;
    this.districtRemaining.fill(0);
    this.districtInitial.fill(0);

    for (let gz = 0; gz < GRID_RES; gz++) {
      const wz = ((gz + 0.5) / GRID_RES) * SNOW_WORLD_SIZE - TOWN_HALF_SIZE;
      for (let gx = 0; gx < GRID_RES; gx++) {
        const wx = ((gx + 0.5) / GRID_RES) * SNOW_WORLD_SIZE - TOWN_HALF_SIZE;
        const idx = gz * GRID_RES + gx;
        const wave =
          0.9 +
          0.14 * Math.sin(wx * 0.14 + wz * 0.11) +
          0.08 * Math.cos(wx * 0.24 - wz * 0.19);
        const val = this.roadMask[idx] ? Math.min(1.65, thickness * wave) : 1.15;
        this.depth[idx] = val;
        this.initialDepth[idx] = val;
        if (this.roadMask[idx]) {
          this.remainingSum += val;
          this.initialSum += val;
          const di = this.districtMask[idx];
          this.districtRemaining[di] += val;
          this.districtInitial[di] += val;
        }
      }
    }

    this.redrawRegion(0, 0, TEX_RES - 1, TEX_RES - 1);
    this.ctx.putImageData(this.imgData, 0, 0);
    this.bumpCtx.putImageData(this.bumpData, 0, 0);
    this.texture.needsUpdate = true;
    this.bumpTexture.needsUpdate = true;
    this.dirty = false;
  }

  getClearedPct(): number {
    if (this.initialSum <= 0.001) return 100;
    const pct = ((this.initialSum - this.remainingSum) / this.initialSum) * 100;
    return Math.max(0, Math.min(100, pct));
  }

  getDistrictClearedPct(id: DistrictId): number {
    const di = DISTRICT_INDEX[id];
    const init = this.districtInitial[di];
    if (init <= 0.001) return 100;
    const pct = ((init - this.districtRemaining[di]) / init) * 100;
    return Math.max(0, Math.min(100, pct));
  }

  sampleDepthAt(wx: number, wz: number): number {
    const gx = Math.floor(((wx + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES);
    const gz = Math.floor(((wz + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES);
    if (gx < 0 || gx >= GRID_RES || gz < 0 || gz >= GRID_RES) return 0;
    return this.depth[gz * GRID_RES + gx];
  }

  /**
   * Downsamples the live snow clearing state into a cached minimap ImageData buffer
   * for zero-jank rendering on the corner minimap canvas.
   */
  drawMinimapRoads(ctx: CanvasRenderingContext2D, size: number): void {
    if (!this.minimapImg || this.minimapSize !== size) {
      this.minimapImg = ctx.createImageData(size, size);
      this.minimapSize = size;
    }
    const data = this.minimapImg.data;
    const roadMask = this.roadMask;
    const depth = this.depth;
    const initDepth = this.initialDepth;

    for (let py = 0; py < size; py++) {
      const gz = Math.min(GRID_RES - 1, Math.floor((py / size) * GRID_RES));
      const row = gz * GRID_RES;
      const outRow = py * size;
      for (let px = 0; px < size; px++) {
        const gx = Math.min(GRID_RES - 1, Math.floor((px / size) * GRID_RES));
        const idx = row + gx;
        const p = (outRow + px) * 4;
        if (!roadMask[idx]) {
          // Crisp dark slate block background (#1d242e)
          data[p] = 29;
          data[p + 1] = 36;
          data[p + 2] = 46;
          data[p + 3] = 255;
          continue;
        }
        const d = depth[idx];
        const init = initDepth[idx];
        const cleared = init > 0.01 ? 1 - d / init : 1;
        if (cleared > 0.55) {
          // Cleared wet pavement (#4e6175)
          data[p] = 78;
          data[p + 1] = 97;
          data[p + 2] = 117;
        } else if (cleared > 0.2) {
          // Slushy partial pass (#9cb0c4)
          data[p] = 156;
          data[p + 1] = 176;
          data[p + 2] = 196;
        } else {
          // Unplowed snow (#e2ecf5)
          data[p] = 226;
          data[p + 1] = 236;
          data[p + 2] = 245;
        }
        data[p + 3] = 255;
      }
    }
    ctx.putImageData(this.minimapImg, 0, 0);
  }

  clearBladeSegment(
    cx: number,
    cz: number,
    ax: number,
    az: number,
    halfWidth: number,
    halfThickness: number,
    strength = 0.96,
    createBerms = true
  ): number {
    const maxR = halfWidth + halfThickness + 0.85;
    const minGX = Math.max(0, Math.floor(((cx - maxR + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES));
    const maxGX = Math.min(GRID_RES - 1, Math.ceil(((cx + maxR + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES));
    const minGZ = Math.max(0, Math.floor(((cz - maxR + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES));
    const maxGZ = Math.min(GRID_RES - 1, Math.ceil(((cz + maxR + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES));

    const nx = -az;
    const nz = ax;
    let clearedAmount = 0;
    let touched = false;

    for (let gz = minGZ; gz <= maxGZ; gz++) {
      const wz = ((gz + 0.5) / GRID_RES) * SNOW_WORLD_SIZE - TOWN_HALF_SIZE;
      for (let gx = minGX; gx <= maxGX; gx++) {
        const wx = ((gx + 0.5) / GRID_RES) * SNOW_WORLD_SIZE - TOWN_HALF_SIZE;
        const dx = wx - cx;
        const dz = wz - cz;
        const along = dx * ax + dz * az;
        const perp = Math.abs(dx * nx + dz * nz);
        const absAlong = Math.abs(along);
        const idx = gz * GRID_RES + gx;

        if (absAlong <= halfWidth && perp <= halfThickness) {
          const prev = this.depth[idx];
          if (prev > 0.04) {
            const target = Math.max(0, prev * (1 - strength));
            const next = target < 0.07 ? 0 : target;
            if (next < prev) {
              const delta = prev - next;
              this.depth[idx] = next;
              if (this.roadMask[idx]) {
                this.remainingSum -= delta;
                this.districtRemaining[this.districtMask[idx]] -= delta;
                clearedAmount += delta;
              }
              touched = true;
            }
          }
        } else if (
          createBerms &&
          this.roadMask[idx] &&
          absAlong > halfWidth &&
          absAlong <= halfWidth + 0.65 &&
          perp <= halfThickness * 0.9
        ) {
          const prev = this.depth[idx];
          if (prev > 0.15 && prev < this.initialDepth[idx] + 0.28) {
            const add = 0.04;
            const next = Math.min(1.9, prev + add);
            this.depth[idx] = next;
            this.remainingSum += next - prev;
            this.districtRemaining[this.districtMask[idx]] += next - prev;
            touched = true;
          }
        }
      }
    }

    if (touched) {
      const scale = TEX_RES / GRID_RES;
      const px0 = Math.max(0, Math.floor(minGX * scale) - 2);
      const pz0 = Math.max(0, Math.floor(minGZ * scale) - 2);
      const px1 = Math.min(TEX_RES - 1, Math.ceil((maxGX + 1) * scale) + 2);
      const pz1 = Math.min(TEX_RES - 1, Math.ceil((maxGZ + 1) * scale) + 2);
      this.redrawRegion(px0, pz0, px1, pz1);
      this.dirty = true;
    }

    return clearedAmount;
  }

  clearCircle(cx: number, cz: number, radius: number, strength = 0.72): number {
    const minGX = Math.max(0, Math.floor(((cx - radius + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES));
    const maxGX = Math.min(GRID_RES - 1, Math.ceil(((cx + radius + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES));
    const minGZ = Math.max(0, Math.floor(((cz - radius + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES));
    const maxGZ = Math.min(GRID_RES - 1, Math.ceil(((cz + radius + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES));
    const r2 = radius * radius;
    let cleared = 0;
    let touched = false;

    for (let gz = minGZ; gz <= maxGZ; gz++) {
      const wz = ((gz + 0.5) / GRID_RES) * SNOW_WORLD_SIZE - TOWN_HALF_SIZE;
      for (let gx = minGX; gx <= maxGX; gx++) {
        const wx = ((gx + 0.5) / GRID_RES) * SNOW_WORLD_SIZE - TOWN_HALF_SIZE;
        const d2 = (wx - cx) * (wx - cx) + (wz - cz) * (wz - cz);
        if (d2 > r2) continue;
        const idx = gz * GRID_RES + gx;
        const prev = this.depth[idx];
        if (prev <= 0.02 || !this.roadMask[idx]) continue;
        const falloff = 1 - Math.sqrt(d2) / radius;
        const next = Math.max(0, prev - strength * falloff * 0.55);
        const clamped = next < 0.06 ? 0 : next;
        const delta = prev - clamped;
        this.depth[idx] = clamped;
        this.remainingSum -= delta;
        this.districtRemaining[this.districtMask[idx]] -= delta;
        cleared += delta;
        touched = true;
      }
    }

    if (touched) {
      const scale = TEX_RES / GRID_RES;
      this.redrawRegion(
        Math.max(0, Math.floor(minGX * scale) - 1),
        Math.max(0, Math.floor(minGZ * scale) - 1),
        Math.min(TEX_RES - 1, Math.ceil((maxGX + 1) * scale) + 1),
        Math.min(TEX_RES - 1, Math.ceil((maxGZ + 1) * scale) + 1)
      );
      this.dirty = true;
    }
    return cleared;
  }

  stampTireTrack(wx: number, wz: number, radius = 0.38): void {
    const px = Math.floor(((wx + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * TEX_RES);
    const pz = Math.floor(((wz + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * TEX_RES);
    const r = Math.max(1, Math.round((radius / SNOW_WORLD_SIZE) * TEX_RES));
    const gx = Math.floor(((wx + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES);
    const gz = Math.floor(((wz + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * GRID_RES);
    if (gx < 0 || gx >= GRID_RES || gz < 0 || gz >= GRID_RES) return;
    const d = this.depth[gz * GRID_RES + gx];
    if (d < 0.14 || !this.roadMask[gz * GRID_RES + gx]) return;

    const data = this.imgData.data;
    const bData = this.bumpData.data;
    for (let dz = -r; dz <= r; dz++) {
      const y = pz + dz;
      if (y < 0 || y >= TEX_RES) continue;
      for (let dx = -r; dx <= r; dx++) {
        const x = px + dx;
        if (x < 0 || x >= TEX_RES) continue;
        if (dx * dx + dz * dz > r * r) continue;
        const i = (y * TEX_RES + x) * 4;
        const distFall = 1 - Math.sqrt(dx * dx + dz * dz) / (r + 0.5);
        data[i] = Math.max(158, Math.round(data[i] - 28 * distFall));
        data[i + 1] = Math.max(174, Math.round(data[i + 1] - 20 * distFall));
        data[i + 2] = Math.max(198, Math.round(data[i + 2] - 10 * distFall));
        bData[i] = bData[i + 1] = bData[i + 2] = Math.max(16, Math.round(bData[i] - 78 * distFall));
      }
    }
    this.dirty = true;
  }

  private redrawRegion(x0: number, z0: number, x1: number, z1: number): void {
    const data = this.imgData.data;
    const bData = this.bumpData.data;
    const scale = GRID_RES / TEX_RES;

    for (let py = z0; py <= z1; py++) {
      const gyF = py * scale;
      const gy0 = Math.min(GRID_RES - 1, Math.floor(gyF));
      const gy1 = Math.min(GRID_RES - 1, gy0 + 1);
      const fy = gyF - gy0;
      const rowOffset0 = gy0 * GRID_RES;
      const rowOffset1 = gy1 * GRID_RES;

      for (let px = x0; px <= x1; px++) {
        const gxF = px * scale;
        const gx0 = Math.min(GRID_RES - 1, Math.floor(gxF));
        const gx1 = Math.min(GRID_RES - 1, gx0 + 1);
        const fx = gxF - gx0;

        const d00 = this.depth[rowOffset0 + gx0];
        const d10 = this.depth[rowOffset0 + gx1];
        const d01 = this.depth[rowOffset1 + gx0];
        const d11 = this.depth[rowOffset1 + gx1];
        const dTop = d00 + (d10 - d00) * fx;
        const dBot = d01 + (d11 - d01) * fx;
        const d = dTop + (dBot - dTop) * fy;

        const rMask = this.roadMask[rowOffset0 + gx0];
        const pIdx = py * TEX_RES + px;
        const noise = this.snowNoise[pIdx];
        const i = pIdx * 4;

        if (!rMask) {
          // Pristine off-road snow blanket with warm ivory sunlit crest & crisp sparkle micro-variation
          const lum = 238 + Math.floor(noise * 14);
          data[i] = lum;
          data[i + 1] = lum - 2;
          data[i + 2] = lum - 6;
          data[i + 3] = 255;
          const b = 198 + Math.floor(noise * 28);
          bData[i] = bData[i + 1] = bData[i + 2] = b;
          bData[i + 3] = 255;
        } else if (d <= 0.03) {
          // Cleared wet asphalt / glossy cobblestone shines straight through!
          data[i] = 215;
          data[i + 1] = 228;
          data[i + 2] = 242;
          data[i + 3] = 0;
          bData[i] = bData[i + 1] = bData[i + 2] = 8;
          bData[i + 3] = 255;
        } else {
          // Cool powder-blue packed road snow transitioning cleanly into icy rim at shallow depth
          const cov = Math.min(1, Math.pow(d / 0.54, 0.68));
          const thickTint = Math.min(1, d / 1.35);
          const r = Math.round(212 + thickTint * 18 + noise * 8);
          const g = Math.round(223 + thickTint * 15 + noise * 7);
          const b = Math.round(238 + thickTint * 11 + noise * 6);
          data[i] = Math.min(255, r);
          data[i + 1] = Math.min(255, g);
          data[i + 2] = Math.min(255, b);
          data[i + 3] = Math.round(cov * 255);

          const bVal = Math.min(255, Math.round(88 + cov * 138 + (d > 1.25 ? 28 : 0)));
          bData[i] = bData[i + 1] = bData[i + 2] = bVal;
          bData[i + 3] = 255;
        }
      }
    }
  }

  flush(dt: number, force = false, minUploadInterval = 0.036): void {
    if (!this.dirty) return;
    this.uploadTimer += dt;
    if (!force && this.uploadTimer < minUploadInterval) return;
    this.uploadTimer = 0;
    this.ctx.putImageData(this.imgData, 0, 0);
    this.bumpCtx.putImageData(this.bumpData, 0, 0);
    this.texture.needsUpdate = true;
    this.bumpTexture.needsUpdate = true;
    this.dirty = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
    this.bumpTexture.dispose();
  }
}
