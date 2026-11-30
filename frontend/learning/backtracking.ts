import type { BacktrackingStep, GridPosition, ListBacktrackingState, SudokuResult } from "@/types/backtracking";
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

function listState(step: BacktrackingStep | null): ListBacktrackingState | null {
  const result = step?.result;
  return result && "partial" in result ? result : null;
}

function sameItems(a: readonly string[] | undefined, b: readonly string[]): boolean {
  return !!a && a.length === b.length && a.every((item, i) => item === b[i]);
}

function hasDuplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

export function permutationsQuestion(steps: Steps, index: number): LearningQuestion | null {
  const step = gridStep(steps[index]);
  const previous = gridStep(steps[index - 1]);
  const state = listState(previous);
  if (!step || !previous || !state || state.depth !== state.partial.length) return null;
  const next = listState(step);
  if (previous.type === "try") return chooseOrSkipQuestion(index, step, state, next);
  if (previous.type === "unchoose") return nextCandidateQuestion(index, step, state, next);
  if (previous.type === "choose") return completePermutationQuestion(index, step, state, next);
  return null;
}

function chooseOrSkipQuestion(index: number, step: BacktrackingStep, state: ListBacktrackingState, next: ListBacktrackingState | null): LearningQuestion | null {
  const { values, partial, used = [] } = state;
  const position = state.active_index;
  const item = state.active_item;
  if (position === null || item === null || values[position] !== item || used.length !== values.length) return null;
  // With a repeated value, the view does not show which copy the permutation already holds.
  if (values.filter((value) => value === item).length !== 1 || used[position] !== partial.includes(item)) return null;
  const skip = used[position];
  const slot = partial.length + 1;
  const revealed = !skip ? step.type === "choose" && next?.active_index === position && sameItems(next.partial, [...partial, item])
    : position + 1 < values.length ? step.type === "try" && next?.active_index === position + 1 && next.depth === partial.length
      : step.type === "unchoose";
  if (!revealed) return null;
  return question("permutations", index, "choose-or-skip", `${item} is considered for position ${slot} of the permutation. What happens next?`,
    [`Choose ${item} for position ${slot}`, `Skip ${item}: it is already in the current permutation`], skip ? 1 : 0,
    skip ? `${item} is already in the current permutation (${partial.join(", ")}). A permutation uses each value once, so ${item} is skipped.`
      : partial.length === 0 ? `The permutation is still empty, so ${item} is chosen for position 1.`
        : `${item} is not in the current permutation (${partial.join(", ")}) yet, so it is chosen for position ${slot}.`);
}

function nextCandidateQuestion(index: number, step: BacktrackingStep, state: ListBacktrackingState, next: ListBacktrackingState | null): LearningQuestion | null {
  const { values, partial } = state;
  const removedIndex = state.active_index;
  const removed = state.active_item;
  if (removedIndex === null || removed === null || values[removedIndex] !== removed || hasDuplicates(values)) return null;
  const candidate = values[removedIndex + 1];
  // A value already in the permutation is considered and then skipped, which a learner may
  // not count as considering it; after the last value the search backtracks further. Neither is asked.
  if (candidate === undefined || partial.includes(candidate) ||
      step.type !== "try" || next?.active_index !== removedIndex + 1 || next.depth !== partial.length) return null;
  const slot = partial.length + 1;
  // The value just removed, and the first value, are what a restart or a retry would pick.
  const options = [...new Set([removedIndex + 1, removedIndex, 0, removedIndex + 2, ...values.keys()])]
    .filter((i) => i < values.length).slice(0, 4).sort((a, b) => a - b);
  return question("permutations", index, "next-candidate", `${removed} was removed from position ${slot}. Which value is considered next for position ${slot}?`,
    options.map((i) => values[i]), options.indexOf(removedIndex + 1),
    `The loop over input values for position ${slot} continues where it left off instead of starting over, so it moves on to the value after ${removed}: ${candidate}.`);
}

