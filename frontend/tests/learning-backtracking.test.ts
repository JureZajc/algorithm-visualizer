import { describe, expect, it } from "vitest";
import { selectCheckpoints } from "@/learning/checkpoint-selector";
import { generateQuestions } from "@/learning/question-generator";
import type { LearningQuestion } from "@/learning/types";
import type { BacktrackingStep } from "@/types/backtracking";
import { run } from "./learning-fixtures";

function questionsFor(name: string): LearningQuestion[] {
  const { algorithm, steps, context } = run(name);
  return generateQuestions(algorithm, steps, context);
}

// The step each question of a kind is asked at, with the text of its correct choice.
function answers(questions: readonly LearningQuestion[], kind: string): [number, string][] {
  return questions.filter((item) => item.kind === kind).map((item) => [item.stepIndex, item.choices[item.correctChoice]]);
}

function at(questions: readonly LearningQuestion[], stepIndex: number): LearningQuestion | undefined {
  return questions.find((item) => item.stepIndex === stepIndex);
}

describe("backtracking learning questions", () => {
  // The default Sudoku puzzle takes 1,434 steps, too many for a fixture, so a nearly solved
  // puzzle stands in for it.
  it.each(["maze_solver_default", "permutations_default", "subsets_default", "sudoku_solver_backtrack"])("asks checkpoints for %s", (name) => {
    const { algorithm, steps, context } = run(name);
    expect(selectCheckpoints(generateQuestions(algorithm, steps, context), steps.length).length).toBeGreaterThan(0);
  });

  it.each(["maze_solver_dead_end", "maze_solver_no_route", "permutations_default", "permutations_duplicates", "subsets_default",
    "sudoku_solver_backtrack", "sudoku_solver_no_solution", "sudoku_solver_cascade"])("derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
    const sample = run(name);
    const expected = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(expected.length).toBeGreaterThan(0);
    for (const step of sample.steps) {
      step.description = "unrelated text";
      delete (step as Partial<BacktrackingStep>).pseudocode_line;
    }
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context)).toEqual(expected);
  });
});

