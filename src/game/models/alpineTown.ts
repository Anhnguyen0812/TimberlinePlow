import * as THREE from 'three';
import {
  CITY_LAYOUT,
  CityBuildingSpec,
  CurbPropSpec,
  GARAGE_APRON,
  getRoadSDF,
  groundHeightAt,
  PineSpec,
  ROUNDABOUTS,
  SNOW_WORLD_SIZE,
  TOWN_HALF_SIZE,
} from '../townLayout';
import { DistrictId } from '../types';
import { RoadTextureBundle } from '../textures';
import { enhanceSnowMaterial, SnowShaderUniforms } from '../snowSurface';

export interface TownSceneBundle {
  group: THREE.Group;
  chimneyPositions: THREE.Vector3[];
  setSunDirection: (dir: THREE.Vector3) => void;
  dispose: () => void;
}

const DISTRICT_KEYS: DistrictId[] = ['nw', 'ne', 'sw', 'se'];

const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _col = new THREE.Color();

function makeInstanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  count: number,
  castShadow: boolean,
  receiveShadow: boolean
): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  m.frustumCulled = true;
  return m;
}

function finalizeInstanced(m: THREE.InstancedMesh): THREE.InstancedMesh {
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.computeBoundingSphere();
  return m;
}

function buildGrandMonument(
  textures: RoadTextureBundle,
  track: <T extends { dispose: () => void }>(item: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = track(new THREE.MeshStandardMaterial({ color: '#8f8880', map: textures.stoneMap, roughness: 0.88 }));
  const copperMat = track(new THREE.MeshStandardMaterial({ color: '#4f7a6d', roughness: 0.45, metalness: 0.45 }));
  const snowMat = track(new THREE.MeshStandardMaterial({ color: '#f6f3ee', roughness: 0.86 }));
  const clockMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff3d4',
      emissive: '#ffcf78',
      emissiveIntensity: 1.5,
      roughness: 0.35,
    })
  );

  // Raised circular cobblestone island base
  const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(7.35, 7.6, 0.38, 28)), stoneMat);
  plinth.position.y = 0.19;
  plinth.receiveShadow = true;
  g.add(plinth);

  const islandSnow = new THREE.Mesh(track(new THREE.CylinderGeometry(6.85, 7.1, 0.24, 28)), snowMat);
  islandSnow.position.y = 0.42;
  islandSnow.receiveShadow = true;
  g.add(islandSnow);

  // Central clocktower monument
  const towerBase = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 2.2, 3.2)), stoneMat);
  towerBase.position.y = 1.4;
  towerBase.castShadow = true;
  towerBase.receiveShadow = true;
  g.add(towerBase);

  const shaft = new THREE.Mesh(track(new THREE.BoxGeometry(2.5, 9.2, 2.5)), stoneMat);
  shaft.position.y = 6.9;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  const cornice = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.55, 3.2)), stoneMat);
  cornice.position.y = 11.4;
  cornice.castShadow = true;
  g.add(cornice);

  // 4 glowing clock faces
  const faceGeo = track(new THREE.CylinderGeometry(0.88, 0.88, 0.18, 20));
  faceGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(faceGeo, clockMat);
    const a = (i * Math.PI) / 2;
    f.position.set(Math.sin(a) * 1.28, 9.7, Math.cos(a) * 1.28);
    f.rotation.y = a;
    g.add(f);
  }

  // Steep oxidized-copper spire with snow lip
  const spire = new THREE.Mesh(track(new THREE.ConeGeometry(2.15, 5.2, 4)), copperMat);
  spire.position.y = 14.25;
  spire.rotation.y = Math.PI * 0.25;
  spire.castShadow = true;
  g.add(spire);

  const finial = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 10, 10)), track(new THREE.MeshStandardMaterial({ color: '#e6b85c', metalness: 0.85, roughness: 0.25 })));
  finial.position.y = 16.95;
  g.add(finial);

  return g;
}

