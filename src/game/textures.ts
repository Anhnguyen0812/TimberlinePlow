import * as THREE from 'three';
import {
  ALLEYS,
  AVENUE_COORDS,
  GARAGE_APRON,
  getAvenueHalfWidth,
  isMainAvenueCoord,
  MAIN_ROAD_HALF_W,
  ROUNDABOUTS,
  SNOW_WORLD_SIZE,
  TOWN_HALF_SIZE,
} from './townLayout';

export interface RoadTextureBundle {
  cobbleMap: THREE.CanvasTexture;
  cobbleBump: THREE.CanvasTexture;
  roadAlbedoMap: THREE.CanvasTexture;
  roadNormalMap: THREE.CanvasTexture;
  roadRoughnessMap: THREE.CanvasTexture;
  snowMicroNormal: THREE.CanvasTexture;
  aptFacadeMap: THREE.CanvasTexture;
  aptEmissiveMap: THREE.CanvasTexture;
  shopFacadeMap: THREE.CanvasTexture;
  shopEmissiveMap: THREE.CanvasTexture;
  awningStripeMap: THREE.CanvasTexture;
  lightPoolTex: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  roofSnowMap: THREE.CanvasTexture;
  plasterMap: THREE.CanvasTexture;
  softShadowTex: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function makeRectCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function heightToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      d[i] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Generates a tileable 512x512 linear micro-normal map simulating crisp packed
 * snow crystal grain and gentle wind-swept alpine sastrugi ripples.
 */
function createSnowMicroNormal(maxAnisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const heights = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      const v = (y / S) * Math.PI * 2;
      const drift =
        Math.sin(u * 2 + Math.cos(v * 2) * 0.8) * 0.24 +
        Math.sin(u * 4 - v * 3) * 0.14 +
        Math.cos(v * 6 + u * 2) * 0.08;
      const g1 = hash2(x * 0.91, y * 0.91) * 0.36;
      const g2 = hash2((x + 17) * 0.37, (y + 31) * 0.37) * 0.22;
      heights[y * S + x] = drift + g1 + g2;
    }
  }

  const normalC = heightToNormalCanvas(heights, S, 1.85);
  const tex = new THREE.CanvasTexture(normalC);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Fast Canvas2D seamless wet asphalt & cobblestone micro-patterns used to fill
 * the 2048x2048 winter metro road network crisply in under 100ms.
 */
function createAsphaltPatternCanvas(size = 128): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#20242c';
  ctx.fillRect(0, 0, size, size);
  let s = 91;
  const r = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 1800; i++) {
    const x = r() * size;
    const y = r() * size;
    const v = 24 + Math.floor(r() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }
  return c;
}

function createCobblePatternCanvas(size = 128): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#1b1f26';
  ctx.fillRect(0, 0, size, size);
  let s = 313;
  const r = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const rows = 8;
  const cols = 6;
  const rh = size / rows;
  const cw = size / cols;
  for (let row = 0; row < rows; row++) {
    const off = (row % 2) * cw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const shade = 44 + Math.floor(r() * 26);
      const warm = Math.floor(r() * 10);
      ctx.fillStyle = `rgb(${shade + warm},${shade + 4},${shade + 10})`;
      ctx.beginPath();
      ctx.roundRect(col * cw + off + 1.5, row * rh + 1.5, cw - 3, rh - 3, 2.5);
      ctx.fill();
    }
  }
  return c;
}

