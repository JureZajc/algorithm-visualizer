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

describe("sorting Learning questions", () => {
  it.each(["merge_sort"])("derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
    const sample = run(name);
    const expected = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(expected.length).toBeGreaterThan(0);
    for (const step of sample.steps) {
      step.description = "unrelated text";
      delete step.pseudocode_line;
    }
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context)).toEqual(expected);
  });

  it.each(["merge_sort"])("provides checkpoints for %s", (name) => {
    const { algorithm, steps, context } = run(name);
    expect(selectCheckpoints(generateQuestions(algorithm, steps, context), steps.length).length).toBeGreaterThan(0);
  });

  it.each(["merge_sort_single"])("asks nothing about the one-value run %s", (name) => {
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
});
