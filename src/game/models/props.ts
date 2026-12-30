import * as THREE from 'three';

export interface SnowmanEntity {
  group: THREE.Group;
  x: number;
  z: number;
  knocked: boolean;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVz: number;
  life: number;
}

export interface DriftPileEntity {
  group: THREE.Group;
  x: number;
  z: number;
  collected: boolean;
  scale: number;
  sparkle: THREE.Mesh;
}

export interface IcePatchEntity {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  r: number;
}

export interface SharedPropAssets {
  dispose: () => void;
  createSnowman: (x: number, z: number, scarfColor: string) => SnowmanEntity;
  createDriftPile: (x: number, z: number, scale: number) => DriftPileEntity;
  createIcePatch: (x: number, z: number, radius: number) => IcePatchEntity;
}

export function createPropFactory(): SharedPropAssets {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const snowMat = track(
    new THREE.MeshStandardMaterial({ color: '#f6f4ef', roughness: 0.9, metalness: 0 })
  );
  const coalMat = track(new THREE.MeshStandardMaterial({ color: '#1f2328', roughness: 0.6 }));
  const carrotMat = track(new THREE.MeshStandardMaterial({ color: '#e86f2c', roughness: 0.65 }));
  const goldSnowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff6e0',
      emissive: '#f5a524',
      emissiveIntensity: 0.28,
      roughness: 0.55,
      metalness: 0.1,
    })
  );
  const sparkleMat = track(
    new THREE.MeshBasicMaterial({ color: '#ffcf5c', transparent: true, opacity: 0.92 })
  );
  const iceMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#7cd0ea',
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.62,
      clearcoat: 1.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    })
  );

  // Shared geometries
  const ballBotGeo = track(new THREE.SphereGeometry(0.56, 12, 10));
  const ballMidGeo = track(new THREE.SphereGeometry(0.41, 12, 10));
  const ballHeadGeo = track(new THREE.SphereGeometry(0.28, 12, 10));
  const noseGeo = track(new THREE.ConeGeometry(0.065, 0.34, 8));
  noseGeo.rotateX(Math.PI / 2);
  const eyeGeo = track(new THREE.SphereGeometry(0.04, 6, 6));
  const hatBrimGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 10));
  const hatTopGeo = track(new THREE.CylinderGeometry(0.19, 0.21, 0.32, 10));
  const scarfGeo = track(new THREE.TorusGeometry(0.27, 0.07, 6, 12));
  scarfGeo.rotateX(Math.PI / 2);

  const pileGeo = track(new THREE.SphereGeometry(1.05, 14, 10));
  pileGeo.scale(1.25, 0.62, 1.05);
  const sparkleGeo = track(new THREE.OctahedronGeometry(0.28, 0));

  const iceGeo = track(new THREE.CircleGeometry(1, 20));
  iceGeo.rotateX(-Math.PI / 2);

  return {
    createSnowman(x, z, scarfColor) {
      const g = new THREE.Group();
      g.position.set(x, 0.04, z);
      g.rotation.y = Math.random() * Math.PI * 2;

      const bot = new THREE.Mesh(ballBotGeo, snowMat);
      bot.position.y = 0.48;
      bot.castShadow = true;
      const mid = new THREE.Mesh(ballMidGeo, snowMat);
      mid.position.y = 1.15;
      mid.castShadow = true;
      const head = new THREE.Mesh(ballHeadGeo, snowMat);
      head.position.y = 1.68;
      head.castShadow = true;

      const nose = new THREE.Mesh(noseGeo, carrotMat);
      nose.position.set(0, 1.68, 0.36);

      const eyeL = new THREE.Mesh(eyeGeo, coalMat);
      eyeL.position.set(-0.1, 1.76, 0.24);
      const eyeR = new THREE.Mesh(eyeGeo, coalMat);
      eyeR.position.set(0.1, 1.76, 0.24);

      const brim = new THREE.Mesh(hatBrimGeo, coalMat);
      brim.position.y = 1.94;
      const top = new THREE.Mesh(hatTopGeo, coalMat);
      top.position.y = 2.1;

      const scarfMat = new THREE.MeshStandardMaterial({ color: scarfColor, roughness: 0.85 });
      disposables.push(scarfMat);
      const scarf = new THREE.Mesh(scarfGeo, scarfMat);
      scarf.position.y = 1.44;

      g.add(bot, mid, head, nose, eyeL, eyeR, brim, top, scarf);
      return {
        group: g,
        x,
        z,
        knocked: false,
        vx: 0,
        vy: 0,
        vz: 0,
        rotVx: 0,
        rotVz: 0,
        life: 0,
      };
    },

    createDriftPile(x, z, scale) {
      const g = new THREE.Group();
      g.position.set(x, 0.04, z);
      g.scale.setScalar(scale);

      const mound = new THREE.Mesh(pileGeo, goldSnowMat);
      mound.position.y = 0.22;
      mound.castShadow = true;
      mound.receiveShadow = true;

      const sparkle = new THREE.Mesh(sparkleGeo, sparkleMat);
      sparkle.position.set(0, 1.25, 0);

      g.add(mound, sparkle);
      return {
        group: g,
        x,
        z,
        collected: false,
        scale,
        sparkle,
      };
    },

    createIcePatch(x, z, radius) {
      const mesh = new THREE.Mesh(iceGeo, iceMat);
      mesh.position.set(x, 0.055, z);
      mesh.scale.setScalar(radius);
      mesh.receiveShadow = true;
      return { mesh, x, z, r: radius };
    },

    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
