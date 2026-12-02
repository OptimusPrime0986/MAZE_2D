import { DIRS, canMove, cellKey } from '../game/gameUtils.js';

/**
 * BFS from start to end over the actual wall structure of the maze.
 * Returns solvability plus the true shortest-path length in moves,
 * used both for validation and as a difficulty gate.
 */
export function bfsShortestPath(maze, start, end) {
  const queue = [start];
  const visited = new Set([cellKey(start.x, start.y)]);
  const prev = new Map();

  while (queue.length > 0) {
    const current = queue.shift();
    if (current.x === end.x && current.y === end.y) {
      const path = [];
      let node = current;
      while (node) {
        path.unshift(node);
        node = prev.get(cellKey(node.x, node.y));
      }
      return { solvable: true, length: path.length - 1, path };
    }

    for (const dir of DIRS) {
      if (!canMove(maze, current.x, current.y, dir)) continue;
      const next = { x: current.x + dir.dx, y: current.y + dir.dy };
      const key = cellKey(next.x, next.y);
      if (visited.has(key)) continue;
      visited.add(key);
      prev.set(key, current);
      queue.push(next);
    }
  }

  return { solvable: false, length: -1, path: [] };
}

/**
 * A maze qualifies for a level when it is solvable and its shortest path
 * meets the level's minimum difficulty threshold (so easy shortcuts can't
 * trivialize a supposedly harder level).
 */
export function validateMaze(maze, start, end, minPathLength) {
  const result = bfsShortestPath(maze, start, end);
  if (!result.solvable) return { valid: false, reason: 'unreachable', ...result };
  if (result.length < minPathLength) return { valid: false, reason: 'too-short', ...result };
  return { valid: true, reason: 'ok', ...result };
}
