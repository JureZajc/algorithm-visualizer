import type { BacktrackingStep, GridPosition } from "@/types/backtracking";
import { question, type LearningQuestion, type LearningStep, type LearningStrategy } from "./types";

type Steps = readonly LearningStep[];

function gridStep(step: LearningStep | undefined): BacktrackingStep | null {
  return step && "grid" in step ? step : null;
}

function same(a: readonly number[] | null | undefined, b: readonly number[] | null | undefined): boolean {
  return !!a && !!b && a[0] === b[0] && a[1] === b[1];
}

function cellName([row, column]: readonly number[]): string {
  return `row ${row + 1}, column ${column + 1}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function nQueensQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = steps[index];
  if (!step || !("grid" in step) || !step.active_cell) return null;
  const [row, column] = step.active_cell;
  if (step.type === "try") {
    const token = step.grid[row]?.[column];
    if (token !== "attempt" && token !== "conflict") return null;
    const safe = token === "attempt" && step.related_cells.length === 0;
    return question("n_queens", index, "candidate-validity",
      `Can a queen be safely placed at row ${row + 1}, column ${column + 1} on the current board?`,
      ["Yes, place a queen", "No, an existing queen attacks this square"], safe ? 0 : 1,
      safe ? "No existing queen shares this column or diagonal, so the candidate is safe."
        : "An existing queen attacks this square along a column or diagonal. This candidate is rejected.");
  }
  if (step.type !== "remove") return null;
  return question("n_queens", index, "backtrack", "What happens next after this unsuccessful branch?",
    [`Remove the queen at row ${row + 1}, column ${column + 1}`, "Keep all queens and try another square", "Report a complete solution"], 0,
    "This branch could not complete a solution. The algorithm removes its previous choice so it can try another candidate.");
}

// The order of DIRECTIONS in the backend's maze solver. Prompts state it, since the
// view does not show it.
const DIRECTIONS = [
  { name: "right", cell: "the cell to the right", row: 0, column: 1 },
  { name: "down", cell: "the cell below", row: 1, column: 0 },
  { name: "left", cell: "the cell to the left", row: 0, column: -1 },
  { name: "up", cell: "the cell above", row: -1, column: 0 },
] as const;
const DIRECTION_ORDER = "The solver tries every neighbor in the order right, down, left, up.";
// Grid tokens of cells the solver has already entered. Move and try steps draw popped
// cells as "visited"; remove steps draw them as "backtracked".
const VISITED: Record<string, string> = {
  start: "is the start, the first cell the solver visited",
  path: "is on the current path",
  visited: "was explored earlier",
  backtracked: "was explored earlier and backtracked from",
};

function neighbor(cell: GridPosition, direction: number): GridPosition {
  const { row, column } = DIRECTIONS[direction];
  return [cell[0] + row, cell[1] + column];
}

function directionBetween(from: GridPosition, to: GridPosition): number {
  return DIRECTIONS.findIndex((_, direction) => same(neighbor(from, direction), to));
}

function inside(grid: readonly (readonly string[])[], [row, column]: GridPosition): boolean {
  return row >= 0 && row < grid.length && column >= 0 && column < (grid[0]?.length ?? 0);
}

function triesFrom(step: BacktrackingStep, cell: GridPosition): boolean {
  return step.related_cells.length === 1 && same(step.related_cells[0], cell);
}

export function mazeSolverQuestion(steps: Steps, index: number): LearningQuestion | null {
  const step = gridStep(steps[index]);
  const previous = gridStep(steps[index - 1]);
  if (!step || !previous) return null;
  const resumed = previous.type === "dead_end" || previous.type === "remove" ? mazeResumeQuestion(steps, index, step, previous) : null;
  return resumed ?? (step.type === "try" ? mazeNeighborQuestion(steps, index, step, previous) : null);
}

// Asked before a try step: the tried cell keeps its wall or visited color until then,
// and only the try step marks an open cell as an attempt.
function mazeNeighborQuestion(steps: Steps, index: number, step: BacktrackingStep, previous: BacktrackingStep): LearningQuestion | null {
  const cell = step.active_cell;
  if (!cell || step.related_cells.length !== 1) return null;
  const from = step.related_cells[0];
  const direction = directionBetween(from, cell);
  const token = previous.grid[cell[0]]?.[cell[1]];
  if (direction < 0 || token === undefined) return null;
  const status = token === "empty" || token === "end" ? 0 : token === "wall" ? 1 : Object.hasOwn(VISITED, token) ? 2 : -1;
  const next = gridStep(steps[index + 1]);
  if (status < 0 || !next || !same(next.active_cell, cell) || next.type !== (status === 0 ? "move" : "dead_end") ||
      (step.grid[cell[0]]?.[cell[1]] === "attempt") !== (status === 0)) return null;
  const name = capitalize(cellName(cell));
  const explanations = [
    token === "end" ? `${name} is the exit and has not been visited yet, so the solver moves into it.`
      : `${name} is inside the maze, is not a wall, and has not been visited yet, so the solver moves into it.`,
    `${name} is a wall, so the solver cannot move there and this direction is a dead end.`,
    `${name} ${VISITED[token]}. The solver never enters a cell twice, so this direction is a dead end.`,
  ];
  return question("maze_solver", index, "neighbor-status",
    `The solver is at ${cellName(from)} and tries ${DIRECTIONS[direction].cell} next (${cellName(cell)}). Can it move there?`,
    ["Yes, the cell is open", "No, a wall blocks it", "No, it was already visited"], status, explanations[status]);
}

// After a direction is ruled out, or after backtracking into a cell, the solver either
// tries that cell's next direction or, once all four are used, backtracks from it.
function mazeResumeQuestion(steps: Steps, index: number, step: BacktrackingStep, previous: BacktrackingStep): LearningQuestion | null {
  let at: GridPosition;
  let tried: number;
  let situation: string;
  if (previous.type === "dead_end") {
    const attempt = gridStep(steps[index - 2]);
    if (previous.related_cells.length !== 1 || attempt?.type !== "try") return null;
    at = previous.related_cells[0];
    if (!triesFrom(attempt, at) || !(same(attempt.active_cell, previous.active_cell) || (!attempt.active_cell && !previous.active_cell))) return null;
    // Only this cell's own loop tries neighbors from it, once per direction in order.
    tried = steps.slice(0, index - 1).filter((item) => {
      const candidate = gridStep(item);
      return candidate?.type === "try" && triesFrom(candidate, at);
    }).length - 1;
    if (tried < 0 || tried >= DIRECTIONS.length) return null;
    const blocked = neighbor(at, tried);
    const { name, cell } = DIRECTIONS[tried];
    if (!previous.active_cell) {
      if (inside(previous.grid, blocked)) return null;
      situation = `moving ${name} would leave the maze`;
    } else {
      const token = previous.grid[blocked[0]]?.[blocked[1]];
      if (!same(previous.active_cell, blocked) || token === undefined) return null;
      if (token === "wall") situation = `${cell} (${cellName(blocked)}) is a wall`;
      else if (Object.hasOwn(VISITED, token)) situation = `${cell} (${cellName(blocked)}) was already visited`;
      else return null;
    }
  } else {
    const removed = previous.active_cell;
    const back = previous.related_cells.at(-1);
    if (!removed || !back) return null;
    at = back;
    tried = directionBetween(at, removed);
    if (tried < 0) return null;
    situation = `from ${DIRECTIONS[tried].cell} (${cellName(removed)})`;
  }
  const here = cellName(at);
  const options = DIRECTIONS.map((_, direction) => direction).filter((direction) => direction !== tried);
  const choices = options.map((direction) => {
    const cell = neighbor(at, direction);
    return `Try ${DIRECTIONS[direction].cell} (${inside(previous.grid, cell) ? cellName(cell) : "outside the maze"})`;
  });
  choices.push(`Backtrack from ${here}`);
  let explanation: string;
  if (tried === DIRECTIONS.length - 1) {
    if (step.type !== "remove" || !same(step.active_cell, at)) return null;
    const before = step.related_cells.at(-1);
    explanation = `Up is the last direction in the order, so every neighbor of ${here} has now been ruled out. The solver backtracks from ${here}` +
      (before ? ` to ${cellName(before)}.` : ". It is the start, so the search ends without a route.");
  } else {
    const target = neighbor(at, tried + 1);
    // A try outside the maze is shown as a step too, but a learner may expect it to be skipped.
    if (!inside(previous.grid, target) || step.type !== "try" || !triesFrom(step, at) || !same(step.active_cell, target)) return null;
    const next = `${DIRECTIONS[tried + 1].cell} (${cellName(target)})`;
    explanation = previous.type === "dead_end"
      ? `Moving ${DIRECTIONS[tried].name} is ruled out, and ${DIRECTIONS[tried + 1].name} comes next in the order, so the solver tries ${next}.`
      : `The solver resumes the loop over directions at ${here} where it left off. It had moved ${DIRECTIONS[tried].name} from there, so it continues with ${DIRECTIONS[tried + 1].name} instead of starting over and tries ${next}.`;
  }
  const prompt = previous.type === "dead_end" ? `${DIRECTION_ORDER} At ${here}, ${situation}. What does it do next?`
    : `${DIRECTION_ORDER} It has backtracked to ${here} ${situation}. What does it do next?`;
  return question("maze_solver", index, previous.type === "dead_end" ? "dead-end" : "backtrack", prompt, choices,
    tried === DIRECTIONS.length - 1 ? choices.length - 1 : options.indexOf(tried + 1), explanation);
}

export const backtrackingStrategies: Record<string, LearningStrategy> = {
  maze_solver: mazeSolverQuestion,
};
