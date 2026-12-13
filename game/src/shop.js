export const RODS = [
  {
    id: 'cedar-cane',
    name: 'Cedar Cane',
    price: 0,
    castMax: 24,
    reelPower: 1.0,
    tensionRelief: 1.0,
    color: '#7a5234',
    accent: '#c89b5c',
    statsLabel: '24 m cast · Base reel',
  },
  {
    id: 'split-bamboo',
    name: 'Split Bamboo',
    price: 180,
    castMax: 31,
    reelPower: 1.25,
    tensionRelief: 1.18,
    color: '#b88b4a',
    accent: '#e3c37f',
    statsLabel: '31 m cast · +25% reel',
  },
  {
    id: 'nordic-carbon',
    name: 'Nordic Carbon Pro',
    price: 420,
    castMax: 39,
    reelPower: 1.55,
    tensionRelief: 1.38,
    color: '#1e2b36',
    accent: '#7fd4e6',
    statsLabel: '39 m cast · +55% reel',
  },
];

export const LINES = [
  {
    id: 'mono-8',
    name: '8 lb Monofilament',
    price: 0,
    tensionScale: 1.0,
    biteBonus: 1.0,
    color: '#cde7f2',
    statsLabel: '1.0x tension ceiling',
  },
  {
    id: 'braid-18',
    name: '18 lb Braided Silk',
    price: 140,
    tensionScale: 1.32,
    biteBonus: 1.08,
    color: '#9ad5b9',
    statsLabel: '1.32x line strength',
  },
  {
    id: 'fluoro-35',
    name: '35 lb Fluorocarbon',
    price: 340,
    tensionScale: 1.68,
    biteBonus: 1.15,
    color: '#e8f5fa',
    statsLabel: '1.68x heavy trophy line',
  },
];

export const LURES = [
  {
    id: 'cork-worm',
    name: 'Cork Float & Worm',
    price: 0,
    depthOffset: 0.0,
    trophyWeight: 1.0,
    biteSpeed: 1.0,
    statsLabel: 'Shallow · Fast nibble',
  },
  {
    id: 'silver-spinner',
    name: 'Silver Spoon Spinner',
    price: 150,
    depthOffset: 2.2,
    trophyWeight: 1.45,
    biteSpeed: 1.15,
    statsLabel: 'Mid-depth · +45% trophy',
  },
  {
    id: 'luminous-jig',
    name: 'Luminous Fjord Jig',
    price: 360,
    depthOffset: 4.5,
    trophyWeight: 2.1,
    biteSpeed: 1.25,
    statsLabel: 'Deep · 2.1x rare & aurora',
  },
];

export class TackleShopAndLedger {
  constructor() {
    this.reset();
  }

  reset() {
    this.owned = {
      rod: new Set(['cedar-cane']),
      line: new Set(['mono-8']),
      lure: new Set(['cork-worm']),
    };
    this.equipped = {
      rod: RODS[0],
      line: LINES[0],
      lure: LURES[0],
    };
    this.purseKr = 0;
    this.totalEarnedKr = 0;
    this.totalKg = 0;
    this.catches = [];
    this.bestCatch = null;
  }

  recordCatch(entry) {
    this.catches.push(entry);
    this.purseKr += entry.kr;
    this.totalEarnedKr += entry.kr;
    this.totalKg = Math.round((this.totalKg + entry.weightKg) * 100) / 100;
    if (!this.bestCatch || entry.weightKg > this.bestCatch.weightKg) {
      this.bestCatch = entry;
    }
  }

  getGearCatalog(category) {
    if (category === 'rod') return RODS;
    if (category === 'line') return LINES;
    return LURES;
  }

  buyOrEquip(category, id) {
    const list = this.getGearCatalog(category);
    const item = list.find((entry) => entry.id === id);
    if (!item) return { ok: false, reason: 'Unknown item' };

    if (this.owned[category].has(id)) {
      this.equipped[category] = item;
      return { ok: true, action: 'equipped', item };
    }

    if (this.purseKr < item.price) {
      return { ok: false, reason: `Need ${item.price - this.purseKr} more kr` };
    }

    this.purseKr -= item.price;
    this.owned[category].add(id);
    this.equipped[category] = item;
    return { ok: true, action: 'bought', item };
  }
}
