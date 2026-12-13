import * as THREE from 'three';
import { FISH_BEHAVIOR, STATES } from './simulation.js';
import { sampleWaveHeight } from './water-shader.js';

function createFishSkinTexture(species) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, species.colors.back);
  grad.addColorStop(0.45, species.colors.flank);
  grad.addColorStop(0.82, species.colors.belly);
  grad.addColorStop(1.0, species.colors.belly);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Subtle metallic scale shimmer grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 8; x < 248; x += 11) {
    for (let y = 14; y < 104; y += 11) {
      ctx.beginPath();
      ctx.arc(x + ((y / 11) % 2) * 5, y, 5, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.stroke();
    }
  }

  // Species markings: lateral line, vertical bars, or rosette spots
  ctx.strokeStyle = species.colors.stripe;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(24, 58);
  ctx.quadraticCurveTo(128, 52, 232, 62);
  ctx.stroke();

  if (species.shape === 'perch') {
    ctx.fillStyle = species.colors.stripe;
    ctx.globalAlpha = 0.42;
    for (let b = 0; b < 6; b++) {
      ctx.fillRect(48 + b * 28, 12, 11, 66);
    }
    ctx.globalAlpha = 1;
  } else if (species.shape === 'trout' || species.shape === 'cod' || species.shape === 'pike') {
    ctx.fillStyle = species.colors.stripe;
    ctx.globalAlpha = 0.5;
    for (let s = 0; s < 36; s++) {
      const sx = 34 + ((s * 43) % 185);
      const sy = 16 + ((s * 29) % 48);
      ctx.beginPath();
      ctx.arc(sx, sy, 2.4 + (s % 2), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Gill plate highlight
  ctx.strokeStyle = 'rgba(18, 24, 30, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(54, 64, 24, -Math.PI * 0.35, Math.PI * 0.35);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFishMesh(species, isSilhouette = false) {
  const group = new THREE.Group();
  const shapeType = species.shape;

  // Profile dimensions per body morphology
  let len = 1.05;
  let height = 0.21;
  let width = 0.13;
  if (shapeType === 'pike') {
    len = 1.24;
    height = 0.16;
    width = 0.11;
  } else if (shapeType === 'flat') {
    len = 0.88;
    height = 0.08;
    width = 0.42;
  } else if (shapeType === 'cod') {
    len = 1.02;
    height = 0.26;
    width = 0.18;
  } else if (shapeType === 'sturgeon') {
    len = 1.32;
    height = 0.21;
    width = 0.18;
  } else if (shapeType === 'perch') {
    len = 0.78;
    height = 0.25;
    width = 0.14;
  }

  const bodyGeo = new THREE.SphereGeometry(0.5, 24, 16);
  const pos = bodyGeo.attributes.position;
  const uv = bodyGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i); // -0.5..0.5 (head at -0.5, tail at +0.5)
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const t = x + 0.5; // 0 head -> 1 tail
    // Taper body toward snout and slender caudal peduncle
    let profile = Math.sin(Math.pow(t, 0.72) * Math.PI);
    profile = Math.max(0.14, profile);
    if (t > 0.78) profile *= 0.65;

    x = x * len;
    y = y * height * (0.45 + profile * 0.95);
    z = z * width * (0.42 + profile * 0.9);
    pos.setXYZ(i, x, y, z);

    // Map UVs so head->tail maps cleanly left->right and back->belly maps top->bottom
    uv.setXY(i, t, 0.5 + (pos.getY(i) / Math.max(0.05, height)));
  }
  bodyGeo.computeVertexNormals();

  const bodyMat = isSilhouette
    ? new THREE.MeshStandardMaterial({
        color: 0x0b1721,
        roughness: 0.45,
        transparent: true,
        opacity: 0.86,
      })
    : new THREE.MeshPhysicalMaterial({
        map: createFishSkinTexture(species),
        roughness: 0.2,
        metalness: 0.15,
        clearcoat: 0.92,
        clearcoatRoughness: 0.12,
      });

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = !isSilhouette;
  group.add(bodyMesh);

  const finMat = isSilhouette
    ? bodyMat
    : new THREE.MeshPhysicalMaterial({
        color: species.colors.fin,
        roughness: 0.35,
        clearcoat: 0.6,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      });

  // Tail pivot for swimming flex
  const tailPivot = new THREE.Group();
  tailPivot.position.set(len * 0.44, 0, 0);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.03);
  tailShape.lineTo(len * 0.24, height * 0.68);
  tailShape.lineTo(len * 0.17, 0);
  tailShape.lineTo(len * 0.24, -height * 0.64);
  tailShape.lineTo(0, -0.03);
  tailShape.closePath();

  const tailMesh = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), finMat);
  tailPivot.add(tailMesh);
  group.add(tailPivot);

  // Dorsal fin
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(-len * 0.08, height * 0.38);
  dorsalShape.lineTo(len * 0.06, height * 0.92);
  dorsalShape.lineTo(len * 0.2, height * 0.34);
  dorsalShape.closePath();
  const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(dorsalShape), finMat);
  group.add(dorsal);

  // Anal & Pelvic fins
  const analShape = new THREE.Shape();
  analShape.moveTo(len * 0.1, -height * 0.32);
  analShape.lineTo(len * 0.19, -height * 0.66);
  analShape.lineTo(len * 0.27, -height * 0.26);
  analShape.closePath();
  const anal = new THREE.Mesh(new THREE.ShapeGeometry(analShape), finMat);
  group.add(anal);

  // Pectoral fins
  const pecGeo = new THREE.BufferGeometry();
  const pecVerts = new Float32Array([
    0, 0, 0,
    len * 0.18, -height * 0.12, width * 0.55,
    len * 0.14, -height * 0.28, width * 0.22,
  ]);
  pecGeo.setAttribute('position', new THREE.BufferAttribute(pecVerts, 3));
  pecGeo.computeVertexNormals();
  const pecL = new THREE.Mesh(pecGeo, finMat);
  pecL.position.set(-len * 0.18, -height * 0.14, width * 0.42);
  const pecR = pecL.clone();
  pecR.scale.z = -1;
  pecR.position.z = -width * 0.42;
  group.add(pecL, pecR);

  if (!isSilhouette) {
    // Realistic glossy eye pair
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xe8d99c, roughness: 0.15, metalness: 0.2 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090b0f });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(height * 0.11, 10, 8), eyeMat);
      eye.position.set(-len * 0.34, height * 0.12, side * width * 0.37);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(height * 0.06, 8, 6), pupilMat);
      pupil.position.set(-len * 0.355, height * 0.12, side * width * 0.42);
      group.add(eye, pupil);
    }
  }

  return { group, tailPivot, length: len };
}

