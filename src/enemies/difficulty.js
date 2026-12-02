// Difficulty only changes enemy count / tempo / strategy — never the maze.
const KEY = 'mazeRunDifficulty';

export const ENEMY_COLORS = ['#ff4d5e', '#ff9a3d', '#ffd84a', '#b58cff', '#ff5fd2'];
export const MAX_ENEMIES = 5;

// vision = beam length (cells) straight ahead; memory = moves a bot keeps
// searching after losing sight of you. Hearing (2 cells) is the same everywhere.
// enemyCount = enemies on the first levels; one more is added every
// `levelStep` levels, never exceeding MAX_ENEMIES.
export const DIFFICULTIES = {
  easy: {
    key: 'easy', label: 'EASY', enemyCount: 2, levelStep: 3, tickMs: 700, graceMs: 2500, vision: 4, memory: 5,
    templates: [
      { strategy: 'chaser', speed: 0.8 },
      { strategy: 'chaser', speed: 0.8 },
      { strategy: 'ambusher', speed: 0.8, lookahead: 3 },
      { strategy: 'chaser', speed: 0.8 },
      { strategy: 'ambusher', speed: 0.8, lookahead: 4 }
    ]
  },
  medium: {
    key: 'medium', label: 'MEDIUM', enemyCount: 3, levelStep: 4, tickMs: 550, graceMs: 2000, vision: 5, memory: 7,
    templates: [
      { strategy: 'chaser', speed: 1 },
      { strategy: 'ambusher', speed: 0.85, lookahead: 3 },
      { strategy: 'chaser', speed: 0.85 },
      { strategy: 'ambusher', speed: 0.85, lookahead: 5 },
      { strategy: 'chaser', speed: 0.85 }
    ]
  },
  hard: {
    key: 'hard', label: 'HARD', enemyCount: 4, levelStep: 5, tickMs: 400, graceMs: 1500, vision: 6, memory: 9,
    templates: [
      { strategy: 'chaser', speed: 1 },
      { strategy: 'ambusher', speed: 1, lookahead: 4 },
      { strategy: 'ambusher', speed: 0.9, lookahead: 7 },
      { strategy: 'chaser', speed: 0.9 },
      { strategy: 'ambusher', speed: 0.95, lookahead: 5 }
    ]
  }
};

export function getDifficulty() {
  try {
    const v = localStorage.getItem(KEY);
    return DIFFICULTIES[v] ? v : 'medium';
  } catch { return 'medium'; }
}
export function saveDifficulty(key) {
  try { localStorage.setItem(KEY, key); } catch { /* ignore */ }
}

/** Enemy count grows with the level (max 5); the tiny first maze caps at 3. */
export function enemyCountFor(difficulty, mazeWidth, level = 1) {
  const grown = difficulty.enemyCount + Math.floor((level - 1) / difficulty.levelStep);
  return Math.min(MAX_ENEMIES, mazeWidth <= 11 ? Math.min(3, grown) : grown);
}
