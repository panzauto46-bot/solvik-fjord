/** Deterministic Mulberry32 PRNG */
export function createRng(seed = 1) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function range(rng, min, max) {
  return min + (max - min) * rng();
}

export function pickWeighted(rng, items, weightFn) {
  let total = 0;
  for (const item of items) total += Math.max(0.01, weightFn(item));
  let roll = rng() * total;
  for (const item of items) {
    roll -= Math.max(0.01, weightFn(item));
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}
