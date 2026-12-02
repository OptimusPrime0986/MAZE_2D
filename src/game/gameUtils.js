// Shared, framework-agnostic helpers used by generation, algorithms and UI.

export const STORAGE_KEY = 'mazeRunHighestLevel';
export const STORAGE_COMPLETED_KEY = 'mazeRunCompletedLevels';

/** Deterministic, seedable PRNG (mulberry32) so "curated" mazes can be
 *  reproduced reliably while procedural ones use a random seed. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}

// Direction vectors shared by generator + both solvers.
// Order matters for backtracking's deterministic-but-organic exploration.
export const DIRS = [
  { name: 'top', dx: 0, dy: -1, opposite: 'bottom' },
  { name: 'right', dx: 1, dy: 0, opposite: 'left' },
  { name: 'bottom', dx: 0, dy: 1, opposite: 'top' },
  { name: 'left', dx: -1, dy: 0, opposite: 'right' }
];

export function shuffle(array, rng) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function inBounds(x, y, width, height) {
  return x >= 0 && y >= 0 && x < width && y < height;
}

export function canMove(maze, x, y, dir) {
  const cell = maze.cells[y][x];
  if (cell[dir.name]) return false; // wall present
  const nx = x + dir.dx;
  const ny = y + dir.dy;
  return inBounds(nx, ny, maze.width, maze.height);
}

export function cellKey(x, y) {
  return `${x},${y}`;
}

// Admissible heuristic for A* / Greedy Best-First: movement is 4-directional
// with uniform cost 1, so Manhattan distance never overestimates the true
// remaining cost — this is what keeps A* provably optimal here.
export function manhattanDistance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

// --- Progress persistence -------------------------------------------------

export function getHighestUnlockedLevel() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const val = raw ? parseInt(raw, 10) : 1;
    return Number.isFinite(val) && val >= 1 ? val : 1;
  } catch {
    return 1;
  }
}

export function setHighestUnlockedLevel(level) {
  try {
    const current = getHighestUnlockedLevel();
    if (level > current) {
      localStorage.setItem(STORAGE_KEY, String(level));
    }
  } catch {
    /* localStorage unavailable — progress just won't persist */
  }
}

export function getCompletedLevels() {
  try {
    const raw = localStorage.getItem(STORAGE_COMPLETED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function markLevelCompleted(level) {
  try {
    const set = new Set(getCompletedLevels());
    set.add(level);
    localStorage.setItem(STORAGE_COMPLETED_KEY, JSON.stringify([...set]));
  } catch {
    /* ignore */
  }
}

// --- Formatting -------------------------------------------------------------

export function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

// --- Responsive cell sizing ---------------------------------------------

/** Given the maze container's actual measured pixel box, compute the
 *  largest integer cell size that keeps the whole maze on-screen. */
export function computeCellSize(containerWidth, containerHeight, mazeWidth, mazeHeight, { min = 10, max = 64 } = {}) {
  if (containerWidth <= 0 || containerHeight <= 0) return min;
  const byWidth = Math.floor(containerWidth / mazeWidth);
  const byHeight = Math.floor(containerHeight / mazeHeight);
  const size = Math.min(byWidth, byHeight);
  return Math.max(min, Math.min(max, size));
}