function buildGarageDepot(
  textures: RoadTextureBundle,
  track: <T extends { dispose: () => void }>(item: T) => T
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(GARAGE_APRON.x, 0, 103.6);
  g.rotation.y = Math.PI;

  const brickMat = track(new THREE.MeshStandardMaterial({ color: '#7e4838', map: textures.stoneMap, roughness: 0.88 }));
  const darkMat = track(new THREE.MeshStandardMaterial({ color: '#2b2420', roughness: 0.8 }));
  const roofMat = track(new THREE.MeshStandardMaterial({ color: '#f3efe8', map: textures.roofSnowMap, roughness: 0.82 }));
  const trimMat = track(new THREE.MeshStandardMaterial({ color: '#e4572e', roughness: 0.45 }));
  const glowMat = track(new THREE.MeshStandardMaterial({ color: '#ffe3a3', emissive: '#f5b041', emissiveIntensity: 1.8 }));

  const hull = new THREE.Mesh(track(new THREE.BoxGeometry(13.8, 5.8, 8.6)), brickMat);
  hull.position.y = 2.9;
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  // Twin open depot bays
  for (const bx of [-3.4, 3.4]) {
    const bay = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 4.1, 0.4)), darkMat);
    bay.position.set(bx, 2.05, 4.25);
    g.add(bay);
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(4.7, 0.35, 0.55)), trimMat);
    bar.position.set(bx, 4.2, 4.3);
    g.add(bar);
    const bayLight = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.22, 0.3)), glowMat);
    bayLight.position.set(bx, 4.55, 4.36);
    g.add(bayLight);
  }

  // Snow-capped parapet roof
  const roof = new THREE.Mesh(track(new THREE.BoxGeometry(14.5, 0.9, 9.2)), roofMat);
  roof.position.y = 6.2;
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Chimney stack
  const chim = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 2.2, 1.1)), brickMat);
  chim.position.set(4.4, 7.1, -0.9);
  chim.castShadow = true;
  g.add(chim);

  return g;
}

/**
 * Builds the sprawling 220m × 220m interconnected winter metro city using
 * quadrant-chunked THREE.InstancedMesh batches with computed bounding spheres
 * so Three.js automatically frustum-culls off-screen districts at 60 FPS.
 */
