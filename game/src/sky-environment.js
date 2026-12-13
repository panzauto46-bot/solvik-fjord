import * as THREE from 'three';
import { MOODS } from './config.js';
import { sampleWaveHeight } from './water-shader.js';

function createWoodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#5f4938';
  ctx.fillRect(0, 0, 512, 512);

  for (let p = 0; p < 6; p++) {
    const y0 = Math.floor((p * 512) / 6);
    const h = Math.floor(512 / 6);
    ctx.fillStyle = p % 2 === 0 ? '#5c4635' : '#68503d';
    ctx.fillRect(0, y0, 512, h - 4);
    ctx.fillStyle = '#251a12';
    ctx.fillRect(0, y0 + h - 4, 512, 4);

    for (let i = 0; i < 48; i++) {
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(32, 21, 14, 0.35)' : 'rgba(138, 108, 82, 0.22)';
      ctx.lineWidth = 1 + (i % 2);
      ctx.beginPath();
      const gy = y0 + ((i * 17) % (h - 6));
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + ((i % 5) - 2) * 3, 340, gy - ((i % 4) - 2) * 3, 512, gy);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createSkyDome() {
  const geo = new THREE.SphereGeometry(180, 48, 32);
  const uniforms = {
    uTime: { value: 0 },
    uSkyZenith: { value: new THREE.Color(0x1f2f54) },
    uSkyHorizon: { value: new THREE.Color(0xeb8d5a) },
    uSunGlow: { value: new THREE.Color(0xffd089) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.88).normalize() },
    uAuroraStrength: { value: 0.0 },
  };

  const vertexShader = /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec3 uSkyZenith;
    uniform vec3 uSkyHorizon;
    uniform vec3 uSunGlow;
    uniform vec3 uSunDir;
    uniform float uAuroraStrength;

    varying vec3 vDir;

    float hash(vec2 p) {
      p = fract(p * vec2(234.34, 435.345));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        vec2 i0 = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n = mix(
          mix(hash(i0), hash(i0 + vec2(1.0, 0.0)), f.x),
          mix(hash(i0 + vec2(0.0, 1.0)), hash(i0 + vec2(1.0, 1.0)), f.x),
          f.y
        );
        v += a * n;
        p = p * 2.05 + vec2(1.7, 9.2);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 dir = normalize(vDir);
      float h = clamp(dir.y, 0.0, 1.0);
      vec3 col = mix(uSkyHorizon, uSkyZenith, pow(h, 0.56));

      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      col += uSunGlow * pow(sunDot, 10.0) * 0.42;
      col += uSunGlow * smoothstep(0.9965, 0.9994, sunDot) * 1.4;

      if (dir.y > 0.03) {
        vec2 cloudUv = dir.xz / (dir.y + 0.25) * 1.3 + vec2(uTime * 0.008, uTime * 0.004);
        float c = fbm(cloudUv);
        float cloudMask = smoothstep(0.48, 0.82, c) * smoothstep(0.02, 0.22, dir.y) * (1.0 - uAuroraStrength * 0.65);
        vec3 cloudCol = mix(uSkyHorizon * 1.15, uSunGlow, 0.28 + 0.45 * pow(sunDot, 3.0));
        col = mix(col, cloudCol, cloudMask * 0.52);
      }

      if (uAuroraStrength > 0.01 && dir.y > 0.02) {
        vec2 aUv = vec2(dir.x * 3.4, dir.z * 2.2) + vec2(uTime * 0.05, -uTime * 0.03);
        float ribbon1 = sin(aUv.x * 2.4 + fbm(aUv * 1.5) * 4.2);
        float ribbon2 = cos(aUv.x * 1.6 - aUv.y * 1.9 + uTime * 0.14);
        float curtain = smoothstep(0.08, 0.88, ribbon1 * 0.6 + ribbon2 * 0.4) * exp(-abs(dir.y - 0.3) * 2.5);
        vec3 aurGreen = vec3(0.18, 1.0, 0.68);
        vec3 aurViolet = vec3(0.35, 0.58, 1.0);
        vec3 aur = mix(aurGreen, aurViolet, smoothstep(0.15, 0.6, dir.y));
        col += aur * curtain * uAuroraStrength * 1.45;

        // Crisp starfield
        float stars = smoothstep(0.994, 0.999, hash(floor(dir.xz / max(0.15, dir.y) * 110.0)));
        col += vec3(0.85, 0.92, 1.0) * stars * uAuroraStrength * 0.85 * smoothstep(0.08, 0.35, dir.y);
      }

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
  });

  return { mesh: new THREE.Mesh(geo, mat), uniforms };
}

