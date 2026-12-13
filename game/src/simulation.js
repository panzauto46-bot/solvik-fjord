import { MOODS, PHYSICS, SPOTS } from './config.js';
import { createRng, pickWeighted, range } from './random.js';
import { TackleShopAndLedger } from './shop.js';
import { SPECIES } from './species.js';

export const STATES = {
  IDLE: 'IDLE',
  CHARGING: 'CHARGING',
  CASTING: 'CASTING',
  DRIFTING: 'DRIFTING',
  NIBBLE: 'NIBBLE',
  BITE: 'BITE',
  HOOKSET: 'HOOKSET',
  FIGHTING: 'FIGHTING',
  LANDING: 'LANDING',
  LANDED: 'LANDED',
  ESCAPED: 'ESCAPED',
};

export const FISH_BEHAVIOR = {
  REST: 'REST',
  SURGE: 'SURGE',
  BREACH: 'BREACH',
};

export class FishingSimulation {
  constructor(seed = 1) {
    this.rng = createRng(seed);
    this.shop = new TackleShopAndLedger();
    this.spotIndex = 0;
    this.moodIndex = 2; // Golden Dusk default
    this.state = STATES.IDLE;
    this.simTime = 0;

    this.aimX = 0; // -1..1 across water width
    this.chargePower = 0;
    this.chargeDir = 1;

    this.bobberPos = { x: 0, y: 0, z: -12 };
    this.castStart = { x: 0.7, y: 1.5, z: 4.9 };
    this.castTarget = { x: 0, y: 0, z: -16 };
    this.castProgress = 0;
    this.castDistance = 0;
    this.waterDepth = 3.5;

    this.driftTimer = 0;
    this.nextNibbleIn = 2.0;
    this.nibbleDuration = 1.5;
    this.nibbleElapsed = 0;
    this.nibbleTapCount = 3;
    this.nibbleDip = 0;
    this.lastTapIndex = -1;
    this.biteDuration = 2.0;
    this.biteTimer = 0;
    this.hooksetTimer = 0;
    this.hooksetQuality = 1.0;

    this.activeFish = null;
    this.fishPos = { x: 0, y: -0.4, z: -16 };
    this.fishVel = { x: -1, y: 0, z: 0 };
    this.fishBehavior = FISH_BEHAVIOR.REST;
    this.behaviorTimer = 1.6;
    this.breachCounterDir = 0; // -1 left, +1 right
    this.breachArc = 0;

    this.tension = 0; // 0..100
    this.dragSetting = 0.55; // 0.20..0.90
    this.slackTimer = 0;
    this.lineOut = 16;
    this.dragSlipCooldown = 0;

    this.landingTimer = 0;
    this.landingDuration = 0.85;
    this.landingStartPos = { x: 0, y: -0.1, z: -3 };

    this.holdingAction = false;
    this.pumpingAction = false;
    this.prevPumping = false;
    this.pumpBoostTimer = 0;
    this.steerInput = 0; // -1 left (A), +1 right (D)
    this.mouseDeltaX = 0;

    this.obstacles = [];
    this.lastCatch = null;
    this.escapeReason = '';
    this.listeners = [];
  }

  onEvent(fn) {
    this.listeners.push(fn);
  }

  emit(type, payload = {}) {
    for (const fn of this.listeners) fn(type, payload);
  }

  setObstacles(list) {
    this.obstacles = Array.isArray(list) ? list : [];
  }

  getSpot() {
    return SPOTS[this.spotIndex];
  }

  getMood() {
    return MOODS[this.moodIndex];
  }

  setSpot(index) {
    const nextIdx = ((index % SPOTS.length) + SPOTS.length) % SPOTS.length;
    if (nextIdx === this.spotIndex) return;
    this.spotIndex = nextIdx;
    this.cancelToIdle();
    this.emit('spot_change', { spot: this.getSpot() });
  }

  cycleMood() {
    this.moodIndex = (this.moodIndex + 1) % MOODS.length;
    this.emit('mood_change', { mood: this.getMood() });
  }

