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
  it.each(["maze_solver_default"])("asks at least one checkpoint for the default input in %s", (name) => {
    const { algorithm, steps, context } = run(name);
    expect(selectCheckpoints(generateQuestions(algorithm, steps, context), steps.length).length).toBeGreaterThan(0);
  });

  it.each(["maze_solver_dead_end", "maze_solver_no_route"])("derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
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
    expect(answers(defaults, "neighbor-status")).toEqual([2, 4, 6, 8, 10, 12].map((step) => [step, open[0]]));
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
    expect(answers(questionsFor("maze_solver_default"), "dead-end")).toEqual(
      [16, 20, 24, 28, 32, 36].map((step, i) => [step, `Try the cell below (row ${i + 2}, column 7)`]));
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
