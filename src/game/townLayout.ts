import { DistrictId } from './types';

export interface RectCollider {
  id: string;
  x: number;
  z: number;
  hw: number; // half width (X)
  hd: number; // half depth (Z)
  height: number;
  kind: 'apartment' | 'storefront' | 'garage' | 'busStop' | 'car';
  rotation?: number;
}

export interface CircleCollider {
  id: string;
  x: number;
  z: number;
  r: number;
  kind: 'island' | 'tree' | 'lamp' | 'trafficLight' | 'hydrant' | 'monument';
}

export interface DistrictSpec {
  id: DistrictId;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  spawnX: number;
  spawnZ: number;
  spawnHeading: number;
}

export interface AlleySpec {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  halfW: number;
}

export interface RoundaboutSpec {
  x: number;
  z: number;
  outerR: number;
  islandR: number;
  isGrand?: boolean;
}

export interface CityBuildingSpec {
  id: string;
  district: DistrictId;
  kind: 'apartment' | 'storefront' | 'garage';
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotY: number;
  wallColor: string;
  accentColor: string;
  awningColor: string;
  hasAwning: boolean;
  hasChimney: boolean;
}

export interface CurbPropSpec {
  x: number;
  z: number;
  rotY: number;
  district: DistrictId;
  color?: string;
}

export interface PineSpec {
  x: number;
  z: number;
  scale: number;
  district: DistrictId;
  tint: string;
}

export interface CityLayout {
  buildings: CityBuildingSpec[];
  lamps: CurbPropSpec[];
  trafficLights: CurbPropSpec[];
  busStops: CurbPropSpec[];
  hydrants: CurbPropSpec[];
  parkedCars: CurbPropSpec[];
  pines: PineSpec[];
  chimneys: Array<{ x: number; y: number; z: number }>;
}

// ---------------------------------------------------------------------------
// 1. Sprawling 220m × 220m Interconnected 4×4 Winter Metro Dimensions
// ---------------------------------------------------------------------------

export const TOWN_HALF_SIZE = 110; // -110..+110 playable snow grid
export const SNOW_WORLD_SIZE = 220;

export const AVENUE_COORDS = [-88, -44, 0, 44, 88] as const;
export const MAIN_ROAD_HALF_W = 6.2; // 12.4m multi-lane boulevards (x/z = -88, 0, +88)
export const SEC_ROAD_HALF_W = 4.6; // 9.2m cross avenues (x/z = -44, +44)
export const ALLEY_HALF_W = 2.85; // 5.7m narrow cobblestone side streets

export function isMainAvenueCoord(coord: number): boolean {
  return coord === 0 || Math.abs(coord) === 88;
}

export function getAvenueHalfWidth(coord: number): number {
  return isMainAvenueCoord(coord) ? MAIN_ROAD_HALF_W : SEC_ROAD_HALF_W;
}

export const ROUNDABOUTS: readonly RoundaboutSpec[] = [
  { x: 0, z: 0, outerR: 17.5, islandR: 7.4, isGrand: true },
  { x: -44, z: 44, outerR: 12.6, islandR: 5.2 },
  { x: 44, z: -44, outerR: 12.6, islandR: 5.2 },
];

// Narrow brick/cobblestone side streets cutting smoothly through 8 city blocks
export const ALLEYS: readonly AlleySpec[] = [
  { x0: -88, z0: -66, x1: -44, z1: -66, halfW: ALLEY_HALF_W },
  { x0: -22, z0: -88, x1: -22, z1: -44, halfW: ALLEY_HALF_W },
  { x0: 44, z0: -66, x1: 88, z1: -66, halfW: ALLEY_HALF_W },
  { x0: 66, z0: -44, x1: 66, z1: 0, halfW: ALLEY_HALF_W },
  { x0: -88, z0: 22, x1: -44, z1: 22, halfW: ALLEY_HALF_W },
  { x0: -66, z0: 44, x1: -66, z1: 88, halfW: ALLEY_HALF_W },
  { x0: 0, z0: 66, x1: 44, z1: 66, halfW: ALLEY_HALF_W },
  { x0: 66, z0: 0, x1: 66, z1: 44, halfW: ALLEY_HALF_W },
];

