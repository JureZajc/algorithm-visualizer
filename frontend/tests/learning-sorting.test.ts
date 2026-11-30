import { describe, expect, it } from "vitest";
import { selectCheckpoints } from "@/learning/checkpoint-selector";
import { generateQuestions } from "@/learning/question-generator";
import type { LearningQuestion } from "@/learning/types";
import { run } from "./learning-fixtures";

function questionsFor(name: string): LearningQuestion[] {
  const { algorithm, steps, context } = run(name);
  return generateQuestions(algorithm, steps, context);
}

function ofKind(questions: readonly LearningQuestion[], kind: string) {
  return questions.filter((item) => item.kind === kind);
}

// [step index, text of the correct choice] for every question of one kind.
function answers(name: string, kind: string) {
  return ofKind(questionsFor(name), kind).map((item) => [item.stepIndex, item.choices[item.correctChoice]]);
}

function at(name: string, stepIndex: number): LearningQuestion | undefined {
  return questionsFor(name).find((item) => item.stepIndex === stepIndex);
}

// One run per algorithm that asks every kind of question the algorithm has.
const mainRuns = {
  merge_sort: ["merge-compare", "split-order"],
  quick_sort_default: ["partition-swap", "pivot-position"],
  heap_sort: ["extract-max", "sift-down"],
  shell_sort_default: ["gap-shift", "next-gap"],
  cocktail_shaker_sort: ["pass-turn"],
  gnome_sort: ["step-back", "step-or-swap"],
  comb_sort_default: ["final-pass", "next-gap"],
  counting_sort_duplicates: ["next-value"],
};

// Runs of the sorting view's default input, 42, 17, 83, 29, 64, 8, 51, 36, 75, 23, 92, 58. The
// other four algorithms take 79 to 134 steps on it, too long for a fixture.
const defaultInputRuns = ["quick_sort_default", "shell_sort_default", "comb_sort_default", "counting_sort_default"];