function completePermutationQuestion(index: number, step: BacktrackingStep, state: ListBacktrackingState, next: ListBacktrackingState | null): LearningQuestion | null {
  const { values, partial } = state;
  const item = state.active_item;
  if (item === null || partial.at(-1) !== item) return null;
  const complete = partial.length === values.length;
  const revealed = complete ? step.type === "solution_found" && sameItems(next?.generated_item, partial)
    : step.type === "try" && next?.active_index === 0 && next.depth === partial.length;
  if (!revealed) return null;
  const label = partial.join(", ");
  return question("permutations", index, "complete-or-extend", `${item} was chosen for position ${partial.length}. What happens next?`,
    [`Record ${label} as a complete permutation`, "Move on to fill the next position"], complete ? 0 : 1,
    complete ? `All ${values.length} input values are now in the permutation, so ${label} is complete and is recorded.`
      : `The permutation holds ${partial.length} of ${values.length} values, so it is not complete yet. The search moves on to position ${partial.length + 1}.`);
}

// A decide step is always followed by including the value, and a remove step by leaving it
// out. The pseudocode shows the first and the remove step's description states the second,
// so neither is asked.
export function subsetsQuestion(steps: Steps, index: number): LearningQuestion | null {
  const step = gridStep(steps[index]);
  const previous = gridStep(steps[index - 1]);
  const state = listState(previous);
  // With a repeated value, "include A" or "remove A" would not say which copy.
  if (!step || !previous || !state || hasDuplicates(state.values)) return null;
  const next = listState(step);
  if (previous.type === "choose" || (previous.type === "try" && state.decision === "exclude")) return nextDecisionQuestion(index, step, previous, state, next);
  if (previous.type === "solution_found") return afterRecordQuestion(index, step, state, next);
  return null;
}

function subsetName(items: readonly string[]): string {
  return items.length ? `the subset ${items.join(", ")}` : "the empty subset";
}

function nextDecisionQuestion(index: number, step: BacktrackingStep, previous: BacktrackingStep, state: ListBacktrackingState, next: ListBacktrackingState | null): LearningQuestion | null {
  const { values, partial } = state;
  const position = state.active_index;
  const item = state.active_item;
  const included = previous.type === "choose";
  if (position === null || item === null || values[position] !== item || included !== partial.includes(item)) return null;
  const following = values[position + 1];
  const revealed = following === undefined ? step.type === "solution_found" && sameItems(next?.generated_item, partial)
    : step.type === "try" && next?.decision === "decide" && next.active_index === position + 1;
  if (!revealed) return null;
  const subset = subsetName(partial);
  return question("subsets", index, "next-decision", `${item} was ${included ? "included in" : "left out of"} the current subset. What happens next?`,
    [following === undefined ? "Decide whether to include another value" : `Decide whether to include ${following}`, `Record ${subset}`],
    following === undefined ? 1 : 0,
    following === undefined ? `${item} is the last input value, so every value has been decided. The search records ${subset}.`
      : `${following} has not been decided yet, so the search decides whether to include it before recording anything.`);
}

// The search includes a value before it excludes it, so after a record it undoes the
// latest value in the subset: every value after it has had both branches explored.
function afterRecordQuestion(index: number, step: BacktrackingStep, state: ListBacktrackingState, next: ListBacktrackingState | null): LearningQuestion | null {
  const { values, partial } = state;
  if (!sameItems(state.generated_item, partial)) return null;
  const last = partial.at(-1);
  const revealed = last === undefined ? step.type === "done"
    : step.type === "unchoose" && next?.active_item === last && next.active_index === values.indexOf(last);
  if (!revealed) return null;
  const choices = [...new Set(partial.length > 1 ? [partial[0], last] : partial)].map((item) => `Remove ${item}`);
  const missing = values.filter((value) => !partial.includes(value)).at(-1);
  if (missing !== undefined) choices.push(`Include ${missing}`);
  choices.push("Finish: every subset has been recorded");
  let explanation: string;
  if (last === undefined) {
    explanation = `Every value is left out on this branch, and each value's include branch was explored before its exclude branch, so no decision is left to undo. All ${state.generated_count} subsets have been recorded.`;
  } else if (last === values.at(-1)) {
    explanation = `${last} is the last input value, and it was included on this branch. The search removes it to explore the branch that leaves it out.`;
  } else {
    explanation = `Every value after ${last} has already been both included and left out on this branch, so the latest decision left to undo is including ${last}. The search removes it to explore the branch that leaves it out.`;
  }
  return question("subsets", index, "after-record", `${capitalize(subsetName(partial))} was recorded. What happens next?`, choices,
    last === undefined ? choices.length - 1 : choices.indexOf(`Remove ${last}`), explanation);
}