export const GARAGE_APRON = { x: 22, z: 97.2, hw: 6.2, hd: 3.4 };

export const DISTRICTS: Record<DistrictId, DistrictSpec> = {
  nw: {
    id: 'nw',
    name: 'Old Market',
    minX: -108,
    maxX: 0,
    minZ: -108,
    maxZ: 0,
    spawnX: -44,
    spawnZ: -18,
    spawnHeading: Math.PI, // straight north toward Old Market avenues
  },
  ne: {
    id: 'ne',
    name: 'Grand Plaza',
    minX: 0,
    maxX: 108,
    minZ: -108,
    maxZ: 0,
    spawnX: 20,
    spawnZ: -44,
    spawnHeading: Math.PI * 0.5, // east along cross avenue into NE roundabout
  },
  sw: {
    id: 'sw',
    name: 'Timberline Row',
    minX: -108,
    maxX: 0,
    minZ: 0,
    maxZ: 108,
    spawnX: -20,
    spawnZ: 44,
    spawnHeading: -Math.PI * 0.5, // west toward SW roundabout
  },
  se: {
    id: 'se',
    name: 'Station Ward',
    minX: 0,
    maxX: 108,
    minZ: 0,
    maxZ: 108,
    spawnX: 22,
    spawnZ: 88,
    spawnHeading: -Math.PI * 0.5, // west along sunny south boulevard toward depot & plaza
  },
};

export const DISTRICT_LIST: readonly DistrictSpec[] = [
  DISTRICTS.se,
  DISTRICTS.ne,
  DISTRICTS.nw,
  DISTRICTS.sw,
];

export function getDistrictAt(x: number, z: number): DistrictId {
  if (x < 0) return z < 0 ? 'nw' : 'sw';
  return z < 0 ? 'ne' : 'se';
}

export function isPointInDistrict(x: number, z: number, id: DistrictId): boolean {
  return getDistrictAt(x, z) === id;
}

// ---------------------------------------------------------------------------
// 2. Analytic Urban Road SDF & Mountain Valley Elevation
// ---------------------------------------------------------------------------

function sdBox2D(px: number, pz: number, hw: number, hd: number): number {
  const dx = Math.abs(px) - hw;
  const dz = Math.abs(pz) - hd;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
}

function sdSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const pax = px - ax;
  const paz = pz - az;
  const bax = bx - ax;
  const baz = bz - az;
  const lenSq = bax * bax + baz * baz;
  const h = lenSq > 0.0001 ? Math.max(0, Math.min(1, (pax * bax + paz * baz) / lenSq)) : 0;
  return Math.hypot(pax - bax * h, paz - baz * h);
}

/**
 * Signed distance to the entire interconnected winter city road network (< 0 = drivable road).
 */
