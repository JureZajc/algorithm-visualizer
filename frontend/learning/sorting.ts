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

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function afterSwaps(swaps: number) {
  return swaps === 0 ? "without a swap" : swaps === 1 ? "after 1 swap" : `after ${swaps} swaps`;
}

export const sortingStrategies: Record<string, LearningStrategy> = {
  merge_sort: mergeSortQuestion,
  quick_sort: quickSortQuestion,
  heap_sort: heapSortQuestion,
  shell_sort: shellSortQuestion,
  cocktail_shaker_sort: cocktailShakerSortQuestion,
  gnome_sort: gnomeSortQuestion,
  comb_sort: combSortQuestion,
  counting_sort: countingSortQuestion,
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
const EQUAL_RULE = " Values equal to the pivot go to its left, like smaller ones.";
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
  if (pivot === undefined) return null;
  const left = others.filter((value) => value <= pivot).length;
  if (low + left !== target || (target !== high && step.array[target] !== pivot)) return null;
  const candidates = [target, target - 1, target + 1, high, low, target - 2, target + 2].filter((i) => i >= low && i <= high);
  const choices = [...new Set(candidates)].slice(0, 4).sort((a, b) => a - b);
  const single = high - low === 1;
  // A value equal to the pivot also joins the left part, so the prompt says so when the range holds one.
  const ties = others.includes(pivot);
  const belongs = ties ? "no larger than" : "smaller than";
  let explanation: string;
  if (left === 0) {
    explanation = `${single ? `${values[low]} at index ${low} is larger than ${pivot}` : `No value in ${span(low, high - 1)} is smaller than ${pivot}`}, so the pivot moves to the front of the range, index ${low}.`;
  } else if (target === high) {
    explanation = `${single ? `${values[low]} at index ${low} is` : `Every value in ${span(low, high - 1)} is`} ${belongs} ${pivot}, so the pivot stays at index ${high}.`;
  } else {
    explanation = `${left === 1 ? "1 value in the range is" : `${left} values in the range are`} ${belongs} ${pivot} and ${left === 1 ? "fills" : "fill"} ${span(low, target - 1)}, so the pivot moves to index ${target}, between ${left === 1 ? "it" : "them"} and the larger values.`;
  }
  return question("quick_sort", index, "pivot-position",
    `Quick Sort is partitioning ${span(low, high)} around pivot ${pivot} at index ${high}, and every other value in the range has been compared with it.${ties ? EQUAL_RULE : ""} At which index does the pivot end up?`,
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
  if (pivot === undefined || value === undefined) return null;
  // The left part ends where the first value larger than the pivot sits.
  const boundary = low + values.slice(low, current).filter((other) => other <= pivot).length;
  if (!values.slice(low, boundary).every((other) => other <= pivot) || !values.slice(boundary, current).every((other) => other > pivot)) return null;
  // With no larger value yet, a smaller value stays put too, and the next step would not tell the
  // cases apart. Swapping two equal values would look the same as leaving them.
  if (boundary === current || values[boundary] === value) return null;
  const swaps = value <= pivot;
  const equal = value === pivot;
  const revealed = swaps ? isStep(step, "swap", boundary, current)
    : isStep(step, "compare", current + 1, high) || (current + 1 === high && isStep(step, "swap", boundary, high));
  if (!revealed) return null;
  return question("quick_sort", index, "partition-swap",
    `Quick Sort is partitioning ${span(low, high)} around pivot ${pivot} at index ${high}. ${value} at index ${current} was just compared with the pivot.${equal ? EQUAL_RULE : ""} What happens next?`,
    [`Swap ${value} with ${values[boundary]} at index ${boundary}`, `Leave ${value} at index ${current}`], swaps ? 0 : 1,
    swaps ? `${value} is ${equal ? "equal to" : "smaller than"} the pivot, so it belongs in the left part. ${values[boundary]} at index ${boundary} is the first value larger than the pivot, so Quick Sort swaps the two and the left part grows by one.`
      : `${value} is larger than the pivot, so it stays in the right part and Quick Sort moves on.`);
}

// Heap Sort restores the heap below a root by comparing the root with its left child,
// then the larger of the two with the right child, and swapping the root with the
// largest. Moving the maximum to the end is a swap of index 0 followed by restoring
// the heap below index 0.
function heapSortQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = arrayStep(steps, index);
  const previous = arrayStep(steps, index - 1);
  if (!step || !previous) return null;
  return extractMaxQuestion(steps, index, previous, step) ?? siftDownQuestion(steps, index, previous, step);
}