function createCityRoadMaps(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const S = 2048;
  const [albedoC, aCtx] = makeCanvas(S);
  const [roughC, rCtx] = makeCanvas(S);
  const [normC, nCtx] = makeCanvas(S);

  const worldToPx = (w: number) => ((w + TOWN_HALF_SIZE) / SNOW_WORLD_SIZE) * S;
  const pxPerMeter = S / SNOW_WORLD_SIZE;

  const asphaltPat = aCtx.createPattern(createAsphaltPatternCanvas(128), 'repeat')!;
  const cobblePat = aCtx.createPattern(createCobblePatternCanvas(128), 'repeat')!;

  // Base non-road ground (cool stone/concrete sidewalk border beneath snow)
  aCtx.fillStyle = '#3d424b';
  aCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#b4b4b4';
  rCtx.fillRect(0, 0, S, S);
  nCtx.fillStyle = '#8080ff';
  nCtx.fillRect(0, 0, S, S);

  // Subtle neutral sidewalk trim outside avenues
  const drawRoadBase = (ctx: CanvasRenderingContext2D, fill: string | CanvasPattern, pad = 0) => {
    ctx.fillStyle = fill;
    ctx.strokeStyle = fill;
    ctx.lineCap = 'square';

    // 1. Multi-lane & secondary avenues
    for (const c of AVENUE_COORDS) {
      const hw = getAvenueHalfWidth(c) + pad;
      const len = 88 + MAIN_ROAD_HALF_W + pad;
      const x0 = worldToPx(c - hw);
      const y0 = worldToPx(-len);
      ctx.fillRect(x0, y0, hw * 2 * pxPerMeter, len * 2 * pxPerMeter);

      const x1 = worldToPx(-len);
      const y1 = worldToPx(c - hw);
      ctx.fillRect(x1, y1, len * 2 * pxPerMeter, hw * 2 * pxPerMeter);
    }

    // 2. Garage depot driveway apron
    ctx.fillRect(
      worldToPx(GARAGE_APRON.x - GARAGE_APRON.hw - pad),
      worldToPx(GARAGE_APRON.z - GARAGE_APRON.hd - pad),
      (GARAGE_APRON.hw + pad) * 2 * pxPerMeter,
      (GARAGE_APRON.hd + pad) * 2 * pxPerMeter
    );

    // 3. Roundabout outer skirts
    for (const rb of ROUNDABOUTS) {
      ctx.beginPath();
      ctx.arc(worldToPx(rb.x), worldToPx(rb.z), (rb.outerR + pad) * pxPerMeter, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Raised stone curb borders tracing every avenue & roundabout
  drawRoadBase(aCtx, '#6a6f78', 0.65);
  drawRoadBase(rCtx, '#8c8c8c', 0.65);

  // Dark wet asphalt fill across all avenues
  drawRoadBase(aCtx, asphaltPat, 0);
  drawRoadBase(rCtx, '#424242', 0); // glossy damp asphalt base (~0.26 roughness)

  // Wet cobblestone herringbone alleys
  aCtx.save();
  aCtx.strokeStyle = cobblePat;
  aCtx.lineCap = 'round';
  rCtx.save();
  rCtx.strokeStyle = '#303030'; // extra glossy wet cobbles
  rCtx.lineCap = 'round';
  for (const a of ALLEYS) {
    aCtx.lineWidth = a.halfW * 2 * pxPerMeter;
    aCtx.beginPath();
    aCtx.moveTo(worldToPx(a.x0), worldToPx(a.z0));
    aCtx.lineTo(worldToPx(a.x1), worldToPx(a.z1));
    aCtx.stroke();

    rCtx.lineWidth = a.halfW * 2 * pxPerMeter;
    rCtx.beginPath();
    rCtx.moveTo(worldToPx(a.x0), worldToPx(a.z0));
    rCtx.lineTo(worldToPx(a.x1), worldToPx(a.z1));
    rCtx.stroke();
  }
  aCtx.restore();
  rCtx.restore();

  // Concentric wet cobblestone roundabout plazas + crisp stone curb islands
  for (const rb of ROUNDABOUTS) {
    const cx = worldToPx(rb.x);
    const cz = worldToPx(rb.z);
    const outP = rb.outerR * pxPerMeter;
    const inP = rb.islandR * pxPerMeter;

    aCtx.save();
    aCtx.fillStyle = cobblePat;
    aCtx.beginPath();
    aCtx.arc(cx, cz, outP, 0, Math.PI * 2);
    aCtx.fill();

    // Decorative concentric wet stone ring accents
    aCtx.strokeStyle = 'rgba(130, 140, 156, 0.34)';
    aCtx.lineWidth = 3;
    aCtx.beginPath();
    aCtx.arc(cx, cz, (outP + inP) * 0.5, 0, Math.PI * 2);
    aCtx.stroke();

    // Crisp curb apron around island
    aCtx.fillStyle = '#737882';
    aCtx.beginPath();
    aCtx.arc(cx, cz, inP + 4, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.restore();

    rCtx.save();
    rCtx.fillStyle = '#2d2d2d';
    rCtx.beginPath();
    rCtx.arc(cx, cz, outP, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }

  // Multi-lane markings, dashed center dividers & crisp zebra crosswalks!
  const drawLaneMarkings = () => {
    aCtx.save();
    for (const c of AVENUE_COORDS) {
      const main = isMainAvenueCoord(c);
      const cp = worldToPx(c);

      // Draw dashed markings cleanly in segments between intersections so intersections stay crisp
      const segments: Array<[number, number]> = [
        [-88, -44],
        [-44, 0],
        [0, 44],
        [44, 88],
      ];

      for (const [s0, s1] of segments) {
        const trim0 = getAvenueHalfWidth(s0) + 4.8;
        const trim1 = getAvenueHalfWidth(s1) + 4.8;
        const a0 = s0 + trim0;
        const a1 = s1 - trim1;
        if (a1 <= a0) continue;

        // Vertical avenue segment
        if (main) {
          aCtx.strokeStyle = 'rgba(218, 174, 92, 0.68)';
          aCtx.lineWidth = 2.4;
          aCtx.setLineDash([]);
          for (const off of [-2.4, 2.4]) {
            aCtx.beginPath();
            aCtx.moveTo(cp + off, worldToPx(a0));
            aCtx.lineTo(cp + off, worldToPx(a1));
            aCtx.stroke();
          }
          aCtx.strokeStyle = 'rgba(220, 226, 235, 0.42)';
          aCtx.lineWidth = 1.8;
          aCtx.setLineDash([14, 14]);
          for (const laneOff of [-3.1 * pxPerMeter, 3.1 * pxPerMeter]) {
            aCtx.beginPath();
            aCtx.moveTo(cp + laneOff, worldToPx(a0));
            aCtx.lineTo(cp + laneOff, worldToPx(a1));
            aCtx.stroke();
          }
        } else {
          aCtx.strokeStyle = 'rgba(220, 198, 145, 0.56)';
          aCtx.lineWidth = 2.2;
          aCtx.setLineDash([12, 12]);
          aCtx.beginPath();
          aCtx.moveTo(cp, worldToPx(a0));
          aCtx.lineTo(cp, worldToPx(a1));
          aCtx.stroke();
        }

        // Horizontal avenue segment
        if (main) {
          aCtx.strokeStyle = 'rgba(218, 174, 92, 0.68)';
          aCtx.lineWidth = 2.4;
          aCtx.setLineDash([]);
          for (const off of [-2.4, 2.4]) {
            aCtx.beginPath();
            aCtx.moveTo(worldToPx(a0), cp + off);
            aCtx.lineTo(worldToPx(a1), cp + off);
            aCtx.stroke();
          }
          aCtx.strokeStyle = 'rgba(220, 226, 235, 0.42)';
          aCtx.lineWidth = 1.8;
          aCtx.setLineDash([14, 14]);
          for (const laneOff of [-3.1 * pxPerMeter, 3.1 * pxPerMeter]) {
            aCtx.beginPath();
            aCtx.moveTo(worldToPx(a0), cp + laneOff);
            aCtx.lineTo(worldToPx(a1), cp + laneOff);
            aCtx.stroke();
          }
        } else {
          aCtx.strokeStyle = 'rgba(220, 198, 145, 0.56)';
          aCtx.lineWidth = 2.2;
          aCtx.setLineDash([12, 12]);
          aCtx.beginPath();
          aCtx.moveTo(worldToPx(a0), cp);
          aCtx.lineTo(worldToPx(a1), cp);
          aCtx.stroke();
        }
      }
    }

    // Zebra crosswalks at every grid intersection (skip inside roundabouts!)
    aCtx.setLineDash([]);
    aCtx.fillStyle = 'rgba(228, 232, 238, 0.78)';
    for (const ix of AVENUE_COORDS) {
      for (const iz of AVENUE_COORDS) {
        if ((ix === 0 && iz === 0) || (ix === -44 && iz === 44) || (ix === 44 && iz === -44)) continue;
        const hwx = getAvenueHalfWidth(ix);
        const hwz = getAvenueHalfWidth(iz);
        const stripeCount = isMainAvenueCoord(ix) ? 8 : 6;

        // North & south crosswalks across vertical road
        for (const sideZ of [-1, 1]) {
          const cz = iz + sideZ * (hwz + 2.0);
          if (Math.abs(cz) > 96) continue;
          const stripeW = (hwx * 1.78) / stripeCount;
          for (let s = 0; s < stripeCount; s++) {
            const sx = ix - hwx * 0.89 + s * stripeW + stripeW * 0.16;
            aCtx.fillRect(
              worldToPx(sx),
              worldToPx(cz - 1.35),
              stripeW * 0.62 * pxPerMeter,
              2.7 * pxPerMeter
            );
          }
        }

        // West & east crosswalks across horizontal road
        const stripeCountZ = isMainAvenueCoord(iz) ? 8 : 6;
        for (const sideX of [-1, 1]) {
          const cx = ix + sideX * (hwx + 2.0);
          if (Math.abs(cx) > 96) continue;
          const stripeW = (hwz * 1.78) / stripeCountZ;
          for (let s = 0; s < stripeCountZ; s++) {
            const sz = iz - hwz * 0.89 + s * stripeW + stripeW * 0.16;
            aCtx.fillRect(
              worldToPx(cx - 1.35),
              worldToPx(sz),
              2.7 * pxPerMeter,
              stripeW * 0.62 * pxPerMeter
            );
          }
        }
      }
    }
    aCtx.restore();
  };
  drawLaneMarkings();

  // Organic glossy meltwater puddles painted directly into roughness map (low value = mirror-like!)
  let pSeed = 404;
  const pRand = () => {
    pSeed = (pSeed * 1664525 + 1013904223) >>> 0;
    return pSeed / 4294967296;
  };
  for (let i = 0; i < 160; i++) {
    const px = pRand() * S;
    const py = pRand() * S;
    const rx = 18 + pRand() * 52;
    const ry = 12 + pRand() * 34;
    const rot = pRand() * Math.PI;
    const g = rCtx.createRadialGradient(0, 0, 2, 0, 0, Math.max(rx, ry));
    g.addColorStop(0, 'rgba(18, 18, 18, 0.85)'); // ~0.07 glossy meltwater reflection!
    g.addColorStop(0.65, 'rgba(28, 28, 28, 0.45)');
    g.addColorStop(1, 'rgba(66, 66, 66, 0)');
    rCtx.save();
    rCtx.translate(px, py);
    rCtx.rotate(rot);
    rCtx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }

  // Subtle asphalt / cobblestone normal micro-relief drawn crisply over road normal canvas
  nCtx.fillStyle = '#8080ff';
  nCtx.fillRect(0, 0, S, S);
  for (let i = 0; i < 4500; i++) {
    const x = pRand() * S;
    const y = pRand() * S;
    const nx = 114 + Math.floor(pRand() * 28);
    const ny = 114 + Math.floor(pRand() * 28);
    nCtx.fillStyle = `rgb(${nx},${ny},250)`;
    nCtx.fillRect(x, y, 2.5, 2.5);
  }

  const albedo = new THREE.CanvasTexture(albedoC);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = maxAnisotropy;

  const normal = new THREE.CanvasTexture(normC);
  normal.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughC);
  roughness.anisotropy = maxAnisotropy;

  return { albedo, normal, roughness };
}

/**
 * Multi-story apartment facade with recessed warm glowing windows & stone lintels.
 */
function createApartmentFacadeMaps(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const W = 256;
  const H = 512;
  const [c, ctx] = makeRectCanvas(W, H);
  const [e, eCtx] = makeRectCanvas(W, H);

  ctx.fillStyle = '#dcd4c8';
  ctx.fillRect(0, 0, W, H);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);

  // Subtle horizontal floor band trim & masonry texture
  let seed = 77;
  const r = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 900; i++) {
    const v = 202 + Math.floor(r() * 34);
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`;
    ctx.fillRect(r() * W, r() * H, 10, 4);
  }

  const cols = 4;
  const rows = 8;
  const cw = W / cols;
  const rh = H / rows;
  for (let row = 0; row < rows; row++) {
    ctx.fillStyle = 'rgba(72, 66, 62, 0.25)';
    ctx.fillRect(0, row * rh, W, 3);
    for (let col = 0; col < cols; col++) {
      const wx = col * cw + 14;
      const wy = row * rh + 14;
      const ww = cw - 28;
      const wh = rh - 24;
      const lit = r() < 0.62;

      // Dark window frame
      ctx.fillStyle = '#2d2926';
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      // Warm glowing amber apartment glass vs twilight blue-slate unlit glass
      if (lit) {
        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#ffd88a');
        g.addColorStop(1, '#e89d3e');
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);
        eCtx.fillStyle = r() < 0.5 ? '#ffca6b' : '#f2ae4b';
        eCtx.fillRect(wx, wy, ww, wh);
      } else {
        ctx.fillStyle = '#384659';
        ctx.fillRect(wx, wy, ww, wh);
      }
      // Subtle window mullion crossbars
      ctx.fillStyle = 'rgba(42, 36, 32, 0.68)';
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      ctx.fillRect(wx, wy + wh * 0.52 - 1, ww, 2);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      eCtx.fillRect(wx, wy + wh * 0.52 - 1, ww, 2);

      // Stone sill
      ctx.fillStyle = '#c8c0b4';
      ctx.fillRect(wx - 3, wy + wh + 2, ww + 6, 4);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(e);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

/**
 * Cozy brick storefront & cafe facade with glowing wide display bays on the ground floor.
 */
function createStorefrontFacadeMaps(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const W = 256;
  const H = 256;
  const [c, ctx] = makeRectCanvas(W, H);
  const [e, eCtx] = makeRectCanvas(W, H);

  ctx.fillStyle = '#dfd3c3';
  ctx.fillRect(0, 0, W, H);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);

  // Brick course bands
  let seed = 149;
  const r = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < H; y += 8) {
    ctx.fillStyle = 'rgba(60, 42, 34, 0.14)';
    ctx.fillRect(0, y, W, 1);
    const off = ((y / 8) % 2) * 10;
    for (let x = off; x < W; x += 20) {
      if (r() < 0.3) {
        ctx.fillStyle = 'rgba(255,245,232,0.12)';
        ctx.fillRect(x, y + 1, 18, 6);
      }
    }
  }

  // Upper cozy apartment windows
  for (let col = 0; col < 3; col++) {
    const wx = 20 + col * 78;
    const wy = 28;
    const lit = col !== 1 || r() < 0.8;
    ctx.fillStyle = '#2d2622';
    ctx.fillRect(wx - 2, wy - 2, 56, 70);
    ctx.fillStyle = lit ? '#ffd480' : '#3a495c';
    ctx.fillRect(wx, wy, 52, 66);
    if (lit) {
      eCtx.fillStyle = '#ffbe59';
      eCtx.fillRect(wx, wy, 52, 66);
    }
    ctx.fillStyle = '#2d2622';
    ctx.fillRect(wx + 25, wy, 2, 66);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(wx + 25, wy, 2, 66);
  }

  // Warm glowing ground-floor cafe display windows & timber door
  ctx.fillStyle = '#2c221d';
  ctx.fillRect(0, 128, W, 128);
  const bays: Array<[number, number, number, number, boolean]> = [
    [16, 148, 84, 88, true],
    [114, 152, 34, 100, false],
    [162, 148, 78, 88, true],
  ];
  for (const [bx, by, bw, bh, isWindow] of bays) {
    if (isWindow) {
      const g = ctx.createLinearGradient(bx, by, bx, by + bh);
      g.addColorStop(0, '#ffe39c');
      g.addColorStop(1, '#f0a63b');
      ctx.fillStyle = g;
      ctx.fillRect(bx, by, bw, bh);
      eCtx.fillStyle = '#ffd278';
      eCtx.fillRect(bx, by, bw, bh);
    } else {
      ctx.fillStyle = '#5c3b2a';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#ffd480';
      ctx.fillRect(bx + 7, by + 12, bw - 14, 34);
      eCtx.fillStyle = '#ffbe55';
      eCtx.fillRect(bx + 7, by + 12, bw - 14, 34);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(e);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

function createAwningStripeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128);
  const stripes = 8;
  const sw = 128 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f0e2c8';
    ctx.fillRect(i * sw, 0, sw, 128);
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(i * sw, 0, sw, 128);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLightPoolTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 224, 152, 0.72)');
  g.addColorStop(0.35, 'rgba(255, 198, 108, 0.34)');
  g.addColorStop(0.7, 'rgba(245, 174, 82, 0.10)');
  g.addColorStop(1, 'rgba(245, 174, 82, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): RoadTextureBundle {
  // Legacy tiled cobblestone (kept for utility reuse)
  const cobbleC = createCobblePatternCanvas(256);
  const [cobbleBumpC, cobbleBumpCtx] = makeCanvas(256);
  cobbleBumpCtx.fillStyle = '#303030';
  cobbleBumpCtx.fillRect(0, 0, 256, 256);
  const cobbleMap = new THREE.CanvasTexture(cobbleC);
  cobbleMap.colorSpace = THREE.SRGBColorSpace;
  cobbleMap.wrapS = cobbleMap.wrapT = THREE.RepeatWrapping;
  cobbleMap.repeat.set(9, 9);
  cobbleMap.anisotropy = maxAnisotropy;

  const cobbleBump = new THREE.CanvasTexture(cobbleBumpC);
  cobbleBump.wrapS = cobbleBump.wrapT = THREE.RepeatWrapping;
  cobbleBump.repeat.set(9, 9);

  // Full 2048x2048 Winter Metro road PBR maps
  const roadMaps = createCityRoadMaps(maxAnisotropy);
  const snowMicroNormal = createSnowMicroNormal(maxAnisotropy);
  const aptMaps = createApartmentFacadeMaps(maxAnisotropy);
  const shopMaps = createStorefrontFacadeMaps(maxAnisotropy);
  const awningStripeMap = createAwningStripeTexture();
  const lightPoolTex = createLightPoolTexture();

  // Timber plank texture
  const [woodC, woodCtx] = makeCanvas(256);
  woodCtx.fillStyle = '#704c34';
  woodCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    woodCtx.fillStyle = i % 2 === 0 ? 'rgba(42,24,14,0.2)' : 'rgba(255,214,170,0.08)';
    woodCtx.fillRect(0, i * 16, 256, 14);
  }
  const woodMap = new THREE.CanvasTexture(woodC);
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.wrapS = woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.anisotropy = maxAnisotropy;

  // Stone foundation texture
  const [stoneC, stoneCtx] = makeCanvas(256);
  stoneCtx.fillStyle = '#7d7770';
  stoneCtx.fillRect(0, 0, 256, 256);
  let seed = 88;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < 256; y += 32) {
    const off = ((y / 32) % 2) * 28;
    for (let x = -28; x < 256; x += 56) {
      const s = 112 + Math.floor(rand() * 34);
      stoneCtx.fillStyle = `rgb(${s},${s - 4},${s - 10})`;
      stoneCtx.beginPath();
      stoneCtx.roundRect(x + off + 2, y + 2, 52, 28, 4);
      stoneCtx.fill();
    }
  }
  const stoneMap = new THREE.CanvasTexture(stoneC);
  stoneMap.colorSpace = THREE.SRGBColorSpace;
  stoneMap.wrapS = stoneMap.wrapT = THREE.RepeatWrapping;
  stoneMap.anisotropy = maxAnisotropy;

  // Roof snow texture
  const [roofC, roofCtx] = makeCanvas(256);
  roofCtx.fillStyle = '#ece6de';
  roofCtx.fillRect(0, 0, 256, 256);
  const roofSnowMap = new THREE.CanvasTexture(roofC);
  roofSnowMap.colorSpace = THREE.SRGBColorSpace;
  roofSnowMap.anisotropy = maxAnisotropy;

  // Plaster texture
  const [plasterC, plasterCtx] = makeCanvas(256);
  plasterCtx.fillStyle = '#e7dfd4';
  plasterCtx.fillRect(0, 0, 256, 256);
  const plasterMap = new THREE.CanvasTexture(plasterC);
  plasterMap.colorSpace = THREE.SRGBColorSpace;

  // Soft contact shadow disk
  const [shC, shCtx] = makeCanvas(128);
  const grad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(30, 38, 56, 0.44)');
  grad.addColorStop(0.6, 'rgba(30, 38, 56, 0.16)');
  grad.addColorStop(1, 'rgba(30, 38, 56, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const softShadowTex = new THREE.CanvasTexture(shC);

  return {
    cobbleMap,
    cobbleBump,
    roadAlbedoMap: roadMaps.albedo,
    roadNormalMap: roadMaps.normal,
    roadRoughnessMap: roadMaps.roughness,
    snowMicroNormal,
    aptFacadeMap: aptMaps.map,
    aptEmissiveMap: aptMaps.emissiveMap,
    shopFacadeMap: shopMaps.map,
    shopEmissiveMap: shopMaps.emissiveMap,
    awningStripeMap,
    lightPoolTex,
    woodMap,
    stoneMap,
    roofSnowMap,
    plasterMap,
    softShadowTex,
    dispose() {
      cobbleMap.dispose();
      cobbleBump.dispose();
      roadMaps.albedo.dispose();
      roadMaps.normal.dispose();
      roadMaps.roughness.dispose();
      snowMicroNormal.dispose();
      aptMaps.map.dispose();
      aptMaps.emissiveMap.dispose();
      shopMaps.map.dispose();
      shopMaps.emissiveMap.dispose();
      awningStripeMap.dispose();
      lightPoolTex.dispose();
      woodMap.dispose();
      stoneMap.dispose();
      roofSnowMap.dispose();
      plasterMap.dispose();
      softShadowTex.dispose();
    },
  };
}