describe("sorting Learning questions", () => {
  it.each(Object.entries(mainRuns))("asks %s about %j", (name, kinds) => {
    expect([...new Set(questionsFor(name).map((item) => item.kind))].sort()).toEqual(kinds);
  });

  it.each(Object.keys(mainRuns))("derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
    const sample = run(name);
    const expected = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(expected.length).toBeGreaterThan(0);
    for (const step of sample.steps) {
      step.description = "unrelated text";
      delete step.pseudocode_line;
    }
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context)).toEqual(expected);
  });

  it.each([...new Set([...Object.keys(mainRuns), ...defaultInputRuns])])("provides checkpoints for %s", (name) => {
    const { algorithm, steps, context } = run(name);
    expect(selectCheckpoints(generateQuestions(algorithm, steps, context), steps.length).length).toBeGreaterThan(0);
  });

  it.each(["merge_sort_single", "heap_sort_single"])("asks nothing about the one-value run %s", (name) => {
    expect(questionsFor(name)).toEqual([]);
  });

  describe("Merge Sort", () => {
    it("predicts the next comparison of a merge from the smaller value", () => {
      expect(answers("merge_sort", "merge-compare")).toEqual([
        [8, "Compare indices 1 and 2 (5 and 4)"],
        [20, "Compare indices 4 and 5 (7 and 3)"],
        [26, "Compare indices 0 and 4 (2 and 3)"],
        [27, "Compare indices 1 and 4 (4 and 3)"],
        [28, "Compare indices 1 and 5 (4 and 7)"],
        [29, "Compare indices 2 and 5 (5 and 7)"],
      ]);
      const first = at("merge_sort", 26);
      expect(first?.prompt).toBe("Merge Sort is merging the sorted runs at indices 0 to 2 and indices 3 to 5. It compared 2 at index 0 with 1 at index 3. What happens next?");
      expect(first?.choices).toEqual(["Compare indices 1 and 3 (4 and 1)", "Compare indices 0 and 4 (2 and 3)", "Stop comparing and write the merged values back"]);
      expect(first?.explanation).toContain("takes 1");
      // Merging two single values takes one comparison, so there is no next one to ask about.
      expect(at("merge_sort", 4)).toBeUndefined();
      expect(at("merge_sort", 16)).toBeUndefined();
    });

    it("stops comparing once a run is used up", () => {
      const stop = at("merge_sort_sorted", 21);
      expect(stop?.choices).toEqual(["Compare indices 2 and 4 (3 and 5)", "Stop comparing and write the merged values back"]);
      expect(stop?.correctChoice).toBe(1);
      expect(stop?.explanation).toContain("last value in the left run");
      expect(answers("merge_sort_duplicates", "merge-compare").at(-1)).toEqual([29, "Stop comparing and write the merged values back"]);
    });

    it("skips comparisons of equal values, which the left run wins by a hidden tie-break", () => {
      // Steps 8, 20 and 25 compare 3 with 3, 2 with 2 and 1 with 1.
      expect(answers("merge_sort_duplicates", "merge-compare").map(([step]) => step)).toEqual([8, 20, 27, 28, 29]);
    });

    it("splits the left half before the right half", () => {
      expect(answers("merge_sort", "split-order")).toEqual([[1, "Split indices 0 to 2"], [2, "Split indices 0 to 1"], [14, "Split indices 3 to 4"]]);
      // A right half of one value needs no split, so it is not offered.
      expect(at("merge_sort", 2)?.choices).toEqual(["Split indices 0 to 1", "Merge indices 0 to 1 with index 2"]);
      expect(at("merge_sort", 1)?.prompt).toBe("Merge Sort just split indices 0 to 5 at index 2. What does it do next?");
    });
  });

  describe("Quick Sort", () => {
    it("asks where each pivot ends up once its range is compared", () => {
      expect(answers("quick_sort_default", "pivot-position")).toEqual([
        [17, "Index 7"], [28, "Index 2"], [32, "Index 0"], [38, "Index 3"], [44, "Index 5"], [50, "Index 10"], [54, "Index 8"]]);
      const first = at("quick_sort_default", 17);
      expect(first?.prompt).toBe("Quick Sort is partitioning indices 0 to 11 around pivot 58 at index 11, and every other value in the range has been compared with it. At which index does the pivot end up?");
      expect(first?.choices).toEqual(["Index 6", "Index 7", "Index 8", "Index 11"]);
      expect(first?.explanation).toContain("7 values in the range are smaller than 58 and fill indices 0 to 6");
      expect(at("quick_sort_default", 32)?.explanation).toBe("17 at index 0 is larger than 8, so the pivot moves to the front of the range, index 0.");
      // A pivot larger than every other value stays where it is.
      expect(answers("quick_sort_sorted", "pivot-position")).toEqual([[4, "Index 3"], [8, "Index 2"], [11, "Index 1"]]);
      expect(at("quick_sort_sorted", 4)?.explanation).toBe("Every value in indices 0 to 2 is smaller than 4, so the pivot stays at index 3.");
    });

    it("predicts whether a compared value swaps into the left part", () => {
      expect(answers("quick_sort_default", "partition-swap")).toEqual([
        [5, "Swap 29 with 83 at index 2"], [7, "Leave 64 at index 4"], [8, "Swap 8 with 83 at index 3"], [10, "Swap 51 with 64 at index 4"],
        [12, "Swap 36 with 83 at index 5"], [14, "Leave 75 at index 8"], [15, "Swap 23 with 64 at index 6"], [22, "Swap 17 with 42 at index 0"],
        [24, "Leave 29 at index 2"], [25, "Swap 8 with 42 at index 1"], [27, "Leave 51 at index 4"], [37, "Leave 51 at index 4"], [43, "Swap 36 with 51 at index 4"]]);
      expect(at("quick_sort_default", 5)?.prompt).toBe("Quick Sort is partitioning indices 0 to 11 around pivot 58 at index 11. 29 at index 3 was just compared with the pivot. What happens next?");
      expect(at("quick_sort_default", 5)?.choices).toEqual(["Swap 29 with 83 at index 2", "Leave 29 at index 3"]);
      // Until a larger value turns up, a smaller value is already in the left part and no swap shows it.
      expect([2, 3, 4].map((step) => at("quick_sort_default", step))).toEqual([undefined, undefined, undefined]);
      expect(ofKind(questionsFor("quick_sort_sorted"), "partition-swap")).toEqual([]);
    });

    it("asks about values equal to the pivot, and states that they go left", () => {
      expect(questionsFor("quick_sort_duplicates").map((item) => [item.stepIndex, item.kind, item.choices[item.correctChoice]])).toEqual([
        [4, "partition-swap", "Swap 1 with 5 at index 1"], [6, "partition-swap", "Swap 3 with 5 at index 2"],
        [8, "pivot-position", "Index 3"], [13, "pivot-position", "Index 2"], [16, "pivot-position", "Index 0"], [20, "pivot-position", "Index 5"]]);
      // The rule decides the answer only where a value equals the pivot, so only those prompts state it.
      const rule = "Values equal to the pivot go to its left, like smaller ones.";
      expect(questionsFor("quick_sort_duplicates").filter((item) => item.prompt.includes(rule)).map((item) => item.stepIndex)).toEqual([6, 8, 13]);
      expect(at("quick_sort_duplicates", 6)?.explanation).toContain("3 is equal to the pivot, so it belongs in the left part.");
      expect(at("quick_sort_duplicates", 8)?.explanation).toBe(
        "3 values in the range are no larger than 3 and fill indices 0 to 2, so the pivot moves to index 3, between them and the larger values.");
    });
  });

  describe("Heap Sort", () => {
    const stop = "No swap: the heap below this root is restored";

    it("predicts which child a root swaps with, if any", () => {
      expect(answers("heap_sort", "sift-down")).toEqual([
        [2, "Swap 3 with 8 at index 5"], [7, stop], [10, "Swap 4 with 10 at index 1"], [14, "Swap 4 with 5 at index 3"],
        [20, "Swap 3 with 8 at index 2"], [26, "Swap 1 with 5 at index 1"], [29, "Swap 1 with 4 at index 3"], [35, "Swap 1 with 4 at index 1"]]);
      const both = at("heap_sort", 20);
      expect(both?.prompt).toBe("Heap Sort is restoring the heap below index 0, which holds 3. It has children 5 at index 1 and 8 at index 2. What happens next?");
      expect(both?.choices).toEqual(["Swap 3 with 5 at index 1", "Swap 3 with 8 at index 2", stop]);
      // Index 5 is in the sorted tail by step 29, so the root at index 1 has a single child in the heap.
      expect(at("heap_sort", 29)?.prompt).toBe("Heap Sort is restoring the heap below index 1, which holds 1. It has one child in the heap, 4 at index 3. What happens next?");
      expect(at("heap_sort", 7)?.explanation).toContain("10 is larger than both children");
    });

    it("skips equal values and a root whose next swap is the maximum moving to the end", () => {
      // Steps 6, 14 and 20 follow ties between a root and a child or between two children.
      expect(answers("heap_sort_duplicates", "sift-down")).toEqual([[3, stop]]);
      // At step 40 the root keeps its place, and the swap of indices 0 and 1 that follows moves the
      // maximum to the end. It would look like a sift-down swap, so only the extract-max question is asked.
      expect(at("heap_sort", 40)?.kind).toBe("extract-max");
    });

    it("moves the root, the heap's maximum, to the end of the heap", () => {
      expect(answers("heap_sort", "extract-max")).toEqual([[16, "10 at index 0"], [22, "8 at index 0"], [31, "5 at index 0"], [37, "4 at index 0"], [40, "3 at index 0"]]);
      const first = at("heap_sort", 16);
      expect(first?.prompt).toBe("The max heap holds indices 0 to 5. Which value does Heap Sort move to index 5 next?");
      expect(first?.choices).toEqual(["3 at index 5", "5 at index 1", "8 at index 2", "10 at index 0"]);
      // The second 5 and the second 2 would name the same values as other choices.
      expect(at("heap_sort_duplicates", 10)?.choices).toEqual(["1 at index 3", "2 at index 4", "5 at index 0"]);
    });
  });

  describe("Shell Sort", () => {
    it("follows the value being inserted across shifts in every gap", () => {
      const shifts = ofKind(questionsFor("shell_sort_default"), "gap-shift");
      expect(shifts.filter((item) => item.correctChoice === 0).map((item) => [item.stepIndex, item.choices[0]])).toEqual([
        [3, "Shift 83 to index 8"], [6, "Shift 29 to index 9"], [11, "Shift 42 to index 3"], [15, "Shift 75 to index 5"], [19, "Shift 64 to index 7"],
        [24, "Shift 51 to index 9"], [26, "Shift 42 to index 6"], [31, "Shift 83 to index 11"], [33, "Shift 75 to index 8"], [37, "Shift 23 to index 1"],
        [40, "Shift 23 to index 2"], [42, "Shift 17 to index 1"], [48, "Shift 58 to index 6"], [54, "Shift 75 to index 9"], [56, "Shift 64 to index 8"],
        [58, "Shift 58 to index 7"], [63, "Shift 92 to index 11"]]);
      // After 64 shifts to index 7, that slot shows 64, but the value being inserted is still 36.
      const afterShift = at("shell_sort_default", 21);
      expect(afterShift?.prompt).toBe("Inserting 36 with gap 3: it was compared with 17 at index 1. What happens next?");
      expect(afterShift?.choices).toEqual(["Shift 17 to index 4", "Stop shifting: 36 belongs at index 4"]);
      expect(afterShift?.correctChoice).toBe(1);
      expect(at("shell_sort_default", 3)?.explanation).toContain("shifts it 6 positions to the right");
      expect(at("shell_sort_default", 1)?.explanation).toBe("42 is smaller than 51, so 51 belongs at index 6, where it already is.");
    });

    it("skips comparisons with an equal value", () => {
      // Step 12 compares the inserted 1 with 1, and steps 15 and 16 compare 3 with 3.
      expect(answers("shell_sort_duplicates", "gap-shift").map(([step]) => step)).toEqual([1, 4, 5, 8, 11, 15]);
    });

    it("halves the gap between passes", () => {
      expect(answers("shell_sort_default", "next-gap")).toEqual([[10, "Gap 3"], [36, "Gap 1"]]);
      const first = at("shell_sort_default", 10);
      expect(first?.prompt).toBe("Shell Sort has finished its pass with gap 6. Which gap does it use for the next pass?");
      expect(first?.choices).toEqual(["Gap 2", "Gap 3", "Gap 4", "Gap 5"]);
      expect(at("shell_sort_default", 36)?.explanation).toContain("3 / 2 = 1.5, rounded down to 1.");
      expect(at("shell_sort_default", 36)?.choices).toEqual(["Gap 1", "Gap 2", "Gap 3"]);
      expect(answers("shell_sort_sorted", "next-gap")).toEqual([[3, "Gap 1"]]);
    });
  });

  describe("Cocktail Shaker Sort", () => {
    const sorted = "None: the array is sorted";

    it("turns around at the end of each pass and shrinks the range", () => {
      expect(answers("cocktail_shaker_sort", "pass-turn")).toEqual([
        [11, "Indices 4 and 5 (0 and 3)"], [20, "Indices 1 and 2 (1 and 4)"], [26, "Indices 3 and 4 (4 and 3)"], [30, "Indices 2 and 3 (2 and 3)"], [32, sorted]]);
      const first = at("cocktail_shaker_sort", 11);
      expect(first?.prompt).toBe("The left-to-right pass over indices 0 to 6 has finished after 5 swaps. Which pair does Cocktail Shaker Sort compare next?");
      // Comparing the last pair again, or restarting from the left like Bubble Sort, are the distractors.
      expect(first?.choices).toEqual(["Indices 0 and 1 (1 and 4)", "Indices 4 and 5 (0 and 3)", "Indices 5 and 6 (3 and 8)", sorted]);
      expect(first?.explanation).toContain("largest value in its range to index 6");
      expect(at("cocktail_shaker_sort", 20)?.prompt).toBe("The right-to-left pass over indices 0 to 5 has finished after 4 swaps. Which pair does Cocktail Shaker Sort compare next?");
      expect(at("cocktail_shaker_sort", 32)?.prompt).toContain("over indices 2 to 4 has finished without a swap");
      // When the turn starts at the pass's first pair, that pair is offered once.
      expect(at("cocktail_shaker_sort_duplicates", 14)?.choices).toEqual(["Indices 1 and 2 (1 and 2)", "Indices 2 and 3 (2 and 3)", sorted]);
    });

    it("finishes after a pass without swaps and never asks in the middle of a pass", () => {
      expect(answers("cocktail_shaker_sort_sorted", "pass-turn")).toEqual([[3, sorted]]);
      expect(at("cocktail_shaker_sort_sorted", 3)?.explanation).toBe("The pass made no swaps, so every adjacent pair is in order and the array is sorted.");
      expect(questionsFor("cocktail_shaker_sort").map((item) => item.stepIndex)).toEqual([11, 20, 26, 30, 32]);
      // Two values are sorted by one swap, after which no range is left to scan back over.
      expect(questionsFor("cocktail_shaker_sort_pair")).toEqual([]);
    });
  });

  describe("Gnome Sort", () => {
    it("steps forward past ordered pairs, swaps unordered ones, and finishes at the end", () => {
      const forward = (left: number) => `Step forward and compare indices ${left} and ${left + 1}`;
      expect(answers("gnome_sort", "step-or-swap")).toEqual([
        [1, "Swap indices 0 and 1"], [3, forward(1)], [4, forward(2)], [5, "Swap indices 2 and 3"], [7, "Swap indices 1 and 2"],
        [9, "Swap indices 0 and 1"], [11, forward(1)], [12, forward(2)], [13, forward(3)], [14, "Swap indices 3 and 4"],
        [16, "Swap indices 2 and 3"], [18, forward(2)], [19, forward(3)], [20, "Finish sorting"]]);
      expect(at("gnome_sort", 5)?.prompt).toBe("Gnome Sort compared 5 at index 2 with 1 at index 3. What happens next?");
      expect(at("gnome_sort", 5)?.choices).toEqual(["Swap indices 2 and 3", forward(3), "Finish sorting"]);
      // The last pair has no pair after it to step forward to.
      expect(at("gnome_sort", 14)?.choices).toEqual(["Swap indices 3 and 4", "Finish sorting"]);
      expect(answers("gnome_sort_sorted", "step-or-swap")).toEqual([[1, forward(1)], [2, "Finish sorting"]]);
    });

    it("skips equal pairs, which count as ordered by a hidden rule", () => {
      // Steps 3, 8 and 10 compare 2 with 2, 1 with 1 and 2 with 2.
      expect(answers("gnome_sort_duplicates", "step-or-swap").map(([step]) => step)).toEqual([1, 3, 5, 7, 10]);
    });

    it("steps back after a swap", () => {
      expect(answers("gnome_sort", "step-back")).toEqual([
        [6, "Indices 1 and 2 (4 and 1)"], [8, "Indices 0 and 1 (2 and 1)"], [15, "Indices 2 and 3 (4 and 3)"], [17, "Indices 1 and 2 (2 and 3)"]]);
      const first = at("gnome_sort", 6);
      expect(first?.prompt).toBe("Gnome Sort just swapped indices 2 and 3. Which pair does it compare next?");
      expect(first?.choices).toEqual(["Indices 0 and 1 (2 and 4)", "Indices 1 and 2 (4 and 1)", "Indices 2 and 3 (1 and 5)", "Indices 3 and 4 (5 and 3)"]);
      // A swap of indices 0 and 1 cannot step back, and the same pair is compared again.
      expect(at("gnome_sort", 10)).toBeUndefined();
    });
  });

  describe("Comb Sort", () => {
    it("shrinks the gap by a factor of 1.3 between passes", () => {
      expect(answers("comb_sort_default", "next-gap")).toEqual([[5, "Gap 6"], [11, "Gap 4"], [21, "Gap 3"], [33, "Gap 2"], [45, "Gap 1"]]);
      const first = at("comb_sort_default", 5);
      expect(first?.prompt).toBe("Comb Sort has finished its pass with gap 9. It shrinks the gap by a factor of 1.3, rounding down. Which gap does it use next?");
      // Halving the gap, as Shell Sort does, gives 4.
      expect(first?.choices).toEqual(["Gap 4", "Gap 6", "Gap 7", "Gap 8"]);
      expect(first?.explanation).toBe("9 / 1.3 ≈ 6.92, which rounds down to 6.");
      // Only the end of a pass asks anything.
      expect(questionsFor("comb_sort_default").map((item) => item.stepIndex)).toEqual([5, 11, 21, 33, 45, 60, 71]);
    });

    it("keeps passing with gap 1 until a pass makes no swaps", () => {
      expect(answers("comb_sort_default", "final-pass")).toEqual([[60, "Another pass with gap 1"], [71, "Finish sorting"]]);
      expect(at("comb_sort_reversed", 13)?.prompt).toBe("Comb Sort has finished a pass with gap 1 after 2 swaps. What happens next?");
      expect(at("comb_sort_reversed", 17)?.prompt).toBe("Comb Sort has finished a pass with gap 1 without a swap. What happens next?");
      expect(answers("comb_sort_sorted", "final-pass")).toEqual([[6, "Finish sorting"]]);
    });
  });

  describe("Counting Sort", () => {
    it("writes each counted value as often as it was counted, in ascending order", () => {
      expect(answers("counting_sort_duplicates", "next-value")).toEqual([[1, "1"], [2, "1"], [3, "3"], [4, "3"], [5, "3"]]);
      const repeat = at("counting_sort_duplicates", 2);
      expect(repeat?.prompt).toBe("Counting Sort has filled indices 0 to 1. The counted values from -2 to 3 are -2 ×1, 1 ×2, 3 ×3. Which value does it write to index 2?");
      expect(repeat?.choices).toEqual(["-2", "1", "3"]);
      expect(repeat?.explanation).toBe("1 was counted twice but written only once so far, so index 2 gets another 1.");
      expect(at("counting_sort_duplicates", 3)?.explanation).toBe("Both copies of 1 are already written, so Counting Sort moves on to the next counted value, 3.");
      // Once the largest value is reached, only it and the value before it are listed.
      expect(at("counting_sort_duplicates", 5)?.choices).toEqual(["1", "3"]);
    });

    it("lists the counts around the last value written", () => {
      const answersByStep = answers("counting_sort_default", "next-value");
      expect(answersByStep.map(([step]) => step)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      expect(answersByStep[4]).toEqual([5, "42"]);
      expect(at("counting_sort_default", 5)?.prompt).toBe("Counting Sort has filled indices 0 to 4. The counted values from 29 to 51 are 29 ×1, 36 ×1, 42 ×1, 51 ×1. Which value does it write to index 5?");
      // The first value is written at step 0, before any checkpoint can open.
      expect(questionsFor("counting_sort_single")).toEqual([]);
    });
  });
});