describe("Maze Solver learning questions", () => {
  it("asks whether the neighbor a new cell tries first is open, a wall, or already visited", () => {
    const open = ["Yes, the cell is open", "No, a wall blocks it", "No, it was already visited"];
    const defaults = questionsFor("maze_solver_default");
    // The default maze's wall rows block the solver, and backtracking brings it back past visited cells.
    expect(new Set(answers(defaults, "neighbor-status").map(([, answer]) => answer))).toEqual(new Set(open));
    expect(answers(defaults, "neighbor-status").find(([, answer]) => answer !== open[0])).toEqual([46, open[1]]);
    expect(at(defaults, 2)?.prompt).toBe("The solver is at row 1, column 1 and tries the cell to the right next (row 1, column 2). Can it move there?");
    expect(at(defaults, 2)?.choices).toEqual(open);

    const deadEnd = questionsFor("maze_solver_dead_end");
    expect(answers(deadEnd, "neighbor-status")).toEqual([[2, open[0]], [4, open[0]], [24, open[1]], [28, open[0]], [30, open[0]]]);
    expect(at(deadEnd, 30)?.explanation).toContain("is the exit");
    // The path turns back left, so the cell to the right of row 3, column 2 is the cell it came from.
    const winding = at(questionsFor("maze_solver_winding"), 20);
    expect(winding?.choices[winding.correctChoice]).toBe(open[2]);
    expect(winding?.explanation).toContain("Row 3, column 3 is on the current path");
  });

  it("asks what follows a ruled-out direction: the next direction in order, or backtracking after up", () => {
    const deadEnd = questionsFor("maze_solver_dead_end");
    expect(answers(deadEnd, "dead-end")).toEqual([
      [8, "Try the cell below (row 2, column 3)"],
      [10, "Try the cell to the left (row 1, column 2)"],
      [14, "Backtrack from row 1, column 3"],
      [17, "Try the cell to the left (row 1, column 1)"],
      [21, "Backtrack from row 1, column 2"],
      [26, "Try the cell below (row 3, column 1)"],
    ]);
    expect(at(deadEnd, 8)?.prompt).toBe("The solver tries every neighbor in the order right, down, left, up. At row 1, column 3, moving right would leave the maze. What does it do next?");
    // The direction just ruled out is never offered again.
    expect(at(deadEnd, 8)?.choices).toEqual(["Try the cell below (row 2, column 3)", "Try the cell to the left (row 1, column 2)", "Try the cell above (outside the maze)", "Backtrack from row 1, column 3"]);
    expect(at(deadEnd, 10)?.prompt).toContain("At row 1, column 3, the cell below (row 2, column 3) is a wall.");
    expect(at(deadEnd, 14)?.explanation).toContain("backtracks from row 1, column 3 to row 1, column 2");
    const noRoute = questionsFor("maze_solver_no_route");
    expect(at(noRoute, 36)?.prompt).toContain("the cell above (row 2, column 1) was already visited");
    // Backtracking from the start ends the search.
    expect(at(noRoute, 46)?.choices[at(noRoute, 46)!.correctChoice]).toBe("Backtrack from row 1, column 1");
    expect(at(noRoute, 46)?.explanation).toContain("It is the start, so the search ends without a route.");
    // In the default maze the solver passes the first gap, reaches the right edge, and backtracks along the top row.
    expect(answers(questionsFor("maze_solver_default"), "dead-end").slice(0, 3)).toEqual([
      [16, "Try the cell below (row 2, column 7)"], [18, "Try the cell to the left (row 1, column 6)"], [22, "Backtrack from row 1, column 7"]]);
    expect(answers(questionsFor("maze_solver_default"), "backtrack")[0]).toEqual([23, "Try the cell below (row 2, column 6)"]);
  });

  it("asks how a cell resumes its directions after the solver backtracks into it", () => {
    const deadEnd = questionsFor("maze_solver_dead_end");
    expect(answers(deadEnd, "backtrack")).toEqual([[15, "Try the cell below (row 2, column 2)"], [22, "Try the cell below (row 2, column 1)"]]);
    expect(at(deadEnd, 15)?.prompt).toBe("The solver tries every neighbor in the order right, down, left, up. It has backtracked to row 1, column 2 from the cell to the right (row 1, column 3). What does it do next?");
    expect(at(deadEnd, 15)?.explanation).toContain("instead of starting over");
    expect(answers(questionsFor("maze_solver_no_route"), "backtrack")).toEqual(answers(deadEnd, "backtrack"));
  });

  it("skips tries outside the maze and the end of a search without a route", () => {
    const deadEnd = questionsFor("maze_solver_dead_end");
    // Step 6 tries outside the maze; steps 12 and 19 follow a ruled-out left move, so up comes next, also outside.
    for (const step of [6, 12, 19]) expect(at(deadEnd, step)).toBeUndefined();
    const noRoute = questionsFor("maze_solver_no_route");
    // Steps 37 and 42 resume after backtracking with a direction outside the maze; step 47 ends the search.
    for (const step of [37, 42, 47]) expect(at(noRoute, step)).toBeUndefined();
  });

  it("asks nothing when the next step does not show the expected move", () => {
    const sample = run("maze_solver_dead_end");
    (sample.steps[15] as BacktrackingStep).active_cell = [0, 0];
    (sample.steps[3] as BacktrackingStep).type = "dead_end";
    const questions = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(at(questions, 15)).toBeUndefined();
    expect(at(questions, 2)).toBeUndefined();
  });
});

