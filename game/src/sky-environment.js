import * as THREE from 'three';
import { MOODS } from './config.js';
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

function ridgedFbm(x, y, octaves = 5) {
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

function createWoodTextures() {
  const albedo = document.createElement('canvas');
  albedo.width = 512;
  albedo.height = 512;
  const ctx = albedo.getContext('2d');

  const bump = document.createElement('canvas');
  bump.width = 512;
  bump.height = 512;
  const bCtx = bump.getContext('2d');

  ctx.fillStyle = '#624b39';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 180; i++) {
    const y = (i * 2.9) % 512;
    const tone = i % 3 === 0 ? 'rgba(34, 22, 14, 0.34)' : i % 3 === 1 ? 'rgba(146, 114, 86, 0.22)' : 'rgba(72, 54, 41, 0.28)';
    ctx.strokeStyle = tone;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(160, y + Math.sin(i) * 4, 350, y - Math.cos(i) * 4, 512, y);
    ctx.stroke();

    bCtx.strokeStyle = i % 2 === 0 ? 'rgba(40,40,40,0.45)' : 'rgba(210,210,210,0.28)';
    bCtx.lineWidth = 1.5;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.bezierCurveTo(160, y + Math.sin(i) * 4, 350, y - Math.cos(i) * 4, 512, y);
    bCtx.stroke();
  }

  // Subtle knots & weathering streaks
  for (let k = 0; k < 6; k++) {
    const kx = 60 + k * 78;
    const ky = 70 + ((k * 137) % 360);
    ctx.fillStyle = 'rgba(32, 20, 12, 0.32)';
    ctx.beginPath();
    ctx.ellipse(kx, ky, 14, 5, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

function createGlowSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255, 224, 150, 0.95)');
  g.addColorStop(0.3, 'rgba(255, 178, 84, 0.48)');
  g.addColorStop(1.0, 'rgba(255, 140, 40, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyDome() {
  const geo = new THREE.SphereGeometry(200, 48, 32);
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
      vec3 col = mix(uSkyHorizon, uSkyZenith, pow(h, 0.54));

      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      col += uSunGlow * pow(sunDot, 10.0) * 0.42;
      col += uSunGlow * smoothstep(0.9968, 0.9994, sunDot) * 1.45;

      if (dir.y > 0.025) {
        vec2 cloudUv = dir.xz / (dir.y + 0.24) * 1.25 + vec2(uTime * 0.008, uTime * 0.004);
        float c1 = fbm(cloudUv);
        float c2 = fbm(cloudUv * 2.3 - vec2(uTime * 0.005, 0.0));
        float cloudMask = smoothstep(0.45, 0.82, c1 * 0.7 + c2 * 0.3) * smoothstep(0.02, 0.22, dir.y) * (1.0 - uAuroraStrength * 0.68);
        vec3 cloudCol = mix(uSkyHorizon * 1.12, uSunGlow, 0.26 + 0.48 * pow(sunDot, 3.0));
        col = mix(col, cloudCol, cloudMask * 0.58);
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

        float stars = smoothstep(0.994, 0.999, hash(floor(dir.xz / max(0.15, dir.y) * 115.0)));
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

function createTieredSpruceGeometry() {
  const parts = [];

  // Dark tapered bark trunk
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

  // 4 layered irregular spruce bough tiers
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
      // Ruffle lower skirt edges asymmetrically for organic branch tips
      if (y < 0) {
        const ang = Math.atan2(z, x);
        const branchWave = 0.82 + Math.sin(ang * 5 + t * 1.9) * 0.18 + Math.cos(ang * 3 - t) * 0.1;
        x *= branchWave;
        z *= branchWave;
        y -= Math.abs(Math.sin(ang * 4 + t)) * 0.08;
      }
      pos.setXYZ(i, x, y + tier.y, z);

      const tipBoost = y > 0 ? 1.1 : 0.84;
      col[i * 3] = 0.12 * tier.shade * tipBoost;
      col[i * 3 + 1] = 0.24 * tier.shade * tipBoost;
      col[i * 3 + 2] = 0.17 * tier.shade * tipBoost;
    }
    cone.computeVertexNormals();
    cone.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(cone);
  }

  return mergeGeometries(parts);
}

function buildMountainsAndSpruces(scene) {
  const mountainGroup = new THREE.Group();

  const ridgeSpecs = [
    { x: -58, z: -68, w: 84, d: 44, h: 27, seed: 1.4, segX: 112, segZ: 44 },
    { x: 4, z: -78, w: 96, d: 48, h: 33, seed: 3.1, segX: 128, segZ: 48 },
    { x: 60, z: -64, w: 80, d: 44, h: 25, seed: 5.7, segX: 112, segZ: 44 },
    { x: -72, z: -30, w: 54, d: 52, h: 19, seed: 8.2, segX: 72, segZ: 48 },
    { x: 70, z: -28, w: 54, d: 52, h: 20, seed: 10.6, segX: 72, segZ: 48 },
    // Distant atmospheric haze range
    { x: 0, z: -112, w: 220, d: 56, h: 42, seed: 14.3, segX: 140, segZ: 36 },
  ];

  const ridgeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.03,
    flatShading: false,
  });

  const spruceMatrices = [];
  const spruceColors = [];
  const dummy = new THREE.Object3D();

  for (let rIdx = 0; rIdx < ridgeSpecs.length; rIdx++) {
    const r = ridgeSpecs[rIdx];
    const geo = new THREE.PlaneGeometry(r.w, r.d, r.segX, r.segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const nx = lx / (r.w * 0.5);
      const nz = lz / (r.d * 0.5);

      const envX = Math.pow(Math.max(0, 1 - nx * nx * 0.92), 1.15);
      const envZ = Math.pow(Math.max(0, 1 - nz * nz * 0.94), 1.1);
      const ridge = ridgedFbm(lx * 0.055 + r.seed, lz * 0.065 - r.seed * 0.7, 5);
      const strata = Math.sin(ridge * 14.0 + lx * 0.09) * 0.04;
      const height = Math.max(-0.8, envX * envZ * r.h * (0.28 + ridge * 1.05 + strata) - 0.65);
      pos.setY(i, height);
    }

    geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const y = pos.getY(i);
      const lz = pos.getZ(i);
      const slopeY = norm.getY(i); // 1 = flat, 0 = vertical cliff

      const nTex = noise2D(lx * 0.25 + r.seed, lz * 0.25);
      const snowLine = r.h * (0.52 + nTex * 0.14);

      if (y > snowLine && slopeY > 0.56) {
        c.setHex(0xdce7f0); // alpine snow accumulation on ledges/ridges
      } else if (y < 1.1) {
        c.setHex(0x212931); // wet shoreline granite
      } else if (slopeY > 0.78 && y < r.h * 0.42) {
        c.setHex(0x2d4031); // mossy Nordic heather/pine slope
      } else if (slopeY < 0.65) {
        c.setHex(0x3a434d).lerp(new THREE.Color(0x525d69), nTex * 0.5); // vertical granite cliff strata
      } else {
        c.setHex(0x303b3e).lerp(new THREE.Color(0x46525a), nTex * 0.6);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      // Scatter multi-tiered spruce trees organically along lower/mid slopes (skip distant background range)
      if (rIdx < 5 && y > 1.3 && y < r.h * 0.42 && slopeY > 0.72) {
        const density = hash2(lx * 1.7 + r.seed, lz * 2.3);
        if (density > 0.87) {
          dummy.position.set(r.x + lx, y - 0.15, r.z + lz);
          const s = 0.65 + hash2(lx, lz) * 0.75;
          dummy.scale.set(s, s * (0.95 + hash2(lz, lx) * 0.35), s);
          dummy.rotation.set((hash2(lx, 1) - 0.5) * 0.12, hash2(lx, lz) * Math.PI * 2, (hash2(1, lz) - 0.5) * 0.12);
          dummy.updateMatrix();
          spruceMatrices.push(dummy.matrix.clone());
          const tint = new THREE.Color().setHSL(0.36 + (hash2(lx, 9) - 0.5) * 0.05, 0.28, 0.85 + hash2(9, lz) * 0.3);
          spruceColors.push(tint);
        }
      }
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, ridgeMat);
    mesh.position.set(r.x, 0, r.z);
    mesh.receiveShadow = true;
    mountainGroup.add(mesh);
  }

  const spruceGeo = createTieredSpruceGeometry();
  const spruceMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
  });
  const count = Math.max(1, spruceMatrices.length);
  const spruceInst = new THREE.InstancedMesh(spruceGeo, spruceMat, count);
  for (let i = 0; i < spruceMatrices.length; i++) {
    spruceInst.setMatrixAt(i, spruceMatrices[i]);
    spruceInst.setColorAt(i, spruceColors[i]);
  }
  spruceInst.instanceMatrix.needsUpdate = true;
  if (spruceInst.instanceColor) spruceInst.instanceColor.needsUpdate = true;
  mountainGroup.add(spruceInst);

  scene.add(mountainGroup);
}

