import { describe, expect, it } from "vitest";
import { selectCheckpoints } from "@/learning/checkpoint-selector";
import { generateQuestions } from "@/learning/question-generator";
import type { LearningQuestion, LearningRunContext } from "@/learning/types";
import { run } from "./learning-fixtures";

function questionsFor(name: string, context?: LearningRunContext) {
  const sample = run(name);
  return generateQuestions(sample.algorithm, sample.steps, context ?? sample.context);
}

/** [step index, text of the correct choice] for each question of one kind. */
function answers(questions: readonly LearningQuestion[], kind: string) {
  return questions.filter((item) => item.kind === kind).map((item) => [item.stepIndex, item.choices[item.correctChoice]]);
}

function at(questions: readonly LearningQuestion[], stepIndex: number) {
  const found = questions.find((item) => item.stepIndex === stepIndex);
  if (!found) throw new Error(`No question at step ${stepIndex}`);
  return found;
}

describe("Unique Paths questions", () => {
  it("asks which cells an inner cell reads at its compare step", () => {
    const questions = questionsFor("unique_paths_default");
    const dependencies = answers(questions, "dependencies");
    // The first row and column are set to 1 in steps 1 to 9, then every inner cell is compared and updated.
    expect(dependencies.map(([step]) => step)).toEqual([10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]);
    const question = at(questions, 26);
    expect(question.prompt).toBe("Which cells are read to fill [Row 2, Col 3]?");
    expect(question.choices[question.correctChoice]).toBe("[Row 1, Col 3] and [Row 2, Col 2]");
    expect([...question.choices].sort()).toEqual(["Only [Row 2, Col 2]", "[Row 1, Col 2] and [Row 1, Col 3]",
      "[Row 1, Col 2] and [Row 2, Col 2]", "[Row 1, Col 3] and [Row 2, Col 2]"]);
    // Every answer reads the same two neighbours, so the choices rotate to move it around.
    expect(new Set(questions.filter((item) => item.kind === "dependencies").map((item) => item.correctChoice)).size).toBe(4);
  });

  it("asks how many paths an inner cell stores at its update step", () => {
    const questions = questionsFor("unique_paths_default");
    expect(answers(questions, "computed-value")).toEqual([[11, "2"], [13, "3"], [15, "4"], [17, "5"], [19, "6"], [21, "7"],
      [23, "3"], [25, "6"], [27, "10"], [29, "15"], [31, "21"], [33, "28"]]);
    const question = at(questions, 27);
    expect(question.prompt).toBe("How many paths are stored in [Row 2, Col 3] next?");
    // Multiplying the two counts is offered as a distractor.
    expect(question.choices).toEqual(["4", "6", "10", "24"]);
    expect(question.explanation).toContain("4 + 6 = 10 paths");
  });

  it("asks nothing in a single-row grid, which has no inner cells", () => {
    expect(questionsFor("unique_paths_single_row")).toEqual([]);
  });
});

describe("dynamic programming questions", () => {
  it.each(["unique_paths_default"])("derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
    const sample = run(name);
    const expected = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(expected.length).toBeGreaterThan(0);
    for (const step of sample.steps) {
      step.description = "unrelated text";
      delete step.pseudocode_line;
    }
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context)).toEqual(expected);
  });

  it.each(["unique_paths_default"])("provides checkpoints for the default input in %s", (name) => {
    const sample = run(name);
    expect(selectCheckpoints(generateQuestions(sample.algorithm, sample.steps, sample.context), sample.steps.length).length).toBeGreaterThan(0);
  });
});