export function getRoadSDF(x: number, z: number): number {
  let d = 1e9;

  // 1. Multi-lane avenues & cross avenues (-88..+88 grid)
  for (let i = 0; i < AVENUE_COORDS.length; i++) {
    const c = AVENUE_COORDS[i];
    const hw = getAvenueHalfWidth(c);
    const maxLen = 88 + MAIN_ROAD_HALF_W;
    const vx = sdBox2D(x - c, z, hw, maxLen);
    const vz = sdBox2D(x, z - c, maxLen, hw);
    if (vx < d) d = vx;
    if (vz < d) d = vz;
  }

  // 2. Narrow cobblestone side streets / alleys
  for (let i = 0; i < ALLEYS.length; i++) {
    const a = ALLEYS[i];
    const seg = sdSegment(x, z, a.x0, a.z0, a.x1, a.z1) - a.halfW;
    if (seg < d) d = seg;
  }

  // 3. Roundabout outer rings
  for (let i = 0; i < ROUNDABOUTS.length; i++) {
    const rb = ROUNDABOUTS[i];
    const ring = Math.hypot(x - rb.x, z - rb.z) - rb.outerR;
    if (ring < d) d = ring;
  }

  // 4. City Plow Depot driveway apron
  const apron = sdBox2D(x - GARAGE_APRON.x, z - GARAGE_APRON.z, GARAGE_APRON.hw, GARAGE_APRON.hd);
  if (apron < d) d = apron;

  // 5. Carve out raised roundabout central islands
  for (let i = 0; i < ROUNDABOUTS.length; i++) {
    const rb = ROUNDABOUTS[i];
    const islandCut = rb.islandR + 0.15 - Math.hypot(x - rb.x, z - rb.z);
    if (islandCut > d) d = islandCut;
  }

  return d;
}

export function isOnRoad(x: number, z: number): boolean {
  return getRoadSDF(x, z) < 0;
}

export function isOnCobblestone(x: number, z: number): boolean {
  for (let i = 0; i < ROUNDABOUTS.length; i++) {
    const rb = ROUNDABOUTS[i];
    if (Math.hypot(x - rb.x, z - rb.z) <= rb.outerR + 0.6) return true;
  }
  for (let i = 0; i < ALLEYS.length; i++) {
    const a = ALLEYS[i];
    if (sdSegment(x, z, a.x0, a.z0, a.x1, a.z1) <= a.halfW + 0.5) return true;
  }
  return false;
}

/**
 * Natural alpine mountain valley bowl surrounding the flat 220m × 220m city basin.
 */
export function groundHeightAt(x: number, z: number): number {
  const bx = Math.max(0, Math.abs(x) - 108);
  const bz = Math.max(0, Math.abs(z) - 108);
  const edge = Math.hypot(bx, bz);
  if (edge <= 0.1) return 0;
  const ridge = Math.pow(edge * 0.042, 1.48) * 14.5;
  const undul =
    Math.sin(x * 0.032) * Math.cos(z * 0.028) * 6.5 +
    Math.sin(x * 0.075 + z * 0.062) * 2.8;
  return Math.max(0, ridge + Math.max(0, undul) * Math.min(1, edge / 26));
}

// ---------------------------------------------------------------------------
// 3. Deterministic Seeded Random & Urban City Block Generator
// ---------------------------------------------------------------------------

export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const APT_WALLS = ['#8c6a58', '#b89f86', '#7b8087', '#a66d58', '#c6baaa', '#6f736e'];
const SHOP_WALLS = ['#9e4c3a', '#b86843', '#8c5346', '#7d6e60', '#a97b55', '#58696e'];
const AWNING_COLORS = ['#c43b2b', '#2b5f48', '#2f5980', '#b87624', '#7a3b4e'];
const CAR_COLORS = ['#8e2d24', '#2c4c6b', '#3b5748', '#565c66', '#b8a98f', '#6b4d3e', '#262b33', '#7f8f99'];
const PINE_TINTS = ['#2f5a44', '#284d3a', '#35664c', '#2b4738'];

function doesFootprintClearRoadsAndAlleys(
  x: number,
  z: number,
  hw: number,
  hd: number,
  roadClearance: number
): boolean {
  // Check corners + center + edge midpoints against road SDF
  const pts: Array<[number, number]> = [
    [x, z],
    [x - hw, z - hd],
    [x + hw, z - hd],
    [x - hw, z + hd],
    [x + hw, z + hd],
    [x, z - hd],
    [x, z + hd],
    [x - hw, z],
    [x + hw, z],
  ];
  for (let i = 0; i < pts.length; i++) {
    if (getRoadSDF(pts[i][0], pts[i][1]) < roadClearance) return false;
  }
  return true;
}

