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

describe("AVL insert questions", () => {
  it("asks which way each comparison sends the new value", () => {
    const questions = questionsFor("avl_insert_default");
    const left = "Follow the left child";
    const right = "Follow the right child";
    expect(answers(questions, "insert-direction")).toEqual([
      [1, left], [4, right], [7, left], [8, left], [12, left], [13, right], [17, right], [18, right], [22, left], [23, right],
      [24, left], [29, left], [30, right], [31, right], [36, right], [37, right], [38, left]]);
    expect(find(questions, 38).prompt).toBe("Insert 13: which direction should insertion follow from node 14?");
    expect(find(questions, 38).explanation).toBe("13 is smaller than 14, so insertion follows the left child. 14 has no left child yet, so 13 is inserted there.");
  });

  it("asks for the balance factor from the children's heights", () => {
    const questions = questionsFor("avl_insert_default");
    expect(answers(questions, "balance-factor")).toEqual([
      [3, "1"], [6, "0"], [10, "1"], [11, "1"], [15, "0"], [16, "1"], [20, "-1"], [21, "0"], [26, "1"], [27, "-1"], [28, "1"],
      [33, "0"], [34, "-1"], [35, "1"], [40, "1"], [41, "-2"]]);
    const imbalanced = find(questions, 41);
    expect(imbalanced.prompt).toBe("After inserting 13, node 10 is updated next. What is its balance factor, the left subtree's height minus the right subtree's height? An empty subtree has height 0.");
    expect(imbalanced.choices).toEqual(["-2", "-1", "0", "1", "2"]);
    expect(imbalanced.explanation).toBe(
      "The left subtree of 10 is empty (height 0) and the right subtree has height 2 (node 14), so the balance factor is 0 - 2 = -2. That is outside -1 to 1, so 10 is imbalanced.");
  });

  it.each([
    ["avl_insert_right", "Right rotation"],
    ["avl_insert_left", "Left rotation"],
    ["avl_insert_left_right", "Left-right rotation"],
    ["avl_insert_right_left", "Right-left rotation"],
  ])("asks which rotation fixes the imbalance in %s", (name, rotation) => {
    expect(answers(questionsFor(name), "rotation-type")).toEqual([[9, rotation]]);
  });

  it("explains the rotation case from the balance factors on screen", () => {
    const rotation = find(questionsFor("avl_insert_default"), 42);
    expect(rotation.prompt).toBe("Node 10 has balance factor -2 after inserting 13. Which rotation rebalances it?");
    expect(rotation.choices).toEqual(["Left rotation", "Right rotation", "Left-right rotation", "Right-left rotation"]);
    expect(rotation.choices[rotation.correctChoice]).toBe("Right-left rotation");
    expect(rotation.explanation).toBe(
      "10 is right-heavy (balance factor -2), and its right child 14 leans left (balance factor 1). That right-left case needs a right rotation at 14, then a left rotation at 10.");
  });

  it.each([
    ["avl_insert_right", [[10, "Node 2"]]],
    ["avl_insert_left", [[10, "Node 2"]]],
    ["avl_insert_left_right", [[10, "Node 2"], [11, "Node 2"]]],
    ["avl_insert_right_left", [[10, "Node 2"], [11, "Node 2"]]],
    ["avl_insert_default", [[43, "Node 13"], [44, "Node 13"]]],
  ])("asks which node each rotation lifts in %s", (name, expected) => {
    expect(answers(questionsFor(name), "rotation-root")).toEqual(expected);
  });

  it("names both halves of a double rotation and the subtree a rotation hands over", () => {
    const questions = questionsFor("avl_insert_default");
    expect(find(questions, 43).prompt).toBe(
      "The right-left rotation starts with a right rotation at node 14, the right child of 10. Which node takes 14's place at the top of its subtree?");
    expect(find(questions, 43).choices).toEqual(["Node 10", "Node 14", "Node 13"]);
    expect(find(questions, 44).prompt).toBe("The right-left rotation finishes with a left rotation at node 10. Which node takes 10's place at the top of its subtree?");
    // Inserting 6 into 1..5 rotates left at the root 2, and 4 hands its left child 3 over to 2.
    const ascending = questionsFor("avl_insert_ascending");
    expect(answers(ascending, "rotation-type")).toEqual([[9, "Left rotation"], [22, "Left rotation"], [31, "Left rotation"], [39, "Left rotation"]]);
    expect(answers(ascending, "rotation-root")).toEqual([[10, "Node 2"], [23, "Node 4"], [32, "Node 4"], [40, "Node 6"]]);
    expect(find(ascending, 32).explanation).toBe(
      "A left rotation lifts the right child of 2, 4, into its place, and 2 becomes the left child of 4. 4's former left child, 3, becomes the right child of 2.");
  });

  it("asks nothing about a single insert", () => {
    expect(questionsFor("avl_insert_single")).toEqual([]);
  });

  it("skips questions whose next step does not show the expected answer", () => {
    const sample = run("avl_insert_default");
    const steps = sample.steps as TreeStep[];
    steps[42].rotation_type = "left";
    // A balance factor the heights do not explain, and a comparison followed by the wrong node.
    steps[41].tree!.right!.balance_factor = -1;
    steps[13].current_node = 1;
    const questions = generateQuestions(sample.algorithm, sample.steps, sample.context);
    for (const step of [12, 13, 41, 42, 43, 44]) expect(questions.some((item) => item.stepIndex === step)).toBe(false);
    expect(questions.some((item) => item.stepIndex === 40)).toBe(true);
  });

  it("skips a balance factor when the drawing before it lacks a child's height", () => {
    const sample = run("avl_insert_default");
    delete (sample.steps[40] as TreeStep).tree!.right!.right!.height;
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context).some((item) => item.stepIndex === 41)).toBe(false);
  });
});