function extractMaxQuestion(steps: readonly LearningStep[], index: number, previous: ArrayStep, step: ArrayStep) {
  // A swap that restores a heap is followed by restoring the heap below the child it moved to,
  // never below index 0.
  if (step.type !== "swap" || step.indices.length !== 2 || step.indices[0] !== 0 || !isStep(arrayStep(steps, index + 1), "heapify", 0)) return null;
  const last = step.indices[1];
  const values = previous.array;
  const heap = values.slice(0, last + 1);
  const maximum = values[0];
  if (last < 1 || maximum === undefined || heap.some((value) => value > maximum) || step.array[last] !== maximum || step.array[0] !== values[last]) return null;
  // Equal values would make two choices name the same value.
  const others = [last, 1, 2, ...heap.keys()].filter((i) => i > 0 && i <= last && values[i] !== maximum);
  const distractors = [...new Set(others)].filter((i, k, list) => list.findIndex((j) => values[j] === values[i]) === k).slice(0, 3);
  const choices = [0, ...distractors].sort((a, b) => values[a] - values[b]);
  return question("heap_sort", index, "extract-max",
    `The max heap holds ${span(0, last)}. Which value does Heap Sort move to index ${last} next?`,
    choices.map((i) => `${values[i]} at index ${i}`), choices.indexOf(0),
    `A max heap keeps its largest value at the root, index 0. Heap Sort swaps ${maximum} with the last heap value, ${values[last]} at index ${last}, so ${maximum} reaches its final position and the heap shrinks by one.`);
}

function siftDownQuestion(steps: readonly LearningStep[], index: number, previous: ArrayStep, step: ArrayStep) {
  // The comparisons that follow a heapify step show which children are inside the heap.
  if (previous.type !== "compare" || previous.indices.length !== 2 || step.type === "compare") return null;
  const before = arrayStep(steps, index - 2);
  let root: number;
  let children: number[];
  if (before?.type === "heapify" && before.indices.length === 1) {
    root = before.indices[0];
    children = [2 * root + 1];
    if (!isStep(previous, "compare", root, children[0])) return null;
  } else {
    const opening = arrayStep(steps, index - 3);
    if (opening?.type !== "heapify" || opening.indices.length !== 1) return null;
    root = opening.indices[0];
    children = [2 * root + 1, 2 * root + 2];
    if (!isStep(before, "compare", root, children[0]) || previous.indices[1] !== children[1]) return null;
  }
  const values = previous.array;
  const rootValue = values[root];
  const family = [root, ...children].map((i) => values[i]);
  // Equal values leave the larger child, or whether to swap at all, to a tie-break.
  if (rootValue === undefined || family.some((value) => value === undefined) || new Set(family).size !== family.length) return null;
  const largest = [root, ...children].reduce((best, i) => values[i] > values[best] ? i : best);
  // The second comparison is made against the larger of the root and its left child.
  if (children.length === 2 && previous.indices[0] !== (values[children[0]] > rootValue ? children[0] : root)) return null;
  const swapsWithChild = step.type === "swap" && step.indices.length === 2 && step.indices[0] === root && children.includes(step.indices[1]);
  if (largest === root) {
    // Moving the maximum to the end can swap index 0 with one of its children, which would look like a swap here.
    if (swapsWithChild || !["heapify", "swap", "done"].includes(step.type)) return null;
  } else if (!isStep(step, "swap", root, largest)) return null;
  const stop = "No swap: the heap below this root is restored";
  const choices = [...children.map((i) => `Swap ${rootValue} with ${values[i]} at index ${i}`), stop];
  const describedChildren = children.length === 2
    ? `children ${values[children[0]]} at index ${children[0]} and ${values[children[1]]} at index ${children[1]}`
    : `one child in the heap, ${values[children[0]]} at index ${children[0]}`;
  const largerChild = children.length === 2 ? `${values[largest]} is the larger child and is larger than ${rootValue}` : `${values[largest]} is larger than ${rootValue}`;
  return question("heap_sort", index, "sift-down",
    `Heap Sort is restoring the heap below index ${root}, which holds ${rootValue}. It has ${describedChildren}. What happens next?`,
    choices, largest === root ? choices.length - 1 : children.indexOf(largest),
    largest === root ? `${rootValue} is larger than ${children.length === 2 ? "both children" : "its child"}, so the max-heap property already holds here and nothing moves.`
      : `${largerChild}, so they swap: in a max heap every parent is at least as large as its children. Heap Sort then keeps restoring the heap below index ${largest}.`);
}

