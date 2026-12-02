import { rayLength } from '../enemies/enemyMovement.js';

// Canvas rendering shared between the live MazeGame view and the static
// AlgorithmComparison view, so the maze always looks identical between the
// two — only the route drawn on top changes.

export function hashCell(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export const FLOOR_COLOR = '#14181d';
export const WALL_COLOR = '#c9d1da';

// Plain on purpose: flat dark floor, solid bright walls — nothing that
// competes with the walls or with any route drawn on top.
export function drawWallSegment(ctx, x, y, length, thickness, orientation) {
  const w = orientation === 'h' ? length : thickness;
  const h = orientation === 'h' ? thickness : length;
  ctx.fillStyle = WALL_COLOR;
  ctx.fillRect(x, y, w, h);
}

/** Floor + walls only. Drawn once per maze/cellSize onto an offscreen canvas. */
export function drawStaticMaze(ctx, maze, cellSize) {
  const { width, height, cells } = maze;
  const wallThickness = Math.max(2, Math.round(cellSize * 0.14));

  ctx.fillStyle = FLOOR_COLOR;
  ctx.fillRect(0, 0, width * cellSize, height * cellSize);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = cells[y][x];
      const px = x * cellSize;
      const py = y * cellSize;
      if (cell.top) drawWallSegment(ctx, px, py, cellSize, wallThickness, 'h');
      if (cell.left) drawWallSegment(ctx, px, py, cellSize, wallThickness, 'v');
      if (cell.bottom) drawWallSegment(ctx, px, py + cellSize - wallThickness, cellSize, wallThickness, 'h');
      if (cell.right) drawWallSegment(ctx, px + cellSize - wallThickness, py, cellSize, wallThickness, 'v');
    }
  }
}