const NO_SOLUTION = "Report that the puzzle has no solution";

type SudokuChoice = { cell: GridPosition; digit: string };

function sudokuResult(step: BacktrackingStep | null): SudokuResult | null {
  const result = step?.result;
  return result && "tried_value" in result ? result : null;
}

function isBoard(grid: readonly (readonly string[])[]): boolean {
  return grid.length === 9 && grid.every((row) => row.length === 9);
}

function sharedUnits([row, column]: GridPosition, [otherRow, otherColumn]: GridPosition): string[] {
  const units: string[] = [];
  if (row === otherRow) units.push("row");
  if (column === otherColumn) units.push("column");
  if (Math.floor(row / 3) === Math.floor(otherRow / 3) && Math.floor(column / 3) === Math.floor(otherColumn / 3)) units.push("box");
  return units;
}

function listText(items: readonly string[]): string {
  return items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function peers(cell: GridPosition): GridPosition[] {
  const cells: GridPosition[] = [];
  for (let row = 0; row < 9; row++) {
    for (let column = 0; column < 9; column++) {
      if (!same(cell, [row, column]) && sharedUnits(cell, [row, column]).length > 0) cells.push([row, column]);
    }
  }
  return cells;
}

// The solver always fills the first empty cell, so every cell before `cell` in reading order
// is filled, and the last one that is not a given holds its most recent choice. Returns
// null when there is none, and undefined when the board does not match that.
function lastChoice(givens: readonly (readonly string[])[], grid: readonly (readonly string[])[], [row, column]: GridPosition): SudokuChoice | null | undefined {
  for (let position = row * 9 + column - 1; position >= 0; position--) {
    const cell: GridPosition = [Math.floor(position / 9), position % 9];
    if (givens[cell[0]][cell[1]] !== ".") continue;
    const digit = grid[cell[0]][cell[1]];
    return /^[1-9]$/.test(digit) ? { cell, digit } : undefined;
  }
  return null;
}

function undoText(choice: SudokuChoice | null): string {
  return choice ? `Remove ${choice.digit} from ${cellName(choice.cell)}` : NO_SOLUTION;
}

function undoRevealed(step: BacktrackingStep, choice: SudokuChoice | null): boolean {
  const result = sudokuResult(step);
  return choice ? step.type === "remove" && same(step.active_cell, choice.cell) && result?.tried_value === choice.digit
    : step.type === "done" && result?.solved === false;
}

export function sudokuSolverQuestion(steps: Steps, index: number): LearningQuestion | null {
  const step = gridStep(steps[index]);
  const previous = gridStep(steps[index - 1]);
  // The first step shows the submitted puzzle, so its filled cells are the givens.
  const start = gridStep(steps[0]);
  if (!step || !previous || start?.type !== "try" || start.active_cell || !isBoard(start.grid) || !isBoard(previous.grid)) return null;
  if (previous.type === "dead_end" && sudokuResult(previous)?.tried_value === "9") return sudokuExhaustedQuestion(index, step, previous, start.grid);
  if (previous.type === "remove") return sudokuResumeQuestion(index, step, previous, start.grid);
  return step.type === "try" ? sudokuDigitQuestion(steps, index, step, previous) : null;
}

// Asked before the try step, which marks the conflicting cells.
function sudokuDigitQuestion(steps: Steps, index: number, step: BacktrackingStep, previous: BacktrackingStep): LearningQuestion | null {
  const cell = step.active_cell;
  const result = sudokuResult(step);
  const digit = result?.tried_value;
  if (!cell || !result || !digit) return null;
  const conflicts = peers(cell).filter(([row, column]) => previous.grid[row][column] === digit);
  const key = ([row, column]: readonly number[]) => row * 9 + column;
  const sorted = (cells: readonly (readonly number[])[]) => cells.map(key).sort((a, b) => a - b).join();
  const after = gridStep(steps[index + 1]);
  if (sorted(conflicts) !== sorted(result.conflicts) || !after || !same(after.active_cell, cell) ||
      after.type !== (conflicts.length ? "dead_end" : "place")) return null;
  const here = cellName(cell);
  return question("sudoku_solver", index, "digit-validity", `The solver tries ${digit} at ${here} next. Can ${digit} go there?`,
    [`Yes, ${digit} fits`, `No, ${digit} is already in its row, column, or box`], conflicts.length ? 1 : 0,
    conflicts.length ? `${digit} already appears at ${listText(conflicts.map((other) => `${cellName(other)} (same ${sharedUnits(cell, other).join(" and ")})`))}, so it cannot go here.`
      : `No other cell in row ${cell[0] + 1}, column ${cell[1] + 1}, or its 3×3 box holds ${digit}, so the solver places it.`);
}

function sudokuExhaustedQuestion(index: number, step: BacktrackingStep, previous: BacktrackingStep, givens: readonly (readonly string[])[]): LearningQuestion | null {
  const cell = previous.active_cell;
  const choice = cell ? lastChoice(givens, previous.grid, cell) : undefined;
  if (!cell || choice === undefined || !undoRevealed(step, choice)) return null;
  const here = cellName(cell);
  const choices = [`Try 1 at ${here} again`, `Leave ${here} empty and fill the next empty cell`, undoText(choice)];
  if (choice) choices.push(NO_SOLUTION);
  return question("sudoku_solver", index, "no-digit-fits", `9 conflicts at ${here}, so every digit from 1 to 9 has failed there. What happens next?`, choices, 2,
    choice ? `Every digit has failed at ${here} with the digits placed before it, so one of those choices must change. The solver backtracks to the most recent one: it removes ${choice.digit} from ${cellName(choice.cell)}, the last cell it filled. Givens never change.`
      : `The solver filled no cell before ${here}, since every earlier cell holds a given, so there is no earlier choice to undo. The solver reports that the puzzle has no solution.`);
}

function sudokuResumeQuestion(index: number, step: BacktrackingStep, previous: BacktrackingStep, givens: readonly (readonly string[])[]): LearningQuestion | null {
  const cell = previous.active_cell;
  const removed = sudokuResult(previous)?.tried_value;
  const choice = cell ? lastChoice(givens, previous.grid, cell) : undefined;
  if (!cell || !removed || !/^[1-9]$/.test(removed) || choice === undefined) return null;
  const here = cellName(cell);
  const choices = [`Try 1 at ${here} again`, `Leave ${here} empty and fill the next empty cell`, undoText(choice)];
  const prompt = `The branch with ${removed} at ${here} failed, so ${removed} was removed. What happens next?`;
  if (removed === "9") {
    if (!undoRevealed(step, choice)) return null;
    if (choice) choices.push(NO_SOLUTION);
    return question("sudoku_solver", index, "backtrack", prompt, choices, 2,
      `9 was the last digit, so every digit has now failed at ${here}. ` + (choice
        ? `The solver backtracks further: it removes ${choice.digit} from ${cellName(choice.cell)}, the last cell it filled before ${here}.`
        : `The solver filled no cell before it, since every earlier cell holds a given, so there is no earlier choice to undo: the puzzle has no solution.`));
  }
  const digit = String(Number(removed) + 1);
  if (step.type !== "try" || !same(step.active_cell, cell) || sudokuResult(step)?.tried_value !== digit) return null;
  return question("sudoku_solver", index, "backtrack", prompt, [`Try ${digit} at ${here}`, ...choices], 0,
    `The solver resumes at ${here} with the next digit, ${digit}. ${removed === "1" ? "1 has" : `Digits 1 to ${removed} have`} already been tried there with the cells before it unchanged, so it does not start over.`);
}

export const backtrackingStrategies: Record<string, LearningStrategy> = {
  maze_solver: mazeSolverQuestion,
  permutations: permutationsQuestion,
  subsets: subsetsQuestion,
  sudoku_solver: sudokuSolverQuestion,
};
