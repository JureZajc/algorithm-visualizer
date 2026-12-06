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

function findNode(root: TreeNode | null, value: number): TreeNode | null {
  return pathTo(root, value)?.at(-1) ?? null;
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

type AvlAlgorithm = "avl_insert" | "avl_delete";
type Operation = "insert" | "delete";

const OPERATIONS: Record<AvlAlgorithm, Operation> = { avl_insert: "insert", avl_delete: "delete" };
const PAST_TENSE: Record<Operation, string> = { insert: "inserting", delete: "deleting" };

// AVL insert descends like a BST insert, then walks back up the path updating each node's
// height and balance factor, and rebalances the first node outside -1 to 1 with a rotation.
// AVL delete removes the key as a BST delete does, then walks all the way back to the root,
// rotating at every node outside -1 to 1.
function avlQuestion(algorithm: AvlAlgorithm, steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = steps[index];
  const previous = steps[index - 1];
  if (!isTreeStep(step) || !isTreeStep(previous)) return null;
  switch (step.type) {
    case "compare":
      return algorithm === "avl_insert" ? avlDirectionQuestion(step, steps[index + 1], index) : deleteDirectionQuestion(algorithm, steps, index);
    case "found":
      return algorithm === "avl_delete" ? replacementQuestion(algorithm, steps, index) : null;
    case "balance_check":
      return balanceFactorQuestion(algorithm, previous, step, index);
    case "imbalance":
      return rotationTypeQuestion(algorithm, previous, step, index);
    case "rotate":
      return rotationRootQuestion(algorithm, steps, step, index);
    default:
      return null;
  }
}

type BstDeleteAlgorithm = "bst_delete" | "avl_delete";

// A delete searches for each key in turn: a compare step for every node it moves past, then a
// found step at the key, or a not_found step where the child it needs is missing.
function bstDeleteQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const step = steps[index];
  if (!isTreeStep(step)) return null;
  if (step.type === "compare") return deleteDirectionQuestion("bst_delete", steps, index);
  if (step.type === "found") return replacementQuestion("bst_delete", steps, index);
  return null;
}

function deleteDirectionQuestion(algorithm: BstDeleteAlgorithm, steps: readonly LearningStep[], index: number) {
  const step = steps[index];
  const previous = steps[index - 1];
  const after = steps[index + 1];
  if (!isTreeStep(step) || !isTreeStep(previous) || !isTreeStep(after) || !sameShape(previous.tree, step.tree)) return null;
  const { target, current_node: current } = step;
  if (target === null || current === null || target === current) return null;
  const node = findNode(step.tree, current);
  if (!node) return null;
  const side: Side = target < current ? "left" : "right";
  const child = node[side];
  // The next step compares with that child or finds the key there, or reports the key missing.
  const revealed = child ? (after.type === "compare" || after.type === "found") && after.current_node === child.value
    : after.type === "not_found" && after.target === target;
  if (!revealed) return null;
  return question(algorithm, index, "delete-direction",
    `Delete ${target}: which way does the search go from node ${current}?`,
    ["Follow the left child", "Follow the right child"],
    side === "left" ? 0 : 1,
    `${target} is ${side === "left" ? "smaller" : "larger"} than ${current}, so it can only be in the ${side} subtree of ${current}.` +
      (child ? "" : ` ${current} has no ${side} child, so ${target} is not in the tree.`));
}

const NO_REPLACEMENT = "No node takes its place";

