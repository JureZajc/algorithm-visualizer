import type { GraphEdge, GraphStep } from "@/types/graph";
import { question, type LearningQuestion, type LearningRunContext, type LearningStep, type LearningStrategy } from "./types";

export function bfsQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const step = steps[index];
  const previous = steps[index - 1];
  if (!step || !previous || !("frontier" in step) || !("frontier" in previous)) return null;
  const isDequeue = step.type === "dequeue" && step.current !== null && previous.frontier[0] === step.current;
  const isEnqueue = step.type === "enqueue" && step.neighbor !== null && previous.type === "inspect_edge";
  if (!isDequeue && !isEnqueue) return null;
  const answer = isDequeue ? step.current! : step.neighbor!;
  const labels = [...new Set(context.nodes ?? [])];
  if (!labels.includes(answer) || labels.length < 2) return null;
  const choices = labels.filter((node) => node !== answer).slice(0, 3);
  choices.push(answer);
  choices.sort((a, b) => labels.indexOf(a) - labels.indexOf(b));
  return question("bfs", index, isDequeue ? "dequeue-node" : "enqueue-node",
    isDequeue ? "Which node will BFS remove from the queue next?" : `After inspecting ${previous.current} → ${previous.neighbor}, which node is added to the queue?`,
    choices.map((node) => `Node ${node}`), choices.indexOf(answer),
    isDequeue ? `BFS uses a first-in, first-out queue. ${answer} is at the front.`
      : `${answer} has just been discovered through this edge and is added at the back of the queue.`);
}

export function dfsQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const step = steps[index];
  const previous = steps[index - 1];
  if (!step || !previous || !("frontier" in step) || !("frontier" in previous)) return null;
  if (previous.type === "inspect_edge" && previous.neighbor !== null) {
    const neighbor = previous.neighbor;
    const pushed = step.type === "push" && step.neighbor === neighbor;
    const visited = previous.visited.includes(neighbor);
    if (pushed === (visited || previous.frontier.includes(neighbor))) return null;
    return question("dfs", index, "push-decision", `After inspecting ${previous.current} → ${neighbor}, what does DFS do with ${neighbor}?`,
      [`Push ${neighbor} onto the stack`, `Skip ${neighbor}: it is already visited or on the stack`], pushed ? 0 : 1,
      pushed ? `${neighbor} is neither visited nor on the stack, so DFS pushes it on top of the stack.`
        : `${neighbor} is already ${visited ? "visited" : "on the stack"}, so DFS does not push it again.`);
  }
  if (step.type !== "pop" || step.current === null || previous.frontier.at(-1) !== step.current) return null;
  const answer = step.current;
  const labels = [...new Set(context.nodes ?? [])];
  if (!labels.includes(answer) || labels.length < 2) return null;
  // Other stack entries come first: the bottom of the stack is what a queue would remove.
  const choices = [...new Set([...previous.frontier, ...labels])].filter((node) => node !== answer && labels.includes(node)).slice(0, 3);
  choices.push(answer);
  choices.sort((a, b) => labels.indexOf(a) - labels.indexOf(b));
  return question("dfs", index, "pop-node", "Which node will DFS pop from the stack next?",
    choices.map((node) => `Node ${node}`), choices.indexOf(answer),
    `DFS uses a last-in, first-out stack. ${answer} was pushed most recently, so it is on top.`);
}

// Values closer than this look equal on screen, so they count as a tie.
const EPSILON = 1e-9;

function graphPair(steps: readonly LearningStep[], index: number): [GraphStep, GraphStep] | null {
  const previous = steps[index - 1];
  const step = steps[index];
  return previous && step && "frontier" in previous && "frontier" in step ? [previous, step] : null;
}

// The run's node order, which node choices follow.
function nodeOrder(context: LearningRunContext, step: GraphStep): string[] {
  return [...new Set(context.nodes ?? Object.keys(step.distances ?? {}))];
}

function byNodeOrder(order: readonly string[]) {
  return (a: string, b: string) => order.indexOf(a) - order.indexOf(b);
}

