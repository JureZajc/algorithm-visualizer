import type { DynamicProgrammingCell, DynamicProgrammingStep, TablePosition } from "@/types/dynamic-programming";
import { question, type LearningQuestion, type LearningRunContext, type LearningStep, type LearningStrategy } from "./types";

export function fibonacciQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = steps[index];
  const previous = steps[index - 1];
  if (!step || !previous || !("related_cells" in step) || !("related_cells" in previous) ||
      !step.active_cell || step.active_cell[0] !== 0 || step.related_cells.length !== 2) return null;
  const k = step.active_cell[1];
  if (k < 2) return null;
  if (step.type === "compare") {
    const dependencies = step.related_cells.map(([, column]) => column).sort((a, b) => a - b);
    if (dependencies[0] !== k - 2 || dependencies[1] !== k - 1) return null;
    return question("fibonacci", index, "dependencies", `Which entries are read to compute F(${k})?`,
      [`F(${k - 2}) and F(${k - 1})`, `F(${k - 1}) and F(${k})`, `F(${k}) and F(${k + 1})`], 0,
      `The recurrence reads F(${k - 1}) and F(${k - 2}), the two preceding Fibonacci entries.`);
  }
  if (step.type !== "update" || previous.type !== "compare") return null;
  const answer = step.table[0]?.[k];
  const values = step.related_cells.map(([row, column]) => previous.table[row]?.[column]);
  if (typeof answer !== "number" || !values.every((value) => typeof value === "number")) return null;
  const [a, b] = values as number[];
  const choices = [...new Set([answer, a, b, Math.abs(a - b), answer + 1])].slice(0, 4).sort((x, y) => x - y);
  return question("fibonacci", index, "computed-value", `What value is stored in F(${k}) next?`,
    choices.map(String), choices.indexOf(answer), `The two preceding entries contain ${a} and ${b}. Their sum, ${answer}, is stored in F(${k}).`);
}

// The questions below name cells the way the table's state summary does: [row label, column label].
interface TableLabels { rows: readonly string[]; columns: readonly string[] }

function tableStep(step: LearningStep | undefined): DynamicProgrammingStep | null {
  return step && "table" in step && "related_cells" in step ? step : null;
}

function tableLabels(rows: readonly string[], columns: readonly string[], table: readonly (readonly DynamicProgrammingCell[])[]): TableLabels | null {
  return rows.length === table.length && table.every((row) => row.length === columns.length) ? { rows, columns } : null;
}

function cellName(labels: TableLabels, [row, column]: TablePosition) {
  return `[${labels.rows[row]}, ${labels.columns[column]}]`;
}

// Coin Change shows unreachable amounts as "inf".
function cellValue(table: readonly (readonly DynamicProgrammingCell[])[], [row, column]: TablePosition): number | null {
  const value = table[row]?.[column];
  return value === "inf" ? Infinity : typeof value === "number" ? value : null;
}

function samePosition(a: TablePosition | null, b: TablePosition | null) {
  return a !== null && b !== null && a[0] === b[0] && a[1] === b[1];
}

function byPosition(a: TablePosition, b: TablePosition) {
  return a[0] - b[0] || a[1] - b[1];
}

function sameCells(a: readonly TablePosition[], b: readonly TablePosition[]) {
  const key = (cells: readonly TablePosition[]) => [...cells].sort(byPosition).join(" ");
  return a.length === b.length && key(a) === key(b);
}

function showValue(value: number) {
  return value === Infinity ? "inf" : String(value);
}

// The answer and up to three distractors, in ascending order. Distractors that are not
// whole counts are dropped, and one equal to the answer is the answer.
function valueChoices(answer: number, distractors: readonly number[]) {
  const valid = (value: number) => value === Infinity || (Number.isInteger(value) && value >= 0);
  return [...new Set([answer, ...distractors.filter(valid)])].slice(0, 4).sort((a, b) => a - b);
}

