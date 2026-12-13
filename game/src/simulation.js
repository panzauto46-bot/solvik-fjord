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
  FIGHTING: 'FIGHTING',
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
    this.nibblePulse = 0;
    this.biteTimer = 0;

    this.activeFish = null;
    this.fishPos = { x: 0, y: -0.4, z: -16 };
    this.fishBehavior = FISH_BEHAVIOR.REST;
    this.behaviorTimer = 1.6;
    this.breachCounterDir = 0; // -1 left, +1 right
    this.breachArc = 0;
    this.tension = 0; // 0..100
    this.lineOut = 16;

    this.holdingAction = false;
    this.steerInput = 0; // -1 left (A), +1 right (D)
    this.mouseDeltaX = 0;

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

  cancelToIdle() {
    this.state = STATES.IDLE;
    this.activeFish = null;
    this.tension = 0;
    this.chargePower = 0;
    this.holdingAction = false;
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
      // Early tug pulls lure slightly
      this.driftTimer += 0.3;
    } else if (this.state === STATES.DRIFTING) {
      // Manual reel-in if no fish yet
      this.lineOut = Math.max(0, this.lineOut - 1.2);
      if (this.lineOut <= 2.5) this.cancelToIdle();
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
    const sizeScale = 0.8 + (weightKg - sp.weightRange[0]) / Math.max(0.5, sp.weightRange[1] - sp.weightRange[0]) * 0.65;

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
    this.state = STATES.FIGHTING;
    this.fishBehavior = FISH_BEHAVIOR.REST;
    this.behaviorTimer = range(this.rng, 1.5, 2.5);
    this.tension = 36;
    this.breachArc = 0;
    this.fishPos = { x: this.bobberPos.x, y: -0.35, z: this.bobberPos.z };
    this.emit('hookset', {
      fish: this.activeFish,
      x: this.bobberPos.x,
      z: this.bobberPos.z,
    });
  }

  step(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));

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
        this.nextNibbleIn = range(this.rng, 1.8, 3.6) / speedMult;
        this.activeFish = this.spawnFishInstance();
        this.emit('splash', { x: this.bobberPos.x, z: this.bobberPos.z, strength: 0.75 });
      }
      return;
    }

    if (this.state === STATES.DRIFTING) {
      this.driftTimer += clampedDt;
      if (this.holdingAction) {
        this.lineOut = Math.max(2.5, this.lineOut - clampedDt * 4.5);
        const dirX = this.castStart.x - this.bobberPos.x;
        const dirZ = this.castStart.z - this.bobberPos.z;
        const len = Math.hypot(dirX, dirZ) || 1;
        this.bobberPos.x += (dirX / len) * clampedDt * 2.5;
        this.bobberPos.z += (dirZ / len) * clampedDt * 2.5;
        if (this.lineOut <= 3.0) {
          this.cancelToIdle();
          return;
        }
      }
      if (this.driftTimer >= this.nextNibbleIn) {
        this.state = STATES.NIBBLE;
        this.nibblePulse = 0;
        this.driftTimer = 0;
        this.emit('nibble', { x: this.bobberPos.x, z: this.bobberPos.z });
      }
      return;
    }

    if (this.state === STATES.NIBBLE) {
      this.driftTimer += clampedDt;
      this.nibblePulse += clampedDt * 9.0;
      if (this.driftTimer >= range(this.rng, 1.1, 1.9)) {
        this.state = STATES.BITE;
        this.biteTimer = range(this.rng, PHYSICS.biteWindowMin, PHYSICS.biteWindowMax);
        this.emit('bite', { x: this.bobberPos.x, z: this.bobberPos.z, fish: this.activeFish });
      }
      return;
    }

    if (this.state === STATES.BITE) {
      this.biteTimer -= clampedDt;
      if (this.biteTimer <= 0) {
        this.state = STATES.DRIFTING;
        this.driftTimer = 0;
        this.nextNibbleIn = range(this.rng, 1.5, 3.0);
        this.activeFish = this.spawnFishInstance();
        this.emit('bite_missed', { x: this.bobberPos.x, z: this.bobberPos.z });
      }
      return;
    }

    if (this.state === STATES.FIGHTING && this.activeFish) {
      this.stepFighting(clampedDt);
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
        if (roll < sp.breachChance && this.lineOut > 5.5) {
          this.fishBehavior = FISH_BEHAVIOR.BREACH;
          this.behaviorTimer = 1.45;
          this.breachCounterDir = this.rng() < 0.5 ? -1 : 1;
          this.breachArc = 0;
          this.emit('breach', { x: this.fishPos.x, z: this.fishPos.z, dir: this.breachCounterDir });
        } else if (roll < sp.breachChance + sp.surgeChance) {
          this.fishBehavior = FISH_BEHAVIOR.SURGE;
          this.behaviorTimer = range(this.rng, 1.3, 2.2);
          this.emit('surge', { x: this.fishPos.x, z: this.fishPos.z });
        } else {
          this.behaviorTimer = range(this.rng, 1.3, 2.1);
        }
      } else {
        this.fishBehavior = FISH_BEHAVIOR.REST;
        this.breachArc = 0;
        this.behaviorTimer = range(this.rng, 1.5, 2.4);
      }
    }

    const combinedSteer = Math.max(-1, Math.min(1, this.steerInput + Math.sign(this.mouseDeltaX) * (Math.abs(this.mouseDeltaX) > 2 ? 1 : 0)));
    this.mouseDeltaX *= 0.5;

    // Tension & stamina mechanics
    const lineCeiling = line.tensionScale;
    let tensionDelta = 0;
    let reelSpeed = 0;

    if (this.fishBehavior === FISH_BEHAVIOR.REST) {
      if (this.holdingAction) {
        tensionDelta += (16 + sp.power * 0.22) / lineCeiling;
        const fatigueBonus = 1 + (1 - fish.stamina / fish.maxStamina) * 0.65;
        reelSpeed = 3.6 * rod.reelPower * fatigueBonus;
        fish.stamina = Math.max(0, fish.stamina - dt * 15 * rod.reelPower);
      } else {
        tensionDelta -= PHYSICS.tensionDecayRate * rod.tensionRelief;
      }
    } else if (this.fishBehavior === FISH_BEHAVIOR.SURGE) {
      if (this.holdingAction) {
        // Mashing during surge spikes tension sharply
        tensionDelta += (PHYSICS.tensionSurgePenalty + sp.power * 0.5) / lineCeiling;
        reelSpeed = 0.5;
      } else {
        // Easing off drains tension and tires the surging fish
        tensionDelta -= 22 * rod.tensionRelief;
        reelSpeed = -1.6;
        fish.stamina = Math.max(0, fish.stamina - dt * 11);
      }
    } else if (this.fishBehavior === FISH_BEHAVIOR.BREACH) {
      this.breachArc = Math.min(1, this.breachArc + dt / 1.45);
      const countering = combinedSteer !== 0 && Math.sign(combinedSteer) === this.breachCounterDir;
      if (countering) {
        fish.stamina = Math.max(0, fish.stamina - dt * 28);
        tensionDelta -= 12 * rod.tensionRelief;
        reelSpeed = 1.8 * rod.reelPower;
      } else if (this.holdingAction) {
        tensionDelta += 34 / lineCeiling;
      } else {
        tensionDelta += 8 / lineCeiling;
      }
    }

    this.tension = Math.max(0, Math.min(105, this.tension + tensionDelta * dt));
    if (this.tension >= PHYSICS.tensionSnapThreshold) {
      this.state = STATES.ESCAPED;
      this.escapeReason = 'Line snapped under surge tension!';
      this.holdingAction = false;
      this.emit('snap', { fish, x: this.fishPos.x, z: this.fishPos.z });
      return;
    }

    // Move fish along vector toward rod origin
    this.lineOut = Math.max(1.4, Math.min(44, this.lineOut - reelSpeed * dt));
    const lateralDrift =
      this.fishBehavior === FISH_BEHAVIOR.BREACH
        ? this.breachCounterDir * 3.2
        : Math.sin(performance.now() * 0.0028) * (this.fishBehavior === FISH_BEHAVIOR.SURGE ? 3.6 : 1.4);

    const originX = spot.rodOrigin[0];
    const originZ = spot.rodOrigin[2] - 1.5;
    const dx = this.fishPos.x - originX;
    const dz = this.fishPos.z - originZ;
    const curLen = Math.hypot(dx, dz) || 1;
    const nx = dx / curLen;
    const nz = dz / curLen;

    const targetX = originX + nx * this.lineOut + lateralDrift * dt;
    const targetZ = Math.min(originZ - 1.2, originZ + nz * this.lineOut);
    this.fishPos.x += (targetX - this.fishPos.x) * Math.min(1, dt * 6);
    this.fishPos.z += (targetZ - this.fishPos.z) * Math.min(1, dt * 6);

    if (this.fishBehavior === FISH_BEHAVIOR.BREACH) {
      this.fishPos.y = Math.sin(this.breachArc * Math.PI) * 1.95 - 0.15;
    } else if (this.fishBehavior === FISH_BEHAVIOR.SURGE) {
      this.fishPos.y = -0.18 + Math.sin(performance.now() * 0.015) * 0.14;
    } else {
      this.fishPos.y = -0.35 + Math.sin(performance.now() * 0.006) * 0.08;
    }

    this.bobberPos.x = this.fishPos.x;
    this.bobberPos.z = this.fishPos.z;
    this.bobberPos.y = Math.max(-0.2, this.fishPos.y * 0.35);

    if (this.lineOut <= 2.3 || (fish.stamina <= 0 && this.lineOut <= 4.5)) {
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
      this.holdingAction = false;
      this.breachArc = 0;
      this.emit('catch', catchRecord);
    }
  }
}
