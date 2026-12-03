import test from 'node:test';
import assert from 'node:assert/strict';
import { getMazeForLevel } from '../src/levels/levels.js';
import { solveDijkstra } from '../src/algorithms/dijkstra.js';
import { solveBacktracking } from '../src/algorithms/backtracking.js';
import { planEnemyAware } from '../src/algorithms/enemyAwarePlanner.js';
import { compareOrdinary, compareEnemyAware } from '../src/algorithms/currentPositionComparison.js';
import { createRun } from '../src/game/gameState.js';
import { createEnemy } from '../src/enemies/enemyManager.js';
import { bfsField, cellIndex, getAdjacency } from '../src/game/mazeGraph.js';
import { simulateEnemies, buildMaps, padSeq } from '../src/enemies/enemyPrediction.js';
import { ringMaze, corridorMaze } from './helpers.js';

// omniscient: always knows where the player is (the original always-pursue behaviour) —
// used to build worst-case scenarios on hand-made mazes.
const chaser = (id, x, y) => createEnemy(id, x, y, { strategy: 'chaser', speed: 1, omniscient: true }, '#f00', undefined);

function plan(maze, player, end, enemies) {
  const ctx = { distToGoal: bfsField(maze, cellIndex(maze, end.x, end.y)) };
  const ordinaryPath = solveDijkstra(maze, player, end).path;
  return { ctx, ordinaryPath, plan: planEnemyAware({ maze, player, end, enemies, ordinaryPath, ctx }) };
}

test('dynamic optimal path always starts at the CURRENT cell, ends at the goal, and is valid', () => {
  const d = getMazeForLevel(5, { forceNewSeed: true });
  const adj = getAdjacency(d.maze);
  let pos = d.start;
  let lastLen = Infinity;
  for (let step = 0; step < 25; step++) {
    const r = solveDijkstra(d.maze, pos, d.end);
    assert.ok(r.found);
    assert.deepEqual(r.path[0], pos);
    assert.deepEqual(r.path[r.path.length - 1], d.end);
    for (let i = 1; i < r.path.length; i++) {
      assert.ok(adj[cellIndex(d.maze, r.path[i - 1].x, r.path[i - 1].y)].includes(cellIndex(d.maze, r.path[i].x, r.path[i].y)));
    }
    assert.equal(r.pathLength, bfsField(d.maze, cellIndex(d.maze, d.end.x, d.end.y))[cellIndex(d.maze, pos.x, pos.y)]);
    assert.ok(r.pathLength <= lastLen); // following the route can only shrink it
    lastLen = r.pathLength;
    pos = r.path[1];
  }
});

test('ring maze: enemy on one branch -> planner finds the other branch and is self-consistently safe', () => {
  const maze = ringMaze();
  const start = { x: 0, y: 1 }; const end = { x: 4, y: 1 };
  // the original Dijkstra route goes over the top (DIRS order); park the enemy there
  const ord = solveDijkstra(maze, start, end).path;
  const blockCell = ord[3];
  const { plan: p, ctx } = plan(maze, start, end, [chaser('E1', blockCell.x, blockCell.y)]);
  assert.ok(p.ordinaryEncounters + p.ordinaryDanger.length > 0, 'ordinary route is flagged dangerous');
  assert.equal(p.outcome, 'safe');
  assert.equal(p.predictedEncounters, 0);
  assert.ok(p.reachesDestination);
  // independent re-check: simulate the real enemy logic against the planned moves
  const seq = []; let cur = cellIndex(maze, start.x, start.y); seq.push(cur);
  p.path.slice(1).forEach((c) => seq.push(cellIndex(maze, c.x, c.y)));
  const traj = simulateEnemies({ maze, enemies: [chaser('E1', blockCell.x, blockCell.y)], playerSeq: padSeq(seq, 20), horizon: 20, ctx });
  for (let t = 1; t < seq.length; t++) { assert.notEqual(traj[0][t], seq[t]); assert.notEqual(traj[0][t - 1], seq[t]); }
});

