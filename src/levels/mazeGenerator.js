import { DIRS, mulberry32, shuffle } from '../game/gameUtils.js';

/**
 * Creates an empty maze grid where every cell starts with all four walls
 * standing. Cells are addressed [y][x].
 */
function createGrid(width, height) {
  const cells = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) {
      row.push({ top: true, right: true, bottom: true, left: true, visited: false });
    }
    cells.push(row);
  }
  return { width, height, cells };
}

function knockDownWall(maze, x, y, dir) {
  const nx = x + dir.dx;
  const ny = y + dir.dy;
  maze.cells[y][x][dir.name] = false;
  maze.cells[ny][nx][dir.opposite] = false;
}

/**
 * Iterative recursive-backtracking generation (a stack replaces the call
 * stack so even the 31x31 Level 10 maze never risks recursion limits).
 * Produces a "perfect" maze: exactly one route between any two cells.
 */
function carvePerfectMaze(width, height, rng) {
  const maze = createGrid(width, height);
  const stack = [{ x: 0, y: 0 }];
  maze.cells[0][0].visited = true;
  let visitedCount = 1;
  const total = width * height;

  while (visitedCount < total && stack.length > 0) {
    const { x, y } = stack[stack.length - 1];
    const candidates = shuffle(DIRS, rng).filter((dir) => {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < width && ny < height && !maze.cells[ny][nx].visited;
    });

    if (candidates.length === 0) {
      stack.pop();
      continue;
    }

    const dir = candidates[0];
    knockDownWall(maze, x, y, dir);
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    maze.cells[ny][nx].visited = true;
    visitedCount++;
    stack.push({ x: nx, y: ny });
  }

  // visited flags were only scaffolding for generation
  for (const row of maze.cells) for (const cell of row) delete cell.visited;
  return maze;
}

/**
 * Removes a handful of extra interior walls to turn parts of the perfect
 * maze into a maze with loops, alternate routes and richer dead ends —
 * this is what makes Player / Backtracking / Dijkstra genuinely diverge.
 */
function addLoops(maze, rng, loopFraction) {
  const { width, height, cells } = maze;
  const interiorWalls = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < width - 1 && cells[y][x].right) interiorWalls.push({ x, y, dir: DIRS[1] });
      if (y < height - 1 && cells[y][x].bottom) interiorWalls.push({ x, y, dir: DIRS[2] });
    }
  }

  const shuffled = shuffle(interiorWalls, rng);
  const openings = Math.max(1, Math.floor(interiorWalls.length * loopFraction));

  for (let i = 0; i < openings && i < shuffled.length; i++) {
    const { x, y, dir } = shuffled[i];
    knockDownWall(maze, x, y, dir);
  }

  return maze;
}

/**
 * Generates one candidate maze. Level determines size and how "loopy" it
 * is — later levels get relatively more alternate routes, which is what
 * makes Backtracking's non-optimal route diverge further from Dijkstra's.
 */
export function generateMaze({ width, height, seed, loopFraction = 0.06 }) {
  const rng = mulberry32(seed);
  const maze = carvePerfectMaze(width, height, rng);
  addLoops(maze, rng, loopFraction);
  return maze;
}
