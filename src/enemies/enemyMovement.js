import { DIRS, canMove } from '../game/gameUtils.js';
import { getAdjacency, cellIndex, cellX, cellY, directionBetween, cellsWithin } from '../game/mazeGraph.js';

// Deterministic bot AI, shared by the live game and the predictor.
//
//  patrol  walk a FIXED route back and forth (ping-pong)
//  chase   the player is in vision: pursue (chaser = player, ambusher = ahead of the player)
//  search  player lost: go to the last place they were seen, for `memory` moves
//  return  give up and walk back to the patrol route, then resume patrolling
//
// Vision is limited: a straight beam of `vision` cells along the direction the
// bot is facing (blocked by walls), plus "hearing" of `hearing` cells of path
// distance in every direction. Outrun a bot, break its line of sight, and it
// loses you.

const DIR_BY_NAME = Object.fromEntries(DIRS.map((d) => [d.name, d]));
const CLOCKWISE = ['top', 'right', 'bottom', 'left'];

let scratch = { n: 0, stamp: new Int32Array(0), dist: new Int16Array(0), queue: new Int32Array(0), cur: 0 };
function ensureScratch(n) {
  if (scratch.n !== n) scratch = { n, stamp: new Int32Array(n), dist: new Int16Array(n), queue: new Int32Array(n), cur: 0 };
}

/** Next cell on a shortest route from `from` to `target` (BFS from the target). */
export function stepToward(maze, from, target) {
  if (from === target) return from;
  const n = maze.width * maze.height;
  ensureScratch(n);
  const s = scratch;
  const adj = getAdjacency(maze);
  const stamp = ++s.cur;
  let head = 0;
  let tail = 0;
  s.stamp[target] = stamp;
  s.dist[target] = 0;
  s.queue[tail++] = target;
  let found = false;
  while (head < tail && !found) {
    const c = s.queue[head++];
    for (const nb of adj[c]) {
      if (s.stamp[nb] === stamp) continue;
      s.stamp[nb] = stamp;
      s.dist[nb] = s.dist[c] + 1;
      s.queue[tail++] = nb;
      if (nb === from) { found = true; break; }
    }
  }
  if (!found) return from;
  const d = s.dist[from];
  for (const nb of adj[from]) {
    if (s.stamp[nb] === stamp && s.dist[nb] === d - 1) return nb;
  }
  return from;
}

/** How many open cells a beam from `fromIdx` along `dirName` covers (max `range`). */
export function rayLength(maze, fromIdx, dirName, range) {
  const dir = DIR_BY_NAME[dirName];
  if (!dir) return 0;
  let x = cellX(maze, fromIdx);
  let y = cellY(maze, fromIdx);
  let n = 0;
  while (n < range && canMove(maze, x, y, dir)) {
    x += dir.dx;
    y += dir.dy;
    n++;
  }
  return n;
}

/** True if a straight beam from `fromIdx` along `dirName` reaches `targetIdx` within `range`. */
export function beamReaches(maze, fromIdx, dirName, range, targetIdx) {
  const dir = DIR_BY_NAME[dirName];
  if (!dir) return false;
  let x = cellX(maze, fromIdx);
  let y = cellY(maze, fromIdx);
  for (let n = 0; n < range && canMove(maze, x, y, dir); n++) {
    x += dir.dx;
    y += dir.dy;
    if (y * maze.width + x === targetIdx) return true;
  }
  return false;
}

/** Does this bot notice the player right now? */
export function canSee(maze, enemy, playerIdx) {
  if (enemy.omniscient) return true;
  const eIdx = cellIndex(maze, enemy.x, enemy.y);
  if (eIdx === playerIdx) return true;
  if (enemy.heading && beamReaches(maze, eIdx, enemy.heading, enemy.vision, playerIdx)) return true;
  return enemy.hearing > 0 && cellsWithin(maze, eIdx, enemy.hearing).has(playerIdx);
}