// Shell Sort runs an insertion pass for each gap. A shift copies the larger value forward,
// so the value being inserted is read from the comparison that starts its round.
function shellSortQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = arrayStep(steps, index);
  const previous = arrayStep(steps, index - 1);
  if (!step || !previous) return null;
  return shellGapQuestion(steps, index, step) ?? (previous.type === "compare" ? shellShiftQuestion(steps, index, previous, step) : null);
}

// A round continues while each comparison follows a shift into the slot above the
// compared pair, and that shift followed the comparison of the pair one gap higher.
function gappedRound(steps: readonly LearningStep[], index: number): { value: number; source: number } | null {
  for (let k = index; k >= 0; k -= 2) {
    const step = arrayStep(steps, k);
    if (!step || step.type !== "compare" || step.indices.length !== 2) return null;
    const [left, right] = step.indices;
    const gap = right - left;
    if (gap < 1) return null;
    if (isStep(arrayStep(steps, k - 1), "overwrite", right + gap) && isStep(arrayStep(steps, k - 2), "compare", right, right + gap)) continue;
    const value = step.array[right];
    return value === undefined ? null : { value, source: right };
  }
  return null;
}

function shellShiftQuestion(steps: readonly LearningStep[], index: number, previous: ArrayStep, step: ArrayStep) {
  const round = gappedRound(steps, index - 1);
  const [left, right] = previous.indices;
  const compared = previous.array[left];
  // Shell Sort stops at an equal value, but the pseudocode only promises to shift larger ones.
  if (!round || compared === undefined || compared === round.value) return null;
  const gap = right - left;
  const shift = compared > round.value;
  const writes = (value: number) => isStep(step, "overwrite", right) && step.array[right] === value;
  const revealed = shift ? writes(compared) : right === round.source ? step.type === "compare" || step.type === "done" : writes(round.value);
  if (!revealed) return null;
  const distance = gap === 1 ? "one position" : `${gap} positions`;
  return question("shell_sort", index, "gap-shift",
    `Inserting ${round.value} with gap ${gap}: it was compared with ${compared} at index ${left}. What happens next?`,
    [`Shift ${compared} to index ${right}`, `Stop shifting: ${round.value} belongs at index ${right}`], shift ? 0 : 1,
    shift ? `${compared} is larger than ${round.value}, so Shell Sort shifts it ${distance} to the right, to index ${right}, and keeps looking for ${round.value}'s place.`
      : `${compared} is smaller than ${round.value}, so ${round.value} belongs at index ${right}${right === round.source ? ", where it already is" : ""}.`);
}

// Gap values other than the answer, at least 1 and in the order given, deduplicated, with the answer.
function gapChoices(answer: number, distractors: readonly number[]) {
  const others = [...new Set(distractors)].filter((gap) => gap >= 1 && gap !== answer);
  return [answer, ...others.slice(0, 3)].sort((a, b) => a - b);
}

function shellGapQuestion(steps: readonly LearningStep[], index: number, step: ArrayStep) {
  // A new pass starts by comparing index 0 with the index one new gap away.
  if (step.type !== "compare" || step.indices.length !== 2 || step.indices[0] !== 0) return null;
  const next = step.indices[1];
  let k = index - 1;
  while (k >= 0 && arrayStep(steps, k)?.type === "overwrite") k--;
  const last = arrayStep(steps, k);
  if (last?.type !== "compare" || last.indices.length !== 2) return null;
  const gap = last.indices[1] - last.indices[0];
  // Within a pass, a comparison of index 0 continues a round with the same gap.
  if (gap === next || next !== Math.floor(gap / 2)) return null;
  const choices = gapChoices(next, [gap - 1, next + 1, next - 1, gap]);
  return question("shell_sort", index, "next-gap",
    `Shell Sort has finished its pass with gap ${gap}. Which gap does it use for the next pass?`,
    choices.map((choice) => `Gap ${choice}`), choices.indexOf(next),
    `Shell Sort halves the gap after each pass, rounding down: ${gap} / 2 = ${gap % 2 === 0 ? next : `${gap / 2}, rounded down to ${next}`}.${next === 1 ? " The pass with gap 1 is an ordinary Insertion Sort that finishes the job." : ""}`);
}

