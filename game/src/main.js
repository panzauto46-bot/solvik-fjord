import * as THREE from 'three';
import { FjordAudio } from './audio.js';
import { PHYSICS } from './config.js';
import { createCameraFeel } from './feel.js';
import { createFishAndSplashSystem } from './fish-models.js';
import { createHud } from './hud.js';
import { loadPbrAssets } from './pbr-textures.js';
import { createRenderPipeline } from './render-pipeline.js';
import { applyShotIfRequested } from './shots.js';
import { FISH_BEHAVIOR, FishingSimulation, STATES } from './simulation.js';
import { createEnvironment } from './sky-environment.js';
import { createTackleRig } from './tackle-rig.js';
import { createWaterSystem, sampleWaveHeight } from './water-shader.js';

const canvas = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 420);

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 1;
const sim = new FishingSimulation(seed);
const audio = new FjordAudio();

const pbrAssets = loadPbrAssets(renderer);
const env = createEnvironment(scene, renderer, pbrAssets);
const water = createWaterSystem(scene, pbrAssets);
const tackle = createTackleRig(scene);
const fishSys = createFishAndSplashSystem(scene, pbrAssets);
const feel = createCameraFeel(camera);
const hud = createHud(sim, audio, () => hud.refreshStatic());
const pipeline = createRenderPipeline(renderer, scene, camera);

env.applyMood(sim.getMood());
env.applySpot(sim.getSpot(), water, sim);

let elapsedSimTime = 0;

sim.onEvent((type, payload) => {
  if (type === 'spot_change') {
    env.applySpot(payload.spot, water, sim);
    hud.refreshStatic();
  } else if (type === 'mood_change') {
    env.applyMood(payload.mood);
    hud.refreshStatic();
  } else if (type === 'cast') {
    audio.playCast();
    feel.triggerFovPunch(-1.8);
  } else if (type === 'splash') {
    const wy = sampleWaveHeight(payload.x, payload.z, elapsedSimTime, sim.getSpot().chop);
    water.addRipple(payload.x, payload.z, elapsedSimTime, payload.strength || 0.9);
    fishSys.spawnSplash(payload.x, wy, payload.z, 22, payload.strength || 0.85);
    audio.playSplash(payload.strength || 0.7);
  } else if (type === 'nibble') {
    water.addRipple(payload.x, payload.z, elapsedSimTime, 0.55);
    audio.playNibble();
  } else if (type === 'spook') {
    const wy = sampleWaveHeight(payload.x, payload.z, elapsedSimTime, sim.getSpot().chop);
    water.addRipple(payload.x, payload.z, elapsedSimTime, 1.15);
    fishSys.spawnSplash(payload.x, wy, payload.z, 18, 0.75);
    audio.playSplash(0.65);
    hud.showToast('Struck too early — fish spooked!');
  } else if (type === 'bite') {
    const wy = sampleWaveHeight(payload.x, payload.z, elapsedSimTime, sim.getSpot().chop);
    water.addRipple(payload.x, payload.z, elapsedSimTime, 1.35);
    fishSys.spawnSplash(payload.x, wy, payload.z, 26, 0.9);
    feel.addTrauma(0.32);
    audio.playBite();
  } else if (type === 'hookset') {
    const wy = sampleWaveHeight(payload.x, payload.z, elapsedSimTime, sim.getSpot().chop);
    water.addRipple(payload.x, payload.z, elapsedSimTime, 1.45);
    fishSys.spawnSplash(payload.x, wy, payload.z, 34, 1.15);
    feel.triggerHitstop(0.05);
    feel.addTrauma(0.5);
    feel.triggerFovPunch(2.8);
    audio.playSplash(1.0);
  } else if (type === 'surge') {
    water.addRipple(payload.x, payload.z, elapsedSimTime, 1.05);
    feel.addTrauma(0.3);
  } else if (type === 'breach') {
    const wy = sampleWaveHeight(payload.x, payload.z, elapsedSimTime, sim.getSpot().chop);
    water.addRipple(payload.x, payload.z, elapsedSimTime, 1.5);
    fishSys.spawnSplash(payload.x, wy, payload.z, 48, 1.3);
    feel.addTrauma(0.55);
    feel.triggerFovPunch(2.2);
    audio.playSplash(1.1);
  } else if (type === 'drag_slip') {
    audio.playReelTick(payload.tension || 65);
  } else if (type === 'drag_change') {
    hud.showToast(`Reel Drag: ${Math.round(payload.drag * 100)}%`);
  } else if (type === 'landing_start') {
    const wy = sampleWaveHeight(payload.x, payload.z, elapsedSimTime, sim.getSpot().chop);
    water.addRipple(payload.x, payload.z, elapsedSimTime, 0.9);
    fishSys.spawnSplash(payload.x, wy, payload.z, 20, 0.75);
    audio.playSplash(0.6);
  } else if (type === 'catch') {
    audio.playCatch();
    feel.addTrauma(0.25);
    hud.refreshStats();
  } else if (type === 'snap' || type === 'escaped') {
    audio.playSnap();
    feel.addTrauma(0.65);
    hud.showToast(sim.escapeReason || payload.reason);
  }
});

let lastPointerX = null;

