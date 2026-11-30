import { describe, expect, it } from "vitest";
import { selectCheckpoints } from "@/learning/checkpoint-selector";
import { generateQuestions } from "@/learning/question-generator";
import { question, type LearningQuestion } from "@/learning/types";
import { run, runs } from "./learning-fixtures";

// Selections recorded on master before the variety pass, as "step kind" pairs.
const recorded: Record<string, string> = {
  bubble: "1 next-operation, 4 compare-pair, 7 next-operation, 10 next-operation",
  bubble_sorted: "1 next-operation",
  binary_right: "1 search-direction",
  binary_left: "1 search-direction",
  binary_found: "1 search-direction",
  binary_absent: "1 search-direction",
  binary_empty: "",
  binary_single: "1 search-direction",
  bst_insert: "1 insert-direction, 5 insert-direction",
  bst_search: "1 target-comparison",
  bst_absent: "1 target-comparison",
  bfs: "1 dequeue-node, 4 enqueue-node, 7 dequeue-node, 11 enqueue-node, 16 dequeue-node",
  fibonacci_0: "",
  fibonacci_1: "",
  fibonacci_8: "2 dependencies, 5 computed-value, 8 dependencies, 11 computed-value, 14 dependencies",
  fibonacci_15: "2 dependencies, 5 computed-value, 9 computed-value, 14 dependencies, 17 computed-value, 20 dependencies, 24 dependencies, 29 computed-value",
  n_queens: "1 candidate-validity, 9 candidate-validity, 17 backtrack, 24 candidate-validity, 32 backtrack, 38 backtrack, 45 candidate-validity, 53 candidate-validity",
  n_queens_unsolved: "1 candidate-validity, 5 candidate-validity, 8 candidate-validity, 12 candidate-validity",
  selection: "1 minimum-candidate, 5 place-minimum, 8 minimum-candidate, 12 minimum-candidate, 16 minimum-candidate",
  selection_sorted: "1 minimum-candidate",
  insertion: "1 shift-or-stop, 4 shift-or-stop, 7 shift-or-stop, 10 next-value, 14 shift-or-stop, 18 shift-or-stop",
  insertion_sorted: "1 shift-or-stop",
  insertion_duplicates: "1 shift-or-stop, 4 shift-or-stop",
  linear_found: "1 search-action",
  linear_first: "1 search-action",
  linear_absent: "1 search-action",
  dfs: "1 pop-node, 4 push-decision, 7 pop-node, 10 push-decision, 15 push-decision, 18 push-decision",
  hash_chaining_insert: "2 chain-or-place, 5 chain-or-place, 9 chain-or-place, 13 chain-or-place",
  hash_chaining_found: "2 search-outcome",
  hash_chaining_absent: "2 search-outcome",
  hash_chaining_empty_bucket: "2 search-outcome",
  hash_probing_insert_wrap: "3 hash-bucket, 6 next-probe, 11 next-probe, 15 hash-bucket",
  hash_probing_found: "2 search-outcome, 5 next-probe",
  hash_probing_absent: "2 search-outcome, 5 next-probe, 8 search-outcome",
  hash_probing_full: "2 search-outcome",
  hash_string_insert: "2 chain-or-place, 5 chain-or-place, 9 chain-or-place",
};

// Only these two runs gain a kind. insertion_duplicates and hash_probing_full also offer a
// kind they never ask, but no spaced selection can include it.
const pinned: Record<string, string> = {
  ...recorded,
  hash_chaining_insert: "2 chain-or-place, 7 hash-bucket, 11 hash-bucket",
  n_queens_unsolved: "3 candidate-validity, 7 backtrack, 10 candidate-validity, 14 backtrack",

  // Sorting

  // Trees

  // Graph

  // Dynamic programming

  // Backtracking
  maze_solver_default: "2 neighbor-status, 6 neighbor-status, 12 neighbor-status, 16 dead-end, 24 dead-end, 28 dead-end, 32 dead-end, 36 dead-end",
  maze_solver_dead_end: "2 neighbor-status, 8 dead-end, 15 backtrack, 21 dead-end, 24 neighbor-status, 28 neighbor-status",
  maze_solver_no_route: "2 neighbor-status, 8 dead-end, 15 backtrack, 21 dead-end, 28 neighbor-status, 34 dead-end, 39 dead-end, 46 dead-end",
  maze_solver_winding: "2 neighbor-status, 8 dead-end, 12 dead-end, 20 neighbor-status, 24 dead-end",
  permutations_default: "2 choose-or-skip, 10 complete-or-extend, 23 next-candidate, 27 complete-or-extend, 35 choose-or-skip, 45 next-candidate, 52 complete-or-extend, 63 choose-or-skip",
  permutations_duplicates: "3 complete-or-extend, 14 choose-or-skip, 18 complete-or-extend, 30 choose-or-skip, 36 choose-or-skip, 47 complete-or-extend, 52 complete-or-extend, 64 choose-or-skip",
  subsets_default: "3 next-decision, 8 after-record, 11 after-record, 15 next-decision, 21 next-decision, 26 after-record, 29 after-record, 36 next-decision",
  subsets_duplicates: "",
  sudoku_solver_backtrack: "1 digit-validity, 7 digit-validity, 11 digit-validity, 17 digit-validity, 21 no-digit-fits, 26 digit-validity, 32 digit-validity, 36 digit-validity",
  sudoku_solver_no_solution: "3 digit-validity, 7 digit-validity, 11 digit-validity, 15 digit-validity, 19 no-digit-fits",
  sudoku_solver_cascade: "1 digit-validity, 11 digit-validity, 21 digit-validity, 31 digit-validity, 41 digit-validity, 51 no-digit-fits, 61 digit-validity, 71 digit-validity",
};