function generateCityLayout(): CityLayout {
  const rng = createRng(20261230);
  const buildings: CityBuildingSpec[] = [];
  const lamps: CurbPropSpec[] = [];
  const trafficLights: CurbPropSpec[] = [];
  const busStops: CurbPropSpec[] = [];
  const hydrants: CurbPropSpec[] = [];
  const parkedCars: CurbPropSpec[] = [];
  const pines: PineSpec[] = [];
  const chimneys: Array<{ x: number; y: number; z: number }> = [];

  // A. City Plow Depot Garage on south apron
  buildings.push({
    id: 'depot-garage',
    district: 'se',
    kind: 'garage',
    x: GARAGE_APRON.x,
    z: 103.6,
    w: 13.8,
    d: 8.6,
    h: 5.8,
    rotY: Math.PI,
    wallColor: '#7a4b38',
    accentColor: '#3f3530',
    awningColor: '#e4572e',
    hasAwning: false,
    hasChimney: true,
  });
  chimneys.push({ x: GARAGE_APRON.x + 4.4, y: 7.4, z: 104.5 });

  // B. Populate all 16 city blocks (4×4 grid between AVENUE_COORDS)
  let bId = 0;
  for (let bx = 0; bx < 4; bx++) {
    for (let bz = 0; bz < 4; bz++) {
      const cMinX = AVENUE_COORDS[bx];
      const cMaxX = AVENUE_COORDS[bx + 1];
      const cMinZ = AVENUE_COORDS[bz];
      const cMaxZ = AVENUE_COORDS[bz + 1];
      const midX = (cMinX + cMaxX) * 0.5;
      const midZ = (cMinZ + cMaxZ) * 0.5;
      const district = getDistrictAt(midX, midZ);

      // Subdivide each block into 4 quadrants so buildings frame avenues AND alleys cleanly
      const subOffsets: Array<[number, number]> = [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ];

      for (const [sx, sz] of subOffsets) {
        const px = midX + sx * 9.8;
        const pz = midZ + sz * 9.8;

        // Check if sub-plot is near center roundabout / corner roundabouts / alleys
        const isApt = (bx + bz) % 2 === 0 ? rng() < 0.62 : rng() < 0.42;
        const w = isApt ? 9.8 + rng() * 2.6 : 8.6 + rng() * 2.4;
        const d = isApt ? 9.2 + rng() * 2.6 : 8.2 + rng() * 2.4;
        const h = isApt ? 12.5 + rng() * 11.5 : 5.8 + rng() * 3.4;

        if (doesFootprintClearRoadsAndAlleys(px, pz, w * 0.5 + 0.6, d * 0.5 + 0.6, 2.2)) {
          const rotY = Math.abs(sx) > 0 && rng() < 0.5 ? (sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : sz > 0 ? 0 : Math.PI;
          const wallColor = isApt
            ? APT_WALLS[Math.floor(rng() * APT_WALLS.length)]
            : SHOP_WALLS[Math.floor(rng() * SHOP_WALLS.length)];
          const awningColor = AWNING_COLORS[Math.floor(rng() * AWNING_COLORS.length)];
          const hasChimney = !isApt || rng() < 0.55;

          buildings.push({
            id: `bldg-${bId++}`,
            district,
            kind: isApt ? 'apartment' : 'storefront',
            x: px,
            z: pz,
            w,
            d,
            h,
            rotY,
            wallColor,
            accentColor: '#3a3430',
            awningColor,
            hasAwning: !isApt && rng() < 0.85,
            hasChimney,
          });
          if (hasChimney) {
            chimneys.push({ x: px + (rng() - 0.5) * 2.2, y: h + 1.45, z: pz + (rng() - 0.5) * 2.2 });
          }
        } else {
          // Open triangular corner plazas near roundabouts/alleys get cozy snow-dusted evergreens!
          if (doesFootprintClearRoadsAndAlleys(px, pz, 1.4, 1.4, 2.0)) {
            pines.push({
              x: px,
              z: pz,
              scale: 0.9 + rng() * 0.5,
              district,
              tint: PINE_TINTS[Math.floor(rng() * PINE_TINTS.length)],
            });
          }
        }
      }

      // Inner courtyard pocket pine trees if clear of alleys
      for (let t = 0; t < 2; t++) {
        const tx = midX + (rng() - 0.5) * 5.0;
        const tz = midZ + (rng() - 0.5) * 5.0;
        if (doesFootprintClearRoadsAndAlleys(tx, tz, 1.1, 1.1, 1.8)) {
          pines.push({
            x: tx,
            z: tz,
            scale: 0.8 + rng() * 0.45,
            district,
            tint: PINE_TINTS[Math.floor(rng() * PINE_TINTS.length)],
          });
        }
      }
    }
  }

  // Roundabout island evergreen groves (skip grand center monument!)
  for (const rb of ROUNDABOUTS) {
    if (rb.isGrand) continue;
    const district = getDistrictAt(rb.x, rb.z);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      pines.push({
        x: rb.x + Math.cos(a) * 2.5,
        z: rb.z + Math.sin(a) * 2.5,
        scale: 0.82 + rng() * 0.35,
        district,
        tint: PINE_TINTS[Math.floor(rng() * PINE_TINTS.length)],
      });
    }
  }

  // Perimeter alpine forest framing the entire 220m × 220m city basin
  for (let i = 0; i < 140; i++) {
    const side = i % 4;
    const along = (rng() * 2 - 1) * 126;
    const out = 104 + rng() * 34;
    const x = side < 2 ? along : side === 2 ? -out : out;
    const z = side < 2 ? (side === 0 ? -out : out) : along;
    if (Math.hypot(x - GARAGE_APRON.x, z - 103.6) < 12) continue;
    if (getRoadSDF(x, z) < 3.5) continue;
    pines.push({
      x,
      z,
      scale: 0.95 + rng() * 0.85,
      district: getDistrictAt(x, z),
      tint: PINE_TINTS[Math.floor(rng() * PINE_TINTS.length)],
    });
  }

  // C. Streetlamps along every avenue curb + warm golden light pools!
  const lampSet = new Set<string>();
  const tryAddLamp = (x: number, z: number, rotY: number) => {
    const key = `${Math.round(x * 0.5)},${Math.round(z * 0.5)}`;
    if (lampSet.has(key)) return;
    if (getRoadSDF(x, z) < 0.95) return;
    lampSet.add(key);
    lamps.push({ x, z, rotY, district: getDistrictAt(x, z) });
  };

  for (const ax of AVENUE_COORDS) {
    const hw = getAvenueHalfWidth(ax);
    for (const segZ of [-72, -56, -28, -16, 16, 28, 56, 72]) {
      tryAddLamp(ax - hw - 1.55, segZ, Math.PI * 0.5);
      tryAddLamp(ax + hw + 1.55, segZ, -Math.PI * 0.5);
    }
  }
  for (const az of AVENUE_COORDS) {
    const hw = getAvenueHalfWidth(az);
    for (const segX of [-72, -56, -28, -16, 16, 28, 56, 72]) {
      tryAddLamp(segX, az - hw - 1.55, 0);
      tryAddLamp(segX, az + hw + 1.55, Math.PI);
    }
  }
  // Warm lamps ringing the central grand roundabout island
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    lamps.push({
      x: Math.cos(a) * 6.0,
      z: Math.sin(a) * 6.0,
      rotY: -a + Math.PI * 0.5,
      district: getDistrictAt(Math.cos(a) * 6.0, Math.sin(a) * 6.0),
    });
  }

  // D. Traffic Lights at key grid intersections (placed cleanly on sidewalks!)
  const signalCoords = [-44, 0, 44];
  for (const ix of signalCoords) {
    for (const iz of signalCoords) {
      if (ix === 0 && iz === 0) continue; // grand roundabout
      if (ix === -44 && iz === 44) continue; // SW roundabout
      if (ix === 44 && iz === -44) continue; // NE roundabout
      const hwx = getAvenueHalfWidth(ix);
      const hwz = getAvenueHalfWidth(iz);
      const corners: Array<[number, number, number]> = [
        [ix - hwx - 1.6, iz - hwz - 1.6, 0],
        [ix + hwx + 1.6, iz + hwz + 1.6, Math.PI],
      ];
      for (const [cx, cz, rotY] of corners) {
        if (getRoadSDF(cx, cz) > 0.8) {
          trafficLights.push({ x: cx, z: cz, rotY, district: getDistrictAt(cx, cz) });
        }
      }
    }
  }

  // E. Bus Stop Shelters along major avenues
  const busCandidates: Array<[number, number, number]> = [
    [-66, -88 - 8.4, 0],
    [66, -88 - 8.4, 0],
    [-66, 88 + 8.4, Math.PI],
    [66, 88 + 8.4, Math.PI],
    [-88 - 8.4, -22, Math.PI * 0.5],
    [-88 - 8.4, 66, Math.PI * 0.5],
    [88 + 8.4, -66, -Math.PI * 0.5],
    [88 + 8.4, 22, -Math.PI * 0.5],
    [0 + 8.4, -26, -Math.PI * 0.5],
    [0 - 8.4, 26, Math.PI * 0.5],
    [-26, 0 - 8.4, 0],
    [26, 0 + 8.4, Math.PI],
  ];
  for (const [bx, bz, rotY] of busCandidates) {
    if (getRoadSDF(bx, bz) > 1.1) {
      busStops.push({ x: bx, z: bz, rotY, district: getDistrictAt(bx, bz) });
    }
  }

  // F. Fire Hydrants near block corners
  for (const ax of AVENUE_COORDS) {
    for (const az of AVENUE_COORDS) {
      if (Math.hypot(ax, az) < 16) continue;
      if ((ax === -44 && az === 44) || (ax === 44 && az === -44)) continue;
      const hwx = getAvenueHalfWidth(ax);
      const hwz = getAvenueHalfWidth(az);
      const hx = ax + hwx + 1.5;
      const hz = az - hwz - 1.5;
      if (Math.abs(hx) < 104 && Math.abs(hz) < 104 && getRoadSDF(hx, hz) > 0.75) {
        hydrants.push({ x: hx, z: hz, rotY: 0, district: getDistrictAt(hx, hz) });
      }
    }
  }

  // G. Parked snow-covered cars tucked cleanly along wide avenue curbs!
  const carAlongZ = (ax: number, side: number, zCenter: number) => {
    const hw = getAvenueHalfWidth(ax);
    const x = ax + side * (hw - 1.35);
    // Avoid blocking alleys or intersections or spawn spots
    if (Math.abs(x - DISTRICTS.se.spawnX) < 6 && Math.abs(zCenter - DISTRICTS.se.spawnZ) < 6) return;
    for (const a of ALLEYS) {
      if (sdSegment(x, zCenter, a.x0, a.z0, a.x1, a.z1) < a.halfW + 3.2) return;
    }
    for (const rb of ROUNDABOUTS) {
      if (Math.hypot(x - rb.x, zCenter - rb.z) < rb.outerR + 4.0) return;
    }
    parkedCars.push({
      x,
      z: zCenter,
      rotY: side > 0 ? 0 : Math.PI,
      district: getDistrictAt(x, zCenter),
      color: CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)],
    });
  };
  const carAlongX = (az: number, side: number, xCenter: number) => {
    const hw = getAvenueHalfWidth(az);
    const z = az + side * (hw - 1.35);
    if (Math.abs(xCenter - DISTRICTS.se.spawnX) < 8 && Math.abs(z - DISTRICTS.se.spawnZ) < 8) return;
    for (const a of ALLEYS) {
      if (sdSegment(xCenter, z, a.x0, a.z0, a.x1, a.z1) < a.halfW + 3.2) return;
    }
    for (const rb of ROUNDABOUTS) {
      if (Math.hypot(xCenter - rb.x, z - rb.z) < rb.outerR + 4.0) return;
    }
    parkedCars.push({
      x: xCenter,
      z,
      rotY: side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5,
      district: getDistrictAt(xCenter, z),
      color: CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)],
    });
  };

  for (const ax of [-88, 0, 88]) {
    for (const zc of [-66, -24, 24, 66]) {
      if (rng() < 0.72) carAlongZ(ax, 1, zc);
      if (rng() < 0.72) carAlongZ(ax, -1, zc + (rng() - 0.5) * 3.0);
    }
  }
  for (const az of [-88, 0, 88]) {
    for (const xc of [-66, -24, 24, 66]) {
      if (rng() < 0.68) carAlongX(az, 1, xc);
      if (rng() < 0.68) carAlongX(az, -1, xc + (rng() - 0.5) * 3.0);
    }
  }

  return { buildings, lamps, trafficLights, busStops, hydrants, parkedCars, pines, chimneys };
}