export function buildAlpineTown(
  textures: RoadTextureBundle,
  sunDirInit: THREE.Vector3
): TownSceneBundle {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  const snowShaderUniforms: SnowShaderUniforms[] = [];

  // ---------------------------------------------------------------------------
  // 1. Sprawling 580m × 580m Snow Valley Basin + Distant Alpine Peak Ring
  // ---------------------------------------------------------------------------
  const valleySize = 580;
  const valleySegs = 68;
  const terrainGeo = track(new THREE.PlaneGeometry(valleySize, valleySize, valleySegs, valleySegs));
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const h = groundHeightAt(x, z);
    tPos.setY(i, h > 0.05 ? h : -0.18);
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#ecf1f6',
      roughness: 0.78,
      metalness: 0.03,
      clearcoat: 0.22,
      clearcoatRoughness: 0.56,
      envMapIntensity: 1.0,
    })
  );
  snowShaderUniforms.push(enhanceSnowMaterial(terrainMat, textures.snowMicroNormal, sunDirInit, false, 0.14));
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // High-gloss 220m × 220m wet urban road PBR surface (asphalt + crosswalks + cobble roundabouts & alleys)
  const roadGeo = track(new THREE.PlaneGeometry(SNOW_WORLD_SIZE, SNOW_WORLD_SIZE, 1, 1));
  roadGeo.rotateX(-Math.PI / 2);
  const roadMat = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.roadAlbedoMap,
      normalMap: textures.roadNormalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.roadRoughnessMap,
      roughness: 1.0,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.48,
    })
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.position.y = 0.0;
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Secondary neighborhood roundabout raised snow planters
  const curbMat = track(new THREE.MeshStandardMaterial({ color: '#787e88', roughness: 0.84 }));
  const islandSnowMat = track(new THREE.MeshStandardMaterial({ color: '#f3f1ec', roughness: 0.86 }));
  for (const rb of ROUNDABOUTS) {
    if (rb.isGrand) continue;
    const base = new THREE.Mesh(track(new THREE.CylinderGeometry(rb.islandR, rb.islandR + 0.25, 0.36, 22)), curbMat);
    base.position.set(rb.x, 0.18, rb.z);
    base.receiveShadow = true;
    const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(rb.islandR - 0.35, rb.islandR - 0.1, 0.22, 22)), islandSnowMat);
    cap.position.set(rb.x, 0.4, rb.z);
    cap.receiveShadow = true;
    group.add(base, cap);
  }

  // Hero Landmarks
  group.add(buildGrandMonument(textures, track));
  group.add(buildGarageDepot(textures, track));

  // Distant jagged Alpine mountain peak silhouette ring outside the 220m city
  const peakGeo = track(new THREE.ConeGeometry(1, 1, 6));
  const peakMat = track(new THREE.MeshStandardMaterial({ color: '#e8edf2', roughness: 0.9 }));
  const peakCount = 24;
  const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
  for (let i = 0; i < peakCount; i++) {
    const a = (i / peakCount) * Math.PI * 2;
    const dist = 215 + (i % 3) * 28;
    const h = 48 + (i % 4) * 18;
    const r = 38 + (i % 3) * 12;
    _pos.set(Math.cos(a) * dist, h * 0.42, Math.sin(a) * dist);
    _quat.setFromAxisAngle(_yAxis, i * 1.1);
    _scale.set(r, h, r * 0.85);
    _m4.compose(_pos, _quat, _scale);
    peaks.setMatrixAt(i, _m4);
    _col.setHex(i % 2 === 0 ? 0xe6ecf4 : 0xd7e1ed);
    peaks.setColorAt(i, _col);
  }
  finalizeInstanced(peaks);
  peaks.frustumCulled = false;
  group.add(peaks);

  // ---------------------------------------------------------------------------
  // 2. Shared Procedural Geometries & Materials for Instanced City Batches
  // ---------------------------------------------------------------------------
  const unitBoxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const aptMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.aptFacadeMap,
      emissive: '#ffbd5c',
      emissiveMap: textures.aptEmissiveMap,
      emissiveIntensity: 0.95,
      roughness: 0.8,
      metalness: 0.05,
    })
  );
  const shopMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.shopFacadeMap,
      emissive: '#ffc86a',
      emissiveMap: textures.shopEmissiveMap,
      emissiveIntensity: 1.28,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  const snowRoofMat = track(new THREE.MeshStandardMaterial({ color: '#f4f2ec', map: textures.roofSnowMap, roughness: 0.85 }));
  const corniceMat = track(new THREE.MeshStandardMaterial({ color: '#453e38', roughness: 0.72 }));
  const awningMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.awningStripeMap,
      roughness: 0.65,
    })
  );
  const chimneyMat = track(new THREE.MeshStandardMaterial({ color: '#6b473a', roughness: 0.88 }));

  // Streetlamp parts
  const ironMat = track(new THREE.MeshStandardMaterial({ color: '#272b30', roughness: 0.45, metalness: 0.65 }));
  const lampGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff1c9',
      emissive: '#ffbe55',
      emissiveIntensity: 2.2,
      roughness: 0.25,
    })
  );
  const poolGeo = track(new THREE.PlaneGeometry(8.8, 8.8));
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.lightPoolTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const poleGeo = track(new THREE.CylinderGeometry(0.11, 0.16, 5.2, 8));
  const armGeo = track(new THREE.BoxGeometry(0.12, 0.12, 1.35));
  const globeGeo = track(new THREE.SphereGeometry(0.26, 8, 8));

  // Traffic light parts
  const tlPoleGeo = track(new THREE.CylinderGeometry(0.12, 0.16, 5.4, 8));
  const tlArmGeo = track(new THREE.BoxGeometry(3.2, 0.14, 0.14));
  const tlBoxGeo = track(new THREE.BoxGeometry(0.46, 1.25, 0.36));
  const tlRedMat = track(new THREE.MeshBasicMaterial({ color: '#ff4d4d' }));
  const tlGreenMat = track(new THREE.MeshBasicMaterial({ color: '#47e588' }));
  const tlLensGeo = track(new THREE.SphereGeometry(0.12, 6, 6));

  // Bus stop shelter parts
  const glassMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b4d0e6',
      transparent: true,
      opacity: 0.48,
      roughness: 0.15,
      metalness: 0.25,
    })
  );
  const benchMat = track(new THREE.MeshStandardMaterial({ color: '#7a5234', map: textures.woodMap, roughness: 0.78 }));

  // Fire hydrant parts
  const hydrantMat = track(new THREE.MeshStandardMaterial({ color: '#c43227', roughness: 0.42, metalness: 0.3 }));
  const hydBodyGeo = track(new THREE.CylinderGeometry(0.18, 0.21, 0.78, 8));
  const hydCapGeo = track(new THREE.SphereGeometry(0.2, 8, 6));

  // Parked snow-covered car parts
  const carPaintMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.42, metalness: 0.35 }));
  const carGlassMat = track(new THREE.MeshStandardMaterial({ color: '#243242', roughness: 0.18, metalness: 0.45 }));
  const carTireMat = track(new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.88 }));

  // Pine tree parts
  const trunkGeo = track(new THREE.CylinderGeometry(0.26, 0.38, 1.8, 6));
  const trunkMat = track(new THREE.MeshStandardMaterial({ color: '#583f2e', roughness: 0.92 }));
  const coneBotGeo = track(new THREE.ConeGeometry(1.9, 3.0, 7));
  const coneTopGeo = track(new THREE.ConeGeometry(1.35, 2.7, 7));
  const pineMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 }));
  const pineSnowGeo = track(new THREE.ConeGeometry(1.18, 1.05, 7));

  // ---------------------------------------------------------------------------
  // 3. Build Quadrant-Chunked InstancedMesh Groups for Frustum Culling
  // ---------------------------------------------------------------------------
  for (const dk of DISTRICT_KEYS) {
    const chunk = new THREE.Group();
    chunk.name = `district-${dk}`;

    const apts: CityBuildingSpec[] = [];
    const shops: CityBuildingSpec[] = [];
    for (const b of CITY_LAYOUT.buildings) {
      if (b.district !== dk || b.kind === 'garage') continue;
      if (b.kind === 'apartment') apts.push(b);
      else shops.push(b);
    }

    // Multi-story apartments
    if (apts.length > 0) {
      const mBody = makeInstanced(unitBoxGeo, aptMat, apts.length, true, true);
      const mRoof = makeInstanced(unitBoxGeo, snowRoofMat, apts.length, false, true);
      const mTrim = makeInstanced(unitBoxGeo, corniceMat, apts.length, false, true);
      const chimneysList = apts.filter((a) => a.hasChimney);
      const mChim = chimneysList.length > 0 ? makeInstanced(unitBoxGeo, chimneyMat, chimneysList.length, true, false) : null;
      let ci = 0;

      for (let i = 0; i < apts.length; i++) {
        const b = apts[i];
        _quat.setFromAxisAngle(_yAxis, b.rotY);

        _pos.set(b.x, b.h * 0.5, b.z);
        _scale.set(b.w, b.h, b.d);
        _m4.compose(_pos, _quat, _scale);
        mBody.setMatrixAt(i, _m4);
        _col.set(b.wallColor);
        mBody.setColorAt(i, _col);

        _pos.set(b.x, b.h + 0.35, b.z);
        _scale.set(b.w + 0.55, 0.72, b.d + 0.55);
        _m4.compose(_pos, _quat, _scale);
        mRoof.setMatrixAt(i, _m4);

        _pos.set(b.x, b.h - 0.15, b.z);
        _scale.set(b.w + 0.4, 0.5, b.d + 0.4);
        _m4.compose(_pos, _quat, _scale);
        mTrim.setMatrixAt(i, _m4);

        if (mChim && b.hasChimney) {
          _pos.set(b.x + 1.4, b.h + 1.15, b.z - 1.1);
          _scale.set(0.95, 1.8, 0.95);
          _m4.compose(_pos, _quat, _scale);
          mChim.setMatrixAt(ci++, _m4);
        }
      }
      chunk.add(finalizeInstanced(mBody), finalizeInstanced(mRoof), finalizeInstanced(mTrim));
      if (mChim) chunk.add(finalizeInstanced(mChim));
    }

    // Cozy brick storefronts & cafes with glowing display windows & striped awnings
    if (shops.length > 0) {
      const mBody = makeInstanced(unitBoxGeo, shopMat, shops.length, true, true);
      const mRoof = makeInstanced(unitBoxGeo, snowRoofMat, shops.length, false, true);
      const awningsList = shops.filter((s) => s.hasAwning);
      const mAwn = awningsList.length > 0 ? makeInstanced(unitBoxGeo, awningMat, awningsList.length, true, false) : null;
      let ai = 0;

      for (let i = 0; i < shops.length; i++) {
        const b = shops[i];
        _quat.setFromAxisAngle(_yAxis, b.rotY);

        _pos.set(b.x, b.h * 0.5, b.z);
        _scale.set(b.w, b.h, b.d);
        _m4.compose(_pos, _quat, _scale);
        mBody.setMatrixAt(i, _m4);
        _col.set(b.wallColor);
        mBody.setColorAt(i, _col);

        _pos.set(b.x, b.h + 0.34, b.z);
        _scale.set(b.w + 0.65, 0.68, b.d + 0.65);
        _m4.compose(_pos, _quat, _scale);
        mRoof.setMatrixAt(i, _m4);

        if (mAwn && b.hasAwning) {
          const fx = Math.sin(b.rotY) * (b.d * 0.5 + 0.62);
          const fz = Math.cos(b.rotY) * (b.d * 0.5 + 0.62);
          _pos.set(b.x + fx, 3.05, b.z + fz);
          const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, b.rotY, 0, 'YXZ'));
          _scale.set(b.w * 0.86, 0.24, 1.35);
          _m4.compose(_pos, tilt, _scale);
          mAwn.setMatrixAt(ai, _m4);
          _col.set(b.awningColor);
          mAwn.setColorAt(ai, _col);
          ai++;
        }
      }
      chunk.add(finalizeInstanced(mBody), finalizeInstanced(mRoof));
      if (mAwn) chunk.add(finalizeInstanced(mAwn));
    }

    // Streetlamps + warm golden ground light pools
    const dLamps: CurbPropSpec[] = CITY_LAYOUT.lamps.filter((l) => l.district === dk);
    if (dLamps.length > 0) {
      const mPole = makeInstanced(poleGeo, ironMat, dLamps.length, true, false);
      const mArm = makeInstanced(armGeo, ironMat, dLamps.length, false, false);
      const mGlobe = makeInstanced(globeGeo, lampGlowMat, dLamps.length, false, false);
      const mPool = makeInstanced(poolGeo, poolMat, dLamps.length, false, false);
      mPool.renderOrder = 3;

      for (let i = 0; i < dLamps.length; i++) {
        const l = dLamps[i];
        _quat.setFromAxisAngle(_yAxis, l.rotY);

        _pos.set(l.x, 2.6, l.z);
        _scale.set(1, 1, 1);
        _m4.compose(_pos, _quat, _scale);
        mPole.setMatrixAt(i, _m4);

        const fx = Math.sin(l.rotY) * 0.56;
        const fz = Math.cos(l.rotY) * 0.56;
        _pos.set(l.x + fx, 5.15, l.z + fz);
        _m4.compose(_pos, _quat, _scale);
        mArm.setMatrixAt(i, _m4);

        _pos.set(l.x + Math.sin(l.rotY) * 1.15, 4.92, l.z + Math.cos(l.rotY) * 1.15);
        _m4.compose(_pos, _quat, _scale);
        mGlobe.setMatrixAt(i, _m4);

        _pos.set(l.x + Math.sin(l.rotY) * 1.3, 0.08, l.z + Math.cos(l.rotY) * 1.3);
        _quat.identity();
        _m4.compose(_pos, _quat, _scale);
        mPool.setMatrixAt(i, _m4);
      }
      chunk.add(finalizeInstanced(mPole), finalizeInstanced(mArm), finalizeInstanced(mGlobe), finalizeInstanced(mPool));
    }

    // Traffic Lights
    const dTls: CurbPropSpec[] = CITY_LAYOUT.trafficLights.filter((t) => t.district === dk);
    if (dTls.length > 0) {
      const mPole = makeInstanced(tlPoleGeo, ironMat, dTls.length, true, false);
      const mArm = makeInstanced(tlArmGeo, ironMat, dTls.length, false, false);
      const mBox = makeInstanced(tlBoxGeo, ironMat, dTls.length, false, false);
      const mRed = makeInstanced(tlLensGeo, tlRedMat, dTls.length, false, false);
      const mGreen = makeInstanced(tlLensGeo, tlGreenMat, dTls.length, false, false);

      for (let i = 0; i < dTls.length; i++) {
        const tl = dTls[i];
        _quat.setFromAxisAngle(_yAxis, tl.rotY);
        const rx = Math.cos(tl.rotY);
        const rz = -Math.sin(tl.rotY);
        _scale.set(1, 1, 1);

        _pos.set(tl.x, 2.7, tl.z);
        _m4.compose(_pos, _quat, _scale);
        mPole.setMatrixAt(i, _m4);

        _pos.set(tl.x + rx * 1.45, 5.25, tl.z + rz * 1.45);
        _m4.compose(_pos, _quat, _scale);
        mArm.setMatrixAt(i, _m4);

        _pos.set(tl.x + rx * 2.55, 4.95, tl.z + rz * 2.55);
        _m4.compose(_pos, _quat, _scale);
        mBox.setMatrixAt(i, _m4);

        _pos.set(tl.x + rx * 2.55, 5.28, tl.z + rz * 2.55);
        _m4.compose(_pos, _quat, _scale);
        mRed.setMatrixAt(i, _m4);

        _pos.set(tl.x + rx * 2.55, 4.62, tl.z + rz * 2.55);
        _m4.compose(_pos, _quat, _scale);
        mGreen.setMatrixAt(i, _m4);
      }
      chunk.add(
        finalizeInstanced(mPole),
        finalizeInstanced(mArm),
        finalizeInstanced(mBox),
        finalizeInstanced(mRed),
        finalizeInstanced(mGreen)
      );
    }

    // Bus Stop Shelters
    const dStops: CurbPropSpec[] = CITY_LAYOUT.busStops.filter((s) => s.district === dk);
    if (dStops.length > 0) {
      const mRoof = makeInstanced(unitBoxGeo, snowRoofMat, dStops.length, true, true);
      const mGlass = makeInstanced(unitBoxGeo, glassMat, dStops.length, false, false);
      const mBench = makeInstanced(unitBoxGeo, benchMat, dStops.length, false, true);
      const mPost = makeInstanced(unitBoxGeo, ironMat, dStops.length * 2, true, false);
      let pi = 0;

      for (let i = 0; i < dStops.length; i++) {
        const bs = dStops[i];
        _quat.setFromAxisAngle(_yAxis, bs.rotY);
        const rx = Math.cos(bs.rotY);
        const rz = -Math.sin(bs.rotY);
        const fx = Math.sin(bs.rotY);
        const fz = Math.cos(bs.rotY);

        _pos.set(bs.x, 2.58, bs.z);
        _scale.set(3.8, 0.28, 1.85);
        _m4.compose(_pos, _quat, _scale);
        mRoof.setMatrixAt(i, _m4);

        _pos.set(bs.x - fx * 0.72, 1.28, bs.z - fz * 0.72);
        _scale.set(3.5, 2.25, 0.12);
        _m4.compose(_pos, _quat, _scale);
        mGlass.setMatrixAt(i, _m4);

        _pos.set(bs.x - fx * 0.35, 0.56, bs.z - fz * 0.35);
        _scale.set(2.6, 0.14, 0.56);
        _m4.compose(_pos, _quat, _scale);
        mBench.setMatrixAt(i, _m4);

        for (const s of [-1.65, 1.65]) {
          _pos.set(bs.x + rx * s, 1.25, bs.z + rz * s);
          _scale.set(0.14, 2.5, 0.14);
          _m4.compose(_pos, _quat, _scale);
          mPost.setMatrixAt(pi++, _m4);
        }
      }
      chunk.add(finalizeInstanced(mRoof), finalizeInstanced(mGlass), finalizeInstanced(mBench), finalizeInstanced(mPost));
    }

    // Fire Hydrants
    const dHyd: CurbPropSpec[] = CITY_LAYOUT.hydrants.filter((h) => h.district === dk);
    if (dHyd.length > 0) {
      const mBody = makeInstanced(hydBodyGeo, hydrantMat, dHyd.length, true, false);
      const mCap = makeInstanced(hydCapGeo, hydrantMat, dHyd.length, false, false);
      for (let i = 0; i < dHyd.length; i++) {
        const h = dHyd[i];
        _quat.identity();
        _scale.set(1, 1, 1);
        _pos.set(h.x, 0.39, h.z);
        _m4.compose(_pos, _quat, _scale);
        mBody.setMatrixAt(i, _m4);
        _pos.set(h.x, 0.78, h.z);
        _m4.compose(_pos, _quat, _scale);
        mCap.setMatrixAt(i, _m4);
      }
      chunk.add(finalizeInstanced(mBody), finalizeInstanced(mCap));
    }

    // Parked Snow-Covered Cars
    const dCars: CurbPropSpec[] = CITY_LAYOUT.parkedCars.filter((c) => c.district === dk);
    if (dCars.length > 0) {
      const mBody = makeInstanced(unitBoxGeo, carPaintMat, dCars.length, true, true);
      const mCabin = makeInstanced(unitBoxGeo, carGlassMat, dCars.length, false, false);
      const mSnow = makeInstanced(unitBoxGeo, snowRoofMat, dCars.length, false, true);
      const mWheel = makeInstanced(unitBoxGeo, carTireMat, dCars.length * 4, false, false);
      let wi = 0;

      for (let i = 0; i < dCars.length; i++) {
        const car = dCars[i];
        _quat.setFromAxisAngle(_yAxis, car.rotY);
        const rx = Math.cos(car.rotY);
        const rz = -Math.sin(car.rotY);
        const fx = Math.sin(car.rotY);
        const fz = Math.cos(car.rotY);

        _pos.set(car.x, 0.56, car.z);
        _scale.set(1.86, 0.74, 4.18);
        _m4.compose(_pos, _quat, _scale);
        mBody.setMatrixAt(i, _m4);
        _col.set(car.color || '#4a5568');
        mBody.setColorAt(i, _col);

        _pos.set(car.x - fx * 0.16, 1.16, car.z - fz * 0.16);
        _scale.set(1.62, 0.58, 2.24);
        _m4.compose(_pos, _quat, _scale);
        mCabin.setMatrixAt(i, _m4);

        // Sculpted thick snow blanket sitting across roof, hood, & trunk!
        _pos.set(car.x - fx * 0.14, 1.48, car.z - fz * 0.14);
        _scale.set(1.6, 0.24, 2.15);
        _m4.compose(_pos, _quat, _scale);
        mSnow.setMatrixAt(i, _m4);

        for (const [wx, wz] of [
          [-0.86, 1.25],
          [0.86, 1.25],
          [-0.86, -1.25],
          [0.86, -1.25],
        ]) {
          _pos.set(car.x + rx * wx + fx * wz, 0.3, car.z + rz * wx + fz * wz);
          _scale.set(0.32, 0.6, 0.64);
          _m4.compose(_pos, _quat, _scale);
          mWheel.setMatrixAt(wi++, _m4);
        }
      }
      chunk.add(
        finalizeInstanced(mBody),
        finalizeInstanced(mCabin),
        finalizeInstanced(mSnow),
        finalizeInstanced(mWheel)
      );
    }

    // Alpine Pine Trees (courtyards, roundabout islands, & perimeter forest)
    const dPines: PineSpec[] = CITY_LAYOUT.pines.filter((p) => p.district === dk);
    if (dPines.length > 0) {
      const mTrunk = makeInstanced(trunkGeo, trunkMat, dPines.length, true, false);
      const mBot = makeInstanced(coneBotGeo, pineMat, dPines.length, true, true);
      const mTop = makeInstanced(coneTopGeo, pineMat, dPines.length, true, true);
      const mCap = makeInstanced(pineSnowGeo, snowRoofMat, dPines.length, false, true);

      for (let i = 0; i < dPines.length; i++) {
        const p = dPines[i];
        const y0 = groundHeightAt(p.x, p.z);
        const s = p.scale;
        _quat.setFromAxisAngle(_yAxis, i * 0.7);
        _scale.set(s, s, s);

        _pos.set(p.x, y0 + 0.9 * s, p.z);
        _m4.compose(_pos, _quat, _scale);
        mTrunk.setMatrixAt(i, _m4);

        _pos.set(p.x, y0 + 2.6 * s, p.z);
        _m4.compose(_pos, _quat, _scale);
        mBot.setMatrixAt(i, _m4);
        _col.set(p.tint);
        mBot.setColorAt(i, _col);

        _pos.set(p.x, y0 + 4.4 * s, p.z);
        _m4.compose(_pos, _quat, _scale);
        mTop.setMatrixAt(i, _m4);
        mTop.setColorAt(i, _col);

        _pos.set(p.x, y0 + 5.35 * s, p.z);
        _m4.compose(_pos, _quat, _scale);
        mCap.setMatrixAt(i, _m4);
      }
      chunk.add(
        finalizeInstanced(mTrunk),
        finalizeInstanced(mBot),
        finalizeInstanced(mTop),
        finalizeInstanced(mCap)
      );
    }

    group.add(chunk);
  }

  return {
    group,
    chimneyPositions: CITY_LAYOUT.chimneys.map((c) => new THREE.Vector3(c.x, c.y, c.z)),
    setSunDirection(dir: THREE.Vector3) {
      for (const u of snowShaderUniforms) {
        u.uSunDir.value.copy(dir).normalize();
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