function buildSculptedRockMesh(seed, sx, sy, sz, isBasaltStack = false) {
  const geo = new THREE.IcosahedronGeometry(1.0, 4);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const n1 = noise2D(x * 2.2 + seed, z * 2.2 - seed);
    const n2 = ridgedFbm(x * 1.8 + y * 1.2 + seed, z * 1.8 - y * 0.9, 3);

    if (isBasaltStack) {
      // Stepped volcanic basalt terraces + vertical columnar flutes
      const ang = Math.atan2(z, x);
      const columns = Math.abs(Math.sin(ang * 5.0 + seed)) * 0.16;
      const taper = THREE.MathUtils.lerp(1.12, 0.42, (y + 1) * 0.5);
      const step = Math.floor((y + 1) * 3.5) * 0.05;
      const disp = 0.78 + n2 * 0.34 + columns;
      x = x * taper * disp + step;
      z = z * taper * disp - step * 0.6;
      y = y * (0.95 + n1 * 0.22);
    } else {
      // Smoothly weathered coastal granite boulder with fissures
      const disp = 0.78 + n2 * 0.36 + (n1 - 0.5) * 0.18;
      x *= disp;
      z *= disp;
      y = y * (0.85 + n1 * 0.24) + (y > 0 ? 0.06 : 0);
    }
    pos.setXYZ(i, x * sx, y * sy, z * sz);
  }

  geo.computeVertexNormals();
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ny = norm.getY(i);
    const n = noise2D(px * 0.9 + seed, pz * 0.9);

    if (py < -sy * 0.12) {
      c.setHex(0x181f26); // wet dark tidal waterline collar
    } else if (ny > 0.58 && py > sy * 0.15) {
      c.setHex(isBasaltStack ? 0x455159 : 0x3f4c3d).lerp(new THREE.Color(0x636f78), n * 0.45); // lichen/moss highlight
    } else {
      c.setHex(isBasaltStack ? 0x2f3842 : 0x444d56).lerp(new THREE.Color(0x5c6670), n * 0.4);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(geo, mat);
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
    color: 0xd8f1fa,
    emissive: 0x164a5e,
    emissiveIntensity: 0.18,
    roughness: 0.18,
    metalness: 0.02,
    clearcoat: 0.92,
    clearcoatRoughness: 0.1,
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

function buildTimberPier(woodTex, glowTex) {
  const pier = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.018,
    roughness: 0.84,
    metalness: 0.04,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.022,
    color: 0x736355,
    roughness: 0.9,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x20272e,
    roughness: 0.48,
    metalness: 0.82,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0xa48a62,
    roughness: 0.95,
    metalness: 0.02,
  });

  // Heavy support stringer beams beneath planks
  for (const bx of [-2.8, 0, 2.8]) {
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 9.2), darkWoodMat);
    stringer.position.set(bx, 0.5, 6.4);
    stringer.castShadow = true;
    pier.add(stringer);
  }

  // Individual beveled cedar planks with seam gaps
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

  // Side timber curb rails
  for (const sx of [-3.52, 3.52]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 9.2), darkWoodMat);
    curb.position.set(sx, 0.82, 6.3);
    curb.castShadow = true;
    curb.receiveShadow = true;
    pier.add(curb);
  }

  // Submerged pilings wrapped with coiled hemp rope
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

  // Mooring bollards with curved cap & rope loop
  for (const bx of [-3.15, 3.15]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.46, 14), ironMat);
    bollard.position.set(bx, 1.05, 2.25);
    bollard.castShadow = true;
    pier.add(bollard);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), ironMat);
    cap.position.set(bx, 1.24, 2.25);
    pier.add(cap);
  }

  // Coiled dockside rope & weathered wooden tackle crate on pier edge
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

  // Wrought-iron arched post + octagonal brass & glowing glass lantern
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
  const bracket = new THREE.Mesh(new THREE.TubeGeometry(bracketCurve, 16, 0.024, 7, false), ironMat);
  pier.add(bracket);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb8904a, metalness: 0.85, roughness: 0.28 });
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.14, 6), brassMat);
  lanternCap.position.set(-2.32, 2.54, 2.45);
  pier.add(lanternCap);

  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.07, 6), brassMat);
  lanternBase.position.set(-2.32, 2.26, 2.45);
  pier.add(lanternBase);

  const glassMat = new THREE.MeshBasicMaterial({ color: 0xffe4a3 });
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

  return { group: pier, lanternLight, glowSprite };
}

