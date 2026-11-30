import { describe, expect, it } from "vitest";
import { createPreviewMazeGrid } from "@/lib/maze-presets";
import type { BacktrackingCell, MazePreset } from "@/types/backtracking";
import presets from "./fixtures/maze-presets.json";

// Grids the backend's maze_solver_steps builds for each preset, one string per row:
// S start, E exit, # wall, . open.
const recorded = presets as Record<string, string[]>;
const TOKENS: Partial<Record<BacktrackingCell, string>> = { start: "S", end: "E", wall: "#", empty: "." };

function draw(grid: BacktrackingCell[][]) {
  return grid.map((row) => row.map((cell) => TOKENS[cell] ?? "?").join(""));
}

describe("maze presets", () => {
  it.each(Object.keys(recorded))("previews the grid the backend builds for %s", (name) => {
    const [preset, size] = name.split(" ");
    const [rows, cols] = size.split("x").map(Number);
    expect(draw(createPreviewMazeGrid(rows, cols, preset as MazePreset))).toEqual(recorded[name]);
  });

  it("keeps the top row open only where a divider would seal the entrance or the exit", () => {
    // A 3 by 3 room divider walls the entrance in, so the maze falls back to an open top row and right column.
    expect(draw(createPreviewMazeGrid(3, 3, "rooms"))).toEqual(["S..", "#..", ".#E"]);
    // A 7 by 7 classic maze is solvable as it is, so its wall rows stay closed at the right edge.
    expect(draw(createPreviewMazeGrid(7, 7, "classic")).filter((row) => row.endsWith("#"))).toHaveLength(3);
  });
});