export function drawGlow(ctx, cell, cellSize, rgbaPrefix, t = 0) {
  const cx = cell.x * cellSize + cellSize / 2;
  const cy = cell.y * cellSize + cellSize / 2;
  const pulse = 0.55 + 0.35 * Math.sin(t / 420);
  const radius = cellSize * 1.4;

  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  grad.addColorStop(0, `${rgbaPrefix} ${0.55 * pulse})`);
  grad.addColorStop(1, `${rgbaPrefix} 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `${rgbaPrefix} 0.85)`;
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.16, 0, Math.PI * 2);
  ctx.fill();
}

/** Draws a route as a soft glowing line through cell centers, used by the
 *  AlgorithmComparison screen to show the player / backtracking / dijkstra
 *  path on the same static maze. */
export function drawRoute(ctx, path, cellSize, rgb) {
  if (!path || path.length < 2) return;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.strokeStyle = `rgba(${rgb}, 0.22)`;
  ctx.lineWidth = Math.max(3, cellSize * 0.42);
  tracePath(ctx, path, cellSize);
  ctx.stroke();

  ctx.strokeStyle = `rgba(${rgb}, 0.95)`;
  ctx.lineWidth = Math.max(1.5, cellSize * 0.16);
  tracePath(ctx, path, cellSize);
  ctx.stroke();

  ctx.restore();
}

/** Draws the cells an algorithm (or the player) has explored so far as soft
 *  tinted squares — the "search frontier" — distinct from the final route
 *  line drawn by drawRoute. Used by the animated comparison view. */
export function drawExploredCells(ctx, cells, cellSize, rgb) {
  if (!cells || cells.length === 0) return;
  const inset = Math.max(1, cellSize * 0.14);
  const size = Math.max(1, cellSize - inset * 2);
  ctx.save();
  ctx.fillStyle = `rgba(${rgb}, 0.16)`;
  for (const cell of cells) {
    ctx.fillRect(cell.x * cellSize + inset, cell.y * cellSize + inset, size, size);
  }
  ctx.restore();
}

function tracePath(ctx, path, cellSize) {
  ctx.beginPath();
  path.forEach((cell, i) => {
    const cx = cell.x * cellSize + cellSize / 2;
    const cy = cell.y * cellSize + cellSize / 2;
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  });
}

// ============================================================================
// Pursuit-mode layers (enemies, predicted danger, dynamic paths).
// Each path type has its own colour so no two meanings share one:
//   player trail  pale slate     optimal path  cyan      enemy-aware path  green
//   escape route  magenta        danger cells  red/amber enemy trails      enemy colour (dashed)
//   search area   indigo         destination   gold
// ============================================================================

export const PATH_COLORS = {
  trail: '200, 214, 235',
  optimal: '34, 226, 255',
  safe: '80, 235, 120',
  escape: '255, 90, 210',
  collision: '255, 64, 64',
  adjacent: '255, 170, 40',
  explored: '120, 100, 255',
  destination: '229, 185, 60'
};

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
};

/** Subtle tinted squares for the search area. */
export function drawSearchArea(ctx, cells, cellSize) {
  drawExploredCells(ctx, cells, cellSize, PATH_COLORS.explored);
}

/** Continuous line from the player's current cell; `dash` for unverified/predicted. */
export function drawPathLine(ctx, path, cellSize, rgb, { width = 0.2, glow = true, dash = false, alpha = 0.95 } = {}) {
  if (!path || path.length < 2) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash([cellSize * 0.28, cellSize * 0.22]);
  if (glow && !dash) {
    ctx.strokeStyle = `rgba(${rgb}, 0.2)`;
    ctx.lineWidth = Math.max(3, cellSize * (width + 0.26));
    tracePath(ctx, path, cellSize);
    ctx.stroke();
  }
  ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
  ctx.lineWidth = Math.max(1.5, cellSize * width);
  tracePath(ctx, path, cellSize);
  ctx.stroke();
  ctx.restore();
}

/** Red = predicted collision, amber = enemy adjacent on arrival. */
export function drawDangerCells(ctx, cells, cellSize) {
  if (!cells || !cells.length) return;
  const inset = Math.max(1, cellSize * 0.08);
  const size = cellSize - inset * 2;
  ctx.save();
  for (const c of cells) {
    ctx.fillStyle = `rgba(${c.level === 3 ? PATH_COLORS.collision : PATH_COLORS.adjacent}, ${c.level === 3 ? 0.5 : 0.3})`;
    ctx.fillRect(c.x * cellSize + inset, c.y * cellSize + inset, size, size);
    if (c.level === 3 && cellSize >= 14) {
      ctx.strokeStyle = 'rgba(255, 220, 220, 0.9)';
      ctx.lineWidth = Math.max(1, cellSize * 0.07);
      const a = cellSize * 0.3;
      const cx = c.x * cellSize + cellSize / 2;
      const cy = c.y * cellSize + cellSize / 2;
      ctx.beginPath();
      ctx.moveTo(cx - a, cy - a); ctx.lineTo(cx + a, cy + a);
      ctx.moveTo(cx + a, cy - a); ctx.lineTo(cx - a, cy + a);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Dashed predicted trail in the enemy's own colour. */
export function drawEnemyTrail(ctx, trail, cellSize) {
  if (!trail || trail.cells.length < 2) return;
  drawPathLine(ctx, trail.cells, cellSize, hexToRgb(trail.color), { width: 0.09, glow: false, dash: true, alpha: 0.7 });
}

/** Destination: a flat gold disc with a ring. */
export function drawDestination(ctx, cell, cellSize) {
  const cx = cell.x * cellSize + cellSize / 2;
  const cy = cell.y * cellSize + cellSize / 2;
  ctx.save();
  ctx.fillStyle = `rgba(${PATH_COLORS.destination}, 1)`;
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = FLOOR_COLOR;
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Start marker (comparison views only): a small green ring. */
export function drawStart(ctx, cell, cellSize) {
  const cx = cell.x * cellSize + cellSize / 2;
  const cy = cell.y * cellSize + cellSize / 2;
  ctx.save();
  ctx.strokeStyle = 'rgb(76, 195, 138)';
  ctx.lineWidth = Math.max(1.5, cellSize * 0.07);
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawMarkers(ctx, start, end, cellSize, t = 0) {
  if (start) drawStart(ctx, start, cellSize);
  drawDestination(ctx, end, cellSize, t);
}

/**
 * Faint view cone of a bot: the cells it can currently see straight ahead
 * (stops at walls and at its vision range). Amber while patrolling, red once
 * it has noticed the player.
 */
export function drawVisionBeam(ctx, maze, enemy, pos, cellSize) {
  if (enemy.omniscient) return;
  const idx = enemy.y * maze.width + enemy.x;
  const len = rayLength(maze, idx, enemy.heading, enemy.vision);
  if (len <= 0) return;
  const v = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[enemy.heading];
  if (!v) return;
  const alert = enemy.mode === 'chase' || enemy.mode === 'search';
  const cx = pos.x * cellSize + cellSize / 2;
  const cy = pos.y * cellSize + cellSize / 2;
  const ex = cx + v[0] * len * cellSize;
  const ey = cy + v[1] * len * cellSize;
  const px = -v[1];
  const py = v[0];
  const w0 = cellSize * 0.12;
  const w1 = cellSize * 0.36;
  const grad = ctx.createLinearGradient(cx, cy, ex, ey);
  const rgb = alert ? '239, 91, 107' : '255, 200, 60';
  grad.addColorStop(0, `rgba(${rgb}, ${alert ? 0.5 : 0.38})`);
  grad.addColorStop(1, `rgba(${rgb}, 0.08)`);
  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx + px * w0, cy + py * w0);
  ctx.lineTo(ex + px * w1, ey + py * w1);
  ctx.lineTo(ex - px * w1, ey - py * w1);
  ctx.lineTo(cx - px * w0, cy - py * w0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Thin dashed outline of a bot's fixed patrol route (comparison views). */
export function drawPatrolRoute(ctx, maze, enemy, cellSize) {
  if (!enemy.patrol || enemy.patrol.length < 2) return;
  const cells = enemy.patrol.map((c) => ({ x: c % maze.width, y: (c / maze.width) | 0 }));
  const n = parseInt(enemy.color.slice(1), 16);
  drawPathLine(ctx, cells, cellSize, `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`, { width: 0.07, glow: false, dash: true, alpha: 0.55 });
}

/**
 * Rogue bot, drawn flat: a rounded body in the bot's colour, one eye, a bent
 * antenna and little feet. The eye is white while patrolling and turns red
 * once the bot has noticed the player. `pos` may be fractional.
 */
export function drawEnemy(ctx, pos, cellSize, color, t, heading, seed = 0, mode = 'patrol') {
  const cx = pos.x * cellSize + cellSize / 2;
  const bob = Math.sin(t / 260 + seed * 1.9) * cellSize * 0.02;
  const cy = pos.y * cellSize + cellSize / 2 + bob;
  const r = cellSize * 0.34;
  const alert = mode === 'chase' || mode === 'search';

  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, pos.y * cellSize + cellSize / 2 + r * 0.95, r * 0.8, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // feet
  ctx.fillStyle = '#2b3138';
  ctx.fillRect(cx - r * 0.7, cy + r * 0.7, r * 0.45, r * 0.3);
  ctx.fillRect(cx + r * 0.25, cy + r * 0.7, r * 0.45, r * 0.3);

  // body
  ctx.fillStyle = color;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - r, cy - r * 0.8, r * 2, r * 1.6, r * 0.45);
  else ctx.rect(cx - r, cy - r * 0.8, r * 2, r * 1.6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = Math.max(1, cellSize * 0.04);
  ctx.stroke();

  // antenna
  ctx.strokeStyle = '#2b3138';
  ctx.lineWidth = Math.max(1, cellSize * 0.04);
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.8);
  ctx.lineTo(cx + r * 0.25, cy - r * 1.15);
  ctx.stroke();
  ctx.fillStyle = alert ? '#ff4d5e' : '#2b3138';
  ctx.beginPath();
  ctx.arc(cx + r * 0.25, cy - r * 1.18, Math.max(1.5, cellSize * 0.045), 0, Math.PI * 2);
  ctx.fill();

  // eye
  const dx = heading === 'right' ? 1 : heading === 'left' ? -1 : 0;
  const dy = heading === 'bottom' ? 1 : heading === 'top' ? -1 : 0;
  const ex = cx + dx * r * 0.2;
  const ey = cy - r * 0.05 + dy * r * 0.15;
  ctx.fillStyle = alert ? '#ff2b3b' : '#f6f7f9';
  ctx.beginPath();
  ctx.arc(ex, ey, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = alert ? '#ffffff' : '#14181d';
  ctx.beginPath();
  ctx.arc(ex + dx * r * 0.14, ey + dy * r * 0.12, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The player: a flat blue disc with a white outline. */
export function drawPlayerProbe(ctx, pos, cellSize) {
  const cx = pos.x * cellSize + cellSize / 2;
  const cy = pos.y * cellSize + cellSize / 2;
  ctx.save();
  ctx.fillStyle = '#3b9cff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, cellSize * 0.06);
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