const label = (selection: readonly LearningQuestion[]) => selection.map((item) => `${item.stepIndex} ${item.kind}`).join(", ");
const ids = (selection: readonly LearningQuestion[]) => selection.map((item) => item.id);
const kindCount = (selection: readonly LearningQuestion[]) => new Set(selection.map((item) => item.kind)).size;
const candidate = (index: number, kind: string) => question("test", index, kind, "Prompt", ["a", "b"], 0, "Explanation")!;

function checkpointsFor(name: string): { candidates: LearningQuestion[]; stepCount: number } {
  const { algorithm, steps, context } = run(name);
  return { candidates: generateQuestions(algorithm, steps, context), stepCount: steps.length };
}

// The greedy pass as it was on master.
function greedyReference(candidates: readonly LearningQuestion[], stepCount: number): LearningQuestion[] {
  const selected: LearningQuestion[] = [];
  const kindCounts: Record<string, number> = {};
  for (let bin = 0; bin < 8; bin++) {
    const available = candidates.filter((item) => item.stepIndex > 0 && item.stepIndex < stepCount &&
      Math.floor((item.stepIndex - 1) * 8 / Math.max(1, stepCount - 1)) === bin &&
      selected.every((other) => Math.abs(other.stepIndex - item.stepIndex) >= 3));
    available.sort((a, b) => (kindCounts[a.kind] ?? 0) - (kindCounts[b.kind] ?? 0) || a.stepIndex - b.stepIndex || a.id.localeCompare(b.id));
    if (available[0]) {
      selected.push(available[0]);
      kindCounts[available[0].kind] = (kindCounts[available[0].kind] ?? 0) + 1;
    }
  }
  return selected;
}

// The selection rule applied by brute force over every valid selection. Returns every
// selection that ties for best, so a test can check the answer is unique.
function bestByRule(candidates: readonly LearningQuestion[], stepCount: number): LearningQuestion[][] {
  const greedy = greedyReference(candidates, stepCount);
  const pool = candidates.filter((item) => item.stepIndex > 0 && item.stepIndex < stepCount).sort((a, b) => a.stepIndex - b.stepIndex);
  const options: LearningQuestion[][] = [];
  const walk = (start: number, chosen: LearningQuestion[]) => {
    if (chosen.length >= greedy.length - 1 && kindCount(chosen) > kindCount(greedy)) options.push([...chosen]);
    if (chosen.length === 8) return;
    for (let i = start; i < pool.length; i++) {
      if (chosen.length > 0 && pool[i].stepIndex - chosen[chosen.length - 1].stepIndex < 3) continue;
      chosen.push(pool[i]);
      walk(i + 1, chosen);
      chosen.pop();
    }
  };
  walk(0, []);
  if (options.length === 0) return [greedy];
  const score = (selection: LearningQuestion[]) => {
    const points = [0, ...selection.map((item) => item.stepIndex), stepCount - 1];
    const gap = Math.max(...points.slice(1).map((point, i) => point - points[i]));
    return [kindCount(selection), selection.length, -gap, -selection[0].stepIndex];
  };
  const compare = (a: number[], b: number[]) => a.map((value, i) => value - b[i]).find((difference) => difference !== 0) ?? 0;
  const best = options.map(score).reduce((top, current) => compare(current, top) > 0 ? current : top);
  return options.filter((selection) => compare(score(selection), best) === 0);
}

function randomGenerator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

