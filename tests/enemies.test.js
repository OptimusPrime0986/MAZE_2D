import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, getMazeForLevel } from '../src/levels/levels.js';
import { DIFFICULTIES } from '../src/enemies/difficulty.js';
import { spawnEnemies } from '../src/enemies/enemyManager.js';
import { advanceEnemies } from '../src/enemies/enemyMovement.js';
import { detectCollision } from '../src/enemies/collisionDetection.js';
import { bfsField, cellIndex, getAdjacency, pathFromField } from '../src/game/mazeGraph.js';
import { createRun, movePlayer, enemyTick, advanceTime, applyAnalysis, pauseRun } from '../src/game/gameState.js';
import { corridorMaze } from './helpers.js';

function canReachWithout(maze, startIdx, endIdx, blocked) {
  const adjacency = getAdjacency(maze);
  const seen = new Set([startIdx]);
  const stack = [startIdx];
  while (stack.length) {
    const cell = stack.pop();
    if (cell === endIdx) return true;
    for (const next of adjacency[cell]) {
      if (blocked.has(next) || seen.has(next)) continue;
      seen.add(next);
      stack.push(next);
    }
  }
  return false;
}

test('every level and difficulty spawns at least 3 bots (one in between optimal path, two+ random) with a safe escape passage', () => {
  for (const lv of LEVELS) {
    const d = getMazeForLevel(lv.level, { forceNewSeed: true });
    for (const diff of Object.values(DIFFICULTIES)) {
      const es = spawnEnemies({ maze: d.maze, player: d.start, end: d.end, difficulty: diff, level: lv.level, seed: lv.level * 7 });
      assert.ok(es.length >= 3 && es.length <= 7, 'spawns optimal-path bot + random bots up to 7');
      const startIdx = cellIndex(d.maze, d.start.x, d.start.y);
      const field = bfsField(d.maze, startIdx);
      const endIdx = cellIndex(d.maze, d.end.x, d.end.y);
      const solutionPath = pathFromField(d.maze, bfsField(d.maze, endIdx), startIdx);
      const interiorSolution = new Set(solutionPath.slice(1, -1));
      const optimalGuards = es.filter((enemy) => enemy.coverageGuard);
      const allPatrolCells = new Set();
      const ids = new Set();
      assert.equal(optimalGuards.length, 1, 'one guard spawns in between the optimal path');
      assert.ok(interiorSolution.has(optimalGuards[0].patrol[0]), 'optimal guard starts strictly between start and goal on the optimal path');
      assert.ok(es.length - optimalGuards.length >= 2, 'at least two additional random bots spawn');
      for (const e of es) {
        assert.ok(e.x >= 0 && e.y >= 0 && e.x < d.maze.width && e.y < d.maze.height);
        assert.ok(!(e.x === d.start.x && e.y === d.start.y), 'not on player');
        assert.ok(!(e.x === d.end.x && e.y === d.end.y), 'not on destination');
        const home = cellIndex(d.maze, e.x, e.y);
        assert.ok(field[home] >= 3, 'bots are not next to the player at the start');
        assert.equal(e.vision, 3, 'bot sight is 3 blocks');
        assert.equal(e.memory, 0, 'bot returns immediately when player goes out of sight');
        assert.equal(e.hearing, 0, 'bot relies strictly on sight');
        assert.ok(e.patrol.length > 0, 'has a patrol path');
        assert.equal(e.patrol[0], home);
        e.patrol.forEach((cell) => allPatrolCells.add(cell));
        ids.add(e.id);
      }
      assert.equal(ids.size, es.length, 'unique ids');
      assert.equal(canReachWithout(d.maze, startIdx, endIdx, allPatrolCells), true,
        'at least one safe passage exists from start to goal');
    }
  }
});

test('the first-level optimal-path guard gives the player a safe escape route', () => {
  const d = getMazeForLevel(1);
  const startIdx = cellIndex(d.maze, d.start.x, d.start.y);
  const endIdx = cellIndex(d.maze, d.end.x, d.end.y);
  const solutionPath = pathFromField(d.maze, bfsField(d.maze, endIdx), startIdx);
  const interiorSolution = new Set(solutionPath.slice(1, -1));
  const enemies = spawnEnemies({
    maze: d.maze,
    player: d.start,
    end: d.end,
    difficulty: DIFFICULTIES.medium,
    level: 1,
    seed: 1
  });
  const guard = enemies.find((enemy) => enemy.coverageGuard);
  assert.ok(guard);
  assert.ok(interiorSolution.has(guard.patrol[0]), 'guard spawns in between the optimal path');
  const allPatrolCells = new Set(enemies.flatMap((enemy) => enemy.patrol));
  assert.equal(canReachWithout(d.maze, startIdx, endIdx, allPatrolCells), true,
    'safe passage to escape exists around enemies');
});

