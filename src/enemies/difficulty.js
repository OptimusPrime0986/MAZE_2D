// Difficulty only changes enemy count / tempo / strategy — never the maze.
const KEY = 'mazeRunDifficulty';

export const ENEMY_COLORS = ['#ff4d5e', '#ff9a3d', '#ffd84a', '#b58cff', '#ff5fd2', '#4de3ff', '#7dff6b'];
export const MAX_ENEMIES = 7;
export const CHASER_SPEED_MULTIPLIER = 1.5;

export function chaserDelayForLevel(level) {
  if (level <= 3) return 15_000;
  if (level <= 6) return 30_000;
  if (level <= 9) return 40_000;
  return 45_000;
}

// vision = beam length (cells) straight ahead; memory = moves a bot keeps
// searching after losing sight of you (0 = return immediately when out of sight).
// enemyCount = enemies on the first level; scales with maze size up to MAX_ENEMIES (7).
export const DIFFICULTIES = {
  easy: {
    key: 'easy', label: 'EASY', enemyCount: 3, levelStep: 3, tickMs: 700, graceMs: 2500, vision: 3, memory: 0,
    templates: [
      { strategy: 'chaser', speed: 0.8 },
      { strategy: 'chaser', speed: 0.8 },
      { strategy: 'ambusher', speed: 0.8, lookahead: 3 },
      { strategy: 'chaser', speed: 0.8 },
      { strategy: 'ambusher', speed: 0.8, lookahead: 4 },
      { strategy: 'chaser', speed: 0.8 },
      { strategy: 'chaser', speed: 0.8 }
    ]
  },
  medium: {
    key: 'medium', label: 'MEDIUM', enemyCount: 3, levelStep: 3, tickMs: 550, graceMs: 2000, vision: 3, memory: 0,
    templates: [
      { strategy: 'chaser', speed: 1 },
      { strategy: 'ambusher', speed: 0.85, lookahead: 3 },
      { strategy: 'chaser', speed: 0.85 },
      { strategy: 'ambusher', speed: 0.85, lookahead: 5 },
      { strategy: 'chaser', speed: 0.85 },
      { strategy: 'ambusher', speed: 0.85, lookahead: 4 },
      { strategy: 'chaser', speed: 1 }
    ]
  },
  hard: {
    key: 'hard', label: 'HARD', enemyCount: 3, levelStep: 3, tickMs: 400, graceMs: 1500, vision: 3, memory: 0,
    templates: [
      { strategy: 'chaser', speed: 1 },
      { strategy: 'ambusher', speed: 1, lookahead: 4 },
      { strategy: 'ambusher', speed: 0.9, lookahead: 7 },
      { strategy: 'chaser', speed: 0.9 },
      { strategy: 'ambusher', speed: 0.95, lookahead: 5 },
      { strategy: 'chaser', speed: 0.95 },
      { strategy: 'chaser', speed: 1 }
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

/** Enemy count scales with maze size (Lv 1: 3, Lv 4: 5, Lv 7+: 7; max 7). */
export function enemyCountFor(difficulty, mazeWidth, level = 1) {
  const width = mazeWidth ?? (11 + Math.max(0, level - 1) * 2);
  const grown = 3 + Math.floor(Math.max(0, width - 11) / 3);
  return Math.min(MAX_ENEMIES, grown);
}
