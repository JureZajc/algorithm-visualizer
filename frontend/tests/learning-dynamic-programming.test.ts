import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { DynamicProgrammingVisualizer } from "@/components/dynamic-programming-visualizer";
import { selectCheckpoints } from "@/learning/checkpoint-selector";
import { generateQuestions } from "@/learning/question-generator";
import type { LearningQuestion, LearningRunContext } from "@/learning/types";
import type { DynamicProgrammingStep } from "@/types/dynamic-programming";
import { run } from "./learning-fixtures";

vi.mock("@/lib/api", () => ({
  fetchDynamicProgrammingSteps: vi.fn(async () => {
    const sample = run("coin_change_default");
    return { algorithm: sample.algorithm, input: sample.context.dynamicProgrammingInput, steps: sample.steps, step_count: sample.steps.length };
  }),
}));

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

describe("Coin Change questions", () => {
  it("asks which cells a cell reads, from the same row when its coin fits and from above only when it does not", () => {
    const questions = questionsFor("coin_change_default");
    expect(answers(questions, "dependencies").map(([step]) => step)).toEqual(Array.from({ length: 18 }, (_, i) => 2 * i + 1));
    const fits = at(questions, 21);
    expect(fits.prompt).toBe("Which cells are read to fill [Coin 3, Amount 5]?");
    expect(fits.choices[fits.correctChoice]).toBe("[Coin 1, Amount 5] and [Coin 3, Amount 2]");
    // Reading amount 2 from the row above would use coin 3 at most once, as 0/1 knapsack does.
    expect(fits.choices).toContain("[Coin 1, Amount 2] and [Coin 1, Amount 5]");
    const tooLarge = at(questions, 13);
    expect(tooLarge.prompt).toBe("Which cells are read to fill [Coin 3, Amount 1]?");
    expect(tooLarge.choices[tooLarge.correctChoice]).toBe("Only [Coin 1, Amount 1]");
    expect(tooLarge.explanation).toContain("Coin 3 is larger than amount 1");
  });

  it("asks for the fewest coins each cell stores", () => {
    const questions = questionsFor("coin_change_default");
    expect(answers(questions, "computed-value")).toEqual([[2, "1"], [4, "2"], [6, "3"], [8, "4"], [10, "5"], [12, "6"],
      [14, "1"], [16, "2"], [18, "1"], [20, "2"], [22, "3"], [24, "2"], [26, "1"], [28, "2"], [30, "1"], [32, "1"], [34, "2"], [36, "2"]]);
    const kept = at(questions, 36);
    expect(kept.prompt).toBe("The active cell [Coin 4, Amount 6] holds the fewest coins that make amount 6 from coins 1, 3 and 4. Which value is stored there?");
    expect(kept.choices).toEqual(["1", "2", "3"]);
    expect(kept.explanation).toBe("Without coin 4, the cell above needs 2. Using coin 4 takes one coin more than amount 2 needs in this row: 2 + 1 = 3. The smaller count, 2, is stored.");
    // The unreachable amount above is offered as a distractor.
    expect(at(questions, 2).choices).toEqual(["0", "1", "2", "inf"]);
  });

  it("asks about amounts that cannot be made, which the table shows as inf", () => {
    const questions = questionsFor("coin_change_unreachable");
    expect(answers(questions, "computed-value")).toEqual([[2, "inf"], [4, "1"], [6, "inf"], [8, "inf"], [10, "1"], [12, "inf"]]);
    expect(at(questions, 6).explanation).toContain("Both options are inf, so the cell stays inf.");
    expect(answers(questions, "dependencies").map(([, answer]) => answer)).toEqual(["Only [No coins, Amount 1]",
      "[No coins, Amount 2] and [Coin 2, Amount 0]", "[No coins, Amount 3] and [Coin 2, Amount 1]",
      "Only [Coin 2, Amount 1]", "Only [Coin 2, Amount 2]", "Only [Coin 2, Amount 3]"]);
  });

  it("never asks about amount 0, which the run sets to 0 coins before filling any cell", () => {
    const sample = run("coin_change_default");
    const questions = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(questions.filter((item) => (sample.steps[item.stepIndex] as DynamicProgrammingStep).active_cell?.[1] === 0)).toEqual([]);
  });

  it("asks nothing when a coin repeats, since two rows then share a label", () => {
    expect(questionsFor("coin_change_repeated_coin")).toEqual([]);
  });

  it("needs the run's coins to name the rows", () => {
    expect(questionsFor("coin_change_default", {})).toEqual([]);
    expect(questionsFor("coin_change_default", { dynamicProgrammingInput: { coins: [1, 3, 4], amount: 5 } })).toEqual([]);
  });
});

