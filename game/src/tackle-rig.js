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

  // Top crimson pear dome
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

  // Brass waist collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.018, 20),
    new THREE.MeshStandardMaterial({ color: 0xc9a359, metalness: 0.85, roughness: 0.25 })
  );
  bobberGroup.add(collar);

  // Tapered cream lower teardrop belly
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

  // Slender high-vis amber strike antenna + weighted keel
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
  const baseRodMesh = new THREE.Mesh(new THREE.BufferGeometry(), rodMat);
  baseRodMesh.castShadow = true;
  group.add(baseRodMesh);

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

  // Reel foot stem + sculpted gear housing
  const reelFoot = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.075, 0.032), darkMetal);
  reelFoot.position.set(0, -0.045, -0.05);
  reelFoot.rotation.x = 0.2;
  handleGroup.add(reelFoot);

  const reelBody = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), darkMetal);
  reelBody.scale.set(0.78, 0.92, 1.15);
  reelBody.position.set(0, -0.095, -0.04);
  handleGroup.add(reelBody);

  // Rotor + wound line spool + arched bail wire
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
  const bailWire = new THREE.Mesh(new THREE.TubeGeometry(bailCurve, 14, 0.004, 6, false), brassMat);
  handleGroup.add(bailWire);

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

  // Rod guide eyes + dark thread wraps along blank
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

  // High-contrast braided 3D fishing line
  const LINE_PTS = 24;
  const lineCurvePts = Array.from({ length: LINE_PTS }, () => new THREE.Vector3());
  const lineCurve = new THREE.CatmullRomCurve3(lineCurvePts);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe8f7ff });
  const lineMesh = new THREE.Mesh(new THREE.BufferGeometry(), lineMat);
  group.add(lineMesh);

  const bobberGroup = createAerodynamicBobber(darkMetal);
  group.add(bobberGroup);

  const curveControlPts = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  const rodCurve = new THREE.CatmullRomCurve3(curveControlPts);

  function rebuildTube(mesh, curve, tubularSegments, radiusStart, radiusEnd) {
    const frames = curve.computeFrenetFrames(tubularSegments, false);
    const radialSegs = 7;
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
      spoolLineMat.color.set(lineGear.color);

      const origin = spot.rodOrigin;
      const aimOffset = sim.aimX * 0.45;

      // Subtle natural hand-held breathing sway so the rod feels alive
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
      } else if (sim.state === STATES.FIGHTING) {
        const tNorm = Math.min(1, sim.tension / 100);
        pitch = 0.65 - tNorm * 0.24 + Math.sin(time * 8.5) * 0.015;
        bend = 0.35 + tNorm * 1.12;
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

      rebuildTube(baseRodMesh, rodCurve, ROD_SEGMENTS, 0.022, 0.0055);

      handleGroup.position.set(origin[0], origin[1] + breathY, origin[2]);
      handleGroup.lookAt(
        origin[0] + fwdX * 2,
        origin[1] + breathY + fwdY * 2,
        origin[2] + fwdZ * 2
      );
      if (sim.holdingAction && (sim.state === STATES.FIGHTING || sim.state === STATES.DRIFTING)) {
        crankPivot.rotation.x += dt * 13.0;
      }

      for (let i = 0; i < guideItems.length; i++) {
        const u = 0.22 + (i / (guideItems.length - 1)) * 0.76;
        const p = rodCurve.getPointAt(u);
        const tangent = rodCurve.getTangentAt(u);
        guideItems[i].position.copy(p);
        guideItems[i].lookAt(p.clone().add(tangent));
      }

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
        const slope = sampleWaveSlope(bx, bz, time, spot.chop);

        let by = sim.bobberPos.y;
        if (sim.state === STATES.DRIFTING) {
          by = waveY + Math.sin(time * 2.4) * 0.02;
          bobberGroup.rotation.z = -slope.dhx * 1.6 + Math.sin(time * 1.8) * 0.06;
          bobberGroup.rotation.x = slope.dhz * 1.6;
        } else if (sim.state === STATES.NIBBLE) {
          by = waveY - 0.07 + Math.sin(sim.nibblePulse) * 0.06;
          bobberGroup.rotation.z = Math.sin(sim.nibblePulse * 0.7) * 0.26;
        } else if (sim.state === STATES.BITE) {
          by = waveY - 0.16 + Math.sin(time * 18) * 0.04;
          bobberGroup.rotation.z = 0.38 + Math.sin(time * 15) * 0.16;
        } else if (sim.state === STATES.FIGHTING) {
          by = waveY - 0.05;
          bobberGroup.rotation.z = 0.45;
        }
        bobberGroup.position.set(bx, by, bz);

        const tip = curveControlPts[4];
        const endTarget =
          sim.state === STATES.FIGHTING
            ? new THREE.Vector3(
                sim.fishPos.x - (sim.fishBehavior === FISH_BEHAVIOR.BREACH ? 0.56 * sim.breachCounterDir : 0),
                sim.fishPos.y + (sim.fishBehavior === FISH_BEHAVIOR.BREACH ? 0.26 : 0.12),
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
        const lineRadius = sim.state === STATES.FIGHTING ? 0.0105 : 0.008;
        rebuildTube(lineMesh, lineCurve, 22, lineRadius, lineRadius * 0.85);
      }
    },
  };
}
