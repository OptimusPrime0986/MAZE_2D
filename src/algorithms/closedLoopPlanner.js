import { getAdjacency, cellIndex, cellX, cellY } from '../game/mazeGraph.js';
import { advanceEnemies, enemyStateKey } from '../enemies/enemyMovement.js';
import { PLAYER_STEPS_PER_TICK } from '../enemies/enemyPrediction.js';
import { MinHeap } from './minHeap.js';

/**
 * Closed-loop (reactive) time-expanded A*.
 *
 * The fast planner predicts enemies against ONE assumed player route. But
 * pursuit is reactive: a different player route makes the enemies move
 * differently, so a safe route can exist that the fixed prediction misses.
 * Here the search state is (player cell, t, enemy configuration), and every
 * candidate move re-runs the REAL enemy logic, so a returned route is
 * collision-free under the pursuit model by construction.
 *
 * It is budgeted (maxExpansions) because enemy configurations multiply.
 * Failing within the budget is NOT a proof that no safe route exists.
 */
export function closedLoopSearch({ maze, startIdx, endIdx, enemies, ctx, horizon: H, maxExpansions = 3000, stepsPerTick = PLAYER_STEPS_PER_TICK }) {
  const t0 = performance.now();
  const adj = getAdjacency(maze);
  const goalField = ctx.distToGoal;
  const enemyKey = (es) => es.map((e) => enemyStateKey(maze, e)).join(',');
  const best = new Map();
  const nodes = [{ p: startIdx, t: 0, es: enemies, parent: -1 }];
  const heap = new MinHeap();
  heap.push(goalField[startIdx], 0);
  best.set(`0|${startIdx}|${enemyKey(enemies)}`, 0);
  const gOf = new Map([[0, 0]]);
  let expansions = 0;
  let found = -1;
  let status = 'none';

  while (heap.size > 0) {
    const ni = heap.pop();
    const node = nodes[ni];
    if (node.p === endIdx) { found = ni; status = 'goal'; break; }
    if (node.t === H) { found = ni; status = 'horizon'; break; }
    if (++expansions > maxExpansions) { status = 'budget'; break; }
    const g = gOf.get(ni);
    const enemyCells = node.es.map((e) => cellIndex(maze, e.x, e.y));
    for (const np of [...adj[node.p], node.p]) {
      if (np !== node.p && enemyCells.includes(np)) continue;          // stepping into an enemy
      const moveTick = node.t % stepsPerTick === 0;                     // enemies act after the player's step
      const nes = moveTick ? advanceEnemies(maze, node.es, np, ctx) : node.es;
      if (nes.some((e) =>
        cellIndex(maze, e.x, e.y) === np || (e.traversed && e.traversed.some((cell) => cell.idx === np))
      )) continue;  // enemy steps onto or through the player
      let cost = 1 + (np === node.p ? 0.01 : 0);
      for (const e of nes) { // safety margin: arriving next to an enemy is discouraged
        const ec = cellIndex(maze, e.x, e.y);
        if (adj[np].includes(ec)) { cost += 3; break; }
      }
      const ng = g + cost;
      const key = `${node.t + 1}|${np}|${enemyKey(nes)}`;
      if (best.has(key) && best.get(key) <= ng) continue;
      best.set(key, ng);
      const id = nodes.length;
      nodes.push({ p: np, t: node.t + 1, es: nes, parent: ni });
      gOf.set(id, ng);
      heap.push(ng + goalField[np], id);
    }
  }

  const seq = [];
  if (found >= 0) for (let i = found; i !== -1; i = nodes[i].parent) seq.push(nodes[i].p);
  seq.reverse();
  return { status, seq, expansions, timeMs: performance.now() - t0 };
}
