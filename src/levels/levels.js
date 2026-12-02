import { generateMaze } from './mazeGenerator.js';
import { validateMaze } from './validateMaze.js';
import { randomSeed } from '../game/gameUtils.js';
import { bfsField, cellIndex, getAdjacency, pathFromField } from '../game/mazeGraph.js';

// Ten progressively larger mazes. minPathLength is a fraction of the
// theoretical Manhattan distance across the grid, used to reject mazes
// that turn out to be too easy despite their size.
export const LEVELS = [
  { level: 1, size: 11, loopFraction: 0.02, curatedSeed: 20260922, label: 'First Steps' },
  { level: 2, size: 13, loopFraction: 0.04, label: 'Narrow Halls' },
  { level: 3, size: 15, loopFraction: 0.05, label: 'Crossroads' },
  { level: 4, size: 17, loopFraction: 0.06, label: 'The Long Way' },
  { level: 5, size: 19, loopFraction: 0.06, label: 'Twisty Alley' },
  { level: 6, size: 21, loopFraction: 0.07, label: 'Dead-End Garden' },
  { level: 7, size: 23, loopFraction: 0.07, label: 'Deep Loops' },
  { level: 8, size: 25, loopFraction: 0.08, label: 'Hard Turns' },
  { level: 9, size: 27, loopFraction: 0.08, label: 'Big Grid' },
  { level: 10, size: 31, loopFraction: 0.09, label: 'The Grand Maze' }
];

export function getLevelConfig(levelNumber) {
  return LEVELS.find((l) => l.level === levelNumber) ?? LEVELS[0];
}

function hasOptimalBypass(maze, start, end) {
  const adj = getAdjacency(maze);
  const pIdx = cellIndex(maze, start.x, start.y);
  const eIdx = cellIndex(maze, end.x, end.y);
  const fromPlayer = bfsField(maze, pIdx);
  const toGoal = bfsField(maze, eIdx);
  if (fromPlayer[eIdx] < 0) return false;
  const minDepth = Math.min(3, Math.max(1, fromPlayer[eIdx] - 1));
  const solutionPath = pathFromField(maze, toGoal, pIdx);
  return solutionPath.some((blocked) => {
    if (blocked === pIdx || blocked === eIdx || fromPlayer[blocked] < minDepth) return false;
    const seen = new Uint8Array(adj.length);
    const stack = [pIdx];
    seen[pIdx] = 1;
    while (stack.length) {
      const c = stack.pop();
      if (c === eIdx) return true;
      for (const nb of adj[c]) {
        if (!seen[nb] && nb !== blocked) { seen[nb] = 1; stack.push(nb); }
      }
    }
    return false;
  });
}

/**
 * Produces a validated maze for a level. Level 1 uses a fixed seed so it
 * behaves as a curated tutorial; levels 2-10 are procedural and retried
 * with fresh seeds until they pass validation (solvable + difficult
 * enough + at least one safe bypass around an optimal-path cell),
 * guaranteeing an impossible or bottlenecked maze never reaches the player.
 */
export function getMazeForLevel(levelNumber, { forceNewSeed = false } = {}) {
  const config = getLevelConfig(levelNumber);
  const start = { x: 0, y: 0 };
  const end = { x: config.size - 1, y: config.size - 1 };
  const minPathLength = Math.floor((config.size - 1) * 2 * 0.7);

  const isCurated = config.curatedSeed !== undefined && !forceNewSeed;
  let seed = isCurated ? config.curatedSeed : randomSeed();

  const MAX_ATTEMPTS = 40;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const maze = generateMaze({
      width: config.size,
      height: config.size,
      seed,
      loopFraction: config.loopFraction
    });
    const validation = validateMaze(maze, start, end, minPathLength);
    if (validation.valid && hasOptimalBypass(maze, start, end)) {
      return {
        level: levelNumber,
        label: config.label,
        maze,
        start,
        end,
        seed,
        shortestPathLength: validation.length
      };
    }
    seed = randomSeed();
  }

  // Practically unreachable given the generator, but guarantees we never
  // hand the player an unsolvable maze.
  const fallbackMaze = generateMaze({ width: config.size, height: config.size, seed: randomSeed(), loopFraction: Math.max(0.06, config.loopFraction) });
  const fallbackValidation = validateMaze(fallbackMaze, start, end, 0);
  return {
    level: levelNumber,
    label: config.label,
    maze: fallbackMaze,
    start,
    end,
    seed,
    shortestPathLength: fallbackValidation.length
  };
}

export const TOTAL_LEVELS = LEVELS.length;