function listText(items: readonly string[]) {
  return items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

type ShortestPathAlgorithm = "dijkstra" | "a_star" | "bellman_ford";

const SHORTEST_PATH_TERMS: Record<ShortestPathAlgorithm, { name: string; cost: string }> = {
  dijkstra: { name: "Dijkstra", cost: "distance" },
  a_star: { name: "A*", cost: "g-score" },
  bellman_ford: { name: "Bellman-Ford", cost: "distance" },
};

// f = g + h can land a hair off the sum the learner works out, so it is rounded for display.
function formatNumber(value: number) {
  return String(Math.round(value * 1e6) / 1e6);
}

// "4 - 3 = 1" rather than "4 + -3 = 1".
function sumText(base: number, weight: number, total: number) {
  return `${base} ${weight < 0 ? "-" : "+"} ${Math.abs(weight)} = ${formatNumber(total)}`;
}

function shortestPathQuestion(algorithm: ShortestPathAlgorithm, steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const pair = graphPair(steps, index);
  if (!pair) return null;
  const [previous, step] = pair;
  if (previous.type === "inspect_edge") return relaxQuestion(algorithm, previous, step, index);
  return step.type === "pop" ? priorityQuestion(algorithm, previous, step, index, context) : null;
}

// The canvas draws every reached node's cost under it. The prompt names the edge weight, since a
// second edge between the same two nodes would draw its weight on top of this one.
function relaxQuestion(algorithm: ShortestPathAlgorithm, previous: GraphStep, step: GraphStep, index: number): LearningQuestion | null {
  const { current, neighbor, edge } = previous;
  const before = previous.distances;
  const after = step.distances;
  if (!before || !after || current === null || neighbor === null || !edge || edge.source !== current || edge.target !== neighbor) return null;
  const base = before[current];
  if (base === undefined) return null;
  const known: number | undefined = before[neighbor];
  const through = base + edge.weight;
  // A difference this small would turn on rounding the learner cannot see.
  if (known !== undefined && through !== known && Math.abs(through - known) < EPSILON) return null;
  const improves = known === undefined || through < known;
  // An edge back to a settled node never changes its cost. In an undirected graph every node has
  // such an edge, so asking about them would crowd out the decisions that matter.
  if (!improves && previous.visited.includes(neighbor)) return null;
  const answer = improves || known === undefined ? through : known;
  const relaxed = step.type === "relax" && step.current === current && step.neighbor === neighbor;
  if (relaxed !== improves || after[neighbor] !== answer) return null;
  // Besides the answer: the cost before, the sum when it is no improvement, and the bare edge weight.
  // From the start node the sum is the weight itself, which leaves nothing to choose between.
  const values = [...new Map([answer, known, through, edge.weight].filter((value): value is number => value !== undefined)
    .map((value) => [String(value), value])).values()].sort((a, b) => a - b);
  const { name, cost } = SHORTEST_PATH_TERMS[algorithm];
  const sum = sumText(base, edge.weight, through);
  return question(algorithm, index, "relax-edge",
    `${name} inspects ${current} → ${neighbor}, an edge of weight ${edge.weight}. What is ${neighbor}'s ${cost} after this step?`,
    values.map(String), values.indexOf(answer),
    known === undefined ? `${neighbor} had no ${cost} yet. The path through ${current} gives it ${sum}.`
      : improves ? `The path through ${current} gives ${neighbor} ${sum}, less than its current ${known}, so ${name} lowers its ${cost} to ${through}.`
        : `The path through ${current} would give ${neighbor} ${sum}, which is not less than its current ${known}, so its ${cost} stays ${known}.`);
}

function priorityQuestion(algorithm: ShortestPathAlgorithm, previous: GraphStep, step: GraphStep, index: number, context: LearningRunContext): LearningQuestion | null {
  const distances = previous.distances;
  const answer = step.current;
  // After an inspected edge the learner would first have to work out that edge's outcome, so this
  // is only asked once the last edge has been relaxed or the queue was just seeded. With a single
  // queued node there is nothing to compare.
  if (!distances || answer === null || previous.type === "inspect_edge" || previous.frontier.length < 2) return null;
  // A* ranks the open set by f = g + h. The canvas draws g, and the stats list every h.
  const costs = new Map<string, { value: number; text: string }>();
  for (const node of previous.frontier) {
    const distance = distances[node];
    const estimate = algorithm === "a_star" ? context.heuristics?.[node] : 0;
    if (distance === undefined || estimate === undefined || !Number.isFinite(estimate)) return null;
    costs.set(node, algorithm === "a_star"
      ? { value: distance + estimate, text: `f = ${distance} + ${estimate} = ${formatNumber(distance + estimate)}` }
      : { value: distance, text: `distance ${distance}` });
  }
  const lowest = Math.min(...[...costs.values()].map((cost) => cost.value));
  const cheapest = previous.frontier.filter((node) => costs.get(node)!.value - lowest < EPSILON);
  // Equal costs are ordered by when each node was queued, which the learner cannot see.
  if (cheapest.length !== 1 || cheapest[0] !== answer) return null;
  const order = nodeOrder(context, previous);
  const queued = previous.frontier.filter((node) => node !== answer);
  const unreached = order.filter((node) => distances[node] === undefined);
  const choices = [answer, ...[...queued, ...unreached].slice(0, 3)].sort(byNodeOrder(order));
  const rivals = listText(queued.map((node) => `${node} (${costs.get(node)!.text})`));
  const reason = `${answer} has ${costs.get(answer)!.text}, less than ${rivals}.`;
  return question(algorithm, index, "next-node",
    algorithm === "a_star" ? "A* removes the open-set node with the smallest f = g + h. Which node does it remove next?"
      : "Which node will Dijkstra remove from the priority queue next?",
    choices.map((node) => `Node ${node}`), choices.indexOf(answer),
    algorithm === "a_star" ? reason : `Dijkstra removes the queued node with the smallest distance. ${reason}`);
}

// Topological sort keeps each node's remaining in-degree in `distances`. The canvas labels those
// numbers "g =", so the questions rely instead on what it draws plainly: the edges' arrows, the
// ordered nodes, and the frontier.
export function topologicalSortQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const pair = graphPair(steps, index);
  if (!pair) return null;
  const [previous, step] = pair;
  if (previous.type === "inspect_edge") return frontierJoinQuestion(steps, previous, step, index);
  return step.type === "add_to_result" ? nextOrderedQuestion(previous, step, index, context) : null;
}

