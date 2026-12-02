import { getAdjacency } from '../game/mazeGraph.js';
import { MinHeap } from './minHeap.js';

// Time-expanded search over states (x, y, t) -> state id = t * n + cell.
// Actions per tick: step to a neighbour, or wait. Cost of an action is
// 1 (time passes) + a proximity penalty for arriving next to an enemy.
// 'hard' mode forbids predicted collisions; 'soft' mode allows them at a
// large penalty so the least-dangerous route can still be reported.

export const NEAR_PENALTY = { 1: 0.5, 2: 3 };
export const COLLISION_PENALTY = 60;
export const WAIT_EPS = 0.01; // tie-break: prefer moving over waiting

/**
 * options: { maze, startIdx, endIdx, horizon, maps:{bad,halo}, mode,
 *   heuristic (Int16Array|null), maxExpansions }
 * heuristic present -> A* with rolling horizon: success is the goal OR the
 *   first state popped at t = horizon (min g+h, i.e. best progress).
 * heuristic null -> plain Dijkstra: success only when the goal is settled.
 */
export function timeExpandedSearch(o) {
  const t0 = performance.now();
  const { maze, startIdx, endIdx, horizon: H, maps, mode, heuristic } = o;
  const n = maze.width * maze.height;
  const adj = getAdjacency(maze);
  const size = (H + 1) * n;
  const g = new Float32Array(size).fill(Infinity);
  const prev = new Int32Array(size).fill(-1);
  const done = new Uint8Array(size);
  const heap = new MinHeap();
  const maxExp = o.maxExpansions ?? 400000;
  const h = (c) => (heuristic ? heuristic[c] : 0);

  g[startIdx] = 0;
  heap.push(h(startIdx), startIdx);
  const exploration = [];
  const seenCell = new Uint8Array(n);
  let expansions = 0;
  let goalState = -1;
  let status = 'none';

  while (heap.size > 0) {
    const s = heap.pop();
    if (done[s]) continue;
    done[s] = 1;
    const c = s % n;
    const t = (s - c) / n;
    expansions++;
    if (!seenCell[c]) { seenCell[c] = 1; exploration.push(c); }
    if (c === endIdx) { goalState = s; status = 'goal'; break; }
    if (t === H) {
      if (heuristic) { goalState = s; status = 'horizon'; break; }
      continue;
    }
    if (expansions > maxExp) { status = 'limit'; break; }
    const nt = t + 1;
    const moves = adj[c];
    for (let k = 0; k <= moves.length; k++) {
      const nc = k < moves.length ? moves[k] : c; // last option = wait
      let cost = 1 + (k === moves.length ? WAIT_EPS : 0);
      if (maps.bad[nt][nc]) {
        if (mode === 'hard') continue;
        cost += COLLISION_PENALTY;
      } else {
        const hv = maps.halo[nt][nc];
        if (hv) cost += NEAR_PENALTY[hv];
      }
      const ns = nt * n + nc;
      const ng = g[s] + cost;
      if (ng < g[ns]) {
        g[ns] = ng;
        prev[ns] = s;
        heap.push(ng + h(nc), ns);
      }
    }
  }

  let seq = [];
  if (goalState >= 0) {
    for (let s = goalState; s !== -1; s = prev[s]) seq.push(s % n);
    seq.reverse(); // seq[t] = cell at tick t
  }
  return {
    status: goalState >= 0 ? status : status === 'limit' ? 'limit' : 'none',
    seq, cost: goalState >= 0 ? g[goalState] : Infinity,
    expansions, exploration, timeMs: performance.now() - t0
  };
}

/** Layered BFS over (cell, t) with collisions forbidden. Returns how many
 *  ticks the player can provably survive under the prediction (<= H) and
 *  one witness route to the "safest" cell at that point. */
export function longestSurvival({ maze, startIdx, horizon: H, maps, distFromPlayer }) {
  const n = maze.width * maze.height;
  const adj = getAdjacency(maze);
  const parents = [null];
  let layer = new Uint8Array(n);
  layer[startIdx] = 1;
  let lastLayer = layer;
  let S = 0;
  for (let t = 1; t <= H; t++) {
    const next = new Uint8Array(n);
    const par = new Int32Array(n).fill(-1);
    let any = false;
    for (let c = 0; c < n; c++) {
      if (!layer[c]) continue;
      const opts = [...adj[c], c];
      for (const nc of opts) {
        if (maps.bad[t][nc] || next[nc]) continue;
        next[nc] = 1; par[nc] = c; any = true;
      }
    }
    if (!any) break;
    parents.push(par);
    layer = next; lastLayer = next; S = t;
  }
  let best = -1;
  let bestKey = Infinity;
  for (let c = 0; c < n; c++) {
    if (!lastLayer[c]) continue;
    const key = (maps.halo[S][c] || 0) * 10000 + (distFromPlayer ? distFromPlayer[c] : 0);
    if (key < bestKey) { bestKey = key; best = c; }
  }
  const seq = [best];
  for (let t = S; t >= 1; t--) seq.push(parents[t][seq[seq.length - 1]]);
  seq.reverse();
  return { survivalTicks: S, seq, targetIdx: best };
}