test('enemy count grows with maze size up to 7 (Lv1: 3, Lv4: 5, Lv7+: 7)', async () => {
  const { enemyCountFor } = await import('../src/enemies/difficulty.js');
  for (const diff of Object.values(DIFFICULTIES)) {
    assert.equal(enemyCountFor(diff, 11, 1), 3, 'level 1 (11x11) has 3 enemies');
    assert.equal(enemyCountFor(diff, 17, 4), 5, 'level 4 (17x17) has 5 enemies');
    assert.equal(enemyCountFor(diff, 23, 7), 7, 'level 7 (23x23) has 7 enemies');
    let last = 0;
    for (const lv of LEVELS) {
      const n = enemyCountFor(diff, lv.size, lv.level);
      assert.ok(n >= last, 'non-decreasing');
      assert.ok(n <= 7, 'at most 7');
      last = n;
    }
    assert.equal(last, 7, diff.key + ' caps at 7');
  }
});

test('last enemy spawns at the first block when player is halfway and kills a stationary player', () => {
  const maze = corridorMaze(10);
  const run = createRun({ maze, start: { x: 0, y: 0 }, end: { x: 9, y: 0 }, level: 1, difficultyKey: 'medium', seed: 1 });
  run.enemies = []; // isolate the halfway chaser
  assert.equal(run.halfwayChaserSpawned, false);

  // Move 4 steps (remaining 5 > floor(9/2) = 4): not halfway yet
  for (let i = 0; i < 4; i++) movePlayer(run, 'right');
  assert.equal(run.enemies.length, 0);
  assert.equal(run.halfwayChaserSpawned, false);

  // 5th step reaches x=5 (remaining 4 <= 4): halfway chaser spawns at (0, 0)
  movePlayer(run, 'right');
  assert.equal(run.halfwayChaserSpawned, true);
  assert.equal(run.enemies.length, 1);
  assert.equal(run.enemies[0].x, 0);
  assert.equal(run.enemies[0].y, 0);
  assert.equal(run.enemies[0].mode, 'chase');

  // Player stays in the same spot -> chaser catches and captures the player
  let ticks = 0;
  while (run.status === 'playing' && ticks < 30) {
    enemyTick(run);
    ticks++;
  }
  assert.equal(run.status, 'captured');
  assert.equal(run.capture.enemyId, run.enemies[0].id);
});

test('run spawns total-1 initially and reaches full size-scaled count (Lv1: 3, Lv4: 5, Lv7: 7) at halfway', () => {
  const cases = [
    { level: 1, expectedTotal: 3 },
    { level: 4, expectedTotal: 5 },
    { level: 7, expectedTotal: 7 }
  ];
  for (const { level, expectedTotal } of cases) {
    const d = getMazeForLevel(level, { forceNewSeed: true });
    const run = createRun({ maze: d.maze, start: d.start, end: d.end, level, difficultyKey: 'medium', seed: level * 13 });
    assert.equal(run.enemies.length, expectedTotal - 1, `level ${level} starts with ${expectedTotal - 1} enemies`);

    const shortest = pathFromField(d.maze, run.ctx.distToGoal, cellIndex(d.maze, d.start.x, d.start.y));
    const halfwayIdx = Math.ceil((shortest.length - 1) / 2);
    // Freeze initial bots so we safely test walking halfway
    run.enemies = run.enemies.map((e) => ({ ...e, speed: 0, patrol: [cellIndex(d.maze, e.x, e.y)] }));
    for (let step = 1; step <= halfwayIdx; step++) {
      const prev = shortest[step - 1];
      const next = shortest[step];
      const dx = (next % d.maze.width) - (prev % d.maze.width);
      const dy = ((next / d.maze.width) | 0) - ((prev / d.maze.width) | 0);
      const dir = dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'bottom' : 'top';
      // Ensure no initial bot sits directly on the shortest step in this isolated count check
      run.enemies = run.enemies.filter((e) => cellIndex(d.maze, e.x, e.y) !== next);
      movePlayer(run, dir);
    }
    assert.equal(run.halfwayChaserSpawned, true, `level ${level} spawns last enemy at halfway`);
    const lastEnemy = run.enemies[run.enemies.length - 1];
    assert.equal(lastEnemy.x, d.start.x);
    assert.equal(lastEnemy.y, d.start.y);
    assert.equal(lastEnemy.omniscient, true);
    assert.equal(run.totalEnemyTarget, expectedTotal);
  }
});

