import * as THREE from 'three';
import { sampleWaveHeight, sampleWaveSlope } from './water-shader.js';

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function ridgedFbm(x, y, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(noise2D(x * freq, y * freq) * 2.0 - 1.0);
    n = n * n * weight;
    weight = Math.min(1.0, Math.max(0.0, n * 1.6));
    sum += n * amp;
    freq *= 2.08;
    amp *= 0.5;
  }
  return sum;
}

function mergeGeometries(geos) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of geos) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const col = g.attributes.color;
    const count = pos.count;
    for (let i = 0; i < count; i++) {
      positions[(vOffset + i) * 3] = pos.getX(i);
      positions[(vOffset + i) * 3 + 1] = pos.getY(i);
      positions[(vOffset + i) * 3 + 2] = pos.getZ(i);
      if (norm) {
        normals[(vOffset + i) * 3] = norm.getX(i);
        normals[(vOffset + i) * 3 + 1] = norm.getY(i);
        normals[(vOffset + i) * 3 + 2] = norm.getZ(i);
      }
      if (col) {
        colors[(vOffset + i) * 3] = col.getX(i);
        colors[(vOffset + i) * 3 + 1] = col.getY(i);
        colors[(vOffset + i) * 3 + 2] = col.getZ(i);
      } else {
        colors[(vOffset + i) * 3] = 1;
        colors[(vOffset + i) * 3 + 1] = 1;
        colors[(vOffset + i) * 3 + 2] = 1;
      }
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices[iOffset + i] = g.index.getX(i) + vOffset;
      }
      iOffset += g.index.count;
    } else {
      for (let i = 0; i < count; i++) indices[iOffset + i] = vOffset + i;
      iOffset += count;
    }
    vOffset += count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

function createTieredSpruceGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.05, 0.11, 0.9, 7);
  trunk.translate(0, 0.45, 0);
  const tCount = trunk.attributes.position.count;
  const tCol = new Float32Array(tCount * 3);
  for (let i = 0; i < tCount; i++) {
    tCol[i * 3] = 0.22;
    tCol[i * 3 + 1] = 0.15;
    tCol[i * 3 + 2] = 0.11;
  }
  trunk.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  parts.push(trunk);

  const tiers = [
    { y: 0.95, r: 0.72, h: 1.05, shade: 0.78 },
    { y: 1.55, r: 0.58, h: 0.95, shade: 0.88 },
    { y: 2.1, r: 0.44, h: 0.85, shade: 0.98 },
    { y: 2.6, r: 0.28, h: 0.75, shade: 1.08 },
  ];

  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    const cone = new THREE.ConeGeometry(tier.r, tier.h, 9, 2);
    const pos = cone.attributes.position;
    const col = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      if (y < 0) {
        const ang = Math.atan2(z, x);
        const branchWave = 0.82 + Math.sin(ang * 5 + t * 1.9) * 0.18 + Math.cos(ang * 3 - t) * 0.1;
        x *= branchWave;
        z *= branchWave;
        y -= Math.abs(Math.sin(ang * 4 + t)) * 0.08;
      }
      pos.setXYZ(i, x, y + tier.y, z);

      const tipBoost = y > 0 ? 1.05 : 0.82;
      col[i * 3] = 0.055 * tier.shade * tipBoost;
      col[i * 3 + 1] = 0.115 * tier.shade * tipBoost;
      col[i * 3 + 2] = 0.08 * tier.shade * tipBoost;
    }
    cone.computeVertexNormals();
    cone.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(cone);
  }

  return mergeGeometries(parts);
}

