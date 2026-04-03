'use strict';
/* ═══════════════════════════════════════════════════════════
   Dhaka Traffic Survival – Game Engine
   Canvas-based top-down driving game
   Controls: ← → Arrow keys | A D keys | Touch swipe
   ═══════════════════════════════════════════════════════════ */

// ── roundRect polyfill for older browsers ─────────────────
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    this.beginPath();
    this.moveTo(x + r, y);
    this.arcTo(x + w, y,     x + w, y + h, r);
    this.arcTo(x + w, y + h, x,     y + h, r);
    this.arcTo(x,     y + h, x,     y,     r);
    this.arcTo(x,     y,     x + w, y,     r);
    this.closePath();
  };
}

// ══════════════════════════════════════════════════════════
// SECTION 1 – CANVAS & ROAD CONSTANTS
// ══════════════════════════════════════════════════════════
const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');
canvas.width  = 420;
canvas.height = 700;

const ROAD_L  = 90;                 // left edge of road
const ROAD_W  = 240;                // total road width (3 lanes × 80 px)
const ROAD_R  = ROAD_L + ROAD_W;   // right edge of road
const LANE_W  = 80;                 // single lane width
// Centre x of each lane
const LANE_X  = [
  ROAD_L + LANE_W * 0.5,   // lane 0 → 130
  ROAD_L + LANE_W * 1.5,   // lane 1 → 210
  ROAD_L + LANE_W * 2.5,   // lane 2 → 290
];

// ══════════════════════════════════════════════════════════
// SECTION 2 – VEHICLE DATA
// ══════════════════════════════════════════════════════════

/** Player-selectable vehicles */
const PLAYER_VEHICLES = {
  rickshaw: {
    name: 'Rickshaw',
    desc: 'Agile classic Dhaka rickshaw',
    w: 38, h: 66,
    color: '#FFD700', accent: '#CC7700',
    baseSpeed: 2.5,
  },
  cng: {
    name: 'CNG Auto',
    desc: 'Fast green auto-rickshaw',
    w: 42, h: 72,
    color: '#22CC55', accent: '#118833',
    baseSpeed: 4.0,
  },
  bus: {
    name: 'BRTC Bus',
    desc: 'Heavy city bus — wide hitbox',
    w: 58, h: 100,
    color: '#CC2200', accent: '#881100',
    baseSpeed: 2.0,
  },
};

/** Enemy vehicle type pool */
const ENEMY_DEFS = [
  { type: 'car',      w: 42, h: 74,  colors: ['#4477FF','#FF4477','#AAAAAA','#44AAAA','#FFAA00'] },
  { type: 'bus',      w: 56, h: 98,  colors: ['#CC2200','#CC6600','#884400'] },
  { type: 'truck',    w: 50, h: 90,  colors: ['#885533','#446688','#338866'] },
  { type: 'cng',      w: 38, h: 68,  colors: ['#22CC55','#AACC22','#22CCAA'] },
  { type: 'rickshaw', w: 36, h: 62,  colors: ['#FFD700','#FF8844','#FFAA22'] },
];

// ══════════════════════════════════════════════════════════
// SECTION 3 – GAME STATE
// ══════════════════════════════════════════════════════════
let gameState  = 'menu';      // menu | select | playing | gameover
let selVehicle = 'rickshaw';  // currently selected vehicle key

let score      = 0;
let bestScore  = 0;
let gameSpeed  = 3;           // base scroll speed multiplier
let player     = null;        // player object
let enemies    = [];          // active enemy vehicles
let particles  = [];          // explosion particles

let rafId      = null;        // requestAnimationFrame handle
let lastTs     = 0;           // timestamp of previous frame

// Accumulators (milliseconds)
let scoreAcc   = 0;
let speedAcc   = 0;
let spawnAcc   = 0;
let spawnDelay = 1500;        // ms between enemy spawns (decreases over time)

let trafficCond = 'moderate'; // label from /api/traffic

// Road-marking scroll segments
const MARK_GAP = 70;
const markings = Array.from({ length: 12 }, (_, i) => ({ y: i * MARK_GAP }));