test('a run can start without bots', () => {
  const data = getMazeForLevel(3, { forceNewSeed: true });
  const run = createRun({
    maze: data.maze,
    start: data.start,
    end: data.end,
    level: 3,
    difficultyKey: 'hard',
    botsEnabled: false,
    seed: 10
  });
  assert.deepEqual(run.enemies, []);
  assert.deepEqual(run.initialEnemies, []);
});

test('enemies only ever move through open passages, over long chases (largest level)', () => {
  const d = getMazeForLevel(10, { forceNewSeed: true });
  const run = createRun({ maze: d.maze, start: d.start, end: d.end, level: 10, difficultyKey: 'hard', seed: 3 });
  const adj = getAdjacency(d.maze);
  let enemies = run.enemies;
  let p = cellIndex(d.maze, 15, 15);
  for (let i = 0; i < 400; i++) {
    const next = advanceEnemies(d.maze, enemies, p, run.ctx);
    next.forEach((e, k) => {
      const a = cellIndex(d.maze, enemies[k].x, enemies[k].y);
      const b = cellIndex(d.maze, e.x, e.y);
      assert.ok(a === b || adj[a].includes(b), 'step must follow a passage (no walls, no diagonals)');
    });
    enemies = next;
    p = adj[p][i % adj[p].length]; // wandering player
  }
});

test('chaser closes in on a stationary player by exactly one cell per move', () => {
  const maze = corridorMaze(10);
  const run = createRun({ maze, start: { x: 0, y: 0 }, end: { x: 9, y: 0 }, level: 1, difficultyKey: 'easy', seed: 1 });
  let e = [createEnemy('E1', 8, 0, { strategy: 'chaser', speed: 1, omniscient: true }, '#f00', maze)];
  for (let k = 7; k >= 1; k--) {
    e = advanceEnemies(maze, e, 0, run.ctx);
    assert.equal(e[0].x, k);
  }
});

test('collision detection: enemy-into-player, player-into-enemy, swap, none', () => {
  const E = (x, y) => ({ id: 'E1', x, y });
  assert.equal(detectCollision({ playerFrom: { x: 1, y: 0 }, playerTo: { x: 1, y: 0 }, enemiesFrom: [E(2, 0)], enemiesTo: [E(1, 0)] }).kind, 'enemy-into-player');
  assert.equal(detectCollision({ playerFrom: { x: 0, y: 0 }, playerTo: { x: 1, y: 0 }, enemiesFrom: [E(1, 0)], enemiesTo: [E(1, 0)] }).kind, 'player-into-enemy');
  assert.equal(detectCollision({ playerFrom: { x: 1, y: 0 }, playerTo: { x: 2, y: 0 }, enemiesFrom: [E(2, 0)], enemiesTo: [E(1, 0)] }).kind, 'swap');
  assert.equal(detectCollision({ playerFrom: { x: 0, y: 0 }, playerTo: { x: 1, y: 0 }, enemiesFrom: [E(5, 0)], enemiesTo: [E(4, 0)] }), null);
});

test('game over: capture stops everything and late results cannot overwrite it', () => {
  const maze = corridorMaze(6);
  const run = createRun({ maze, start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, level: 1, difficultyKey: 'easy', seed: 1 });
  run.enemies = [createEnemy('E1', 1, 0, { strategy: 'chaser', speed: 1, patrol: [1, 2] }, '#f00', maze)];
  const version = run.planVersion;
  const r = movePlayer(run, 'right'); // walk into the enemy
  assert.equal(r.event, 'captured');
  assert.equal(run.status, 'captured');
  assert.equal(run.capture.kind, 'player-into-enemy');
  const snap = JSON.stringify([run.player, run.enemies, run.moves]);
  assert.equal(movePlayer(run, 'right').moved, false);
  assert.equal(enemyTick(run), null);
  assert.equal(advanceTime(run, 5000).ticked, false);
  assert.equal(applyAnalysis(run, version, { stale: true }), false, 'late async result is discarded');
  assert.equal(run.analysis, undefined);
  assert.equal(JSON.stringify([run.player, run.enemies, run.moves]), snap);
});

test('enemy stepping onto the player ends the game; pause freezes the clock', () => {
  const maze = corridorMaze(6);
  const run = createRun({ maze, start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, level: 1, difficultyKey: 'hard', seed: 1 });
  run.enemies = [createEnemy('E1', 1, 0, { strategy: 'chaser', speed: 1, patrol: [1, 2] }, '#f00', maze)]; // hears the player next to it
  run.enemyAccum = -1; pauseRun(run);
  assert.equal(advanceTime(run, 10000).ticked, false, 'paused: nothing advances');
  run.status = 'playing';
  assert.equal(enemyTick(run), 'captured');
  assert.equal(run.capture.kind, 'enemy-into-player');
});