function createWetRockMaterial(pbrAssets) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.05,
    vertexColors: true,
  });

  mat.customProgramCacheKey = () => 'wet-rock';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWetWorldPos;'
      )
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWetWorldPos;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wetMask = 1.0 - smoothstep(0.08, 1.18, vWetWorldPos.y);
        diffuseColor.rgb *= mix(1.0, 0.44, wetMask);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float wetRoughMask = 1.0 - smoothstep(0.08, 1.18, vWetWorldPos.y);
        roughnessFactor = mix(roughnessFactor, 0.08, wetRoughMask);`
      );
  };

  pbrAssets.ready.then(() => {
    mat.map = pbrAssets.rock.map;
    mat.normalMap = pbrAssets.rock.normalMap;
    mat.normalScale = new THREE.Vector2(1.2, 1.2);
    mat.roughnessMap = pbrAssets.rock.roughnessMap;
    mat.needsUpdate = true;
  });

  return mat;
}

function createWindSpruceMaterial(windUniform) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
  });
  mat.customProgramCacheKey = () => 'wind-sway';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uWindTime;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayAmt = max(0.0, position.y - 0.5) * 0.045;
        vec3 instPos = vec3(0.0);
        #ifdef USE_INSTANCING
          instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        transformed.x += sin(uWindTime * 1.45 + instPos.x * 0.4 + instPos.z * 0.3) * swayAmt;
        transformed.z += cos(uWindTime * 1.1 + instPos.z * 0.35) * swayAmt * 0.6;`
      );
  };
  return mat;
}

