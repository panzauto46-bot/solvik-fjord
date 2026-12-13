import * as THREE from 'three';
import { FISH_BEHAVIOR, STATES } from './simulation.js';
import { sampleWaveHeight } from './water-shader.js';

export function createTackleRig(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // Articulated rod shaft built along a flexing curve
  const ROD_SEGMENTS = 18;
  const RADIAL_SEGMENTS = 8;
  const rodGeo = new THREE.CylinderGeometry(0.008, 0.024, 1, RADIAL_SEGMENTS, ROD_SEGMENTS, false);
  const rodMat = new THREE.MeshStandardMaterial({
    color: 0x7a5234,
    roughness: 0.42,
    metalness: 0.25,
  });
  // Instead of static cylinder, build a custom vertex-updated tube mesh along CatmullRomCurve3
  const baseRodMesh = new THREE.Mesh(new THREE.BufferGeometry(), rodMat);
  baseRodMesh.castShadow = true;
  group.add(baseRodMesh);

  // Cork handle + reel seat + brass spinning reel + crank
  const handleGroup = new THREE.Group();
  const corkMat = new THREE.MeshStandardMaterial({ color: 0xb78b5e, roughness: 0.85 });
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.46, 12), corkMat);
  cork.rotation.x = Math.PI / 2;
  handleGroup.add(cork);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc29d57, metalness: 0.85, roughness: 0.26 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x222933, metalness: 0.78, roughness: 0.35 });

  const reelSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.14, 12), darkMetal);
  reelSeat.rotation.x = Math.PI / 2;
  reelSeat.position.set(0, 0, -0.06);
  handleGroup.add(reelSeat);

  const reelBody = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.11), darkMetal);
  reelBody.position.set(0, -0.07, -0.07);
  handleGroup.add(reelBody);

  const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.075, 16), brassMat);
  spool.rotation.x = Math.PI / 2;
  spool.position.set(0, -0.09, -0.14);
  handleGroup.add(spool);

  const crankPivot = new THREE.Group();
  crankPivot.position.set(0.05, -0.07, -0.07);
  const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.07, 0.015), brassMat);
  crankArm.position.y = 0.03;
  crankPivot.add(crankArm);
  const crankKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.035, 10), corkMat);
  crankKnob.rotation.z = Math.PI / 2;
  crankKnob.position.set(0.02, 0.06, 0);
  crankPivot.add(crankKnob);
  handleGroup.add(crankPivot);

  group.add(handleGroup);

  // Rod guide rings along the blank
  const guideRings = [];
  const ringGeo = new THREE.TorusGeometry(0.022, 0.004, 6, 12);
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(ringGeo, brassMat);
    const scale = 1.0 - i * 0.12;
    ring.scale.setScalar(scale);
    group.add(ring);
    guideRings.push(ring);
  }

  // High-contrast 3D braided fishing line tube/ribbon (Line2-free robust TubeGeometry or thick Line + glowing core)
  const LINE_PTS = 24;
  const lineCurvePts = Array.from({ length: LINE_PTS }, () => new THREE.Vector3());
  const lineCurve = new THREE.CatmullRomCurve3(lineCurvePts);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe6f6ff });
  const lineMesh = new THREE.Mesh(new THREE.BufferGeometry(), lineMat);
  group.add(lineMesh);

  // Detailed 3D red-and-ivory cork bobber
  const bobberGroup = new THREE.Group();
  bobberGroup.scale.setScalar(1.38);
  const topDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.095, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshPhysicalMaterial({ color: 0xdf3b2c, roughness: 0.28, clearcoat: 0.7 })
  );
  const bottomDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.095, 16, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48),
    new THREE.MeshPhysicalMaterial({ color: 0xf4efe4, roughness: 0.3, clearcoat: 0.6 })
  );
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.014, 0.22, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd066, emissive: 0xff9b33, emissiveIntensity: 0.45 })
  );
  antenna.position.y = 0.14;
  const keel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.006, 0.16, 8), darkMetal);
  keel.position.y = -0.14;
  bobberGroup.add(topDome, bottomDome, antenna, keel);
  group.add(bobberGroup);

  const curveControlPts = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  const rodCurve = new THREE.CatmullRomCurve3(curveControlPts);

  let rodFrameCount = 0;

  function rebuildTube(mesh, curve, tubularSegments, radiusStart, radiusEnd) {
    const frames = curve.computeFrenetFrames(tubularSegments, false);
    const radialSegs = 6;
    const positions = [];
    const normals = [];
    const indices = [];

    for (let i = 0; i <= tubularSegments; i++) {
      const t = i / tubularSegments;
      const p = curve.getPointAt(t);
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
        normals.push(nx, ny, nz);
        positions.push(p.x + r * nx, p.y + r * ny, p.z + r * nz);
      }
    }

    for (let i = 0; i < tubularSegments; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * (radialSegs + 1) + j;
        const b = (i + 1) * (radialSegs + 1) + j;
        const c = (i + 1) * (radialSegs + 1) + (j + 1);
        const d = i * (radialSegs + 1) + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    mesh.geometry.dispose();
    const geom = new THREE.BufferGeometry();
    geom.setIndex(indices);
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    mesh.geometry = geom;
  }

  return {
    getTipPosition() {
      return curveControlPts[4];
    },

    update(dt, time, sim) {
      const spot = sim.getSpot();
      const rodGear = sim.shop.equipped.rod;
      const lineGear = sim.shop.equipped.line;
      rodMat.color.set(rodGear.color);
      lineMat.color.set(lineGear.color);

      const origin = spot.rodOrigin;
      const aimOffset = sim.aimX * 0.45;

      // Compute rod angle & flex from state
      let pitch = 0.58; // upward angle
      let yaw = -aimOffset * 0.45;
      let bend = 0.08;
      let sideBend = 0;

      if (sim.state === STATES.CHARGING) {
        pitch = 0.58 + sim.chargePower * 0.55;
        bend = 0.14 + sim.chargePower * 0.35;
      } else if (sim.state === STATES.CASTING) {
        pitch = 0.32;
        bend = 0.25 * (1 - sim.castProgress);
      } else if (sim.state === STATES.FIGHTING) {
        const tNorm = Math.min(1, sim.tension / 100);
        pitch = 0.65 - tNorm * 0.24;
        bend = 0.35 + tNorm * 1.12;
        const pullX = THREE.MathUtils.clamp((sim.fishPos.x - origin[0]) * 0.055, -0.85, 0.85);
        sideBend = pullX * (0.45 + tNorm * 0.65);
        yaw = -pullX * 0.35;
      } else if (sim.state === STATES.BITE) {
        pitch = 0.46;
        bend = 0.32 + Math.sin(time * 24) * 0.08;
      } else if (sim.state === STATES.LANDED) {
        pitch = 0.72;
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
          origin[1] + fwdY * len * u - flex,
          origin[2] + fwdZ * len * u
        );
      }

      rebuildTube(baseRodMesh, rodCurve, ROD_SEGMENTS, 0.022, 0.006);

      // Position cork handle & spinning reel at rod base
      handleGroup.position.set(origin[0], origin[1], origin[2]);
      handleGroup.lookAt(
        origin[0] + fwdX * 2,
        origin[1] + fwdY * 2,
        origin[2] + fwdZ * 2
      );
      if (sim.holdingAction && (sim.state === STATES.FIGHTING || sim.state === STATES.DRIFTING)) {
        crankPivot.rotation.x += dt * 13.0;
      }

      // Position guide rings along curve
      for (let i = 0; i < guideRings.length; i++) {
        const u = 0.22 + (i / (guideRings.length - 1)) * 0.76;
        const p = rodCurve.getPointAt(u);
        const tangent = rodCurve.getTangentAt(u);
        guideRings[i].position.copy(p);
        guideRings[i].lookAt(p.clone().add(tangent));
      }

      // Bobber & Line visibility / positioning
      const showLineAndBobber =
        sim.state === STATES.CASTING ||
        sim.state === STATES.DRIFTING ||
        sim.state === STATES.NIBBLE ||
        sim.state === STATES.BITE ||
        sim.state === STATES.FIGHTING;

      lineMesh.visible = showLineAndBobber;
      bobberGroup.visible =
        sim.state === STATES.CASTING ||
        sim.state === STATES.DRIFTING ||
        sim.state === STATES.NIBBLE ||
        sim.state === STATES.BITE ||
        (sim.state === STATES.FIGHTING && sim.fishBehavior !== FISH_BEHAVIOR.BREACH);

      if (showLineAndBobber) {
        const bx = sim.bobberPos.x;
        const bz = sim.bobberPos.z;
        const waveY = sampleWaveHeight(bx, bz, time, spot.chop);

        let by = sim.bobberPos.y;
        if (sim.state === STATES.DRIFTING) {
          by = waveY + Math.sin(time * 2.4) * 0.02;
          bobberGroup.rotation.z = Math.sin(time * 1.8) * 0.08 * spot.chop;
        } else if (sim.state === STATES.NIBBLE) {
          by = waveY - 0.07 + Math.sin(sim.nibblePulse) * 0.06;
          bobberGroup.rotation.z = Math.sin(sim.nibblePulse * 0.7) * 0.22;
        } else if (sim.state === STATES.BITE) {
          by = waveY - 0.16 + Math.sin(time * 18) * 0.04;
          bobberGroup.rotation.z = 0.35 + Math.sin(time * 15) * 0.15;
        } else if (sim.state === STATES.FIGHTING) {
          by = waveY - 0.05;
          bobberGroup.rotation.z = 0.45;
        }
        bobberGroup.position.set(bx, by, bz);

        const tip = curveControlPts[4];
        const endTarget =
          sim.state === STATES.FIGHTING
            ? new THREE.Vector3(
                sim.fishPos.x - (sim.fishBehavior === FISH_BEHAVIOR.BREACH ? 0.55 * sim.breachCounterDir : 0),
                sim.fishPos.y + (sim.fishBehavior === FISH_BEHAVIOR.BREACH ? 0.25 : 0.12),
                sim.fishPos.z
              )
            : new THREE.Vector3(bx, by + 0.18, bz);

        const slack =
          sim.state === STATES.FIGHTING
            ? Math.max(0.02, (1 - sim.tension / 100) * 0.42)
            : sim.state === STATES.CASTING
            ? 0.45
            : 0.75;

        for (let i = 0; i < LINE_PTS; i++) {
          const t = i / (LINE_PTS - 1);
          lineCurvePts[i].lerpVectors(tip, endTarget, t);
          lineCurvePts[i].y -= Math.sin(t * Math.PI) * slack;
        }
        const lineRadius = sim.state === STATES.FIGHTING ? 0.011 : 0.008;
        rebuildTube(lineMesh, lineCurve, 20, lineRadius, lineRadius * 0.85);
      }

      rodFrameCount++;
      void rodFrameCount;
    },
  };
}