  setMoodById(id) {
    const idx = MOODS.findIndex((m) => m.id === id);
    if (idx >= 0) {
      this.moodIndex = idx;
      this.emit('mood_change', { mood: this.getMood() });
    }
  }

  setSpotById(id) {
    const idx = SPOTS.findIndex((s) => s.id === id);
    if (idx >= 0) {
      this.spotIndex = idx;
      this.cancelToIdle();
      this.emit('spot_change', { spot: this.getSpot() });
    }
  }

  adjustDrag(delta) {
    const next = Math.round(Math.max(0.2, Math.min(0.9, this.dragSetting + delta)) * 100) / 100;
    if (next !== this.dragSetting) {
      this.dragSetting = next;
      this.emit('drag_change', { drag: this.dragSetting });
    }
    return this.dragSetting;
  }

  setPumping(active) {
    this.pumpingAction = Boolean(active);
  }

  releaseAllInputs() {
    this.holdingAction = false;
    this.pumpingAction = false;
    this.steerInput = 0;
    this.mouseDeltaX = 0;
  }

  cancelToIdle() {
    this.state = STATES.IDLE;
    this.activeFish = null;
    this.tension = 0;
    this.slackTimer = 0;
    this.chargePower = 0;
    this.holdingAction = false;
    this.pumpingAction = false;
    this.breachArc = 0;
  }

  setAimFromNormalized(nx) {
    this.aimX = Math.max(-1, Math.min(1, nx));
  }

  beginHoldAction() {
    this.holdingAction = true;
    if (this.state === STATES.IDLE || this.state === STATES.LANDED || this.state === STATES.ESCAPED) {
      this.state = STATES.CHARGING;
      this.chargePower = 0.14;
      this.chargeDir = 1;
      this.lastCatch = null;
      this.escapeReason = '';
      this.emit('charge_start');
    } else if (this.state === STATES.BITE) {
      this.attemptHookset();
    } else if (this.state === STATES.NIBBLE) {
      // Struck too early before fish committed -> spook fish & return to drifting
      const bx = this.bobberPos.x;
      const bz = this.bobberPos.z;
      this.state = STATES.DRIFTING;
      this.driftTimer = 0;
      this.nibbleDip = 0;
      this.nextNibbleIn = range(this.rng, 2.2, 3.8) / this.shop.equipped.lure.biteSpeed;
      this.activeFish = this.spawnFishInstance();
      this.emit('spook', { x: bx, z: bz });
    }
  }

  endHoldAction() {
    this.holdingAction = false;
    if (this.state === STATES.CHARGING) {
      this.launchCast();
    }
  }

  launchCast() {
    const spot = this.getSpot();
    const rod = this.shop.equipped.rod;
    const minD = PHYSICS.minCastDist;
    const maxD = rod.castMax;
    const dist = minD + (maxD - minD) * Math.max(0.18, this.chargePower);
    const targetX = this.aimX * PHYSICS.aimSpreadX;
    const targetZ = 2.0 - dist;

    this.castDistance = dist;
    this.lineOut = dist;
    this.waterDepth = spot.depthBase + dist * spot.depthSlope * 0.35 + this.shop.equipped.lure.depthOffset * 0.45;
    this.castStart = { x: spot.rodOrigin[0], y: spot.rodOrigin[1] + 1.2, z: spot.rodOrigin[2] - 1.8 };
    this.castTarget = { x: targetX, y: 0, z: targetZ };
    this.bobberPos = { ...this.castStart };
    this.castProgress = 0;
    this.state = STATES.CASTING;
    this.emit('cast', { distance: dist, targetX, targetZ });
  }

  selectCandidateSpecies() {
    const spot = this.getSpot();
    const mood = this.getMood();
    const lure = this.shop.equipped.lure;
    const depth = this.waterDepth;

    return pickWeighted(this.rng, SPECIES, (sp) => {
      let weight = sp.spots.includes(spot.id) ? 3.5 : 0.35;
      if (sp.moods.includes(mood.id)) weight *= 1.85;
      const [dMin, dMax] = sp.idealDepth;
      if (depth >= dMin && depth <= dMax) weight *= 1.75;
      else weight *= 0.55;
      if (sp.tier.includes('TROPHY') || sp.tier.includes('RARE')) {
        weight *= lure.trophyWeight;
      }
      return weight;
    });
  }

