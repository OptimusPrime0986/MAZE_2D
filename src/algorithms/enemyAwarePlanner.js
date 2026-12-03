import { bfsField, cellIndex, directionBetween, idxToCell, pathFromField } from '../game/mazeGraph.js';
import { padSeq, simulateEnemies, buildMaps, evaluateRoute } from '../enemies/enemyPrediction.js';
import { timeExpandedSearch, longestSurvival } from './predictivePathfinding.js';
import { closedLoopSearch } from './closedLoopPlanner.js';

export const MIN_VIABLE_SURVIVAL = 3;

export function defaultHorizon(maze) {
  return Math.min(40, Math.max(16, Math.round(maze.width * 1.4)));
}

const compress = (seq) => seq.filter((c, i) => i === 0 || c !== seq[i - 1]);

/**
 * Rolling-horizon, enemy-aware planner. Time is in player steps; the
 * planner assumes PLAYER_STEPS_PER_TICK player moves per enemy move.
 *
 * 1. Predict enemies assuming the player follows the ordinary optimal path.
 * 2. Hard-constrained A* over (x,y,t): no predicted collisions.
 * 3. SELF-CONSISTENCY CHECK: re-simulate the enemies against the plan the
 *    player would actually follow (pursuit depends on the player!). If the
 *    plan now collides, re-plan once against the new prediction.
 * 3b. If the fixed prediction finds nothing, run a bounded CLOSED-LOOP
 *    search (enemy reactions simulated per candidate move) — a route it
 *    returns is collision-free under the pursuit model by construction.
 * 4. Fallback: soft A* (collisions allowed at a large penalty) + honest
 *    re-evaluation; classified 'partial' or 'none' by how long the player
 *    can provably survive under the prediction.
 *
 * 'safe' means "no collision predicted within the horizon under the
 * pursuit model" — never a guarantee.
 */
export function planEnemyAware({ maze, player, end, enemies, ordinaryPath, ctx, horizon }) {
  const t0 = performance.now();
  const H = horizon ?? defaultHorizon(maze);
  const startIdx = cellIndex(maze, player.x, player.y);
  const endIdx = cellIndex(maze, end.x, end.y);
  const goalField = ctx.distToGoal;
  const ordSeq = ordinaryPath.map((c) => cellIndex(maze, c.x, c.y));

  const traj0 = simulateEnemies({ maze, enemies, playerSeq: padSeq(ordSeq, H), horizon: H, ctx });
  const maps0 = buildMaps(maze, traj0, H);
  const ordinaryEval = evaluateRoute(ordSeq, maps0, H);

  const verify = (seq) => {
    const traj = simulateEnemies({ maze, enemies, playerSeq: padSeq(seq, H), horizon: H, ctx });
    const maps = buildMaps(maze, traj, H);
    return { traj, maps, ev: evaluateRoute(seq, maps, H) };
  };

  let chosen = null;
  let maps = maps0;
  for (let pass = 0; pass < 2 && !chosen; pass++) {
    const res = timeExpandedSearch({ maze, startIdx, endIdx, horizon: H, maps, mode: 'hard', heuristic: goalField });
    if (res.status !== 'goal' && res.status !== 'horizon') break;
    const v = verify(res.seq);
    if (v.ev.collisions.length === 0) chosen = { res, ...v, mode: 'hard' };
    else maps = v.maps;
  }

  let method = 'predictive';
  let exhaustive = false; // true when a non-safe verdict came from a COMPLETE search of the model
  if (!chosen) {
    const cl = closedLoopSearch({ maze, startIdx, endIdx, enemies, ctx, horizon: H });
    if (cl.status === 'goal' || cl.status === 'horizon') {
      const v = verify(cl.seq);
      if (v.ev.collisions.length === 0) { chosen = { res: cl, ...v, mode: 'closed-loop' }; method = 'closed-loop'; }
    } else if (cl.status === 'none') exhaustive = true;
  }

  let outcome = 'safe';
  let escape = null;
  let survival = null;
  if (!chosen) {
    const soft = timeExpandedSearch({ maze, startIdx, endIdx, horizon: H, maps: maps0, mode: 'soft', heuristic: goalField });
    const v = verify(soft.seq);
    chosen = { res: soft, ...v, mode: 'soft' };
    const fromPlayer = bfsField(maze, startIdx);
    survival = longestSurvival({ maze, startIdx, horizon: H, maps: maps0, distFromPlayer: fromPlayer });
    if (v.ev.collisions.length === 0) outcome = 'safe';
    else outcome = survival.survivalTicks >= MIN_VIABLE_SURVIVAL ? 'partial' : 'none';
    if (outcome !== 'safe') {
      const esc = compress(survival.seq);
      escape = {
        direction: survival.seq.length > 1 ? directionBetween(maze, startIdx, survival.seq[1]) : 'wait',
        target: idxToCell(maze, survival.targetIdx),
        survivalTicks: survival.survivalTicks,
        path: esc.map((c) => idxToCell(maze, c))
      };
    }
  }

  const seq = chosen.res.seq;
  const endCell = seq[seq.length - 1];
  const reachesDestination = endCell === endIdx;
  const tailIdx = reachesDestination ? [] : pathFromField(maze, goalField, endCell).slice(1);
  const moves = compress(seq);
  const fromPlayer = bfsField(maze, startIdx);
  const threats = enemies
    .map((e) => ({ id: e.id, distance: fromPlayer[cellIndex(maze, e.x, e.y)], color: e.color }))
    .sort((a, b) => a.distance - b.distance);

  const labels = {
    safe: 'SAFE ROUTE AVAILABLE',
    partial: 'PARTIALLY SAFE ROUTE',
    none: 'NO SAFE ROUTE AVAILABLE'
  };
  const firstIdx = seq.length > 1 ? seq[1] : startIdx;

  return {
    outcome,
    label: labels[outcome],
    horizon: H,
    mode: chosen.mode,
    method,
    exhaustive,
    reachesDestination,
    path: moves.map((c) => idxToCell(maze, c)),         // verified segment (consecutive duplicates removed)
    tail: tailIdx.map((c) => idxToCell(maze, c)),        // beyond horizon: ordinary route, UNVERIFIED
    steps: seq.length - 1,                                // ticks incl. waits
    waits: seq.length - 1 - (moves.length - 1),
    estimatedTotalSteps: seq.length - 1 + tailIdx.length,
    nextMove: directionBetween(maze, startIdx, firstIdx),
    dangerCells: chosen.ev.dangerous.map((d) => ({ ...idxToCell(maze, d.idx), t: d.t, level: d.level })),
    predictedEncounters: chosen.ev.collisions.length,
    firstContact: chosen.ev.firstContact,
    ordinaryDanger: ordinaryEval.dangerous.map((d) => ({ ...idxToCell(maze, d.idx), t: d.t, level: d.level })),
    ordinaryEncounters: ordinaryEval.collisions.length,
    threats,
    escape,
    // predicted enemy trajectories consistent with the displayed plan
    enemyTrails: chosen.traj.map((tr, i) => {
      const cells = [tr[0]];
      for (let t = 1; t <= Math.min(H, 8); t++) {
        for (const c of chosen.traj.traversed?.[i]?.[t] || []) {
          if (cells[cells.length - 1] !== c) cells.push(c);
        }
        if (cells[cells.length - 1] !== tr[t]) cells.push(tr[t]);
      }
      return {
        id: enemies[i].id, color: enemies[i].color,
        cells: compress(cells).map((c) => idxToCell(maze, c))
      };
    }),
    computeMs: performance.now() - t0
  };
}