export function createFishAndSplashSystem(scene) {
  const fishCache = new Map();

  function getOrBuildFish(species) {
    if (!fishCache.has(species.id)) {
      fishCache.set(species.id, createFishMesh(species, false));
    }
    return fishCache.get(species.id);
  }

  // Active hooked/caught 3D fish container
  const activeHolder = new THREE.Group();
  scene.add(activeHolder);
  let activeVisual = null;
  let activeSpeciesId = null;

  // Ambient underwater swimming fish silhouettes
  const ambientSchool = [];
  const schoolSeeds = [
    { x: -3.2, z: -12.5, phase: 0.4, speed: 0.65, radius: 2.2 },
    { x: 2.8, z: -15.0, phase: 2.1, speed: 0.55, radius: 2.8 },
    { x: -1.1, z: -18.5, phase: 4.0, speed: 0.72, radius: 2.5 },
    { x: 4.5, z: -11.0, phase: 5.3, speed: 0.6, radius: 1.9 },
  ];
  const dummySp = {
    id: 'silhouette',
    shape: 'trout',
    colors: { back: '#162b38', flank: '#162b38', belly: '#162b38', fin: '#162b38', stripe: '#162b38' },
  };
  for (const s of schoolSeeds) {
    const f = createFishMesh(dummySp, true);
    f.group.scale.setScalar(1.32);
    scene.add(f.group);
    ambientSchool.push({ ...f, seed: s });
  }

  // 3D Water droplet & splash spray particle pool
  const MAX_DROPLETS = 180;
  const dropGeo = new THREE.SphereGeometry(0.036, 6, 5);
  const dropMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4fbff,
    emissive: 0x3b5868,
    emissiveIntensity: 0.25,
    roughness: 0.06,
    metalness: 0.04,
    transparent: true,
    opacity: 0.9,
  });
  const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPLETS);
  dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(dropMesh);

  const droplets = Array.from({ length: MAX_DROPLETS }, () => ({
    alive: false,
    x: 0,
    y: -10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.7,
    scale: 1,
  }));
  let dropCursor = 0;
  const dummyObj = new THREE.Object3D();

  function spawnSplash(x, y, z, count = 24, power = 1.0, deterministic = false) {
    for (let i = 0; i < count; i++) {
      const d = droplets[dropCursor];
      dropCursor = (dropCursor + 1) % MAX_DROPLETS;
      const angle = deterministic ? (i / count) * Math.PI * 2 + (i % 3) * 0.3 : Math.random() * Math.PI * 2;
      const spd = (deterministic ? 0.8 + (i % 7) * 0.42 : 0.8 + Math.random() * 2.8) * power;
      const up = (deterministic ? 1.1 + (i % 6) * 0.72 : 1.4 + Math.random() * 3.4) * power;
      d.alive = true;
      d.x = x + Math.cos(angle) * (0.08 + (i % 4) * 0.08);
      d.y = y + 0.04 + (deterministic ? (i % 5) * 0.14 : 0);
      d.z = z + Math.sin(angle) * (0.08 + (i % 4) * 0.08);
      d.vx = Math.cos(angle) * spd;
      d.vy = up;
      d.vz = Math.sin(angle) * spd;
      d.life = deterministic ? (i % 4) * 0.08 : 0;
      d.maxLife = 0.58 + (i % 5) * 0.12;
      d.scale = (0.5 + (i % 4) * 0.28) * Math.min(1.4, power);
    }
  }

  function ensureActiveSpecies(species) {
    if (activeSpeciesId === species.id && activeVisual) return;
    while (activeHolder.children.length > 0) activeHolder.remove(activeHolder.children[0]);
    activeVisual = getOrBuildFish(species);
    activeHolder.add(activeVisual.group);
    activeSpeciesId = species.id;
  }

  return {
    spawnSplash,

    update(dt, time, sim, camera) {
      const spot = sim.getSpot();

      // Update ambient underwater fish silhouettes
      for (const item of ambientSchool) {
        const s = item.seed;
        const approaching =
          (sim.state === STATES.DRIFTING || sim.state === STATES.NIBBLE || sim.state === STATES.BITE) &&
          item === ambientSchool[0];
        let fx, fz, yaw;
        if (approaching) {
          const pull = sim.state === STATES.DRIFTING ? 0.45 : 0.88;
          fx = THREE.MathUtils.lerp(s.x, sim.bobberPos.x - 0.55, pull);
          fz = THREE.MathUtils.lerp(s.z, sim.bobberPos.z - 0.25, pull);
          yaw = Math.atan2(sim.bobberPos.z - fz, -(sim.bobberPos.x - fx));
        } else {
          const ang = time * s.speed + s.phase;
          fx = s.x + Math.cos(ang) * s.radius;
          fz = s.z + Math.sin(ang) * s.radius * 0.7;
          yaw = ang + Math.PI * 0.5;
        }
        const waveY = sampleWaveHeight(fx, fz, time, spot.chop);
        item.group.position.set(fx, waveY - 0.14, fz);
        item.group.rotation.set(0, yaw, 0);
        item.tailPivot.rotation.y = Math.sin(time * 9.0 + s.phase) * 0.32;
      }

      // Update hooked or landed 3D fish
      if (sim.state === STATES.FIGHTING && sim.activeFish) {
        ensureActiveSpecies(sim.activeFish.species);
        activeHolder.visible = true;
        const f = sim.activeFish;
        const scale = f.sizeScale * 1.55;
        activeHolder.scale.setScalar(scale);

        const fx = sim.fishPos.x;
        const fz = sim.fishPos.z;
        const waveY = sampleWaveHeight(fx, fz, time, spot.chop);

        if (sim.fishBehavior === FISH_BEHAVIOR.BREACH) {
          // High dynamic arc leap out of water, broadside to camera so species silhouette reads clearly
          const arcY = Math.sin(sim.breachArc * Math.PI) * 1.85;
          activeHolder.position.set(fx, waveY + arcY + 0.18, fz);
          const pitch = Math.cos(sim.breachArc * Math.PI) * 0.55;
          activeHolder.rotation.set(0.12, -0.22 * sim.breachCounterDir, pitch);
          activeVisual.tailPivot.rotation.y = Math.sin(time * 24) * 0.42;
        } else {
          activeHolder.position.set(fx, waveY + sim.fishPos.y, fz);
          const swimYaw = Math.sin(time * 3.5) * 0.65 + Math.PI * 0.35;
          activeHolder.rotation.set(0, swimYaw, Math.sin(time * 6) * 0.12);
          activeVisual.tailPivot.rotation.y = Math.sin(time * 16) * 0.38;
        }
      } else if (sim.state === STATES.LANDED && sim.lastCatch) {
        const c = sim.lastCatch;
        ensureActiveSpecies(c.fish.species);
        activeHolder.visible = true;
        const showScale = Math.min(2.15, Math.max(1.25, c.fish.sizeScale * 1.55));
        activeHolder.scale.setScalar(showScale);

        const baseX = spot.cameraPos[0] * 0.35;
        // Showcase fish cleanly in sunlit foreground above the water
        activeHolder.position.set(baseX, 1.55 + Math.sin(time * 2.2) * 0.04, 1.45);
        activeHolder.rotation.set(0.08, Math.sin(time * 0.9) * 0.25 + 0.12, Math.sin(time * 3.1) * 0.05);
        activeVisual.tailPivot.rotation.y = Math.sin(time * 7.5) * 0.24;
      } else {
        activeHolder.visible = false;
      }

      // Update droplet particles
      for (let i = 0; i < MAX_DROPLETS; i++) {
        const d = droplets[i];
        if (d.alive) {
          d.life += dt;
          if (d.life >= d.maxLife) {
            d.alive = false;
            dummyObj.position.set(0, -50, 0);
            dummyObj.scale.setScalar(0.001);
          } else {
            d.vy -= 9.8 * dt;
            d.x += d.vx * dt;
            d.y += d.vy * dt;
            d.z += d.vz * dt;
            const fade = 1 - d.life / d.maxLife;
            dummyObj.position.set(d.x, d.y, d.z);
            dummyObj.scale.setScalar(d.scale * fade);
          }
        } else {
          dummyObj.position.set(0, -50, 0);
          dummyObj.scale.setScalar(0.001);
        }
        dummyObj.updateMatrix();
        dropMesh.setMatrixAt(i, dummyObj.matrix);
      }
      dropMesh.instanceMatrix.needsUpdate = true;
      void camera;
    },
  };
}
