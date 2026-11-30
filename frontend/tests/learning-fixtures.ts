import backtracking from "./fixtures/learning-runs-backtracking.json";
import dynamicProgramming from "./fixtures/learning-runs-dynamic-programming.json";
import graph from "./fixtures/learning-runs-graph.json";
import sorting from "./fixtures/learning-runs-sorting.json";
import trees from "./fixtures/learning-runs-trees.json";
import fixtures from "./fixtures/learning-runs.json";
import type { LearningRunContext, LearningStep } from "@/learning/types";

// Snapshots captured directly from the existing Python algorithms. These are
// contract fixtures, not frontend reimplementations of the algorithms.
export interface LearningRun {
  algorithm: string;
  steps: LearningStep[];
  context: LearningRunContext;
}

// Each category keeps its runs in its own file. Run names are unique across files.
export const runs = { ...fixtures, ...sorting, ...trees, ...graph, ...dynamicProgramming, ...backtracking } as unknown as Record<string, LearningRun>;
export function run(name: string): LearningRun {
  return structuredClone(runs[name]);
}
