import type { BacktrackingCell, MazePreset } from "@/types/backtracking";

// Mirrors the backend's preset mazes in `maze_solver.py`, so the grid shown before a
// run is the one the backend would build.
export function createPreviewMazeGrid(
  rows: number,
  cols: number,
  preset: MazePreset,
): BacktrackingCell[][] {
  const walls = createPreviewWalls(rows, cols, preset);
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, column) => {
      if (row === 0 && column === 0) return "start";
      if (row === rows - 1 && column === cols - 1) return "end";
      if (walls.has(`${row}:${column}`)) return "wall";
      return "empty";
    }),
  );
}

function createPreviewWalls(rows: number, cols: number, preset: MazePreset) {
  const walls = new Set<string>();

  if (preset === "classic") {
    // Every other row is a wall with one gap, and the gap shifts from row to row.
    // The solver tries right first, so it overshoots most gaps and backtracks.
    for (let row = 1; row < rows - 1; row += 2) {
      const gap = (Math.floor(row / 2) * 3 + Math.floor(cols / 3)) % cols;
      for (let column = 0; column < cols; column += 1) {
        if (column !== gap) walls.add(`${row}:${column}`);
      }
    }
  } else if (preset === "rooms") {
    // Four rooms. The top-right room has no door down, so the solver, which
    // enters it first, explores it to a dead end and backtracks.
    const middleRow = Math.floor(rows / 2);
    const middleCol = Math.floor(cols / 2);
    for (let column = 0; column < cols; column += 1) {
      if (column !== 1) walls.add(`${middleRow}:${column}`);
    }
    for (let row = 0; row < rows; row += 1) {
      if (row !== 1 && row !== rows - 2) walls.add(`${row}:${middleCol}`);
    }
  }

  walls.delete("0:0");
  walls.delete(`${rows - 1}:${cols - 1}`);
  // On a small grid a divider can seal the entrance or the exit into a room.
  // Only then does the maze fall back to an open top row and right column.
  if (!routeExists(walls, rows, cols)) {
    for (let column = 0; column < cols; column += 1) walls.delete(`0:${column}`);
    for (let row = 0; row < rows; row += 1) walls.delete(`${row}:${cols - 1}`);
  }
  return walls;
}

function routeExists(walls: ReadonlySet<string>, rows: number, cols: number) {
  const seen = new Set(["0:0"]);
  const frontier: Array<[number, number]> = [[0, 0]];
  while (frontier.length > 0) {
    const [row, column] = frontier.pop()!;
    if (row === rows - 1 && column === cols - 1) return true;
    for (const [nextRow, nextColumn] of [[row, column + 1], [row + 1, column], [row, column - 1], [row - 1, column]]) {
      const key = `${nextRow}:${nextColumn}`;
      if (nextRow < 0 || nextRow >= rows || nextColumn < 0 || nextColumn >= cols || walls.has(key) || seen.has(key)) continue;
      seen.add(key);
      frontier.push([nextRow, nextColumn]);
    }
  }
  return false;
}
