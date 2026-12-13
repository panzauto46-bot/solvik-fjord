import * as THREE from 'three';
import { FISH_BEHAVIOR, STATES } from './simulation.js';
import { sampleWaveHeight } from './water-shader.js';

function createFishSkinTexture(species) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, species.colors.back);
  grad.addColorStop(0.42, species.colors.flank);
  grad.addColorStop(0.76, species.colors.belly);
  grad.addColorStop(1.0, species.colors.belly);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle iridescent dorsal sheen band
  const irid = ctx.createLinearGradient(0, 20, 512, 130);
  irid.addColorStop(0.0, 'rgba(130, 215, 235, 0.14)');
  irid.addColorStop(0.5, 'rgba(220, 245, 255, 0.22)');
  irid.addColorStop(1.0, 'rgba(120, 195, 220, 0.1)');
  ctx.fillStyle = irid;
  ctx.fillRect(0, 24, 512, 108);

  // Layered diamond fish scales
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1.2;
  for (let x = 14; x < 498; x += 14) {
    for (let y = 20; y < 210; y += 14) {
      const ox = ((y / 14) % 2) * 7;
      ctx.beginPath();
      ctx.arc(x + ox, y, 7, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
    }
  }

  // Lateral line
  ctx.strokeStyle = species.colors.stripe;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.moveTo(64, 118);
  ctx.bezierCurveTo(180, 106, 330, 112, 470, 126);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Species markings
  if (species.shape === 'perch') {
    ctx.fillStyle = species.colors.stripe;
    ctx.globalAlpha = 0.44;
    for (let b = 0; b < 6; b++) {
      ctx.beginPath();
      ctx.ellipse(115 + b * 54, 72, 13, 56, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (species.shape === 'trout' || species.shape === 'cod' || species.shape === 'pike') {
    ctx.fillStyle = species.colors.stripe;
    ctx.globalAlpha = 0.48;
    for (let s = 0; s < 48; s++) {
      const sx = 72 + ((s * 67) % 368);
      const sy = 26 + ((s * 43) % 94);
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2 + (s % 3) * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (species.shape === 'sturgeon') {
    // Pale bony scute ridges along flank
    ctx.fillStyle = species.colors.stripe;
    ctx.globalAlpha = 0.65;
    for (let b = 0; b < 9; b++) {
      ctx.beginPath();
      ctx.moveTo(95 + b * 40, 116);
      ctx.lineTo(108 + b * 40, 109);
      ctx.lineTo(118 + b * 40, 118);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Curved gill operculum + subtle mouth seam
  ctx.strokeStyle = 'rgba(14, 22, 28, 0.58)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(98, 126, 46, -Math.PI * 0.34, Math.PI * 0.36);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(225, 240, 248, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(102, 126, 46, -Math.PI * 0.3, Math.PI * 0.32);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFinTexture(finColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0.0, finColor);
  grad.addColorStop(0.75, finColor);
  grad.addColorStop(1.0, 'rgba(230, 240, 248, 0.65)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Delicate translucent fin rays
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.6;
  for (let r = 0; r < 14; r++) {
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(128, (r / 13) * 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFishMesh(species, isSilhouette = false, pbrAssets = null) {
  const group = new THREE.Group();
  const shapeType = species.shape;

  let len = 1.08;
  let height = 0.21;
  let width = 0.13;
  if (shapeType === 'pike') {
    len = 1.26;
    height = 0.155;
    width = 0.11;
  } else if (shapeType === 'flat') {
    len = 0.9;
    height = 0.085;
    width = 0.42;
  } else if (shapeType === 'cod') {
    len = 1.04;
    height = 0.255;
    width = 0.18;
  } else if (shapeType === 'sturgeon') {
    len = 1.34;
    height = 0.205;
    width = 0.18;
  } else if (shapeType === 'perch') {
    len = 0.8;
    height = 0.245;
    width = 0.14;
  }

  // Higher-resolution body mesh for smooth vertex-level spine flexion
  const bodyGeo = new THREE.SphereGeometry(0.5, 36, 22);
  const pos = bodyGeo.attributes.position;
  const uv = bodyGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i); // -0.5 head .. +0.5 tail
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const t = x + 0.5; // 0 snout -> 1 tail
    // Sleek hydrodynamic fusiform profile tapering cleanly to caudal peduncle
    let profile = Math.sin(Math.pow(t, 0.66) * Math.PI);
    profile = Math.max(0.16, profile);
    if (t > 0.72) {
      const tailTaper = (t - 0.72) / 0.28;
      profile *= 1.0 - tailTaper * 0.48;
    }

    // Subtle snout contour & slightly fuller shoulder
    const snoutLift = t < 0.16 ? (0.16 - t) * 0.08 : 0;
    x = x * len;
    y = y * height * (0.42 + profile * 0.96) + snoutLift;
    z = z * width * (0.38 + profile * 0.94);
    pos.setXYZ(i, x, y, z);

    const uCoord =
      t < 0.16
        ? THREE.MathUtils.clamp(0.24 - (0.16 - t) * 0.4, 0.15, 0.35)
        : THREE.MathUtils.clamp((t - 0.16) * 1.05 + 0.04, 0.04, 0.99);
    uv.setXY(
      i,
      uCoord,
      THREE.MathUtils.clamp(0.5 + (pos.getY(i) / Math.max(0.05, height)) * 0.72, 0.02, 0.98)
    );
  }
  bodyGeo.computeVertexNormals();

  // Save neutral undeformed vertex positions for fluid S-curve spine animation
  const basePositions = new Float32Array(pos.array);

  let bodyMat;
  if (isSilhouette) {
    bodyMat = new THREE.MeshStandardMaterial({
      color: 0x0b1721,
      roughness: 0.45,
      transparent: true,
      opacity: 0.86,
    });
  } else {
    const tint =
      species.id === 'crown-salmon'
        ? new THREE.Color(0xffffff)
        : new THREE.Color(species.colors.flank).lerp(new THREE.Color(0xffffff), 0.55);

    bodyMat = new THREE.MeshPhysicalMaterial({
      color: tint,
      map: pbrAssets?.fishSalmon?.map ?? createFishSkinTexture(species),
      normalMap: pbrAssets?.fishSalmon?.normalMap ?? null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: pbrAssets?.fishSalmon?.roughnessMap ?? null,
      roughness: 0.34,
      metalness: 0.14,
      clearcoat: 0.45,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.95,
    });

    if (pbrAssets && !pbrAssets.fishSalmon.map) {
      pbrAssets.ready.then(() => {
        bodyMat.map = pbrAssets.fishSalmon.map;
        bodyMat.normalMap = pbrAssets.fishSalmon.normalMap;
        bodyMat.roughnessMap = pbrAssets.fishSalmon.roughnessMap;
        bodyMat.needsUpdate = true;
      });
    }
  }

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = !isSilhouette;
  group.add(bodyMesh);

  const finMat = isSilhouette
    ? bodyMat
    : new THREE.MeshPhysicalMaterial({
        map: createFinTexture(species.colors.fin),
        roughness: 0.32,
        clearcoat: 0.58,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      });

  // Curved forked caudal tail fin
  const tailPivot = new THREE.Group();
  const tailBaseX = len * 0.45;
  tailPivot.position.set(tailBaseX, 0, 0);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.025);
  tailShape.quadraticCurveTo(len * 0.12, height * 0.48, len * 0.26, height * 0.78);
  tailShape.quadraticCurveTo(len * 0.17, height * 0.18, len * 0.15, 0);
  tailShape.quadraticCurveTo(len * 0.17, -height * 0.18, len * 0.26, -height * 0.74);
  tailShape.quadraticCurveTo(len * 0.12, -height * 0.46, 0, -0.025);
  tailShape.closePath();

  const tailMesh = new THREE.Mesh(new THREE.ShapeGeometry(tailShape, 12), finMat);
  tailPivot.add(tailMesh);
  group.add(tailPivot);

  // Swept dorsal fin
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(-len * 0.08, height * 0.36);
  dorsalShape.quadraticCurveTo(len * 0.01, height * 0.98, len * 0.12, height * 0.84);
  dorsalShape.quadraticCurveTo(len * 0.17, height * 0.54, len * 0.21, height * 0.32);
  dorsalShape.closePath();
  const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(dorsalShape, 10), finMat);
  group.add(dorsal);

  // Adipose fin on salmonids
  if (shapeType === 'trout') {
    const adShape = new THREE.Shape();
    adShape.moveTo(len * 0.26, height * 0.26);
    adShape.quadraticCurveTo(len * 0.31, height * 0.46, len * 0.35, height * 0.2);
    adShape.closePath();
    group.add(new THREE.Mesh(new THREE.ShapeGeometry(adShape, 6), finMat));
  }

  // Swept anal & pelvic fins
  const analShape = new THREE.Shape();
  analShape.moveTo(len * 0.12, -height * 0.28);
  analShape.quadraticCurveTo(len * 0.2, -height * 0.68, len * 0.28, -height * 0.22);
  analShape.closePath();
  group.add(new THREE.Mesh(new THREE.ShapeGeometry(analShape, 8), finMat));

  const pelvicShape = new THREE.Shape();
  pelvicShape.moveTo(-len * 0.04, -height * 0.36);
  pelvicShape.quadraticCurveTo(len * 0.04, -height * 0.66, len * 0.11, -height * 0.32);
  pelvicShape.closePath();
  group.add(new THREE.Mesh(new THREE.ShapeGeometry(pelvicShape, 8), finMat));

  // Curved organic pectoral fins (attached to pectoral pivot for subtle flutter)
  const pecShape = new THREE.Shape();
  pecShape.moveTo(0, 0);
  pecShape.quadraticCurveTo(len * 0.11, 0.02, len * 0.19, -height * 0.16);
  pecShape.quadraticCurveTo(len * 0.1, -height * 0.26, 0, -height * 0.08);
  pecShape.closePath();
  const pecGeo = new THREE.ShapeGeometry(pecShape, 8);
  pecGeo.rotateY(-0.48);

  const pecL = new THREE.Mesh(pecGeo, finMat);
  pecL.position.set(-len * 0.19, -height * 0.14, width * 0.38);
  const pecR = pecL.clone();
  pecR.scale.z = -1;
  pecR.position.z = -width * 0.38;
  group.add(pecL, pecR);

  let mouthSocket = null;
  let hookAssembly = null;

  if (!isSilhouette) {
    // Realistic sculpted glossy eyes recessed cleanly into head contour
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x161f26, roughness: 0.45 });
    const irisMat = new THREE.MeshStandardMaterial({ color: 0xe3cb84, roughness: 0.16, metalness: 0.45 });
    const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x05070a, roughness: 0.04, clearcoat: 1.0 });
    const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(-len * 0.31, height * 0.1, side * width * 0.37);
      eyeGroup.rotation.y = side * 0.24;

      const socket = new THREE.Mesh(new THREE.TorusGeometry(height * 0.105, height * 0.022, 8, 16), rimMat);
      socket.position.z = side * 0.002;

      const eyeball = new THREE.Mesh(new THREE.SphereGeometry(height * 0.1, 14, 10), irisMat);
      eyeball.scale.set(1.0, 1.0, 0.36);
      eyeball.position.z = side * 0.004;

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(height * 0.06, 12, 10), pupilMat);
      pupil.scale.set(1.0, 1.0, 0.38);
      pupil.position.z = side * 0.018;

      const glint = new THREE.Mesh(new THREE.SphereGeometry(height * 0.022, 8, 6), catchMat);
      glint.position.set(-height * 0.025, height * 0.028, side * 0.036);

      eyeGroup.add(socket, eyeball, pupil, glint);
      group.add(eyeGroup);
    }

    // Mouth/jaw anchor socket + visible metallic J-hook & barrel swivel
    mouthSocket = new THREE.Object3D();
    mouthSocket.position.set(-len * 0.49, -0.015, 0);
    group.add(mouthSocket);

    hookAssembly = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd0dce6, metalness: 0.92, roughness: 0.2 });
    const brassSwivelMat = new THREE.MeshStandardMaterial({ color: 0xc9a050, metalness: 0.88, roughness: 0.25 });

    const hookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.022, 0.018, 0),
      new THREE.Vector3(-0.002, 0.004, 0),
      new THREE.Vector3(0.015, -0.018, 0),
      new THREE.Vector3(0.032, -0.004, 0),
      new THREE.Vector3(0.026, 0.016, 0),
    ]);
    const jHook = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 12, 0.0045, 6, false), steelMat);
    const swivelBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.024, 8), brassSwivelMat);
    swivelBarrel.rotation.z = Math.PI * 0.35;
    swivelBarrel.position.set(-0.034, 0.026, 0);
    hookAssembly.add(jHook, swivelBarrel);
    hookAssembly.visible = false;
    mouthSocket.add(hookAssembly);
  }

  return {
    group,
    bodyGeo,
    basePositions,
    tailPivot,
    tailBaseX,
    pecL,
    pecR,
    dorsal,
    mouthSocket,
    hookAssembly,
    length: len,
  };
}

