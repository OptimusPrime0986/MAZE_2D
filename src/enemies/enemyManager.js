import { mulberry32, randomSeed } from '../game/gameUtils.js';
import { bfsField, cellIndex, cellX, cellY, directionBetween, getAdjacency, pathFromField } from '../game/mazeGraph.js';
import { ENEMY_COLORS, enemyCountFor } from './difficulty.js';
import { beamReaches, rayLength } from './enemyMovement.js';

const DIR_NAMES = ['top', 'right', 'bottom', 'left'];

/**
 * A rogue bot. `patrol` is its fixed route (cell indices, consecutive cells are
 * adjacent); it walks it back and forth until it notices the player.
 */
export function createEnemy(id, x, y, template, color, maze) {
  const idx = maze ? cellIndex(maze, x, y) : 0;
  const patrol = template.patrol && template.patrol.length ? template.patrol : [idx];
  let heading = template.heading ?? null;
  if (!heading && maze) {
    if (patrol.length > 1) heading = directionBetween(maze, patrol[0], patrol[1]);
    else heading = DIR_NAMES.find((d) => rayLength(maze, idx, d, 1) > 0) ?? 'top';
  }
  return {
    id, x, y, prevX: x, prevY: y,
    speed: template.speed, acc: 0,
    strategy: template.strategy, lookahead: template.lookahead ?? 0,
    targetX: x, targetY: y, heading: heading ?? 'top',
    state: 'patrolling', moved: false, color,
    coverageGuard: !!template.coverageGuard,
    // patrol + perception
    patrol, pi: 0, pdir: 1, mode: 'patrol', alert: 0, lastSeen: -1,
    vision: template.vision ?? 3, memory: template.memory ?? 0, hearing: template.hearing ?? 2,
    omniscient: !!template.omniscient
  };
}

function randomWalk(adj, start, len, rng, blocked) {
  const path = [start];
  const seen = new Set(path);
  while (path.length < len) {
    const opts = adj[path[path.length - 1]].filter((c) => !seen.has(c) && !blocked.has(c));
    if (!opts.length) break;
    const c = opts[Math.floor(rng() * opts.length)];
    path.push(c);
    seen.add(c);
  }
  return path;
}

function connectedWithout(adj, startIdx, goalIdx, blocked) {
  if (blocked.has(startIdx) || blocked.has(goalIdx)) return false;
  const seen = new Uint8Array(adj.length);
  const stack = [startIdx];
  seen[startIdx] = 1;
  while (stack.length) {
    const c = stack.pop();
    if (c === goalIdx) return true;
    for (const nb of adj[c]) {
      if (!seen[nb] && !blocked.has(nb)) { seen[nb] = 1; stack.push(nb); }
    }
  }
  return false;
}

/**
 * Creates the final pursuer that spawns at the start block once the player
 * reaches halfway to the goal and relentlessly chases the player so stalling
 * in one place gets caught.
 */
export function createHalfwayChaser({ maze, start, difficulty, id, colorIndex }) {
  const startIdx = cellIndex(maze, start.x, start.y);
  const idx = colorIndex ?? 0;
  const template = difficulty.templates[idx % difficulty.templates.length];
  const chaser = createEnemy(
    id,
    start.x,
    start.y,
    {
      ...template,
      strategy: 'chaser',
      speed: template.speed ?? 1,
      vision: difficulty.vision ?? 3,
      memory: 0,
      hearing: 0,
      omniscient: true,
      patrol: [startIdx]
    },
    ENEMY_COLORS[idx % ENEMY_COLORS.length],
    maze
  );
  chaser.mode = 'chase';
  chaser.state = 'chasing';
  return chaser;
}

/**
 * Spawns one bot in between the optimal start-to-goal path (with an escape
 * opportunity and without sealing all paths) plus additional bots in random
 * map locations, ensuring at least one safe escape passage remains unobstructed
 * whenever the maze has a bypass.
 */
