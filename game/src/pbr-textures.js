import * as THREE from 'three';

function derivePbrMaps(image, { normalStrength = 2.6, roughnessMin = 0.28, roughnessMax = 0.88, repeatX = 1, repeatY = 1, wrap = true } = {}) {
  const w = Math.min(512, image.width || 512);
  const h = Math.min(512, image.height || 512);

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sCtx = srcCanvas.getContext('2d');
  sCtx.drawImage(image, 0, 0, w, h);
  const srcData = sCtx.getImageData(0, 0, w, h).data;

  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    luma[i] = (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
  }

  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const nCtx = normCanvas.getContext('2d');
  const nImg = nCtx.createImageData(w, h);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(w, h);

  const sampleL = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return luma[wy * w + wx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleL(x - 1, y - 1);
      const t = sampleL(x, y - 1);
      const tr = sampleL(x + 1, y - 1);
      const l = sampleL(x - 1, y);
      const c = sampleL(x, y);
      const r = sampleL(x + 1, y);
      const bl = sampleL(x - 1, y + 1);
      const b = sampleL(x, y + 1);
      const br = sampleL(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * normalStrength;
      let ny = -dy * normalStrength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      // Dark crevices/cracks are rougher or wetter depending on range; higher luma maps slightly smoother
      const roughVal = roughnessMax - (roughnessMax - roughnessMin) * c;
      const rv = Math.round(Math.max(0, Math.min(255, roughVal * 255)));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;

  for (const tex of [normalMap, roughnessMap]) {
    tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
  }

  return { normalMap, roughnessMap };
}

export function createWaterNormalMap(size = 512) {
  // Periodic tileable 2D value-noise fBm (zero directional stripe artifacts)
  const hashP = (ix, iy, p) => {
    const wx = ((ix % p) + p) % p;
    const wy = ((iy % p) + p) % p;
    const s = Math.sin(wx * 127.1 + wy * 311.7 + p * 19.3) * 43758.5453;
    return s - Math.floor(s);
  };
  const tileNoise = (u, v, period) => {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hashP(ix, iy, period);
    const b = hashP(ix + 1, iy, period);
    const c = hashP(ix, iy + 1, period);
    const d = hashP(ix + 1, iy + 1, period);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  const heights = new Float32Array(size * size);
  const octaves = [
    { period: 6, amp: 0.45 },
    { period: 12, amp: 0.28 },
    { period: 24, amp: 0.16 },
    { period: 48, amp: 0.085 },
  ];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let h = 0;
      for (let i = 0; i < octaves.length; i++) {
        h += tileNoise(u, v, octaves[i].period) * octaves[i].amp;
      }
      heights[y * size + x] = h;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);

  const sampleH = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  const strength = 3.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sampleH(x + 1, y) - sampleH(x - 1, y)) * strength;
      const dy = (sampleH(x, y + 1) - sampleH(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function loadPbrAssets(renderer) {
  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);

  function loadTex(url, { srgb = true, equirect = false, repeatX = 1, repeatY = 1, wrap = true } = {}) {
    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (tex) => {
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          if (equirect) {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
          } else {
            tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
            tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
            tex.repeat.set(repeatX, repeatY);
            tex.anisotropy = maxAniso;
          }
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        (err) => reject(err)
      );
    });
  }

  const waterNormalMap = createWaterNormalMap(512);
  waterNormalMap.anisotropy = maxAniso;

  const assets = {
    skies: {},
    rock: { map: null, normalMap: null, roughnessMap: null },
    wood: { map: null, normalMap: null, roughnessMap: null },
    fishSalmon: { map: null, normalMap: null, roughnessMap: null },
    waterNormalMap,
    ready: null,
  };

  assets.ready = Promise.all([
    loadTex('./assets/sky-dusk.jpg', { equirect: true }),
    loadTex('./assets/sky-dawn.jpg', { equirect: true }),
    loadTex('./assets/sky-day.jpg', { equirect: true }),
    loadTex('./assets/sky-aurora.jpg', { equirect: true }),
    loadTex('./assets/rock-cliff.jpg', { repeatX: 2, repeatY: 2 }),
    loadTex('./assets/wood-pier.jpg', { repeatX: 2, repeatY: 2 }),
    loadTex('./assets/fish-salmon.jpg', { wrap: false }),
  ]).then(([dusk, dawn, day, aurora, rockMap, woodMap, salmonMap]) => {
    assets.skies.dusk = dusk;
    assets.skies.dawn = dawn;
    assets.skies.sun = day;
    assets.skies.aurora = aurora;

    const rockPbr = derivePbrMaps(rockMap.image, {
      normalStrength: 3.2,
      roughnessMin: 0.42,
      roughnessMax: 0.92,
      repeatX: 2,
      repeatY: 2,
    });
    rockPbr.normalMap.anisotropy = maxAniso;
    rockPbr.roughnessMap.anisotropy = maxAniso;
    assets.rock.map = rockMap;
    assets.rock.normalMap = rockPbr.normalMap;
    assets.rock.roughnessMap = rockPbr.roughnessMap;

    const woodPbr = derivePbrMaps(woodMap.image, {
      normalStrength: 2.4,
      roughnessMin: 0.56,
      roughnessMax: 0.94,
      repeatX: 2,
      repeatY: 2,
    });
    woodPbr.normalMap.anisotropy = maxAniso;
    woodPbr.roughnessMap.anisotropy = maxAniso;
    assets.wood.map = woodMap;
    assets.wood.normalMap = woodPbr.normalMap;
    assets.wood.roughnessMap = woodPbr.roughnessMap;

    const fishPbr = derivePbrMaps(salmonMap.image, {
      normalStrength: 1.5,
      roughnessMin: 0.14,
      roughnessMax: 0.36,
      wrap: false,
    });
    fishPbr.normalMap.anisotropy = maxAniso;
    fishPbr.roughnessMap.anisotropy = maxAniso;
    assets.fishSalmon.map = salmonMap;
    assets.fishSalmon.normalMap = fishPbr.normalMap;
    assets.fishSalmon.roughnessMap = fishPbr.roughnessMap;

    return assets;
  });

  return assets;
}
