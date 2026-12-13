import * as THREE from 'three';
import { STATES } from './simulation.js';

export function createCameraFeel(camera) {
  let trauma = 0;
  let hitstopTimer = 0;
  let fovOffset = 0;
  let fovVel = 0;

  const currentPos = new THREE.Vector3(0, 2.35, 6.2);
  const currentLook = new THREE.Vector3(0, 0.45, -18);
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();

  return {
    addTrauma(amount) {
      trauma = Math.min(1, trauma + amount);
    },

    triggerHitstop(duration = 0.05) {
      hitstopTimer = Math.max(hitstopTimer, duration);
    },

    triggerFovPunch(amount) {
      fovVel += amount;
    },

    consumeSimDt(rawDt) {
      if (hitstopTimer > 0) {
        hitstopTimer = Math.max(0, hitstopTimer - rawDt);
        return 0;
      }
      return rawDt;
    },

    update(dt, realTime, sim, snapOverride = false) {
      const spot = sim.getSpot();
      const basePos = spot.cameraPos;
      const baseLook = spot.lookTarget;

      if (sim.state === STATES.LANDED && sim.lastCatch) {
        // Frame foreground catch showcase cleanly above the water
        desiredPos.set(basePos[0] * 0.35, 2.02, 4.95);
        desiredLook.set(basePos[0] * 0.35, 1.42, 0.6);
      } else if (sim.state === STATES.LANDING && sim.activeFish) {
        desiredPos.set(basePos[0] * 0.45, 2.15, 5.3);
        desiredLook.set(sim.fishPos.x * 0.55, 0.85, Math.min(0.6, sim.fishPos.z * 0.65));
      } else if ((sim.state === STATES.FIGHTING || sim.state === STATES.HOOKSET) && sim.activeFish) {
        const fx = sim.fishPos.x;
        const fz = sim.fishPos.z;
        const fy = Math.max(-0.1, sim.fishPos.y);
        desiredPos.set(
          basePos[0] * 0.65 + fx * 0.28,
          basePos[1] - 0.12,
          basePos[2] - 0.55
        );
        desiredLook.set(fx * 0.65, 0.32 + fy * 0.45, Math.min(-6.5, fz * 0.85));
      } else if (sim.state === STATES.BITE || sim.state === STATES.NIBBLE || sim.state === STATES.DRIFTING) {
        desiredPos.set(basePos[0] + sim.aimX * 0.5, basePos[1], basePos[2]);
        desiredLook.set(sim.bobberPos.x * 0.72, 0.12, Math.min(-6.0, sim.bobberPos.z * 0.88));
      } else {
        desiredPos.set(basePos[0] + sim.aimX * 0.4, basePos[1], basePos[2]);
        desiredLook.set(baseLook[0] + sim.aimX * 4.2, baseLook[1], baseLook[2]);
      }

      const blend = snapOverride ? 1.0 : 1.0 - Math.exp(-dt * 4.5);
      currentPos.lerp(desiredPos, blend);
      currentLook.lerp(desiredLook, blend);

      trauma = Math.max(0, trauma - dt * 1.65);
      const shake = trauma * trauma;
      const sx = (Math.sin(realTime * 27.0) + Math.sin(realTime * 43.0) * 0.5) * 0.08 * shake;
      const sy = (Math.cos(realTime * 31.0) + Math.sin(realTime * 51.0) * 0.5) * 0.08 * shake;

      camera.position.set(currentPos.x + sx, currentPos.y + sy, currentPos.z);
      camera.lookAt(currentLook.x + sx * 0.4, currentLook.y + sy * 0.4, currentLook.z);

      // Spring-damped FOV punch
      const targetFov = sim.state === STATES.LANDED ? 44 : sim.state === STATES.FIGHTING ? 50 : 52;
      const force = -48 * fovOffset - 11 * fovVel;
      fovVel += force * dt;
      fovOffset += fovVel * dt;
      camera.fov = THREE.MathUtils.clamp(targetFov + fovOffset, 40, 62);
      camera.updateProjectionMatrix();
    },
  };
}
