# MAZE RUN — Algorithms in Action

---

LIVE DEMO : https://maze-run.vercel.app/

---

An offline maze puzzle & pathfinding explorer built with React + Vite + Canvas (and packaged for Windows with Electron) that compares six ways of solving the same maze: **you**, and five real search algorithms — **Backtracking (DFS)**, **BFS**, **Dijkstra**, **A\*** and **Greedy Best-First** — alongside real-time **Pursuit Mode** bots and enemy-aware path planning.

No backend, no database, no network calls during gameplay — everything runs client-side.

## Running & testing

```bash
npm install
npm run dev            # web dev server, http://localhost:5173
npm run build          # production web build → dist/
npm run preview        # serve the production build locally
npm test               # run unit tests (Node test runner: tests/*.test.js)
npm run desktop:dev    # Vite + Electron dev window with DevTools
npm run desktop:start  # build dist/ and launch Electron
npm run desktop:pack   # unpacked Windows desktop build (release/win-unpacked/)
npm run desktop:dist   # Windows NSIS installer + portable .exe
```

Requires Node.js 20+ (Node 18+ for web-only / unit tests). See [docs/DESKTOP_BUILD.md](docs/DESKTOP_BUILD.md) for desktop packaging details.

## How to play

- Move with **WASD** or the **arrow keys**.
- Guide the blue probe from `(0, 0)` to the **gold destination ring** while evading patrolling rogue bots (or choose **WITHOUT BOTS** on Level Select to play solo).
- Press **RESTART** to retry the same maze, or **QUIT** to end the attempt early.
- After completing a level, quitting, or getting captured, **VIEW PATH COMPARISON** lets you inspect your route alongside the five solvers (both ordinary shortest-path mode and live **Enemy-Aware** / reactive planning mode in `CurrentPositionComparison`).
- **ALGORITHM LAB** (main menu) runs all five solvers across all 10 level sizes and charts cells-explored and execution-time vs. maze size next to each algorithm's theoretical complexity.
- Clearing a level unlocks the next one; progress and difficulty (`mazeRunHighestLevel`, `mazeRunCompletedLevels`, `mazeRunDifficulty`) are saved in `localStorage`.

## Pursuit mode & enemy rules

- **Maze-size enemy scaling (cap 7)**: total enemies scale with maze width — **3** on Level 1 (`11×11`), **5** on Level 4 (`17×17`), and **7** on Levels 7–10 (`23×23`–`31×31`).
- **Difficulty (`EASY` / `MEDIUM` / `HARD`)**: adjusts enemy tick interval (`700ms` / `550ms` / `400ms`), initial grace period (`2500ms` / `2000ms` / `1500ms`), movement speeds, and `chaser` / `ambusher` mix.
- **Optimal-path placement & safe escape passage**: at the start of a run, 1 bot spawns strictly in between start and goal on the optimal path (giving the player a safe chance to evade), and the remaining initial bots spawn at random separated map locations while preserving at least one unobstructed safe passage from start to goal.
- **3-block sight & immediate return**: patrolling bots scan a straight **3-block** beam ahead (blocked by walls). When they see the player they chase; as soon as the player leaves their sight, they return to their normal patrol position.
- **Timed pursuer**: a fast chaser spawns at the first block after **15 seconds on Levels 1–3, 30 seconds on Levels 4–6, 40 seconds on Levels 7–9, and 45 seconds on Level 10**. It pursues the player continuously at **1.5× the speed** of its matching normal bot.

See [docs/PURSUIT_MODE.md](docs/PURSUIT_MODE.md) for architecture notes on enemy prediction and the time-expanded / closed-loop planners.

## Project structure

```
src/
├── components/                   React UI screens
│   ├── MainMenu.jsx
│   ├── LevelSelect.jsx           level grid & bot mode toggle
│   ├── MazeGame.jsx              live gameplay + canvas loop
│   ├── EnemyStatusPanel.jsx      live bot proximity & alert readout
│   ├── ResultsScreen.jsx         headline comparison + 5-algorithm leaderboard
│   ├── GameOverScreen.jsx        capture summary + retry / comparison links
│   ├── AlgorithmComparison.jsx   animated per-algorithm route + complexity panel
│   ├── CurrentPositionComparison.jsx  ordinary + enemy-aware path comparison
│   ├── PathLegend.jsx
│   └── BenchmarkScreen.jsx       empirical analysis across all 10 levels
├── algorithms/                   pure, framework-agnostic solvers & planners
│   ├── backtracking.js           DFS with genuine backtracking
│   ├── bfs.js                    BFS (shown side by side with Dijkstra)
│   ├── dijkstra.js               Dijkstra with a binary min-heap
│   ├── astar.js                  A* (Manhattan-distance heuristic)
│   ├── greedyBestFirst.js        Greedy Best-First (informed, non-optimal)
│   ├── predictivePathfinding.js  time-expanded A*/Dijkstra + survival BFS
│   ├── closedLoopPlanner.js      reactive closed-loop search over enemy states
│   ├── enemyAwarePlanner.js      rolling-horizon SAFE / PARTIAL / NONE planner
│   ├── enemyAwareDijkstra.js
│   ├── enemyAwareBacktracking.js
│   ├── currentPositionComparison.js
│   └── complexityInfo.js
├── enemies/
│   ├── difficulty.js             EASY / MEDIUM / HARD + size-based count scaling
│   ├── enemyManager.js           optimal-path + random spawning & timed chaser
│   ├── enemyMovement.js          patrol, 3-block vision, chase & return AI
│   ├── enemyPrediction.js        rolling-horizon simulation & danger maps
│   └── collisionDetection.js     player-into-enemy, enemy-into-player, swap
├── levels/
│   ├── levels.js                 10 level definitions + bypass-validated selection
│   ├── mazeGenerator.js          iterative recursive-backtracking + loop carving
│   └── validateMaze.js           BFS-based solvability / path-length validation
├── game/
│   ├── gameState.js              pure engine: createRun, movePlayer, enemyTick
│   ├── mazeGraph.js              wall-derived adjacency + BFS distance fields
│   ├── gameUtils.js              RNG, storage, sizing, formatting, heuristics
│   └── mazeRenderer.js           shared canvas rendering (maze, bots, vision, paths)
└── styles/                       per-component CSS
desktop/                          Electron main/preload, icon generator & verify script
tests/                            Node unit tests (enemies, collisions, pathfinding)
```

Game logic (generation, validation, enemy AI, solving, and planning) is decoupled from rendering: none of the files in `algorithms/`, `enemies/`, `levels/`, or `game/` (except `mazeRenderer.js`) touch the DOM or Canvas.

## The DAA angle

Every solver returns the same shape of result — `path`, `pathLength`, `cellsExplored`, `explorationOrder`, `peakSpace`, `executionTimeMs` — so they're directly comparable, and none of it is faked or hard-coded:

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
  next to A\*.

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
  diverge and guarantees at least one bypass around the optimal-path guard.
  Every candidate maze is BFS-validated (solvable + minimum shortest-path
  length + optimal-path bypass) before reaching the player; Level 1 uses a
  fixed seed (`20260922`) as a consistent tutorial.
- **Distinct paths, never conflated**: `playerPath`, `backtrackingResult.path`,
  `dijkstraResult.path`, and enemy-aware plans are computed independently
  and stored/visualized separately.
- **Responsive canvas**: the maze viewport is measured with `ResizeObserver`
  (not `window.innerWidth/innerHeight`), and cell size is derived from that
  container so the HUD, maze and controls fit the viewport without page
  scrolling on any level from 11×11 to 31×31.
