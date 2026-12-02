# MAZE RUN — Algorithms in Action

A small offline maze game built with React + Vite + Canvas that compares six
ways of solving the same maze: **you**, and five real search algorithms —
**Backtracking (DFS)**, **BFS**, **Dijkstra**, **A\*** and **Greedy
Best-First** — each demonstrating a different point on the DAA taxonomy
(uninformed vs. informed, optimal vs. not, exponential vs. polynomial
guarantees).

No backend, no database, no network calls during gameplay — everything runs
client-side, which also means the project is ready to be wrapped in Electron
later for a `MAZE RUN.exe` build (see "Future desktop build" below).

## Running it

```bash
npm install
npm run dev       # dev server, http://localhost:5173
npm run build      # production build → dist/
npm run preview    # serve the production build locally
```

Requires Node.js 18+.

## How to play

- Move with **WASD** or the **arrow keys**.
- Start at the green glow, reach the red glow.
- Press **RESTART** to retry the same maze, or **QUIT** to end the attempt early.
- Either way, your exact maze is then solved by all five algorithms, and the
  results screen compares them against you and against each other.
  **VIEW PATH COMPARISON** lets you flip between all six routes on the same
  maze, with each one animated: cells explored first, then the route it
  decided on.
- **ALGORITHM LAB** (main menu) runs all five solvers across all 10 level
  sizes and charts cells-explored / execution-time vs. maze size, next to
  each algorithm's theoretical time/space complexity — the empirical half
  of the analysis, sitting next to the theoretical half.
- Clearing a level unlocks the next one; progress is saved in `localStorage`
  (`mazeRunHighestLevel`, `mazeRunCompletedLevels`) and survives a refresh.

## Project structure

```
src/
├── components/         React UI screens
│   ├── MainMenu.jsx
│   ├── LevelSelect.jsx
│   ├── MazeGame.jsx           live gameplay + canvas rendering
│   ├── ResultsScreen.jsx      headline comparison + full 5-algorithm leaderboard
│   ├── AlgorithmComparison.jsx  animated per-algorithm route + complexity panel
│   └── BenchmarkScreen.jsx    empirical analysis: metrics vs. maze size, all 10 levels
├── algorithms/          pure, framework-agnostic solvers
│   ├── backtracking.js  real DFS with genuine backtracking
│   ├── bfs.js            real BFS — shown side by side with Dijkstra to make their equivalence visible
│   ├── dijkstra.js       real Dijkstra with a binary min-heap
│   ├── astar.js          real A* (Manhattan-distance heuristic) — optimal, informed
│   ├── greedyBestFirst.js real Greedy Best-First — informed but not optimal, the deliberate counterexample
│   └── complexityInfo.js  time/space complexity, optimality, pseudocode per algorithm
├── levels/
│   ├── levels.js         the 10 level definitions + orchestration
│   ├── mazeGenerator.js  recursive-backtracking generator + loop carving
│   └── validateMaze.js   BFS-based solvability / difficulty validation
├── game/
│   ├── gameUtils.js       shared helpers (RNG, storage, sizing, formatting, heuristic)
│   └── mazeRenderer.js    shared canvas drawing (floor, walls, glow, routes, explored cells)
└── styles/                per-component CSS
```

Game logic (generation, validation, solving) is fully decoupled from
rendering: none of the files in `algorithms/` or `levels/` touch the DOM or
Canvas, so they're trivially unit-testable and reusable.

## The DAA angle

Every solver returns the same shape of result — `path`, `pathLength`,
`cellsExplored`, `explorationOrder`, `peakSpace`, `executionTimeMs` — so
they're directly comparable, and none of it is faked or hard-coded:

- **Backtracking (DFS)** — uninformed, complete, *not* optimal. `O(V + E)`
  time, `O(V)` space (the live DFS stack).
- **BFS** — uninformed, complete, optimal under uniform cost. `O(V + E)`
  time, `O(V)` space (the frontier queue).
- **Dijkstra** — uninformed, complete, optimal. `O((V + E) log V)` with a
  binary heap. With every edge cost = 1, it's provably equivalent to BFS —
  the project shows this empirically (their `cellsExplored` curves in
  Algorithm Lab track almost exactly), not just as a claim in a comment.
- **A\*** — informed (Manhattan-distance heuristic), optimal, same
  worst-case bound as Dijkstra but settles far fewer cells in practice
  because the heuristic is admissible (never overestimates on a
  4-directional, uniform-cost grid).
- **Greedy Best-First** — informed but cost-blind: fastest to explore, but
  *not* guaranteed optimal. It's the deliberate non-optimal counterexample
  next to A*.

`ALGORITHM_INFO` in `complexityInfo.js` is the single source of truth for
the theoretical claims (complexity class, optimality, pseudocode) shown in
the UI; `BenchmarkScreen.jsx` is where those claims get checked against
measured data.

## Design notes

- **Maze data model**: each cell tracks its own `{top,right,bottom,left}`
  walls. Levels 2–10 are generated with iterative recursive backtracking
  (no call-stack recursion, so even the 31×31 Level 10 maze is safe), then a
  small fraction of interior walls are removed to introduce loops and
  alternate routes — this is what makes Backtracking and Dijkstra genuinely
  diverge. Every candidate maze is BFS-validated (solvable + a minimum
  shortest-path length) before it's handed to the player; Level 1 uses a
  fixed seed so it behaves as a consistent tutorial.
- **Three distinct paths, never conflated**: `playerPath` (what you actually
  walked), `backtrackingResult.path` (the DFS solver's route) and
  `dijkstraResult.path` (the true shortest route) are computed independently
  and stored separately on the attempt record.
- **Responsive canvas**: the maze viewport is measured with `ResizeObserver`
  (not `window.innerWidth/innerHeight`), and cell size is derived from that
  container so the HUD, maze and controls always fit the viewport with no
  page scrolling, on any level from 11×11 to 31×31.

## Future desktop build

The app deliberately avoids anything that can't run inside a wrapped desktop
window — `base: './'` in `vite.config.js`, no server-only APIs, no remote
calls — so a later Electron wrapper can load `dist/index.html` directly and
ship the same UI, canvas rendering, algorithms and `localStorage` progress as
`MAZE RUN.exe`. Electron itself is intentionally not included yet.
