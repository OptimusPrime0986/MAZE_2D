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
    vision: template.vision ?? 5, memory: template.memory ?? 6, hearing: template.hearing ?? 2,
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

function findGuardCut(adj, fromPlayer, startIdx, goalIdx, minimumDepth) {
  const nodeCount = adj.length * 2;
  const source = startIdx * 2 + 1;
  const sink = goalIdx * 2;
  const infiniteCapacity = adj.length + 1;
  const graph = Array.from({ length: nodeCount }, () => []);
  const addEdge = (from, to, capacity) => {
    const forward = { to, capacity, reverse: graph[to].length };
    const reverse = { to: from, capacity: 0, reverse: graph[from].length };
    graph[from].push(forward);
    graph[to].push(reverse);
  };

  for (let cell = 0; cell < adj.length; cell++) {
    const capacity = cell === startIdx || cell === goalIdx || fromPlayer[cell] < minimumDepth
      ? infiniteCapacity
      : 1;
    addEdge(cell * 2, cell * 2 + 1, capacity);
    for (const neighbor of adj[cell]) addEdge(cell * 2 + 1, neighbor * 2, infiniteCapacity);
  }

  let flow = 0;
  while (true) {
    const levels = new Int32Array(nodeCount).fill(-1);
    levels[source] = 0;
    const queue = [source];
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head];
      for (const edge of graph[current]) {
        if (edge.capacity > 0 && levels[edge.to] < 0) {
          levels[edge.to] = levels[current] + 1;
          queue.push(edge.to);
        }
      }
    }
    if (levels[sink] < 0) break;

    const nextEdge = new Int32Array(nodeCount);
    const sendFlow = (current, amount) => {
      if (current === sink) return amount;
      for (; nextEdge[current] < graph[current].length; nextEdge[current]++) {
        const edge = graph[current][nextEdge[current]];
        if (edge.capacity <= 0 || levels[edge.to] !== levels[current] + 1) continue;
        const sent = sendFlow(edge.to, Math.min(amount, edge.capacity));
        if (sent > 0) {
          edge.capacity -= sent;
          graph[edge.to][edge.reverse].capacity += sent;
          return sent;
        }
      }
      return 0;
    };

    let sent;
    while ((sent = sendFlow(source, infiniteCapacity)) > 0) flow += sent;
  }

  if (flow >= infiniteCapacity) return [];
  const reachable = new Uint8Array(nodeCount);
  const stack = [source];
  reachable[source] = 1;
  while (stack.length) {
    const current = stack.pop();
    for (const edge of graph[current]) {
      if (edge.capacity > 0 && !reachable[edge.to]) {
        reachable[edge.to] = 1;
        stack.push(edge.to);
      }
    }
  }
  const cut = [];
  for (let cell = 0; cell < adj.length; cell++) {
    if (reachable[cell * 2] && !reachable[cell * 2 + 1]) cut.push(cell);
  }
  return cut;
}

/**
 * Places patrols on a vertex cut shared by all start-to-goal paths.
 * Remaining bots use separated patrols that preserve the existing visibility
 * and connectivity fairness rules.
 */
export function spawnEnemies({ maze, player, end, difficulty, level = 1, seed = randomSeed() }) {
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
  const branchSeparator = solutionPath.find((cell) =>
    fromPlayer[cell] >= minimumGuardDepth
    && cell !== pIdx
    && cell !== eIdx
    && adj[cell].some((neighbor) =>
      !solutionPathSet.has(neighbor) && fromPlayer[neighbor] >= minimumGuardDepth
    )
    && !connectedWithout(adj, pIdx, eIdx, new Set([cell]))
  );
  const coverageCells = branchSeparator === undefined
    ? findGuardCut(adj, fromPlayer, pIdx, eIdx, minimumGuardDepth)
    : [branchSeparator];
  if (!coverageCells.length) throw new Error('Cannot place bots: no guard positions cover every route away from spawn.');
  const coverageSet = new Set(coverageCells);
  const count = Math.max(enemyCountFor(difficulty, maze.width, level), coverageCells.length);
  const vision = difficulty.vision;
  const routeLen = Math.max(5, Math.min(12, Math.round(maze.width * 0.5)));

  const used = new Set();
  const additionalUsed = new Set();
  const homes = [];
  const routes = coverageCells.map((cell) => {
    const route = [cell];
    while (route.length < 4) {
      const current = route[route.length - 1];
      const next = adj[current]
        .filter((candidate) =>
          !solutionPathSet.has(candidate) && !coverageSet.has(candidate) && fromPlayer[candidate] >= minimumGuardDepth
          && candidate !== eIdx && !used.has(candidate) && !route.includes(candidate)
        )
        .sort((a, b) => fromPlayer[b] - fromPlayer[a] || toGoal[a] - toGoal[b])[0];
      if (next === undefined) break;
      route.push(next);
    }
    if (route.length === 1) {
      while (route.length < 4) {
        const current = route[route.length - 1];
        const next = adj[current]
          .filter((candidate) =>
            !coverageSet.has(candidate) && fromPlayer[candidate] >= minimumGuardDepth
            && candidate !== eIdx && !used.has(candidate) && !route.includes(candidate)
          )
          .sort((a, b) => toGoal[a] - toGoal[b] || fromPlayer[b] - fromPlayer[a])[0];
        if (next === undefined) break;
        route.push(next);
      }
    }
    route.forEach((c) => used.add(c));
    homes.push(route[0]);
    return route;
  });

  const seesStart = (cell) => DIR_NAMES.some((d) => beamReaches(maze, cell, d, vision + 1, pIdx));
  const cellOk = (c, minDist) => c !== pIdx && c !== eIdx && fromPlayer[c] >= minDist && toGoal[c] >= 2 && !used.has(c) && !seesStart(c);
  const homeFar = (c) => homes.every((h) =>
    Math.abs(cellX(maze, h) - cellX(maze, c)) + Math.abs(cellY(maze, h) - cellY(maze, c)) >= 4);

  const startMin = Math.max(6, Math.round(maze.width * 0.6));
  for (let b = coverageCells.length; b < count; b++) {
    let route = null;
    for (let attempt = 0; attempt < 500 && !route; attempt++) {
      const minDist = Math.max(3, startMin - Math.floor(attempt / 80));
      const len = attempt < 300 ? routeLen : Math.max(3, Math.floor(routeLen / 2));
      const home = Math.floor(rng() * n);
      if (!cellOk(home, minDist) || !homeFar(home)) continue;
      const walk = randomWalk(adj, home, len, rng, used);
      if (walk.length < Math.min(3, len)) continue;
      if (!walk.every((c) => cellOk(c, 3))) continue;
      const blocked = new Set([...additionalUsed, ...walk]);
      if (!connectedWithout(adj, pIdx, eIdx, blocked)) continue;
      route = walk;
    }
    if (!route) {
      for (let attempt = 0; attempt < 500 && !route; attempt++) {
        const c = Math.floor(rng() * n);
        if (cellOk(c, 3) && connectedWithout(adj, pIdx, eIdx, new Set([...additionalUsed, c]))) route = [c];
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
    const isCoverageGuard = i < coverageCells.length;
    // Keep guards from reacting to the player before they can leave the start.
    const t = {
      ...difficulty.templates[i],
      vision,
      memory: difficulty.memory,
      hearing: isCoverageGuard ? 0 : undefined,
      coverageGuard: isCoverageGuard,
      patrol: route
    };
    return createEnemy(`E${i + 1}`, cellX(maze, route[0]), cellY(maze, route[0]), t, ENEMY_COLORS[i], maze);
  });
}
