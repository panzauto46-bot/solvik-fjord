import * as THREE from 'three';
import { FISH_BEHAVIOR, STATES } from './simulation.js';
import { sampleWaveHeight, sampleWaveSlope } from './water-shader.js';

function createCorkGripGeometry() {
  const pts = [
    new THREE.Vector2(0.022, -0.26),
    new THREE.Vector2(0.032, -0.23),
    new THREE.Vector2(0.03, -0.14),
    new THREE.Vector2(0.034, -0.05),
    new THREE.Vector2(0.028, 0.04),
    new THREE.Vector2(0.031, 0.14),
    new THREE.Vector2(0.024, 0.24),
    new THREE.Vector2(0.018, 0.26),
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createAerodynamicBobber(darkMetal) {
  const bobberGroup = new THREE.Group();

  const topPts = [
    new THREE.Vector2(0.001, 0.115),
    new THREE.Vector2(0.042, 0.095),
    new THREE.Vector2(0.088, 0.045),
    new THREE.Vector2(0.098, 0.0),
  ];
  const topGeo = new THREE.LatheGeometry(topPts, 20);
  const topMat = new THREE.MeshPhysicalMaterial({
    color: 0xd93526,
    roughness: 0.22,
    clearcoat: 0.85,
  });
  bobberGroup.add(new THREE.Mesh(topGeo, topMat));

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.018, 20),
    new THREE.MeshStandardMaterial({ color: 0xc9a359, metalness: 0.85, roughness: 0.25 })
  );
  bobberGroup.add(collar);

  const botPts = [
    new THREE.Vector2(0.098, 0.0),
    new THREE.Vector2(0.082, -0.045),
    new THREE.Vector2(0.046, -0.105),
    new THREE.Vector2(0.018, -0.155),
    new THREE.Vector2(0.001, -0.165),
  ];
  const botGeo = new THREE.LatheGeometry(botPts, 20);
  const botMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4efe3,
    roughness: 0.28,
    clearcoat: 0.72,
  });
  bobberGroup.add(new THREE.Mesh(botGeo, botMat));

  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.013, 0.24, 10),
    new THREE.MeshStandardMaterial({ color: 0xffd266, emissive: 0xff9d36, emissiveIntensity: 0.55 })
  );
  antenna.position.y = 0.2;
  const tipBead = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffeb99 })
  );
  tipBead.position.y = 0.31;

  const keel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.005, 0.16, 8), darkMetal);
  keel.position.y = -0.22;
  bobberGroup.add(antenna, tipBead, keel);

  bobberGroup.scale.setScalar(1.36);
  return bobberGroup;
}

function createPreallocatedTube(tubularSegments, radialSegs, material) {
  const ringCount = tubularSegments + 1;
  const vertsPerRing = radialSegs + 1;
  const vertCount = ringCount * vertsPerRing;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indices = new Uint16Array(tubularSegments * radialSegs * 6);

  let idx = 0;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * vertsPerRing + j;
      const b = (i + 1) * vertsPerRing + j;
      const c = (i + 1) * vertsPerRing + (j + 1);
      const d = i * vertsPerRing + (j + 1);
      indices[idx++] = a;
      indices[idx++] = b;
      indices[idx++] = d;
      indices[idx++] = b;
      indices[idx++] = c;
      indices[idx++] = d;
    }
  }

  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const normAttr = new THREE.BufferAttribute(normals, 3);
  normAttr.setUsage(THREE.DynamicDrawUsage);

  const geom = new THREE.BufferGeometry();
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.setAttribute('position', posAttr);
  geom.setAttribute('normal', normAttr);

  const mesh = new THREE.Mesh(geom, material);
  mesh.frustumCulled = false;

  const tmpP = new THREE.Vector3();

  return {
    mesh,
    update(curve, radiusStart, radiusEnd) {
      const frames = curve.computeFrenetFrames(tubularSegments, false);
      let vIdx = 0;

      for (let i = 0; i <= tubularSegments; i++) {
        const t = i / tubularSegments;
        curve.getPointAt(t, tmpP);
        const N = frames.normals[i];
        const B = frames.binormals[i];
        const r = radiusStart + (radiusEnd - radiusStart) * t;

        for (let j = 0; j <= radialSegs; j++) {
          const theta = (j / radialSegs) * Math.PI * 2;
          const sin = Math.sin(theta);
          const cos = -Math.cos(theta);
          const nx = cos * N.x + sin * B.x;
          const ny = cos * N.y + sin * B.y;
          const nz = cos * N.z + sin * B.z;

          normals[vIdx] = nx;
          normals[vIdx + 1] = ny;
          normals[vIdx + 2] = nz;
          positions[vIdx] = tmpP.x + r * nx;
          positions[vIdx + 1] = tmpP.y + r * ny;
          positions[vIdx + 2] = tmpP.z + r * nz;
          vIdx += 3;
        }
      }

      posAttr.needsUpdate = true;
      normAttr.needsUpdate = true;
      geom.computeBoundingSphere();
    },
  };
}