function buildMountainsAndPines(scene) {
  const mountainGroup = new THREE.Group();
  const ridgeConfigs = [
    { x: -48, z: -64, w: 68, d: 34, h: 25, seed: 1.1 },
    { x: 6, z: -74, w: 78, d: 38, h: 30, seed: 2.7 },
    { x: 52, z: -60, w: 62, d: 34, h: 23, seed: 4.3 },
    { x: -64, z: -28, w: 42, d: 44, h: 17, seed: 5.8 },
    { x: 62, z: -26, w: 42, d: 44, h: 18, seed: 7.2 },
  ];

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
    flatShading: true,
  });

  const pineMatrices = [];
  const dummy = new THREE.Object3D();

  for (const r of ridgeConfigs) {
    const geo = new THREE.PlaneGeometry(r.w, r.d, 28, 20);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = [];

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const nx = lx / (r.w * 0.5);
      const nz = lz / (r.d * 0.5);
      const falloff = Math.max(0, 1 - nx * nx * 0.9) * Math.max(0, 1 - nz * nz * 0.95);
      const ridgeNoise =
        Math.sin(lx * 0.14 + r.seed) * 0.45 +
        Math.cos(lz * 0.19 - r.seed * 1.4) * 0.35 +
        Math.sin((lx + lz) * 0.32) * 0.2;
      const height = Math.max(0, falloff * r.h * (0.68 + ridgeNoise * 0.42));
      pos.setY(i, height - 0.6);

      const c = new THREE.Color();
      if (height > r.h * 0.64) {
        c.setHex(0xdde6ee); // snow-capped summit
      } else if (height > r.h * 0.28) {
        c.setHex(0x3a434d); // dark fjord granite
      } else {
        c.setHex(0x283a2d); // mossy lower slope
      }
      colors.push(c.r, c.g, c.b);

      if (height > 1.8 && height < r.h * 0.36 && Math.abs(Math.sin(lx * 7.3 + lz * 5.1)) > 0.72) {
        dummy.position.set(r.x + lx, height - 0.55, r.z + lz);
        const s = 0.7 + (Math.abs(Math.cos(lx * 3.1)) % 0.8);
        dummy.scale.set(s, s * 1.25, s);
        dummy.rotation.y = (lx + lz) * 0.5;
        dummy.updateMatrix();
        pineMatrices.push(dummy.matrix.clone());
      }
    }

    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(r.x, 0, r.z);
    m.receiveShadow = true;
    mountainGroup.add(m);
  }

  // Instanced Nordic pines along lower fjord slopes
  const treeGeo = new THREE.ConeGeometry(0.65, 2.5, 6);
  treeGeo.translate(0, 1.25, 0);
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x1d3427, roughness: 0.9, flatShading: true });
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, Math.max(1, pineMatrices.length));
  pineMatrices.forEach((mtx, idx) => trees.setMatrixAt(idx, mtx));
  trees.instanceMatrix.needsUpdate = true;
  mountainGroup.add(trees);

  scene.add(mountainGroup);
}

