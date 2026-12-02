import { DIRS, canMove } from './gameUtils.js';

// Index-based graph helpers shared by enemy movement, prediction and the
// time-expanded planners. A cell (x, y) is addressed as idx = y * width + x.
// Adjacency is derived from the *actual wall structure* (canMove), so every
// consumer — enemies, planners, comparison — shares one definition of
// "valid passage" and nothing can walk through a wall.

const adjacencyCache = new WeakMap();

export const cellIndex = (maze, x, y) => y * maze.width + x;
export const cellX = (maze, idx) => idx % maze.width;
export const cellY = (maze, idx) => (idx / maze.width) | 0;

/** adj[i] = neighbour indices of cell i, in DIRS order (top,right,bottom,left). */
export function getAdjacency(maze) {
  let adj = adjacencyCache.get(maze);
  if (adj) return adj;
  const n = maze.width * maze.height;
  adj = new Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % maze.width;
    const y = (i / maze.width) | 0;
    const list = [];
    for (const dir of DIRS) {
      if (canMove(maze, x, y, dir)) list.push((y + dir.dy) * maze.width + (x + dir.dx));
    }
    adj[i] = list;
  }
  adjacencyCache.set(maze, adj);
  return adj;
}

/** Plain BFS distance field from `src` (Int16Array, -1 = unreachable). */
export function bfsField(maze, src) {
  const n = maze.width * maze.height;
  const adj = getAdjacency(maze);
  const dist = new Int16Array(n).fill(-1);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  dist[src] = 0;
  queue[tail++] = src;
  while (head < tail) {
    const c = queue[head++];
    for (const nb of adj[c]) {
      if (dist[nb] !== -1) continue;
      dist[nb] = dist[c] + 1;
      queue[tail++] = nb;
    }
  }
  return dist;
}

/** Cells reachable from `src` within `depth` moves, with their distance. */
export function cellsWithin(maze, src, depth) {
  const adj = getAdjacency(maze);
  const seen = new Map([[src, 0]]);
  let frontier = [src];
  for (let d = 1; d <= depth; d++) {
    const next = [];
    for (const c of frontier) {
      for (const nb of adj[c]) {
        if (seen.has(nb)) continue;
        seen.set(nb, d);
        next.push(nb);
      }
    }
    frontier = next;
  }
  return seen;
}

/** Follows a distance field downhill from `from` to its source cell. */
export function pathFromField(maze, field, from) {
  const adj = getAdjacency(maze);
  const path = [from];
  let cur = from;
  while (field[cur] > 0) {
    let best = -1;
    for (const nb of adj[cur]) {
      if (field[nb] === field[cur] - 1) { best = nb; break; }
    }
    if (best === -1) break;
    path.push(best);
    cur = best;
  }
  return path;
}

export function directionBetween(maze, fromIdx, toIdx) {
  if (fromIdx === toIdx) return 'wait';
  const dx = cellX(maze, toIdx) - cellX(maze, fromIdx);
  const dy = cellY(maze, toIdx) - cellY(maze, fromIdx);
  const d = DIRS.find((dir) => dir.dx === dx && dir.dy === dy);
  return d ? d.name : 'wait';
}

export function idxToCell(maze, idx) {
  return { x: idx % maze.width, y: (idx / maze.width) | 0 };
}
