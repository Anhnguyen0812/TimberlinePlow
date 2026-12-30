import * as THREE from 'three';

export interface GoldenSkyDome {
  mesh: THREE.Mesh;
  setSunDirection: (dir: THREE.Vector3) => void;
  dispose: () => void;
}

/**
 * Procedural GLSL golden-hour Alpine sky dome with vertical sky-to-horizon
 * gradient, soft Mie-style atmospheric scatter, and a warm glowing low sun disc.
 * Syncs live with the directional sun light vector with zero external assets.
 */
export function createGoldenSkyDome(): GoldenSkyDome {
  const geo = new THREE.SphereGeometry(380, 32, 20);
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0.65, 0.34, 0.68).normalize() },
    uZenithColor: { value: new THREE.Color('#5a8dc4') },
    uMidColor: { value: new THREE.Color('#d8b49d') },
    uHorizonColor: { value: new THREE.Color('#f4cda0') },
    uGroundColor: { value: new THREE.Color('#e6c9ad') },
    uSunColor: { value: new THREE.Color('#fff2cc') },
    uSunGlowColor: { value: new THREE.Color('#ffbd6b') },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunGlowColor;

      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -1.0, 1.0);

        // Smooth golden-hour vertical gradient from warm peach horizon to crisp alpine blue zenith
        float tMid = smoothstep(0.0, 0.28, max(h, 0.0));
        float tZenith = smoothstep(0.22, 0.85, max(h, 0.0));
        vec3 col = mix(uHorizonColor, uMidColor, tMid);
        col = mix(col, uZenithColor, tZenith);

        // Gentle warm ground skirt below horizon so low valleys never flash dark
        if (h < 0.0) {
          col = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.18, h));
        }

        // Soft warm Mie scatter halo around the low sun
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float broadGlow = pow(sunDot, 5.0) * 0.34;
        float warmHalo = pow(sunDot, 24.0) * 0.42;
        float sunDisc = smoothstep(0.9968, 0.9990, sunDot);
        float horizonMask = smoothstep(-0.08, 0.05, dir.y);

        col += uSunGlowColor * (broadGlow + warmHalo) * horizonMask;
        col = mix(col, uSunColor, sunDisc * 0.95 * horizonMask);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  return {
    mesh,
    setSunDirection(dir: THREE.Vector3) {
      uniforms.uSunDir.value.copy(dir).normalize();
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