// Static city buildings generated once at page load
const CITY = buildCity();

// ══════════════════════════════════════════════════════════
// SECTION 4 – STATIC CITY GENERATION
// ══════════════════════════════════════════════════════════

/** Create a deterministic array of building rectangles for both sides of the road */
function buildCity() {
  const buildings = [];
  const leftPal  = ['#1a2a3c','#2a1a3c','#1c2c1c','#2c1c10','#0c1c2c'];
  const rightPal = ['#1a2a4c','#2a1a4c','#1a4c2a','#3c2a1a','#4c1a1a'];

  // Simple deterministic pseudo-random using linear congruential generator
  let s = 42;
  const rng = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 0xffffffff; };

  // Left-side buildings
  for (let y = 0; y < 760; ) {
    const h = 60  + Math.floor(rng() * 80);
    const w = 25  + Math.floor(rng() * 38);
    const x = 2   + Math.floor(rng() * Math.max(1, ROAD_L - w - 4));
    const c = leftPal[Math.floor(rng() * leftPal.length)];
    buildings.push({ x, y, w, h, c });
    y += h + 4 + Math.floor(rng() * 18);
  }

  // Right-side buildings
  s = 99;
  for (let y = 0; y < 760; ) {
    const h = 60  + Math.floor(rng() * 80);
    const w = 25  + Math.floor(rng() * 38);
    const x = ROAD_R + 2 + Math.floor(rng() * Math.max(1, canvas.width - ROAD_R - w - 4));
    const c = rightPal[Math.floor(rng() * rightPal.length)];
    buildings.push({ x, y, w, h, c });
    y += h + 4 + Math.floor(rng() * 18);
  }

  return buildings;
}

// ══════════════════════════════════════════════════════════
// SECTION 5 – DRAWING UTILITIES
// ══════════════════════════════════════════════════════════

/** Adjust a 6-digit hex colour by a numeric amount (+ lighter, – darker) */
function shadeHex(hex, amt) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, (n >> 16)        + amt));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xFF) + amt));
  const b = Math.min(255, Math.max(0, (n & 0xFF)       + amt));
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

