import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GraphCanvas } from "@/components/graph-canvas";
import { LEGENDS as GRAPH_LEGENDS } from "@/components/graph-visualizer";
import { TreeCanvas } from "@/components/tree-canvas";
import { LEGENDS as TREE_LEGENDS } from "@/components/trees-visualizer";
import type { LegendItem } from "@/components/ui-primitives";
import { GRAPH_PRESETS } from "@/lib/graph-presets";
import type { GraphAlgorithm, GraphResponse, GraphStep, GraphStepType } from "@/types/graph";
import type { TreeAlgorithm, TreeResponse, TreeStep, TreeStepType } from "@/types/trees";
import fixtures from "./fixtures/visual-runs.json";

// Responses captured from the real /graph/steps and /trees/steps endpoints, for every graph and
// tree algorithm: each path search with and without a path, topological sort with and without a
// cycle, both spanning trees on a graph that rejects edges, all four AVL rotations, and a BST and
// an AVL delete of a leaf, a node with one child, a node with two children, and a missing key.
interface GraphRun {
  preset: string;
  response: GraphResponse;
}
const runs = fixtures as unknown as { graph: Record<string, GraphRun>; trees: Record<string, TreeResponse> };

// Typed records, so a step type added to the API fails the build until a run covers it.
const GRAPH_STEP_TYPES: Record<GraphStepType, true> = {
  visit: true,
  inspect_edge: true,
  enqueue: true,
  dequeue: true,
  push: true,
  pop: true,
  relax: true,
  path_found: true,
  not_found: true,
  cycle_detected: true,
  accept_edge: true,
  reject_edge: true,
  add_to_result: true,
  update_frontier: true,
  end_pass: true,
  done: true,
};
const TREE_STEP_TYPES: Record<TreeStepType, true> = {
  compare: true,
  insert: true,
  visit: true,
  found: true,
  not_found: true,
  traverse: true,
  balance_check: true,
  imbalance: true,
  rotate: true,
  successor: true,
  delete: true,
  done: true,
};

const PATH_ALGORITHMS = new Set<GraphAlgorithm>(["bfs", "dfs", "dijkstra", "a_star", "bellman_ford"]);

/** The tones of everything drawn, read from the `data-tone` each element carries. */
function drawnTones(container: HTMLElement) {
  return new Set(Array.from(container.querySelectorAll("[data-tone]"), (element) => element.getAttribute("data-tone")!));
}

function legendTones(items: LegendItem[]) {
  return new Set<string>(items.map((item) => item.tone));
}

interface DrawnStep<Step> {
  step: Step;
  tones: Set<string>;
}

/** Draws each step of a graph run as GraphVisualizer does and records the tones drawn. */
function drawGraphRun({ preset: presetId, response }: GraphRun): DrawnStep<GraphStep>[] {
  const preset = GRAPH_PRESETS.find((item) => item.id === presetId)!;
  const props = {
    nodes: preset.nodes,
    edges: preset.edges,
    start: response.start,
    target: response.target,
    directed: response.directed,
    showStart: PATH_ALGORITHMS.has(response.algorithm) || response.algorithm === "prim",
    showTarget: PATH_ALGORITHMS.has(response.algorithm),
  };
  const { container, rerender, unmount } = render(<GraphCanvas {...props} step={null} />);
  const drawn = response.steps.map((step) => {
    rerender(<GraphCanvas {...props} step={step} />);
    return { step, tones: drawnTones(container) };
  });
  unmount();
  return drawn;
}

/** Draws each step of a tree run as TreesVisualizer does and records the tones drawn. */
function drawTreeRun(response: TreeResponse): DrawnStep<TreeStep>[] {
  const { container, rerender, unmount } = render(<TreeCanvas tree={null} step={null} />);
  const drawn = response.steps.map((step) => {
    rerender(<TreeCanvas tree={step.tree} step={step} />);
    return { step, tones: drawnTones(container) };
  });
  unmount();
  return drawn;
}

/** A graph node's circle, found through the title that names it. */
function nodeCircle(container: HTMLElement, id: string) {
  const title = Array.from(container.querySelectorAll("title")).find((element) => new RegExp(`^Node ${id}(,|$)`).test(element.textContent ?? ""))!;
  return title.parentElement!.querySelector('circle[r="25"]')!;
}

