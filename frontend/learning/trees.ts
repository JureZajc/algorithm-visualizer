import type { TreeNode, TreeStep } from "@/types/trees";
import { question, type LearningQuestion, type LearningStep, type LearningStrategy } from "./types";

export function treeQuestion(algorithm: "bst_insert" | "bst_search", steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = steps[index];
  if (!step || !("tree" in step) || step.type !== "compare" || step.target === null || step.current_node === null) return null;
  const target = step.target;
  const current = step.current_node;
  if (algorithm === "bst_insert") {
    return question(algorithm, index, "insert-direction",
      `Insert ${target}: which direction should insertion follow from node ${current}?`,
      ["Follow the left child", "Follow the right child", "Replace the root", "Finish without inserting"],
      target < current ? 0 : 1,
      target < current ? `${target} is smaller than ${current}, so insertion follows the left child.`
        : `${target} is ${target === current ? "equal to" : "larger than"} ${current}. This BST inserts equal or larger values along the right child.`);
  }
  return question(algorithm, index, "target-comparison",
    `Target: ${target}. How does it compare with node ${current}?`,
    ["The target is smaller", "The target is equal", "The target is larger"],
    target < current ? 0 : target === current ? 1 : 2,
    target === current ? "The target equals this node, so the search has found its value."
      : `${target} is ${target < current ? "smaller" : "larger"} than ${current}; the search follows the ${target < current ? "left" : "right"} child.`);
}

type Side = "left" | "right";
type TraversalAlgorithm = "inorder_traversal" | "preorder_traversal" | "postorder_traversal";
type Order = "inorder" | "preorder" | "postorder";
type Phase = Side | "visit";
interface Action { node: TreeNode; phase: Phase }

const PHASES: Record<Order, readonly Phase[]> = {
  inorder: ["left", "visit", "right"],
  preorder: ["visit", "left", "right"],
  postorder: ["left", "right", "visit"],
};

function isTreeStep(step: LearningStep | undefined): step is TreeStep {
  return step !== undefined && "tree" in step;
}

// The nodes from the root down to the node holding value, or null. Tree values are unique.
function pathTo(root: TreeNode | null, value: number): TreeNode[] | null {
  if (!root) return null;
  if (root.value === value) return [root];
  const below = pathTo(root.left, value) ?? pathTo(root.right, value);
  return below ? [root, ...below] : null;
}

function sameShape(a: TreeNode | null, b: TreeNode | null): boolean {
  if (!a || !b) return a === b;
  return a.value === b.value && sameShape(a.left, b.left) && sameShape(a.right, b.right);
}

function listValues(values: readonly number[]) {
  return values.length < 3 ? values.join(" and ") : `${values.slice(0, -1).join(", ")}, and ${values.at(-1)}`;
}

// A traversal emits one step per action, in order: "traverse" when it moves to a subtree
// of a node (even an empty one), "visit" when it outputs the node, then a final "done".
// Both traverse steps of a node show the same state, so which subtree a step moves to is
// read from its place in the run. A run that does not match the order asks nothing.
function traversalActions(steps: readonly LearningStep[], order: Order, index: number): { tree: TreeNode; actions: Action[] } | null {
  const first = steps[0];
  const last = steps.at(-1);
  if (!isTreeStep(first) || !isTreeStep(last) || last.type !== "done") return null;
  const actions: Action[] = [];
  const walk = (node: TreeNode | null) => {
    if (!node) return;
    for (const phase of PHASES[order]) {
      actions.push({ node, phase });
      if (phase !== "visit") walk(node[phase]);
    }
  };
  walk(first.tree);
  if (!first.tree || steps.length !== actions.length + 1) return null;
  const output: number[] = [];
  for (let k = 0; k < actions.length; k++) {
    const step = steps[k];
    const { node, phase } = actions[k];
    if (phase === "visit") output.push(node.value);
    if (!isTreeStep(step) || step.type !== (phase === "visit" ? "visit" : "traverse") || step.current_node !== node.value ||
        step.visited.length !== output.length) return null;
  }
  // The learner reads the tree and the visited list from step index - 1.
  for (const k of [index - 1, index]) {
    const step = steps[k] as TreeStep;
    const expected = actions.slice(0, k + 1).filter((action) => action.phase === "visit").map((action) => action.node.value);
    if (!sameShape(step.tree, first.tree) || step.visited.some((value, i) => value !== expected[i])) return null;
  }
  return { tree: first.tree, actions };
}