function valueQuestion(algorithm: string, index: number, prompt: string, answer: number, distractors: readonly number[], explanation: string) {
  const choices = valueChoices(answer, distractors);
  return question(algorithm, index, "computed-value", prompt, choices.map(showValue), choices.indexOf(answer), explanation);
}

// The compare step that highlights a cell's inputs is followed by the step that stores its value.
function storedValueSteps(steps: readonly LearningStep[], index: number, types: readonly DynamicProgrammingStep["type"][]) {
  const step = tableStep(steps[index]);
  const previous = tableStep(steps[index - 1]);
  if (!step?.active_cell || !previous || previous.type !== "compare" || !types.includes(step.type) ||
      !samePosition(step.active_cell, previous.active_cell)) return null;
  return { step, previous, cell: step.active_cell };
}

// Asked at the compare step that highlights the cells a value is read from, while the
// learner still sees the previous cell. Distractors with a cell outside the table, or on
// the cell being filled, are not offered. The answer has the same shape at every cell, so
// sorted choices would always put it in the same place: they are rotated by the cell's position.
function dependencyQuestion(algorithm: string, index: number, step: DynamicProgrammingStep, labels: TableLabels,
  expected: readonly TablePosition[], distractors: readonly (readonly TablePosition[])[], explanation: string) {
  const active = step.active_cell;
  if (step.type !== "compare" || !active || !sameCells(step.related_cells, expected)) return null;
  const inside = (cell: TablePosition) => cell[0] >= 0 && cell[1] >= 0 && cell[0] < step.table.length &&
    cell[1] < (step.table[0]?.length ?? 0) && !samePosition(cell, active);
  const options: TablePosition[][] = [];
  for (const cells of [expected, ...distractors]) {
    if (cells.every(inside) && !options.some((other) => sameCells(other, cells))) options.push([...cells].sort(byPosition));
  }
  const sorted = options.slice(0, 4).sort((a, b) => byPosition(a[0], b[0]) || a.length - b.length || byPosition(a[a.length - 1], b[b.length - 1]));
  const shift = (active[0] + active[1]) % sorted.length;
  const selected = [...sorted.slice(shift), ...sorted.slice(0, shift)];
  const describe = (cells: readonly TablePosition[]) => cells.length === 1 ? `Only ${cellName(labels, cells[0])}`
    : cells.map((cell) => cellName(labels, cell)).join(" and ");
  return question(algorithm, index, "dependencies", `Which cells are read to fill ${cellName(labels, active)}?`,
    selected.map(describe), selected.findIndex((cells) => sameCells(cells, expected)), explanation);
}

export function uniquePathsQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = tableStep(steps[index]);
  if (!step?.active_cell) return null;
  const labels = tableLabels(step.table.map((_, row) => `Row ${row}`), (step.table[0] ?? []).map((_, column) => `Col ${column}`), step.table);
  const [row, column] = step.active_cell;
  if (!labels || row < 1 || column < 1) return null;
  const above: TablePosition = [row - 1, column];
  const left: TablePosition = [row, column - 1];
  const diagonal: TablePosition = [row - 1, column - 1];
  if (step.type === "compare") {
    return dependencyQuestion("unique_paths", index, step, labels, [above, left], [[diagonal, above], [diagonal, left], [left]],
      `A path enters ${cellName(labels, step.active_cell)} either from the cell above, ${cellName(labels, above)}, or from the cell to its left, ${cellName(labels, left)}. Their counts are added.`);
  }
  const stored = storedValueSteps(steps, index, ["update"]);
  if (!stored) return null;
  const fromAbove = cellValue(stored.previous.table, above);
  const fromLeft = cellValue(stored.previous.table, left);
  if (fromAbove === null || fromLeft === null) return null;
  const answer = fromAbove + fromLeft;
  if (cellValue(step.table, stored.cell) !== answer) return null;
  return valueQuestion("unique_paths", index, `How many paths are stored in ${cellName(labels, stored.cell)} next?`, answer,
    [fromAbove * fromLeft, fromAbove, fromLeft, answer + 1].filter((value) => value > 0),
    `${cellName(labels, above)} is reached by ${fromAbove} ${fromAbove === 1 ? "path" : "paths"} and ${cellName(labels, left)} by ${fromLeft}. Every path arrives from one of them, so ${fromAbove} + ${fromLeft} = ${answer} paths are stored.`);
}