function frontierJoinQuestion(steps: readonly LearningStep[], previous: GraphStep, step: GraphStep, index: number): LearningQuestion | null {
  const { current, neighbor } = previous;
  if (current === null || neighbor === null || !previous.distances || !step.distances) return null;
  const degree = previous.distances[neighbor];
  if (degree === undefined || degree < 1) return null;
  // A repeated edge is drawn on top of the first, so the arrows would undercount the in-degree.
  const copies = steps.filter((other) => "frontier" in other && other.type === "inspect_edge" && other.current === current && other.neighbor === neighbor);
  if (copies.length > 1) return null;
  const joins = degree === 1;
  const added = step.type === "update_frontier" && step.neighbor === neighbor && step.frontier.includes(neighbor);
  if (added !== joins || step.distances[neighbor] !== degree - 1 || (!joins && step.frontier.includes(neighbor))) return null;
  return question("topological_sort", index, "frontier-join",
    `After inspecting ${current} → ${neighbor}, what does topological sort do with ${neighbor}?`,
    [`Add ${neighbor} to the frontier`, `Wait: ${neighbor} still has an edge from a node not yet ordered`], joins ? 0 : 1,
    joins ? `${current} → ${neighbor} was ${neighbor}'s last remaining incoming edge. Its in-degree drops to 0, so ${neighbor} joins the frontier.`
      : `${neighbor}'s in-degree drops from ${degree} to ${degree - 1}: another edge into ${neighbor} comes from a node not yet ordered, so ${neighbor} waits.`);
}