  spawnFishInstance(speciesObj = null) {
    const sp = speciesObj ?? this.selectCandidateSpecies();
    const lure = this.shop.equipped.lure;
    const roll = Math.pow(this.rng(), Math.max(0.55, 1.08 - (lure.trophyWeight - 1) * 0.25));
    const weightKg = Math.round((sp.weightRange[0] + (sp.weightRange[1] - sp.weightRange[0]) * roll) * 100) / 100;
    const sizeScale = 0.8 + ((weightKg - sp.weightRange[0]) / Math.max(0.5, sp.weightRange[1] - sp.weightRange[0])) * 0.65;

    return {
      species: sp,
      weightKg,
      sizeScale,
      maxStamina: sp.stamina * (0.85 + sizeScale * 0.3),
      stamina: sp.stamina * (0.85 + sizeScale * 0.3),
      kr: Math.max(12, Math.round(weightKg * sp.krPerKg)),
    };
  }

  attemptHookset() {
    if (this.state !== STATES.BITE) return;
    if (!this.activeFish) this.activeFish = this.spawnFishInstance();
    this.hooksetQuality = Math.max(0.5, Math.min(1.0, this.biteTimer / Math.max(0.5, this.biteDuration) + 0.25));
    this.activeFish.stamina = Math.max(10, this.activeFish.stamina * (1.0 - (this.hooksetQuality - 0.5) * 0.14));

    this.state = STATES.HOOKSET;
    this.hooksetTimer = 0.35;
    this.fishBehavior = FISH_BEHAVIOR.REST;
    this.behaviorTimer = range(this.rng, 1.4, 2.3);
    this.tension = 44;
    this.slackTimer = 0;
    this.breachArc = 0;
    this.fishPos = { x: this.bobberPos.x, y: -0.35, z: this.bobberPos.z };
    this.fishVel = { x: (this.rng() < 0.5 ? -1 : 1) * 1.6, y: -0.3, z: -1.4 };

    this.emit('hookset', {
      fish: this.activeFish,
      x: this.bobberPos.x,
      z: this.bobberPos.z,
      quality: this.hooksetQuality,
    });
  }

  enterNibble() {
    this.state = STATES.NIBBLE;
    this.nibbleElapsed = 0;
    this.nibbleDuration = range(this.rng, 1.15, 2.0);
    this.nibbleTapCount = Math.floor(range(this.rng, 2, 4.9));
    this.nibbleDip = 0;
    this.lastTapIndex = -1;
    this.biteDuration = range(this.rng, PHYSICS.biteWindowMin, PHYSICS.biteWindowMax);
    this.emit('nibble', { x: this.bobberPos.x, z: this.bobberPos.z });
  }