function listing(values: readonly (number | string)[]) {
  return values.length < 2 ? values.join("") : `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
}

// The table holds only counts. Its row labels name the coins, which the steps lack, so
// Coin Change needs the run's input.
export function coinChangeQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const step = tableStep(steps[index]);
  const input = context.dynamicProgrammingInput;
  if (!step?.active_cell || !input || !("coins" in input)) return null;
  const { coins } = input;
  // A repeated coin labels two rows alike, and "without coin 2" would not say which one is meant.
  if (new Set(coins).size !== coins.length) return null;
  const labels = tableLabels(["No coins", ...coins.map((coin) => `Coin ${coin}`)],
    Array.from({ length: input.amount + 1 }, (_, amount) => `Amount ${amount}`), step.table);
  const [row, amount] = step.active_cell;
  const coin = coins[row - 1];
  if (!labels || coin === undefined || amount < 1) return null;
  const above: TablePosition = [row - 1, amount];
  const reused: TablePosition = [row, amount - coin];
  const fits = coin <= amount;
  if (step.type === "compare") {
    return dependencyQuestion("coin_change", index, step, labels, fits ? [above, reused] : [above],
      fits ? [[above, [row - 1, amount - coin]], [above, [row, amount - 1]], [above]]
        : [[above, [row, amount - 1]], [[row - 1, amount - 1], above], [[row, amount - 1]]],
      fits ? `${cellName(labels, above)} is the fewest coins for amount ${amount} without coin ${coin}. Using coin ${coin} adds one coin to the fewest for amount ${amount} − ${coin} = ${amount - coin}. That cell, ${cellName(labels, reused)}, is in the same row because a coin can be used more than once.`
        : `Coin ${coin} is larger than amount ${amount}, so it cannot be used. Only the count without it, ${cellName(labels, above)}, is read.`);
  }
  const stored = storedValueSteps(steps, index, ["choose", "skip"]);
  if (!stored) return null;
  const without = cellValue(stored.previous.table, above);
  const remainder = fits ? cellValue(stored.previous.table, reused) : Infinity;
  if (without === null || remainder === null) return null;
  const withCoin = remainder + 1;
  const answer = Math.min(without, withCoin);
  if (cellValue(step.table, stored.cell) !== answer || step.type !== (withCoin < without ? "choose" : "skip")) return null;
  const allowed = coins.slice(0, row);
  const withoutText = without === Infinity ? `Without coin ${coin}, amount ${amount} cannot be made: the cell above is inf.`
    : `Without coin ${coin}, the cell above needs ${without}.`;
  const withText = remainder === Infinity ? `Amount ${amount - coin} cannot be made in this row, so using coin ${coin} gives inf.`
    : `Using coin ${coin} takes one coin more than amount ${amount - coin} needs in this row: ${remainder} + 1 = ${withCoin}.`;
  const conclusion = answer === Infinity ? "Both options are inf, so the cell stays inf."
    : withCoin === without ? `Both give ${answer}, so ${answer} is stored.` : `The smaller count, ${answer}, is stored.`;
  return valueQuestion("coin_change", index,
    `The active cell ${cellName(labels, stored.cell)} holds the fewest coins that make amount ${amount} from ${allowed.length === 1 ? "coin" : "coins"} ${listing(allowed)}. Which value is stored there?`,
    answer, [without, withCoin, remainder, answer + 1, answer - 1, 1, 2],
    fits ? `${withoutText} ${withText} ${conclusion}`
      : `Coin ${coin} is larger than amount ${amount}, so it cannot be used. The cell keeps ${showValue(without)} from the cell above.`);
}

// The row labels show each item's weight but not its value, so the prompts state the value.
export function knapsackQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const step = tableStep(steps[index]);
  const input = context.dynamicProgrammingInput;
  if (!step?.active_cell || !input || !("weights" in input) || input.values.length !== input.weights.length) return null;
  const labels = tableLabels(["0 items", ...input.weights.map((weight, item) => `Item ${item + 1} w${weight}`)],
    Array.from({ length: input.capacity + 1 }, (_, capacity) => `Cap ${capacity}`), step.table);
  const [item, capacity] = step.active_cell;
  const weight = input.weights[item - 1];
  const worth = input.values[item - 1];
  // Weights are positive, so nothing fits at capacity 0 and every such cell stores 0.
  if (!labels || weight === undefined || worth === undefined || capacity < 1) return null;
  const above: TablePosition = [item - 1, capacity];
  const rest: TablePosition = [item - 1, capacity - weight];
  const fits = weight <= capacity;
  const tooHeavy = `Item ${item} weighs ${weight}, more than capacity ${capacity}, so it cannot be taken.`;
  if (step.type === "compare") {
    return dependencyQuestion("knapsack", index, step, labels, fits ? [above, rest] : [above],
      fits ? [[above, [item, capacity - weight]], [above, [item - 1, capacity - 1]], [above]]
        : [[above, [item, capacity - 1]], [[item - 1, capacity - 1], above], [[item, capacity - 1]]],
      fits ? `Skipping item ${item} keeps ${cellName(labels, above)}. Taking it adds its value to the best at capacity ${capacity} − ${weight} = ${capacity - weight} without it, ${cellName(labels, rest)}. That cell is in the row above because each item can be taken only once.`
        : `${tooHeavy} Only ${cellName(labels, above)} is read.`);
  }
  const stored = storedValueSteps(steps, index, ["choose", "skip"]);
  if (!stored) return null;
  const skipValue = cellValue(stored.previous.table, above);
  const restValue = fits ? cellValue(stored.previous.table, rest) : null;
  if (skipValue === null || (fits && restValue === null)) return null;
  const takeValue = restValue === null ? null : restValue + worth;
  const taken = takeValue !== null && takeValue > skipValue;
  const answer = taken ? takeValue : skipValue;
  if (cellValue(step.table, stored.cell) !== answer || step.type !== (taken ? "choose" : "skip")) return null;
  const itemText = `Item ${item} weighs ${weight} and is worth ${worth}.`;
  const options = takeValue === null ? "" : `Skipping keeps ${skipValue} from the cell above. Taking it adds ${worth} to ${restValue}, the best at capacity ${capacity - weight} without it, for ${takeValue}.`;
  // Taking and skipping can give the same value, and an item that does not fit leaves no
  // choice. Both cases ask for the stored value instead.
  if (takeValue !== null && takeValue !== skipValue) {
    return question("knapsack", index, "take-or-skip", `${itemText} Does the best value at capacity ${capacity} take item ${item} or skip it?`,
      [`Take item ${item}`, `Skip item ${item}`], taken ? 0 : 1,
      `${options} ${taken ? `${takeValue} is more than ${skipValue}, so item ${item} is taken.` : `${takeValue} is less than ${skipValue}, so item ${item} is skipped.`}`);
  }
  return valueQuestion("knapsack", index, `${itemText} What best value is stored in the active cell ${cellName(labels, stored.cell)}?`, answer,
    [answer + worth, restValue ?? worth, worth, answer + 1, answer - 1],
    takeValue === null ? `${tooHeavy} The cell keeps ${skipValue} from the cell above.` : `${options} Both give ${answer}, so ${answer} is stored.`);
}

// LCS and Edit Distance label rows with the first string's characters and columns with the second's.
function textPairLabels(context: LearningRunContext, table: readonly (readonly DynamicProgrammingCell[])[]) {
  const input = context.dynamicProgrammingInput;
  if (!input || !("text_a" in input)) return null;
  const labels = tableLabels(["empty", ...input.text_a.split("")], ["empty", ...input.text_b.split("")], table);
  return labels && { labels, first: input.text_a, second: input.text_b };
}

// Characters are compared as the labels split them, by UTF-16 unit.
function isSubsequence(text: string, of: string) {
  let position = 0;
  for (let index = 0; index < of.length && position < text.length; index++) if (of[index] === text[position]) position++;
  return position === text.length;
}

export function lcsQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const step = tableStep(steps[index]);
  const run = step && textPairLabels(context, step.table);
  if (!step || !run) return null;
  if (step.type === "done") return lcsResultQuestion(steps, index, step, run.first, run.second);
  const stored = storedValueSteps(steps, index, ["update", "choose"]);
  if (!stored) return null;
  const [row, column] = stored.cell;
  const a = run.labels.rows[row];
  const b = run.labels.columns[column];
  const match = step.type === "update";
  const diagonal: TablePosition = [row - 1, column - 1];
  const above: TablePosition = [row - 1, column];
  const left: TablePosition = [row, column - 1];
  if (row < 1 || column < 1 || match !== (a === b) || !sameCells(step.related_cells, match ? [diagonal] : [above, left])) return null;
  const fromDiagonal = cellValue(stored.previous.table, diagonal);
  const fromAbove = cellValue(stored.previous.table, above);
  const fromLeft = cellValue(stored.previous.table, left);
  if (fromDiagonal === null || fromAbove === null || fromLeft === null) return null;
  const larger = Math.max(fromAbove, fromLeft);
  const answer = match ? fromDiagonal + 1 : larger;
  if (cellValue(step.table, stored.cell) !== answer) return null;
  return valueQuestion("lcs", index, `The active cell ${cellName(run.labels, stored.cell)} compares '${a}' with '${b}'. Which LCS length is stored there?`, answer,
    [match ? larger : fromDiagonal + 1, fromDiagonal, answer + 1, Math.min(fromAbove, fromLeft), answer - 1],
    match ? `'${a}' matches '${b}', so the cell extends the diagonal: ${fromDiagonal} + 1 = ${answer}.`
      : `'${a}' and '${b}' differ, so the cell keeps the larger of the cell above (${fromAbove}) and the cell to the left (${fromLeft}): ${answer}.`);
}

// Asked as the run ends, with the full table in view. The two strings can share several
// longest common subsequences, so no distractor is one: each is shorter, or does not
// appear in order in both strings.
function lcsResultQuestion(steps: readonly LearningStep[], index: number, step: DynamicProgrammingStep, first: string, second: string) {
  const previous = tableStep(steps[index - 1]);
  const result = step.result;
  const last: TablePosition = [first.length, second.length];
  if (!previous || typeof result !== "string" || result.length === 0 || !samePosition(previous.active_cell, last) ||
      cellValue(previous.table, last) !== result.length || !isSubsequence(result, first) || !isSubsequence(result, second)) return null;
  const length = result.length;
  const isLongest = (text: string) => text.length === length && isSubsequence(text, first) && isSubsequence(text, second);
  const candidates = [result.slice(0, -1), first.slice(0, length), second.slice(0, length), first.slice(-length), second.slice(-length),
    first.slice(0, length + 1), second.slice(0, length + 1), [...result].reverse().join("")];
  const distractors = [...new Set(candidates)].filter((text) => text !== "" && text !== result && !isLongest(text)).slice(0, 3);
  const choices = [result, ...distractors].sort((x, y) => x < y ? -1 : x > y ? 1 : 0);
  return question("lcs", index, "lcs-string", `The table is full. Which string is a longest common subsequence of '${first}' and '${second}'?`,
    choices.map((text) => `'${text}'`), choices.indexOf(result),
    `The bottom-right cell holds ${length}, the length of a longest common subsequence. '${result}' has ${length} ${length === 1 ? "character" : "characters"} and appears in order in both strings. The other choices are shorter or do not appear in order in both.`);
}

// Rows hold the source's characters and columns the target's. Deleting a source character
// comes from the cell above, inserting a target character from the cell to the left, and
// replacing or keeping a character from the diagonal.
export function editDistanceQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const stored = storedValueSteps(steps, index, ["skip", "choose"]);
  const run = stored && textPairLabels(context, stored.step.table);
  if (!stored || !run) return null;
  const { step, previous, cell } = stored;
  const [row, column] = cell;
  const a = run.labels.rows[row];
  const b = run.labels.columns[column];
  const match = step.type === "skip";
  const diagonal: TablePosition = [row - 1, column - 1];
  const above: TablePosition = [row - 1, column];
  const left: TablePosition = [row, column - 1];
  if (row < 1 || column < 1 || match !== (a === b) || !sameCells(step.related_cells, match ? [diagonal] : [above, left, diagonal])) return null;
  const fromDiagonal = cellValue(previous.table, diagonal);
  const fromAbove = cellValue(previous.table, above);
  const fromLeft = cellValue(previous.table, left);
  if (fromDiagonal === null || fromAbove === null || fromLeft === null) return null;
  const options = [
    { choice: `Delete '${a}' (cell above + 1)`, name: `Deleting '${a}'`, cost: fromAbove + 1, valid: true },
    { choice: `Insert '${b}' (cell to the left + 1)`, name: `Inserting '${b}'`, cost: fromLeft + 1, valid: true },
    // Replacing a character with itself is never cheapest, so it is only offered when they differ.
    ...match ? [] : [{ choice: `Replace '${a}' with '${b}' (diagonal + 1)`, name: `Replacing '${a}' with '${b}'`, cost: fromDiagonal + 1, valid: true }],
    { choice: `Keep '${a}' (diagonal, no edit)`, name: `Keeping '${a}'`, cost: fromDiagonal, valid: match },
  ];
  const answer = Math.min(...options.filter((option) => option.valid).map((option) => option.cost));
  if (cellValue(step.table, cell) !== answer) return null;
  const prompt = `The active cell ${cellName(run.labels, cell)} compares source '${a}' with target '${b}'.`;
  const keeping = `'${a}' matches '${b}', so keeping it costs the diagonal, ${fromDiagonal}. Deleting would cost ${fromAbove + 1} and inserting ${fromLeft + 1}`;
  const cheapest = options.filter((option) => option.valid && option.cost === answer);
  // When two edits tie for the lowest cost, either could be called the right one, so the
  // question asks for the cost instead.
  if (cheapest.length === 1) {
    const [winner] = cheapest;
    return question("edit_distance", index, "edit-operation", `${prompt} Which edit gives its lowest cost?`,
      options.map((option) => option.choice), options.indexOf(winner),
      match ? `${keeping}, so keeping is cheapest and ${answer} is stored.`
        : `'${a}' and '${b}' differ. Deleting costs ${fromAbove} + 1 = ${fromAbove + 1}, inserting ${fromLeft} + 1 = ${fromLeft + 1}, and replacing ${fromDiagonal} + 1 = ${fromDiagonal + 1}. ${winner.name} is cheapest, so ${answer} is stored.`);
  }
  return valueQuestion("edit_distance", index, `${prompt} What cost is stored there?`, answer,
    [match ? fromDiagonal + 1 : fromDiagonal, fromAbove + 1, fromLeft + 1, answer + 1, answer - 1],
    match ? `${keeping}. Neither is cheaper, so ${answer} is stored.`
      : `'${a}' and '${b}' differ, so the cost is one more than the cheapest of the cell above (${fromAbove}), the cell to the left (${fromLeft}) and the diagonal (${fromDiagonal}): ${answer}.`);
}

export const dynamicProgrammingStrategies: Record<string, LearningStrategy> = {
  coin_change: coinChangeQuestion,
  edit_distance: editDistanceQuestion,
  knapsack: knapsackQuestion,
  lcs: lcsQuestion,
  unique_paths: uniquePathsQuestion,
};
