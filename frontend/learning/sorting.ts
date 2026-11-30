import type { ArrayAlgorithmStep } from "@/types/algorithm";
import { question, type LearningQuestion, type LearningStep, type LearningStrategy } from "./types";

type ArrayStep = ArrayAlgorithmStep;

function arrayStep(steps: readonly LearningStep[], index: number): ArrayStep | null {
  const step = steps[index];
  return step && "array" in step ? step : null;
}

// True when the step has this type and exactly these indices, in order.
function isStep(step: ArrayStep | null, type: ArrayStep["type"], ...indices: number[]): step is ArrayStep {
  return step !== null && step.type === type && step.indices.length === indices.length && step.indices.every((value, i) => value === indices[i]);
}

function span(from: number, to: number) {
  return from === to ? `index ${from}` : `indices ${from} to ${to}`;
}

function pairText(values: readonly number[], [left, right]: readonly [number, number]) {
  return `indices ${left} and ${right} (${values[left]} and ${values[right]})`;
}

export const sortingStrategies: Record<string, LearningStrategy> = {
  merge_sort: mergeSortQuestion,
  quick_sort: quickSortQuestion,
};

// Merge Sort records every comparison of a merge before it writes the merged values
// back, so the array stays unchanged while two runs are compared.
function mergeSortQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = arrayStep(steps, index);
  const previous = arrayStep(steps, index - 1);
  if (!step || !previous) return null;
  if (previous.type === "compare") return mergeCompareQuestion(steps, index, previous, step);
  if (previous.type === "partition") return mergeSplitQuestion(index, previous, step);
  return null;
}

// The runs a merge comparison belongs to. The merge's first comparison pairs the first
// value of each run, and the split that created the runs records where the right one ends.
function mergeRuns(steps: readonly LearningStep[], compareIndex: number) {
  let first = compareIndex;
  while (arrayStep(steps, first - 1)?.type === "compare") first--;
  const opening = arrayStep(steps, first);
  if (!opening || opening.indices.length !== 2) return null;
  const [left, rightStart] = opening.indices;
  const middle = rightStart - 1;
  for (let k = first - 1; k >= 0; k--) {
    const split = arrayStep(steps, k);
    if (split?.type === "partition" && split.indices.length === 3 && split.indices[0] === left && split.indices[1] === middle) {
      return { left, middle, right: split.indices[2] };
    }
  }
  return null;
}

function mergeCompareQuestion(steps: readonly LearningStep[], index: number, previous: ArrayStep, step: ArrayStep) {
  const runs = mergeRuns(steps, index - 1);
  if (!runs || previous.indices.length !== 2) return null;
  const { left, middle, right } = runs;
  const [a, b] = previous.indices;
  const values = previous.array;
  const x = values[a];
  const y = values[b];
  // Equal values are taken from the left run first, a tie-break the learner cannot see.
  if (a < left || a > middle || b <= middle || b > right || x === undefined || y === undefined || x === y) return null;
  const nextLeft: [number, number] | null = a < middle ? [a + 1, b] : null;
  const nextRight: [number, number] | null = b < right ? [a, b + 1] : null;
  const takesLeft = x < y;
  const expected = takesLeft ? nextLeft : nextRight;
  if (expected ? !isStep(step, "compare", ...expected) : !isStep(step, "overwrite", left)) return null;
  const pairs = [nextLeft, nextRight].filter((pair) => pair !== null);
  const stop = "Stop comparing and write the merged values back";
  const choices = [...pairs.map((pair) => `Compare ${pairText(values, pair)}`), stop];
  const [taken, kept] = takesLeft ? [x, y] : [y, x];
  const run = takesLeft ? "left" : "right";
  let explanation = `${taken} is smaller than ${kept}, so Merge Sort takes ${taken}. `;
  if (expected) {
    const [p, q] = expected;
    explanation += `It compares the next value in the ${run} run, ${takesLeft ? `${values[p]} at index ${p}` : `${values[q]} at index ${q}`}, with ${kept}.`;
  } else {
    explanation += `That was the last value in the ${run} run, so no comparisons remain. The rest of the other run follows in order, and Merge Sort writes the merged values back from index ${left}.`;
  }
  return question("merge_sort", index, "merge-compare",
    `Merge Sort is merging the sorted runs at ${span(left, middle)} and ${span(middle + 1, right)}. It compared ${x} at index ${a} with ${y} at index ${b}. What happens next?`,
    choices, expected ? pairs.indexOf(expected) : choices.indexOf(stop), explanation);
}

function mergeSplitQuestion(index: number, previous: ArrayStep, step: ArrayStep) {
  if (previous.indices.length !== 3) return null;
  const [left, middle, right] = previous.indices;
  // A left half of one value needs no split, so the next step would not be one.
  if (middle <= left || right <= middle || !isStep(step, "partition", left, Math.floor((left + middle) / 2), middle)) return null;
  const choices = [`Split ${span(left, middle)}`, ...(right - middle > 1 ? [`Split ${span(middle + 1, right)}`] : []),
    `Merge ${span(left, middle)} with ${span(middle + 1, right)}`];
  return question("merge_sort", index, "split-order",
    `Merge Sort just split ${span(left, right)} at index ${middle}. What does it do next?`, choices, 0,
    `Merge Sort sorts the left half completely before the right half. Indices ${left} to ${middle} hold ${middle - left + 1} values, so they are split next. The halves are merged only once both are sorted.`);
}

