import { solveDijkstra } from './dijkstra.js';
import { solveBacktracking } from './backtracking.js';
import { solveEnemyAwareDijkstra } from './enemyAwareDijkstra.js';
import { planEnemyAware } from './enemyAwarePlanner.js';
import { solveEnemyAwareBacktracking } from './enemyAwareBacktracking.js';
import { closedLoopSearch } from './closedLoopPlanner.js';
import { bfsField, cellIndex, idxToCell } from '../game/mazeGraph.js';
import { padSeq, simulateEnemies, buildMaps, evaluateRoute } from '../enemies/enemyPrediction.js';

/** Mode 1 — ordinary: the ORIGINAL solvers, run from the player's current cell. */
export function compareOrdinary(maze, pos, end) {
  const toResult = (r) => ({
    algorithm: r.algorithm, found: r.found, path: r.path, moves: r.pathLength,
    cellsExplored: r.cellsExplored, explorationOrder: r.explorationOrder,
    timeMs: r.executionTimeMs, encounters: null, dangerousCells: null, limitReached: false
  });
  const ref = solveDijkstra(maze, pos, end);
  return { mode: 'ordinary', from: { ...pos }, to: { ...end },
    reference: { optimal: ref.path, plan: null },
    dijkstra: toResult(solveDijkstra(maze, pos, end)),
    backtracking: toResult(solveBacktracking(maze, pos, end)) };
}

/**
 * Mode 2 — enemy-aware: both solvers get the same maze, start, goal, enemy
 * snapshot, predicted trajectories, action set (move/wait) and hard safety
 * rule. Dijkstra additionally minimises proximity penalties (its cost
 * model); backtracking returns the first safe route it finds.
 * Predicted encounters are measured by re-simulating the enemies against
 * each route, the same honest check for both.
 */
export function compareEnemyAware({ maze, pos, end, enemies, ctx }) {
  const startIdx = cellIndex(maze, pos.x, pos.y);
  const endIdx = cellIndex(maze, end.x, end.y);
  const goalField = ctx.distToGoal;
  const H = Math.min(160, goalField[startIdx] * 2 + 12);
  const ordPath = solveDijkstra(maze, pos, end).path.map((c) => cellIndex(maze, c.x, c.y));
  const traj0 = simulateEnemies({ maze, enemies, playerSeq: padSeq(ordPath, H), horizon: H, ctx });
  // Shared prediction basis for BOTH solvers. Pursuit is reactive, so a fixed
  // prediction built from the ordinary route can wrongly rule out safe routes.
  // Preferred basis: enemies re-simulated against a closed-loop (reactive)
  // route, which is collision-free under the pursuit model by construction.
  // Fallbacks: Dijkstra's first route, then the ordinary route.
  const cl = closedLoopSearch({ maze, startIdx, endIdx, enemies, ctx, horizon: H, maxExpansions: 8000 });
  let basis = 'ordinary-route';
  let basisSeq = ordPath;
  if (cl.status === 'goal') { basis = 'closed-loop'; basisSeq = cl.seq; }
  else {
    const first = solveEnemyAwareDijkstra({ maze, startIdx, endIdx, horizon: H, maps: buildMaps(maze, traj0, H) });
    if (first.status === 'goal') { basis = 'dijkstra-route'; basisSeq = first.seq; }
  }
  const maps = basis === 'ordinary-route'
    ? buildMaps(maze, traj0, H)
    : buildMaps(maze, simulateEnemies({ maze, enemies, playerSeq: padSeq(basisSeq, H), horizon: H, ctx }), H);
  const exhaustiveNone = cl.status === 'none'; // complete search: the enemies can't even be evaded for the horizon
  const survivable = cl.status === 'horizon' || cl.status === 'goal'; // evasion possible, even if the goal isn't reachable safely

  const finish = (algorithm, r) => {
    const found = r.status === 'goal';
    let encounters = null; let dangerousCells = null;
    if (found) {
      const traj = simulateEnemies({ maze, enemies, playerSeq: padSeq(r.seq, H), horizon: H, ctx });
      const ev = evaluateRoute(r.seq, buildMaps(maze, traj, H), H);
      encounters = ev.collisions.length;
      dangerousCells = ev.dangerous.map((d) => ({ ...idxToCell(maze, d.idx), t: d.t, level: d.level }));
    }
    const cells = r.seq.filter((c, i) => i === 0 || c !== r.seq[i - 1]);
    return {
      algorithm, found, completelySafe: found && encounters === 0, status: r.status, limitReached: r.status === 'limit',
      path: cells.map((c) => idxToCell(maze, c)),
      moves: found ? r.seq.length - 1 : -1, // steps incl. waits
      waits: found ? r.seq.length - 1 - (cells.length - 1) : 0,
      cellsExplored: r.exploration.length, statesExpanded: r.expansions,
      explorationOrder: r.exploration.map((c) => idxToCell(maze, c)),
      timeMs: r.timeMs, encounters, dangerousCells
    };
  };
  // Reference layers shown alongside the two solvers: the plain shortest
  // path and the planner's enemy-aware route (with danger + predicted trails).
  const optimalCells = solveDijkstra(maze, pos, end).path;
  const plan = planEnemyAware({ maze, player: pos, end, enemies, ordinaryPath: optimalCells, ctx });
  const dj = solveEnemyAwareDijkstra({ maze, startIdx, endIdx, horizon: H, maps });
  const bt = solveEnemyAwareBacktracking({ maze, startIdx, endIdx, horizon: H, maps, goalField });
  const fromPlayer = bfsField(maze, startIdx);
  return {
    mode: 'enemy-aware', from: { ...pos }, to: { ...end }, horizon: H, basis, exhaustiveNone, survivable,
    reference: { optimal: optimalCells, plan },
    dijkstra: finish('dijkstra', dj), backtracking: finish('backtracking', bt),
    enemies: enemies.map((e) => ({ id: e.id, x: e.x, y: e.y, color: e.color,
      distance: fromPlayer[cellIndex(maze, e.x, e.y)] }))
  };
}