function buildClinkerBoat(woodTex) {
  const boat = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.02,
    color: 0x8f6b49,
    roughness: 0.78,
    metalness: 0.04,
  });
  const oakMat = new THREE.MeshStandardMaterial({ color: 0x453224, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x243b4a, roughness: 0.68 });

  // Sculpted double-ended Nordic skiff hull (curved taper bow/stern)
  const hullGeo = new THREE.CylinderGeometry(0.85, 0.56, 4.2, 18, 8, false, 0, Math.PI);
  hullGeo.rotateZ(Math.PI / 2);
  hullGeo.rotateY(Math.PI / 2);
  const pos = hullGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nz = z / 2.1; // -1 stern .. +1 bow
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

  // Curved gunwale rail along rim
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
  const gunwale = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 36, 0.042, 7, true), trimMat);
  boat.add(gunwale);

  // Thwarts (benches) & resting wooden oars
  for (const bz of [-0.65, 0.45]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.3), oakMat);
    bench.position.set(0, 0.02, bz);
    boat.add(bench);
  }
  for (const side of [-1, 1]) {
    const oarShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 2.2, 8), woodMatOr(woodTex));
    oarShaft.rotation.x = Math.PI / 2;
    oarShaft.position.set(side * 0.34, 0.08, -0.15);
    oarShaft.rotation.z = side * 0.06;
    boat.add(oarShaft);
  }

  boat.position.set(4.9, 0.14, 2.5);
  boat.rotation.y = -0.38;
  return boat;
}

