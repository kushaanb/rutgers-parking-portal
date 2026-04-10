// ============================================================
//  CAMPUSPARK — DATA & STATE
// ============================================================

const FLOORS       = 3;
const SPOTS_PER_FLOOR = 40;  // 20 per section × 2 sections

// Spot status codes
const STATUS = { AVAILABLE: 0, OCCUPIED: 1, RESERVED: 2, YOURS: 3 };

// Distance from entrance (L1 A-01 = 0m, increases row-by-row, then Level 2 adds 60m, Level 3 adds 120m)
function entranceDistance(floor, section, row, col) {
  // Lower floor + lower row + section A = closer
  const floorOffset = (floor - 1) * 70;
  const sectionOffset = section === 'B' ? 25 : 0;
  const rowOffset = row * 8;
  const colOffset = col * 3;
  return floorOffset + sectionOffset + rowOffset + colOffset;
}

// Generate parking data for all 3 floors
// Each floor: Section A (4 cols × 5 rows = 20 spots) + Section B (4 cols × 5 rows = 20 spots)
function generateFloorData(floor) {
  // Synthetic occupancy patterns — busier on floor 1, emptiest on floor 3
  const occupancyRates = [0.58, 0.45, 0.30];
  const reservedRates  = [0.05, 0.05, 0.05];
  const occ  = occupancyRates[floor - 1];
  const res  = reservedRates[floor - 1];

  const spots = [];
  const sections = ['A', 'B'];

  sections.forEach(sec => {
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 4; col++) {
        const spotNum = `${sec}-${String(row * 4 + col + 1).padStart(2, '0')}`;
        const id      = `L${floor}-${spotNum}`;
        const dist    = entranceDistance(floor, sec, row, col);

        // Deterministic pseudo-random status from spot ID hash
        const seed = hashCode(id);
        const rng  = lcg(seed);

        let status = STATUS.AVAILABLE;
        if (rng() < res)       status = STATUS.RESERVED;
        else if (rng() < occ)  status = STATUS.OCCUPIED;

        spots.push({ id, floor, section: sec, row, col, spotNum, dist, status });
      }
    }
  });
  return spots;
}

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}
function lcg(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 4294967296; };
}

// Build full dataset
const parkingData = {};
for (let f = 1; f <= FLOORS; f++) {
  parkingData[f] = generateFloorData(f);
}

// ---- App State ----
const state = {
  currentFloor: 1,
  selectedSpot: null,   // spot id
  yourSpot: null,        // spot id
  timerStart: null,      // Date
  timerInterval: null,
  sessionHistory: [],
  autoRotate: true,
};

// ---- Helpers ----
function getSpot(id) {
  for (let f = 1; f <= FLOORS; f++) {
    const s = parkingData[f].find(s => s.id === id);
    if (s) return s;
  }
  return null;
}

function floorStats(floor) {
  const spots   = parkingData[floor];
  const total   = spots.length;
  const occupied = spots.filter(s => s.status === STATUS.OCCUPIED || s.status === STATUS.YOURS).length;
  const reserved = spots.filter(s => s.status === STATUS.RESERVED).length;
  const available = total - occupied - reserved;
  return { total, available, occupied, reserved };
}

function totalStats() {
  let avail = 0, occ = 0, total = 0;
  for (let f = 1; f <= FLOORS; f++) {
    const s = floorStats(f);
    avail += s.available; occ += s.occupied; total += s.total;
  }
  return { avail, occ, total, pct: Math.round((occ / total) * 100) };
}

function nearestAvailable() {
  let best = null;
  for (let f = 1; f <= FLOORS; f++) {
    for (const spot of parkingData[f]) {
      if (spot.status === STATUS.AVAILABLE) {
        if (!best || spot.dist < best.dist) best = spot;
      }
    }
  }
  return best;
}