export const CITY_LAYOUT: CityLayout = generateCityLayout();

// ---------------------------------------------------------------------------
// 4. Spatial Hash Grid for O(1) Solid Building & Obstacle Collisions
// ---------------------------------------------------------------------------

export class SpatialColliderGrid {
  private readonly cellSize = 16;
  private readonly rectBuckets = new Map<string, RectCollider[]>();
  private readonly circleBuckets = new Map<string, CircleCollider[]>();

  constructor(rects: RectCollider[], circles: CircleCollider[]) {
    for (const r of rects) {
      const x0 = Math.floor((r.x - r.hw - 2) / this.cellSize);
      const x1 = Math.floor((r.x + r.hw + 2) / this.cellSize);
      const z0 = Math.floor((r.z - r.hd - 2) / this.cellSize);
      const z1 = Math.floor((r.z + r.hd + 2) / this.cellSize);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const key = `${gx},${gz}`;
          let arr = this.rectBuckets.get(key);
          if (!arr) {
            arr = [];
            this.rectBuckets.set(key, arr);
          }
          arr.push(r);
        }
      }
    }

    for (const c of circles) {
      const x0 = Math.floor((c.x - c.r - 2) / this.cellSize);
      const x1 = Math.floor((c.x + c.r + 2) / this.cellSize);
      const z0 = Math.floor((c.z - c.r - 2) / this.cellSize);
      const z1 = Math.floor((c.z + c.r + 2) / this.cellSize);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const key = `${gx},${gz}`;
          let arr = this.circleBuckets.get(key);
          if (!arr) {
            arr = [];
            this.circleBuckets.set(key, arr);
          }
          arr.push(c);
        }
      }
    }
  }

  queryNearby(x: number, z: number, outRects: RectCollider[], outCircles: CircleCollider[]): void {
    outRects.length = 0;
    outCircles.length = 0;
    const gx = Math.floor(x / this.cellSize);
    const gz = Math.floor(z / this.cellSize);
    const key = `${gx},${gz}`;
    const rb = this.rectBuckets.get(key);
    if (rb) {
      for (let i = 0; i < rb.length; i++) outRects.push(rb[i]);
    }
    const cb = this.circleBuckets.get(key);
    if (cb) {
      for (let i = 0; i < cb.length; i++) outCircles.push(cb[i]);
    }
  }
}

