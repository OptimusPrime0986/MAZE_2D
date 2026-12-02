// Centralized DAA metadata for every solver in the project. Kept separate
// from the algorithms themselves so the comparison UI can render a
// complexity table without re-deriving anything — V = cells, E = passable
// edges between them (E is O(V) here since the maze graph is planar/4-regular
// at most, i.e. E <= 2V).

export const ALGORITHM_INFO = {
  player: {
    name: 'Player',
    category: 'human',
    informed: null,
    optimal: null,
    complete: null,
    timeComplexity: '—',
    spaceComplexity: 'O(path length)',
    timeNote: 'Not an algorithm — human decision-making, included as the baseline the others are measured against.',
    spaceNote: 'Space cost is just the visited-cell trail kept for comparison, not a search structure.',
    pseudocode: null
  },

  backtracking: {
    name: 'Backtracking (DFS)',
    category: 'uninformed',
    informed: false,
    optimal: false,
    complete: true,
    timeComplexity: 'O(V + E)',
    spaceComplexity: 'O(V)',
    timeNote: 'Each cell is visited and each edge examined at most once in the worst case, same bound as plain DFS.',
    spaceNote: 'The live path stack can hold every cell on the deepest root-to-leaf branch before backtracking pops it.',
    pseudocode: [
      'push(start); visited.add(start)',
      'while stack not empty:',
      '  cell = stack.top()',
      '  if cell == goal: return stack as path',
      '  if cell has an unvisited neighbour n:',
      '    visited.add(n); stack.push(n)',
      '  else:',
      '    stack.pop()   // dead end — backtrack'
    ]
  },

  bfs: {
    name: 'BFS',
    category: 'uninformed',
    informed: false,
    optimal: true,
    complete: true,
    timeComplexity: 'O(V + E)',
    spaceComplexity: 'O(V)',
    timeNote: 'Every cell enters and leaves the queue exactly once; every edge is examined once.',
    spaceNote: 'The frontier queue can hold an entire "ring" of equidistant cells at once.',
    pseudocode: [
      'queue = [start]; visited = {start}',
      'while queue not empty:',
      '  cell = queue.dequeue()',
      '  if cell == goal: return reconstructed path',
      '  for each unvisited neighbour n:',
      '    visited.add(n); prev[n] = cell; queue.enqueue(n)'
    ]
  },

  dijkstra: {
    name: "Dijkstra's Algorithm",
    category: 'uninformed',
    informed: false,
    optimal: true,
    complete: true,
    timeComplexity: 'O((V + E) log V)',
    spaceComplexity: 'O(V)',
    timeNote: 'A binary min-heap gives O(log V) per push/pop, done up to once per edge relaxation.',
    spaceNote: 'The open-set heap and the distance/prev maps each hold up to O(V) entries.',
    pseudocode: [
      'dist[start] = 0; push(start, 0) to min-heap',
      'while heap not empty:',
      '  cell = heap.popMin()   // smallest known distance',
      '  if cell == goal: return reconstructed path',
      '  for each neighbour n reachable at cost 1:',
      '    if dist[cell] + 1 < dist[n]:',
      '      dist[n] = dist[cell] + 1; prev[n] = cell',
      '      heap.push(n, dist[n])'
    ]
  },

  astar: {
    name: 'A* Search',
    category: 'informed',
    informed: true,
    optimal: true,
    complete: true,
    timeComplexity: 'O(E) best case, up to O((V + E) log V) worst case',
    spaceComplexity: 'O(V)',
    timeNote: 'Same heap-based bound as Dijkstra in the worst case, but the heuristic prunes the search — in practice far fewer cells are settled.',
    spaceNote: 'Same heap/maps as Dijkstra; typically holds fewer entries in practice since fewer cells get discovered.',
    pseudocode: [
      'g[start] = 0; push(start, f = h(start)) to min-heap',
      'while heap not empty:',
      '  cell = heap.popMin(by f)',
      '  if cell == goal: return reconstructed path',
      '  for each neighbour n reachable at cost 1:',
      '    tentativeG = g[cell] + 1',
      '    if tentativeG < g[n]:',
      '      g[n] = tentativeG; prev[n] = cell',
      '      f = tentativeG + h(n, goal)',
      '      heap.push(n, f)'
    ]
  },

  greedy: {
    name: 'Greedy Best-First',
    category: 'informed',
    informed: true,
    optimal: false,
    complete: true,
    timeComplexity: 'O(V log V) typical',
    spaceComplexity: 'O(V)',
    timeNote: 'Same heap machinery as A*, but ignoring accumulated cost usually lets it settle a goal-bound cell much sooner.',
    spaceNote: 'Same shape as A*/Dijkstra, but the discovered-set is typically smaller since fewer cells are ever queued.',
    pseudocode: [
      'push(start, h = h(start)) to min-heap',
      'while heap not empty:',
      '  cell = heap.popMin(by h only — cost so far is ignored)',
      '  if cell == goal: return reconstructed path   // not necessarily shortest',
      '  for each undiscovered neighbour n:',
      '    prev[n] = cell; heap.push(n, h(n, goal))'
    ]
  }
};

export function getAlgorithmInfo(key) {
  return ALGORITHM_INFO[key] ?? null;
}
