import { DIRS } from '../src/game/gameUtils.js';

/** Builds a maze with every wall up, then opens the given passages
 *  (pairs of [x1,y1,x2,y2]). */
export function mazeFromPassages(width, height, passages) {
  const cells = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) row.push({ top: true, right: true, bottom: true, left: true });
    cells.push(row);
  }
  for (const [x1, y1, x2, y2] of passages) {
    const d = DIRS.find((q) => q.dx === x2 - x1 && q.dy === y2 - y1);
    cells[y1][x1][d.name] = false;
    cells[y2][x2][d.opposite] = false;
  }
  return { width, height, cells };
}

/** Ring corridor: 5x3, top row + bottom row joined at both ends. Start (0,1), goal (4,1). */
export function ringMaze() {
  const p = [];
  for (let x = 0; x < 4; x++) { p.push([x, 0, x + 1, 0]); p.push([x, 2, x + 1, 2]); }
  p.push([0, 0, 0, 1], [0, 1, 0, 2], [4, 0, 4, 1], [4, 1, 4, 2]);
  return mazeFromPassages(5, 3, p);
}

export function corridorMaze(n) {
  const p = [];
  for (let x = 0; x < n - 1; x++) p.push([x, 0, x + 1, 0]);
  return mazeFromPassages(n, 1, p);
}
