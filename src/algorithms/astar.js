import { DIRS, canMove, cellKey, manhattanDistance } from '../game/gameUtils.js';

class MinHeap {
  constructor() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
  push(item) {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].f <= this.items[i].f) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }
  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const n = this.items.length;
      while (true) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let smallest = i;
        if (l < n && this.items[l].f < this.items[smallest].f) smallest = l;
        if (r < n && this.items[r].f < this.items[smallest].f) smallest = r;
        if (smallest === i) break;
        [this.items[smallest], this.items[i]] = [this.items[i], this.items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

/**
 * Real A* search: f(n) = g(n) + h(n), with h = Manhattan distance. Because
 * every legal move costs 1 and the maze is 4-directional, Manhattan
 * distance never overestimates the true remaining cost, so A* here is
 * provably optimal — same guarantee as Dijkstra, but it settles far fewer
 * cells because the heuristic steers it toward the goal instead of
 * expanding uniformly outward in every direction.
 */
export function solveAStar(maze, start, end) {
  const startTime = performance.now();

  const startKey = cellKey(start.x, start.y);
  const gScore = new Map([[startKey, 0]]);
  const prev = new Map();
  const settled = new Set();
  const explorationOrder = [];

  const heap = new MinHeap();
  heap.push({ x: start.x, y: start.y, g: 0, f: manhattanDistance(start, end) });
  let peakSpace = 1;
  let found = false;

  while (heap.size > 0) {
    const current = heap.pop();
    const currentKey = cellKey(current.x, current.y);
    if (settled.has(currentKey)) continue;
    settled.add(currentKey);
    explorationOrder.push({ x: current.x, y: current.y });

    if (current.x === end.x && current.y === end.y) {
      found = true;
      break;
    }

    for (const dir of DIRS) {
      if (!canMove(maze, current.x, current.y, dir)) continue;
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      const neighborKey = cellKey(nx, ny);
      if (settled.has(neighborKey)) continue;

      const tentativeG = current.g + 1; // uniform cost = 1
      if (tentativeG < (gScore.get(neighborKey) ?? Infinity)) {
        gScore.set(neighborKey, tentativeG);
        prev.set(neighborKey, { x: current.x, y: current.y });
        const f = tentativeG + manhattanDistance({ x: nx, y: ny }, end);
        heap.push({ x: nx, y: ny, g: tentativeG, f });
        peakSpace = Math.max(peakSpace, heap.size);
      }
    }
  }

  const executionTimeMs = performance.now() - startTime;

  let path = [];
  if (found) {
    let key = cellKey(end.x, end.y);
    let node = { x: end.x, y: end.y };
    path.unshift(node);
    while (key !== startKey) {
      const p = prev.get(key);
      if (!p) break;
      path.unshift(p);
      key = cellKey(p.x, p.y);
      node = p;
    }
  }

  return {
    algorithm: 'astar',
    found,
    path,
    pathLength: found ? path.length - 1 : -1,
    cellsExplored: settled.size,
    explorationOrder,
    peakSpace,
    executionTimeMs
  };
}