function buildSculptedRockMesh(seed, sx, sy, sz, rockMat, isBasaltStack = false) {
  const geo = new THREE.IcosahedronGeometry(1.0, 4);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const n1 = noise2D(x * 2.2 + seed, z * 2.2 - seed);
    const n2 = ridgedFbm(x * 1.8 + y * 1.2 + seed, z * 1.8 - y * 0.9, 3);

    if (isBasaltStack) {
      const ang = Math.atan2(z, x);
      const columns = Math.abs(Math.sin(ang * 5.0 + seed)) * 0.16;
      const taper = THREE.MathUtils.lerp(1.12, 0.42, (y + 1) * 0.5);
      const step = Math.floor((y + 1) * 3.5) * 0.05;
      const disp = 0.78 + n2 * 0.34 + columns;
      x = x * taper * disp + step;
      z = z * taper * disp - step * 0.6;
      y = y * (0.95 + n1 * 0.22);
    } else {
      const disp = 0.78 + n2 * 0.36 + (n1 - 0.5) * 0.18;
      x *= disp;
      z *= disp;
      y = y * (0.85 + n1 * 0.24) + (y > 0 ? 0.06 : 0);
    }
    pos.setXYZ(i, x * sx, y * sy, z * sz);

    // Triplanar-friendly spherical/cylindrical UVs for crisp rock strata mapping
    const u = Math.atan2(z, x) / (Math.PI * 2) + 0.5;
    const v = (y + 1.0) * 0.5;
    uv.setXY(i, u * 2.0, v * 1.5);
  }

  geo.computeVertexNormals();
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = norm.getY(i);
    const py = pos.getY(i);
    if (ny > 0.62 && py > sy * 0.15) {
      c.setHex(0xc8d4c5); // subtle moss/lichen tint on upward rock shelves
    } else {
      c.setHex(0xe8ecf0);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mesh = new THREE.Mesh(geo, rockMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildSculptedIceFloe(seed, sx, sy, sz) {
  const geo = new THREE.IcosahedronGeometry(1.0, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const n = ridgedFbm(x * 1.9 + seed, z * 1.9 - seed, 3);
    const shelf = y > 0.18 ? 0.72 : 1.05;
    x *= shelf * (0.8 + n * 0.35);
    z *= shelf * (0.8 + n * 0.35);
    y *= y > 0 ? 0.65 + n * 0.55 : 0.45;
    pos.setXYZ(i, x * sx, y * sy, z * sz);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xdff5fc,
    emissive: 0x164a5e,
    emissiveIntensity: 0.14,
    roughness: 0.16,
    metalness: 0.02,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
    flatShading: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildHelicalRope(radius, turns, height, tubeRadius, mat) {
  const pts = [];
  const steps = turns * 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * Math.PI * 2 * turns;
    pts.push(new THREE.Vector3(Math.cos(ang) * radius, (t - 0.5) * height, Math.sin(ang) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, steps, tubeRadius, 6, false), mat);
}

function createGlowSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255, 224, 150, 0.95)');
  g.addColorStop(0.3, 'rgba(255, 178, 84, 0.45)');
  g.addColorStop(1.0, 'rgba(255, 140, 40, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildTimberPier(pbrAssets, glowTex) {
  const pier = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xd8cec2,
    roughness: 0.85,
    metalness: 0.04,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0xa09182,
    roughness: 0.9,
    metalness: 0.03,
  });

  pbrAssets.ready.then(() => {
    for (const m of [woodMat, darkWoodMat]) {
      m.map = pbrAssets.wood.map;
      m.normalMap = pbrAssets.wood.normalMap;
      m.normalScale = new THREE.Vector2(1.15, 1.15);
      m.roughnessMap = pbrAssets.wood.roughnessMap;
      m.needsUpdate = true;
    }
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x20272e,
    roughness: 0.44,
    metalness: 0.86,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0xa48a62,
    roughness: 0.95,
    metalness: 0.02,
  });

  for (const bx of [-2.8, 0, 2.8]) {
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 9.2), darkWoodMat);
    stringer.position.set(bx, 0.5, 6.4);
    stringer.castShadow = true;
    pier.add(stringer);
  }

  const plankCount = 20;
  const startZ = 2.0;
  const stepZ = 0.45;
  for (let i = 0; i < plankCount; i++) {
    const plankGeo = new THREE.BoxGeometry(7.2, 0.14, 0.41);
    const plank = new THREE.Mesh(plankGeo, i % 4 === 0 ? darkWoodMat : woodMat);
    const jitterY = ((i * 7) % 3 - 1) * 0.006;
    plank.position.set(0, 0.72 + jitterY, startZ + i * stepZ);
    plank.receiveShadow = true;
    plank.castShadow = true;
    pier.add(plank);
  }

  for (const sx of [-3.52, 3.52]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 9.2), darkWoodMat);
    curb.position.set(sx, 0.82, 6.3);
    curb.castShadow = true;
    curb.receiveShadow = true;
    pier.add(curb);
  }

  for (const px of [-3.3, 3.3]) {
    for (const pz of [2.15, 5.3, 8.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 3.3, 12), darkWoodMat);
      post.position.set(px, -0.45, pz);
      post.castShadow = true;
      post.receiveShadow = true;
      pier.add(post);

      if (pz < 4.0) {
        const ropeWrap = buildHelicalRope(0.215, 4, 0.34, 0.022, ropeMat);
        ropeWrap.position.set(px, 0.92, pz);
        pier.add(ropeWrap);
      }
    }
  }

  for (const bx of [-3.15, 3.15]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.46, 14), ironMat);
    bollard.position.set(bx, 1.05, 2.25);
    bollard.castShadow = true;
    pier.add(bollard);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), ironMat);
    cap.position.set(bx, 1.24, 2.25);
    pier.add(cap);
  }

  const coil = new THREE.Group();
  for (let c = 0; c < 3; c++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22 - c * 0.045, 0.025, 8, 20), ropeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = c * 0.02;
    coil.add(ring);
  }
  coil.position.set(-2.55, 0.81, 2.85);
  pier.add(coil);

  const crate = new THREE.Group();
  const crateBody = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.36, 0.42), darkWoodMat);
  crateBody.castShadow = true;
  crateBody.receiveShadow = true;
  crate.add(crateBody);
  for (const sy of [-0.12, 0.0, 0.12]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.08, 0.45), woodMat);
    slat.position.y = sy;
    crate.add(slat);
  }
  for (const sx of [-0.26, 0.26]) {
    const batten = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.46), darkWoodMat);
    batten.position.x = sx;
    crate.add(batten);
  }
  crate.position.set(2.75, 0.96, 2.85);
  crate.rotation.y = -0.26;
  pier.add(crate);

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 1.95, 10), darkWoodMat);
  post.position.set(-2.82, 1.78, 2.45);
  post.castShadow = true;
  pier.add(post);

  const bracketCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.82, 2.45, 2.45),
    new THREE.Vector3(-2.64, 2.74, 2.45),
    new THREE.Vector3(-2.36, 2.74, 2.45),
    new THREE.Vector3(-2.32, 2.6, 2.45),
  ]);
  pier.add(new THREE.Mesh(new THREE.TubeGeometry(bracketCurve, 16, 0.024, 7, false), ironMat));

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb8904a, metalness: 0.88, roughness: 0.24 });
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.14, 6), brassMat);
  lanternCap.position.set(-2.32, 2.54, 2.45);
  pier.add(lanternCap);

  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.07, 6), brassMat);
  lanternBase.position.set(-2.32, 2.26, 2.45);
  pier.add(lanternBase);

  // HDR emissive filament feeds selective UnrealBloomPass (> 1.08)
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a3,
    emissive: 0xffb85c,
    emissiveIntensity: 2.6,
    roughness: 0.15,
  });
  const lanternGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.088, 0.22, 6), glassMat);
  lanternGlow.position.set(-2.32, 2.39, 2.45);
  pier.add(lanternGlow);

  const glowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffc778,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glowSprite.position.set(-2.32, 2.39, 2.45);
  glowSprite.scale.set(1.15, 1.15, 1);
  pier.add(glowSprite);

  const lanternLight = new THREE.PointLight(0xffb562, 4.2, 16, 1.5);
  lanternLight.position.set(-2.32, 2.38, 2.45);
  pier.add(lanternLight);

  return { group: pier, lanternLight, glowSprite, glassMat };
}