test('reaching the destination completes the level', () => {
  const maze = corridorMaze(3);
  const run = createRun({ maze, start: { x: 0, y: 0 }, end: { x: 2, y: 0 }, level: 1, difficultyKey: 'easy', seed: 1 });
  run.enemies = [];
  movePlayer(run, 'right');
  assert.equal(movePlayer(run, 'right').event, 'completed');
  assert.equal(run.status, 'completed');
});


// ---------------------------------------------------------------- patrol / vision
import { stepEnemy, canSee, beamReaches } from '../src/enemies/enemyMovement.js';
import { createEnemy } from '../src/enemies/enemyManager.js';
import { mazeFromPassages } from './helpers.js';

const bot = (maze, route, extra = {}) => createEnemy('B', route[0] % maze.width, (route[0] / maze.width) | 0,
  { strategy: 'chaser', speed: 1, vision: 4, memory: 3, hearing: 0, patrol: route, ...extra }, '#f00', maze);

test('a bot with no player in view walks its fixed patrol route back and forth, never leaving it', () => {
  const maze = corridorMaze(12);
  const route = [8, 9, 10, 11];
  let b = bot(maze, route, { heading: 'right' });
  const ctx = { distToGoal: bfsField(maze, 11) };
  const visited = [];
  for (let i = 0; i < 40; i++) {
    b = stepEnemy(maze, b, 0, ctx); // player far away, out of vision
    visited.push(b.x);
    assert.ok(route.includes(b.x), 'stays on its route');
    assert.equal(b.mode, 'patrol');
  }
  assert.deepEqual(visited.slice(0, 7), [9, 10, 11, 10, 9, 8, 9], 'ping-pongs');
});

test('vision is limited: beam length, direction and walls all matter', () => {
  const maze = corridorMaze(12);
  const b = bot(maze, [5, 6], { heading: 'right' });
  assert.equal(canSee(maze, { ...b, x: 5 }, 9), true, 'player 4 cells ahead is seen');
  assert.equal(canSee(maze, { ...b, x: 5 }, 10), false, 'player 5 cells ahead is beyond vision');
  assert.equal(canSee(maze, { ...b, x: 5 }, 1), false, 'player behind the bot is not seen');
  const walled = mazeFromPassages(6, 1, [[0, 0, 1, 0], [1, 0, 2, 0], [3, 0, 4, 0], [4, 0, 5, 0]]); // wall between 2 and 3
  assert.equal(beamReaches(walled, 0, 'right', 5, 4), false, 'walls block the beam');
});

test('hearing: a player right next to a bot is noticed even from behind', () => {
  const maze = corridorMaze(12);
  const b = bot(maze, [5, 6], { heading: 'right', hearing: 2 });
  assert.equal(canSee(maze, { ...b, x: 5 }, 4), true);
  assert.equal(canSee(maze, { ...b, x: 5 }, 2), false);
});

test('patrol -> chase on sight -> search -> return -> patrol again', () => {
  const maze = corridorMaze(30);
  const ctx = { distToGoal: bfsField(maze, 29) };
  const route = [10, 11, 12, 13];
  let b = bot(maze, route, { heading: 'right', memory: 2 });
  // player appears 3 cells ahead of the bot
  b = stepEnemy(maze, b, 13, ctx);
  assert.equal(b.mode, 'chase');
  const chasingX = b.x;
  assert.ok(chasingX > 10, 'moves toward the player');
  // player vanishes far away: bot searches the last seen cell, then returns to patrol
  const modes = [];
  for (let i = 0; i < 40; i++) { b = stepEnemy(maze, b, 0, ctx); modes.push(b.mode); }
  assert.ok(modes.includes('search'));
  assert.ok(modes.includes('return'));
  assert.equal(modes[modes.length - 1], 'patrol', 'resumes patrolling');
  assert.ok(route.includes(b.x), 'back on its route');
});

test('player can outrun a bot: once out of sight and out of memory it gives up', () => {
  const maze = corridorMaze(40);
  const ctx = { distToGoal: bfsField(maze, 39) };
  let b = bot(maze, [10, 11, 12], { heading: 'right', memory: 3 });
  let player = 13;
  b = stepEnemy(maze, b, player, ctx);
  assert.equal(b.mode, 'chase');
  for (let i = 0; i < 30; i++) { player = Math.min(39, player + 2); b = stepEnemy(maze, b, player, ctx); }
  assert.notEqual(b.mode, 'chase');
});