  step(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.simTime += clampedDt;

    if (this.state === STATES.CHARGING) {
      this.chargePower += this.chargeDir * clampedDt * 1.15;
      if (this.chargePower >= 1) {
        this.chargePower = 1;
        this.chargeDir = -1;
      } else if (this.chargePower <= 0.14) {
        this.chargePower = 0.14;
        this.chargeDir = 1;
      }
      return;
    }

    if (this.state === STATES.CASTING) {
      const flightDuration = Math.max(0.45, this.castDistance / PHYSICS.castFlightSpeed);
      this.castProgress += clampedDt / flightDuration;
      const t = Math.min(1, this.castProgress);
      const arcHeight = 2.6 + this.castDistance * 0.12;
      this.bobberPos.x = this.castStart.x + (this.castTarget.x - this.castStart.x) * t;
      this.bobberPos.z = this.castStart.z + (this.castTarget.z - this.castStart.z) * t;
      this.bobberPos.y =
        this.castStart.y * (1 - t) + this.castTarget.y * t + Math.sin(t * Math.PI) * arcHeight;

      if (t >= 1) {
        this.bobberPos.y = 0;
        this.state = STATES.DRIFTING;
        this.driftTimer = 0;
        const speedMult = this.shop.equipped.lure.biteSpeed;
        this.nextNibbleIn = range(this.rng, 1.8, 3.5) / speedMult;
        this.activeFish = this.spawnFishInstance();
        this.emit('splash', { x: this.bobberPos.x, z: this.bobberPos.z, strength: 0.75 });
      }
      return;
    }

    if (this.state === STATES.DRIFTING) {
      this.driftTimer += clampedDt;
      if (this.holdingAction) {
        this.lineOut = Math.max(2.4, this.lineOut - clampedDt * 4.8);
        const dirX = this.castStart.x - this.bobberPos.x;
        const dirZ = this.castStart.z - this.bobberPos.z;
        const len = Math.hypot(dirX, dirZ) || 1;
        const stepDist = Math.min(len, clampedDt * 4.4);
        this.bobberPos.x += (dirX / len) * stepDist;
        this.bobberPos.z += (dirZ / len) * stepDist;
        if (this.lineOut <= 2.8) {
          this.cancelToIdle();
          return;
        }
      }
      if (this.driftTimer >= this.nextNibbleIn) {
        this.enterNibble();
      }
      return;
    }

    if (this.state === STATES.NIBBLE) {
      this.nibbleElapsed += clampedDt;
      const p = Math.min(1, this.nibbleElapsed / this.nibbleDuration);
      const tapFloat = p * this.nibbleTapCount;
      const tapIdx = Math.floor(tapFloat);
      const tapFrac = tapFloat - tapIdx;

      // Rhythmic bobber dips on each tap
      this.nibbleDip = Math.sin(Math.min(1, tapFrac * 1.45) * Math.PI) * 0.095;
      if (tapIdx > this.lastTapIndex && tapIdx < this.nibbleTapCount) {
        this.lastTapIndex = tapIdx;
        this.emit('nibble', { x: this.bobberPos.x, z: this.bobberPos.z });
      }

      if (this.nibbleElapsed >= this.nibbleDuration) {
        this.state = STATES.BITE;
        this.biteTimer = this.biteDuration;
        this.nibbleDip = 0;
        this.emit('bite', { x: this.bobberPos.x, z: this.bobberPos.z, fish: this.activeFish });
      }
      return;
    }

    if (this.state === STATES.BITE) {
      this.biteTimer -= clampedDt;
      if (this.biteTimer <= 0) {
        this.state = STATES.DRIFTING;
        this.driftTimer = 0;
        this.nextNibbleIn = range(this.rng, 1.6, 3.0) / this.shop.equipped.lure.biteSpeed;
        this.activeFish = this.spawnFishInstance();
        this.emit('bite_missed', { x: this.bobberPos.x, z: this.bobberPos.z });
      }
      return;
    }

    if (this.state === STATES.HOOKSET) {
      this.hooksetTimer -= clampedDt;
      this.fishPos.x += this.fishVel.x * clampedDt * 0.5;
      this.fishPos.z += this.fishVel.z * clampedDt * 0.5;
      this.fishPos.y = Math.max(-0.55, this.fishPos.y + this.fishVel.y * clampedDt * 0.4);
      this.bobberPos.x = this.fishPos.x;
      this.bobberPos.z = this.fishPos.z;
      if (this.hooksetTimer <= 0) {
        this.state = STATES.FIGHTING;
      }
      return;
    }

    if (this.state === STATES.FIGHTING && this.activeFish) {
      this.stepFighting(clampedDt);
      return;
    }

    if (this.state === STATES.LANDING && this.activeFish) {
      this.stepLanding(clampedDt);
    }
  }

