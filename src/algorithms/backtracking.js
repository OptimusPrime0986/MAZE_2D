import { DIRS, canMove, cellKey } from '../game/gameUtils.js';

/**
 * Genuine backtracking / depth-first solver.
 *
 * It walks forward into unvisited neighbours, and when it hits a dead end
 * (no unvisited, reachable neighbour) it pops back to the previous cell
 * and tries a different direction from there — true backtracking, not a
 * shortest-path search. Because the maze contains loops, the DFS order
 * (DIRS: top, right, bottom, left) means its route to the goal is often
 * longer than Dijkstra's, which is the whole point of the comparison.
 */
export function solveBacktracking(maze, start, end) {
  const startTime = performance.now();

  const visited = new Set([cellKey(start.x, start.y)]);
  const path = [start]; // current live route, shrinks on backtrack
  let cellsExplored = 1;
  let peakSpace = 1; // deepest the DFS stack ever got — the algorithm's space cost
  let found = false;

  // Track every cell the exploration touched (including backtracked ones)
  // separately from the final returned path, per the "never confuse
  // playerPath / backtrackingResult.path / dijkstraResult.path" rule.
  const explorationOrder = [{ ...start }];

  while (path.length > 0) {
    const current = path[path.length - 1];

    if (current.x === end.x && current.y === end.y) {
      found = true;
      break;
    }

    let advanced = false;
    for (const dir of DIRS) {
      if (!canMove(maze, current.x, current.y, dir)) continue;
      const next = { x: current.x + dir.dx, y: current.y + dir.dy };
      const key = cellKey(next.x, next.y);
      if (visited.has(key)) continue;

      visited.add(key);
      path.push(next);
      cellsExplored++;
      peakSpace = Math.max(peakSpace, path.length);
      explorationOrder.push(next);
      advanced = true;
      break;
    }

    if (!advanced) {
      path.pop(); // dead end — backtrack
    }
  }

  const executionTimeMs = performance.now() - startTime;

  return {
    algorithm: 'backtracking',
    found,
    path: found ? path.slice() : [],
    pathLength: found ? path.length - 1 : -1,
    cellsExplored,
    explorationOrder,
    peakSpace,
    executionTimeMs
  };
}