test('spawned enemies follow 3-block sight, chase while seen, and immediately return when out of sight', () => {
  const maze = mazeFromPassages(8, 2, [
    [0, 0, 1, 0], [1, 0, 2, 0], [2, 0, 3, 0], [3, 0, 4, 0], [4, 0, 5, 0], [5, 0, 6, 0], [6, 0, 7, 0],
    [4, 0, 4, 1], [4, 1, 5, 1]
  ]);
  const ctx = { distToGoal: bfsField(maze, cellIndex(maze, 7, 0)) };
  let b = createEnemy('E1', 2, 0, {
    strategy: 'chaser', speed: 1, vision: DIFFICULTIES.medium.vision, memory: DIFFICULTIES.medium.memory, hearing: 0, patrol: [2, 1], heading: 'right'
  }, '#f00', maze);
  // 4 blocks away: out of 3-block sight
  assert.equal(canSee(maze, b, cellIndex(maze, 6, 0)), false, '4 blocks ahead is out of sight');
  // 3 blocks away: seen -> chase
  b = stepEnemy(maze, b, cellIndex(maze, 5, 0), ctx);
  assert.equal(b.mode, 'chase');
  assert.equal(b.x, 3);
  // player ducks around corner to (4, 1): out of sight -> immediately return to patrol
  b = stepEnemy(maze, b, cellIndex(maze, 4, 1), ctx);
  assert.equal(b.mode, 'return');
  while (b.mode === 'return') b = stepEnemy(maze, b, cellIndex(maze, 4, 1), ctx);
  assert.equal(b.mode, 'patrol');
  assert.ok(b.patrol.includes(cellIndex(maze, b.x, b.y)));
});

test('optimal-path guard and random bots leave at least one safe passage across 120 spawns', () => {
  const adjOK = (maze, a, b) => getAdjacency(maze)[a].includes(b);
  for (let i = 0; i < 120; i++) {
    const lv = 1 + (i % 10);
    const d = getMazeForLevel(lv, { forceNewSeed: true });
    const diff = Object.values(DIFFICULTIES)[i % 3];
    const es = spawnEnemies({ maze: d.maze, player: d.start, end: d.end, difficulty: diff, level: lv, seed: 1000 + i });
    assert.ok(es.length >= 3, 'at least three bots spawn (1 optimal + 2 random)');
    const pIdx = cellIndex(d.maze, d.start.x, d.start.y);
    const gIdx = cellIndex(d.maze, d.end.x, d.end.y);
    const interiorSolution = new Set(pathFromField(d.maze, bfsField(d.maze, gIdx), pIdx).slice(1, -1));
    const blocked = new Set();
    for (const e of es) {
      assert.equal(e.patrol[0], cellIndex(d.maze, e.x, e.y));
      assert.equal(e.hearing, 0);
      assert.equal(e.vision, 3);
      assert.equal(e.memory, 0);
      for (let k = 1; k < e.patrol.length; k++) assert.ok(adjOK(d.maze, e.patrol[k - 1], e.patrol[k]), 'route is a connected walk');
      for (const c of e.patrol) {
        assert.ok(c !== pIdx && c !== gIdx);
        assert.ok(!blocked.has(c), 'routes do not overlap');
        blocked.add(c);
        for (const dn of ['top', 'right', 'bottom', 'left']) {
          assert.ok(!beamReaches(d.maze, c, dn, diff.vision + 1, pIdx), 'patrols do not see the start');
        }
      }
    }
    const guards = es.filter((enemy) => enemy.coverageGuard);
    assert.equal(guards.length, 1, 'exactly one designated optimal-path guard');
    assert.ok(interiorSolution.has(guards[0].patrol[0]), 'guard spawns in between optimal path');
    assert.equal(canReachWithout(d.maze, pIdx, gIdx, blocked), true, 'at least one safe passage exists around all bots');
  }
});

test('coverage guards stay away from spawn and face away from the player', () => {
  const d = getMazeForLevel(3, { forceNewSeed: true });
  const run = createRun({ maze: d.maze, start: d.start, end: d.end, level: 3, difficultyKey: 'hard', seed: 5000 });
  const startIdx = cellIndex(d.maze, d.start.x, d.start.y);
  const field = bfsField(d.maze, startIdx);
  const guards = run.enemies.filter((enemy) => enemy.coverageGuard);
  assert.ok(guards.length > 0);
  assert.ok(guards.every((enemy) => field[cellIndex(d.maze, enemy.x, enemy.y)] >= 3));
  assert.ok(guards.every((enemy) => !canSee(d.maze, enemy, startIdx)), 'no guard immediately spots the player at spawn');
});