describe("Knapsack questions", () => {
  it("asks which cells a cell reads, from the row above when the item fits", () => {
    const questions = questionsFor("knapsack_default");
    // Capacity 0 cells (compare steps 1, 13, 25 and 37) are never asked about.
    expect(answers(questions, "dependencies").map(([step]) => step)).toEqual([3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 27, 29, 31, 33, 35, 39, 41, 43, 45, 47]);
    const fits = at(questions, 23);
    expect(fits.prompt).toBe("Which cells are read to fill [Item 2 w3, Cap 5]?");
    expect(fits.choices[fits.correctChoice]).toBe("[Item 1 w2, Cap 2] and [Item 1 w2, Cap 5]");
    // Reading capacity 2 from the same row would take item 2 twice.
    expect(fits.choices).toContain("[Item 1 w2, Cap 5] and [Item 2 w3, Cap 2]");
    const tooHeavy = at(questions, 15);
    expect(tooHeavy.choices[tooHeavy.correctChoice]).toBe("Only [Item 1 w2, Cap 1]");
  });

  it("asks whether an item that fits is taken or skipped, stating its value", () => {
    const questions = questionsFor("knapsack_default");
    expect(answers(questions, "take-or-skip")).toEqual([[6, "Take item 1"], [8, "Take item 1"], [10, "Take item 1"], [12, "Take item 1"],
      [20, "Take item 2"], [22, "Take item 2"], [24, "Take item 2"], [34, "Take item 3"], [36, "Skip item 3"], [48, "Skip item 4"]]);
    const skipped = at(questions, 36);
    expect(skipped.prompt).toBe("Item 3 weighs 4 and is worth 5. Does the best value at capacity 5 take item 3 or skip it?");
    expect(skipped.explanation).toBe("Skipping keeps 7 from the cell above. Taking it adds 5 to 0, the best at capacity 1 without it, for 5. 5 is less than 7, so item 3 is skipped.");
  });

  it("asks for the stored value when the item does not fit", () => {
    const questions = questionsFor("knapsack_default");
    expect(answers(questions, "computed-value")).toEqual([[4, "0"], [16, "0"], [18, "3"],
      [28, "0"], [30, "3"], [32, "4"], [40, "0"], [42, "3"], [44, "4"], [46, "5"]]);
    const question = at(questions, 32);
    expect(question.prompt).toBe("Item 3 weighs 4 and is worth 5. What best value is stored in the active cell [Item 3 w4, Cap 3]?");
    expect(question.choices).toEqual(["3", "4", "5", "9"]);
  });

  it("asks nothing at capacity 0, where nothing fits and every cell stores 0", () => {
    for (const name of ["knapsack_default", "knapsack_tie"]) {
      const sample = run(name);
      const atCapacityZero = generateQuestions(sample.algorithm, sample.steps, sample.context)
        .filter((item) => (sample.steps[item.stepIndex] as DynamicProgrammingStep).active_cell?.[1] === 0);
      expect(atCapacityZero, name).toEqual([]);
    }
  });

  it("asks for the value, not the choice, when taking and skipping tie", () => {
    const questions = questionsFor("knapsack_tie");
    expect(answers(questions, "take-or-skip").map(([step]) => step)).toEqual([4, 6]);
    const tie = at(questions, 12);
    expect(tie.kind).toBe("computed-value");
    expect(tie.choices[tie.correctChoice]).toBe("2");
    expect(tie.explanation).toContain("Both give 2, so 2 is stored.");
  });

  it("needs the run's weights and values", () => {
    expect(questionsFor("knapsack_default", {})).toEqual([]);
    expect(questionsFor("knapsack_default", { dynamicProgrammingInput: { weights: [2, 3, 4, 5], values: [3, 4, 5], capacity: 5 } })).toEqual([]);
  });
});

describe("LCS questions", () => {
  it("asks for the length each cell stores, extending the diagonal on a match and keeping the larger neighbour otherwise", () => {
    const questions = questionsFor("lcs_default");
    expect(answers(questions, "computed-value")).toEqual([[2, "1"], [4, "1"], [6, "1"], [8, "1"], [10, "1"], [12, "1"], [14, "1"], [16, "2"],
      [18, "2"], [20, "1"], [22, "2"], [24, "2"], [26, "1"], [28, "2"], [30, "3"], [32, "1"], [34, "2"], [36, "3"]]);
    const match = at(questions, 16);
    expect(match.prompt).toBe("The active cell [C, C] compares 'C' with 'C'. Which LCS length is stored there?");
    expect(match.choices).toEqual(["1", "2", "3"]);
    expect(match.explanation).toBe("'C' matches 'C', so the cell extends the diagonal: 1 + 1 = 2.");
    expect(at(questions, 36).explanation).toBe("'F' and 'E' differ, so the cell keeps the larger of the cell above (3) and the cell to the left (2): 3.");
  });

  it("asks for the longest common subsequence once the table is full", () => {
    const question = at(questionsFor("lcs_default"), 37);
    expect(question.kind).toBe("lcs-string");
    expect(question.prompt).toBe("The table is full. Which string is a longest common subsequence of 'ABCDEF' and 'ACE'?");
    expect(question.choices).toEqual(["'ABC'", "'AC'", "'ACE'", "'DEF'"]);
    expect(question.choices[question.correctChoice]).toBe("'ACE'");
  });

  it("never offers another longest common subsequence as a distractor", () => {
    // 'A' and 'B' are both longest common subsequences of 'AB' and 'BA'. The backend reports 'A'.
    const question = at(questionsFor("lcs_two_answers"), 9);
    expect(question.choices).toEqual(["'A'", "'AB'", "'BA'"]);
    expect(question.choices[question.correctChoice]).toBe("'A'");
  });

  it("asks nothing when a string is empty", () => {
    expect(questionsFor("lcs_empty")).toEqual([]);
  });

  it("needs the run's strings to name the cells", () => {
    expect(questionsFor("lcs_default", {})).toEqual([]);
    expect(questionsFor("lcs_default", { dynamicProgrammingInput: { text_a: "ABCDE", text_b: "ACE" } })).toEqual([]);
  });
});