  stepFighting(dt) {
    const fish = this.activeFish;
    const sp = fish.species;
    const rod = this.shop.equipped.rod;
    const line = this.shop.equipped.line;
    const spot = this.getSpot();

    this.behaviorTimer -= dt;
    if (this.behaviorTimer <= 0) {
      const roll = this.rng();
      if (this.fishBehavior === FISH_BEHAVIOR.REST) {
        if (roll < sp.breachChance && this.lineOut > 5.2) {
          this.fishBehavior = FISH_BEHAVIOR.BREACH;
          this.behaviorTimer = 1.45;
          this.breachCounterDir = this.rng() < 0.5 ? -1 : 1;
          this.breachArc = 0;
          this.emit('breach', { x: this.fishPos.x, z: this.fishPos.z, dir: this.breachCounterDir });
        } else if (roll < sp.breachChance + sp.surgeChance) {
          this.fishBehavior = FISH_BEHAVIOR.SURGE;
          this.behaviorTimer = range(this.rng, 1.35, 2.25);
          this.emit('surge', { x: this.fishPos.x, z: this.fishPos.z });
        } else {
          this.behaviorTimer = range(this.rng, 1.3, 2.1);
        }
      } else {
        this.fishBehavior = FISH_BEHAVIOR.REST;
        this.breachArc = 0;
        this.behaviorTimer = range(this.rng, 1.45, 2.35);
      }
    }

    const combinedSteer = Math.max(
      -1,
      Math.min(1, this.steerInput + Math.sign(this.mouseDeltaX) * (Math.abs(this.mouseDeltaX) > 2 ? 1 : 0))
    );
    this.mouseDeltaX *= 0.5;

    // Pump rod state transitions: releasing pump gives brief pump-recovery window for efficient reeling
    if (this.prevPumping && !this.pumpingAction) {
      this.pumpBoostTimer = 0.75;
    }
    this.prevPumping = this.pumpingAction;
    if (this.pumpBoostTimer > 0) this.pumpBoostTimer = Math.max(0, this.pumpBoostTimer - dt);

    const lineCeiling = line.tensionScale;
    const behaviorPullMult =
      this.fishBehavior === FISH_BEHAVIOR.SURGE
        ? 1.42
        : this.fishBehavior === FISH_BEHAVIOR.BREACH
        ? 1.18
        : 0.48;
    const fishPullForce = sp.power * (0.78 + fish.sizeScale * 0.3) * behaviorPullMult;
    const dragThreshold = this.dragSetting * 88 * lineCeiling;
    const clutchSlipping = fishPullForce > dragThreshold;

    let tensionDelta = 0;
    let reelSpeed = 0;

    if (this.fishBehavior === FISH_BEHAVIOR.REST) {
      if (this.holdingAction) {
        const pumpMult = this.pumpBoostTimer > 0 ? 1.42 : 1.0;
        const eqTension = Math.min(78, 36 + this.dragSetting * 38 + (this.pumpingAction ? 8 : 0));
        if (this.tension < eqTension) {
          tensionDelta += ((16 + sp.power * 0.22) * (0.75 + this.dragSetting * 0.55)) / lineCeiling;
        } else {
          tensionDelta += (eqTension - this.tension) * 1.8;
        }
        const fatigueBonus = 1 + (1 - fish.stamina / fish.maxStamina) * 0.68;
        reelSpeed = 3.6 * rod.reelPower * fatigueBonus * pumpMult;
        fish.stamina = Math.max(0, fish.stamina - dt * 15 * rod.reelPower);
      } else {
        tensionDelta -= PHYSICS.tensionDecayRate * rod.tensionRelief;
      }

      if (this.pumpingAction) {
        if (!this.holdingAction) {
          const pumpTarget = Math.min(72, 34 + this.dragSetting * 34);
          tensionDelta += (pumpTarget - this.tension) * 1.6;
        }
        fish.stamina = Math.max(0, fish.stamina - dt * 11 * rod.reelPower);
      }
    } else if (this.fishBehavior === FISH_BEHAVIOR.SURGE) {
      if (this.holdingAction || this.pumpingAction) {
        // Fighting directly into a surge with high drag spikes tension toward snap
        const dragRisk = 0.65 + this.dragSetting * 0.85;
        tensionDelta += ((PHYSICS.tensionSurgePenalty + sp.power * 0.45) * dragRisk) / lineCeiling;
        reelSpeed = clutchSlipping ? -1.4 : 0.35;
      } else if (clutchSlipping) {
        // Reel clutch slips smoothly, paying out line while keeping tension near drag ceiling
        const targetT = Math.min(86, this.dragSetting * 92);
        tensionDelta += (targetT - this.tension) * 2.5;
        reelSpeed = -Math.min(4.8, (fishPullForce - dragThreshold) * 0.085 + 1.1);
        fish.stamina = Math.max(0, fish.stamina - dt * 12);
        this.dragSlipCooldown -= dt;
        if (this.dragSlipCooldown <= 0) {
          this.dragSlipCooldown = 0.14;
          this.emit('drag_slip', { tension: this.tension });
        }
      } else {
        tensionDelta -= 20 * rod.tensionRelief;
        reelSpeed = -1.2;
        fish.stamina = Math.max(0, fish.stamina - dt * 10);
      }
    } else if (this.fishBehavior === FISH_BEHAVIOR.BREACH) {
      this.breachArc = Math.min(1, this.breachArc + dt / 1.45);
      const countering = combinedSteer !== 0 && Math.sign(combinedSteer) === this.breachCounterDir;
      if (countering) {
        fish.stamina = Math.max(0, fish.stamina - dt * 28);
        tensionDelta -= 12 * rod.tensionRelief;
        reelSpeed = 1.9 * rod.reelPower;
      } else if (this.holdingAction) {
        tensionDelta += (30 * (0.75 + this.dragSetting * 0.5)) / lineCeiling;
      } else {
        tensionDelta += 7 / lineCeiling;
      }
    }

    this.tension = Math.max(0, Math.min(105, this.tension + tensionDelta * dt));
    if (this.tension >= PHYSICS.tensionSnapThreshold) {
      this.state = STATES.ESCAPED;
      this.escapeReason = 'Line snapped under heavy drag tension!';
      this.releaseAllInputs();
      this.emit('snap', { fish, x: this.fishPos.x, z: this.fishPos.z });
      return;
    }

    // Slack-line hook throw check
    if (this.tension < 8) {
      this.slackTimer += dt;
      if (this.slackTimer >= 2.6) {
        this.state = STATES.ESCAPED;
        this.escapeReason = 'Slack line — fish threw the hook!';
        this.releaseAllInputs();
        this.emit('escaped', { reason: this.escapeReason, x: this.fishPos.x, z: this.fishPos.z });
        return;
      }
    } else {
      this.slackTimer = Math.max(0, this.slackTimer - dt * 1.8);
    }

    // Update 3D fish velocity & position with open-water obstacle avoidance
    this.lineOut = Math.max(1.5, Math.min(46, this.lineOut - reelSpeed * dt));

    const originX = spot.rodOrigin[0];
    const originZ = spot.rodOrigin[2] - 1.5;
    const dx = this.fishPos.x - originX;
    const dz = this.fishPos.z - originZ;
    const curLen = Math.hypot(dx, dz) || 1;
    const nx = dx / curLen;
    const nz = dz / curLen;

    const lateralSpeed =
      this.fishBehavior === FISH_BEHAVIOR.BREACH
        ? this.breachCounterDir * 3.1
        : Math.sin(this.simTime * 2.7) * (this.fishBehavior === FISH_BEHAVIOR.SURGE ? 3.8 : 1.55);

    let desiredX = originX + nx * this.lineOut + lateralSpeed * dt;
    let desiredZ = Math.min(originZ - 1.35, originZ + nz * this.lineOut);

    // Keep fish safely inside open fjord water, avoiding pier pilings & rock obstacles
    desiredX = Math.max(-13.5, Math.min(13.5, desiredX));
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      const odx = desiredX - obs.x;
      const odz = desiredZ - obs.z;
      const od = Math.hypot(odx, odz) || 0.01;
      const minClear = obs.r + 1.25;
      if (od < minClear) {
        const push = (minClear - od) * 1.15;
        desiredX += (odx / od) * push;
        desiredZ += (odz / od) * push;
      }
    }
    desiredZ = Math.min(originZ - 1.35, desiredZ);