/** Draw a tyre at (x, y) with radii (rw × rh) */
function drawWheel(c, x, y, rw, rh) {
  c.fillStyle = '#111';
  c.beginPath(); c.ellipse(x, y, rw, rh, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#555'; c.lineWidth = 1.5;
  c.beginPath(); c.ellipse(x, y, rw * 0.55, rh * 0.55, 0, 0, Math.PI * 2); c.stroke();
}

// ── Individual vehicle drawers (ctx as first arg) ─────────

function drawRickshaw(c, x, y, w, h, body, accent) {
  const L = x - w / 2, T = y - h / 2;
  // Canopy
  c.fillStyle = accent;
  c.beginPath();
  c.moveTo(L + 3, T + h * 0.40); c.lineTo(L + w - 3, T + h * 0.40);
  c.lineTo(L + w - 7, T + h * 0.05); c.lineTo(L + 7, T + h * 0.05);
  c.closePath(); c.fill();
  // White canopy stripe
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.fillRect(L + w * 0.22, T + h * 0.10, w * 0.56, 2);
  // Lower body
  c.fillStyle = body;
  c.beginPath(); c.roundRect(L + 3, T + h * 0.37, w - 6, h * 0.55, 4); c.fill();
  // Windshield
  c.fillStyle = 'rgba(180,230,255,0.65)';
  c.fillRect(L + w * 0.12, T + h * 0.38, w * 0.76, h * 0.12);
  // Passenger area (tinted)
  c.fillStyle = 'rgba(255,225,100,0.35)';
  c.fillRect(L + w * 0.12, T + h * 0.52, w * 0.76, h * 0.18);
  // Wheels
  drawWheel(c, L + 6,     T + h * 0.82, 6, 9);
  drawWheel(c, L + w - 6, T + h * 0.82, 6, 9);
  drawWheel(c, x,         T + h * 0.94, 5, 7);
}

function drawCNG(c, x, y, w, h, body, accent) {
  const L = x - w / 2, T = y - h / 2;
  // Roof
  c.fillStyle = accent;
  c.beginPath(); c.roundRect(L + 5, T + h * 0.02, w - 10, h * 0.27, 7); c.fill();
  // Body
  c.fillStyle = body;
  c.beginPath(); c.roundRect(L + 2, T + h * 0.25, w - 4, h * 0.65, 6); c.fill();
  // CNG label
  c.fillStyle = '#fff';
  c.font = `bold ${Math.floor(w * 0.28)}px Arial`;
  c.textAlign = 'center';
  c.fillText('CNG', x, T + h * 0.18);
  // Windshield
  c.fillStyle = 'rgba(160,230,220,0.65)';
  c.fillRect(L + w * 0.12, T + h * 0.27, w * 0.76, h * 0.14);
  // Side windows
  c.fillStyle = 'rgba(150,215,205,0.45)';
  c.fillRect(L + w * 0.05, T + h * 0.44, w * 0.38, h * 0.18);
  c.fillRect(L + w * 0.57, T + h * 0.44, w * 0.38, h * 0.18);
  // Wheels
  drawWheel(c, L + 7,     T + h * 0.79, 7, 10);
  drawWheel(c, L + w - 7, T + h * 0.79, 7, 10);
  drawWheel(c, x,         T + h * 0.93, 5, 8);
}

function drawBus(c, x, y, w, h, body, accent) {
  const L = x - w / 2, T = y - h / 2;
  // Body
  c.fillStyle = body;
  c.beginPath(); c.roundRect(L, T + h * 0.05, w, h * 0.90, 4); c.fill();
  // Accent roof strip
  c.fillStyle = accent;
  c.fillRect(L + 2, T + h * 0.05, w - 4, h * 0.055);
  // Windshield
  c.fillStyle = 'rgba(160,200,255,0.65)';
  c.fillRect(L + w * 0.08, T + h * 0.12, w * 0.84, h * 0.13);
  // BRTC label
  c.fillStyle = '#fff';
  c.font = `bold ${Math.floor(w * 0.19)}px Arial`;
  c.textAlign = 'center';
  c.fillText('BRTC', x, T + h * 0.23);
  // Passenger windows – 2 rows × 3 columns
  c.fillStyle = 'rgba(155,195,255,0.45)';
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 3; col++)
      c.fillRect(L + w * 0.06 + col * w * 0.30, T + h * (0.34 + row * 0.16), w * 0.22, h * 0.10);
  // Door
  c.fillStyle = accent;
  c.fillRect(L + w * 0.33, T + h * 0.65, w * 0.34, h * 0.25);
  // 4 wheels
  [ [L + 9, T + h * 0.14], [L + w - 9, T + h * 0.14],
    [L + 9, T + h * 0.80], [L + w - 9, T + h * 0.80] ]
    .forEach(([wx, wy]) => drawWheel(c, wx, wy, 9, 13));
}

function drawCar(c, x, y, w, h, color) {
  const L = x - w / 2, T = y - h / 2;
  // Lower body
  c.fillStyle = color;
  c.fillRect(L, T + h * 0.30, w, h * 0.60);
  // Cabin
  c.fillStyle = shadeHex(color, -35);
  c.beginPath();
  c.moveTo(L + w * 0.18, T + h * 0.30); c.lineTo(L + w * 0.82, T + h * 0.30);
  c.lineTo(L + w * 0.72, T + h * 0.05); c.lineTo(L + w * 0.28, T + h * 0.05);
  c.closePath(); c.fill();
  // Windshield
  c.fillStyle = 'rgba(170,210,255,0.60)';
  c.fillRect(L + w * 0.30, T + h * 0.08, w * 0.40, h * 0.17);
  // Headlights
  c.fillStyle = 'rgba(255,255,190,0.85)';
  c.fillRect(L + 2, T + h * 0.32, 9, 5);
  c.fillRect(L + w - 11, T + h * 0.32, 9, 5);
  // 4 wheels
  [ [L + 7, T + h * 0.25], [L + w - 7, T + h * 0.25],
    [L + 7, T + h * 0.76], [L + w - 7, T + h * 0.76] ]
    .forEach(([wx, wy]) => drawWheel(c, wx, wy, 6, 10));
}