function buildClinkerBoat(pbrAssets) {
  const boat = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xbda78e,
    roughness: 0.78,
    metalness: 0.04,
  });
  const oakMat = new THREE.MeshStandardMaterial({ color: 0x453224, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x243b4a, roughness: 0.68 });
  const oarMat = new THREE.MeshStandardMaterial({ color: 0xcab090, roughness: 0.78 });

  pbrAssets.ready.then(() => {
    for (const m of [hullMat, oarMat]) {
      m.map = pbrAssets.wood.map;
      m.normalMap = pbrAssets.wood.normalMap;
      m.roughnessMap = pbrAssets.wood.roughnessMap;
      m.needsUpdate = true;
    }
  });

  const hullGeo = new THREE.CylinderGeometry(0.85, 0.56, 4.2, 18, 8, false, 0, Math.PI);
  hullGeo.rotateZ(Math.PI / 2);
  hullGeo.rotateY(Math.PI / 2);
  const pos = hullGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nz = z / 2.1;
    const beamTaper = Math.max(0.1, Math.cos(nz * Math.PI * 0.44));
    const sheerLift = Math.pow(Math.abs(nz), 2.1) * 0.26;
    x *= beamTaper * 1.15;
    y = y * 0.78 + sheerLift;
    pos.setXYZ(i, x, y, z);
  }
  hullGeo.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  boat.add(hull);

  const railPts = [];
  for (let s = 0; s <= 24; s++) {
    const a = (s / 24) * Math.PI * 2;
    const z = Math.cos(a) * 2.1;
    const nz = z / 2.1;
    const beamTaper = Math.max(0.1, Math.cos(nz * Math.PI * 0.44));
    const x = Math.sin(a) * 0.85 * beamTaper * 1.15;
    const y = Math.pow(Math.abs(nz), 2.1) * 0.26 + 0.02;
    railPts.push(new THREE.Vector3(x, y, z));
  }
  const railCurve = new THREE.CatmullRomCurve3(railPts, true);
  boat.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, 36, 0.042, 7, true), trimMat));

  for (const bz of [-0.65, 0.45]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.3), oakMat);
    bench.position.set(0, 0.02, bz);
    boat.add(bench);
  }
  for (const side of [-1, 1]) {
    const oarShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 2.2, 8), oarMat);
    oarShaft.rotation.x = Math.PI / 2;
    oarShaft.position.set(side * 0.34, 0.08, -0.15);
    oarShaft.rotation.z = side * 0.06;
    boat.add(oarShaft);
  }

  boat.position.set(4.9, 0.14, 2.5);
  boat.rotation.y = -0.38;
  return boat;
}

