import { DIRS, canMove } from './gameUtils.js';
import { bfsField, cellIndex } from './mazeGraph.js';
import { createChaser, spawnEnemies } from '../enemies/enemyManager.js';
import { advanceEnemies } from '../enemies/enemyMovement.js';
import { detectCollision } from '../enemies/collisionDetection.js';
import { chaserDelayForLevel, DIFFICULTIES, enemyCountFor } from '../enemies/difficulty.js';

// Framework-agnostic game engine for one attempt. MazeGame owns one `run`
// in a ref and drives it from a single requestAnimationFrame loop, so
// there is exactly one clock (no per-enemy timers that could leak or go
// stale). Once status leaves 'playing' EVERY mutator below is a no-op —
// that is what guarantees a late path calculation or keypress can never
// overwrite a Game Over.

export const TRANSIT_FRACTION = 0.95; // an enemy glides for almost the whole tick: continuous motion

export function createRun({ maze, start, end, level, difficultyKey = 'medium', botsEnabled = true, seed }) {
  const difficulty = DIFFICULTIES[difficultyKey] ?? DIFFICULTIES.medium;
  const player = { ...start };
  const distToGoal = bfsField(maze, cellIndex(maze, end.x, end.y));
  const totalEnemies = botsEnabled ? enemyCountFor(difficulty, maze.width, level) : 0;
  const initialCount = botsEnabled ? Math.max(1, totalEnemies - 1) : 0;
  const run = {
    maze, start: { ...start }, end: { ...end }, level, difficulty,
    ctx: { distToGoal },
    totalEnemyTarget: totalEnemies,
    pendingChaserSpawn: botsEnabled && totalEnemies >= 2,
    chaserSpawned: false,
    chaserDelayMs: chaserDelayForLevel(level),
    player, path: [{ ...player }],
    moves: 0, dirChanges: 0, lastDir: null,
    initialEnemies: null,
    enemies: botsEnabled ? spawnEnemies({ maze, player, end, difficulty, level, seed, count: initialCount }) : [],
    tick: 0, enemyAccum: -difficulty.graceMs, survivalMs: 0,
    status: 'playing',        // playing | paused | captured | completed | quit
    capture: null,
    planVersion: 0
  };
  run.initialEnemies = run.enemies.map((e) => ({ ...e }));
  return run;
}

export const isPlaying = (run) => run.status === 'playing';

export function snapshotEnemies(run) {
  return run.enemies.map((e) => ({ id: e.id, x: e.x, y: e.y, color: e.color, strategy: e.strategy }));
}

function capture(run, hit, enemiesBefore) {
  run.status = 'captured';
  run.planVersion++;
  run.capture = {
    ...hit, tick: run.tick, survivalMs: run.survivalMs,
    playerPos: { ...run.player }, enemies: snapshotEnemies(run), enemiesBefore
  };
  return 'captured';
}

/** Attempts a player step. Returns {moved, event} where event is
 *  null | 'captured' | 'completed'. No-op unless playing. */
export function movePlayer(run, dirName) {
  if (!isPlaying(run)) return { moved: false, event: null };
  const dir = DIRS.find((d) => d.name === dirName);
  if (!dir || !canMove(run.maze, run.player.x, run.player.y, dir)) return { moved: false, event: null };

  const from = { ...run.player };
  const to = { x: from.x + dir.dx, y: from.y + dir.dy };
  run.player = to;
  run.path.push({ ...to });
  run.moves++;
  if (run.lastDir && run.lastDir !== dirName) run.dirChanges++;
  run.lastDir = dirName;
  run.planVersion++;

  const hit = detectCollision({ playerFrom: from, playerTo: to, enemiesFrom: run.enemies, enemiesTo: run.enemies });
  if (hit) return { moved: true, event: capture(run, hit, snapshotEnemies(run)) };
  if (to.x === run.end.x && to.y === run.end.y) {
    run.status = 'completed';
    return { moved: true, event: 'completed' };
  }

  return { moved: true, event: null };
}

function spawnChaser(run) {
  const idx = run.enemies.length;
  run.enemies.push(createChaser({
    maze: run.maze,
    start: run.start,
    difficulty: run.difficulty,
    id: `E${idx + 1}`,
    colorIndex: idx
  }));
  run.pendingChaserSpawn = false;
  run.chaserSpawned = true;
}

/** One enemy movement step; enemies pursue the player's CURRENT cell. */
export function enemyTick(run) {
  if (!isPlaying(run)) return null;
  const before = run.enemies;
  const after = advanceEnemies(run.maze, before, cellIndex(run.maze, run.player.x, run.player.y), run.ctx);
  run.enemies = after;
  run.tick++;
  run.planVersion++;
  const hit = detectCollision({ playerFrom: run.player, playerTo: run.player, enemiesFrom: before, enemiesTo: after });
  return hit ? capture(run, hit, before.map((e) => ({ id: e.id, x: e.x, y: e.y }))) : null;
}

/** Advances the clock by dtMs (only while playing). */
export function advanceTime(run, dtMs) {
  if (!isPlaying(run)) return { ticked: false, spawned: false, event: null };
  run.survivalMs += dtMs;
  const spawned = run.pendingChaserSpawn && run.survivalMs >= run.chaserDelayMs;
  if (spawned) spawnChaser(run);
  run.enemyAccum += dtMs;
  let ticked = false;
  let event = null;
  if (run.enemyAccum >= run.difficulty.tickMs) {
    run.enemyAccum -= run.difficulty.tickMs; // at most one tick per frame; no catch-up burst
    if (run.enemyAccum > run.difficulty.tickMs) run.enemyAccum = 0;
    ticked = true;
    event = enemyTick(run);
  }
  return { ticked, spawned, event };
}

export function pauseRun(run) { if (run.status === 'playing') run.status = 'paused'; }
export function resumeRun(run) { if (run.status === 'paused') run.status = 'playing'; }
export function quitRun(run) {
  if (run.status === 'playing' || run.status === 'paused') { run.status = 'quit'; run.planVersion++; }
}

/** Stores an asynchronously-computed analysis only if the run is still
 *  playing AND nothing changed since the calculation began. */
export function applyAnalysis(run, versionAtStart, result, slot = 'analysis') {
  if (run.status !== 'playing' || run.planVersion !== versionAtStart) return false;
  run[slot] = result;
  return true;
}

/** Interpolated draw position (in cells) for an enemy. */
export function enemyVisualPos(run, e) {
  if (!e.moved) return { x: e.x, y: e.y };
  const p = Math.min(1, Math.max(0, run.enemyAccum) / (run.difficulty.tickMs * TRANSIT_FRACTION));
  const eased = Math.sin((p * Math.PI) / 2);
  const path = e.traversed?.length ? e.traversed : [{ x: e.x, y: e.y }];
  const points = [{ x: e.prevX, y: e.prevY }, ...path];
  const progress = eased * (points.length - 1);
  const segment = Math.min(points.length - 2, Math.floor(progress));
  const fraction = progress - segment;
  return {
    x: points[segment].x + (points[segment + 1].x - points[segment].x) * fraction,
    y: points[segment].y + (points[segment + 1].y - points[segment].y) * fraction
  };
}