function drawTruck(c, x, y, w, h, color) {
  const L = x - w / 2, T = y - h / 2;
  // Cargo box
  c.fillStyle = shadeHex(color, -25);
  c.fillRect(L + 3, T + h * 0.28, w - 6, h * 0.64);
  // Cargo horizontal stripes
  c.fillStyle = 'rgba(0,0,0,0.15)';
  for (let ry = T + h * 0.35; ry < T + h * 0.88; ry += 14)
    c.fillRect(L + 3, ry, w - 6, 4);
  // Cab
  c.fillStyle = color;
  c.beginPath(); c.roundRect(L + 4, T + h * 0.04, w - 8, h * 0.28, 4); c.fill();
  // Windshield
  c.fillStyle = 'rgba(160,210,230,0.65)';
  c.fillRect(L + w * 0.14, T + h * 0.07, w * 0.72, h * 0.14);
  // 4 wheels
  [ [L + 7, T + h * 0.16], [L + w - 7, T + h * 0.16],
    [L + 7, T + h * 0.72], [L + w - 7, T + h * 0.72] ]
    .forEach(([wx, wy]) => drawWheel(c, wx, wy, 8, 12));
}

/**
 * Universal vehicle dispatcher.
 * @param {CanvasRenderingContext2D} c  – target context (game canvas OR preview canvas)
 */
function drawVehicle(c, x, y, w, h, type, color, accent) {
  c.save();
  c.textAlign = 'center';
  const ac = accent || shadeHex(color, -35);
  switch (type) {
    case 'rickshaw': drawRickshaw(c, x, y, w, h, color, ac); break;
    case 'cng':      drawCNG(c, x, y, w, h, color, ac);      break;
    case 'bus':      drawBus(c, x, y, w, h, color, ac);      break;
    case 'car':      drawCar(c, x, y, w, h, color);          break;
    case 'truck':    drawTruck(c, x, y, w, h, color);        break;
    default:         drawCar(c, x, y, w, h, color);
  }
  c.restore();
}

// ══════════════════════════════════════════════════════════
// SECTION 6 – SCENE DRAWING
// ══════════════════════════════════════════════════════════

/** Draw the road, sidewalks, and city buildings */
function drawBackground() {
  // Sidewalk fill
  ctx.fillStyle = '#1c1c1c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Road surface
  ctx.fillStyle = '#333';
  ctx.fillRect(ROAD_L, 0, ROAD_W, canvas.height);

  // Draw city buildings
  CITY.forEach(b => {
    ctx.fillStyle = b.c;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    // Deterministic window lights (no Math.random – avoids flicker)
    ctx.fillStyle = 'rgba(255,255,180,0.55)';
    for (let wy = b.y + 8; wy < b.y + b.h - 8; wy += 18) {
      for (let wx = b.x + 4; wx < b.x + b.w - 4; wx += 12) {
        if (((wx * 7 + wy * 13) % 5) !== 0)
          ctx.fillRect(wx, wy, 5, 7);
      }
    }
  });

  // Road edge lines (solid white)
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(ROAD_L, 0); ctx.lineTo(ROAD_L, canvas.height); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ROAD_R, 0); ctx.lineTo(ROAD_R, canvas.height); ctx.stroke();
}

/** Draw scrolling dashed lane dividers */
function drawLaneMarkings() {
  ctx.strokeStyle = 'rgba(255,255,150,0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([25, 18]);
  markings.forEach(m => {
    for (let lane = 1; lane <= 2; lane++) {
      const lx = ROAD_L + LANE_W * lane;
      ctx.beginPath();
      ctx.moveTo(lx, m.y - MARK_GAP);
      ctx.lineTo(lx, m.y);
      ctx.stroke();
    }
  });
  ctx.setLineDash([]);
}

