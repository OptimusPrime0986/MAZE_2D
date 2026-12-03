# Pursuit mode — architecture notes

**Gameplay shows no route (only each bot's faint view cone).** The game screen draws only the plain maze, the destination ring, the
probe (player) and the rogue bots. Every visualisation — explored cells, Dijkstra/Backtracking routes,
shortest path, enemy-aware path, danger cells, predicted bot trails — lives in the path comparison
screens (`CurrentPositionComparison`), each behind its own toggle. Enemy count grows with the level
(max 7), see `enemyCountFor` in `src/enemies/difficulty.js`.

## Bot behaviour
Each normal bot has a **fixed patrol route** (a connected walk it follows back and forth) and a **limited view**:
a straight beam of 3 cells along the way it faces, blocked by walls. Spawned normal bots have no hearing and
return immediately when they lose sight. States: `patrol → chase` (player seen) `→ search` (go to the last seen
cell for `memory` moves) `→ return` (walk back to the route) `→ patrol`. Chasers aim at the player; ambushers
aim a few cells ahead of the player's route to the goal.

The final chaser spawns at the maze start after 15 seconds on Levels 1–3, 30 seconds on Levels 4–6, 40 seconds
on Levels 7–9, and 45 seconds on Level 10, regardless of player progress. It is omniscient, relentlessly pursues
the player, and moves at 1.5× the speed of its matching difficulty bot. The game HUD displays its countdown above the maze.

**Fairness guarantees (enforced at spawn, tested):** patrol cells never include the start or destination, no
patrol cell can see the start along a straight corridor, and all patrol cells together never cut the player off
from the destination. The planner predicts bots with this same logic, so predictions include patrols and vision.

## Modules
| File | Role |
|---|---|
| `src/game/mazeGraph.js` | Index-based adjacency (from the real walls), BFS fields |
| `src/game/gameState.js` | Pure engine: `createRun`, `movePlayer`, `advanceTime`, `enemyTick`, capture/complete/quit, `applyAnalysis` guard |
| `src/enemies/difficulty.js` | EASY / MEDIUM / HARD (count, tick, strategies, speeds) |
| `src/enemies/enemyManager.js` | Patrol-route spawning with the fairness rules above |
| `src/enemies/enemyMovement.js` | Bot AI: patrol, vision/hearing, chase/search/return |
| `src/enemies/collisionDetection.js` | enemy-into-player, player-into-enemy, swap |
| `src/enemies/enemyPrediction.js` | Rolling-horizon simulation with the *real* enemy logic; danger maps |
| `src/algorithms/predictivePathfinding.js` | Time-expanded A\*/Dijkstra over (x, y, t), survival BFS |
| `src/algorithms/closedLoopPlanner.js` | Reactive search over (x, y, t, enemy configuration) |
| `src/algorithms/enemyAwarePlanner.js` | Orchestrator → SAFE / PARTIAL / NONE outcome |
| `src/algorithms/enemyAwareDijkstra.js`, `enemyAwareBacktracking.js` | Enemy-aware solvers for the comparison |
| `src/algorithms/currentPositionComparison.js` | Ordinary + enemy-aware Dijkstra vs Backtracking from any cell |
| `src/components/*` | `EnemyStatusPanel`, `PathLegend`, `GameOverScreen`, `CurrentPositionComparison` |

## Time model
`t` counts **player steps**. Enemies move once every `PLAYER_STEPS_PER_TICK` (=2) player steps;
within a tick the player steps first, then enemies step toward the player's new cell — the same
order the live game uses. Horizon: `clamp(1.4 × maze width, 16, 40)` steps.

## Limits you should know about
* Predictions are estimates; "safe" means *no contact predicted within the horizon under the model*.
* The planner assumes ~2 of your moves per enemy move. Slower play = more danger than shown.
* Beyond the horizon the route is the ordinary shortest path and is drawn dashed / unverified.
* The closed-loop stage is budgeted (3000 expansions in play, 8000 in the comparison). A budget
  cutoff is reported as "not found", never as "does not exist"; only an exhausted search says that.
* Enemy-aware Backtracking has a 150k-expansion limit and reports failure instead of a fake route.

## Tests
`npm test` (Node's built-in runner) — enemies, collisions, game-over guards, dynamic paths,
planner outcomes, comparison fairness.