describe("Edit Distance questions", () => {
  it("asks which edit gives a cell its lowest cost when exactly one does", () => {
    const questions = questionsFor("edit_distance_cat_cut");
    expect(answers(questions, "edit-operation")).toEqual([[8, "Keep 'c' (diagonal, no edit)"], [10, "Insert 'u' (cell to the left + 1)"],
      [12, "Insert 't' (cell to the left + 1)"], [14, "Delete 'a' (cell above + 1)"], [16, "Replace 'a' with 'u' (diagonal + 1)"],
      [20, "Delete 't' (cell above + 1)"], [24, "Keep 't' (diagonal, no edit)"]]);
    const replace = at(questions, 16);
    expect(replace.prompt).toBe("The active cell [a, u] compares source 'a' with target 'u'. Which edit gives its lowest cost?");
    expect(replace.explanation).toBe("'a' and 'u' differ. Deleting costs 1 + 1 = 2, inserting 1 + 1 = 2, and replacing 0 + 1 = 1. Replacing 'a' with 'u' is cheapest, so 1 is stored.");
    // Replacing a character with itself is never cheapest, so a match does not offer it.
    expect(at(questions, 8).choices).toEqual(["Delete 'c' (cell above + 1)", "Insert 'c' (cell to the left + 1)", "Keep 'c' (diagonal, no edit)"]);
  });

  it("asks for the cost instead when two edits tie", () => {
    const questions = questionsFor("edit_distance_cat_cut");
    // At [a, t] inserting and replacing both cost 2, and at [t, u] deleting and replacing do.
    expect(answers(questions, "computed-value")).toEqual([[18, "2"], [22, "2"]]);
    const match = at(questionsFor("edit_distance_match_tie"), 22);
    // Keeping 'e' costs the diagonal, 1, and deleting it costs 0 + 1 = 1 as well.
    expect(match.kind).toBe("computed-value");
    expect(match.choices[match.correctChoice]).toBe("1");
    expect(match.explanation).toBe("'e' matches 'e', so keeping it costs the diagonal, 1. Deleting would cost 1 and inserting 3. Neither is cheaper, so 1 is stored.");
  });

  it("asks nothing when only the empty-prefix row and column are filled", () => {
    expect(questionsFor("edit_distance_empty")).toEqual([]);
  });

  it("needs the run's strings to name the cells", () => {
    expect(questionsFor("edit_distance_cat_cut", {})).toEqual([]);
  });
});

describe("dynamic programming questions", () => {
  it.each(["unique_paths_default", "coin_change_default", "coin_change_unreachable", "knapsack_default", "knapsack_tie", "lcs_default", "lcs_two_answers",
    "edit_distance_cat_cut", "edit_distance_match_tie"])("derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
    const sample = run(name);
    const expected = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(expected.length).toBeGreaterThan(0);
    for (const step of sample.steps) {
      step.description = "unrelated text";
      delete step.pseudocode_line;
    }
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context)).toEqual(expected);
  });

  // The *_default runs use each algorithm's default input. Edit Distance's default, kitten to
  // sitting, takes 99 steps, so its fixture is the shorter cat to cut.
  it.each(["unique_paths_default", "coin_change_default", "knapsack_default", "lcs_default", "edit_distance_cat_cut"])("provides checkpoints for %s", (name) => {
    const sample = run(name);
    expect(selectCheckpoints(generateQuestions(sample.algorithm, sample.steps, sample.context), sample.steps.length).length).toBeGreaterThan(0);
  });

  it("passes the run's input from the visualizer, so Coin Change can name its coins", async () => {
    render(createElement(DynamicProgrammingVisualizer, { algorithms: [], isMetadataLoading: false, metadataError: null }));
    fireEvent.change(screen.getByLabelText("Dynamic programming algorithm"), { target: { value: "coin_change" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Learning mode" }));
    fireEvent.click(screen.getByRole("button", { name: "Start visualization" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Jump to last step" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Jump to last step" }));
    expect(screen.getByRole("heading", { name: "What happens next?" })).toBeTruthy();
    expect(screen.getByText("Which cells are read to fill [Coin 1, Amount 1]?")).toBeTruthy();
  });
});