function applySpineFlexion(fishMesh, phase, waveAmp, archAmount = 0) {
  const { bodyGeo, basePositions, tailPivot, tailBaseX, length } = fishMesh;
  const pos = bodyGeo.attributes.position;
  const count = pos.count;
  const halfLen = length * 0.5;

  for (let i = 0; i < count; i++) {
    const bx = basePositions[i * 3];
    const by = basePositions[i * 3 + 1];
    const bz = basePositions[i * 3 + 2];

    const t = THREE.MathUtils.clamp((bx + halfLen) / length, 0, 1); // 0 snout .. 1 tail
    const flexWeight = Math.pow(t, 1.35);
    const sWave = Math.sin(t * 4.6 - phase) * waveAmp * flexWeight;
    const arch = Math.sin(t * Math.PI) * archAmount;

    pos.setXYZ(i, bx, by + arch * 0.18, bz + sWave + arch * 0.85);
  }
  pos.needsUpdate = true;

  // Align tail fin pivot seamlessly with deformed caudal peduncle
  const tEnd = 0.95;
  const endWave = Math.sin(tEnd * 4.6 - phase) * waveAmp * Math.pow(tEnd, 1.35);
  const endArch = Math.sin(tEnd * Math.PI) * archAmount;
  const dWave = Math.cos(tEnd * 4.6 - phase) * 4.6 * waveAmp * Math.pow(tEnd, 1.35) / length;
  tailPivot.position.set(tailBaseX, endArch * 0.18, endWave + endArch * 0.85);
  tailPivot.rotation.y = -dWave * 0.55;
}

