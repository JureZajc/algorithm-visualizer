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
