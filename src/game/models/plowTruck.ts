import * as THREE from 'three';
import { UpgradeLevels } from '../types';
import { getTruckStats } from '../upgrades';
import { RoadTextureBundle } from '../textures';

export interface PlowTruckRig {
  root: THREE.Group; // world position + heading
  body: THREE.Group; // suspension roll/pitch/squash-stretch
  bladeGroup: THREE.Group; // scales width with Steel Blade upgrade
  bladeWorldCenterOffset: number; // forward distance from root origin to blade center
  beaconSpinner: THREE.Group;
  beaconLights: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  wheels: THREE.Mesh[];
  exhaustFlames: THREE.Mesh[];
  exhaustStacks: THREE.Group;
  exhaustTips: THREE.Object3D[];
  wheelContactAnchors: THREE.Object3D[];
  bladeDischargeAnchor: THREE.Object3D;
  saltUnit: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
  tailLightMat: THREE.MeshStandardMaterial;
  applyUpgrades: (upgrades: UpgradeLevels) => void;
  setFlash: (amount: number) => void;
  setBraking: (active: boolean) => void;
  updateDetails: (dt: number, speed: number, saltActive: boolean) => void;
  dispose: () => void;
}

function createHazardStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2ae2e';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = '#1f2328';
  const stripeW = 36;
  for (let x = -c.height; x < c.width + c.height; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, c.height);
    ctx.lineTo(x + stripeW, c.height);
    ctx.lineTo(x + stripeW + c.height, 0);
    ctx.lineTo(x + c.height, 0);
    ctx.closePath();
    ctx.fill();
  }
  // Crisp thin top/bottom steel trim borders
  ctx.fillStyle = '#2d323a';
  ctx.fillRect(0, 0, c.width, 8);
  ctx.fillRect(0, c.height - 8, c.width, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(1.6, 1);
  return tex;
}

function createDiamondPlateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#474d56';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#6c7480';
  for (let y = 8; y < 128; y += 16) {
    for (let x = 8; x < 128; x += 16) {
      ctx.save();
      ctx.translate(x + ((y / 16) % 2) * 8, y);
      ctx.rotate(((x + y) / 16) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4);
      ctx.fillRect(-4, -1.5, 8, 3);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createGrilleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#191c22';
  ctx.fillRect(0, 0, 256, 128);
  // Subtle mesh lattice
  ctx.strokeStyle = '#333842';
  ctx.lineWidth = 3;
  for (let y = 0; y < 128; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let x = 0; x < 256; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVolumetricConeMaterial(colorHex: string, peakOpacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: peakOpacity },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        // vUv.y = 1 near headlight lens apex, 0 at far open cone end
        float axial = smoothstep(0.0, 0.78, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        // Soft edge Fresnel fade so volumetric cone never shows crisp geometry edges
        float rim = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.35);
        float alpha = axial * rim * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

export function createPlowTruck(textures: RoadTextureBundle): PlowTruckRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Procedural truck surface textures
  const hazardTex = track(createHazardStripeTexture());
  const diamondTex = track(createDiamondPlateTexture());
  const grilleTex = track(createGrilleTexture());

  // Materials (calibrated PBR contrast across painted steel, rubber, glass, chrome & diamond plate)
  const cabPaintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#d94d26',
      roughness: 0.3,
      metalness: 0.28,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    })
  );
  const accentCreamMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#f2e8d8',
      roughness: 0.38,
      metalness: 0.12,
      clearcoat: 0.45,
    })
  );
  const heavySteelMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2c313a',
      roughness: 0.62,
      metalness: 0.64,
    })
  );
  const diamondPlateMat = track(
    new THREE.MeshStandardMaterial({
      color: '#6b727d',
      map: diamondTex,
      roughness: 0.44,
      metalness: 0.78,
    })
  );
  const bladeYellowMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#efa62c',
      roughness: 0.34,
      metalness: 0.35,
      clearcoat: 0.35,
    })
  );
  const hazardMat = track(
    new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.42,
      metalness: 0.2,
    })
  );
  const cuttingEdgeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#dde2e8',
      roughness: 0.22,
      metalness: 0.9,
    })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#eef2f6',
      roughness: 0.14,
      metalness: 0.95,
    })
  );
  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1e2126',
      roughness: 0.93,
      metalness: 0.04,
    })
  );
  const tintGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#1d2f42',
      roughness: 0.07,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.55,
    })
  );
  const mirrorGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: '#c9d9ea',
      roughness: 0.05,
      metalness: 0.95,
    })
  );
  const woodRailMat = track(
    new THREE.MeshStandardMaterial({
      color: '#9c6842',
      map: textures.woodMap,
      roughness: 0.8,
      metalness: 0.04,
    })
  );
  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff6d6',
      emissive: '#ffcf6b',
      emissiveIntensity: 2.3,
      roughness: 0.12,
    })
  );
  const fogLightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffe5a3',
      emissive: '#f7a936',
      emissiveIntensity: 1.6,
      roughness: 0.16,
    })
  );
  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b82518',
      emissive: '#e62e1e',
      emissiveIntensity: 0.65,
      roughness: 0.18,
    })
  );
  const reverseLightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#e5e9ed',
      emissive: '#cbd5e1',
      emissiveIntensity: 0.35,
      roughness: 0.2,
    })
  );
  const amberMarkerMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f7a928',
      emissive: '#f59e0b',
      emissiveIntensity: 1.55,
      roughness: 0.2,
    })
  );

  // Soft radial contact shadow directly beneath chassis
  const shadowGeo = track(new THREE.PlaneGeometry(3.8, 5.8));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.softShadowTex,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.05, 0.28);
  root.add(contactShadow);

  // ---------------------------------------------------------------------------
  // 1. HEAVY-DUTY LADDER FRAME CHASSIS, BUMPERS, STEPS & FUEL TANKS
  // ---------------------------------------------------------------------------
  for (const fx of [-0.52, 0.52]) {
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.28, 4.15)), heavySteelMat);
    rail.position.set(fx, 0.56, -0.05);
    rail.castShadow = true;
    rail.receiveShadow = true;
    body.add(rail);
  }
  const crossMember = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.22, 3.6)), heavySteelMat);
  crossMember.position.set(0, 0.58, -0.1);
  crossMember.castShadow = true;
  body.add(crossMember);

  // Heavy cylindrical diesel fuel tank under cab sides + diamond-plate entry steps
  const tankGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.88, 12));
  tankGeo.rotateX(Math.PI / 2);
  for (const sx of [-0.88, 0.88]) {
    const tank = new THREE.Mesh(tankGeo, chromeMat);
    tank.position.set(sx, 0.54, 0.04);
    tank.castShadow = true;
    const step = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.07, 0.96)), diamondPlateMat);
    step.position.set(sx * 1.07, 0.44, 0.16);
    step.castShadow = true;
    body.add(tank, step);
  }

  // Heavy front steel bumper with tow shackles & fog lights
  const frontBumper = new THREE.Mesh(track(new THREE.BoxGeometry(2.06, 0.34, 0.3)), heavySteelMat);
  frontBumper.position.set(0, 0.64, 1.82);
  frontBumper.castShadow = true;
  frontBumper.receiveShadow = true;
  body.add(frontBumper);

  const towHookGeo = track(new THREE.TorusGeometry(0.085, 0.025, 6, 12));
  for (const tx of [-0.52, 0.52]) {
    const hook = new THREE.Mesh(towHookGeo, bladeYellowMat);
    hook.position.set(tx, 0.58, 1.98);
    body.add(hook);
  }

  // ---------------------------------------------------------------------------
  // 2. DISTINCT SCULPTED UTILITY CAB, HOOD, GRILLE, WINDOWS & SIDE MIRRORS
  // ---------------------------------------------------------------------------
  // Engine hood with crisp beveled chamfer
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(0, 0);
  hoodShape.lineTo(1.22, 0);
  hoodShape.lineTo(1.22, 0.62);
  hoodShape.quadraticCurveTo(1.2, 0.78, 1.02, 0.8);
  hoodShape.lineTo(0, 0.86);
  hoodShape.closePath();

  const hoodGeo = track(
    new THREE.ExtrudeGeometry(hoodShape, {
      depth: 1.32,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.06,
      bevelSegments: 3,
    })
  );
  hoodGeo.translate(0, 0, -0.66);
  hoodGeo.rotateY(-Math.PI / 2);
  const hoodMesh = new THREE.Mesh(hoodGeo, cabPaintMat);
  hoodMesh.position.set(0, 0.72, 0.56);
  hoodMesh.castShadow = true;
  hoodMesh.receiveShadow = true;
  body.add(hoodMesh);

  // Subtle raised hood power bulge
  const hoodRidge = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.1, 0.94)), accentCreamMat);
  hoodRidge.position.set(0, 1.54, 1.12);
  hoodRidge.rotation.x = 0.05;
  hoodRidge.castShadow = true;
  body.add(hoodRidge);

  // Flared front heavy fenders wrapping over front wheels
  const fenderGeo = track(new THREE.BoxGeometry(0.42, 0.24, 1.2));
  for (const sx of [-0.88, 0.88]) {
    const fender = new THREE.Mesh(fenderGeo, cabPaintMat);
    fender.position.set(sx, 0.99, 1.12);
    fender.castShadow = true;
    const lip = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.09, 1.24)), heavySteelMat);
    lip.position.set(sx, 0.86, 1.12);
    body.add(fender, lip);
  }

  // Deep Commercial Chrome Grille + Dark Mesh Backing
  const grilleFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.62, 0.12)), chromeMat);
  grilleFrame.position.set(0, 1.16, 1.82);
  const grilleCore = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.04, 0.5, 0.1)),
    track(new THREE.MeshStandardMaterial({ map: grilleTex, roughness: 0.6, metalness: 0.5 }))
  );
  grilleCore.position.set(0, 1.16, 1.85);
  body.add(grilleFrame, grilleCore);
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(track(new THREE.BoxGeometry(1.02, 0.04, 0.04)), chromeMat);
    slat.position.set(0, 0.97 + i * 0.125, 1.9);
    body.add(slat);
  }

  // Main Cab Body (distinct separate tall cabin behind the hood!)
  const cabShape = new THREE.Shape();
  cabShape.moveTo(-0.56, 0);
  cabShape.lineTo(0.68, 0);
  cabShape.lineTo(0.68, 0.84);
  cabShape.lineTo(0.42, 1.58); // raked windshield A-pillar
  cabShape.quadraticCurveTo(0.36, 1.72, 0.18, 1.72);
  cabShape.lineTo(-0.46, 1.72);
  cabShape.quadraticCurveTo(-0.58, 1.71, -0.58, 1.56);
  cabShape.lineTo(-0.58, 0);
  cabShape.closePath();

  const cabGeo = track(
    new THREE.ExtrudeGeometry(cabShape, {
      depth: 1.72,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.06,
      bevelSegments: 3,
    })
  );
  cabGeo.translate(0, 0, -0.86);
  cabGeo.rotateY(-Math.PI / 2);
  const cabMesh = new THREE.Mesh(cabGeo, cabPaintMat);
  cabMesh.position.set(0, 0.72, 0.02);
  cabMesh.castShadow = true;
  cabMesh.receiveShadow = true;
  body.add(cabMesh);

  // Cream painted upper cab accent cap + sun visor brow
  const roofCap = new THREE.Mesh(track(new THREE.BoxGeometry(1.68, 0.12, 0.94)), accentCreamMat);
  roofCap.position.set(0, 2.5, 0.08);
  roofCap.castShadow = true;
  const sunVisor = new THREE.Mesh(track(new THREE.BoxGeometry(1.74, 0.08, 0.34)), heavySteelMat);
  sunVisor.position.set(0, 2.38, 0.64);
  sunVisor.rotation.x = 0.25;
  sunVisor.castShadow = true;
  body.add(roofCap, sunVisor);

  // 5 Amber cab-roof clearance marker lights
  const markerGeo = track(new THREE.BoxGeometry(0.11, 0.07, 0.09));
  for (const mx of [-0.62, -0.31, 0, 0.31, 0.62]) {
    const marker = new THREE.Mesh(markerGeo, amberMarkerMat);
    marker.position.set(mx, 2.57, 0.44);
    body.add(marker);
  }

  // Door handle accents & cream stripe band along cab sides
  for (const sx of [-0.94, 0.94]) {
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.1, 1.18)), accentCreamMat);
    stripe.position.set(sx, 1.46, 0.06);
    const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.06, 0.18)), chromeMat);
    handle.position.set(sx * 1.02, 1.32, -0.18);
    body.add(stripe, handle);
  }

  // Tinted Glass Windows: Windshield + Split Center Bar + Wipers + Side Windows + Rear Cab Glass
  const windshield = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.62, 0.07)), tintGlassMat);
  windshield.position.set(0, 1.98, 0.56);
  windshield.rotation.x = -0.34;
  body.add(windshield);

  // Dark rubber windshield frame & dual wipers
  const wiperGeo = track(new THREE.BoxGeometry(0.46, 0.03, 0.03));
  for (const wx of [-0.34, 0.3]) {
    const wiper = new THREE.Mesh(wiperGeo, heavySteelMat);
    wiper.position.set(wx, 1.72, 0.72);
    wiper.rotation.set(-0.34, 0, 0.18);
    body.add(wiper);
  }

  // Side cab tinted windows framed in dark rubber pillars
  for (const sx of [-0.93, 0.93]) {
    const sFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.56, 0.88)), heavySteelMat);
    sFrame.position.set(sx, 1.98, 0.04);
    const sPane = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.46, 0.76)), tintGlassMat);
    sPane.position.set(sx, 1.98, 0.04);
    body.add(sFrame, sPane);
  }

  // Rear cab tinted glass window
  const rearWinFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.48, 0.06)), heavySteelMat);
  rearWinFrame.position.set(0, 1.98, -0.57);
  const rearWin = new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 0.38, 0.08)), tintGlassMat);
  rearWin.position.set(0, 1.98, -0.58);
  body.add(rearWinFrame, rearWin);

  // Heavy-duty West Coast Side Mirrors (tubular C-brackets + housing + mirror glass)
  for (const side of [-1, 1]) {
    const mGroup = new THREE.Group();
    const topArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.045, 0.045)), heavySteelMat);
    topArm.position.set(side * 1.08, 2.22, 0.34);
    const botArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.045, 0.045)), heavySteelMat);
    botArm.position.set(side * 1.08, 1.72, 0.34);
    const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.58, 6)), chromeMat);
    rod.position.set(side * 1.24, 1.97, 0.34);
    const housing = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.48, 0.24)), heavySteelMat);
    housing.position.set(side * 1.25, 1.97, 0.32);
    housing.castShadow = true;
    const mirrorFace = new THREE.Mesh(track(new THREE.PlaneGeometry(0.18, 0.4)), mirrorGlassMat);
    mirrorFace.position.set(side * 1.25, 1.97, 0.19);
    mirrorFace.rotation.y = Math.PI;
    // Small convex spot mirror below main pane
    const spotHousing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10)), heavySteelMat);
    spotHousing.rotation.x = Math.PI / 2;
    spotHousing.position.set(side * 1.25, 1.66, 0.32);
    mGroup.add(topArm, botArm, rod, housing, mirrorFace, spotHousing);
    body.add(mGroup);
  }

  // ---------------------------------------------------------------------------
  // 3. GLOWING HEADLIGHTS + VOLUMETRIC LIGHT CONES
  // ---------------------------------------------------------------------------
  const hlPodGeo = track(new THREE.BoxGeometry(0.34, 0.22, 0.14));
  const hlLensGeo = track(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 12));
  hlLensGeo.rotateX(Math.PI / 2);
  const bezelGeo = track(new THREE.TorusGeometry(0.098, 0.022, 8, 14));
  const fogGeo = track(new THREE.CylinderGeometry(0.065, 0.065, 0.08, 10));
  fogGeo.rotateX(Math.PI / 2);

  // Tapered volumetric beam cones projecting forward from both headlights
  const coneGeo = track(new THREE.CylinderGeometry(0.16, 1.45, 7.6, 18, 1, true));
  // Align apex (+Y) to start at headlight and flare outward along +Z forward
  coneGeo.translate(0, -3.8, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = track(createVolumetricConeMaterial('#ffe2a3', 0.26));

  for (const sx of [-0.74, 0.74]) {
    const pod = new THREE.Mesh(hlPodGeo, heavySteelMat);
    pod.position.set(sx, 1.06, 1.79);
    const lens = new THREE.Mesh(hlLensGeo, headlightMat);
    lens.position.set(sx, 1.06, 1.86);
    const bezel = new THREE.Mesh(bezelGeo, chromeMat);
    bezel.position.set(sx, 1.06, 1.87);

    const fog = new THREE.Mesh(fogGeo, fogLightMat);
    fog.position.set(sx * 0.92, 0.62, 1.95);

    const beamCone = new THREE.Mesh(coneGeo, coneMat);
    beamCone.position.set(sx, 1.02, 1.9);
    beamCone.rotation.x = 0.1; // tilt gently toward the snowy road surface
    beamCone.renderOrder = 3;

    body.add(pod, lens, bezel, fog, beamCone);
  }

  // Soft warm ground wash pool projected ahead on the snow
  const beamPoolGeo = track(new THREE.PlaneGeometry(3.4, 7.2));
  beamPoolGeo.rotateX(-Math.PI / 2);
  const beamPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.softShadowTex,
      color: '#ffd98a',
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const headlightPool = new THREE.Mesh(beamPoolGeo, beamPoolMat);
  headlightPool.position.set(0, 0.06, 5.5);
  root.add(headlightPool);

  // ---------------------------------------------------------------------------
  // 4. RUGGED FLATBED, HEADACHE RACK & V-BOX SALT SPREADER
  // ---------------------------------------------------------------------------
  const bedDeck = new THREE.Mesh(track(new THREE.BoxGeometry(2.14, 0.18, 2.08)), diamondPlateMat);
  bedDeck.position.set(0, 0.82, -1.58);
  bedDeck.castShadow = true;
  bedDeck.receiveShadow = true;
  body.add(bedDeck);

  // Steel headache rack behind rear cab window + top work lights
  const rackGroup = new THREE.Group();
  rackGroup.position.set(0, 0.92, -0.62);
  for (const rx of [-0.94, 0.94]) {
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 1.56, 0.1)), heavySteelMat);
    post.position.set(rx, 0.78, 0);
    post.castShadow = true;
    rackGroup.add(post);
  }
  const rackTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.98, 0.1, 0.1)), heavySteelMat);
  rackTop.position.set(0, 1.54, 0);
  const rackMid = new THREE.Mesh(track(new THREE.BoxGeometry(1.96, 0.07, 0.07)), heavySteelMat);
  rackMid.position.set(0, 0.84, 0);
  rackGroup.add(rackTop, rackMid);
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 1.48, 0.04)), heavySteelMat);
    bar.position.set(i * 0.24, 0.76, 0);
    rackGroup.add(bar);
  }
  // Rear-facing amber work lamps on headache rack
  for (const wx of [-0.66, 0.66]) {
    const wLamp = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.14, 0.1)), amberMarkerMat);
    wLamp.position.set(wx, 1.63, -0.06);
    rackGroup.add(wLamp);
  }
  body.add(rackGroup);

  // Heavy timber stake-side bed rails with steel upright stakes
  for (const sx of [-1.02, 1.02]) {
    const topRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.24, 1.98)), woodRailMat);
    topRail.position.set(sx, 1.32, -1.58);
    topRail.castShadow = true;
    const lowRail = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.2, 1.98)), woodRailMat);
    lowRail.position.set(sx, 1.04, -1.58);
    body.add(topRail, lowRail);
    for (const sz of [-0.82, -1.58, -2.36]) {
      const stake = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.62, 0.08)), heavySteelMat);
      stake.position.set(sx, 1.16, sz);
      body.add(stake);
    }
  }

  // Heavy V-Box Salt Hopper sitting inside the flatbed!
  const hopperShape = new THREE.Shape();
  hopperShape.moveTo(-0.34, 0);
  hopperShape.lineTo(0.34, 0);
  hopperShape.lineTo(0.76, 0.86);
  hopperShape.lineTo(-0.76, 0.86);
  hopperShape.closePath();

  const hopperGeo = track(
    new THREE.ExtrudeGeometry(hopperShape, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2,
    })
  );
  hopperGeo.translate(0, 0, -0.78);
  const hopperMesh = new THREE.Mesh(hopperGeo, bladeYellowMat);
  hopperMesh.position.set(0, 0.92, -1.56);
  hopperMesh.castShadow = true;
  hopperMesh.receiveShadow = true;
  body.add(hopperMesh);

  // Structural black side ribs bracing the salt hopper
  for (const rz of [-0.95, -1.56, -2.18]) {
    for (const rs of [-1, 1]) {
      const brace = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.94, 0.08)), heavySteelMat);
      brace.position.set(rs * 0.56, 1.34, rz);
      brace.rotation.z = rs * -0.46;
      body.add(brace);
    }
  }

  // Sculpted crystalline rock-salt mound inside the V-box hopper
  const saltMoundGeo = track(new THREE.SphereGeometry(0.68, 14, 10));
  saltMoundGeo.scale(1.06, 0.42, 1.12);
  const saltMoundMat = track(
    new THREE.MeshStandardMaterial({ color: '#f3f1eb', roughness: 0.94, metalness: 0.0 })
  );
  const saltMound = new THREE.Mesh(saltMoundGeo, saltMoundMat);
  saltMound.position.set(0, 1.76, -1.56);
  saltMound.castShadow = true;
  body.add(saltMound);

  // Rear Salt Spreader Chute + Spinning Rotary Spinner Disk
  const chute = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.62, 0.34)), heavySteelMat);
  chute.position.set(0, 0.94, -2.54);
  chute.rotation.x = -0.18;
  chute.castShadow = true;
  body.add(chute);

  const spinnerDiskGroup = new THREE.Group();
  spinnerDiskGroup.position.set(0, 0.54, -2.66);
  const disk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.3, 0.06, 14)), chromeMat);
  spinnerDiskGroup.add(disk);
  for (let i = 0; i < 6; i++) {
    const fin = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.07, 0.04)), heavySteelMat);
    fin.rotation.y = (i / 6) * Math.PI * 2;
    fin.position.set(Math.cos(fin.rotation.y) * 0.14, 0.05, Math.sin(fin.rotation.y) * 0.14);
    spinnerDiskGroup.add(fin);
  }
  body.add(spinnerDiskGroup);

  // Heated Salt manifold upgrade glow ring (visible at salt upgrade >= 1)
  const saltUnit = new THREE.Group();
  saltUnit.position.set(0, 0.54, -2.66);
  const glowRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.36, 0.045, 8, 18)),
    track(
      new THREE.MeshStandardMaterial({
        color: '#8cd4b0',
        emissive: '#45c78e',
        emissiveIntensity: 1.6,
        roughness: 0.25,
      })
    )
  );
  glowRing.rotation.x = Math.PI / 2;
  saltUnit.add(glowRing);
  saltUnit.visible = false;
  body.add(saltUnit);

  // Heavy Rear Steel Bumper + Dynamic Brake / Tail / Reverse Lights + Warning Strip
  const rearBumper = new THREE.Mesh(track(new THREE.BoxGeometry(2.14, 0.28, 0.22)), heavySteelMat);
  rearBumper.position.set(0, 0.54, -2.64);
  rearBumper.castShadow = true;
  body.add(rearBumper);

  const rearStripe = new THREE.Mesh(track(new THREE.BoxGeometry(1.96, 0.11, 0.04)), hazardMat);
  rearStripe.position.set(0, 0.54, -2.76);
  body.add(rearStripe);

  for (const sx of [-0.82, 0.82]) {
    const tBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.18, 0.08)), heavySteelMat);
    tBox.position.set(sx, 0.78, -2.64);
    const tail = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.12, 0.07)), tailLightMat);
    tail.position.set(sx + (sx > 0 ? 0.04 : -0.04), 0.78, -2.67);
    const rev = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.11, 0.07)), reverseLightMat);
    rev.position.set(sx - (sx > 0 ? 0.09 : -0.09), 0.78, -2.67);
    body.add(tBox, tail, rev);
  }

  // Soft red brake glow bloom washed beneath rear bumper when braking!
  const brakeBloomGeo = track(new THREE.PlaneGeometry(2.4, 2.2));
  brakeBloomGeo.rotateX(-Math.PI / 2);
  const brakeBloomMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.softShadowTex,
      color: '#ff3b2f',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const brakeBloom = new THREE.Mesh(brakeBloomGeo, brakeBloomMat);
  brakeBloom.position.set(0, 0.06, -3.25);
  root.add(brakeBloom);

  // Rear Rubber Mudflaps behind rear tires
  for (const sx of [-0.96, 0.96]) {
    const flap = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.44, 0.05)), rubberMat);
    flap.position.set(sx, 0.44, -2.28);
    body.add(flap);
  }

  // ---------------------------------------------------------------------------
  // 5. ROOF-MOUNTED ROTATING AMBER BEACON LIGHTBAR
  // ---------------------------------------------------------------------------
  const beaconMount = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.09, 0.34)), heavySteelMat);
  beaconMount.position.set(0, 2.58, 0.08);
  body.add(beaconMount);

  // Translucent amber lens housing encapsulating twin spinning reflectors
  const beaconHousing = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.12, 0.24, 0.28)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: '#f5a623',
        emissive: '#f59e0b',
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.56,
        roughness: 0.12,
        clearcoat: 1.0,
        depthWrite: false,
      })
    )
  );
  beaconHousing.position.set(0, 2.74, 0.08);
  body.add(beaconHousing);

  const beaconSpinner = new THREE.Group();
  beaconSpinner.position.set(0, 2.74, 0.08);
  const beaconLights: THREE.Mesh[] = [];
  const beaconEmitterMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffeaab',
      emissive: '#ffaa1d',
      emissiveIntensity: 2.8,
      roughness: 0.15,
    })
  );
  const beaconConeGeo = track(new THREE.ConeGeometry(0.65, 2.3, 12, 1, true));
  beaconConeGeo.rotateX(-Math.PI / 2);
  beaconConeGeo.translate(0, 0, 1.15);
  const beaconSweepMat = track(
    new THREE.MeshBasicMaterial({
      color: '#ffb73b',
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  for (const dir of [-1, 1]) {
    const core = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 10, 10)), beaconEmitterMat);
    core.position.x = dir * 0.34;
    const sweep = new THREE.Mesh(beaconConeGeo, beaconSweepMat);
    sweep.position.x = dir * 0.34;
    sweep.rotation.y = dir > 0 ? 0 : Math.PI;
    beaconSpinner.add(core, sweep);
    beaconLights.push(core);
  }
  const barAxle = new THREE.Mesh(track(new THREE.BoxGeometry(0.66, 0.05, 0.08)), chromeMat);
  beaconSpinner.add(barAxle);
  body.add(beaconSpinner);

  // ---------------------------------------------------------------------------
  // 6. TWIN CHROME EXHAUST STACKS WITH HEAT SHIELDS & TURBO FLAMES
  // ---------------------------------------------------------------------------
  const exhaustStacks = new THREE.Group();
  const stackGeo = track(new THREE.CylinderGeometry(0.068, 0.078, 1.72, 12));
  const shieldGeo = track(new THREE.CylinderGeometry(0.105, 0.105, 0.96, 12));
  const flameGeo = track(new THREE.ConeGeometry(0.095, 0.56, 8));
  const flameMat = track(
    new THREE.MeshBasicMaterial({
      color: '#ff9d2e',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
    })
  );
  const exhaustFlames: THREE.Mesh[] = [];
  const exhaustTips: THREE.Object3D[] = [];
  for (const sx of [-0.98, 0.98]) {
    const stack = new THREE.Mesh(stackGeo, chromeMat);
    stack.position.set(sx, 1.72, -0.58);
    stack.castShadow = true;
    const shield = new THREE.Mesh(shieldGeo, heavySteelMat);
    shield.position.set(sx, 1.48, -0.58);
    const tip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.082, 0.07, 0.2, 12)), chromeMat);
    tip.position.set(sx, 2.6, -0.62);
    tip.rotation.x = -0.32;
    const emitter = new THREE.Object3D();
    emitter.position.set(sx, 2.74, -0.66);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(sx, 2.94, -0.7);
    flame.rotation.x = -0.22;
    flame.visible = false;
    exhaustStacks.add(stack, shield, tip, emitter, flame);
    exhaustFlames.push(flame);
    exhaustTips.push(emitter);
  }
  body.add(exhaustStacks);

  // ---------------------------------------------------------------------------
  // 7. HEAVY HYDRAULIC CURVED SNOWPLOW BLADE WITH WARNING STRIPES
  // ---------------------------------------------------------------------------
  const bladeWorldCenterOffset = 2.62;
  const bladeGroup = new THREE.Group();
  bladeGroup.position.set(0, 0.58, bladeWorldCenterOffset);
  bladeGroup.rotation.y = 0.12;
  body.add(bladeGroup);

  // Heavy A-frame push hitch + twin hydraulic angling rams (barrel + gleaming piston rod)
  const hitchBeamGeo = track(new THREE.BoxGeometry(0.14, 0.14, 1.05));
  for (const ax of [-0.46, 0.46]) {
    const beam = new THREE.Mesh(hitchBeamGeo, heavySteelMat);
    beam.position.set(ax * 0.72, -0.06, -0.52);
    beam.rotation.y = ax > 0 ? -0.3 : 0.3;
    beam.castShadow = true;
    bladeGroup.add(beam);

    // Hydraulic angling piston cylinder
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.055, 0.54, 10)), heavySteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(ax * 1.15, 0.08, -0.66);
    const piston = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 0.46, 10)), chromeMat);
    piston.rotation.x = Math.PI / 2;
    piston.position.set(ax * 1.15, 0.08, -0.34);
    bladeGroup.add(barrel, piston);
  }
  // Vertical lift mast + upper hydraulic lift cylinder + chain
  const mast = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.92, 0.18)), heavySteelMat);
  mast.position.set(0, 0.42, -0.82);
  mast.castShadow = true;
  const liftArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.1, 0.62)), heavySteelMat);
  liftArm.position.set(0, 0.8, -0.54);
  const liftChain = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.52, 6)), chromeMat);
  liftChain.position.set(0, 0.55, -0.26);
  bladeGroup.add(mast, liftArm, liftChain);

  // Sculpted C-curved Steel Moldboard (ExtrudeGeometry)
  const scoopShape = new THREE.Shape();
  scoopShape.moveTo(0.08, 0);
  scoopShape.quadraticCurveTo(0.32, 0.18, 0.16, 0.56);
  scoopShape.quadraticCurveTo(0.04, 0.84, 0.28, 1.04);
  scoopShape.lineTo(0.16, 1.1);
  scoopShape.quadraticCurveTo(-0.08, 0.86, 0.02, 0.52);
  scoopShape.quadraticCurveTo(0.14, 0.18, -0.1, 0);
  scoopShape.closePath();

  const baseBladeWidth = 3.2;
  const scoopGeo = track(
    new THREE.ExtrudeGeometry(scoopShape, {
      depth: baseBladeWidth,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    })
  );
  scoopGeo.translate(0, -0.46, -baseBladeWidth / 2);
  scoopGeo.rotateY(-Math.PI / 2);
  const scoopMesh = new THREE.Mesh(scoopGeo, bladeYellowMat);
  scoopMesh.castShadow = true;
  scoopMesh.receiveShadow = true;
  bladeGroup.add(scoopMesh);

  // High-contrast Hazard Warning Stripe band along the upper moldboard curl!
  const stripeGeo = track(new THREE.BoxGeometry(baseBladeWidth + 0.06, 0.22, 0.08));
  const stripeBand = new THREE.Mesh(stripeGeo, hazardMat);
  stripeBand.position.set(0, 0.48, 0.2);
  stripeBand.rotation.x = -0.35;
  bladeGroup.add(stripeBand);

  // Vertical reinforcing steel ribs behind the curved moldboard
  for (let i = -3; i <= 3; i++) {
    const rib = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.88, 0.2)), heavySteelMat);
    rib.position.set(i * 0.46, 0.06, -0.09);
    bladeGroup.add(rib);
  }

  // Bare hardened-steel bottom cutting edge
  const edgeMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(baseBladeWidth + 0.1, 0.16, 0.16)),
    cuttingEdgeMat
  );
  edgeMesh.position.set(0, -0.42, 0.14);
  edgeMesh.castShadow = true;
  bladeGroup.add(edgeMesh);

  // Angled side wing snow-guard curb plates + safety red marker poles
  const wingGeo = track(new THREE.BoxGeometry(0.08, 0.96, 0.42));
  const flagGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 0.72, 6));
  const flagTipMat = track(new THREE.MeshStandardMaterial({ color: '#e4572e', roughness: 0.35 }));
  for (const side of [-1, 1]) {
    const fx = side * (baseBladeWidth / 2 + 0.01);
    const wing = new THREE.Mesh(wingGeo, heavySteelMat);
    wing.position.set(fx, 0.06, 0.16);
    wing.castShadow = true;
    const pole = new THREE.Mesh(flagGeo, flagTipMat);
    pole.position.set(fx - side * 0.04, 0.88, 0.14);
    const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 8, 8)), amberMarkerMat);
    knob.position.set(fx - side * 0.04, 1.24, 0.14);
    bladeGroup.add(wing, pole, knob);
  }
  // Trailing curved discharge side anchor (+X swings backward under bladeGroup.rotation.y = +0.12)
  const bladeDischargeAnchor = new THREE.Object3D();
  bladeDischargeAnchor.position.set(baseBladeWidth * 0.48, -0.08, 0.24);
  bladeGroup.add(bladeDischargeAnchor);

  // ---------------------------------------------------------------------------
  // 8. FOUR DEEP-LUGGED HEAVY WINTER WHEELS (ALL ROTATE, FRONT TWO STEER!)
  // ---------------------------------------------------------------------------
  const tireGeo = track(new THREE.CylinderGeometry(0.5, 0.5, 0.4, 22));
  tireGeo.rotateZ(Math.PI / 2);
  const lugGeo = track(new THREE.BoxGeometry(0.42, 0.08, 0.14));
  const rimGeo = track(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 16));
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = track(new THREE.CylinderGeometry(0.11, 0.12, 0.45, 10));
  hubGeo.rotateZ(Math.PI / 2);
  const nutGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 0.46, 6));
  nutGeo.rotateZ(Math.PI / 2);

  const frontWheelPivots: THREE.Group[] = [];
  const wheels: THREE.Mesh[] = [];
  const wheelContactAnchors: THREE.Object3D[] = [];

  const wheelPositions: Array<[number, number, number, boolean]> = [
    [-0.94, 0.5, 1.12, true],
    [0.94, 0.5, 1.12, true],
    [-0.98, 0.5, -1.62, false],
    [0.98, 0.5, -1.62, false],
  ];

  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    const wheelMesh = new THREE.Mesh(tireGeo, rubberMat);
    wheelMesh.castShadow = true;
    wheelMesh.receiveShadow = true;

    // 14 radial tread lugs so wheel rotation reads crisply at any driving speed!
    const lugCount = 14;
    for (let i = 0; i < lugCount; i++) {
      const a = (i / lugCount) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, rubberMat);
      lug.position.set(0, Math.cos(a) * 0.485, Math.sin(a) * 0.485);
      lug.rotation.x = -a;
      wheelMesh.add(lug);
    }

    const rim = new THREE.Mesh(rimGeo, heavySteelMat);
    const hub = new THREE.Mesh(hubGeo, chromeMat);
    wheelMesh.add(rim, hub);

    // 6 radial wheel lug nuts
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const nut = new THREE.Mesh(nutGeo, chromeMat);
      nut.position.set(0, Math.cos(a) * 0.19, Math.sin(a) * 0.19);
      wheelMesh.add(nut);
    }

    const contact = new THREE.Object3D();
    contact.position.set(0, -0.5, 0);
    pivot.add(wheelMesh, contact);
    body.add(pivot);
    wheels.push(wheelMesh);
    wheelContactAnchors.push(contact);
    if (isFront) frontWheelPivots.push(pivot);
  }

  const baseCabColor = new THREE.Color('#d94d26');
  const flashColor = new THREE.Color('#fff1d4');
  let brakeBlend = 0;

  const applyUpgrades = (upgrades: UpgradeLevels) => {
    const stats = getTruckStats(upgrades);
    bladeGroup.scale.x = stats.bladeWidth / baseBladeWidth;
    exhaustStacks.scale.y = 0.92 + upgrades.engine * 0.08;
    saltUnit.visible = upgrades.salt > 0;
    beaconEmitterMat.emissiveIntensity = 2.6 + upgrades.tips * 0.4;
  };

  const setFlash = (amount: number) => {
    cabPaintMat.color.lerpColors(baseCabColor, flashColor, Math.min(1, Math.max(0, amount)));
    cabPaintMat.emissive.setHex(amount > 0.05 ? 0xf59e0b : 0x000000);
    cabPaintMat.emissiveIntensity = amount * 0.35;
  };

  const setBraking = (active: boolean) => {
    const target = active ? 1 : 0;
    brakeBlend += (target - brakeBlend) * 0.32;
    tailLightMat.emissiveIntensity = 0.65 + brakeBlend * 3.1;
    brakeBloomMat.opacity = brakeBlend * 0.42;
  };

  const updateDetails = (dt: number, speed: number, saltActive: boolean) => {
    const spinSpeed = saltActive ? 9.5 + Math.abs(speed) * 0.4 : 1.4;
    spinnerDiskGroup.rotation.y += dt * spinSpeed;
  };

  return {
    root,
    body,
    bladeGroup,
    bladeWorldCenterOffset,
    beaconSpinner,
    beaconLights,
    frontWheelPivots,
    wheels,
    exhaustFlames,
    exhaustStacks,
    exhaustTips,
    wheelContactAnchors,
    bladeDischargeAnchor,
    saltUnit,
    headlightMat,
    tailLightMat,
    applyUpgrades,
    setFlash,
    setBraking,
    updateDetails,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