export function createFishAndSplashSystem(scene, pbrAssets) {
  const fishCache = new Map();

  function getOrBuildFish(species) {
    if (!fishCache.has(species.id)) {
      fishCache.set(species.id, createFishMesh(species, false, pbrAssets));
    }
    return fishCache.get(species.id);
  }

  const activeHolder = new THREE.Group();
  scene.add(activeHolder);
  let activeVisual = null;
  let activeSpeciesId = null;

  // Ambient underwater swimming fish silhouettes with live S-curve swim motion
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

  // Enhanced 3D water droplet & misty splash spray pool
  const MAX_DROPLETS = 240;
  const dropGeo = new THREE.SphereGeometry(0.035, 6, 5);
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
      const spd = (deterministic ? 0.75 + (i % 7) * 0.42 : 0.8 + Math.random() * 2.8) * power;
      const up = (deterministic ? 1.15 + (i % 6) * 0.74 : 1.4 + Math.random() * 3.5) * power;
      d.alive = true;
      d.x = x + Math.cos(angle) * (0.08 + (i % 4) * 0.08);
      d.y = y + 0.04 + (deterministic ? (i % 5) * 0.14 : 0);
      d.z = z + Math.sin(angle) * (0.08 + (i % 4) * 0.08);
      d.vx = Math.cos(angle) * spd;
      d.vy = up;
      d.vz = Math.sin(angle) * spd;
      d.life = deterministic ? (i % 4) * 0.08 : 0;
      d.maxLife = 0.58 + (i % 5) * 0.12;
      d.scale = (0.48 + (i % 4) * 0.28) * Math.min(1.4, power);
    }
  }

  function ensureActiveSpecies(species) {
    if (activeSpeciesId === species.id && activeVisual) return;
    while (activeHolder.children.length > 0) activeHolder.remove(activeHolder.children[0]);
    activeVisual = getOrBuildFish(species);
    activeHolder.add(activeVisual.group);
    activeSpeciesId = species.id;
  }

  let smoothYaw = 0;
  let smoothPitch = 0;
  let smoothRoll = 0;

  function lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  return {
    spawnSplash,

    getHookWorldPosition(targetVec) {
      if (activeVisual && activeVisual.mouthSocket && activeHolder.visible) {
        activeHolder.updateMatrixWorld(true);
        activeVisual.mouthSocket.getWorldPosition(targetVec);
        return true;
      }
      return false;
    },

    update(dt, time, sim, camera) {
      const spot = sim.getSpot();

      // Update ambient underwater fish silhouettes with smooth S-curve swim flexion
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
        applySpineFlexion(item, time * 7.5 + s.phase, 0.075, 0);
      }

      const isHookedState =
        sim.state === STATES.HOOKSET ||
        sim.state === STATES.FIGHTING ||
        sim.state === STATES.LANDING;

      // Update hooked or landed 3D fish with fluid S-curve body dynamics & velocity orientation
      if (isHookedState && sim.activeFish) {
        ensureActiveSpecies(sim.activeFish.species);
        activeHolder.visible = true;
        if (activeVisual.hookAssembly) activeVisual.hookAssembly.visible = true;

        const f = sim.activeFish;
        const scale = f.sizeScale * 1.55;
        activeHolder.scale.setScalar(scale);

        const fx = sim.fishPos.x;
        const fz = sim.fishPos.z;
        const waveY = sampleWaveHeight(fx, fz, time, spot.chop);

        const vx = sim.fishVel?.x ?? -1;
        const vy = sim.fishVel?.y ?? 0;
        const vz = sim.fishVel?.z ?? 0;
        const hSpd = Math.hypot(vx, vz);

        if (sim.state === STATES.LANDING) {
          activeHolder.position.set(fx, sim.fishPos.y, fz);
          smoothYaw = lerpAngle(smoothYaw, 0.18, Math.min(1, dt * 8));
          smoothPitch = THREE.MathUtils.lerp(smoothPitch, -0.18, Math.min(1, dt * 8));
          smoothRoll = THREE.MathUtils.lerp(smoothRoll, 0.08, Math.min(1, dt * 8));
          activeHolder.rotation.set(smoothRoll, smoothYaw, smoothPitch);
          applySpineFlexion(activeVisual, time * 11.0, 0.075, 0.03);
        } else if (sim.fishBehavior === FISH_BEHAVIOR.BREACH) {
          const arcY = Math.sin(sim.breachArc * Math.PI) * 1.85;
          activeHolder.position.set(fx, waveY + arcY + 0.18, fz);
          const targetYaw = hSpd > 0.25 ? Math.atan2(vz, -vx) : -0.22 * sim.breachCounterDir;
          const targetPitch = -Math.cos(sim.breachArc * Math.PI) * 0.45;
          smoothYaw = lerpAngle(smoothYaw, targetYaw, Math.min(1, dt * 10));
          smoothPitch = THREE.MathUtils.lerp(smoothPitch, targetPitch, Math.min(1, dt * 10));
          smoothRoll = THREE.MathUtils.lerp(smoothRoll, 0.14 * sim.breachCounterDir, Math.min(1, dt * 10));
          activeHolder.rotation.set(smoothRoll, smoothYaw, smoothPitch);

          const arch = Math.sin(sim.breachArc * Math.PI) * 0.14 * sim.breachCounterDir;
          applySpineFlexion(activeVisual, time * 20.0, 0.095, arch);
          activeVisual.pecL.rotation.x = Math.sin(time * 18) * 0.35;
          activeVisual.pecR.rotation.x = -Math.sin(time * 18) * 0.35;
        } else {
          activeHolder.position.set(fx, waveY + sim.fishPos.y, fz);
          const targetYaw = hSpd > 0.12 ? Math.atan2(vz, -vx) : smoothYaw;
          const targetPitch = hSpd > 0.12 ? THREE.MathUtils.clamp(-Math.atan2(vy, hSpd), -0.65, 0.65) : 0;
          let yawDiff = ((targetYaw - smoothYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          const targetRoll = THREE.MathUtils.clamp(yawDiff * 0.45, -0.35, 0.35);

          smoothYaw = lerpAngle(smoothYaw, targetYaw, Math.min(1, dt * 9));
          smoothPitch = THREE.MathUtils.lerp(smoothPitch, targetPitch, Math.min(1, dt * 8));
          smoothRoll = THREE.MathUtils.lerp(smoothRoll, targetRoll, Math.min(1, dt * 8));
          activeHolder.rotation.set(smoothRoll, smoothYaw, smoothPitch);
          applySpineFlexion(activeVisual, time * 14.0, 0.1, 0);
        }
        activeHolder.updateMatrixWorld(true);
      } else if (sim.state === STATES.LANDED && sim.lastCatch) {
        const c = sim.lastCatch;
        ensureActiveSpecies(c.fish.species);
        activeHolder.visible = true;
        if (activeVisual.hookAssembly) activeVisual.hookAssembly.visible = false;

        const showScale = Math.min(2.15, Math.max(1.25, c.fish.sizeScale * 1.55));
        activeHolder.scale.setScalar(showScale);

        const baseX = spot.cameraPos[0] * 0.35;
        activeHolder.position.set(baseX, 1.55 + Math.sin(time * 2.2) * 0.04, 1.45);
        activeHolder.rotation.set(0.08, Math.sin(time * 0.9) * 0.2 + 0.12, Math.sin(time * 3.1) * 0.04);
        applySpineFlexion(activeVisual, time * 6.2, 0.055, 0.02);
        activeVisual.pecL.rotation.x = Math.sin(time * 5.0) * 0.2;
        activeVisual.pecR.rotation.x = Math.sin(time * 5.0) * 0.2;
        activeHolder.updateMatrixWorld(true);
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