describe("checkpoint variety", () => {
  it("pins a selection for every backend fixture run", () => {
    expect(Object.keys(pinned).sort()).toEqual(Object.keys(runs).sort());
  });

  it.each(Object.keys(runs))("selects the pinned checkpoints for backend run %s", (name) => {
    const { candidates, stepCount } = checkpointsFor(name);
    expect(label(selectCheckpoints(candidates, stepCount))).toBe(pinned[name]);
  });

  it("asks a hash-bucket question in the default Hash Tables run", () => {
    const { candidates, stepCount } = checkpointsFor("hash_chaining_insert");
    expect(selectCheckpoints(candidates, stepCount).map((item) => item.stepIndex)).toEqual([2, 7, 11]);
    expect(bestByRule(candidates, stepCount).map(ids)).toEqual([ids(selectCheckpoints(candidates, stepCount))]);
  });

  it("asks backtrack questions in the unsolved N-Queens run", () => {
    const { candidates, stepCount } = checkpointsFor("n_queens_unsolved");
    expect(selectCheckpoints(candidates, stepCount).map((item) => item.stepIndex)).toEqual([3, 7, 10, 14]);
    expect(bestByRule(candidates, stepCount).map(ids)).toEqual([ids(selectCheckpoints(candidates, stepCount))]);
  });

  it("does not depend on candidate order or mutate the candidates", () => {
    for (const name of ["hash_chaining_insert", "n_queens_unsolved"]) {
      const { candidates, stepCount } = checkpointsFor(name);
      const before = structuredClone(candidates);
      const selected = selectCheckpoints(candidates, stepCount);
      expect(candidates).toEqual(before);
      expect(selectCheckpoints([...candidates].reverse(), stepCount)).toEqual(selected);
      const shuffled = [...candidates].sort((a, b) => (a.stepIndex * 7) % 5 - (b.stepIndex * 7) % 5);
      expect(selectCheckpoints(shuffled, stepCount)).toEqual(selected);
    }
  });

  it("agrees with a brute-force search on every short fixture run", () => {
    for (const name of Object.keys(runs)) {
      const { candidates, stepCount } = checkpointsFor(name);
      if (stepCount > 32) continue;
      expect(bestByRule(candidates, stepCount).map(ids), name).toContainEqual(ids(selectCheckpoints(candidates, stepCount)));
    }
  });

  it("agrees with a brute-force search on random runs", () => {
    const random = randomGenerator(20261128);
    let changed = 0;
    for (let trial = 0; trial < 400; trial++) {
      // Half the runs mix kinds evenly. The other half have one common kind and one or two
      // rare ones, which the greedy pass tends to miss.
      const even = trial % 2 === 0;
      const stepCount = even ? 2 + Math.floor(random() * 30) : 8 + Math.floor(random() * 33);
      const kinds = ["a", "b", "c"].slice(0, (even ? 1 : 2) + Math.floor(random() * (even ? 3 : 2)));
      const odds = even ? [0.18, 0.18, 0.18] : [0.45, 0.07, 0.05];
      const candidates: LearningQuestion[] = [];
      for (let step = 1; step <= stepCount; step++) {
        kinds.forEach((kind, i) => {
          if (random() < odds[i]) candidates.push(candidate(step, kind));
        });
      }
      const selected = selectCheckpoints(candidates, stepCount);
      const best = bestByRule(candidates, stepCount);
      expect(best.map(ids), `trial ${trial}`).toContainEqual(ids(selected));
      expect(selectCheckpoints([...candidates].reverse(), stepCount)).toEqual(selected);
      if (label(selected) !== label(greedyReference(candidates, stepCount))) changed++;
    }
    // Enough runs take the variety path for the comparison to mean something.
    expect(changed).toBeGreaterThan(20);
  });

  it("finds the smallest largest gap when several followers cover the same kinds", () => {
    // Found by random search. A version that keeps dominated followers in its frontier
    // settles on 2, 6, 9, 13, whose largest gap is 4.
    const candidates = ([[1, "a"], [2, "a"], [2, "b"], [3, "a"], [3, "b"], [5, "c"], [6, "c"], [7, "a"], [8, "a"], [9, "a"], [10, "a"], [11, "c"], [13, "a"]] as const)
      .map(([step, kind]) => candidate(step, kind));
    expect(label(greedyReference(candidates, 14))).toBe("1 a, 5 c, 8 a, 11 c");
    const selected = selectCheckpoints(candidates, 14);
    expect(label(selected)).toBe("2 b, 5 c, 8 a, 11 c");
    expect(bestByRule(candidates, 14).map(ids)).toEqual([ids(selected)]);
  });

  it("selects among 1,000 candidates in a 3,000-step run in well under 100 ms", () => {
    // Kinds a and b alternate every three steps. The only c sits at step 2, which the
    // greedy pick at step 1 rules out, so the dynamic program has to run.
    const candidates = Array.from({ length: 999 }, (_, i) => candidate(3 * i + 1, i % 2 ? "b" : "a"));
    candidates.push(candidate(2, "c"));
    expect(kindCount(greedyReference(candidates, 3000))).toBe(2);
    const started = performance.now();
    const selected = selectCheckpoints(candidates, 3000);
    const elapsed = performance.now() - started;
    expect(kindCount(selected)).toBe(3);
    expect(selected).toHaveLength(8);
    expect(selected[0].stepIndex).toBe(2);
    expect(selected.slice(1).every((item, i) => item.stepIndex - selected[i].stepIndex >= 3)).toBe(true);
    expect(elapsed).toBeLessThan(100);
  });
});