// The found step names the case, so the question is asked before it. Which node takes the
// key's place follows from the drawing: its children, and for two children its successor.
function replacementQuestion(algorithm: BstDeleteAlgorithm, steps: readonly LearningStep[], index: number) {
  const step = steps[index];
  const previous = steps[index - 1];
  if (!isTreeStep(step) || !isTreeStep(previous) || !sameShape(previous.tree, step.tree)) return null;
  const key = step.deleting_node;
  if (key === undefined || key !== step.current_node || key !== step.target) return null;
  const path = pathTo(step.tree, key);
  const node = path?.at(-1);
  if (!path || !node) return null;
  const parent = path.at(-2) ?? null;
  const { left, right } = node;
  let successor: TreeNode | null = null;
  if (left && right) {
    successor = right;
    while (successor.left) successor = successor.left;
  }
  const replacement = successor ?? left ?? right;
  // The step that removes the key shows the node that took its place, or none for a leaf.
  const removal = steps.slice(index + 1).find((item) => isTreeStep(item) && item.type !== "successor");
  if (!isTreeStep(removal) || removal.type !== "delete" || removal.current_node !== (replacement?.value ?? null)) return null;

  const candidates = new Set<TreeNode>();
  if (successor) {
    // Two children: either child, or the successor below them.
    for (const candidate of [left, right, successor]) if (candidate) candidates.add(candidate);
  } else {
    // A leaf or one child: the child, if any, and the nodes beside the key, which do not move.
    if (replacement) candidates.add(replacement);
    if (parent) candidates.add(parent);
    const sibling = parent ? parent[parent.left === node ? "right" : "left"] : null;
    if (!replacement && sibling) candidates.add(sibling);
  }
  const depth = (value: number) => pathTo(step.tree, value)?.length ?? 0;
  const nodes = [...candidates].map((candidate) => candidate.value).sort((a, b) => depth(a) - depth(b) || a - b);
  const choices = [NO_REPLACEMENT, ...nodes.map((value) => `Node ${value}`)];

  let explanation: string;
  if (successor && right) {
    explanation = `${key} has two children, so it is replaced by its successor ${successor.value}, the smallest value in its right subtree. ` +
      (successor === right ? `${right.value}, the right child of ${key}, has no left child, so it is that smallest value.`
        : `From ${right.value}, the right child of ${key}, follow left children down to ${successor.value}, which has no left child.`);
  } else if (replacement) {
    explanation = `${key} has only one child, ${replacement.value}, so ${replacement.value} moves up into its place, bringing its subtree with it.`;
  } else {
    explanation = `${key} has no children, so it is simply removed. No node needs to take its place.`;
  }
  return question(algorithm, index, "delete-replacement",
    `Delete ${key}: which node takes its place? A node with two children is replaced by its successor, the smallest value in its right subtree.`,
    choices, replacement ? choices.indexOf(`Node ${replacement.value}`) : 0, explanation);
}

function avlDirectionQuestion(step: TreeStep, after: LearningStep | undefined, index: number) {
  const { target, current_node: current } = step;
  if (target === null || current === null || target === current || !isTreeStep(after) || after.target !== target) return null;
  const node = findNode(step.tree, current);
  if (!node) return null;
  const side: Side = target < current ? "left" : "right";
  const child = node[side];
  // The next step compares with that child, or inserts the value where the child is missing.
  const revealed = child ? after.type === "compare" && after.current_node === child.value
    : after.type === "insert" && after.current_node === target && findNode(after.tree, current)?.[side]?.value === target;
  if (!revealed) return null;
  return question("avl_insert", index, "insert-direction",
    `Insert ${target}: which direction should insertion follow from node ${current}?`,
    ["Follow the left child", "Follow the right child", "Replace the root", "Finish without inserting"],
    side === "left" ? 0 : 1,
    `${target} is ${side === "left" ? "smaller" : "larger"} than ${current}, so insertion follows the ${side} child` +
      (child ? "." : `. ${current} has no ${side} child yet, so ${target} is inserted there.`));
}

function height(node: TreeNode | null): number | undefined {
  return node ? node.height : 0;
}

// The drawing labels every AVL node with its height and balance factor. While the path is
// updated bottom up, the children of the node being updated already show their final heights.
const BALANCE_CHECK_FOLLOWS: Record<Operation, readonly TreeStep["type"][]> = {
  insert: ["insert", "balance_check"],
  // A delete's walk to the root continues after a rotation.
  delete: ["delete", "balance_check", "rotate"],
};