function nextOrderedQuestion(previous: GraphStep, step: GraphStep, index: number, context: LearningRunContext): LearningQuestion | null {
  const answer = step.current;
  const degrees = previous.distances;
  if (answer === null || !degrees || previous.frontier[0] !== answer || step.result.at(-1) !== answer) return null;
  const ordered = new Set(previous.result);
  const order = nodeOrder(context, previous);
  // Any frontier node would be a valid next node, and only the queue order, which nothing marks
  // as such, decides between them. So the other choices are nodes still waiting on an edge.
  const waiting = order.filter((node) => !ordered.has(node) && !previous.frontier.includes(node) && (degrees[node] ?? 0) > 0).slice(0, 3);
  if (waiting.length === 0) return null;
  const choices = [answer, ...waiting].sort(byNodeOrder(order));
  return question("topological_sort", index, "next-node", "Which node does topological sort add to the order next?",
    choices.map((node) => `Node ${node}`), choices.indexOf(answer),
    `${answer} has in-degree 0: no edge into it comes from a node not yet ordered. ${listText(waiting)} still ` +
      `${waiting.length === 1 ? "has an incoming edge from a node" : "have incoming edges from nodes"} not yet ordered.`);
}

// The stats list edges this way.
function edgeLabel(edge: GraphEdge) {
  return `${edge.source}-${edge.target} (${edge.weight})`;
}

function sameEdge(a: GraphEdge, b: GraphEdge) {
  return a.source === b.source && a.target === b.target && a.weight === b.weight;
}

// The spanning-tree edges on the way from one node to another, or null when no path joins them.
function treePath(edges: readonly GraphEdge[], from: string, to: string): GraphEdge[] | null {
  const routes = new Map<string, GraphEdge[]>([[from, []]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    if (node === to) return routes.get(node)!;
    for (const edge of edges) {
      const next = edge.source === node ? edge.target : edge.target === node ? edge.source : null;
      if (next !== null && !routes.has(next)) {
        routes.set(next, [...routes.get(node)!, edge]);
        queue.push(next);
      }
    }
  }
  return null;
}

// The canvas draws accepted edges green and the edges not yet inspected as dashed candidates, each
// with its weight, and the stats list both.
export function kruskalQuestion(steps: readonly LearningStep[], index: number): LearningQuestion | null {
  const pair = graphPair(steps, index);
  if (!pair) return null;
  const [previous, step] = pair;
  if (previous.type === "inspect_edge") return kruskalDecisionQuestion(previous, step, index);
  const inspectsNext = step.type === "inspect_edge" && (previous.type === "accept_edge" || previous.type === "reject_edge");
  return inspectsNext ? kruskalNextEdgeQuestion(previous, step, index) : null;
}

function kruskalDecisionQuestion(previous: GraphStep, step: GraphStep, index: number): LearningQuestion | null {
  const edge = previous.edge;
  if (!edge || !step.edge || !sameEdge(edge, step.edge) || edge.source === edge.target) return null;
  if (step.type !== "accept_edge" && step.type !== "reject_edge") return null;
  const route = treePath(previous.mst_edges, edge.source, edge.target);
  const accepted = step.type === "accept_edge";
  if (accepted !== (route === null)) return null;
  const name = `${edge.source}-${edge.target}`;
  return question("kruskal", index, "edge-decision", `Kruskal inspects ${edgeLabel(edge)}. Does it accept or reject the edge?`,
    [`Accept ${name}`, `Reject ${name}: it would form a cycle`], accepted ? 0 : 1,
    route === null ? `No spanning-tree edges connect ${edge.source} and ${edge.target} yet, so ${name} joins two separate parts without forming a cycle.`
      : `${edge.source} and ${edge.target} are already connected by spanning-tree ${route.length === 1 ? "edge" : "edges"} ${listText(route.map(edgeLabel))}, so ${name} would form a cycle.`);
}

function kruskalNextEdgeQuestion(previous: GraphStep, step: GraphStep, index: number): LearningQuestion | null {
  const remaining = [...previous.frontier_edges].sort((a, b) => a.weight - b.weight);
  if (remaining.length < 2 || !step.edge) return null;
  const [answer, runnerUp] = remaining;
  // Equal weights are taken in input order, which the learner cannot see.
  if (runnerUp.weight - answer.weight < EPSILON || !sameEdge(answer, step.edge)) return null;
  const choices = [...new Set(remaining.slice(0, 4).map(edgeLabel))].sort((a, b) => a.localeCompare(b));
  return question("kruskal", index, "next-edge", "Which edge does Kruskal inspect next?",
    choices, choices.indexOf(edgeLabel(answer)),
    `Kruskal inspects edges from lightest to heaviest. ${edgeLabel(answer)} is the lightest edge not yet inspected.`);
}

// The canvas draws visited nodes, the tree's edges, and the candidate edges, each with its weight,
// and the stats list the tree and the candidates.
export function primQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const pair = graphPair(steps, index);
  if (!pair) return null;
  const [previous, step] = pair;
  if (previous.type === "inspect_edge") return primDecisionQuestion(previous, step, index);
  const takesNext = step.type === "inspect_edge" && (previous.type === "update_frontier" || previous.type === "reject_edge");
  return takesNext ? primNextEdgeQuestion(previous, step, steps[index + 1], index, context) : null;
}