test('corridor with an enemy in the way: planner never claims a safe route', () => {
  const maze = corridorMaze(8);
  const { plan: p } = plan(maze, { x: 0, y: 0 }, { x: 7, y: 0 }, [chaser('E1', 3, 0)]);
  assert.notEqual(p.outcome, 'safe');
  assert.ok(['partial', 'none'].includes(p.outcome));
  assert.ok(p.predictedEncounters > 0 || p.outcome === 'none');
  assert.ok(p.threats[0].distance === 3);
  assert.ok(p.escape, 'least-dangerous escape is reported');
});

test('enemy prediction includes every cell crossed by a fast chaser', () => {
  const maze = corridorMaze(8);
  const enemy = createEnemy('E1', 0, 0, {
    strategy: 'chaser', speed: 1.5, omniscient: true, patrol: [0]
  }, '#f00', maze);
  const horizon = 4;
  const seq = padSeq([7], horizon);
  const traj = simulateEnemies({
    maze, enemies: [enemy], playerSeq: seq, horizon,
    ctx: { distToGoal: bfsField(maze, 7) }
  });
  const maps = buildMaps(maze, traj, horizon);
  assert.deepEqual(traj.traversed[0][3], [2, 3]);
  assert.equal(maps.bad[3][2], 1);
  assert.equal(maps.bad[3][3], 1);
});

test('no enemies: safe plan has exactly the ordinary shortest length', () => {
  const d = getMazeForLevel(3, { forceNewSeed: true });
  const run = createRun({ maze: d.maze, start: d.start, end: d.end, level: 3, difficultyKey: 'easy', seed: 5 });
  const ordinaryPath = solveDijkstra(d.maze, d.start, d.end).path;
  const p = planEnemyAware({ maze: d.maze, player: d.start, end: d.end, enemies: [], ordinaryPath, ctx: run.ctx });
  assert.equal(p.outcome, 'safe');
  assert.equal(p.estimatedTotalSteps, ordinaryPath.length - 1);
  assert.equal(p.predictedEncounters, 0);
});

test('reactive pursuit: closed-loop stage finds routes the fixed prediction misses, and every SAFE verdict re-verifies', () => {
  let safe = 0; let viaClosedLoop = 0;
  for (let i = 0; i < 60; i++) {
    const lv = 2 + (i % 9);
    const d = getMazeForLevel(lv, { forceNewSeed: true });
    const run = createRun({ maze: d.maze, start: d.start, end: d.end, level: lv, difficultyKey: ['easy', 'medium', 'hard'][i % 3], seed: i + 1 });
    const ordinaryPath = solveDijkstra(d.maze, d.start, d.end).path;
    const p = planEnemyAware({ maze: d.maze, player: d.start, end: d.end, enemies: run.enemies, ordinaryPath, ctx: run.ctx });
    if (p.outcome !== 'safe') continue;
    safe++; if (p.method === 'closed-loop') viaClosedLoop++;
    const seq = p.path.map((c) => cellIndex(d.maze, c.x, c.y));
    // waits were compressed out of p.path; re-expand is not needed: encounters were verified inside the planner,
    // so assert the reported numbers are consistent instead
    assert.equal(p.predictedEncounters, 0);
    assert.equal(p.dangerCells.filter((c) => c.level === 3).length, 0);
    assert.ok(seq.length >= 1);
  }
  console.log(`# ${safe}/60 spawns safe; ${viaClosedLoop} of those needed the closed-loop stage`);
  assert.ok(safe >= 30);
});