/** Draw the player vehicle with a subtle headlight glow */
function drawPlayer() {
  if (!player) return;
  const v = PLAYER_VEHICLES[player.vKey];
  ctx.save();
  // Slight tilt when lane-switching
  if (player.tilt) {
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);
    ctx.translate(-player.x, -player.y);
  }
  drawVehicle(ctx, player.x, player.y, v.w, v.h, player.vKey, v.color, v.accent);
  // Headlight glow effect
  const gx = player.x, gy = player.y - v.h / 2 + 5;
  const grd = ctx.createRadialGradient(gx, gy, 0, gx, gy, 45);
  grd.addColorStop(0, 'rgba(255,255,200,0.22)');
  grd.addColorStop(1, 'rgba(255,255,200,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(gx - 45, gy - 45, 90, 90);
  ctx.restore();
}

/** HUD bar: score, speed multiplier, best score, traffic condition */
function drawHUD() {
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(0, 0, canvas.width, 44);

  ctx.font = 'bold 16px "Courier New", monospace';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFD700';
  ctx.fillText('SCORE: ' + Math.floor(score), 10, 28);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FF8888';
  ctx.fillText('SPD ×' + gameSpeed.toFixed(1), canvas.width / 2, 28);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#88FF88';
  ctx.fillText('BEST: ' + Math.floor(bestScore), canvas.width - 10, 28);

  // Traffic condition badge at the bottom
  const condCol = { light:'#00EE88', moderate:'#FFAA00', heavy:'#FF5500', gridlock:'#FF0033' };
  ctx.fillStyle = condCol[trafficCond] || '#AAAAAA';
  ctx.font = '11px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('▲ Traffic: ' + trafficCond.toUpperCase(), canvas.width / 2, canvas.height - 8);

  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.textAlign = 'left';
  ctx.fillText('← → or A D', 8, canvas.height - 8);
}

/** Draw explosion particle burst */
function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.col;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

// ══════════════════════════════════════════════════════════
// SECTION 7 – GAME LOGIC
// ══════════════════════════════════════════════════════════

/** Create a fresh player object for the given vehicle key */
function createPlayer(vKey) {
  return { vKey, lane: 1, x: LANE_X[1], targetX: LANE_X[1], y: 610, tilt: 0 };
}

/** Spawn a random enemy vehicle above the canvas */
function spawnEnemy() {
  const def   = ENEMY_DEFS[Math.floor(Math.random() * ENEMY_DEFS.length)];
  const lane  = Math.floor(Math.random() * 3);
  const color = def.colors[Math.floor(Math.random() * def.colors.length)];
  enemies.push({
    x:     LANE_X[lane],
    y:     -def.h / 2 - 10,
    w:     def.w,
    h:     def.h,
    type:  def.type,
    color,
    spd:   gameSpeed + Math.random() * 1.5,
    lane,
  });
}

/** Generate a burst of explosion particles at (x, y) */
function createExplosion(x, y) {
  const cols = ['#FF4400','#FFAA00','#FF8800','#FFFF00','#BBBBBB','#FF2200'];
  for (let i = 0; i < 45; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd   = 1.5 + Math.random() * 5;
    particles.push({
      x, y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 1,
      r:  2 + Math.random() * 7,
      life: 1,
      col: cols[Math.floor(Math.random() * cols.length)],
    });
  }
}

/** AABB collision with 20% hitbox reduction */
function collides(a, b) {
  return !(
    a.x + a.w * 0.4  < b.x - b.w * 0.4 ||
    a.x - a.w * 0.4  > b.x + b.w * 0.4 ||
    a.y + a.h * 0.4  < b.y - b.h * 0.4 ||
    a.y - a.h * 0.4  > b.y + b.h * 0.4
  );
}

