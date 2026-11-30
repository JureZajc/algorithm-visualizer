import { describe, expect, it } from "vitest";
import { selectCheckpoints } from "@/learning/checkpoint-selector";
import { generateQuestions } from "@/learning/question-generator";
import type { LearningQuestion } from "@/learning/types";
import type { GraphStep } from "@/types/graph";
import { run } from "./learning-fixtures";

function questions(name: string, kind?: string, mutate?: (steps: GraphStep[]) => void): LearningQuestion[] {
  const { algorithm, steps, context } = run(name);
  mutate?.(steps as GraphStep[]);
  const all = generateQuestions(algorithm, steps, context);
  return kind ? all.filter((item) => item.kind === kind) : all;
}

const answers = (items: readonly LearningQuestion[]) => items.map((item) => [item.stepIndex, item.choices[item.correctChoice]]);

describe("graph learning questions", () => {
  // The first preset, Simple path, is what each algorithm runs on before the learner changes anything.
  it.each(["dijkstra_default"])("asks at least one checkpoint in the default run %s", (name) => {
    const { algorithm, steps, context } = run(name);
    expect(selectCheckpoints(generateQuestions(algorithm, steps, context), steps.length).length).toBeGreaterThan(0);
  });

  it.each(["dijkstra_weighted", "dijkstra_tie"])("derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
    const sample = run(name);
    const expected = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(expected.length).toBeGreaterThan(0);
    for (const step of sample.steps) {
      step.description = "unrelated text";
      delete step.pseudocode_line;
    }
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context)).toEqual(expected);
  });

  describe("Dijkstra", () => {
    it("asks which queued node has the smallest distance", () => {
      const weighted = questions("dijkstra_weighted", "next-node");
      expect(answers(weighted)).toEqual([[7, "Node C"], [14, "Node B"], [20, "Node E"], [27, "Node F"]]);
      expect(weighted[0].prompt).toBe("Which node will Dijkstra remove from the priority queue next?");
      // D and E are not reached yet, so they fill out the choices.
      expect(weighted[0].choices).toEqual(["Node B", "Node C", "Node D", "Node E"]);
      expect(weighted[0].explanation).toBe("Dijkstra removes the queued node with the smallest distance. C has distance 2, less than B (distance 4).");
      // D and E are in the other component and stay unreached.
      expect(answers(questions("dijkstra_unreachable", "next-node"))).toEqual([[7, "Node B"]]);
    });

    it("skips a queue with one node or a tie for the smallest distance", () => {
      // Simple path queues one node at a time.
      expect(questions("dijkstra_default", "next-node")).toEqual([]);
      // B and C both have distance 2 when A is done, and the tie-break is not shown. D is alone at the end.
      expect(answers(questions("dijkstra_tie", "next-node"))).toEqual([[12, "Node C"]]);
    });

    it("asks the distance an inspected edge leaves on an unsettled neighbor", () => {
      const weighted = questions("dijkstra_weighted", "relax-edge");
      expect(answers(weighted)).toEqual([[11, "3"], [13, "5"], [19, "8"], [24, "7"], [26, "6"]]);
      expect(weighted[0].prompt).toBe("Dijkstra inspects C → B, an edge of weight 1. What is B's distance after this step?");
      expect(weighted[0].choices).toEqual(["1", "3", "4"]);
      expect(weighted[0].explanation).toBe("The path through C gives B 2 + 1 = 3, less than its current 4, so Dijkstra lowers its distance to 3.");
      expect(weighted[1].explanation).toBe("E had no distance yet. The path through C gives it 2 + 3 = 5.");
      // An equal distance is no improvement.
      const tie = questions("dijkstra_tie", "relax-edge");
      expect(answers(tie)).toEqual([[11, "3"], [16, "3"]]);
      expect(tie[1].choices).toEqual(["1", "3"]);
      expect(tie[1].explanation).toBe("The path through C would give D 2 + 1 = 3, which is not less than its current 3, so its distance stays 3.");
    });

    it("skips edges from the start node and edges back to settled nodes", () => {
      // From distance 0 the new distance is the edge weight itself. Every edge back to a settled
      // node, such as B → A at step 7, keeps that node's distance.
      expect(answers(questions("dijkstra_default", "relax-edge"))).toEqual([[9, "2"], [14, "3"], [19, "4"]]);
    });

    it("asks nothing when the next step does not show the expected answer", () => {
      expect(questions("dijkstra_weighted", undefined, (steps) => { steps[7].current = "B"; }).some((item) => item.stepIndex === 7)).toBe(false);
      expect(questions("dijkstra_weighted", undefined, (steps) => { steps[11].distances!.B = 4; }).some((item) => item.stepIndex === 11)).toBe(false);
    });
  });
});