function buildSpotPropsAndShorePines(scene, rockMat, windUniform) {
  // Flanking rocky headlands & reefs so the distant photographic fjord panorama shines cleanly at center
  const pierRocks = new THREE.Group();
  const pierDefs = [
    [-16.5, -0.5, -18.5, 4.2, 2.6, 3.4, 1.3],
    [17.5, -0.5, -20.0, 4.6, 3.0, 3.6, 3.7],
    [-23.5, -0.55, -28.0, 6.2, 4.2, 4.8, 5.2],
    [24.0, -0.55, -29.0, 6.0, 4.0, 4.5, 7.1],
  ];
  const pierObs = [];
  for (const [x, y, z, sx, sy, sz, sd] of pierDefs) {
    const r = buildSculptedRockMesh(sd, sx, sy, sz, rockMat, false);
    r.position.set(x, y + sy * 0.28, z);
    pierRocks.add(r);
    pierObs.push({ x, z, r: Math.max(sx, sz) * 0.92 });
  }

  const basaltGroup = new THREE.Group();
  const basaltDefs = [
    [-14.2, -0.45, -18.2, 2.8, 5.4, 2.5, 2.1, true],
    [-17.8, -0.5, -20.6, 3.4, 3.3, 3.0, 4.4, false],
    [-11.2, -0.55, -16.2, 1.8, 1.15, 1.5, 6.7, false],
    [14.6, -0.45, -19.8, 3.0, 5.8, 2.7, 8.3, true],
    [18.2, -0.5, -22.8, 3.2, 3.6, 2.8, 9.9, false],
    [-22.5, -0.5, -29.0, 5.2, 6.4, 4.2, 11.4, true],
    [23.0, -0.5, -31.0, 4.8, 5.9, 4.0, 13.1, true],
  ];
  const basaltObs = [];
  for (const [x, y, z, sx, sy, sz, sd, stack] of basaltDefs) {
    const r = buildSculptedRockMesh(sd, sx, sy, sz, rockMat, stack);
    r.position.set(x, y + sy * 0.34, z);
    basaltGroup.add(r);
    if (basaltObs.length < 6) {
      basaltObs.push({ x, z, r: Math.max(sx, sz) * 0.95 });
    }
  }

  const glacialGroup = new THREE.Group();
  const floeDefs = [
    [-12.2, -0.1, -16.8, 3.4, 1.2, 2.7, 1.8],
    [13.0, -0.1, -20.5, 4.0, 1.65, 3.2, 3.5],
    [-17.8, -0.15, -27.5, 5.0, 2.7, 4.2, 6.2],
    [19.2, -0.15, -31.5, 5.4, 3.1, 4.4, 8.9],
    [-7.8, -0.08, -23.0, 2.3, 0.82, 1.9, 10.4],
  ];
  const glacialObs = [];
  for (const [x, y, z, sx, sy, sz, sd] of floeDefs) {
    const f = buildSculptedIceFloe(sd, sx, sy, sz);
    f.position.set(x, y + sy * 0.24, z);
    glacialGroup.add(f);
    glacialObs.push({ x, z, r: Math.max(sx, sz) * 0.92 });
  }

  // Subtle wind-swaying shore pines perched only on far outer rocky headlands
  const pineSpots = [
    [-22.5, 2.3, -27.5, 1.4],
    [-24.2, 2.0, -28.8, 1.1],
    [23.2, 2.1, -28.4, 1.35],
    [24.8, 1.8, -29.6, 1.05],
  ];
  const spruceGeo = createTieredSpruceGeometry();
  const spruceMat = createWindSpruceMaterial(windUniform);
  const spruceInst = new THREE.InstancedMesh(spruceGeo, spruceMat, pineSpots.length);
  const dummy = new THREE.Object3D();
  pineSpots.forEach(([x, y, z, s], i) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(s, s * 1.1, s);
    dummy.rotation.set(0, i * 1.3, 0);
    dummy.updateMatrix();
    spruceInst.setMatrixAt(i, dummy.matrix);
  });
  spruceInst.instanceMatrix.needsUpdate = true;
  scene.add(spruceInst);

  return { pierRocks, pierObs, basaltGroup, basaltObs, glacialGroup, glacialObs, spruceInst };
}

function buildFjordGulls(scene) {
  const gulls = [];
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f4, roughness: 0.7 });
  const wingTipMat = new THREE.MeshStandardMaterial({ color: 0x3b4854, roughness: 0.7 });

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.quadraticCurveTo(0.24, 0.08, 0.56, 0.02);
  wingShape.quadraticCurveTo(0.32, -0.08, 0, -0.06);
  wingShape.closePath();
  const wingGeo = new THREE.ShapeGeometry(wingShape);
  wingGeo.rotateX(-Math.PI / 2);

  for (let i = 0; i < 3; i++) {
    const gull = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34, 6), bodyMat);
    body.rotation.x = Math.PI / 2;
    gull.add(body);

    const wingL = new THREE.Mesh(wingGeo, wingTipMat);
    const wingR = new THREE.Mesh(wingGeo, wingTipMat);
    wingR.scale.x = -1;
    gull.add(wingL, wingR);

    scene.add(gull);
    gulls.push({
      group: gull,
      wingL,
      wingR,
      cx: (i - 1) * 7.5,
      cz: -24 - i * 6,
      rx: 7 + i * 2.5,
      rz: 4.5 + i * 1.6,
      alt: 7.2 + i * 1.7,
      speed: 0.32 + i * 0.06,
      phase: i * 2.1,
    });
  }
  return gulls;
}

