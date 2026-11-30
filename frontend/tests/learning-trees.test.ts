import { describe, expect, it } from "vitest";
import { selectCheckpoints } from "@/learning/checkpoint-selector";
import { generateQuestions, supportsLearning } from "@/learning/question-generator";
import type { LearningQuestion } from "@/learning/types";
import type { TreeStep } from "@/types/trees";
import { run } from "./learning-fixtures";

function questionsFor(name: string): LearningQuestion[] {
  const sample = run(name);
  return generateQuestions(sample.algorithm, sample.steps, sample.context);
}

function answers(questions: readonly LearningQuestion[], kind: string) {
  return questions.filter((item) => item.kind === kind).map((item) => [item.stepIndex, item.choices[item.correctChoice]]);
}

function find(questions: readonly LearningQuestion[], stepIndex: number): LearningQuestion {
  const found = questions.find((item) => item.stepIndex === stepIndex);
  if (!found) throw new Error(`No question at step ${stepIndex}`);
  return found;
}

// Every run below uses the default Trees input, 8, 3, 10, 1, 6, 14, 4, 7, 13, unless its name says otherwise.
describe("tree traversal questions", () => {
  it("asks which node inorder visits next, but not when only one node is left", () => {
    const questions = questionsFor("inorder_traversal_default");
    expect(answers(questions, "next-visit")).toEqual([
      [3, "Node 1"], [5, "Node 3"], [9, "Node 4"], [11, "Node 6"], [14, "Node 7"], [16, "Node 8"], [19, "Node 10"], [23, "Node 13"]]);
    const climb = find(questions, 16);
    expect(climb.prompt).toBe("Visited so far: 1, 3, 4, 6, 7. Which node does the inorder traversal visit next?");
    // Choices read the drawing top down, so the smallest unvisited value is not always first.
    expect(climb.choices).toEqual(["Node 8", "Node 10", "Node 14", "Node 13"]);
    expect(climb.explanation).toContain("7 has no right child, so the whole left subtree of 8 has been visited.");
    expect(find(questions, 3).prompt).toBe("No node has been visited yet. Which node does the inorder traversal visit first?");
    expect(find(questions, 9).explanation).toBe("4 has no left child, so inorder visits 4 straight away.");
    // Step 25 visits 14, the only node left, so it offers no choice.
    expect(questions.some((item) => item.stepIndex === 25)).toBe(false);
  });

  it("asks where inorder moves next, only when it moves into a non-empty subtree", () => {
    const questions = questionsFor("inorder_traversal_default");
    expect(answers(questions, "next-move")).toEqual([
      [1, "Move to the left subtree of 3"], [6, "Move to the right subtree of 3"], [7, "Move to the left subtree of 6"],
      [12, "Move to the right subtree of 6"], [17, "Move to the right subtree of 8"], [20, "Move to the right subtree of 10"],
      [21, "Move to the left subtree of 14"]]);
    const arrival = find(questions, 7);
    expect(arrival.prompt).toBe("The inorder traversal moves from 3 down to its right child, 6. What does it do first at 6?");
    expect(arrival.choices).toEqual(["Visit 6", "Move to the left subtree of 6", "Move to the right subtree of 6"]);
    expect(find(questions, 6).prompt).toBe("The inorder traversal has just visited 3. What does it do next?");
    // Moves into the empty subtrees of 1, 4, 7, 10, 13, and 14 are not asked.
    for (const step of [2, 4, 8, 10, 13, 15, 18, 22, 24, 26]) expect(questions.some((item) => item.stepIndex === step)).toBe(false);
  });

  it("follows inorder down a chain of right children and asks nothing about a single node", () => {
    const chain = questionsFor("inorder_traversal_right_chain");
    expect(chain.map((item) => [item.stepIndex, item.choices[item.correctChoice]])).toEqual([
      [1, "Node 1"], [2, "Move to the right subtree of 1"], [4, "Node 2"], [5, "Move to the right subtree of 2"],
      [7, "Node 3"], [8, "Move to the right subtree of 3"]]);
    expect(questionsFor("inorder_traversal_single")).toEqual([]);
  });

  it("asks which node preorder visits next", () => {
    const questions = questionsFor("preorder_traversal_default");
    expect(answers(questions, "next-visit")).toEqual([
      [2, "Node 3"], [4, "Node 1"], [8, "Node 6"], [10, "Node 4"], [14, "Node 7"], [18, "Node 10"], [21, "Node 14"]]);
    expect(find(questions, 8).explanation).toBe(
      "Preorder visits a node as soon as the traversal reaches it. The traversal is moving into the right subtree of 3, which starts at 6.");
  });

  it("asks where preorder moves after visiting a node or finding an empty left subtree", () => {
    const questions = questionsFor("preorder_traversal_default");
    expect(answers(questions, "next-move")).toEqual([
      [1, "Move to the left subtree of 8"], [3, "Move to the left subtree of 3"], [9, "Move to the left subtree of 6"],
      [20, "Move to the right subtree of 10"], [22, "Move to the left subtree of 14"]]);
    expect(find(questions, 20).prompt).toBe("10 has no left child. What does the preorder traversal do next?");
  });

  it("asks which right subtree preorder explores after backing up, or that it has finished", () => {
    const questions = questionsFor("preorder_traversal_default");
    expect(answers(questions, "backtrack")).toEqual([
      [7, "The right subtree of 3"], [13, "The right subtree of 6"], [17, "The right subtree of 8"], [27, "None: the traversal is finished"]]);
    const climb = find(questions, 17);
    expect(climb.prompt).toBe("7 has no right child, so the subtree rooted at 7 is finished. Which right subtree does the preorder traversal explore next?");
    expect(climb.choices).toEqual(["The right subtree of 8", "The right subtree of 3", "The right subtree of 6", "None: the traversal is finished"]);
    expect(climb.explanation).toContain("7 lies in the right subtrees of 3 and 6, so those are finished too.");
    expect(find(questions, 27).choices).toEqual(["The right subtree of 8", "The right subtree of 10", "None: the traversal is finished"]);
    // Step 26 moves into the empty right subtree of 14, which only passes through.
    expect(questions.some((item) => item.stepIndex === 26)).toBe(false);
  });

  it("never asks preorder to back up into an empty right subtree", () => {
    // 4, 3, 2, 1 is a chain of left children: every right subtree is empty, and the root has no ancestor.
    const questions = questionsFor("preorder_traversal_left_chain");
    expect(questions.map((item) => [item.stepIndex, item.kind, item.choices[item.correctChoice]])).toEqual([
      [1, "next-move", "Move to the left subtree of 4"], [2, "next-visit", "Node 3"], [3, "next-move", "Move to the left subtree of 3"],
      [4, "next-visit", "Node 2"], [5, "next-move", "Move to the left subtree of 2"]]);
  });

  it("asks which node postorder visits next", () => {
    const questions = questionsFor("postorder_traversal_default");
    expect(answers(questions, "next-visit")).toEqual([
      [4, "Node 1"], [9, "Node 4"], [13, "Node 7"], [14, "Node 6"], [15, "Node 3"], [22, "Node 13"], [24, "Node 14"], [25, "Node 10"]]);
    expect(find(questions, 14).explanation).toBe("7, the right child of 6, has just been visited, so both subtrees of 6 are finished. Postorder visits 6 next.");
    expect(find(questions, 24).explanation).toContain("14 has no right child, and its left subtree is finished.");
  });

  it("asks postorder to finish the right subtree before visiting a node", () => {
    const questions = questionsFor("postorder_traversal_default");
    expect(answers(questions, "next-move")).toEqual([
      [1, "Move to the left subtree of 3"], [5, "Move to the right subtree of 3"], [6, "Move to the left subtree of 6"],
      [10, "Move to the right subtree of 6"], [16, "Move to the right subtree of 8"], [18, "Move to the right subtree of 10"],
      [19, "Move to the left subtree of 14"]]);
    const back = find(questions, 16);
    expect(back.prompt).toBe("3, the left child of 8, has just been visited. What does the postorder traversal do next?");
    expect(back.choices[0]).toBe("Visit 8");
    // Step 23 returns to 14, whose right subtree is empty.
    expect(questions.some((item) => item.stepIndex === 23)).toBe(false);
    const chain = questionsFor("postorder_traversal_left_chain");
    expect(chain.map((item) => [item.stepIndex, item.choices[item.correctChoice]])).toEqual([
      [1, "Move to the left subtree of 2"], [4, "Node 1"], [6, "Node 2"]]);
  });

  it("asks nothing when the steps do not follow the traversal order", () => {
    const sample = run("inorder_traversal_default");
    (sample.steps[11] as TreeStep).current_node = 7;
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context)).toEqual([]);
    const preorder = run("inorder_traversal_default");
    expect(generateQuestions("preorder_traversal", preorder.steps, preorder.context)).toEqual([]);
  });
});

describe("tree Learning coverage", () => {
  const defaults = [
    ["inorder_traversal_default", 7], ["preorder_traversal_default", 7], ["postorder_traversal_default", 8],
  ] as const;

  it.each(defaults)("supports Learning mode and checkpoints the default input for %s", (name, count) => {
    const sample = run(name);
    expect(supportsLearning(sample.algorithm)).toBe(true);
    expect(selectCheckpoints(generateQuestions(sample.algorithm, sample.steps, sample.context), sample.steps.length)).toHaveLength(count);
  });

  it.each(defaults.map(([name]) => name))(
    "derives %s questions from step state, not descriptions or pseudocode lines", (name) => {
      const sample = run(name);
      const expected = generateQuestions(sample.algorithm, sample.steps, sample.context);
      expect(expected.length).toBeGreaterThan(0);
      for (const step of sample.steps) {
        step.description = "unrelated text";
        delete step.pseudocode_line;
      }
      expect(generateQuestions(sample.algorithm, sample.steps, sample.context)).toEqual(expected);
    });
});