function primDecisionQuestion(previous: GraphStep, step: GraphStep, index: number): LearningQuestion | null {
  const edge = previous.edge;
  if (!edge || !step.edge || !sameEdge(edge, step.edge) || !previous.visited.includes(edge.source)) return null;
  const rejected = previous.visited.includes(edge.target);
  if (step.type !== (rejected ? "reject_edge" : "accept_edge")) return null;
  const name = `${edge.source}-${edge.target}`;
  return question("prim", index, "edge-decision", `Prim inspects ${edgeLabel(edge)}. Does it accept or reject the edge?`,
    [`Accept ${name}`, `Reject ${name}: it would form a cycle`], rejected ? 1 : 0,
    rejected ? `${edge.target} is already visited, so ${name} would form a cycle.`
      : `${edge.target} is not visited yet, so Prim accepts ${name} and visits ${edge.target}.`);
}

function primNextEdgeQuestion(previous: GraphStep, step: GraphStep, next: LearningStep | undefined, index: number, context: LearningRunContext): LearningQuestion | null {
  const candidates = [...previous.frontier_edges].sort((a, b) => a.weight - b.weight);
  const [answer, runnerUp] = candidates;
  if (!answer || !step.edge || !next || !("frontier" in next) || !next.edge) return null;
  // Equal weights come out in the order they were queued, which the learner cannot see.
  if (runnerUp && runnerUp.weight - answer.weight < EPSILON) return null;
  // The queue can still hold an edge to a node visited since it was queued. It is no longer drawn
  // as a candidate, and when it comes out first this step shows it being rejected instead.
  if (!sameEdge(step.edge, answer) || next.type !== "accept_edge" || !sameEdge(next.edge, answer)) return null;
  const visited = new Set(previous.visited);
  const inTree = (edge: GraphEdge) => previous.mst_edges.some((tree) => tree.weight === edge.weight &&
    ((tree.source === edge.source && tree.target === edge.target) || (tree.source === edge.target && tree.target === edge.source)));
  // Edges that do not join a visited node to a new one, lightest first. One as light as the answer
  // is the mistake of taking the lightest edge anywhere, as Kruskal does.
  const elsewhere = (context.edges ?? []).filter((edge) => edge.source !== edge.target &&
    visited.has(edge.source) === visited.has(edge.target) && !inTree(edge)).sort((a, b) => a.weight - b.weight);
  const lure = elsewhere.find((edge) => edge.weight <= answer.weight);
  const label = edgeLabel(answer);
  const others = [...new Set([...(lure ? [lure] : []), ...candidates.slice(1), ...elsewhere].map(edgeLabel))].filter((other) => other !== label);
  const choices = [label, ...others.slice(0, 3)].sort((a, b) => a.localeCompare(b));
  return question("prim", index, "next-edge", "Which edge will Prim add to the spanning tree next?",
    choices, choices.indexOf(label),
    `Prim adds the lightest candidate edge, one that joins a visited node to a node not yet visited: ${label}.` +
      (lure ? ` ${edgeLabel(lure)} is ${lure.weight < answer.weight ? "lighter" : "as light"}, but it does not reach a new node from the tree.` : ""));
}