function traversalQuestion(algorithm: TraversalAlgorithm, order: Order, steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const plan = traversalActions(steps, order, index);
  const before = steps[index - 1];
  if (!plan || !isTreeStep(before)) return null;
  // Nodes are compared by identity below, so every node comes from the same tree as the actions.
  const { tree, actions } = plan;
  const previous = actions[index - 1];
  const next = actions[index];
  if (!next) return order === "preorder" ? backtrackQuestion(algorithm, index, tree, previous, null) : null;
  if (next.phase === "visit") return nextVisitQuestion(algorithm, order, index, tree, before.visited, previous, next.node);
  if (order === "preorder" && previous.phase === "right" && previous.node !== next.node) return backtrackQuestion(algorithm, index, tree, previous, next);
  return nextMoveQuestion(algorithm, order, index, previous, next.node, next.phase);
}

function nextVisitQuestion(algorithm: TraversalAlgorithm, order: Order, index: number, tree: TreeNode, visited: readonly number[],
  previous: Action, node: TreeNode) {
  const explanation = nextVisitExplanation(order, previous, node);
  const from = pathTo(tree, previous.node.value);
  if (!explanation || !from) return null;
  const all: number[] = [];
  const collect = (current: TreeNode | null) => {
    if (!current) return;
    all.push(current.value);
    collect(current.left);
    collect(current.right);
  };
  collect(tree);
  // Every node is visited once, so any node other than the next one is wrong. Nearby
  // unvisited nodes are the likeliest mistakes, so they are offered first.
  const distance = (value: number) => {
    const path = pathTo(tree, value) ?? [];
    let shared = 0;
    while (shared < path.length && shared < from.length && path[shared] === from[shared]) shared++;
    return path.length + from.length - 2 * shared;
  };
  const others = all.filter((value) => value !== node.value && !visited.includes(value))
    .sort((a, b) => distance(a) - distance(b) || a - b);
  if (others.length === 0) return null;
  // Choices read the drawing top down and left to right. Sorted by value, the inorder
  // answer, always the smallest unvisited value, would always come first.
  const depth = (value: number) => pathTo(tree, value)?.length ?? 0;
  const choices = [node.value, ...others.slice(0, 3)].sort((a, b) => depth(a) - depth(b) || a - b);
  return question(algorithm, index, "next-visit",
    visited.length > 0 ? `Visited so far: ${visited.join(", ")}. Which node does the ${order} traversal visit next?`
      : `No node has been visited yet. Which node does the ${order} traversal visit first?`,
    choices.map((value) => `Node ${value}`), choices.indexOf(node.value), explanation);
}

function nextVisitExplanation(order: Order, previous: Action, node: TreeNode): string | null {
  const from = previous.node;
  if (order === "inorder") {
    if (from === node && previous.phase === "left" && !node.left) return `${node.value} has no left child, so inorder visits ${node.value} straight away.`;
    if (previous.phase === "right" && !from.right) {
      return `${from.value} has no right child, so the whole left subtree of ${node.value} has been visited. Inorder visits a node right after its left subtree, so ${node.value} is next.`;
    }
    return null;
  }
  if (order === "preorder") {
    if (previous.phase === "visit" || from[previous.phase] !== node) return null;
    return `Preorder visits a node as soon as the traversal reaches it. The traversal is moving into the ${previous.phase} subtree of ${from.value}, which starts at ${node.value}.`;
  }
  if (from === node && previous.phase === "right" && !node.right) {
    return `${node.value} has no right child, and its left subtree is ${node.left ? "finished" : "empty too"}. Postorder visits a node after both of its subtrees, so ${node.value} is next.`;
  }
  if (previous.phase === "visit" && node.right === from) {
    return `${from.value}, the right child of ${node.value}, has just been visited, so both subtrees of ${node.value} are finished. Postorder visits ${node.value} next.`;
  }
  return null;
}

type MoveContext = "visited" | "empty-left" | "arrive" | "return";

// The moves each order makes into a non-empty subtree, by what the learner has just seen.
const MOVES: Partial<Record<`${Order}:${MoveContext}`, { side: Side; explain: (node: TreeNode, child: number) => string }>> = {
  "inorder:visited": { side: "right", explain: (node, child) => `Inorder visits a node between its two subtrees. ${node.value} has just been visited, so the traversal moves on to its right subtree, which starts at ${child}.` },
  "inorder:arrive": { side: "left", explain: (node, child) => `Inorder visits a node only after its left subtree. ${node.value} has a left child, ${child}, so the traversal moves to the left subtree of ${node.value} first.` },
  "preorder:visited": { side: "left", explain: (node, child) => `Preorder visits a node, then its left subtree, then its right subtree. ${node.value} has a left child, ${child}, so the traversal moves to the left subtree next.` },
  "preorder:empty-left": { side: "right", explain: (node, child) => `The left subtree of ${node.value} is empty, so there is nothing to explore there. Preorder moves on to the right subtree, which starts at ${child}.` },
  "postorder:empty-left": { side: "right", explain: (node, child) => `The left subtree of ${node.value} is empty. Postorder visits a node only after both of its subtrees, so it moves to the right subtree, which starts at ${child}, before visiting ${node.value}.` },
  "postorder:arrive": { side: "left", explain: (node, child) => `Postorder handles the left subtree, then the right subtree, then the node. ${node.value} has a left child, ${child}, so the traversal moves to the left subtree first.` },
  "postorder:return": { side: "right", explain: (node, child) => `Postorder visits ${node.value} only after both of its subtrees. The left subtree is finished, but the right subtree, which starts at ${child}, is not, so the traversal moves there first.` },
};

