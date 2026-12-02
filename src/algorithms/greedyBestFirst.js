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
      if (this.items[parent].h <= this.items[i].h) break;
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
        if (l < n && this.items[l].h < this.items[smallest].h) smallest = l;
        if (r < n && this.items[r].h < this.items[smallest].h) smallest = r;
        if (smallest === i) break;
        [this.items[smallest], this.items[i]] = [this.items[i], this.items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

/**
 * Real Greedy Best-First search: always expands the undiscovered cell
 * whose heuristic (Manhattan distance to the goal) is smallest, ignoring
 * the cost already paid to reach it. Unlike A*, it never reconsiders a
 * cell once a path to it is found, so it is NOT guaranteed to return the
 * shortest route — it's the deliberate "fast but not always optimal"
 * counterexample next to A* and Dijkstra, both of which are.
 */
export function solveGreedyBestFirst(maze, start, end) {
  const startTime = performance.now();

  const startKey = cellKey(start.x, start.y);
  const discovered = new Set([startKey]);
  const prev = new Map();
  const explorationOrder = [];

  const heap = new MinHeap();
  heap.push({ x: start.x, y: start.y, h: manhattanDistance(start, end) });
  let peakSpace = 1;
  let found = false;
  let cellsExplored = 0;

  while (heap.size > 0) {
    const current = heap.pop();
    cellsExplored++;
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
      if (discovered.has(neighborKey)) continue;

      discovered.add(neighborKey);
      prev.set(neighborKey, { x: current.x, y: current.y });
      heap.push({ x: nx, y: ny, h: manhattanDistance({ x: nx, y: ny }, end) });
      peakSpace = Math.max(peakSpace, heap.size);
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
    algorithm: 'greedy',
    found,
    path,
    pathLength: found ? path.length - 1 : -1,
    cellsExplored,
    explorationOrder,
    peakSpace,
    executionTimeMs
  };
}