// The left index of a comparison of two neighbours, or null.
function adjacentCompare(step: ArrayStep | null): number | null {
  return step?.type === "compare" && step.indices.length === 2 && step.indices[1] === step.indices[0] + 1 ? step.indices[0] : null;
}

// The comparison before the one at k. A swap always directly follows its comparison.
function previousCompare(steps: readonly LearningStep[], k: number): number {
  const before = arrayStep(steps, k - 1);
  if (before?.type === "compare") return k - 1;
  return before?.type === "swap" && arrayStep(steps, k - 2)?.type === "compare" ? k - 2 : -1;
}

// 1 for a comparison made scanning left to right, -1 for right to left. Consecutive
// comparisons in a pass move one index along, and so does the first one after a turn.
function scanDirection(steps: readonly LearningStep[], k: number): 1 | -1 | null {
  const left = adjacentCompare(arrayStep(steps, k));
  if (left === null) return null;
  if (k === 0) return 1;
  const before = adjacentCompare(arrayStep(steps, previousCompare(steps, k)));
  if (before === null) return null;
  const direction = left - before;
  return direction === 1 || direction === -1 ? direction : null;
}

// Cocktail Shaker Sort turns around at the end of each pass that swapped, and the end it
// just reached holds its final value. A pass without a swap ends the sort.
function cocktailShakerSortQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = arrayStep(steps, index);
  const previous = arrayStep(steps, index - 1);
  if (!step || !previous) return null;
  const last = previous.type === "swap" ? index - 2 : index - 1;
  const end = adjacentCompare(arrayStep(steps, last));
  const direction = scanDirection(steps, last);
  if (end === null || direction === null || (previous.type === "swap" && !isStep(previous, "swap", end, end + 1))) return null;
  // The pass ends here only if the next comparison heads the other way, or there is none.
  if (step.type === "compare" ? adjacentCompare(step) !== end - direction : step.type !== "done") return null;
  let first = last;
  for (let k = previousCompare(steps, first); k >= 0 && scanDirection(steps, k) === direction; k = previousCompare(steps, first)) first = k;
  const start = adjacentCompare(arrayStep(steps, first))!;
  const swaps = steps.slice(first, index).filter((item) => "array" in item && item.type === "swap").length;
  const forward = direction === 1;
  const [from, to] = forward ? [start, end + 1] : [end, start + 1];
  const turn: [number, number] = forward ? [end - 1, end] : [end + 1, end + 2];
  // A pass that leaves fewer than two values unsorted ends the sort even after a swap.
  const turns = swaps > 0;
  if (turns ? turn[0] < from || turn[1] > to || !isStep(step, "compare", ...turn) : step.type !== "done") return null;
  const restart: [number, number] = forward ? [from, from + 1] : [to - 1, to];
  const candidates = [turn, [end, end + 1] as [number, number], restart].filter(([p, q]) => p >= from && q <= to);
  const pairs = candidates.filter((pair, k) => candidates.findIndex((other) => other[0] === pair[0]) === k).sort((x, y) => x[0] - y[0]);
  const values = previous.array;
  const sorted = "None: the array is sorted";
  const choices = [...pairs.map((pair) => capitalize(pairText(values, pair))), sorted];
  let explanation: string;
  if (!turns) {
    explanation = from === 0 && to === values.length - 1 ? "The pass made no swaps, so every adjacent pair is in order and the array is sorted."
      : `The pass made no swaps, so every adjacent pair in ${span(from, to)} is in order. The values outside that range are already in their final places, so the array is sorted.`;
  } else if (forward) {
    explanation = `The pass carried the largest value in its range to index ${to}, where it stays. Cocktail Shaker Sort turns around and scans right to left, starting with indices ${turn[0]} and ${turn[1]}.`;
  } else {
    explanation = `The pass carried the smallest value in its range to index ${from}, where it stays. Cocktail Shaker Sort turns around and scans left to right, starting with indices ${turn[0]} and ${turn[1]}.`;
  }
  return question("cocktail_shaker_sort", index, "pass-turn",
    `The ${forward ? "left-to-right" : "right-to-left"} pass over ${span(from, to)} has finished ${afterSwaps(swaps)}. Which pair does Cocktail Shaker Sort compare next?`,
    choices, turns ? pairs.findIndex((pair) => pair[0] === turn[0]) : choices.length - 1, explanation);
}