function buildTimberPier(woodTex) {
  const pier = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.88,
    metalness: 0.04,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x222930,
    roughness: 0.55,
    metalness: 0.78,
  });

  // Main weathered plank deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 9.2), woodMat);
  deck.position.set(0, 0.72, 6.4);
  deck.receiveShadow = true;
  deck.castShadow = true;
  pier.add(deck);

  // Side timber trim beams
  for (const sx of [-3.5, 3.5]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 9.3), woodMat);
    beam.position.set(sx, 0.75, 6.4);
    beam.castShadow = true;
    beam.receiveShadow = true;
    pier.add(beam);
  }

  // Submerged pilings
  for (const px of [-3.3, 3.3]) {
    for (const pz of [2.1, 5.2, 8.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.2, 10), woodMat);
      post.position.set(px, -0.45, pz);
      post.castShadow = true;
      post.receiveShadow = true;
      pier.add(post);
    }
  }

  // Mooring bollards
  for (const bx of [-3.15, 3.15]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.45, 12), ironMat);
    bollard.position.set(bx, 1.06, 2.2);
    bollard.castShadow = true;
    pier.add(bollard);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.08, 12), ironMat);
    cap.position.set(bx, 1.29, 2.2);
    pier.add(cap);
  }

  // Timber lantern post + glowing brass lantern
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 0.18), woodMat);
  post.position.set(-2.75, 1.78, 2.45);
  post.castShadow = true;
  pier.add(post);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.12), woodMat);
  arm.position.set(-2.52, 2.66, 2.45);
  pier.add(arm);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0x9b7941, metalness: 0.85, roughness: 0.3 });
  const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.28, 6), brassMat);
  lanternBody.position.set(-2.32, 2.42, 2.45);
  pier.add(lanternBody);

  const glassMat = new THREE.MeshBasicMaterial({
    color: 0xffdf9a,
  });
  const lanternGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.2, 6), glassMat);
  lanternGlow.position.set(-2.32, 2.42, 2.45);
  pier.add(lanternGlow);

  const lanternLight = new THREE.PointLight(0xffb562, 4.0, 14, 1.6);
  lanternLight.position.set(-2.32, 2.38, 2.45);
  pier.add(lanternLight);

  return { group: pier, lanternLight, glassMat };
}

function buildClinkerBoat(woodTex) {
  const boat = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0x8f6b4b,
    roughness: 0.82,
    metalness: 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x263847, roughness: 0.72 });

  const hullGeo = new THREE.CylinderGeometry(0.85, 0.58, 3.8, 12, 1, false, 0, Math.PI);
  hullGeo.rotateZ(Math.PI / 2);
  hullGeo.rotateY(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.scale.set(1.15, 0.85, 1.0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  boat.add(hull);

  const gunwale = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 8, 20), trimMat);
  gunwale.rotation.x = Math.PI / 2;
  gunwale.scale.set(0.75, 1.65, 1.0);
  gunwale.position.y = 0.02;
  boat.add(gunwale);

  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.34), hullMat);
  bench.position.set(0, 0.02, 0.1);
  boat.add(bench);

  boat.position.set(4.5, 0.12, 2.8);
  boat.rotation.y = -0.35;
  return boat;
}

function buildSpotProps() {
  const basaltGroup = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b4754, roughness: 0.9, metalness: 0.06, flatShading: true });
  const stackData = [
    [-11.8, -0.4, -17.5, 2.2, 6.2, 2.1],
    [-14.6, -0.4, -19.2, 1.8, 4.1, 1.8],
    [12.2, -0.4, -19.5, 2.5, 6.8, 2.3],
    [15.0, -0.4, -22.0, 2.0, 4.5, 2.0],
    [-18.0, -0.5, -28.0, 3.6, 8.2, 3.1],
    [18.4, -0.4, -30.0, 3.3, 7.2, 2.9],
  ];
  for (const [x, y, z, sx, sy, sz] of stackData) {
    const geo = new THREE.CylinderGeometry(0.32, 1.05, 1.0, 7, 3);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const jag = 1 + Math.sin(vx * 7.1 + vy * 5.3 + x) * 0.22;
      pos.setXYZ(i, vx * jag, vy, vz * jag);
    }
    geo.computeVertexNormals();
    const rock = new THREE.Mesh(geo, rockMat);
    rock.position.set(x, y + sy * 0.42, z);
    rock.scale.set(sx, sy, sz);
    rock.rotation.set(0.06, x * 0.4, 0.08);
    rock.castShadow = true;
    rock.receiveShadow = true;
    basaltGroup.add(rock);
  }

  const glacialGroup = new THREE.Group();
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbe9f4,
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 0.65,
    flatShading: true,
  });
  const floeData = [
    [-11.0, 0.0, -16.5, 3.2, 1.1, 2.6],
    [11.5, 0.0, -21.0, 3.8, 1.5, 3.2],
    [-16.0, 0.0, -28.0, 5.0, 2.8, 4.2],
    [17.5, 0.0, -32.0, 5.4, 3.2, 4.5],
  ];
  for (const [x, y, z, sx, sy, sz] of floeData) {
    const floe = new THREE.Mesh(new THREE.OctahedronGeometry(1.0, 1), iceMat);
    floe.position.set(x, y + sy * 0.22, z);
    floe.scale.set(sx, sy, sz);
    floe.rotation.y = z * 0.2;
    floe.castShadow = true;
    floe.receiveShadow = true;
    glacialGroup.add(floe);
  }

  return { basaltGroup, glacialGroup };
}

