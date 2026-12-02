import { DIRS, canMove, cellKey } from '../game/gameUtils.js';

/**
 * Minimal binary min-heap keyed by distance, so Dijkstra scales cleanly
 * up to the 31x31 Level 10 maze without an O(n^2) scan per pop.
 */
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
      if (this.items[parent].dist <= this.items[i].dist) break;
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
        if (l < n && this.items[l].dist < this.items[smallest].dist) smallest = l;
        if (r < n && this.items[r].dist < this.items[smallest].dist) smallest = r;
        if (smallest === i) break;
        [this.items[smallest], this.items[i]] = [this.items[i], this.items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

/**
 * Real Dijkstra's algorithm. Every legal move has cost 1, so the result
 * is provably the shortest possible route — it is not hard-coded or
 * approximated, and it is computed independently of the player's or the
 * backtracking algorithm's route.
 */
export function solveDijkstra(maze, start, end) {
  const startTime = performance.now();

  const dist = new Map();
  const prev = new Map();
  const settled = new Set();
  const explorationOrder = [];
  const startKey = cellKey(start.x, start.y);
  dist.set(startKey, 0);

  const heap = new MinHeap();
  heap.push({ x: start.x, y: start.y, dist: 0 });
  let peakSpace = 1; // largest the open-set heap ever grew to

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

      const newDist = current.dist + 1; // uniform cost = 1
      if (newDist < (dist.get(neighborKey) ?? Infinity)) {
        dist.set(neighborKey, newDist);
        prev.set(neighborKey, { x: current.x, y: current.y });
        heap.push({ x: nx, y: ny, dist: newDist });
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
    algorithm: 'dijkstra',
    found,
    path,
    pathLength: found ? path.length - 1 : -1,
    cellsExplored: settled.size,
    explorationOrder,
    peakSpace,
    executionTimeMs
  };
}