export function buildStaticColliders(): {
  rects: RectCollider[];
  circles: CircleCollider[];
  grid: SpatialColliderGrid;
} {
  const rects: RectCollider[] = [];
  const circles: CircleCollider[] = [];

  for (const b of CITY_LAYOUT.buildings) {
    const rot90 = Math.abs(Math.sin(b.rotY)) > 0.5;
    rects.push({
      id: b.id,
      x: b.x,
      z: b.z,
      hw: (rot90 ? b.d : b.w) * 0.5,
      hd: (rot90 ? b.w : b.d) * 0.5,
      height: b.h,
      kind: b.kind,
      rotation: b.rotY,
    });
  }

  CITY_LAYOUT.busStops.forEach((bs, i) => {
    const rot90 = Math.abs(Math.sin(bs.rotY)) > 0.5;
    rects.push({
      id: `bus-${i}`,
      x: bs.x,
      z: bs.z,
      hw: rot90 ? 0.95 : 1.9,
      hd: rot90 ? 1.9 : 0.95,
      height: 2.6,
      kind: 'busStop',
    });
  });

  CITY_LAYOUT.parkedCars.forEach((car, i) => {
    const rot90 = Math.abs(Math.sin(car.rotY)) > 0.5;
    rects.push({
      id: `car-${i}`,
      x: car.x,
      z: car.z,
      hw: rot90 ? 2.1 : 0.95,
      hd: rot90 ? 0.95 : 2.1,
      height: 1.5,
      kind: 'car',
    });
  });

  ROUNDABOUTS.forEach((rb, i) => {
    circles.push({
      id: `island-${i}`,
      x: rb.x,
      z: rb.z,
      r: rb.islandR,
      kind: rb.isGrand ? 'monument' : 'island',
    });
  });

  CITY_LAYOUT.lamps.forEach((l, i) => {
    circles.push({ id: `lamp-${i}`, x: l.x, z: l.z, r: 0.34, kind: 'lamp' });
  });
  CITY_LAYOUT.trafficLights.forEach((tl, i) => {
    circles.push({ id: `tl-${i}`, x: tl.x, z: tl.z, r: 0.36, kind: 'trafficLight' });
  });
  CITY_LAYOUT.hydrants.forEach((h, i) => {
    circles.push({ id: `hydrant-${i}`, x: h.x, z: h.z, r: 0.28, kind: 'hydrant' });
  });
  CITY_LAYOUT.pines.forEach((p, i) => {
    if (Math.abs(p.x) < 105 && Math.abs(p.z) < 105) {
      circles.push({ id: `pine-${i}`, x: p.x, z: p.z, r: 0.58 * p.scale, kind: 'tree' });
    }
  });

  return { rects, circles, grid: new SpatialColliderGrid(rects, circles) };
}

