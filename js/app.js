// ============================================================
//  CAMPUSPARK — APP LOGIC
// ============================================================

// ---- Clock ----
function updateClock() {
  const now = new Date();
  document.getElementById('clock').textContent = now.toLocaleTimeString('en-US', {
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
}
setInterval(updateClock, 1000);
updateClock();

// ---- Toast notifications ----
let toastTimer;
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className   = 'toast show ' + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ---- Header stats ----
function updateHeaderStats() {
  const s = totalStats();
  document.getElementById('hdr-available').textContent = s.avail;
  document.getElementById('hdr-occupied').textContent  = s.occ;
  document.getElementById('hdr-pct').textContent       = s.pct + '%';
}

// ---- Sidebar floor cards ----
function updateFloorCards() {
  for (let f = 1; f <= 3; f++) {
    const s = floorStats(f);
    const pct = Math.round((s.available / s.total) * 100);
    document.getElementById(`fc-count-${f}`).textContent = `${s.available} / ${s.total}`;
    document.getElementById(`fc-bar-${f}`).style.width   = pct + '%';
    document.getElementById(`fc-pct-${f}`).textContent   = pct + '% free';
  }
}

// ---- Suggestion banner ----
function updateSuggestion() {
  const best = nearestAvailable();
  if (!best) {
    document.getElementById('suggest-detail').innerHTML = 'No spots available campus-wide';
    document.getElementById('btn-navigate').style.display = 'none';
    return;
  }
  document.getElementById('suggest-spot').textContent = best.id;
  document.getElementById('suggest-detail').innerHTML =
    `Nearest available: <strong id="suggest-spot">${best.id}</strong> · Section ${best.section} · ${best.dist}m from entrance`;
  document.getElementById('btn-navigate').style.display = '';
}

// ---- Floor switching ----
function switchFloor(floor) {
  state.currentFloor = floor;
  // Update tabs
  for (let f = 1; f <= 3; f++) {
    document.getElementById(`tab-${f}`).classList.toggle('active', f === floor);
    document.getElementById(`floor-card-${f}`).classList.toggle('active', f === floor);
  }
  // Clear selection if it's on a different floor
  if (state.selectedSpot) {
    const s = getSpot(state.selectedSpot);
    if (s && s.floor !== floor) {
      state.selectedSpot = null;
      document.getElementById('action-panel').style.display = 'none';
    }
  }
  updateSuggestion();
}

// ---- Spot click ----
function onSpotClick(spotId) {
  const spot = getSpot(spotId);
  if (!spot) return;

  // Switch floor if needed
  if (spot.floor !== state.currentFloor) switchFloor(spot.floor);

  state.selectedSpot = spotId;
  const panel = document.getElementById('action-panel');
  panel.style.display = 'flex';
  document.getElementById('action-spot-id').textContent = spotId;

  const statusLabels = { 0: 'AVAILABLE', 1: 'OCCUPIED', 2: 'RESERVED', 3: 'YOUR SPOT' };
  document.getElementById('action-spot-status').textContent = statusLabels[spot.status] || '';
  document.getElementById('action-distance').textContent     = spot.dist + 'm from entrance';

  const btn = document.getElementById('btn-park');
  if (spot.status === STATUS.AVAILABLE) {
    btn.disabled    = false;
    btn.textContent = '🅿 PARK HERE';
  } else if (spot.status === STATUS.YOURS) {
    btn.disabled    = false;
    btn.textContent = '✕ RELEASE SPOT';
    btn.onclick     = releaseSpot;
  } else {
    btn.disabled    = true;
    btn.textContent = spot.status === STATUS.OCCUPIED ? 'SPOT TAKEN' : 'RESERVED';
    btn.onclick     = null;
  }
  btn.onclick = spot.status === STATUS.AVAILABLE ? parkHere :
                spot.status === STATUS.YOURS      ? releaseSpot : null;
}

// ---- Park here ----
function parkHere() {
  if (!state.selectedSpot) return;
  if (state.yourSpot) {
    showToast('You already have an active spot! Release it first.', 'error');
    return;
  }
  const spot = getSpot(state.selectedSpot);
  if (!spot || spot.status !== STATUS.AVAILABLE) return;

  spot.status   = STATUS.YOURS;
  state.yourSpot = spot.id;
  state.timerStart = new Date();
  startTimer(spot.id);

  updateAll();
  showToast(`✅ Parked at ${spot.id}! Timer started.`);
  document.getElementById('action-panel').style.display = 'none';
  state.selectedSpot = null;
}

// ---- Release spot ----
function releaseSpot() {
  if (!state.yourSpot) return;
  const spot = getSpot(state.yourSpot);
  if (spot) spot.status = STATUS.AVAILABLE;

  stopTimer(spot);
  state.yourSpot    = null;
  state.selectedSpot = null;
  document.getElementById('action-panel').style.display = 'none';

  updateAll();
  showToast('✅ Spot released. See you next time!');
}

// ---- Timer ----
const TWO_HOURS = 2 * 60 * 60 * 1000;
const WARN_AT   = 1 * 60 * 60 * 1000 + 45 * 60 * 1000; // 1h45m
let warningShown = false;

function startTimer(spotId) {
  warningShown = false;
  document.getElementById('timer-panel').style.display = '';
  document.getElementById('timer-spot-label').textContent = 'SPOT: ' + spotId;
  state.timerInterval = setInterval(tickTimer, 1000);
  tickTimer();
}

function stopTimer(spot) {
  clearInterval(state.timerInterval);
  state.timerInterval = null;
  document.getElementById('timer-panel').style.display = 'none';
  document.getElementById('timer-warning').style.display = 'none';

  if (state.timerStart && spot) {
    const elapsed = new Date() - state.timerStart;
    addHistory(spot.id, elapsed);
  }
  state.timerStart = null;
}

function tickTimer() {
  if (!state.timerStart) return;
  const elapsed = new Date() - state.timerStart;
  const pct     = Math.min(1, elapsed / TWO_HOURS);
  const h = Math.floor(elapsed / 3600000);
  const m = Math.floor((elapsed % 3600000) / 60000);
  const s = Math.floor((elapsed % 60000) / 1000);

  const disp = document.getElementById('timer-display');
  const bar  = document.getElementById('timer-bar');
  const warn = document.getElementById('timer-warning');

  disp.textContent = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  bar.style.width  = (pct * 100) + '%';
  bar.style.background = pct > 0.875 ? '#ff2244' : pct > 0.7 ? '#ffcc00' : '#aaff00';

  if (elapsed >= WARN_AT) {
    disp.classList.add('warning');
    warn.style.display = '';
    if (!warningShown) {
      warningShown = true;
      showToast('⚠ 15 min left! Approaching the 2-hour parking limit.', 'warn');
    }
  }
  if (elapsed >= TWO_HOURS) {
    clearInterval(state.timerInterval);
    showToast('🚨 2-hour limit reached! Please move your vehicle.', 'error');
  }
}

// ---- Session history ----
function addHistory(spotId, elapsedMs) {
  const h = Math.floor(elapsedMs / 3600000);
  const m = Math.floor((elapsedMs % 3600000) / 60000);
  const entry = {
    spot: spotId,
    duration: `${h}h ${m}m`,
    time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  };
  state.sessionHistory.unshift(entry);
  renderHistory();
}

function renderHistory() {
  const list = document.getElementById('history-list');
  if (state.sessionHistory.length === 0) {
    list.innerHTML = '<div class="history-empty">No sessions yet</div>';
    return;
  }
  list.innerHTML = state.sessionHistory.slice(0, 5).map(h => `
    <div class="history-item">
      <span class="history-spot">${h.spot}</span>
      <span class="history-meta">${h.time} · ${h.duration}</span>
    </div>
  `).join('');
}

// ---- Navigate to suggestion ----
function navigateToSuggested() {
  const best = nearestAvailable();
  if (!best) return;
  switchFloor(best.floor);
  state.selectedSpot = best.id;
  onSpotClick(best.id);
  showToast(`Navigating to ${best.id} · Section ${best.section}`);
}

// ---- Zoom / rotate controls ----
function zoomIn()          { Map3D.zoomIn(); }
function zoomOut()         { Map3D.zoomOut(); }
function resetView()       { Map3D.reset(); }
function toggleAutoRotate() {
  state.autoRotate = !state.autoRotate;
  Map3D.setAutoRotate(state.autoRotate);
  document.getElementById('auto-rotate-btn').classList.toggle('active', state.autoRotate);
  document.getElementById('auto-rotate-btn').textContent = state.autoRotate ? '⏸' : '▶';
}

// ---- Update all UI ----
function updateAll() {
  updateHeaderStats();
  updateFloorCards();
  updateSuggestion();
}

// ---- Simulate random turnover (demo: spot status changes) ----
function simulateTurnover() {
  for (let f = 1; f <= 3; f++) {
    const spots = parkingData[f];
    // Randomly flip 1-2 non-yours spots
    const candidates = spots.filter(s => s.status !== STATUS.YOURS && s.status !== STATUS.RESERVED);
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    if (pick) {
      pick.status = pick.status === STATUS.OCCUPIED ? STATUS.AVAILABLE : STATUS.OCCUPIED;
    }
  }
  updateAll();
}
setInterval(simulateTurnover, 8000);  // Simulate live updates every 8s

// ---- Init ----
window.addEventListener('load', () => {
  const canvas = document.getElementById('parkingCanvas');
  const wrap   = document.getElementById('map-canvas-wrap');
  Map3D.init(canvas, wrap);
  Map3D.setAutoRotate(true);
  document.getElementById('auto-rotate-btn').classList.add('active');
  document.getElementById('auto-rotate-btn').textContent = '⏸';

  updateAll();
  renderHistory();
});