describe("Permutations learning questions", () => {
  it("asks whether a considered value is chosen or skipped because the permutation already holds it", () => {
    const questions = questionsFor("permutations_default");
    const decisions = questions.filter((item) => item.kind === "choose-or-skip");
    expect(decisions.filter((item) => item.correctChoice === 0).map((item) => item.stepIndex)).toEqual([2, 5, 9, 14, 17, 24, 26, 30, 36, 38, 46, 48, 51, 57, 59]);
    expect(decisions.filter((item) => item.correctChoice === 1).map((item) => item.stepIndex)).toEqual([4, 7, 8, 16, 21, 28, 29, 35, 42, 43, 50, 55, 63, 64, 66]);
    expect(at(questions, 4)?.prompt).toBe("A is considered for position 2 of the permutation. What happens next?");
    expect(at(questions, 4)?.choices).toEqual(["Choose A for position 2", "Skip A: it is already in the current permutation"]);
    expect(at(questions, 4)?.explanation).toContain("already in the current permutation (A)");
    expect(answers(questions, "choose-or-skip").slice(0, 3)).toEqual([[2, "Choose A for position 1"], [4, "Skip A: it is already in the current permutation"], [5, "Choose B for position 2"]]);
  });

  it("asks which value is considered after one is removed, continuing instead of starting over", () => {
    const questions = questionsFor("permutations_default");
    expect(answers(questions, "next-candidate")).toEqual([[13, "C"], [23, "B"], [45, "C"], [56, "B"]]);
    expect(at(questions, 13)?.prompt).toBe("B was removed from position 2. Which value is considered next for position 2?");
    expect(at(questions, 13)?.choices).toEqual(["A", "B", "C"]);
    // The next value is already in the permutation, so it would be considered and skipped at once.
    for (const step of [20, 34, 41, 54, 62, 65]) expect(at(questions, step)).toBeUndefined();
    // The removed value was the last one, so the search backtracks further.
    for (const step of [12, 22, 33, 44, 67]) expect(at(questions, step)).toBeUndefined();
  });

  it("asks whether a chosen value completes the permutation", () => {
    const questions = questionsFor("permutations_default");
    const completions = answers(questions, "complete-or-extend");
    expect(completions.filter(([, answer]) => answer.startsWith("Record"))).toEqual([
      [10, "Record A, B, C as a complete permutation"], [18, "Record A, C, B as a complete permutation"], [31, "Record B, A, C as a complete permutation"],
      [39, "Record B, C, A as a complete permutation"], [52, "Record C, A, B as a complete permutation"], [60, "Record C, B, A as a complete permutation"]]);
    expect(completions.filter(([, answer]) => answer === "Move on to fill the next position").map(([step]) => step)).toEqual([3, 6, 15, 25, 27, 37, 47, 49, 58]);
    expect(at(questions, 6)?.choices).toEqual(["Record A, B as a complete permutation", "Move on to fill the next position"]);
  });

  it("asks nothing about a repeated value, since the view does not show which copy is used", () => {
    const questions = questionsFor("permutations_duplicates");
    const decisions = questions.filter((item) => item.kind === "choose-or-skip");
    expect(decisions.length).toBeGreaterThan(0);
    expect(decisions.every((item) => item.prompt.startsWith("B is considered"))).toBe(true);
    expect(questions.some((item) => item.kind === "next-candidate")).toBe(false);
    expect(answers(questions, "complete-or-extend").at(-1)).toEqual([60, "Record B, A, A as a complete permutation"]);
  });

  it("asks nothing when the next step does not show the expected choice", () => {
    const sample = run("permutations_default");
    (sample.steps[5] as BacktrackingStep).type = "try";
    expect(at(generateQuestions(sample.algorithm, sample.steps, sample.context), 5)).toBeUndefined();
  });
});

describe("Subsets learning questions", () => {
  it("asks whether the search decides the next value or records the subset", () => {
    const questions = questionsFor("subsets_default");
    const decisions = answers(questions, "next-decision");
    expect(decisions.filter(([, answer]) => answer.startsWith("Decide"))).toEqual([
      [3, "Decide whether to include B"], [5, "Decide whether to include C"], [13, "Decide whether to include C"],
      [21, "Decide whether to include B"], [23, "Decide whether to include C"], [31, "Decide whether to include C"]]);
    expect(decisions.filter(([, answer]) => answer.startsWith("Record"))).toEqual([
      [7, "Record the subset A, B, C"], [10, "Record the subset A, B"], [15, "Record the subset A, C"], [18, "Record the subset A"],
      [25, "Record the subset B, C"], [28, "Record the subset B"], [33, "Record the subset C"], [36, "Record the empty subset"]]);
    expect(at(questions, 10)?.prompt).toBe("C was left out of the current subset. What happens next?");
    expect(at(questions, 10)?.choices).toEqual(["Decide whether to include another value", "Record the subset A, B"]);
  });

  it("asks which decision is undone after a subset is recorded, and when the search finishes", () => {
    const questions = questionsFor("subsets_default");
    expect(answers(questions, "after-record")).toEqual([
      [8, "Remove C"], [11, "Remove B"], [16, "Remove C"], [19, "Remove A"],
      [26, "Remove C"], [29, "Remove B"], [34, "Remove C"], [37, "Finish: every subset has been recorded"]]);
    expect(at(questions, 11)?.prompt).toBe("The subset A, B was recorded. What happens next?");
    // C is left out of A, B, but its include branch came first, so including it is not next.
    expect(at(questions, 11)?.choices).toEqual(["Remove A", "Remove B", "Include C", "Finish: every subset has been recorded"]);
    expect(at(questions, 37)?.choices).toEqual(["Include C", "Finish: every subset has been recorded"]);
    expect(at(questions, 37)?.explanation).toContain("All 8 subsets have been recorded.");
  });

  it("asks nothing after a decide or remove step, whose next move is fixed and already shown", () => {
    const questions = questionsFor("subsets_default");
    for (const step of [2, 4, 6, 9, 12, 17, 20]) expect(at(questions, step)).toBeUndefined();
  });

  it("asks nothing when a value is repeated", () => {
    expect(questionsFor("subsets_duplicates")).toEqual([]);
  });
});