export function spawnEnemies({ maze, player, end, difficulty, level = 1, seed = randomSeed(), count: countOverride }) {
  const rng = mulberry32(seed);
  const adj = getAdjacency(maze);
  const n = maze.width * maze.height;
  const pIdx = cellIndex(maze, player.x, player.y);
  const eIdx = cellIndex(maze, end.x, end.y);
  const fromPlayer = bfsField(maze, pIdx);
  const toGoal = bfsField(maze, eIdx);
  if (fromPlayer[eIdx] < 0) throw new Error('Cannot place bots: maze goal is unreachable from the player.');

  const minimumGuardDepth = Math.min(3, Math.max(1, fromPlayer[eIdx] - 1));
  const solutionPath = pathFromField(maze, toGoal, pIdx);
  const solutionPathSet = new Set(solutionPath);
  const vision = difficulty.vision ?? 3;
  const seesStart = (cell) => DIR_NAMES.some((d) => beamReaches(maze, cell, d, vision + 1, pIdx));

  const interiorSolution = solutionPath.filter(
    (cell) => cell !== pIdx && cell !== eIdx && fromPlayer[cell] >= minimumGuardDepth
  );
  if (!interiorSolution.length) {
    throw new Error('Cannot place bots: optimal path has no interior cell for placement.');
  }

  const hasSideDetour = (cell, requireBypass) => adj[cell].some((nb) =>
    !solutionPathSet.has(nb)
    && nb !== pIdx
    && nb !== eIdx
    && fromPlayer[nb] >= minimumGuardDepth
    && !seesStart(nb)
    && (!requireBypass || connectedWithout(adj, pIdx, eIdx, new Set([cell, nb])))
  );

  const pickCandidate = (list) => list[Math.floor(rng() * list.length)];
  const tier1 = interiorSolution.filter((c) => toGoal[c] >= 2 && connectedWithout(adj, pIdx, eIdx, new Set([c])) && !seesStart(c));
  const tier1Detour = tier1.filter((c) => hasSideDetour(c, true));
  const tier2 = interiorSolution.filter((c) => connectedWithout(adj, pIdx, eIdx, new Set([c])) && !seesStart(c));
  const tier3 = interiorSolution.filter((c) => connectedWithout(adj, pIdx, eIdx, new Set([c])));
  const tier4Detour = interiorSolution.filter((c) => hasSideDetour(c, false));

  const guardCell = tier1Detour.length ? pickCandidate(tier1Detour)
    : tier1.length ? pickCandidate(tier1)
    : tier2.length ? pickCandidate(tier2)
    : tier3.length ? pickCandidate(tier3)
    : tier4Detour.length ? pickCandidate(tier4Detour)
    : interiorSolution[Math.floor(interiorSolution.length / 2)];

  const hasBypass = connectedWithout(adj, pIdx, eIdx, new Set([guardCell]));
  const avoidStartSight = !seesStart(guardCell);
  const guardRoute = [guardCell];
  const extendGuardRoute = (allowSolutionCells) => {
    while (guardRoute.length < 4) {
      const current = guardRoute[guardRoute.length - 1];
      const next = adj[current]
        .filter((candidate) =>
          (allowSolutionCells || !solutionPathSet.has(candidate))
          && candidate !== pIdx
          && candidate !== eIdx
          && fromPlayer[candidate] >= minimumGuardDepth
          && !guardRoute.includes(candidate)
          && (!avoidStartSight || !seesStart(candidate))
          && (!hasBypass || connectedWithout(adj, pIdx, eIdx, new Set([...guardRoute, candidate])))
        )
        .sort((a, b) => fromPlayer[b] - fromPlayer[a] || toGoal[a] - toGoal[b])[0];
      if (next === undefined) break;
      guardRoute.push(next);
    }
  };
  extendGuardRoute(false);
  if (guardRoute.length === 1) extendGuardRoute(true);

  let guardHeading = guardRoute.length > 1 ? directionBetween(maze, guardRoute[0], guardRoute[1]) : null;
  if (!guardHeading || beamReaches(maze, guardRoute[0], guardHeading, vision + 1, pIdx)) {
    guardHeading = DIR_NAMES.find((d) => rayLength(maze, guardRoute[0], d, 1) > 0 && !beamReaches(maze, guardRoute[0], d, vision + 1, pIdx))
      ?? DIR_NAMES.find((d) => rayLength(maze, guardRoute[0], d, 1) > 0)
      ?? 'top';
  }

  const count = countOverride ?? Math.max(3, enemyCountFor(difficulty, maze.width, level));
  const routeLen = Math.max(5, Math.min(12, Math.round(maze.width * 0.5)));
  const used = new Set(guardRoute);
  const additionalUsed = new Set();
  const homes = [guardRoute[0]];
  const routes = [guardRoute];

  const preserveFullPassage = connectedWithout(adj, pIdx, eIdx, used);
  const cellOk = (c, minDist, minGoal = 2) =>
    c !== pIdx && c !== eIdx && fromPlayer[c] >= minDist && toGoal[c] >= minGoal && !used.has(c) && !seesStart(c);
  const homeFar = (c, minSep = 4) => homes.every((h) =>
    Math.abs(cellX(maze, h) - cellX(maze, c)) + Math.abs(cellY(maze, h) - cellY(maze, c)) >= minSep);

  const startMin = Math.max(6, Math.round(maze.width * 0.6));
  for (let b = 1; b < count; b++) {
    let route = null;
    for (let attempt = 0; attempt < 500 && !route; attempt++) {
      const minDist = Math.max(3, startMin - Math.floor(attempt / 80));
      const minGoal = attempt < 350 ? 2 : 1;
      const minSep = attempt < 350 ? 4 : 2;
      const len = attempt < 300 ? routeLen : Math.max(3, Math.floor(routeLen / 2));
      const home = Math.floor(rng() * n);
      if (!cellOk(home, minDist, minGoal) || !homeFar(home, minSep)) continue;
      const walk = randomWalk(adj, home, len, rng, used);
      if (walk.length < Math.min(3, len)) continue;
      if (!walk.every((c) => cellOk(c, 3, minGoal))) continue;
      const blocked = preserveFullPassage
        ? new Set([...used, ...walk])
        : new Set([...additionalUsed, ...walk]);
      if (!connectedWithout(adj, pIdx, eIdx, blocked)) continue;
      route = walk;
    }
    if (!route) {
      for (let attempt = 0; attempt < 500 && !route; attempt++) {
        const c = Math.floor(rng() * n);
        const blocked = preserveFullPassage
          ? new Set([...used, c])
          : new Set([...additionalUsed, c]);
        if (cellOk(c, 3, 1) && connectedWithout(adj, pIdx, eIdx, blocked)) route = [c];
      }
    }
    if (!route) break;
    route.forEach((c) => {
      used.add(c);
      additionalUsed.add(c);
    });
    homes.push(route[0]);
    routes.push(route);
  }

  return routes.map((route, i) => {
    const isOptimalGuard = i === 0;
    const t = {
      ...difficulty.templates[i % difficulty.templates.length],
      vision,
      memory: difficulty.memory ?? 0,
      hearing: 0,
      coverageGuard: isOptimalGuard,
      heading: isOptimalGuard ? guardHeading : undefined,
      patrol: route
    };
    return createEnemy(
      `E${i + 1}`,
      cellX(maze, route[0]),
      cellY(maze, route[0]),
      t,
      ENEMY_COLORS[i % ENEMY_COLORS.length],
      maze
    );
  });
}