window.addEventListener('pointermove', (e) => {
  const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
  sim.setAimFromNormalized(nx);
  if (lastPointerX !== null) {
    sim.mouseDeltaX += e.clientX - lastPointerX;
  }
  lastPointerX = e.clientX;
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

canvas.addEventListener('pointerdown', (e) => {
  if (hud.isModalOpen()) return;
  if (e.button === 0) {
    audio.ensureContext();
    sim.beginHoldAction();
  } else if (e.button === 2) {
    e.preventDefault();
    audio.ensureContext();
    sim.setPumping(true);
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 0) {
    sim.endHoldAction();
  } else if (e.button === 2) {
    sim.setPumping(false);
  }
});

window.addEventListener(
  'wheel',
  (e) => {
    if (hud.isModalOpen()) return;
    if (Math.abs(e.deltaY) > 0) {
      sim.adjustDrag(e.deltaY < 0 ? 0.05 : -0.05);
    }
  },
  { passive: true }
);

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && hud.isModalOpen()) {
    hud.setModalOpen(false);
    return;
  }
  if (e.code === 'KeyL' || e.code === 'KeyS') {
    if (!e.repeat) hud.setModalOpen(!hud.isModalOpen());
    return;
  }
  if (e.code === 'KeyM' && !e.repeat) {
    audio.toggle();
    hud.refreshStatic();
    return;
  }
  if (hud.isModalOpen()) return;

  if (e.code === 'Digit1') sim.setSpot(0);
  else if (e.code === 'Digit2') sim.setSpot(1);
  else if (e.code === 'Digit3') sim.setSpot(2);
  else if (e.code === 'KeyT' && !e.repeat) sim.cycleMood();
  else if (e.code === 'KeyQ' && !e.repeat) sim.adjustDrag(-0.05);
  else if (e.code === 'KeyE' && !e.repeat) sim.adjustDrag(0.05);
  else if (e.code === 'KeyW' || e.code === 'ArrowUp') sim.setPumping(true);
  else if (e.code === 'KeyA' || e.code === 'ArrowLeft') sim.steerInput = -1;
  else if (e.code === 'KeyD' || e.code === 'ArrowRight') sim.steerInput = 1;
  else if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    audio.ensureContext();
    sim.beginHoldAction();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') {
    sim.setPumping(false);
  } else if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
    if (sim.steerInput < 0) sim.steerInput = 0;
  } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
    if (sim.steerInput > 0) sim.steerInput = 0;
  } else if (e.code === 'Space') {
    sim.endHoldAction();
  }
});

window.addEventListener('blur', () => {
  sim.releaseAllInputs();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    sim.releaseAllInputs();
  }
});

window.addEventListener('resize', () => {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  pipeline.resize(window.innerWidth, window.innerHeight, dpr);
});

window.__SOLVIK_DIAG = () => renderer.info.render;

let shotState = null;
const timer = new THREE.Timer();
timer.connect(document);

let realTime = 0;
let lastWakeAt = 0;

function renderFrame() {
  timer.update();
  const rawDt = Math.min(0.05, timer.getDelta() || 0.016);
  realTime += rawDt;

  if (shotState) {
    const t = shotState.fixedTime;
    const spot = sim.getSpot();
    const mood = sim.getMood();
    water.update(t, mood, spot, { x: 0, z: -18 }, false);
    env.update(t, spot);
    fishSys.update(0.016, t, sim, camera);
    tackle.update(0.016, t, sim, fishSys);
    feel.update(0.016, t, sim, true);
    pipeline.render();
    window.__SOLVIK_READY = true;
    return;
  }

  const simDt = feel.consumeSimDt(rawDt);
  if (simDt > 0) {
    elapsedSimTime += simDt;
    sim.step(simDt);
  }

  if (sim.state === STATES.FIGHTING && elapsedSimTime - lastWakeAt > 0.38) {
    lastWakeAt = elapsedSimTime;
    if (sim.fishBehavior !== FISH_BEHAVIOR.BREACH) {
      water.addRipple(sim.fishPos.x, sim.fishPos.z, elapsedSimTime, 0.72);
    }
    if (sim.holdingAction && sim.tension > 18) {
      audio.playReelTick(sim.tension);
    }
  }

  const spot = sim.getSpot();
  const mood = sim.getMood();
  const aimDist = 7.5 + (sim.shop.equipped.rod.castMax - 7.5) * (sim.state === STATES.CHARGING ? sim.chargePower : 0.48);
  const aimTarget = { x: sim.aimX * PHYSICS.aimSpreadX, z: 2.0 - aimDist };
  const showReticle = sim.state === STATES.IDLE || sim.state === STATES.CHARGING;

  water.update(elapsedSimTime, mood, spot, aimTarget, showReticle);
  env.update(elapsedSimTime, spot);
  // Update fishSys BEFORE tackle so tackle reads this frame's exact mouthSocket world position (0-frame lag)
  fishSys.update(rawDt, elapsedSimTime, sim, camera);
  tackle.update(rawDt, elapsedSimTime, sim, fishSys);
  feel.update(rawDt, realTime, sim, false);
  hud.update();

  pipeline.render();
  window.__SOLVIK_READY = true;
}

pbrAssets.ready.then(() => {
  env.applyMood(sim.getMood());
  env.applySpot(sim.getSpot(), water, sim);
  shotState = applyShotIfRequested(sim, env, water, tackle, fishSys, feel, hud);
  renderer.setAnimationLoop(renderFrame);
});