describe("Sudoku Solver learning questions", () => {
  it("asks whether a tried digit fits before the try step marks its conflicts", () => {
    const questions = questionsFor("sudoku_solver_backtrack");
    const digits = questions.filter((item) => item.kind === "digit-validity");
    expect(digits.filter((item) => item.correctChoice === 0).map((item) => item.stepIndex)).toEqual([1, 26, 28, 30, 34, 36]);
    expect(digits.filter((item) => item.correctChoice === 1).map((item) => item.stepIndex)).toEqual([3, 5, 7, 9, 11, 13, 15, 17, 19, 24, 32]);
    expect(at(questions, 3)?.prompt).toBe("The solver tries 1 at row 1, column 8 next. Can 1 go there?");
    expect(at(questions, 3)?.choices).toEqual(["Yes, 1 fits", "No, 1 is already in its row, column, or box"]);
    // The 1 that rules it out was placed by the solver at step 2.
    expect(at(questions, 3)?.explanation).toBe("1 already appears at row 1, column 3 (same row), so it cannot go here.");
    expect(at(questions, 7)?.explanation).toBe("3 already appears at row 1, column 2 (same row), row 2, column 7 (same box), and row 8, column 8 (same column), so it cannot go here.");
    expect(at(questions, 26)?.explanation).toContain("so the solver places it");
  });

  it("asks what happens when no digit fits: undo the last digit placed, or report no solution", () => {
    const backtrack = questionsFor("sudoku_solver_backtrack");
    expect(answers(backtrack, "no-digit-fits")).toEqual([[21, "Remove 1 from row 1, column 3"]]);
    expect(at(backtrack, 21)?.prompt).toBe("9 conflicts at row 1, column 8, so every digit from 1 to 9 has failed there. What happens next?");
    expect(at(backtrack, 21)?.choices).toEqual([
      "Try 1 at row 1, column 8 again", "Leave row 1, column 8 empty and fill the next empty cell", "Remove 1 from row 1, column 3", "Report that the puzzle has no solution"]);
    // Every cell before row 1, column 1 is a given, so nothing can be undone.
    const noSolution = questionsFor("sudoku_solver_no_solution");
    expect(answers(noSolution, "no-digit-fits")).toEqual([[19, "Report that the puzzle has no solution"]]);
    expect(at(noSolution, 19)?.choices).toHaveLength(3);
  });

  it("asks how the search resumes after a digit is removed", () => {
    const questions = questionsFor("sudoku_solver_backtrack");
    expect(answers(questions, "backtrack")).toEqual([[22, "Try 2 at row 1, column 3"]]);
    expect(at(questions, 22)?.prompt).toBe("The branch with 1 at row 1, column 3 failed, so 1 was removed. What happens next?");
    expect(at(questions, 22)?.choices).toEqual([
      "Try 2 at row 1, column 3", "Try 1 at row 1, column 3 again", "Leave row 1, column 3 empty and fill the next empty cell", "Report that the puzzle has no solution"]);
    expect(at(questions, 22)?.explanation).toContain("does not start over");
  });

  it("asks about backtracking further when the removed digit was 9", () => {
    const questions = questionsFor("sudoku_solver_cascade");
    expect(answers(questions, "no-digit-fits")).toEqual([[51, "Remove 9 from row 5, column 8"]]);
    // 9 leaves row 5, column 8 without digits, so the 1 placed before it goes too.
    expect(answers(questions, "backtrack")).toEqual([[52, "Remove 1 from row 5, column 2"], [53, "Try 2 at row 5, column 2"]]);
    expect(at(questions, 52)?.choices).toEqual([
      "Try 1 at row 5, column 8 again", "Leave row 5, column 8 empty and fill the next empty cell", "Remove 1 from row 5, column 2", "Report that the puzzle has no solution"]);
    expect(at(questions, 52)?.explanation).toContain("9 was the last digit");
    expect(at(questions, 53)?.choices.at(-1)).toBe("Remove 6 from row 4, column 5");
  });

  it("asks nothing before place, solution, and done steps, or when a step does not match", () => {
    const questions = questionsFor("sudoku_solver_backtrack");
    for (const step of [2, 4, 27, 37, 38, 39]) expect(at(questions, step)).toBeUndefined();
    const sample = run("sudoku_solver_backtrack");
    const conflicts = (sample.steps[3] as BacktrackingStep).result as { conflicts: number[][] };
    conflicts.conflicts = [];
    (sample.steps[21] as BacktrackingStep).active_cell = [0, 7];
    const changed = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(at(changed, 3)).toBeUndefined();
    expect(at(changed, 21)).toBeUndefined();
  });
});