/** Each step's tones that the legend lacks, as "step 5 (enqueue) draws violet". */
function unlistedTones<Step extends { type: string }>(drawn: DrawnStep<Step>[], legend: LegendItem[]) {
  const listed = legendTones(legend);
  return drawn.flatMap(({ step, tones }, index) =>
    [...tones].filter((tone) => !listed.has(tone)).map((tone) => `step ${index + 1} (${step.type}) draws ${tone}`),
  );
}

/** Per algorithm, the sorted tones its runs draw and the sorted tones its legend lists. */
function drawnAndListed<Algorithm extends string>(
  drawnRuns: Array<{ algorithm: Algorithm; drawn: DrawnStep<{ type: string }>[] }>,
  legends: Record<Algorithm, LegendItem[]>,
) {
  const drawn: Record<string, string[]> = {};
  const listed: Record<string, string[]> = {};
  for (const algorithm of Object.keys(legends) as Algorithm[]) {
    const tones = new Set(
      drawnRuns.filter((run) => run.algorithm === algorithm).flatMap((run) => run.drawn.flatMap((step) => [...step.tones])),
    );
    drawn[algorithm] = [...tones].sort();
    listed[algorithm] = [...legendTones(legends[algorithm])].sort();
  }
  return { drawn, listed };
}

describe("graph legends", () => {
  const graphRuns = Object.entries(runs.graph);

  it.each(graphRuns)("%s draws only tones its legend lists", (_name, run) => {
    expect(unlistedTones(drawGraphRun(run), GRAPH_LEGENDS[run.response.algorithm])).toEqual([]);
  });

  it("lists exactly the tones each algorithm draws", () => {
    const drawnRuns = graphRuns.map(([, run]) => ({ algorithm: run.response.algorithm, drawn: drawGraphRun(run) }));
    const { drawn, listed } = drawnAndListed(drawnRuns, GRAPH_LEGENDS);
    expect(drawn).toEqual(listed);
  });

  it("checks every graph algorithm and step type", () => {
    const responses = graphRuns.map(([, run]) => run.response);
    expect(new Set(responses.map((response) => response.algorithm))).toEqual(new Set(Object.keys(GRAPH_LEGENDS)));
    expect(new Set(responses.flatMap((response) => response.steps.map((step) => step.type)))).toEqual(
      new Set(Object.keys(GRAPH_STEP_TYPES)),
    );
  });

  it("draws the current action amber on step 5 of BFS on the simple path", () => {
    const run = runs.graph.bfs_simple_path;
    const step = run.response.steps[4];
    expect(step.description).toBe("Add B to the queue.");
    const preset = GRAPH_PRESETS.find((item) => item.id === run.preset)!;
    const { container } = render(
      <GraphCanvas nodes={preset.nodes} edges={preset.edges} start="A" target="E" directed={false} showStart showTarget step={step} />,
    );

    const halos = Array.from(container.querySelectorAll("[data-action-halo]"));
    expect(halos.map((halo) => [halo.getAttribute("cx"), halo.getAttribute("data-tone")])).toEqual([
      ["75", "amber"],
      ["200", "amber"],
    ]);
    // A has been visited and B has joined the frontier; their halos mark both as current.
    expect(nodeCircle(container, "A").getAttribute("data-tone")).toBe("sky");
    expect(nodeCircle(container, "B").getAttribute("data-tone")).toBe("violet");
    expect(nodeCircle(container, "C").hasAttribute("data-tone")).toBe(false);
    // The edge the step follows is the current action too.
    const edges = container.querySelectorAll("g[data-tone]");
    expect(Array.from(edges, (edge) => edge.getAttribute("data-tone"))).toEqual(["amber"]);
    expect(edges[0].querySelector("line")!.getAttribute("class")).toContain("stroke-amber-500");
  });

  it("draws Bellman-Ford's negative cycle rose, and nothing outside it", () => {
    const run = runs.graph.bellman_ford_cycle;
    const step = run.response.steps.find((item) => item.type === "cycle_detected")!;
    expect(step.cycle).toEqual(["D", "B", "C", "D"]);
    const preset = GRAPH_PRESETS.find((item) => item.id === run.preset)!;
    const { container } = render(
      <GraphCanvas nodes={preset.nodes} edges={preset.edges} start="A" target="E" directed showStart showTarget step={step} />,
    );

    expect(["A", "B", "C", "D", "E"].map((id) => nodeCircle(container, id).getAttribute("data-tone"))).toEqual([null, "rose", "rose", "rose", null]);
    // The preset lists A → B, B → C, C → D, D → B and D → E. The middle three are the cycle.
    const edges = container.querySelectorAll("g[data-tone]");
    expect(Array.from(edges, (edge) => edge.querySelector("text")!.textContent)).toEqual(["2", "1", "-4"]);
    expect(Array.from(edges, (edge) => edge.getAttribute("data-tone"))).toEqual(["rose", "rose", "rose"]);
    // Topological sort's cycle is still the whole graph.
    const topological = runs.graph.topological_cycle.response.steps.find((item) => item.type === "cycle_detected")!;
    expect(topological.cycle).toBeUndefined();
  });
});

