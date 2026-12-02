import { generateMaze } from './mazeGenerator.js';
import { validateMaze } from './validateMaze.js';
import { randomSeed } from '../game/gameUtils.js';

// Ten progressively larger mazes. minPathLength is a fraction of the
// theoretical Manhattan distance across the grid, used to reject mazes
// that turn out to be too easy despite their size.
export const LEVELS = [
  { level: 1, size: 11, loopFraction: 0.02, curatedSeed: 20260916, label: 'First Steps' },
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

/**
 * Produces a validated maze for a level. Level 1 uses a fixed seed so it
 * behaves as a curated tutorial; levels 2-10 are procedural and retried
 * with fresh seeds until they pass validation (solvable + difficult
 * enough), guaranteeing an impossible maze never reaches the player.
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
    if (validation.valid) {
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
  const fallbackMaze = generateMaze({ width: config.size, height: config.size, seed: randomSeed(), loopFraction: 0 });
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