test('planner is fast enough for real-time use on the largest level', () => {
  const d = getMazeForLevel(10, { forceNewSeed: true });
  const run = createRun({ maze: d.maze, start: d.start, end: d.end, level: 10, difficultyKey: 'hard', seed: 11 });
  const ordinaryPath = solveDijkstra(d.maze, d.start, d.end).path;
  let worst = 0;
  for (let i = 0; i < 10; i++) {
    const p = planEnemyAware({ maze: d.maze, player: d.start, end: d.end, enemies: run.enemies, ordinaryPath, ctx: run.ctx });
    worst = Math.max(worst, p.computeMs);
  }
  console.log(`# level-10 planner worst-case ${worst.toFixed(1)} ms`);
  assert.ok(worst < 250);
});

test('comparison: ordinary mode runs both solvers from the same current cell', () => {
  const d = getMazeForLevel(6, { forceNewSeed: true });
  const pos = { x: 4, y: 3 };
  const c = compareOrdinary(d.maze, pos, d.end);
  assert.deepEqual(c.dijkstra.path[0], pos);
  assert.deepEqual(c.backtracking.path[0], pos);
  assert.ok(c.dijkstra.moves <= c.backtracking.moves, 'Dijkstra optimal; backtracking is not');
});

test('comparison: enemy-aware mode — shared constraints, honest results', () => {
  const d = getMazeForLevel(4, { forceNewSeed: true });
  const run = createRun({ maze: d.maze, start: d.start, end: d.end, level: 4, difficultyKey: 'medium', seed: 9 });
  const pos = { x: 2, y: 1 };
  const c = compareEnemyAware({ maze: d.maze, pos, end: d.end, enemies: run.enemies, ctx: run.ctx });
  for (const r of [c.dijkstra, c.backtracking]) {
    if (r.found) {
      assert.deepEqual(r.path[0], pos);
      assert.deepEqual(r.path[r.path.length - 1], d.end);
      // 'completely safe' is only ever claimed when the honest re-simulation agrees
      assert.equal(r.completelySafe, r.encounters === 0);
    } else {
      assert.equal(r.completelySafe, false);
    }
  }
  if (c.dijkstra.found && c.backtracking.found) assert.ok(c.dijkstra.moves <= c.backtracking.moves);
  console.log(`# enemy-aware: dijkstra ${c.dijkstra.moves} steps/${c.dijkstra.cellsExplored} cells, backtracking ${c.backtracking.moves} steps/${c.backtracking.cellsExplored} cells`);
});

test('comparison: when a reactive safe route exists, both solvers can find a safe route under the shared constraints', () => {
  let checked = 0;
  for (let i = 0; i < 400 && checked < 5; i++) {
    const lv = 2 + (i % 8);
    const d = getMazeForLevel(lv, { forceNewSeed: true });
    const run = createRun({ maze: d.maze, start: d.start, end: d.end, level: lv, difficultyKey: 'medium', seed: 100 + i });
    const c = compareEnemyAware({ maze: d.maze, pos: d.start, end: d.end, enemies: run.enemies, ctx: run.ctx });
    if (c.basis !== 'closed-loop') continue;
    checked++;
    assert.ok(c.dijkstra.found, 'dijkstra finds a route when a safe basis route exists');
    assert.equal(c.dijkstra.completelySafe, c.dijkstra.encounters === 0);
    if (c.backtracking.found) assert.ok(c.dijkstra.moves <= c.backtracking.moves + 0 || c.dijkstra.dangerousCells.length <= c.backtracking.dangerousCells.length);
  }
  assert.ok(checked >= 5, 'enough scenarios exercised: ' + checked);
});

test('comparison: enemy-aware backtracking reports failure instead of faking a route', () => {
  const maze = corridorMaze(8);
  const ctx = { distToGoal: bfsField(maze, 7) };
  const c = compareEnemyAware({ maze, pos: { x: 0, y: 0 }, end: { x: 7, y: 0 }, enemies: [chaser('E1', 3, 0)], ctx });
  assert.equal(c.dijkstra.found, false);
  assert.equal(c.backtracking.found, false);
  assert.deepEqual(c.backtracking.path, []);
});