// Quick Sort partitions with the last value of a range as its pivot. Values no larger
// than the pivot are swapped to the front of the range, in order, and the pivot then
// moves to the first index after them.
function quickSortQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = arrayStep(steps, index);
  const previous = arrayStep(steps, index - 1);
  if (!step || !previous) return null;
  return pivotPositionQuestion(steps, index, previous, step) ?? partitionSwapQuestion(steps, index, previous, step);
}

// The range being partitioned: the partition step that opened it holds its first and last index.
function partitionRange(steps: readonly LearningStep[], from: number, high: number) {
  for (let k = from; k >= 0; k--) {
    const opening = arrayStep(steps, k);
    if (opening?.type === "partition") return opening.indices.length === 2 && opening.indices[1] === high ? { low: opening.indices[0] } : null;
  }
  return null;
}

function pivotPositionQuestion(steps: readonly LearningStep[], index: number, previous: ArrayStep, step: ArrayStep) {
  // The pivot either swaps into place or, when every value is smaller, stays where it is.
  let target: number;
  let high: number;
  if (step.type === "swap" && step.indices.length === 2) [target, high] = step.indices;
  else if (step.type === "partition" && step.indices.length === 1) target = high = step.indices[0];
  else return null;
  // Every other value has been compared: the last comparison, possibly followed by its swap, came just before.
  const lastCompare = previous.type === "swap" ? arrayStep(steps, index - 2) : previous;
  if (!isStep(lastCompare, "compare", high - 1, high) || (previous.type === "swap" && previous.indices[1] !== high - 1)) return null;
  const range = partitionRange(steps, index - 1, high);
  if (!range) return null;
  const { low } = range;
  const values = previous.array;
  const pivot = values[high];
  const others = values.slice(low, high);
  // Values equal to the pivot join the left part, a rule the learner cannot see.
  if (pivot === undefined || others.includes(pivot)) return null;
  const smaller = others.filter((value) => value < pivot).length;
  if (low + smaller !== target || (target !== high && step.array[target] !== pivot)) return null;
  const candidates = [target, target - 1, target + 1, high, low, target - 2, target + 2].filter((i) => i >= low && i <= high);
  const choices = [...new Set(candidates)].slice(0, 4).sort((a, b) => a - b);
  const single = high - low === 1;
  let explanation: string;
  if (smaller === 0) {
    explanation = `${single ? `${values[low]} at index ${low} is larger than ${pivot}` : `No value in ${span(low, high - 1)} is smaller than ${pivot}`}, so the pivot moves to the front of the range, index ${low}.`;
  } else if (target === high) {
    explanation = `${single ? `${values[low]} at index ${low} is` : `Every value in ${span(low, high - 1)} is`} smaller than ${pivot}, so the pivot stays at index ${high}.`;
  } else {
    explanation = `${smaller === 1 ? "1 value in the range is" : `${smaller} values in the range are`} smaller than ${pivot} and ${smaller === 1 ? "fills" : "fill"} ${span(low, target - 1)}, so the pivot moves to index ${target}, between the smaller and the larger values.`;
  }
  return question("quick_sort", index, "pivot-position",
    `Quick Sort is partitioning ${span(low, high)} around pivot ${pivot} at index ${high}, and every other value in the range has been compared with it. At which index does the pivot end up?`,
    choices.map((i) => `Index ${i}`), choices.indexOf(target), explanation);
}

function partitionSwapQuestion(steps: readonly LearningStep[], index: number, previous: ArrayStep, step: ArrayStep) {
  if (previous.type !== "compare" || previous.indices.length !== 2) return null;
  const [current, high] = previous.indices;
  const range = current < high ? partitionRange(steps, index - 1, high) : null;
  if (!range) return null;
  const { low } = range;
  const values = previous.array;
  const pivot = values[high];
  const value = values[current];
  if (pivot === undefined || value === undefined || values.slice(low, current + 1).includes(pivot)) return null;
  // The left part ends where the first value larger than the pivot sits.
  const boundary = low + values.slice(low, current).filter((other) => other < pivot).length;
  if (!values.slice(low, boundary).every((other) => other < pivot) || !values.slice(boundary, current).every((other) => other > pivot)) return null;
  // With no larger value yet, a smaller value stays put too, and the next step would not tell the cases apart.
  if (boundary === current) return null;
  const swaps = value < pivot;
  const revealed = swaps ? isStep(step, "swap", boundary, current)
    : isStep(step, "compare", current + 1, high) || (current + 1 === high && isStep(step, "swap", boundary, high));
  if (!revealed) return null;
  return question("quick_sort", index, "partition-swap",
    `Quick Sort is partitioning ${span(low, high)} around pivot ${pivot} at index ${high}. ${value} at index ${current} was just compared with the pivot. What happens next?`,
    [`Swap ${value} with ${values[boundary]} at index ${boundary}`, `Leave ${value} at index ${current}`], swaps ? 0 : 1,
    swaps ? `${value} is smaller than the pivot, so it belongs in the left part. ${values[boundary]} at index ${boundary} is the first value larger than the pivot, so Quick Sort swaps the two and the left part grows by one.`
      : `${value} is larger than the pivot, so it stays in the right part and Quick Sort moves on.`);
}