function nextMoveQuestion(algorithm: TraversalAlgorithm, order: Order, index: number, previous: Action, node: TreeNode, side: Side) {
  const from = previous.node;
  let context: MoveContext;
  let prompt: string;
  if (from === node && previous.phase === "visit") {
    context = "visited";
    prompt = `The ${order} traversal has just visited ${node.value}. What does it do next?`;
  } else if (from === node && previous.phase === "left" && !node.left) {
    context = "empty-left";
    prompt = `${node.value} has no left child. What does the ${order} traversal do next?`;
  } else if (previous.phase !== "visit" && from[previous.phase] === node) {
    context = "arrive";
    prompt = `The ${order} traversal moves from ${from.value} down to its ${previous.phase} child, ${node.value}. What does it do first at ${node.value}?`;
  } else if (previous.phase === "visit" && node.left === from) {
    context = "return";
    prompt = `${from.value}, the left child of ${node.value}, has just been visited. What does the ${order} traversal do next?`;
  } else {
    return null;
  }
  const move = MOVES[`${order}:${context}`];
  const child = node[side];
  // Moving into an empty subtree returns at once. "Visit the node" or "go back up" would
  // be just as fair an answer there, so only moves into a real subtree are asked.
  if (!move || move.side !== side || !child) return null;
  return question(algorithm, index, "next-move", prompt,
    [`Visit ${node.value}`, `Move to the left subtree of ${node.value}`, `Move to the right subtree of ${node.value}`],
    side === "left" ? 1 : 2, move.explain(node, child.value));
}

// Preorder explores a node's right subtree once its left one is finished. After a subtree
// ends, the traversal backs up to the nearest ancestor that holds it on the left.
function backtrackQuestion(algorithm: TraversalAlgorithm, index: number, tree: TreeNode, previous: Action, next: Action | null) {
  const finished = previous.node;
  const path = pathTo(tree, finished.value);
  if (previous.phase !== "right" || finished.right || !path) return null;
  const ancestors = path.slice(0, -1);
  let target = -1;
  for (let k = ancestors.length - 1; k >= 0; k--) {
    if (ancestors[k].left === path[k + 1]) {
      target = k;
      break;
    }
  }
  const resumed = target >= 0 ? ancestors[target] : null;
  // Moving into an empty right subtree only passes through, so it is not asked.
  if (next ? next.phase !== "right" || next.node !== resumed || !resumed?.right : resumed) return null;
  const anchor = target >= 0 ? target : ancestors.length - 1;
  const picked = ancestors.map((node, k) => ({ node, k }))
    .sort((a, b) => Math.abs(a.k - anchor) - Math.abs(b.k - anchor) || b.k - a.k)
    .slice(0, 3).sort((a, b) => a.k - b.k).map(({ node }) => node);
  const finish = "None: the traversal is finished";
  const choices = [...picked.map((node) => `The right subtree of ${node.value}`), finish];
  let explanation: string;
  if (resumed?.right) {
    const passed = ancestors.slice(target + 1).map((node) => node.value);
    explanation = `${finished.value} lies in the left subtree of ${resumed.value}, and preorder explores a node's right subtree after its left one. ` +
      `So the traversal backs up to ${resumed.value} and moves into its right subtree, which starts at ${resumed.right.value}.` +
      (passed.length > 0 ? ` ${finished.value} lies in the right subtree${passed.length > 1 ? "s" : ""} of ${listValues(passed)}, so ${passed.length > 1 ? "those are" : "that one is"} finished too.` : "");
  } else {
    explanation = `${finished.value} lies in the right subtree of every ancestor (${listValues(ancestors.map((node) => node.value))}), ` +
      "so every right subtree has been explored. The preorder traversal is finished.";
  }
  return question(algorithm, index, "backtrack",
    `${finished.value} has no right child, so the subtree rooted at ${finished.value} is finished. Which right subtree does the preorder traversal explore next?`,
    choices, resumed ? choices.indexOf(`The right subtree of ${resumed.value}`) : choices.length - 1, explanation);
}

export const treeStrategies: Record<string, LearningStrategy> = {
  inorder_traversal: (steps, index) => traversalQuestion("inorder_traversal", "inorder", steps, index),
  preorder_traversal: (steps, index) => traversalQuestion("preorder_traversal", "preorder", steps, index),
  postorder_traversal: (steps, index) => traversalQuestion("postorder_traversal", "postorder", steps, index),
};