export function createTackleRig(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const ROD_SEGMENTS = 20;
  const rodMat = new THREE.MeshPhysicalMaterial({
    color: 0x7a5234,
    roughness: 0.28,
    metalness: 0.28,
    clearcoat: 0.72,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.35,
  });
  const rodTube = createPreallocatedTube(ROD_SEGMENTS, 7, rodMat);
  rodTube.mesh.castShadow = true;
  group.add(rodTube.mesh);

  // Contoured cork handle + detailed spinning reel
  const handleGroup = new THREE.Group();
  const corkMat = new THREE.MeshStandardMaterial({ color: 0xb98c5c, roughness: 0.86 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc5a059, metalness: 0.9, roughness: 0.18, envMapIntensity: 1.45 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x202731, metalness: 0.85, roughness: 0.24, envMapIntensity: 1.3 });
  const spoolLineMat = new THREE.MeshStandardMaterial({ color: 0x99cfe0, roughness: 0.35, metalness: 0.2 });

  const cork = new THREE.Mesh(createCorkGripGeometry(), corkMat);
  handleGroup.add(cork);

  const buttCap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.03, 14), brassMat);
  buttCap.rotation.x = Math.PI / 2;
  buttCap.position.z = 0.265;
  handleGroup.add(buttCap);

  const reelSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.13, 14), darkMetal);
  reelSeat.rotation.x = Math.PI / 2;
  reelSeat.position.set(0, 0, -0.05);
  handleGroup.add(reelSeat);

  const reelFoot = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.075, 0.032), darkMetal);
  reelFoot.position.set(0, -0.045, -0.05);
  reelFoot.rotation.x = 0.2;
  handleGroup.add(reelFoot);

  const reelBody = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), darkMetal);
  reelBody.scale.set(0.78, 0.92, 1.15);
  reelBody.position.set(0, -0.095, -0.04);
  handleGroup.add(reelBody);

  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.042, 16, 1, true), darkMetal);
  rotor.rotation.x = Math.PI / 2;
  rotor.position.set(0, -0.095, -0.115);
  handleGroup.add(rotor);

  const spoolRim = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.068, 18), brassMat);
  spoolRim.rotation.x = Math.PI / 2;
  spoolRim.position.set(0, -0.095, -0.148);
  handleGroup.add(spoolRim);

  const lineCoil = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.046, 18), spoolLineMat);
  lineCoil.rotation.x = Math.PI / 2;
  lineCoil.position.set(0, -0.095, -0.148);
  handleGroup.add(lineCoil);

  const bailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.048, -0.095, -0.115),
    new THREE.Vector3(-0.045, -0.04, -0.16),
    new THREE.Vector3(0.045, -0.04, -0.16),
    new THREE.Vector3(0.048, -0.095, -0.115),
  ]);
  handleGroup.add(new THREE.Mesh(new THREE.TubeGeometry(bailCurve, 14, 0.004, 6, false), brassMat));

  const crankPivot = new THREE.Group();
  crankPivot.position.set(0.044, -0.095, -0.04);
  const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.072, 0.014), brassMat);
  crankArm.position.y = 0.032;
  crankPivot.add(crankArm);
  const crankKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.038, 10), corkMat);
  crankKnob.rotation.z = Math.PI / 2;
  crankKnob.position.set(0.022, 0.064, 0);
  crankPivot.add(crankKnob);
  handleGroup.add(crankPivot);

  group.add(handleGroup);

  const guideItems = [];
  const ringGeo = new THREE.TorusGeometry(0.021, 0.0042, 7, 14);
  const wrapGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.036, 10);
  wrapGeo.rotateX(Math.PI / 2);
  const wrapMat = new THREE.MeshStandardMaterial({ color: 0x151a20, roughness: 0.6 });
  for (let i = 0; i < 6; i++) {
    const holder = new THREE.Group();
    const wrap = new THREE.Mesh(wrapGeo, wrapMat);
    const ring = new THREE.Mesh(ringGeo, brassMat);
    ring.position.y = -0.016;
    const scale = 1.0 - i * 0.12;
    holder.scale.setScalar(scale);
    holder.add(wrap, ring);
    group.add(holder);
    guideItems.push(holder);
  }

  // High-contrast pre-allocated 3D fishing line tube
  const LINE_PTS = 24;
  const lineCurvePts = Array.from({ length: LINE_PTS }, () => new THREE.Vector3());
  const lineCurve = new THREE.CatmullRomCurve3(lineCurvePts);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe8f7ff });
  const lineTube = createPreallocatedTube(22, 6, lineMat);
  group.add(lineTube.mesh);

  const bobberGroup = createAerodynamicBobber(darkMetal);
  group.add(bobberGroup);

  // Underwater fluorocarbon leader line + swivel + baited J-hook suspended below bobber during drift/nibble/bite
  const leaderGroup = new THREE.Group();
  const leaderMat = new THREE.MeshBasicMaterial({ color: 0xbfe6f2, transparent: true, opacity: 0.72 });
  const leaderStrand = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.56, 6), leaderMat);
  leaderStrand.position.y = -0.28;
  leaderGroup.add(leaderStrand);

  const swivel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.036, 8), brassMat);
  swivel.position.y = -0.56;
  leaderGroup.add(swivel);

  const leaderHookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.58, 0),
    new THREE.Vector3(0, -0.65, 0),
    new THREE.Vector3(0.024, -0.68, 0),
    new THREE.Vector3(0.044, -0.65, 0),
    new THREE.Vector3(0.038, -0.615, 0),
  ]);
  const leaderHook = new THREE.Mesh(
    new THREE.TubeGeometry(leaderHookCurve, 12, 0.0055, 6, false),
    new THREE.MeshStandardMaterial({ color: 0xd0dce6, metalness: 0.92, roughness: 0.2 })
  );
  leaderGroup.add(leaderHook);
  group.add(leaderGroup);

  const curveControlPts = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  const rodCurve = new THREE.CatmullRomCurve3(curveControlPts);

  const tmpEndTarget = new THREE.Vector3();
  const tmpHookWorld = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();

  return {
    getTipPosition() {
      return curveControlPts[4];
    },

    update(dt, time, sim, fishSys = null) {
      const spot = sim.getSpot();
      const rodGear = sim.shop.equipped.rod;
      const lineGear = sim.shop.equipped.line;
      rodMat.color.set(rodGear.color);
      lineMat.color.set(lineGear.color);
      spoolLineMat.color.set(lineGear.color);

      const origin = spot.rodOrigin;
      const aimOffset = sim.aimX * 0.45;

      const breathPitch = Math.sin(time * 1.45) * 0.012;
      const breathYaw = Math.cos(time * 0.95) * 0.015;
      const breathY = Math.sin(time * 1.45 + 0.6) * 0.014;

      let pitch = 0.58 + breathPitch;
      let yaw = -aimOffset * 0.45 + breathYaw;
      let bend = 0.08;
      let sideBend = 0;

      if (sim.state === STATES.CHARGING) {
        pitch = 0.58 + sim.chargePower * 0.55;
        bend = 0.14 + sim.chargePower * 0.35;
      } else if (sim.state === STATES.CASTING) {
        pitch = 0.32;
        bend = 0.25 * (1 - sim.castProgress);
      } else if (sim.state === STATES.HOOKSET) {
        pitch = 0.92;
        bend = 0.85;
      } else if (sim.state === STATES.FIGHTING || sim.state === STATES.LANDING) {
        const tNorm = Math.min(1, sim.tension / 100);
        const pumpLift = sim.pumpingAction ? 0.24 : 0.0;
        pitch = 0.64 - tNorm * 0.22 + pumpLift + Math.sin(time * 8.5) * 0.015;
        bend = 0.35 + tNorm * 1.12 + (sim.pumpingAction ? 0.18 : 0);
        const pullX = THREE.MathUtils.clamp((sim.fishPos.x - origin[0]) * 0.055, -0.85, 0.85);
        sideBend = pullX * (0.45 + tNorm * 0.65);
        yaw = -pullX * 0.35;
      } else if (sim.state === STATES.BITE) {
        pitch = 0.46;
        bend = 0.32 + Math.sin(time * 24) * 0.08;
      } else if (sim.state === STATES.LANDED) {
        pitch = 0.72 + breathPitch;
        bend = 0.12;
      }

      const len = 3.15;
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);

      const fwdX = -sinY * cosP;
      const fwdY = sinP;
      const fwdZ = -cosY * cosP;

      for (let i = 0; i < 5; i++) {
        const u = i / 4;
        const flex = Math.pow(u, 2.2) * bend;
        const lat = Math.pow(u, 2.0) * sideBend;
        curveControlPts[i].set(
          origin[0] + fwdX * len * u + lat,
          origin[1] + breathY + fwdY * len * u - flex,
          origin[2] + fwdZ * len * u
        );
      }

      rodTube.update(rodCurve, 0.022, 0.0055);

      handleGroup.position.set(origin[0], origin[1] + breathY, origin[2]);
      tmpLook.set(origin[0] + fwdX * 2, origin[1] + breathY + fwdY * 2, origin[2] + fwdZ * 2);
      handleGroup.lookAt(tmpLook);
      if (sim.holdingAction && (sim.state === STATES.FIGHTING || sim.state === STATES.DRIFTING || sim.state === STATES.LANDING)) {
        crankPivot.rotation.x += dt * 13.0;
      }

      for (let i = 0; i < guideItems.length; i++) {
        const u = 0.22 + (i / (guideItems.length - 1)) * 0.76;
        const p = rodCurve.getPointAt(u);
        const tangent = rodCurve.getTangentAt(u);
        guideItems[i].position.copy(p);
        tmpLook.copy(p).add(tangent);
        guideItems[i].lookAt(tmpLook);
      }

      const isHookedFight =
        sim.state === STATES.HOOKSET ||
        sim.state === STATES.FIGHTING ||
        sim.state === STATES.LANDING;

      const showLineAndBobber =
        sim.state === STATES.CASTING ||
        sim.state === STATES.DRIFTING ||
        sim.state === STATES.NIBBLE ||
        sim.state === STATES.BITE ||
        isHookedFight;

      lineTube.mesh.visible = showLineAndBobber;
      bobberGroup.visible =
        sim.state === STATES.CASTING ||
        sim.state === STATES.DRIFTING ||
        sim.state === STATES.NIBBLE ||
        sim.state === STATES.BITE ||
        (sim.state === STATES.FIGHTING && sim.fishBehavior !== FISH_BEHAVIOR.BREACH);

      const showLeader =
        sim.state === STATES.DRIFTING ||
        sim.state === STATES.NIBBLE ||
        sim.state === STATES.BITE;
      leaderGroup.visible = showLeader;

      if (showLineAndBobber) {
        const bx = sim.bobberPos.x;
        const bz = sim.bobberPos.z;
        const waveY = sampleWaveHeight(bx, bz, time, spot.chop);
        const slope = sampleWaveSlope(bx, bz, time, spot.chop);

        let by = sim.bobberPos.y;
        if (sim.state === STATES.DRIFTING) {
          by = waveY + Math.sin(time * 2.4) * 0.02;
          bobberGroup.rotation.z = -slope.dhx * 1.6 + Math.sin(time * 1.8) * 0.06;
          bobberGroup.rotation.x = slope.dhz * 1.6;
        } else if (sim.state === STATES.NIBBLE) {
          by = waveY - 0.04 - (sim.nibbleDip || 0);
          bobberGroup.rotation.z = Math.sin(time * 12) * 0.16;
        } else if (sim.state === STATES.BITE) {
          by = waveY - 0.16 + Math.sin(time * 18) * 0.04;
          bobberGroup.rotation.z = 0.38 + Math.sin(time * 15) * 0.16;
        } else if (isHookedFight) {
          by = waveY - 0.05;
          bobberGroup.rotation.z = 0.45;
        }
        bobberGroup.position.set(bx, by, bz);

        if (showLeader) {
          leaderGroup.position.set(bx, by - 0.25, bz);
          leaderGroup.rotation.z = Math.sin(time * 2.1) * 0.08 + bobberGroup.rotation.z * 0.35;
          leaderGroup.rotation.x = Math.cos(time * 1.6) * 0.06;
        }

        const tip = curveControlPts[4];
        if (isHookedFight && fishSys && fishSys.getHookWorldPosition(tmpHookWorld)) {
          tmpEndTarget.copy(tmpHookWorld);
        } else if (isHookedFight) {
          tmpEndTarget.set(sim.fishPos.x, sim.fishPos.y + 0.12, sim.fishPos.z);
        } else {
          tmpEndTarget.set(bx, by + 0.18, bz);
        }

        const slack = isHookedFight
          ? Math.max(0.015, (1 - sim.tension / 100) * 0.38)
          : sim.state === STATES.CASTING
          ? 0.45
          : 0.72;

        for (let i = 0; i < LINE_PTS; i++) {
          const t = i / (LINE_PTS - 1);
          lineCurvePts[i].lerpVectors(tip, tmpEndTarget, t);
          lineCurvePts[i].y -= Math.sin(t * Math.PI) * slack;
        }
        const lineRadius = isHookedFight ? 0.0105 : 0.008;
        lineTube.update(lineCurve, lineRadius, lineRadius * 0.85);
      }
    },
  };
}