function balanceFactorQuestion(algorithm: AvlAlgorithm, previous: TreeStep, step: TreeStep, index: number) {
  const { target, current_node: value } = step;
  const operation = OPERATIONS[algorithm];
  if (target === null || value === null || !BALANCE_CHECK_FOLLOWS[operation].includes(previous.type) || !sameShape(previous.tree, step.tree)) return null;
  const before = findNode(previous.tree, value);
  const after = findNode(step.tree, value);
  if (!before || !after) return null;
  const left = height(before.left);
  const right = height(before.right);
  if (left === undefined || right === undefined || height(after.left) !== left || height(after.right) !== right) return null;
  const factor = left - right;
  if (after.balance_factor !== factor || after.height !== Math.max(left, right) + 1 || Math.abs(factor) > 2) return null;
  const describe = (child: TreeNode | null) => child ? `has height ${child.height} (node ${child.value})` : "is empty (height 0)";
  return question(algorithm, index, "balance-factor",
    `After ${PAST_TENSE[operation]} ${target}, node ${value} is updated next. What is its balance factor, the left subtree's height minus the right subtree's height? An empty subtree has height 0.`,
    ["-2", "-1", "0", "1", "2"], factor + 2,
    `The left subtree of ${value} ${describe(before.left)} and the right subtree ${describe(before.right)}, so the balance factor is ${left} - ${right} = ${factor}.` +
      (Math.abs(factor) > 1 ? ` That is outside -1 to 1, so ${value} is imbalanced.` : ""));
}

const ROTATIONS = ["left", "right", "left_right", "right_left"] as const;
type Rotation = typeof ROTATIONS[number];

// The imbalanced node leans toward its taller child. If that child leans the same way, one
// rotation fixes it; if it leans the other way, the child is rotated first. After a delete the
// taller child can be balanced, and one rotation fixes that too.
function rotationTypeQuestion(algorithm: AvlAlgorithm, previous: TreeStep, step: TreeStep, index: number) {
  const value = step.imbalanced_node;
  const rotation = step.rotation_type;
  if (value === undefined || value === null || !rotation || step.current_node !== value || step.target === null ||
      previous.type !== "balance_check" || previous.current_node !== value) return null;
  const node = findNode(previous.tree, value);
  const factor = node?.balance_factor;
  if (!node || factor === undefined || Math.abs(factor) < 2) return null;
  const heavy: Side = factor > 0 ? "left" : "right";
  const child = node[heavy];
  const lean = child?.balance_factor;
  // A taller child with balance factor 0 never follows an insert, so an insert run that shows
  // one does not match the rule.
  const operation = OPERATIONS[algorithm];
  if (!child || lean === undefined || (lean === 0 && operation === "insert")) return null;
  const same = lean === 0 || (lean > 0 ? "left" : "right") === heavy;
  const expected: Rotation = heavy === "left" ? (same ? "right" : "left_right") : (same ? "left" : "right_left");
  if (rotation !== expected) return null;
  const leaning = `${value} is ${heavy}-heavy (balance factor ${factor}), and its ${heavy} child ${child.value}`;
  const balanced = `${leaning} is balanced (balance factor 0). As when the child leans ${heavy} too, a single`;
  const explanations: Record<Rotation, string> = {
    right: lean === 0 ? `${balanced} right rotation at ${value} rebalances it.`
      : `${leaning} leans left too (balance factor ${lean}). That left-left case needs a single right rotation at ${value}.`,
    left: lean === 0 ? `${balanced} left rotation at ${value} rebalances it.`
      : `${leaning} leans right too (balance factor ${lean}). That right-right case needs a single left rotation at ${value}.`,
    left_right: `${leaning} leans right (balance factor ${lean}). That left-right case needs a left rotation at ${child.value}, then a right rotation at ${value}.`,
    right_left: `${leaning} leans left (balance factor ${lean}). That right-left case needs a right rotation at ${child.value}, then a left rotation at ${value}.`,
  };
  return question(algorithm, index, "rotation-type",
    `Node ${value} has balance factor ${factor} after ${PAST_TENSE[operation]} ${step.target}. Which rotation rebalances it?`,
    ["Left rotation", "Right rotation", "Left-right rotation", "Right-left rotation"], ROTATIONS.indexOf(rotation), explanations[rotation]);
}