/** Everything about a bot that influences its future (used to key search states). */
export function enemyStateKey(maze, e) {
  return `${cellIndex(maze, e.x, e.y)}:${Math.round(e.acc * 100)}:${e.pi}:${e.pdir}:${e.mode}:${e.alert}:${e.lastSeen}:${e.heading}`;
}

/** Cell the bot heads for while chasing. Chasers aim at the player; ambushers
 *  aim `lookahead` cells ahead of the player along their route to the goal. */
export function chooseTarget(maze, enemy, playerIdx, ctx) {
  const eIdx = cellIndex(maze, enemy.x, enemy.y);
  if (enemy.strategy === 'ambusher' && ctx && ctx.distToGoal) {
    const adj = getAdjacency(maze);
    let cur = playerIdx;
    for (let i = 0; i < enemy.lookahead && ctx.distToGoal[cur] > 0; i++) {
      for (const nb of adj[cur]) {
        if (ctx.distToGoal[nb] === ctx.distToGoal[cur] - 1) { cur = nb; break; }
      }
    }
    if (cur !== eIdx) return cur;
  }
  return playerIdx;
}

function nextSentinelHeading(maze, enemy) {
  const eIdx = cellIndex(maze, enemy.x, enemy.y);
  const start = Math.max(0, CLOCKWISE.indexOf(enemy.heading));
  for (let k = 1; k <= 4; k++) {
    const name = CLOCKWISE[(start + k) % 4];
    if (rayLength(maze, eIdx, name, 1) > 0) return name;
  }
  return enemy.heading;
}

/** One bot tick (pure — returns a new object). */
export function stepEnemy(maze, enemy, playerIdx, ctx) {
  const eIdx = cellIndex(maze, enemy.x, enemy.y);
  let acc = enemy.acc + enemy.speed;

  // Perception runs every tick, so a bot reacts the moment it notices you.
  const sees = canSee(maze, enemy, playerIdx);
  let { mode, alert, lastSeen, pi, pdir, heading } = enemy;
  if (sees) {
    mode = 'chase'; alert = enemy.memory; lastSeen = playerIdx;
  } else if (mode === 'chase' || mode === 'search') {
    if (alert > 0) { alert--; mode = 'search'; } else mode = 'return';
  }
  const route = enemy.patrol;
  if (mode === 'return' && eIdx === route[pi]) mode = 'patrol';

  let next = eIdx;
  let targetIdx = eIdx;
  if (mode === 'chase') targetIdx = chooseTarget(maze, enemy, playerIdx, ctx);
  else if (mode === 'search') targetIdx = lastSeen;
  else if (mode === 'return') targetIdx = route[pi];

  const traversed = [];
  let segmentStart = next;
  while (acc >= 1 - 1e-9) {
    let candidate = next;
    if (mode === 'patrol') {
      if (route.length > 1) {
        let ni = pi + pdir;
        if (ni < 0 || ni >= route.length) { pdir = -pdir; ni = pi + pdir; }
        pi = ni;
        candidate = route[ni];
      } else {
        heading = nextSentinelHeading(maze, enemy); // lone sentinel scans around
        acc %= 1;
        break;
      }
    } else {
      candidate = stepToward(maze, next, targetIdx);
    }
    if (candidate === next) {
      acc %= 1;
      break;
    }
    acc -= 1;
    segmentStart = next;
    next = candidate;
    traversed.push({ idx: next, x: cellX(maze, next), y: cellY(maze, next) });
  }
  const moved = traversed.length > 0;
  if (moved) heading = directionBetween(maze, segmentStart, next);

  return {
    ...enemy,
    prevX: enemy.x, prevY: enemy.y,
    x: cellX(maze, next), y: cellY(maze, next),
    acc,
    targetX: cellX(maze, targetIdx), targetY: cellY(maze, targetIdx),
    heading, mode, alert, lastSeen, pi, pdir,
    moved, traversed,
    state: mode === 'patrol' ? 'patrolling' : mode === 'chase' ? 'chasing' : mode === 'search' ? 'searching' : 'returning'
  };
}

export function advanceEnemies(maze, enemies, playerIdx, ctx) {
  return enemies.map((e) => stepEnemy(maze, e, playerIdx, ctx));
}
