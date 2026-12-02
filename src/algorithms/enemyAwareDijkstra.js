import { timeExpandedSearch } from './predictivePathfinding.js';

/** Enemy-aware Dijkstra: no heuristic, hard collision constraint, cost =
 *  steps + proximity penalties. Minimum-cost route under that model. */
export function solveEnemyAwareDijkstra({ maze, startIdx, endIdx, horizon, maps }) {
  return timeExpandedSearch({ maze, startIdx, endIdx, horizon, maps, mode: 'hard', heuristic: null });
}
