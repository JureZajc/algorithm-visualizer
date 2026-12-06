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
  it.each(["dijkstra_default", "a_star_default", "bellman_ford_default", "topological_sort_default", "kruskal_default", "prim_default"])("asks at least one checkpoint in the default run %s", (name) => {
    const { algorithm, steps, context } = run(name);
    expect(selectCheckpoints(generateQuestions(algorithm, steps, context), steps.length).length).toBeGreaterThan(0);
  });

  it.each(["dijkstra_weighted", "dijkstra_tie", "a_star_friendly", "bellman_ford_negative", "bellman_ford_cycle", "topological_sort_dag", "kruskal_mst", "prim_mst"])("derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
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

  describe("A*", () => {
    it("asks which open-set node has the smallest f = g + h", () => {
      const friendly = questions("a_star_friendly", "next-node");
      expect(answers(friendly)).toEqual([[7, "Node B"], [14, "Node D"], [19, "Node C"], [24, "Node E"], [31, "Node F"]]);
      expect(friendly[0].prompt).toBe("A* removes the open-set node with the smallest f = g + h. Which node does it remove next?");
      expect(friendly[1].choices).toEqual(["Node C", "Node D", "Node E", "Node F"]);
      expect(friendly[1].explanation).toBe("D has f = 4 + 3.01 = 7.01, less than C (f = 2 + 5.56 = 7.56) and E (f = 5 + 3.57 = 8.57).");
    });

    it("skips ties in f and runs without the heuristics the stats list", () => {
      // B and C mirror each other, so both have f = 3 + 3 when A is done. Then C ties with D at 6 + 0.
      expect(questions("a_star_tie", "next-node")).toEqual([]);
      const { algorithm, steps, context } = run("a_star_friendly");
      expect(generateQuestions(algorithm, steps, { ...context, heuristics: undefined }).some((item) => item.kind === "next-node")).toBe(false);
      // With these heuristics C would come first, which step 7 contradicts.
      const misleading = { ...context, heuristics: { ...context.heuristics, C: 4 } };
      expect(generateQuestions(algorithm, steps, misleading).some((item) => item.stepIndex === 7)).toBe(false);
    });

    it("asks the g-score an inspected edge leaves on a neighbor that is not closed", () => {
      const friendly = questions("a_star_friendly", "relax-edge");
      expect(answers(friendly)).toEqual([[11, "4"], [13, "5"], [18, "6"], [23, "4"], [29, "6"], [30, "9"], [36, "8"]]);
      expect(friendly[3].prompt).toBe("A* inspects C → E, an edge of weight 2. What is E's g-score after this step?");
      expect(friendly[3].choices).toEqual(["2", "4", "5"]);
      expect(friendly[3].explanation).toBe("The path through C gives E 2 + 2 = 4, less than its current 5, so A* lowers its g-score to 4.");
      expect(friendly[4].explanation).toBe("The path through E would give F 4 + 2 = 6, which is not less than its current 6, so its g-score stays 6.");
      expect(answers(questions("a_star_default", "relax-edge"))).toEqual([[9, "2"], [14, "3"], [19, "4"]]);
    });
  });

  describe("topological sort", () => {
    it("asks which node joins the order next, offering only nodes still waiting on an edge", () => {
      const dag = questions("topological_sort_dag", "next-node");
      // Steps 10 and 15 follow an inspected edge, so they ask about that edge instead. G, the last
      // node, has no waiting node to compare with.
      expect(answers(dag)).toEqual([[1, "Node A"], [6, "Node B"], [13, "Node D"], [18, "Node F"]]);
      expect(dag[0].prompt).toBe("Which node does topological sort add to the order next?");
      // C is in the frontier too and could equally go next, so it is not offered.
      expect(dag[1].choices).toEqual(["Node B", "Node D", "Node E", "Node F"]);
      expect(dag[1].explanation).toBe("B has in-degree 0: no edge into it comes from a node not yet ordered. D, E, and F still have incoming edges from nodes not yet ordered.");
      const sources = questions("topological_sort_sources", "next-node");
      expect(answers(sources)).toEqual([[1, "Node A"], [8, "Node C"]]);
      expect(sources[0].choices).toEqual(["Node A", "Node C", "Node D", "Node E"]);
      const chain = questions("topological_sort_default", "next-node");
      expect(answers(chain)).toEqual([[1, "Node A"], [4, "Node B"], [7, "Node C"], [10, "Node D"]]);
      expect(chain[3].explanation).toBe("D has in-degree 0: no edge into it comes from a node not yet ordered. E still has an incoming edge from a node not yet ordered.");
    });

    it("asks whether an inspected edge frees its target to join the frontier", () => {
      const dag = questions("topological_sort_dag", "frontier-join");
      expect(dag.map((item) => [item.stepIndex, item.correctChoice])).toEqual([[3, 0], [5, 0], [8, 0], [10, 1], [12, 0], [15, 1], [17, 0], [20, 0]]);
      expect(dag[3].prompt).toBe("After inspecting B → E, what does topological sort do with E?");
      expect(dag[3].choices).toEqual(["Add E to the frontier", "Wait: E still has an edge from a node not yet ordered"]);
      expect(dag[3].explanation).toBe("E's in-degree drops from 2 to 1: another edge into E comes from a node not yet ordered, so E waits.");
      expect(dag[4].explanation).toBe("C → E was E's last remaining incoming edge. Its in-degree drops to 0, so E joins the frontier.");
      // B's other incoming edge comes from D, inside the cycle, so B never joins.
      expect(answers(questions("topological_sort_cycle", "frontier-join"))).toEqual([[3, "Wait: B still has an edge from a node not yet ordered"]]);
    });

    it("skips an edge drawn twice, whose arrows hide part of the in-degree", () => {
      // A → B appears twice: the first copy leaves B waiting although every arrow into B comes from A.
      expect(answers(questions("topological_sort_parallel", "frontier-join"))).toEqual([[7, "Add C to the frontier"]]);
    });
  });

  describe("Kruskal", () => {
    it("asks whether an inspected edge would close a cycle in the spanning tree", () => {
      const mst = questions("kruskal_mst", "edge-decision");
      expect(mst.map((item) => [item.stepIndex, item.correctChoice])).toEqual([[1, 0], [3, 0], [5, 0], [7, 0], [9, 1], [11, 0], [13, 1], [15, 1], [17, 1]]);
      expect(mst[4].prompt).toBe("Kruskal inspects A-B (4). Does it accept or reject the edge?");
      expect(mst[4].choices).toEqual(["Accept A-B", "Reject A-B: it would form a cycle"]);
      expect(mst[4].explanation).toBe("A and B are already connected by spanning-tree edges A-C (3) and B-C (2), so A-B would form a cycle.");
      expect(mst[0].explanation).toBe("No spanning-tree edges connect D and E yet, so D-E joins two separate parts without forming a cycle.");
      // Simple path has no cycle, so every edge is accepted.
      expect(answers(questions("kruskal_default", "edge-decision"))).toEqual([[1, "Accept A-B"], [3, "Accept B-C"], [5, "Accept C-D"], [7, "Accept D-E"]]);
    });

    it("asks which candidate edge is the lightest, skipping equal weights", () => {
      const mst = questions("kruskal_mst", "next-edge");
      // A-C and C-D both weigh 3, and A-B and E-F both weigh 4: steps 4 and 8 are ties. D-F is the last candidate at step 16.
      expect(answers(mst)).toEqual([[2, "B-C (2)"], [6, "C-D (3)"], [10, "E-F (4)"], [12, "B-D (5)"], [14, "C-E (6)"]]);
      expect(mst[0].prompt).toBe("Which edge does Kruskal inspect next?");
      expect(mst[0].choices).toEqual(["A-B (4)", "A-C (3)", "B-C (2)", "C-D (3)"]);
      expect(mst[0].explanation).toBe("Kruskal inspects edges from lightest to heaviest. B-C (2) is the lightest edge not yet inspected.");
      // Every edge in Simple path weighs 1.
      expect(questions("kruskal_default", "next-edge")).toEqual([]);
    });

    it("asks nothing when the next step does not show the expected answer", () => {
      expect(questions("kruskal_mst", undefined, (steps) => { steps[9].type = "accept_edge"; }).some((item) => item.stepIndex === 9)).toBe(false);
      expect(questions("kruskal_mst", undefined, (steps) => { steps[2].edge = steps[4].edge; }).some((item) => item.stepIndex === 2)).toBe(false);
    });
  });

  describe("Prim", () => {
    it("asks which candidate edge Prim adds next, against edges that do not leave the tree", () => {
      const mst = questions("prim_mst", "next-edge");
      // At step 13 the queue gives up A-B first, an edge to a node visited since it was queued.
      expect(answers(mst)).toEqual([[1, "A-C (3)"], [4, "C-B (2)"], [7, "C-D (3)"], [10, "D-E (1)"], [15, "E-F (4)"]]);
      expect(mst[0].prompt).toBe("Which edge will Prim add to the spanning tree next?");
      // B-C and D-E join two nodes that are not visited yet.
      expect(mst[0].choices).toEqual(["A-B (4)", "A-C (3)", "B-C (2)", "D-E (1)"]);
      expect(mst[0].explanation).toBe("Prim adds the lightest candidate edge, one that joins a visited node to a node not yet visited: A-C (3). D-E (1) is lighter, but it does not reach a new node from the tree.");
      // A-B joins two visited nodes.
      expect(mst[4].explanation).toContain("A-B (4) is as light, but it does not reach a new node from the tree.");
      const disconnected = questions("prim_disconnected", "next-edge");
      expect(answers(disconnected)).toEqual([[1, "A-B (2)"], [4, "B-C (1)"], [10, "D-E (3)"], [13, "E-F (2)"]]);
      // Step 10 starts the second component.
      expect(disconnected[2].choices).toEqual(["A-C (4)", "D-E (3)", "D-F (5)", "E-F (2)"]);
      // The last candidate in Simple path leaves only tree edges to compare it with.
      expect(answers(questions("prim_default", "next-edge"))).toEqual([[1, "A-B (1)"], [4, "B-C (1)"], [7, "C-D (1)"]]);
    });

    it("skips equal candidate weights and offers only candidates without the run's edges", () => {
      // A-B and A-C both weigh 2 when A starts the tree.
      expect(answers(questions("prim_tie", "next-edge"))).toEqual([[4, "B-D (1)"], [7, "A-C (2)"]]);
      const { algorithm, steps, context } = run("prim_mst");
      const candidatesOnly = generateQuestions(algorithm, steps, { ...context, edges: undefined }).filter((item) => item.kind === "next-edge");
      expect(candidatesOnly.map((item) => item.stepIndex)).toEqual([1, 4, 7, 10, 15]);
      expect(candidatesOnly[0].choices).toEqual(["A-B (4)", "A-C (3)"]);
      const simple = run("prim_default");
      expect(generateQuestions(simple.algorithm, simple.steps, { nodes: simple.context.nodes }).some((item) => item.kind === "next-edge")).toBe(false);
    });

    it("asks whether Prim accepts the edge it takes from the queue", () => {
      const mst = questions("prim_mst", "edge-decision");
      expect(mst.map((item) => [item.stepIndex, item.correctChoice])).toEqual([[2, 0], [5, 0], [8, 0], [11, 0], [14, 1], [16, 0], [19, 1], [21, 1], [23, 1]]);
      expect(mst[4].prompt).toBe("Prim inspects A-B (4). Does it accept or reject the edge?");
      expect(mst[4].choices).toEqual(["Accept A-B", "Reject A-B: it would form a cycle"]);
      expect(mst[4].explanation).toBe("B is already visited, so A-B would form a cycle.");
      expect(mst[0].explanation).toBe("C is not visited yet, so Prim accepts A-C and visits C.");
    });

    it("asks nothing when the next step does not show the expected answer", () => {
      expect(questions("prim_mst", undefined, (steps) => { steps[2].type = "reject_edge"; }).some((item) => item.stepIndex === 1 || item.stepIndex === 2)).toBe(false);
    });
  });

  // Runs on the Simple path, Negative weights, Negative cycle and Weighted graph presets.
  describe("Bellman-Ford", () => {
    it("asks the distance an inspected edge leaves, with a negative weight written as a subtraction", () => {
      const negative = questions("bellman_ford_negative", "relax-edge");
      expect(answers(negative)).toEqual([[8, "1"], [11, "3"], [13, "4"], [16, "1"], [19, "3"], [20, "4"], [22, "1"]]);
      expect(negative[0].prompt).toBe("Bellman-Ford inspects B → C, an edge of weight -3. What is C's distance after this step?");
      expect(negative[0].choices).toEqual(["-3", "1", "2"]);
      expect(negative[0].explanation).toBe("The path through B gives C 4 - 3 = 1, less than its current 2, so Bellman-Ford lowers its distance to 1.");
      expect(negative[3].explanation).toBe("The path through A would give C 0 + 2 = 2, which is not less than its current 1, so its distance stays 1.");
    });

    it("skips an edge from a node with no distance yet", () => {
      // Pass 1 inspects C → D and D → E (steps 2 and 3) before C has a distance. A question about
      // an inspected edge is asked at the step after it.
      const { steps } = run("bellman_ford_negative");
      expect([1, 2].map((index) => (steps[index] as GraphStep).edge)).toEqual([
        { source: "C", target: "D", weight: 2 },
        { source: "D", target: "E", weight: 1 },
      ]);
      const asked = questions("bellman_ford_negative").map((item) => item.stepIndex);
      expect(asked).not.toContain(2);
      expect(asked).not.toContain(3);
    });

    it("skips an edge straight back to the node a distance came from", () => {
      // Step 4 inspects B → A, just after A → B gave B its distance.
      const { steps } = run("bellman_ford_default");
      expect([(steps[3] as GraphStep).current, (steps[3] as GraphStep).neighbor]).toEqual(["B", "A"]);
      expect(answers(questions("bellman_ford_default", "relax-edge"))).toEqual([[5, "2"], [8, "3"], [11, "4"], [17, "2"], [19, "3"], [21, "4"]]);
    });

    it("asks what follows each pass: another pass, an early stop, or the negative-cycle check", () => {
      expect(answers(questions("bellman_ford_default", "pass-end"))).toEqual([[13, "Start pass 2"], [22, "Stop: pass 2 made no update"]]);
      expect(answers(questions("bellman_ford_negative", "pass-end"))).toEqual([[9, "Start pass 2"], [17, "Start pass 3"], [23, "Stop: pass 3 made no update"]]);
      const cycle = questions("bellman_ford_cycle", "pass-end");
      expect(answers(cycle)).toEqual([[11, "Start pass 2"], [21, "Start pass 3"], [31, "Start pass 4"], [41, "Check every edge once more for a negative cycle"]]);
      expect(cycle[3].prompt).toBe("Pass 4 of 4 is over. What does Bellman-Ford do next?");
      expect(cycle[3].choices).toEqual(["Start pass 5", "Stop: pass 4 made no update", "Check every edge once more for a negative cycle"]);
      expect(cycle[3].explanation).toBe("Pass 4 made 4 updates, and 4 passes are enough to settle every shortest path. " +
        "A distance that can still drop now means a negative cycle, so Bellman-Ford checks every edge once more.");
      expect(questions("bellman_ford_default", "pass-end")[1].explanation).toBe("Pass 2 made no update, so another pass would find the same distances. Every distance is final.");
    });

    it("counts a pass's updates from its relax steps", () => {
      // Without its relax steps, pass 4 of the negative-cycle run would have made no update.
      const relaxed = questions("bellman_ford_cycle", "pass-end", (steps) => {
        for (const step of steps) if (step.pass_number === 4 && step.type === "relax") step.type = "inspect_edge";
      });
      expect(answers(relaxed).at(-1)).toEqual([41, "Stop: pass 4 made no update"]);
    });

    it("asks whether an edge in the negative-cycle check can still lower a distance", () => {
      const check = questions("bellman_ford_cycle", "cycle-check");
      expect(answers(check)).toEqual([[43, "B's distance -3 is final"], [44, "C's distance can still drop: the graph has a negative cycle"]]);
      expect(check[1].prompt).toBe("In the negative-cycle check, Bellman-Ford inspects B → C, an edge of weight 2. What does it find?");
      expect(check[1].explanation).toBe("-3 + 2 = -1, less than C's 0. After every pass, only a negative cycle can still lower a distance.");
      expect(check[0].explanation).toBe("0 + 1 = 1, which is not less than B's -3, so this edge cannot lower it.");
    });
  });
});