// Bellman-Ford's passes. The canvas draws each reached node's distance and each edge's weight, and
// the stats show the pass and its limit of V - 1. Steps carry their pass number.
export function bellmanFordQuestion(steps: readonly LearningStep[], index: number, context: LearningRunContext): LearningQuestion | null {
  const pair = graphPair(steps, index);
  if (!pair) return null;
  const [previous, step] = pair;
  const passes = nodeOrder(context, previous).length - 1;
  // A pass's last edge and the pass's end share this step, and the end is the decision to ask about.
  if (step.type === "end_pass") return passEndQuestion(steps, step, index, passes);
  if (previous.type !== "inspect_edge" || previous.pass_number === undefined || isEdgeBack(previous)) return null;
  return previous.pass_number > passes ? cycleCheckQuestion(previous, step, index) : relaxQuestion("bellman_ford", previous, step, index);
}

// An edge straight back to the node whose distance led here, such as B → A after A → B set B's
// distance. In an undirected graph every node has one, and with a non-negative weight it can never
// lower a distance, so asking about them would crowd out the edges that matter.
function isEdgeBack(previous: GraphStep) {
  const { current, neighbor, edge, distances } = previous;
  if (current === null || neighbor === null || !edge || !distances || previous.previous?.[current] !== neighbor) return false;
  const base = distances[current];
  const known = distances[neighbor];
  return base !== undefined && known !== undefined && base + edge.weight >= known;
}

function passEndQuestion(steps: readonly LearningStep[], step: GraphStep, index: number, passes: number): LearningQuestion | null {
  const pass = step.pass_number;
  if (pass === undefined || pass < 1 || pass > passes) return null;
  let updates = 0;
  for (let i = index - 1; i >= 0; i--) {
    const earlier = steps[i];
    if (!("frontier" in earlier) || earlier.pass_number !== pass) break;
    if (earlier.type === "relax") updates++;
  }
  const answer = updates === 0 ? 1 : pass < passes ? 0 : 2;
  const made = `Pass ${pass} made ${updates === 1 ? "1 update" : `${updates} updates`}`;
  return question("bellman_ford", index, "pass-end", `Pass ${pass} of ${passes} is over. What does Bellman-Ford do next?`,
    [`Start pass ${pass + 1}`, `Stop: pass ${pass} made no update`, "Check every edge once more for a negative cycle"], answer,
    answer === 1 ? `Pass ${pass} made no update, so another pass would find the same distances. Every distance is final.`
      : answer === 0 ? `${made}, and Bellman-Ford takes up to ${passes} passes, so it starts pass ${pass + 1} to carry the changes further.`
        : `${made}, and ${passes} passes are enough to settle every shortest path. A distance that can still drop now means a negative cycle, so Bellman-Ford checks every edge once more.`);
}

function cycleCheckQuestion(previous: GraphStep, step: GraphStep, index: number): LearningQuestion | null {
  const { current, neighbor, edge, distances } = previous;
  if (current === null || neighbor === null || !edge || !distances) return null;
  const base = distances[current];
  const known = distances[neighbor];
  // An edge from an unreached node, or to one, says nothing about a cycle.
  if (base === undefined || known === undefined) return null;
  const through = base + edge.weight;
  // A difference this small would turn on rounding the learner cannot see.
  if (through !== known && Math.abs(through - known) < EPSILON) return null;
  const drops = through < known;
  if (drops !== (step.type === "cycle_detected")) return null;
  const sum = sumText(base, edge.weight, through);
  return question("bellman_ford", index, "cycle-check",
    `In the negative-cycle check, Bellman-Ford inspects ${current} → ${neighbor}, an edge of weight ${edge.weight}. What does it find?`,
    [`${neighbor}'s distance ${known} is final`, `${neighbor}'s distance can still drop: the graph has a negative cycle`], drops ? 1 : 0,
    drops ? `${sum}, less than ${neighbor}'s ${known}. After every pass, only a negative cycle can still lower a distance.`
      : `${sum}, which is not less than ${neighbor}'s ${known}, so this edge cannot lower it.`);
}

export const graphStrategies: Record<string, LearningStrategy> = {
  dijkstra: (steps, index, context) => shortestPathQuestion("dijkstra", steps, index, context),
  a_star: (steps, index, context) => shortestPathQuestion("a_star", steps, index, context),
  bellman_ford: bellmanFordQuestion,
  topological_sort: topologicalSortQuestion,
  kruskal: kruskalQuestion,
  prim: primQuestion,
};