// ══════════════════════════════════════════════════════════
// SECTION 8 – MAIN UPDATE (per-frame simulation)
// ══════════════════════════════════════════════════════════
function update(dt) {
  // ── Score: accumulates based on speed ──────────────────
  scoreAcc += dt;
  if (scoreAcc >= 100) {
    score    += gameSpeed * 0.6;
    scoreAcc  = 0;
  }

  // ── Speed ramp: every 15 s increase by 0.5 ─────────────
  speedAcc += dt;
  if (speedAcc >= 15000) {
    gameSpeed  = Math.min(gameSpeed + 0.5, 12);
    spawnDelay = Math.max(500, spawnDelay - 80);
    speedAcc   = 0;
  }

  // ── Enemy spawning ─────────────────────────────────────
  spawnAcc += dt;
  if (spawnAcc >= spawnDelay) {
    spawnEnemy();
    spawnAcc = 0;
  }

  // ── Scroll lane markings ───────────────────────────────
  markings.forEach(m => {
    m.y += gameSpeed * 0.06 * dt;
    if (m.y > canvas.height + MARK_GAP)
      m.y -= markings.length * MARK_GAP;
  });

  // ── Move enemies down ──────────────────────────────────
  enemies = enemies.filter(e => {
    e.y += e.spd * 0.06 * dt;
    return e.y < canvas.height + 150;
  });

  // ── Smooth player lane transition ──────────────────────
  const dx   = player.targetX - player.x;
  player.x  += dx * Math.min(0.18, 0.014 * dt);
  player.tilt = dx * 0.0008; // subtle lean into turn

  // ── Update particles ───────────────────────────────────
  particles = particles.filter(p => {
    p.x    += p.vx * 0.06 * dt;
    p.y    += p.vy * 0.06 * dt;
    p.vy   += 0.04;          // gravity
    p.life -= 0.022 * 0.06 * dt * 60;
    return p.life > 0;
  });

  // ── Collision detection ────────────────────────────────
  const pv = PLAYER_VEHICLES[player.vKey];
  const pa = { x: player.x, y: player.y, w: pv.w, h: pv.h };
  for (const e of enemies) {
    if (collides(pa, e)) {
      createExplosion(player.x, player.y);
      endGame();
      return; // stop further updates this frame
    }
  }
}

// ══════════════════════════════════════════════════════════
// SECTION 9 – RENDER
// ══════════════════════════════════════════════════════════
function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBackground();
  drawLaneMarkings();
  // Draw enemies
  enemies.forEach(e => drawVehicle(ctx, e.x, e.y, e.w, e.h, e.type, e.color, null));
  drawPlayer();
  drawParticles();
  drawHUD();
}

// ══════════════════════════════════════════════════════════
// SECTION 10 – GAME LOOP
// ══════════════════════════════════════════════════════════
function loop(ts) {
  if (gameState !== 'playing') return;
  const dt = Math.min(ts - lastTs, 50); // cap at 50 ms to avoid huge jumps
  lastTs = ts;
  update(dt);
  render();
  rafId = requestAnimationFrame(loop);
}

// ══════════════════════════════════════════════════════════
// SECTION 11 – GAME CONTROL
// ══════════════════════════════════════════════════════════

/** Start (or restart) the game with the chosen vehicle */
function startGame(vKey) {
  selVehicle = vKey;
  player     = createPlayer(vKey);
  enemies    = [];
  particles  = [];
  score      = 0;
  gameSpeed  = 3;
  spawnDelay = 1500;
  scoreAcc = speedAcc = spawnAcc = 0;
  gameState  = 'playing';

  hideAllScreens();
  canvas.style.display = 'block';

  fetchTraffic(); // async – updates trafficCond & may tweak speed

  lastTs = performance.now();
  rafId  = requestAnimationFrame(loop);
}

/** Called when a collision is detected */
function endGame() {
  gameState = 'gameover';
  if (score > bestScore) bestScore = score;
  cancelAnimationFrame(rafId);

  // Final render so particles are visible behind the overlay
  render();

  // Show game-over overlay
  document.getElementById('finalScoreVal').textContent = Math.floor(score);
  document.getElementById('submitMsg').textContent = '';
  document.getElementById('submitScoreBtn').textContent = '📤 Submit Score';
  document.getElementById('submitScoreBtn').disabled = false;
  document.getElementById('playerNameInput').value = '';

  // Keep canvas visible but show the overlay
  document.getElementById('gameOverScreen').style.display = 'flex';
}