    let desiredY;
    if (this.fishBehavior === FISH_BEHAVIOR.BREACH) {
      desiredY = Math.sin(this.breachArc * Math.PI) * 1.85 - 0.1;
    } else if (this.fishBehavior === FISH_BEHAVIOR.SURGE) {
      desiredY = -0.24 + Math.sin(this.simTime * 9.5) * 0.14;
    } else {
      desiredY = -0.38 + Math.sin(this.simTime * 3.8) * 0.08;
    }
    if (this.pumpingAction && this.fishBehavior !== FISH_BEHAVIOR.BREACH) {
      desiredY += 0.24;
    }

    const prevX = this.fishPos.x;
    const prevY = this.fishPos.y;
    const prevZ = this.fishPos.z;
    const followRate = Math.min(1, dt * 6.5);
    this.fishPos.x += (desiredX - this.fishPos.x) * followRate;
    this.fishPos.y += (desiredY - this.fishPos.y) * followRate;
    this.fishPos.z += (desiredZ - this.fishPos.z) * followRate;

    const vx = (this.fishPos.x - prevX) / dt;
    const vy = (this.fishPos.y - prevY) / dt;
    const vz = (this.fishPos.z - prevZ) / dt;
    this.fishVel.x += (vx - this.fishVel.x) * Math.min(1, dt * 8);
    this.fishVel.y += (vy - this.fishVel.y) * Math.min(1, dt * 8);
    this.fishVel.z += (vz - this.fishVel.z) * Math.min(1, dt * 8);