export function createEnvironment(scene, renderer, pbrAssets) {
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

  const hemiLight = new THREE.HemisphereLight(0x8d82a8, 0x1c2531, 0.9);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0x9be2f5, 0.9);
  rimLight.position.set(-8, 6, 12);
  scene.add(rimLight);

  scene.fog = new THREE.FogExp2(0x8b6f7a, 0.0085);
  scene.backgroundBlurriness = 0.01;
  scene.environmentIntensity = 1.15;
  // Rotate equirectangular panorama so u = 0.5 hero fjord valley aligns straight ahead (-Z)
  scene.backgroundRotation.y = Math.PI * 0.5;
  scene.environmentRotation.y = Math.PI * 0.5;

  const windUniform = { value: 0 };
  const glowTex = createGlowSpriteTexture();
  const rockMat = createWetRockMaterial(pbrAssets);

  const pier = buildTimberPier(pbrAssets, glowTex);
  scene.add(pier.group);

  const boat = buildClinkerBoat(pbrAssets);
  scene.add(boat);

  const props = buildSpotPropsAndShorePines(scene, rockMat, windUniform);
  scene.add(props.pierRocks);
  scene.add(props.basaltGroup);
  scene.add(props.glacialGroup);

  const gulls = buildFjordGulls(scene);
  let lastMood = null;

  function applyMoodInternal(mood) {
    lastMood = mood;
    const skyTex = pbrAssets.skies[mood.id] ?? null;
    if (skyTex) {
      scene.background = skyTex;
      scene.environment = skyTex;
    } else {
      scene.background = new THREE.Color(mood.skyHorizon);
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

    pier.lanternLight.intensity = mood.lanternIntensity;
    pier.glassMat.emissiveIntensity = 0.8 + mood.lanternIntensity * 0.52;
    pier.glowSprite.material.opacity = Math.min(1, 0.22 + mood.lanternIntensity * 0.16);
    renderer.toneMappingExposure = mood.exposure;
  }

  pbrAssets.ready.then(() => {
    if (lastMood) applyMoodInternal(lastMood);
  });

  return {
    applyMood: applyMoodInternal,

    applySpot(spot, waterSys = null, sim = null) {
      props.pierRocks.visible = spot.id === 'pier';
      props.basaltGroup.visible = spot.id === 'reef';
      props.glacialGroup.visible = spot.id === 'trench';
      props.spruceInst.visible = spot.id !== 'trench';
      pier.group.visible = spot.id === 'pier' || spot.id === 'reef';
      if (spot.id === 'reef') {
        pier.group.position.set(-2.3, 0.1, 0.8);
      } else {
        pier.group.position.set(0, 0, 0);
      }
      const obs =
        spot.id === 'reef'
          ? props.basaltObs
          : spot.id === 'trench'
          ? props.glacialObs
          : props.pierObs;
      if (waterSys) waterSys.setObstacles(obs);
      if (sim) sim.setObstacles(obs);
    },

    update(time, spot) {
      windUniform.value = time;
      const waveY = sampleWaveHeight(boat.position.x, boat.position.z, time, spot.chop);
      const slope = sampleWaveSlope(boat.position.x, boat.position.z, time, spot.chop);
      boat.position.y = 0.12 + waveY * 0.92;
      boat.rotation.z = -slope.dhx * 1.15 + Math.sin(time * 1.3) * 0.03 * spot.chop;
      boat.rotation.x = slope.dhz * 0.85 + Math.cos(time * 1.0) * 0.025 * spot.chop;

      for (const g of gulls) {
        const ang = time * g.speed + g.phase;
        const gx = g.cx + Math.cos(ang) * g.rx;
        const gz = g.cz + Math.sin(ang) * g.rz;
        const gy = g.alt + Math.sin(time * 1.6 + g.phase) * 0.45;
        g.group.position.set(gx, gy, gz);
        g.group.rotation.y = -ang;
        const flap = Math.sin(time * 6.8 + g.phase) * 0.42;
        g.wingL.rotation.z = flap;
        g.wingR.rotation.z = -flap;
      }
    },
  };
}