/**
 * Picks a drivable road coordinate away from parked cars & spawn spots.
 */
export function pickRoadPoint(
  rng: () => number,
  margin = 1.6,
  districtId?: DistrictId
): [number, number] {
  const minX = districtId ? DISTRICTS[districtId].minX + 6 : -94;
  const maxX = districtId ? DISTRICTS[districtId].maxX - 6 : 94;
  const minZ = districtId ? DISTRICTS[districtId].minZ + 6 : -94;
  const maxZ = districtId ? DISTRICTS[districtId].maxZ - 6 : 94;

  for (let attempt = 0; attempt < 120; attempt++) {
    const x = minX + rng() * (maxX - minX);
    const z = minZ + rng() * (maxZ - minZ);
    if (getRoadSDF(x, z) >= -margin) continue;

    // Keep clear of spawn positions
    let blocked = false;
    for (const d of DISTRICT_LIST) {
      if (Math.hypot(x - d.spawnX, z - d.spawnZ) < 7.5) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    // Keep clear of parked cars
    for (let i = 0; i < CITY_LAYOUT.parkedCars.length; i++) {
      const c = CITY_LAYOUT.parkedCars[i];
      if (Math.hypot(x - c.x, z - c.z) < 3.4) {
        blocked = true;
        break;
      }
    }
    if (!blocked) return [x, z];
  }

  return districtId
    ? [DISTRICTS[districtId].spawnX + 12, DISTRICTS[districtId].spawnZ]
    : [22, 44];
}