// ══════════════════════════════════════════════════════════
// SECTION 12 – INPUT HANDLING
// ══════════════════════════════════════════════════════════

/** Change player lane by direction (–1 = left, +1 = right) */
function moveLane(dir) {
  if (!player || gameState !== 'playing') return;
  const nl = player.lane + dir;
  if (nl >= 0 && nl <= 2) {
    player.lane    = nl;
    player.targetX = LANE_X[nl];
  }
}

document.addEventListener('keydown', e => {
  if (gameState === 'playing') {
    if (e.key === 'ArrowLeft'  || e.key === 'a' || e.key === 'A') { moveLane(-1); e.preventDefault(); }
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { moveLane( 1); e.preventDefault(); }
  }
});

// Touch swipe support
let touchX0 = 0;
canvas.addEventListener('touchstart', e => {
  touchX0 = e.touches[0].clientX;
  e.preventDefault();
}, { passive: false });

canvas.addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - touchX0;
  if (Math.abs(dx) > 28) moveLane(dx < 0 ? -1 : 1);
  e.preventDefault();
}, { passive: false });

// ══════════════════════════════════════════════════════════
// SECTION 13 – API CALLS
// ══════════════════════════════════════════════════════════

/** GET /api/traffic – fetch current traffic condition */
async function fetchTraffic() {
  try {
    const r = await fetch('/api/traffic');
    if (!r.ok) return;
    const d = await r.json();
    trafficCond = d.condition || 'moderate';
    // Slightly adjust game speed based on traffic
    if (d.speed_multiplier) gameSpeed = parseFloat((gameSpeed * d.speed_multiplier).toFixed(2));
  } catch (_) {
    // Silently fail – game continues without API
  }
}

/** POST /api/score – save a player score */
async function postScore(playerName, vehicle, finalScore) {
  const r = await fetch('/api/score', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ player_name: playerName, score: finalScore, vehicle }),
  });
  return r.ok;
}

/** GET /api/leaderboard – fetch top scores */
async function fetchLeaderboardData() {
  try {
    const r = await fetch('/api/leaderboard');
    if (!r.ok) return [];
    const d = await r.json();
    return d.leaderboard || [];
  } catch (_) {
    return [];
  }
}

// ══════════════════════════════════════════════════════════
// SECTION 14 – UI HELPERS
// ══════════════════════════════════════════════════════════

/** Hide every screen div */
function hideAllScreens() {
  document.querySelectorAll('.screen').forEach(s => (s.style.display = 'none'));
}

/** Show a named screen, hide canvas */
function showScreen(id) {
  hideAllScreens();
  canvas.style.display = 'none';
  document.getElementById(id).style.display = 'flex';
}

/** Sanitise string for safe innerHTML injection */
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Open the leaderboard screen and load data */
async function openLeaderboard() {
  showScreen('leaderboardScreen');
  document.getElementById('lbList').innerHTML = '<p class="lb-loading">Loading…</p>';

  const entries = await fetchLeaderboardData();
  if (!entries.length) {
    document.getElementById('lbList').innerHTML =
      '<p class="lb-loading">No scores yet. Be the first!</p>';
    return;
  }

  const vehicleEmoji = { rickshaw: '🛺', cng: '🚐', bus: '🚌' };
  const rankBadge    = i => i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;

  document.getElementById('lbList').innerHTML = entries
    .map((e, i) => `
      <div class="lb-row">
        <span class="lb-rank">${rankBadge(i)}</span>
        <span class="lb-name">${esc(e.player_name)}</span>
        <span class="lb-veh">${vehicleEmoji[e.vehicle] || '🚗'} ${esc(e.vehicle)}</span>
        <span class="lb-score">${Number(e.score).toLocaleString()}</span>
      </div>`)
    .join('');
}

