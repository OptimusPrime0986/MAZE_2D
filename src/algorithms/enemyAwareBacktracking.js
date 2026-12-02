import { getAdjacency } from '../game/mazeGraph.js';

/**
 * Enemy-aware backtracking (depth-first search over (x, y, t)).
 * Same action set (4 moves in DIRS order, then wait) and same hard safety
 * rule (no predicted collision) as enemy-aware Dijkstra. It returns the
 * FIRST safe route its exploration order finds — not the shortest — and
 * reports honestly if the node limit is hit before finding one.
 * Prune: a state that cannot reach the goal within the horizon even with
 * no enemies (t + dist > H) is skipped; that is a sound, enemy-free bound.
 */
export function solveEnemyAwareBacktracking({ maze, startIdx, endIdx, horizon: H, maps, goalField, maxExpansions = 150000 }) {
  const t0 = performance.now();
  const n = maze.width * maze.height;
  const adj = getAdjacency(maze);
  const visited = new Uint8Array((H + 1) * n);
  const seenCell = new Uint8Array(n);
  const exploration = [startIdx];
  seenCell[startIdx] = 1;
  const pathCells = [startIdx];
  const choice = [0];
  visited[startIdx] = 1;
  let expansions = 0;
  let found = startIdx === endIdx;
  let limitReached = false;

  while (!found && pathCells.length > 0) {
    const depth = pathCells.length - 1; // = t
    const c = pathCells[depth];
    const opts = adj[c];
    const k = choice[depth]++;
    if (k > opts.length) { pathCells.pop(); choice.pop(); continue; } // exhausted (backtrack)
    if (expansions >= maxExpansions) { limitReached = true; break; }
    const nc = k < opts.length ? opts[k] : c;
    const nt = depth + 1;
    if (nt > H || nt + goalField[nc] > H) continue;
    if (maps.bad[nt][nc]) continue;
    const s = nt * n + nc;
    if (visited[s]) continue;
    visited[s] = 1;
    expansions++;
    if (!seenCell[nc]) { seenCell[nc] = 1; exploration.push(nc); }
    pathCells.push(nc);
    choice.push(0);
    if (nc === endIdx) found = true;
  }
  return {
    status: found ? 'goal' : limitReached ? 'limit' : 'none',
    seq: found ? pathCells.slice() : [],
    expansions, exploration, timeMs: performance.now() - t0
  };
}