// Gnome Sort compares a value with its left neighbour. An ordered pair moves it one
// position forward; an unordered pair is swapped, and it steps one position back.
function gnomeSortQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = arrayStep(steps, index);
  const previous = arrayStep(steps, index - 1);
  if (!step || !previous) return null;
  if (previous.type === "compare") return gnomeStepQuestion(index, previous, step);
  if (previous.type === "swap") return gnomeBackQuestion(index, previous, step);
  return null;
}

function gnomeStepQuestion(index: number, previous: ArrayStep, step: ArrayStep) {
  const left = adjacentCompare(previous);
  if (left === null) return null;
  const right = left + 1;
  const values = previous.array;
  const x = values[left];
  const y = values[right];
  // An equal pair counts as ordered, a rule the learner cannot see.
  if (x === undefined || y === undefined || x === y) return null;
  const forward = right + 1 < values.length;
  const choices = [`Swap indices ${left} and ${right}`, ...(forward ? [`Step forward and compare indices ${right} and ${right + 1}`] : []), "Finish sorting"];
  let correct: number;
  if (x > y) correct = isStep(step, "swap", left, right) ? 0 : -1;
  else if (forward) correct = isStep(step, "compare", right, right + 1) ? 1 : -1;
  else correct = step.type === "done" ? choices.length - 1 : -1;
  if (correct < 0) return null;
  const explanations = [
    `${x} is larger than ${y}, so the pair is out of order and Gnome Sort swaps it.`,
    `${x} is smaller than ${y}, so the pair is in order and Gnome Sort steps forward one position.`,
    `${x} is smaller than ${y}, and index ${right} is the last index. Gnome Sort has walked off the end with every pair in order, so the array is sorted.`,
  ];
  return question("gnome_sort", index, "step-or-swap",
    `Gnome Sort compared ${x} at index ${left} with ${y} at index ${right}. What happens next?`,
    choices, correct, explanations[x > y ? 0 : forward ? 1 : 2]);
}

function gnomeBackQuestion(index: number, previous: ArrayStep, step: ArrayStep) {
  if (previous.indices.length !== 2) return null;
  const [left, right] = previous.indices;
  // After a swap at the start there is no step back; the same pair is compared again.
  if (right !== left + 1 || left < 1 || !isStep(step, "compare", left - 1, left)) return null;
  const values = previous.array;
  const answer: [number, number] = [left - 1, left];
  const candidates: [number, number][] = [answer, [left, right], [right, right + 1], [0, 1]];
  const pairs = candidates.filter(([p, q], k) => q < values.length && candidates.findIndex((other) => other[0] === p) === k).sort((a, b) => a[0] - b[0]);
  return question("gnome_sort", index, "step-back",
    `Gnome Sort just swapped indices ${left} and ${right}. Which pair does it compare next?`,
    pairs.map((pair) => capitalize(pairText(values, pair))), pairs.indexOf(answer),
    `After a swap, Gnome Sort steps back one position. ${values[left]} moved left to index ${left} and may still be smaller than ${values[left - 1]} at index ${left - 1}, so it compares indices ${left - 1} and ${left}.`);
}

// Comb Sort compares values a gap apart in passes and shrinks the gap by a factor of 1.3
// after each pass. Once the gap is 1, it keeps passing until a pass makes no swaps.
function combSortQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = arrayStep(steps, index);
  const previous = arrayStep(steps, index - 1);
  if (!step || !previous) return null;
  // A pass ends with the comparison that reaches the last index, possibly followed by its swap.
  const last = previous.type === "swap" ? index - 2 : index - 1;
  const final = arrayStep(steps, last);
  if (final?.type !== "compare" || final.indices.length !== 2) return null;
  const [left, right] = final.indices;
  const gap = right - left;
  if (gap < 1 || right !== final.array.length - 1 || (previous.type === "swap" && !isStep(previous, "swap", left, right))) return null;
  // Walk back to the pass's first comparison, of index 0, counting its swaps.
  let swaps = previous.type === "swap" ? 1 : 0;
  for (let k = last, first = left; first > 0; first--) {
    k--;
    if (isStep(arrayStep(steps, k), "swap", first - 1, first - 1 + gap)) {
      swaps++;
      k--;
    }
    if (!isStep(arrayStep(steps, k), "compare", first - 1, first - 1 + gap)) return null;
  }
  return gap > 1 ? combGapQuestion(index, gap, step) : combFinalPassQuestion(index, swaps, step);
}