// A double rotation shows two rotate steps: first at the imbalanced node's child, then at
// the imbalanced node. Each lifts the rotated node's child into its place.
function rotationRootQuestion(algorithm: AvlAlgorithm, steps: readonly LearningStep[], step: TreeStep, index: number) {
  const rotation = step.rotation_type;
  const previous = steps[index - 1];
  const imbalance = isTreeStep(previous) && previous.type === "rotate" ? steps[index - 2] : previous;
  if (!rotation || !isTreeStep(previous) || !isTreeStep(imbalance) || imbalance.type !== "imbalance" ||
      imbalance.rotation_type !== rotation || (previous.type === "rotate" && previous.rotation_type !== rotation)) return null;
  const double = rotation === "left_right" || rotation === "right_left";
  const second = previous.type === "rotate";
  if (second && !double) return null;
  const imbalanced = findNode(previous.tree, imbalance.imbalanced_node ?? Number.NaN);
  if (!imbalanced) return null;
  // The direction of this rotate step, and the node it rotates at.
  const first = double && !second;
  const childSide: Side = rotation === "left_right" ? "left" : "right";
  const direction: Side = first ? childSide : rotation === "left" || rotation === "right_left" ? "left" : "right";
  const rotated = first ? imbalanced[childSide] : imbalanced;
  const lifted: Side = direction === "left" ? "right" : "left";
  const path = rotated ? pathTo(previous.tree, rotated.value) : null;
  const pivot = rotated?.[lifted];
  if (!rotated || !path || !pivot) return null;
  // The pivot takes the rotated node's place, and the rotated node becomes its child.
  const parent = path.at(-2);
  const top = parent ? findNode(step.tree, parent.value)?.[parent.left === rotated ? "left" : "right"] : step.tree;
  if (top?.value !== pivot.value || top[direction]?.value !== rotated.value || step.current_node !== pivot.value) return null;
  const nodes = [...new Set(step.rotation_nodes ?? [])];
  if (!nodes.includes(pivot.value) || !nodes.includes(rotated.value)) return null;
  const depth = (value: number) => pathTo(previous.tree, value)?.length ?? 0;
  const choices = nodes.sort((a, b) => depth(a) - depth(b) || a - b);
  const label = rotation.replace("_", "-");
  const prompt = !double ? `A ${direction} rotation at node ${rotated.value} rebalances the tree.`
    : second ? `The ${label} rotation finishes with a ${direction} rotation at node ${rotated.value}.`
      : `The ${label} rotation starts with a ${direction} rotation at node ${rotated.value}, the ${childSide} child of ${imbalanced.value}.`;
  const transfer = pivot[direction];
  return question(algorithm, index, "rotation-root", `${prompt} Which node takes ${rotated.value}'s place at the top of its subtree?`,
    choices.map((value) => `Node ${value}`), choices.indexOf(pivot.value),
    `A ${direction} rotation lifts the ${lifted} child of ${rotated.value}, ${pivot.value}, into its place, and ${rotated.value} becomes the ${direction} child of ${pivot.value}.` +
      (transfer ? ` ${pivot.value}'s former ${direction} child, ${transfer.value}, becomes the ${lifted} child of ${rotated.value}.` : ""));
}

export const treeStrategies: Record<string, LearningStrategy> = {
  avl_insert: (steps, index) => avlQuestion("avl_insert", steps, index),
  avl_delete: (steps, index) => avlQuestion("avl_delete", steps, index),
  bst_delete: bstDeleteQuestion,
  inorder_traversal: (steps, index) => traversalQuestion("inorder_traversal", "inorder", steps, index),
  preorder_traversal: (steps, index) => traversalQuestion("preorder_traversal", "preorder", steps, index),
  postorder_traversal: (steps, index) => traversalQuestion("postorder_traversal", "postorder", steps, index),
};