// The default delete runs delete 13, 10, 3 and 9 from the default tree.
describe("tree delete questions", () => {
  const RULE = "A node with two children is replaced by its successor, the smallest value in its right subtree.";

  it("asks which way the search goes from each node it passes", () => {
    const questions = questionsFor("bst_delete_default");
    expect(answers(questions, "delete-direction")).toEqual([
      [1, "Follow the right child"], [2, "Follow the left child"], [5, "Follow the right child"], [8, "Follow the left child"],
      [13, "Follow the right child"], [14, "Follow the left child"]]);
    const miss = find(questions, 14);
    expect(miss.prompt).toBe("Delete 9: which way does the search go from node 14?");
    expect(miss.choices).toEqual(["Follow the left child", "Follow the right child"]);
    expect(miss.explanation).toBe("9 is smaller than 14, so it can only be in the left subtree of 14. 14 has no left child, so 9 is not in the tree.");
  });

  it("asks which node takes a deleted node's place, before the step that names the case", () => {
    const questions = questionsFor("bst_delete_default");
    expect(answers(questions, "delete-replacement")).toEqual([[3, "No node takes its place"], [6, "Node 14"], [9, "Node 4"]]);
    // A leaf: its parent is offered, since nothing moves.
    const leaf = find(questions, 3);
    expect(leaf.prompt).toBe(`Delete 13: which node takes its place? ${RULE}`);
    expect(leaf.choices).toEqual(["No node takes its place", "Node 14"]);
    expect(leaf.explanation).toBe("13 has no children, so it is simply removed. No node needs to take its place.");
    // One child: the child moves up with its subtree.
    expect(find(questions, 6).choices).toEqual(["No node takes its place", "Node 8", "Node 14"]);
    expect(find(questions, 6).explanation).toBe("10 has only one child, 14, so 14 moves up into its place, bringing its subtree with it.");
    // Two children: both children are offered alongside the successor below them.
    const twoChildren = find(questions, 9);
    expect(twoChildren.choices).toEqual(["No node takes its place", "Node 1", "Node 6", "Node 4"]);
    expect(twoChildren.explanation).toBe(
      "3 has two children, so it is replaced by its successor 4, the smallest value in its right subtree. From 6, the right child of 3, follow left children down to 4, which has no left child.");
  });

  it("finds a successor several levels down, and one that is the right child", () => {
    const deep = find(questionsFor("bst_delete_deep_successor"), 4);
    expect(deep.prompt).toBe(`Delete 20: which node takes its place? ${RULE}`);
    expect(deep.choices).toEqual(["No node takes its place", "Node 10", "Node 30", "Node 22"]);
    expect(deep.choices[deep.correctChoice]).toBe("Node 22");
    const near = find(questionsFor("avl_delete_default"), 1);
    expect(near.choices).toEqual(["No node takes its place", "Node 10", "Node 14"]);
    expect(near.explanation).toContain("14, the right child of 13, has no left child, so it is that smallest value.");
  });

  it("asks nothing when a delete leaves no choice", () => {
    // 5 is the root, and 9 is the only node left when it is deleted.
    expect(questionsFor("bst_delete_until_empty")).toEqual([]);
  });

  it("skips a replacement the next delete step does not confirm", () => {
    const sample = run("bst_delete_default");
    (sample.steps[12] as TreeStep).current_node = 6;
    const questions = generateQuestions(sample.algorithm, sample.steps, sample.context);
    expect(questions.some((item) => item.stepIndex === 9)).toBe(false);
    expect(questions.some((item) => item.stepIndex === 6)).toBe(true);
  });

  it("asks AVL delete balance factors, including after a rotation", () => {
    const questions = questionsFor("avl_delete_default");
    expect(answers(questions, "balance-factor")).toEqual([[4, "1"], [5, "1"], [10, "0"], [11, "2"], [19, "1"], [20, "0"]]);
    expect(find(questions, 11).prompt).toBe(
      "After deleting 10, node 8 is updated next. What is its balance factor, the left subtree's height minus the right subtree's height? An empty subtree has height 0.");
    // 5 is checked after the left rotation at 2 in the same delete.
    const afterRotation = find(questionsFor("avl_delete_two_rotations"), 7);
    expect(afterRotation.choices[afterRotation.correctChoice]).toBe("-2");
    expect(afterRotation.explanation).toBe(
      "The left subtree of 5 has height 2 (node 3) and the right subtree has height 4 (node 8), so the balance factor is 2 - 4 = -2. That is outside -1 to 1, so 5 is imbalanced.");
  });

  it("asks which rotation rebalances a node after a delete, and which node it lifts", () => {
    const questions = questionsFor("avl_delete_default");
    const rotation = find(questions, 12);
    expect(rotation.prompt).toBe("Node 8 has balance factor 2 after deleting 10. Which rotation rebalances it?");
    expect(rotation.choices[rotation.correctChoice]).toBe("Left-right rotation");
    expect(answers(questions, "rotation-root")).toEqual([[13, "Node 6"], [14, "Node 6"]]);
    expect(answers(questionsFor("avl_delete_two_rotations"), "rotation-type")).toEqual([[5, "Left rotation"], [8, "Left rotation"]]);
  });

  it("asks for a single rotation when the taller child is balanced, which only a delete leaves", () => {
    const rotation = find(questionsFor("avl_delete_balanced_child"), 4);
    expect(rotation.choices[rotation.correctChoice]).toBe("Right rotation");
    expect(rotation.explanation).toBe(
      "20 is left-heavy (balance factor 2), and its left child 10 is balanced (balance factor 0). As when the child leans left too, a single right rotation at 20 rebalances it.");
  });

  it("does not ask about a balanced taller child in an insert run", () => {
    const sample = run("avl_insert_left_right");
    const imbalance = sample.steps.findIndex((step) => step.type === "imbalance");
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context).some((item) => item.stepIndex === imbalance)).toBe(true);
    (sample.steps[imbalance - 1] as TreeStep).tree!.left!.balance_factor = 0;
    expect(generateQuestions(sample.algorithm, sample.steps, sample.context).some((item) => item.stepIndex === imbalance)).toBe(false);
  });
});

describe("tree Learning coverage", () => {
  const defaults = [
    ["avl_insert_default", 8], ["inorder_traversal_default", 7], ["preorder_traversal_default", 7], ["postorder_traversal_default", 8],
    ["bst_delete_default", 4], ["avl_delete_default", 7],
  ] as const;

  it.each(defaults)("supports Learning mode and checkpoints the default input for %s", (name, count) => {
    const sample = run(name);
    expect(supportsLearning(sample.algorithm)).toBe(true);
    expect(selectCheckpoints(generateQuestions(sample.algorithm, sample.steps, sample.context), sample.steps.length)).toHaveLength(count);
  });

  it.each([...defaults.map(([name]) => name), "avl_insert_left_right", "avl_insert_ascending", "avl_delete_two_rotations"])(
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