function combGapQuestion(index: number, gap: number, step: ArrayStep) {
  const next = Math.max(1, Math.floor(gap * 10 / 13));
  if (!isStep(step, "compare", 0, next)) return null;
  const choices = gapChoices(next, [Math.floor(gap / 2), gap - 1, next + 1, next - 1, gap]);
  const exact = (gap * 10) % 13 === 0;
  return question("comb_sort", index, "next-gap",
    `Comb Sort has finished its pass with gap ${gap}. It shrinks the gap by a factor of 1.3, rounding down. Which gap does it use next?`,
    choices.map((choice) => `Gap ${choice}`), choices.indexOf(next),
    `${gap} / 1.3 ${exact ? `= ${next}` : `≈ ${(gap / 1.3).toFixed(2)}, which rounds down to ${next}`}.${next === 1 ? " From now on Comb Sort compares neighbours, like Bubble Sort, until a pass makes no swaps." : ""}`);
}

function combFinalPassQuestion(index: number, swaps: number, step: ArrayStep) {
  const again = swaps > 0;
  if (again ? !isStep(step, "compare", 0, 1) : step.type !== "done") return null;
  return question("comb_sort", index, "final-pass",
    `Comb Sort has finished a pass with gap 1 ${afterSwaps(swaps)}. What happens next?`,
    ["Another pass with gap 1", "Finish sorting"], again ? 0 : 1,
    again ? "Reaching gap 1 is not enough: Comb Sort stops only after a pass with gap 1 makes no swaps. This pass swapped, so another pass with gap 1 follows."
      : "A pass with gap 1 and no swaps means every pair of neighbours is in order, so Comb Sort is finished.");
}

function times(count: number) {
  return count === 1 ? "once" : count === 2 ? "twice" : `${count} times`;
}

// Counting Sort writes the counted values back in ascending order, each as often as it
// was counted. The view never shows the counts, so the prompt lists those around the
// value written last. They are read from the sorted array in the final step.
function countingSortQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = arrayStep(steps, index);
  const previous = arrayStep(steps, index - 1);
  const final = arrayStep(steps, steps.length - 1);
  if (!step || !previous || final?.type !== "done" || step.type !== "overwrite" || step.indices.length !== 1) return null;
  const position = step.indices[0];
  const sorted = final.array;
  const value = step.array[position];
  if (position < 1 || !isStep(previous, "overwrite", position - 1) || value !== sorted[position] ||
      sorted.some((other, i) => i > 0 && other < sorted[i - 1]) || previous.array.slice(0, position).some((other, i) => other !== sorted[i])) return null;
  const counts = new Map<number, number>();
  for (const other of sorted) counts.set(other, (counts.get(other) ?? 0) + 1);
  const values = [...counts.keys()];
  const last = sorted[position - 1];
  const from = Math.max(0, values.indexOf(last) - 1);
  const shown = values.slice(from, from + 4);
  if (!shown.includes(value)) return null;
  const count = counts.get(last)!;
  const written = sorted.slice(0, position).filter((other) => other === last).length;
  let explanation: string;
  if (value === last) explanation = `${last} was counted ${times(count)} but written only ${times(written)} so far, so index ${position} gets another ${last}.`;
  else explanation = `${count === 1 ? `The only ${last} is` : count === 2 ? `Both copies of ${last} are` : `All ${count} copies of ${last} are`} already written, so Counting Sort moves on to the next counted value, ${value}.`;
  return question("counting_sort", index, "next-value",
    `Counting Sort has filled ${span(0, position - 1)}. The counted values from ${shown[0]} to ${shown.at(-1)} are ${shown.map((other) => `${other} ×${counts.get(other)}`).join(", ")}. Which value does it write to index ${position}?`,
    shown.map(String), shown.indexOf(value), explanation);
}
