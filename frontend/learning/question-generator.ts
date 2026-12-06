import { binarySearchQuestion, bubbleSortQuestion, insertionSortQuestion, linearSearchQuestion, selectionSortQuestion } from "./arrays";
import { backtrackingStrategies, nQueensQuestion } from "./backtracking";
import { dynamicProgrammingStrategies, fibonacciQuestion } from "./dynamic-programming";
import { bfsQuestion, dfsQuestion, graphStrategies } from "./graph";
import { hashTableQuestion } from "./hash-tables";
import { sortingStrategies } from "./sorting";
import { treeQuestion, treeStrategies } from "./trees";
import type { LearningQuestion, LearningRunContext, LearningStep, LearningStrategy } from "./types";

const strategies: Record<string, LearningStrategy> = {
  bubble_sort: bubbleSortQuestion,
  selection_sort: selectionSortQuestion,
  insertion_sort: insertionSortQuestion,
  linear_search: linearSearchQuestion,
  binary_search: binarySearchQuestion,
  bst_insert: (steps, index) => treeQuestion("bst_insert", steps, index),
  bst_search: (steps, index) => treeQuestion("bst_search", steps, index),
  bfs: bfsQuestion,
  dfs: dfsQuestion,
  fibonacci: fibonacciQuestion,
  n_queens: nQueensQuestion,
  hash_insert_chaining: (steps, index) => hashTableQuestion("hash_insert_chaining", steps, index),
  hash_search_chaining: (steps, index) => hashTableQuestion("hash_search_chaining", steps, index),
  hash_insert_linear_probing: (steps, index) => hashTableQuestion("hash_insert_linear_probing", steps, index),
  hash_search_linear_probing: (steps, index) => hashTableQuestion("hash_search_linear_probing", steps, index),
  hash_delete_linear_probing: (steps, index) => hashTableQuestion("hash_delete_linear_probing", steps, index),
  ...sortingStrategies,
  ...treeStrategies,
  ...graphStrategies,
  ...dynamicProgrammingStrategies,
  ...backtrackingStrategies,
};

export function supportsLearning(algorithm: string): boolean {
  return Object.hasOwn(strategies, algorithm);
}

export function generateQuestions(algorithm: string, steps: readonly LearningStep[], context: LearningRunContext = {}): LearningQuestion[] {
  if (!supportsLearning(algorithm)) return [];
  const questions: LearningQuestion[] = [];
  for (let index = 1; index < steps.length; index++) {
    const candidate = strategies[algorithm](steps, index, context);
    if (candidate) questions.push(candidate);
  }
  return questions;
}
