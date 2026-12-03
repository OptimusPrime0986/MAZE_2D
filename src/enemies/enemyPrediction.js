import { advanceEnemies } from './enemyMovement.js';
import { cellIndex, cellsWithin } from '../game/mazeGraph.js';

// Rolling-horizon enemy prediction.
// Time model: t counts PLAYER steps from now. Enemies move once every
// `stepsPerTick` player steps (the planner assumes the player makes that
// many moves per enemy move; the first enemy move lands at t = 1, the
// pessimistic phase). When an enemy moves, the player has already made
// step P_t, so the enemy steps toward P_t — the same order the live game
// processes events. The predictor feeds the REAL stepEnemy logic with an
// assumed player trajectory, so predictions are estimates that depend on
// that assumption (and on the assumed pace), never guarantees.
export const PLAYER_STEPS_PER_TICK = 2;

/** Pads/clips a route (cell indices) to horizon+1 entries (stays on the last cell). */
export function padSeq(seq, horizon) {
  const out = new Int32Array(horizon + 1);
  for (let t = 0; t <= horizon; t++) out[t] = seq[Math.min(t, seq.length - 1)];
  return out;
}

/** traj[e][t] = cell index of enemy e after t player steps (t = 0 is "now"). */
export function simulateEnemies({ maze, enemies, playerSeq, horizon, ctx, stepsPerTick = PLAYER_STEPS_PER_TICK }) {
  const traj = enemies.map(() => new Int32Array(horizon + 1));
  const traversed = enemies.map(() => Array.from({ length: horizon + 1 }, () => []));
  traj.traversed = traversed;
  let cur = enemies;
  cur.forEach((e, i) => { traj[i][0] = cellIndex(maze, e.x, e.y); });
  for (let t = 1; t <= horizon; t++) {
    const enemyActs = (t - 1) % stepsPerTick === 0;
    if (enemyActs) cur = advanceEnemies(maze, cur, playerSeq[t], ctx);
    cur.forEach((e, i) => {
      traj[i][t] = cellIndex(maze, e.x, e.y);
      traversed[i][t] = enemyActs && e.traversed ? e.traversed.map((cell) => cell.idx) : [];
    });
  }
  return traj;
}

/**
 * Per-tick lookup tables for the planners.
 *  bad[t][c]  = 1 if the player arriving at c at step t would collide
 *               (enemy standing there before its move, or stepping onto it
 *               — this also covers swaps).
 *  halo[t][c] = 2 if an enemy is exactly 1 step from c at step t,
 *               1 if 2 steps away (near-miss pressure; 0 otherwise).
 */
export function buildMaps(maze, traj, horizon) {
  const n = maze.width * maze.height;
  const bad = new Array(horizon + 1);
  const halo = new Array(horizon + 1);
  for (let t = 0; t <= horizon; t++) {
    const b = new Uint8Array(n);
    const h = new Uint8Array(n);
    for (let i = 0; i < traj.length; i++) {
      const tr = traj[i];
      if (t > 0) b[tr[t - 1]] = 1;
      const positions = [tr[t], ...(traj.traversed?.[i]?.[t] || [])];
      for (const position of positions) {
        b[position] = 1;
        for (const [c, d] of cellsWithin(maze, position, 2)) {
          if (d === 1) h[c] = 2;
          else if (d === 2 && h[c] < 1) h[c] = 1;
        }
      }
    }
    bad[t] = b;
    halo[t] = h;
  }
  return { bad, halo };
}

/** Honest evaluation of a route against a trajectory set.
 *  collisions: arrivals that collide; dangerous: collisions + adjacent-to-enemy arrivals. */
export function evaluateRoute(seq, maps, horizon) {
  const collisions = [];
  const dangerous = [];
  const last = Math.min(seq.length - 1, horizon);
  for (let t = 1; t <= last; t++) {
    const c = seq[t];
    if (maps.bad[t][c]) {
      collisions.push({ idx: c, t });
      dangerous.push({ idx: c, t, level: 3 });
    } else if (maps.halo[t][c] === 2) {
      dangerous.push({ idx: c, t, level: 2 });
    }
  }
  return { collisions, dangerous, firstContact: collisions.length ? collisions[0].t : null };
}
