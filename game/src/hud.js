import { MOODS, SPOTS } from './config.js';
import { LINES, LURES, RODS } from './shop.js';
import { FISH_BEHAVIOR, STATES } from './simulation.js';

export function createHud(sim, audio, onGearChanged) {
  const el = {
    spotBar: document.getElementById('spot-bar'),
    moodBtn: document.getElementById('mood-btn'),
    moodLabel: document.getElementById('mood-label'),
    statCaught: document.getElementById('stat-caught'),
    statWorth: document.getElementById('stat-worth'),
    statBest: document.getElementById('stat-best'),
    statPurse: document.getElementById('stat-purse'),
    ledgerBtn: document.getElementById('ledger-btn'),
    audioBtn: document.getElementById('audio-btn'),
    audioLabel: document.getElementById('audio-label'),
    idleHint: document.getElementById('idle-hint'),
    biteBanner: document.getElementById('bite-banner'),
    castPanel: document.getElementById('cast-panel'),
    castLabel: document.getElementById('cast-label'),
    castDist: document.getElementById('cast-dist'),
    castFill: document.getElementById('cast-fill'),
    driftPanel: document.getElementById('drift-panel'),
    driftStatus: document.getElementById('drift-status'),
    fightPanel: document.getElementById('fight-panel'),
    fightStateTag: document.getElementById('fight-state-tag'),
    fightFishHint: document.getElementById('fight-fish-hint'),
    tensionFill: document.getElementById('tension-fill'),
    tensionNum: document.getElementById('tension-num'),
    staminaFill: document.getElementById('stamina-fill'),
    staminaNum: document.getElementById('stamina-num'),
    dragFill: document.getElementById('drag-fill'),
    dragNum: document.getElementById('drag-num'),
    catchPlacard: document.getElementById('catch-placard'),
    catchTier: document.getElementById('catch-tier'),
    catchSpecies: document.getElementById('catch-species'),
    catchWeight: document.getElementById('catch-weight'),
    catchKr: document.getElementById('catch-kr'),
    catchSpot: document.getElementById('catch-spot'),
    catchNote: document.getElementById('catch-note'),
    castAgainBtn: document.getElementById('cast-again-btn'),
    openLedgerFromCatch: document.getElementById('open-ledger-from-catch'),
    toastBanner: document.getElementById('toast-banner'),
    ledgerModal: document.getElementById('ledger-modal'),
    closeModalBtn: document.getElementById('close-modal-btn'),
    modalPurseVal: document.getElementById('modal-purse-val'),
    ledgerSummaryPill: document.getElementById('ledger-summary-pill'),
    ledgerList: document.getElementById('ledger-list'),
    ledgerTotalKr: document.getElementById('ledger-total-kr'),
    ledgerBestLine: document.getElementById('ledger-best-line'),
    ledgerSpotLine: document.getElementById('ledger-spot-line'),
    shopGearPill: document.getElementById('shop-gear-pill'),
    shopSections: document.getElementById('shop-sections'),
  };

  let modalOpen = false;
  let toastTimeout = null;

  // Build spot buttons
  const spotBtns = SPOTS.map((spot, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spot-btn';
    btn.innerHTML = `<span class="pill-key">${spot.key}</span><span>${spot.name}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sim.setSpot(idx);
      refreshStatic();
    });
    el.spotBar.appendChild(btn);
    return btn;
  });

  function showToast(msg) {
    el.toastBanner.textContent = msg;
    el.toastBanner.classList.remove('hidden');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.toastBanner.classList.add('hidden'), 2300);
  }

  function renderLedgerAndShop() {
    const shop = sim.shop;
    el.modalPurseVal.textContent = `${shop.purseKr} kr`;
    el.ledgerSummaryPill.textContent = `${shop.catches.length} fish · ${shop.totalKg.toFixed(2)} kg`;
    el.ledgerTotalKr.textContent = `${shop.totalEarnedKr} kr`;
    el.ledgerBestLine.textContent = shop.bestCatch
      ? `Best Trophy: ${shop.bestCatch.name} (${shop.bestCatch.weightKg.toFixed(2)} kg)`
      : 'Best Trophy: None yet';
    el.ledgerSpotLine.textContent = `Current Spot: ${sim.getSpot().name} · ${sim.getMood().name}`;

    el.ledgerList.innerHTML = '';
    if (shop.catches.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ledger-empty';
      empty.textContent = 'No fish landed yet today. Cast into the fjord to start your log.';
      el.ledgerList.appendChild(empty);
    } else {
      for (let i = shop.catches.length - 1; i >= 0; i--) {
        const c = shop.catches[i];
        const row = document.createElement('div');
        row.className = 'ledger-row';
        row.innerHTML = `
          <div class="ledger-row-main">
            <span class="ledger-row-name">${c.name}</span>
            <span class="ledger-row-meta">${c.spotName} · ${c.moodName} · ${c.tier}</span>
          </div>
          <span class="ledger-row-weight">${c.weightKg.toFixed(2)} kg</span>
          <span class="ledger-row-kr">+${c.kr} kr</span>
        `;
        el.ledgerList.appendChild(row);
      }
    }

    el.shopGearPill.textContent = `${shop.equipped.rod.name} · ${shop.equipped.line.name}`;
    el.shopSections.innerHTML = '';

    const groups = [
      { key: 'rod', title: 'RODS', items: RODS },
      { key: 'line', title: 'LINES', items: LINES },
      { key: 'lure', title: 'LURES & RIGS', items: LURES },
    ];

    for (const grp of groups) {
      const sec = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'shop-group-title';
      title.textContent = grp.title;
      sec.appendChild(title);

      const list = document.createElement('div');
      list.className = 'shop-items';

      for (const item of grp.items) {
        const owned = shop.owned[grp.key].has(item.id);
        const equipped = shop.equipped[grp.key].id === item.id;
        const canAfford = shop.purseKr >= item.price;

        const row = document.createElement('div');
        row.className = `shop-item${equipped ? ' equipped' : ''}`;

        const info = document.createElement('div');
        info.innerHTML = `
          <div class="shop-item-name">${item.name}</div>
          <div class="shop-item-stats">${item.statsLabel}</div>
        `;

        const btn = document.createElement('button');
        btn.type = 'button';
        if (equipped) {
          btn.className = 'shop-btn equipped-tag';
          btn.textContent = 'Equipped';
          btn.disabled = true;
        } else if (owned) {
          btn.className = 'shop-btn';
          btn.textContent = 'Equip';
        } else {
          btn.className = 'shop-btn buy';
          btn.textContent = `Buy ${item.price} kr`;
          btn.disabled = !canAfford;
        }

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const res = shop.buyOrEquip(grp.key, item.id);
          if (res.ok) {
            showToast(res.action === 'bought' ? `Purchased & equipped ${item.name}` : `Equipped ${item.name}`);
            onGearChanged?.();
            renderLedgerAndShop();
            refreshStats();
          } else {
            showToast(res.reason);
          }
        });

        row.append(info, btn);
        list.appendChild(row);
      }

      sec.appendChild(list);
      el.shopSections.appendChild(sec);
    }
  }

  function setModalOpen(open) {
    modalOpen = open;
    el.ledgerModal.classList.toggle('hidden', !open);
    if (open) renderLedgerAndShop();
  }

  function refreshStats() {
    const shop = sim.shop;
    el.statCaught.textContent = String(shop.catches.length);
    el.statWorth.textContent = `${shop.totalEarnedKr} kr`;
    el.statPurse.textContent = `${shop.purseKr} kr`;
    el.statBest.textContent = shop.bestCatch ? `${shop.bestCatch.weightKg.toFixed(2)} kg` : '—';
  }

  function refreshStatic() {
    spotBtns.forEach((btn, idx) => btn.classList.toggle('active', idx === sim.spotIndex));
    el.moodLabel.textContent = sim.getMood().name;
    el.audioLabel.textContent = audio.enabled ? 'SFX ON' : 'SFX OFF';
    refreshStats();
    if (modalOpen) renderLedgerAndShop();
  }

  // Event bindings
  el.moodBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    sim.cycleMood();
    refreshStatic();
  });

  el.ledgerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setModalOpen(!modalOpen);
  });

  el.closeModalBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setModalOpen(false);
  });

  el.ledgerModal.addEventListener('click', (e) => {
    if (e.target === el.ledgerModal) setModalOpen(false);
  });

  el.audioBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.toggle();
    refreshStatic();
  });

  el.castAgainBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    sim.cancelToIdle();
  });

  el.openLedgerFromCatch.addEventListener('click', (e) => {
    e.stopPropagation();
    setModalOpen(true);
  });

  refreshStatic();

  return {
    isModalOpen: () => modalOpen,
    setModalOpen,
    refreshStatic,
    refreshStats,
    showToast,

    update() {
      const st = sim.state;

      const inFightUI = st === STATES.FIGHTING || st === STATES.HOOKSET || st === STATES.LANDING;
      el.idleHint.classList.toggle('hidden', st !== STATES.IDLE || modalOpen);
      el.castPanel.classList.toggle('hidden', st !== STATES.CHARGING);
      el.driftPanel.classList.toggle('hidden', st !== STATES.DRIFTING && st !== STATES.NIBBLE && st !== STATES.CASTING);
      el.biteBanner.classList.toggle('hidden', st !== STATES.BITE);
      el.fightPanel.classList.toggle('hidden', !inFightUI);
      el.catchPlacard.classList.toggle('hidden', st !== STATES.LANDED || !sim.lastCatch);

      if (st === STATES.CHARGING) {
        const maxD = sim.shop.equipped.rod.castMax;
        const est = 7.5 + (maxD - 7.5) * sim.chargePower;
        el.castDist.textContent = `${est.toFixed(1)} m`;
        el.castFill.style.width = `${Math.round(sim.chargePower * 100)}%`;
      } else if (st === STATES.CASTING || st === STATES.DRIFTING || st === STATES.NIBBLE) {
        const label = st === STATES.NIBBLE ? 'NIBBLE! WAIT FOR BITE' : st === STATES.CASTING ? 'CASTING' : 'DRIFTING';
        el.driftStatus.textContent = `${label} · ${sim.lineOut.toFixed(1)} m · DEPTH ${sim.waterDepth.toFixed(1)} m`;
      } else if (inFightUI && sim.activeFish) {
        const f = sim.activeFish;
        const stamPct = Math.round((f.stamina / f.maxStamina) * 100);
        const tensPct = Math.min(100, Math.round(sim.tension));
        const dragPct = Math.round(sim.dragSetting * 100);

        el.tensionFill.style.width = `${tensPct}%`;
        el.tensionNum.textContent = `${tensPct}%`;
        el.staminaFill.style.width = `${stamPct}%`;
        el.staminaNum.textContent = `${stamPct}%`;
        if (el.dragFill) el.dragFill.style.width = `${dragPct}%`;
        if (el.dragNum) el.dragNum.textContent = `${dragPct}%`;

        el.fightStateTag.className = 'state-tag';
        if (st === STATES.HOOKSET) {
          el.fightStateTag.classList.add('breach');
          el.fightStateTag.textContent = 'HOOKSET! SOLID STRIKE';
        } else if (st === STATES.LANDING) {
          el.fightStateTag.classList.add('rest');
          el.fightStateTag.textContent = 'HOISTING CATCH...';
        } else if (sim.tension < 8 && sim.slackTimer > 0.6) {
          el.fightStateTag.classList.add('surge');
          el.fightStateTag.textContent = 'SLACK LINE — REEL NOW!';
        } else if (sim.fishBehavior === FISH_BEHAVIOR.REST) {
          el.fightStateTag.classList.add('rest');
          el.fightStateTag.textContent = sim.pumpingAction ? 'PUMPING ROD · REEL DOWN!' : 'REEL [LMB] · PUMP [RMB/W]';
        } else if (sim.fishBehavior === FISH_BEHAVIOR.SURGE) {
          el.fightStateTag.classList.add('surge');
          el.fightStateTag.textContent = 'SURGE — EASE OFF!';
        } else {
          el.fightStateTag.classList.add('breach');
          const dirTxt = sim.breachCounterDir < 0 ? 'STEER [A]' : 'STEER [D]';
          el.fightStateTag.textContent = `BREACH — ${dirTxt}!`;
        }
        el.fightFishHint.textContent = `${f.species.name} · ${sim.lineOut.toFixed(1)} m · Drag [Q/E]`;
      } else if (st === STATES.LANDED && sim.lastCatch) {
        const c = sim.lastCatch;
        el.catchTier.textContent = c.tier;
        el.catchSpecies.textContent = c.name;
        el.catchWeight.textContent = `${c.weightKg.toFixed(2)} kg`;
        el.catchKr.textContent = `+${c.kr} kr`;
        el.catchSpot.textContent = c.spotName;
        el.catchNote.textContent = c.note;
      }
    },
  };
}
