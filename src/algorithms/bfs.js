import { DIRS, canMove, cellKey } from '../game/gameUtils.js';

/**
 * Breadth-first search. With uniform edge cost (every move costs 1), BFS
 * and Dijkstra are provably equivalent — BFS just doesn't carry the
 * distance bookkeeping Dijkstra needs for weighted graphs. The comparison
 * screen puts them side by side so that equivalence is directly visible,
 * not just claimed.
 */
export function solveBFS(maze, start, end) {
  const startTime = performance.now();

  const startKey = cellKey(start.x, start.y);
  const visited = new Set([startKey]);
  const prev = new Map();
  const explorationOrder = [{ ...start }];

  // Index-pointer queue instead of Array.shift() so this stays O(1) per
  // dequeue even on the 31x31 Level 10 maze (~960 cells).
  const queue = [{ ...start }];
  let head = 0;
  let peakSpace = 1;
  let found = false;

  while (head < queue.length) {
    const current = queue[head++];

    if (current.x === end.x && current.y === end.y) {
      found = true;
      break;
    }

    for (const dir of DIRS) {
      if (!canMove(maze, current.x, current.y, dir)) continue;
      const next = { x: current.x + dir.dx, y: current.y + dir.dy };
      const key = cellKey(next.x, next.y);
      if (visited.has(key)) continue;

      visited.add(key);
      prev.set(key, current);
      queue.push(next);
      explorationOrder.push(next);
      peakSpace = Math.max(peakSpace, queue.length - head);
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
    algorithm: 'bfs',
    found,
    path,
    pathLength: found ? path.length - 1 : -1,
    cellsExplored: visited.size,
    explorationOrder,
    peakSpace,
    executionTimeMs
  };
}