/** Handle the "Submit Score" button click */
let submitting = false;
async function handleSubmitScore() {
  if (submitting) return;
  const name = document.getElementById('playerNameInput').value.trim();
  if (!name) {
    document.getElementById('submitMsg').textContent = '⚠️ Please enter your name!';
    document.getElementById('submitMsg').style.color = '#FF8888';
    return;
  }

  submitting = true;
  const btn  = document.getElementById('submitScoreBtn');
  btn.textContent = 'Saving…';
  btn.disabled    = true;

  try {
    const ok = await postScore(name, selVehicle, Math.floor(score));
    document.getElementById('submitMsg').textContent = ok ? '✅ Score saved!' : '❌ Could not save. Try again.';
    document.getElementById('submitMsg').style.color = ok ? '#88FF88' : '#FF8888';
    if (ok) btn.textContent = '✅ Saved!';
    else { btn.textContent = '📤 Submit Score'; btn.disabled = false; }
  } catch (_) {
    document.getElementById('submitMsg').textContent = '❌ Network error.';
    document.getElementById('submitMsg').style.color = '#FF8888';
    btn.textContent = '📤 Submit Score';
    btn.disabled    = false;
  }

  submitting = false;
}

// ══════════════════════════════════════════════════════════
// SECTION 15 – VEHICLE PREVIEW ON SELECTION CARDS
// ══════════════════════════════════════════════════════════

/** Render a small vehicle preview onto the card's <canvas> */
function renderVehiclePreview(vKey, v) {
  const pc = document.getElementById('vcanvas-' + vKey);
  if (!pc) return;
  const pctx = pc.getContext('2d');

  // Background
  pctx.fillStyle = '#111820';
  pctx.fillRect(0, 0, pc.width, pc.height);

  // Road strip
  pctx.fillStyle = '#2a2a2a';
  pctx.fillRect(10, 0, 60, pc.height);

  // Scale vehicle to fit preview canvas
  const scale = Math.min((pc.width - 20) / v.w, (pc.height - 20) / v.h) * 0.85;
  const cx = pc.width / 2, cy = pc.height / 2;

  pctx.save();
  pctx.translate(cx, cy);
  pctx.scale(scale, scale);
  pctx.translate(-cx, -cy);
  drawVehicle(pctx, cx, cy, v.w, v.h, vKey, v.color, v.accent);
  pctx.restore();
}

// ══════════════════════════════════════════════════════════
// SECTION 16 – INITIALISATION
// ══════════════════════════════════════════════════════════

/** Build vehicle selection cards and show the main menu */
function init() {
  const grid = document.getElementById('vehicleGrid');

  Object.entries(PLAYER_VEHICLES).forEach(([key, v]) => {
    const speedDots = '▪'.repeat(Math.round(v.baseSpeed)) + '▫'.repeat(5 - Math.round(v.baseSpeed));

    const card = document.createElement('div');
    card.className = 'vehicle-card';
    card.innerHTML = `
      <canvas class="v-canvas" id="vcanvas-${key}" width="80" height="110"></canvas>
      <div class="vehicle-info">
        <h3>${v.name}</h3>
        <p class="v-desc">${v.desc}</p>
        <div class="v-stats">⚡ ${speedDots}</div>
      </div>
      <button class="btn-select" onclick="startGame('${key}')">SELECT</button>`;
    grid.appendChild(card);

    // Draw preview after card is in DOM
    requestAnimationFrame(() => renderVehiclePreview(key, v));
  });

  // Scale the entire app to fit any viewport
  function scaleApp() {
    const app    = document.getElementById('app');
    const scaleX = window.innerWidth  / 420;
    const scaleY = window.innerHeight / 700;
    const scale  = Math.min(scaleX, scaleY); // may upscale on large screens
    app.style.transform       = `scale(${scale})`;
    app.style.transformOrigin = 'top center';
    // Compensate body height so page doesn't scroll
    document.body.style.height = Math.ceil(700 * scale) + 'px';
  }

  window.addEventListener('resize', scaleApp);
  scaleApp();

  // Show the main menu
  canvas.style.display = 'none';
  showScreen('menuScreen');
}

// Run after DOM is ready
init();