function woodMatOr(woodTex) {
  return new THREE.MeshStandardMaterial({ map: woodTex.map, color: 0xa2835e, roughness: 0.78 });
}

function buildSpotProps() {
  // Spot 1: Timber Pier coastal granite boulders
  const pierRocks = new THREE.Group();
  const pierDefs = [
    [-12.5, -0.45, -16.5, 3.0, 2.2, 2.6, 1.3],
    [13.4, -0.45, -18.0, 3.4, 2.6, 2.8, 3.7],
    [-18.0, -0.5, -26.0, 4.2, 3.4, 3.8, 5.2],
  ];
  const pierObs = [];
  for (const [x, y, z, sx, sy, sz, sd] of pierDefs) {
    const r = buildSculptedRockMesh(sd, sx, sy, sz, false);
    r.position.set(x, y + sy * 0.28, z);
    pierRocks.add(r);
    pierObs.push({ x, z, r: Math.max(sx, sz) * 0.92 });
  }

  // Spot 2: Basalt Reef asymmetric volcanic sea stacks & low wave-washed reefs
  const basaltGroup = new THREE.Group();
  const basaltDefs = [
    [-11.6, -0.45, -17.2, 2.3, 5.8, 2.1, 2.1, true],
    [-14.2, -0.5, -18.8, 2.1, 3.1, 1.9, 4.4, false],
    [-9.2, -0.55, -15.4, 1.6, 1.25, 1.4, 6.7, false],
    [11.8, -0.45, -19.2, 2.6, 6.3, 2.3, 8.3, true],
    [14.8, -0.5, -21.5, 2.2, 3.5, 2.0, 9.9, false],
    [-18.2, -0.5, -28.0, 3.8, 7.6, 3.2, 11.4, true],
    [18.6, -0.5, -30.0, 3.4, 6.8, 3.0, 13.1, true],
  ];
  const basaltObs = [];
  for (const [x, y, z, sx, sy, sz, sd, stack] of basaltDefs) {
    const r = buildSculptedRockMesh(sd, sx, sy, sz, stack);
    r.position.set(x, y + sy * 0.36, z);
    basaltGroup.add(r);
    if (basaltObs.length < 6) {
      basaltObs.push({ x, z, r: Math.max(sx, sz) * 0.95 });
    }
  }

  // Spot 3: Glacial Trench translucent ice floes & deep fjord cliffs
  const glacialGroup = new THREE.Group();
  const floeDefs = [
    [-10.8, -0.1, -16.2, 3.1, 1.25, 2.5, 1.8],
    [11.4, -0.1, -20.5, 3.8, 1.7, 3.1, 3.5],
    [-15.8, -0.15, -27.5, 4.8, 2.9, 4.1, 6.2],
    [17.2, -0.15, -31.5, 5.2, 3.3, 4.4, 8.9],
    [-6.8, -0.08, -23.0, 2.2, 0.85, 1.8, 10.4],
  ];
  const glacialObs = [];
  for (const [x, y, z, sx, sy, sz, sd] of floeDefs) {
    const f = buildSculptedIceFloe(sd, sx, sy, sz);
    f.position.set(x, y + sy * 0.24, z);
    glacialGroup.add(f);
    glacialObs.push({ x, z, r: Math.max(sx, sz) * 0.92 });
  }

  return { pierRocks, pierObs, basaltGroup, basaltObs, glacialGroup, glacialObs };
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
      cz: -22 - i * 6,
      rx: 7 + i * 2.5,
      rz: 4.5 + i * 1.6,
      alt: 7.5 + i * 1.8,
      speed: 0.32 + i * 0.06,
      phase: i * 2.1,
    });
  }
  return gulls;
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

  const woodTex = createWoodTextures();
  const glowTex = createGlowSpriteTexture();

  buildMountainsAndSpruces(scene);
  const pier = buildTimberPier(woodTex, glowTex);
  scene.add(pier.group);

  const boat = buildClinkerBoat(woodTex);
  scene.add(boat);

  const props = buildSpotProps();
  scene.add(props.pierRocks);
  scene.add(props.basaltGroup);
  scene.add(props.glacialGroup);

  const gulls = buildFjordGulls(scene);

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
      pier.glowSprite.material.opacity = Math.min(1, 0.18 + mood.lanternIntensity * 0.16);
      renderer.toneMappingExposure = mood.exposure;
    },

    applySpot(spot, waterSys = null) {
      props.pierRocks.visible = spot.id === 'pier';
      props.basaltGroup.visible = spot.id === 'reef';
      props.glacialGroup.visible = spot.id === 'trench';
      pier.group.visible = spot.id === 'pier' || spot.id === 'reef';
      if (spot.id === 'reef') {
        pier.group.position.set(-2.3, 0.1, 0.8);
      } else {
        pier.group.position.set(0, 0, 0);
      }
      if (waterSys) {
        const obs =
          spot.id === 'reef'
            ? props.basaltObs
            : spot.id === 'trench'
            ? props.glacialObs
            : props.pierObs;
        waterSys.setObstacles(obs);
      }
    },

    update(time, spot) {
      sky.uniforms.uTime.value = time;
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
