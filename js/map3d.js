// ============================================================
//  CAMPUSPARK — 3D INTERACTIVE MAP (Canvas-based)
// ============================================================

const Map3D = (() => {
  let canvas, ctx, wrap;

  // Camera state
  let rotY     = -0.45;   // Y rotation (rad)
  let rotX     = 0.38;    // X tilt (rad)
  let scale    = 1.0;
  let autoRot  = true;
  let dragging = false;
  let lastMX   = 0, lastMY = 0;
  let animFrame;

  // Colors
  const C = {
    deckWall:   '#1a2030',
    deckEdge:   '#252e3d',
    deckTop:    '#0f1520',
    deckFloor:  '#141b27',
    lane:       '#1c2535',
    laneLine:   '#2a3545',
    available:  '#aaff00',
    occupied:   '#ff2244',
    reserved:   '#ffcc00',
    yours:      '#00cfff',
    suggested:  '#ffffff',
    spotBorder: '#0a0c0f',
    text:       '#e8edf5',
    textDim:    '#6b7585',
    green:      '#aaff00',
    bg:         '#0a0c0f',
  };

  // Deck geometry (world units)
  const DECK = { w: 340, d: 220, h: 38, floors: 3 };
  const SPOT = { w: 28, d: 22 };
  const LANE_W = 32;

  // Spot layout per floor (world coords, z=0 = bottom of floor slab)
  // Section A: left half, Section B: right half, lane in center
  function spotPositions() {
    const positions = [];
    const sectionAx = -DECK.w / 2 + 18;
    const sectionBx =  DECK.w / 2 - 18 - 4 * (SPOT.w + 4);
    [['A', sectionAx], ['B', sectionBx]].forEach(([sec, sx]) => {
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 4; col++) {
          const x = sx + col * (SPOT.w + 4);
          const z = -DECK.d / 2 + 14 + row * (SPOT.d + 5);
          positions.push({ sec, row, col, x, z });
        }
      }
    });
    return positions;
  }
  const SPOT_POS = spotPositions();

  // ---- Projection ----
  function project(x, y, z) {
    // Rotate around Y
    const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
    const x1 =  x * cosY + z * sinY;
    const z1 = -x * sinY + z * cosY;

    // Tilt around X
    const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
    const y2 =  y * cosX - z1 * sinX;
    const z2 =  y * sinX + z1 * cosX;

    // Simple perspective
    const fov = 600;
    const pz  = z2 + fov;
    const px  = (x1 * fov / pz) * scale;
    const py  = (y2 * fov / pz) * scale;

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    return { sx: cx + px, sy: cy + py, depth: pz };
  }

  function projectPoly(pts) { return pts.map(([x, y, z]) => project(x, y, z)); }
  function polyPath(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
    ctx.closePath();
  }

  // ---- Draw floor slab ----
  function drawFloorSlab(fy, alpha, highlight) {
    const hw = DECK.w / 2, hd = DECK.d / 2, th = 6;

    // Top face
    const top = projectPoly([
      [-hw, fy,  -hd], [hw, fy,  -hd],
      [hw,  fy,   hd], [-hw, fy,   hd]
    ]);
    polyPath(top);
    ctx.fillStyle = highlight ? 'rgba(170,255,0,0.06)' : C.deckFloor;
    ctx.globalAlpha = alpha;
    ctx.fill();
    ctx.strokeStyle = highlight ? C.green : C.deckEdge;
    ctx.lineWidth = highlight ? 1.5 : 0.8;
    ctx.stroke();

    // Draw driving lane (center stripe)
    const laneTop = projectPoly([
      [-LANE_W/2, fy+0.5, -hd+8], [LANE_W/2, fy+0.5, -hd+8],
      [LANE_W/2,  fy+0.5,  hd-8], [-LANE_W/2, fy+0.5, hd-8]
    ]);
    polyPath(laneTop);
    ctx.fillStyle = C.lane;
    ctx.globalAlpha = alpha * 0.9;
    ctx.fill();

    // Lane center dashes
    for (let dz = -hd + 20; dz < hd - 20; dz += 22) {
      const dl = projectPoly([
        [-1.5, fy + 0.6, dz], [1.5, fy + 0.6, dz],
        [1.5,  fy + 0.6, dz+11], [-1.5, fy + 0.6, dz+11]
      ]);
      polyPath(dl);
      ctx.fillStyle = C.laneLine;
      ctx.globalAlpha = alpha * 0.7;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---- Draw a parking spot ----
  function drawSpot(x, fy, z, spot, isSelected, isSuggested) {
    const x0 = x, x1 = x + SPOT.w;
    const z0 = z, z1 = z + SPOT.d;
    const y  = fy + 1.2;

    const corners = projectPoly([
      [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]
    ]);
    polyPath(corners);

    let fill, border;
    switch (spot.status) {
      case STATUS.AVAILABLE: fill = 'rgba(80,160,0,0.7)';  border = C.available; break;
      case STATUS.OCCUPIED:  fill = 'rgba(140,10,25,0.8)'; border = C.occupied; break;
      case STATUS.RESERVED:  fill = 'rgba(120,90,0,0.8)';  border = C.reserved; break;
      case STATUS.YOURS:     fill = 'rgba(0,90,140,0.85)'; border = C.yours; break;
    }
    if (isSuggested && spot.status === STATUS.AVAILABLE) {
      fill = 'rgba(170,255,0,0.55)'; border = '#fff';
    }
    if (isSelected) {
      fill = fill.replace(/[\d.]+\)$/, '0.95)');
      border = '#fff';
    }

    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = isSelected || isSuggested ? 1.8 : 0.7;
    ctx.stroke();

    // P label in center
    const cx = (corners[0].sx + corners[1].sx + corners[2].sx + corners[3].sx) / 4;
    const cy = (corners[0].sy + corners[1].sy + corners[2].sy + corners[3].sy) / 4;
    ctx.fillStyle = spot.status === STATUS.YOURS ? '#fff' : (spot.status === STATUS.AVAILABLE ? '#cfffaa' : '#ffaaaa');
    ctx.font = `bold ${Math.max(7, 9 * scale)}px Rajdhani, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(spot.status === STATUS.YOURS ? '★' : 'P', cx, cy);
  }

  // ---- Draw outer walls ----
  function drawDeckWalls(baseY) {
    const hw = DECK.w / 2, hd = DECK.d / 2;
    const totalH = DECK.h * DECK.floors;

    const faces = [
      // Front face (z = +hd)
      [[-hw, baseY, hd], [hw, baseY, hd], [hw, baseY - totalH, hd], [-hw, baseY - totalH, hd]],
      // Right face (x = +hw)
      [[hw, baseY, -hd], [hw, baseY, hd], [hw, baseY - totalH, hd], [hw, baseY - totalH, -hd]],
    ];
    faces.forEach((face, i) => {
      const pts = projectPoly(face);
      polyPath(pts);
      ctx.fillStyle = i === 0 ? '#151e2d' : '#111827';
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.strokeStyle = C.deckEdge;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  // ---- Hit testing ----
  let hitMap = []; // [{spotId, floor, corners}]

  function rebuildHitMap(floor) {
    hitMap = [];
    const fy = getFloorY(floor);
    SPOT_POS.forEach(pos => {
      const spot = parkingData[floor].find(s => s.section === pos.sec && s.row === pos.row && s.col === pos.col);
      if (!spot) return;
      const y = fy + 1.2;
      const corners = [
        project(pos.x, y, pos.z),
        project(pos.x + SPOT.w, y, pos.z),
        project(pos.x + SPOT.w, y, pos.z + SPOT.d),
        project(pos.x, y, pos.z + SPOT.d),
      ];
      hitMap.push({ spotId: spot.id, corners });
    });
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].sx, yi = poly[i].sy, xj = poly[j].sx, yj = poly[j].sy;
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi))
        inside = !inside;
    }
    return inside;
  }

  function hitTest(mx, my) {
    for (const h of hitMap) {
      if (pointInPoly(mx, my, h.corners)) return h.spotId;
    }
    return null;
  }

  // ---- Floor Y positions ----
  function getFloorY(floor) {
    // Floor 1 is bottom; floor 3 is top
    return (DECK.floors - floor) * DECK.h - (DECK.h * DECK.floors) / 2 + DECK.h * 0.5;
  }

  // ---- Main draw ----
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Background
    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid dots
    ctx.fillStyle = 'rgba(170,255,0,0.04)';
    for (let gx = 0; gx < canvas.width; gx += 32)
      for (let gy = 0; gy < canvas.height; gy += 32)
        ctx.fillRect(gx, gy, 1, 1);

    const cf = state.currentFloor;
    const suggested = nearestAvailable();

    // Draw outer structure
    drawDeckWalls(getFloorY(1) + DECK.h / 2);

    // Draw each floor (dim non-active, highlight active)
    for (let f = 1; f <= FLOORS; f++) {
      const fy       = getFloorY(f);
      const active   = (f === cf);
      const alpha    = active ? 1.0 : 0.25;
      drawFloorSlab(fy, alpha, active);

      if (active) {
        // Draw spots on active floor
        const spots = parkingData[f];
        SPOT_POS.forEach(pos => {
          const spot = spots.find(s => s.section === pos.sec && s.row === pos.row && s.col === pos.col);
          if (!spot) return;
          const isSel = state.selectedSpot === spot.id;
          const isSug = suggested && spot.id === suggested.id;
          drawSpot(pos.x, fy, pos.z, spot, isSel, isSug);
        });

        // Floor label
        const labelPt = project(-DECK.w / 2 - 20, fy + 4, 0);
        ctx.fillStyle = C.green;
        ctx.font = `700 ${13 * scale}px Rajdhani, sans-serif`;
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(`L${f}`, labelPt.sx, labelPt.sy);
      }
    }

    // Entrance arrow on floor 1
    const entrPt = project(-DECK.w / 2, getFloorY(1) + 3, -DECK.d / 2 - 5);
    ctx.fillStyle = C.green;
    ctx.font = `bold ${10 * scale}px Share Tech Mono, monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('▶ ENTRANCE', entrPt.sx, entrPt.sy);

    // Rebuild hit map for click detection
    rebuildHitMap(cf);
  }

  // ---- Animation loop ----
  function loop() {
    if (autoRot) rotY += 0.003;
    draw();
    animFrame = requestAnimationFrame(loop);
  }

  // ---- Resize ----
  function resize() {
    const rect = wrap.getBoundingClientRect();
    canvas.width  = rect.width;
    canvas.height = rect.height;
  }

  // ---- Input ----
  function onMouseDown(e) {
    dragging = true;
    lastMX = e.clientX; lastMY = e.clientY;
    autoRot = false;
    state.autoRotate = false;
    document.getElementById('auto-rotate-btn').classList.remove('active');
  }
  function onMouseMove(e) {
    if (!dragging) return;
    const dx = e.clientX - lastMX;
    const dy = e.clientY - lastMY;
    rotY += dx * 0.008;
    rotX += dy * 0.005;
    rotX = Math.max(-0.1, Math.min(0.85, rotX));
    lastMX = e.clientX; lastMY = e.clientY;
  }
  function onMouseUp(e) {
    if (!dragging) return;
    dragging = false;
    // Check for click (small movement = click)
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const hit = hitTest(mx, my);
    if (hit) onSpotClick(hit);
  }
  function onWheel(e) {
    e.preventDefault();
    scale = Math.max(0.5, Math.min(2.2, scale - e.deltaY * 0.001));
  }

  // Touch support
  let lastTouchDist = null, touchStartX, touchStartY;
  function onTouchStart(e) {
    if (e.touches.length === 1) {
      dragging = true; autoRot = false; state.autoRotate = false;
      touchStartX = lastMX = e.touches[0].clientX;
      touchStartY = lastMY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      lastTouchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }
  function onTouchMove(e) {
    e.preventDefault();
    if (e.touches.length === 1 && dragging) {
      const dx = e.touches[0].clientX - lastMX;
      const dy = e.touches[0].clientY - lastMY;
      rotY += dx * 0.008; rotX += dy * 0.005;
      rotX = Math.max(-0.1, Math.min(0.85, rotX));
      lastMX = e.touches[0].clientX; lastMY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (lastTouchDist) scale = Math.max(0.5, Math.min(2.2, scale * (d / lastTouchDist)));
      lastTouchDist = d;
    }
  }
  function onTouchEnd(e) {
    if (e.changedTouches.length === 1) {
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.hypot(dx, dy) < 10) {
        const rect = canvas.getBoundingClientRect();
        const mx = e.changedTouches[0].clientX - rect.left;
        const my = e.changedTouches[0].clientY - rect.top;
        const hit = hitTest(mx, my);
        if (hit) onSpotClick(hit);
      }
    }
    dragging = false; lastTouchDist = null;
  }

  // ---- Public API ----
  function init(canvasEl, wrapEl) {
    canvas = canvasEl; ctx = canvas.getContext('2d'); wrap = wrapEl;
    resize();
    window.addEventListener('resize', () => { resize(); });

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);

    loop();
  }

  function setAutoRotate(val) {
    autoRot = val; state.autoRotate = val;
    document.getElementById('auto-rotate-btn').classList.toggle('active', val);
  }
  function zoomIn()  { scale = Math.min(2.2, scale + 0.12); }
  function zoomOut() { scale = Math.max(0.5, scale - 0.12); }
  function reset()   { rotY = -0.45; rotX = 0.38; scale = 1.0; }

  return { init, setAutoRotate, zoomIn, zoomOut, reset, draw };
})();