    this.bobberPos.x = this.fishPos.x;
    this.bobberPos.z = this.fishPos.z;
    this.bobberPos.y = Math.max(-0.2, this.fishPos.y * 0.35);

    if (this.lineOut <= 2.3 || (fish.stamina <= 0 && this.lineOut <= 4.6)) {
      this.state = STATES.LANDING;
      this.landingTimer = 0;
      this.landingStartPos = { ...this.fishPos };
      this.breachArc = 0;
      this.holdingAction = false;
      this.pumpingAction = false;
      this.emit('landing_start', { fish, x: this.fishPos.x, z: this.fishPos.z });
    }
  }

  stepLanding(dt) {
    const spot = this.getSpot();
    const fish = this.activeFish;
    const sp = fish.species;

    this.landingTimer += dt;
    const t = Math.min(1, this.landingTimer / this.landingDuration);
    const ease = 1 - Math.pow(1 - t, 3);

    const hoistX = spot.cameraPos[0] * 0.35;
    const hoistY = 1.55;
    const hoistZ = 1.45;

    const prevX = this.fishPos.x;
    const prevY = this.fishPos.y;
    const prevZ = this.fishPos.z;

    this.fishPos.x = this.landingStartPos.x + (hoistX - this.landingStartPos.x) * ease;
    this.fishPos.z = this.landingStartPos.z + (hoistZ - this.landingStartPos.z) * ease;
    this.fishPos.y = this.landingStartPos.y + (hoistY - this.landingStartPos.y) * ease + Math.sin(t * Math.PI) * 0.35;

    this.fishVel.x = (this.fishPos.x - prevX) / dt;
    this.fishVel.y = (this.fishPos.y - prevY) / dt;
    this.fishVel.z = (this.fishPos.z - prevZ) / dt;
    this.lineOut = Math.max(0.8, (1 - ease) * 3.0 + 0.8);
    this.tension = Math.max(24, this.tension * (1 - dt * 2.0));

    if (t >= 1) {
      const catchRecord = {
        speciesId: sp.id,
        name: sp.name,
        tier: sp.tier,
        weightKg: fish.weightKg,
        kr: fish.kr,
        spotName: spot.name,
        moodName: this.getMood().name,
        note: sp.note,
        fish,
      };
      this.shop.recordCatch(catchRecord);
      this.lastCatch = catchRecord;
      this.state = STATES.LANDED;
      this.tension = 0;
      this.emit('catch', catchRecord);
    }
  }
}