describe("tree legends", () => {
  const treeRuns = Object.entries(runs.trees);

  it.each(treeRuns)("%s draws only tones its legend lists", (_name, response) => {
    expect(unlistedTones(drawTreeRun(response), TREE_LEGENDS[response.algorithm])).toEqual([]);
  });

  it("lists exactly the tones each algorithm draws", () => {
    const drawnRuns = treeRuns.map(([, response]) => ({ algorithm: response.algorithm, drawn: drawTreeRun(response) }));
    const { drawn, listed } = drawnAndListed<TreeAlgorithm>(drawnRuns, TREE_LEGENDS);
    expect(drawn).toEqual(listed);
  });

  it("checks every tree algorithm and step type", () => {
    const responses = treeRuns.map(([, response]) => response);
    expect(new Set(responses.map((response) => response.algorithm))).toEqual(new Set(Object.keys(TREE_LEGENDS)));
    expect(new Set(responses.flatMap((response) => response.steps.map((step) => step.type)))).toEqual(
      new Set(Object.keys(TREE_STEP_TYPES)),
    );
  });

  it("keeps the halo amber while an AVL rotation fills its nodes", () => {
    const steps = runs.trees.avl_left_right.steps;
    const rotate = steps.find((step) => step.type === "rotate")!;
    const { container } = render(<TreeCanvas tree={rotate.tree} step={rotate} />);

    const halos = Array.from(container.querySelectorAll("[data-action-halo]"));
    expect(halos).toHaveLength(3);
    expect(new Set(halos.map((halo) => halo.getAttribute("data-tone")))).toEqual(new Set(["amber"]));
    const fills = Array.from(container.querySelectorAll('circle[r="25"]'), (circle) => circle.getAttribute("data-tone"));
    expect(fills).toEqual(["fuchsia", "fuchsia", "fuchsia"]);
  });

  it("keeps the node being deleted pink while the successor search moves through amber", () => {
    const steps = runs.trees.bst_delete.steps;
    const successor = steps.find((step) => step.type === "successor" && step.current_node === 4)!;
    expect(successor.deleting_node).toBe(3);
    const { container } = render(<TreeCanvas tree={successor.tree} step={successor} />);

    expect(nodeCircle(container, "3").getAttribute("data-tone")).toBe("pink");
    expect(nodeCircle(container, "4").getAttribute("data-tone")).toBe("amber");
    expect(nodeCircle(container, "6").getAttribute("data-tone")).toBe("indigo");
    // Only the node the search has reached carries the halo.
    expect(container.querySelectorAll("[data-action-halo]")).toHaveLength(1);
  });

  it("fills the node that takes a deleted node's place violet", () => {
    const steps = runs.trees.bst_delete.steps;
    const replaced = steps.find((step) => step.type === "delete" && step.current_node === 4)!;
    const { container } = render(<TreeCanvas tree={replaced.tree} step={replaced} />);

    expect(nodeCircle(container, "4").getAttribute("data-tone")).toBe("violet");
    expect(Array.from(container.querySelectorAll("title"), (title) => title.textContent)).not.toContain("Node 3");
  });
});