export function createEnvironment(scene, renderer) {
  const sky = createSkyDome();
  scene.add(sky.mesh);

  const sunLight = new THREE.DirectionalLight(0xffb56b, 2.75);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 110;
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 24;
  sunLight.shadow.camera.bottom = -20;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(0x8d82a8, 0x1c2531, 0.95);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0x9be2f5, 0.95);
  rimLight.position.set(-8, 6, 12);
  scene.add(rimLight);

  scene.fog = new THREE.FogExp2(0x8b6f7a, 0.0095);

  const woodTex = createWoodTexture();
  buildMountainsAndPines(scene);
  const pier = buildTimberPier(woodTex);
  scene.add(pier.group);

  const boat = buildClinkerBoat(woodTex);
  scene.add(boat);

  const props = buildSpotProps();
  scene.add(props.basaltGroup);
  scene.add(props.glacialGroup);

  // Pre-bake clean static PMREM environment maps once for each mood (zero runtime stutter)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMaps = new Map();
  const probeScene = new THREE.Scene();
  const probeSky = createSkyDome();
  probeScene.add(probeSky.mesh);

  for (const mood of MOODS) {
    probeSky.uniforms.uSkyZenith.value.setHex(mood.skyZenith);
    probeSky.uniforms.uSkyHorizon.value.setHex(mood.skyHorizon);
    probeSky.uniforms.uSunGlow.value.setHex(mood.skySunGlow);
    probeSky.uniforms.uAuroraStrength.value = mood.auroraStrength;
    probeSky.uniforms.uSunDir.value
      .set(
        Math.sin(mood.sunAzimuth) * Math.cos(mood.sunElevation),
        Math.sin(mood.sunElevation),
        -Math.cos(mood.sunAzimuth) * Math.cos(mood.sunElevation)
      )
      .normalize();
    const rt = pmrem.fromScene(probeScene, 0.04);
    envMaps.set(mood.id, rt.texture);
  }
  pmrem.dispose();

  let currentMoodId = null;

  return {
    applyMood(mood) {
      if (currentMoodId !== mood.id) {
        currentMoodId = mood.id;
        scene.environment = envMaps.get(mood.id) ?? null;
      }
      sunLight.color.setHex(mood.sunColor);
      sunLight.intensity = mood.sunIntensity;
      sunLight.position
        .set(
          Math.sin(mood.sunAzimuth) * Math.cos(mood.sunElevation),
          Math.sin(mood.sunElevation),
          -Math.cos(mood.sunAzimuth) * Math.cos(mood.sunElevation)
        )
        .multiplyScalar(42);

      hemiLight.color.setHex(mood.hemiSky);
      hemiLight.groundColor.setHex(mood.hemiGround);
      hemiLight.intensity = mood.hemiIntensity;

      scene.fog.color.setHex(mood.fogColor);
      scene.fog.density = mood.fogDensity;

      sky.uniforms.uSkyZenith.value.setHex(mood.skyZenith);
      sky.uniforms.uSkyHorizon.value.setHex(mood.skyHorizon);
      sky.uniforms.uSunGlow.value.setHex(mood.skySunGlow);
      sky.uniforms.uAuroraStrength.value = mood.auroraStrength;
      sky.uniforms.uSunDir.value.copy(sunLight.position).normalize();

      pier.lanternLight.intensity = mood.lanternIntensity;
      renderer.toneMappingExposure = mood.exposure;
    },

    applySpot(spot) {
      props.basaltGroup.visible = spot.id === 'reef' || spot.id === 'pier';
      props.glacialGroup.visible = spot.id === 'trench';
      pier.group.visible = spot.id === 'pier' || spot.id === 'reef';
      if (spot.id === 'reef') {
        pier.group.position.set(-2.3, 0.1, 0.8);
      } else {
        pier.group.position.set(0, 0, 0);
      }
    },

    update(time, spot) {
      sky.uniforms.uTime.value = time;
      const waveY = sampleWaveHeight(boat.position.x, boat.position.z, time, spot.chop);
      boat.position.y = 0.08 + waveY * 0.9;
      boat.rotation.z = Math.sin(time * 1.45) * 0.045 * spot.chop;
      boat.rotation.x = Math.cos(time * 1.1) * 0.03 * spot.chop;
    },
  };
}
