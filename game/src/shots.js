import { FISH_BEHAVIOR, STATES } from './simulation.js';
import { getSpeciesById } from './species.js';

function seedEarlyCatches(sim) {
  const initialCatches = [
    { id: 'fjord-perch', weightKg: 1.15, spot: 'Timber Pier', mood: 'Dawn Mist' },
    { id: 'sea-trout', weightKg: 3.08, spot: 'Basalt Reef', mood: 'Dawn Mist' },
    { id: 'atlantic-cod', weightKg: 4.95, spot: 'Timber Pier', mood: 'High Sun' },
    { id: 'arctic-char', weightKg: 4.58, spot: 'Basalt Reef', mood: 'Golden Dusk' },
  ];

  for (const item of initialCatches) {
    const sp = getSpeciesById(item.id);
    const kr = Math.round(item.weightKg * sp.krPerKg);
    sim.shop.recordCatch({
      speciesId: sp.id,
      name: sp.name,
      tier: sp.tier,
      weightKg: item.weightKg,
      kr,
      spotName: item.spot,
      moodName: item.mood,
      note: sp.note,
      fish: {
        species: sp,
        weightKg: item.weightKg,
        sizeScale: 1.15,
        maxStamina: sp.stamina,
        stamina: 0,
        kr,
      },
    });
  }
}

export function applyShotIfRequested(sim, env, water, tackle, fishSys, feel, hud) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return null;

  sim.shop.reset();
  seedEarlyCatches(sim);

  if (shot === 'cover') {
    // 4 catches (385 kr), buy Split Bamboo (180) + Silver Spoon (150) or Nordic Carbon Pro on display
    sim.shop.buyOrEquip('rod', 'split-bamboo');
    sim.shop.buyOrEquip('lure', 'silver-spinner');
    sim.setSpotById('reef');
    sim.setMoodById('dusk');

    const salmon = getSpeciesById('crown-salmon');
    sim.activeFish = {
      species: salmon,
      weightKg: 7.84,
      sizeScale: 1.48,
      maxStamina: salmon.stamina * 1.25,
      stamina: salmon.stamina * 0.42,
      kr: Math.round(7.84 * salmon.krPerKg),
    };
    sim.state = STATES.FIGHTING;
    sim.fishBehavior = FISH_BEHAVIOR.BREACH;
    sim.breachArc = 0.46;
    sim.breachCounterDir = 1;
    sim.tension = 72;
    sim.lineOut = 8.4;
    sim.fishPos = { x: -0.35, y: 1.52, z: -6.4 };
    sim.fishVel = { x: -2.4, y: 0.45, z: 0.35 };
    sim.bobberPos = { x: -0.35, y: 0.08, z: -6.4 };

    env.applyMood(sim.getMood());
    env.applySpot(sim.getSpot(), water, sim);
    const simTime = 6.2;
    water.addRipple(-0.35, -6.4, simTime - 0.42, 1.45);
    water.addRipple(-0.35, -6.4, simTime - 0.18, 1.15);
    fishSys.spawnSplash(-0.35, 0.06, -6.4, 72, 1.4, true);
    hud.refreshStatic();
    hud.update();
    feel.update(0.016, simTime, sim, true);
    return { shot, fixedTime: simTime };
  }

  if (shot === 'strike') {
    sim.setSpotById('pier');
    sim.setMoodById('dawn');
    const trout = getSpeciesById('sea-trout');
    sim.activeFish = {
      species: trout,
      weightKg: 3.45,
      sizeScale: 1.15,
      maxStamina: trout.stamina,
      stamina: trout.stamina,
      kr: Math.round(3.45 * trout.krPerKg),
    };
    sim.state = STATES.BITE;
    sim.biteTimer = 1.8;
    sim.lineOut = 12.2;
    sim.bobberPos = { x: 0.15, y: -0.15, z: -10.5 };
    sim.fishPos = { x: 0.15, y: -0.35, z: -10.5 };

    env.applyMood(sim.getMood());
    env.applySpot(sim.getSpot(), water, sim);
    const simTime = 4.6;
    water.addRipple(0.15, -10.5, simTime - 0.42, 1.4);
    water.addRipple(0.15, -10.5, simTime - 0.16, 1.15);
    fishSys.spawnSplash(0.15, 0.02, -10.5, 28, 0.85, true);
    hud.refreshStatic();
    hud.update();
    feel.update(0.016, simTime, sim, true);
    return { shot, fixedTime: simTime };
  }

  if (shot === 'catch') {
    sim.setSpotById('reef');
    sim.setMoodById('sun');
    const salmon = getSpeciesById('crown-salmon');
    const kr = Math.round(7.84 * salmon.krPerKg);
    const catchRecord = {
      speciesId: salmon.id,
      name: salmon.name,
      tier: salmon.tier,
      weightKg: 7.84,
      kr,
      spotName: 'Basalt Reef',
      moodName: 'High Sun',
      note: salmon.note,
      fish: {
        species: salmon,
        weightKg: 7.84,
        sizeScale: 1.48,
        maxStamina: salmon.stamina,
        stamina: 0,
        kr,
      },
    };
    sim.shop.recordCatch(catchRecord);
    sim.lastCatch = catchRecord;
    sim.state = STATES.LANDED;

    env.applyMood(sim.getMood());
    env.applySpot(sim.getSpot(), water, sim);
    const simTime = 5.4;
    fishSys.spawnSplash(-0.35, 1.15, 1.45, 24, 0.45, true);
    hud.refreshStatic();
    hud.update();
    feel.update(0.016, simTime, sim, true);
    return { shot, fixedTime: simTime };
  }

  if (shot === 'ledger') {
    const salmon = getSpeciesById('crown-salmon');
    const kr = Math.round(7.84 * salmon.krPerKg);
    sim.shop.recordCatch({
      speciesId: salmon.id,
      name: salmon.name,
      tier: salmon.tier,
      weightKg: 7.84,
      kr,
      spotName: 'Basalt Reef',
      moodName: 'High Sun',
      note: salmon.note,
      fish: {
        species: salmon,
        weightKg: 7.84,
        sizeScale: 1.48,
        maxStamina: salmon.stamina,
        stamina: 0,
        kr,
      },
    });
    sim.shop.buyOrEquip('rod', 'nordic-carbon');
    sim.shop.buyOrEquip('line', 'braid-18');
    sim.setSpotById('trench');
    sim.setMoodById('aurora');

    env.applyMood(sim.getMood());
    env.applySpot(sim.getSpot(), water, sim);
    const simTime = 7.5;
    hud.refreshStatic();
    hud.setModalOpen(true);
    hud.update();
    feel.update(0.016, simTime, sim, true);
    return { shot, fixedTime: simTime };
  }

  return null;
}
