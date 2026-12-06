import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DynamicProgrammingTable } from "@/components/dynamic-programming-table";
import { DynamicProgrammingVisualizer } from "@/components/dynamic-programming-visualizer";
import { GraphCanvas } from "@/components/graph-canvas";
import { HashTableView } from "@/components/hash-table-view";
import { TreeCanvas } from "@/components/tree-canvas";
import * as api from "@/lib/api";
import { GRAPH_PRESETS } from "@/lib/graph-presets";
import type { DynamicProgrammingResponse, DynamicProgrammingStep } from "@/types/dynamic-programming";
import type { GraphResponse } from "@/types/graph";
import type { HashTableStep } from "@/types/hash-tables";
import type { TreeResponse } from "@/types/trees";
import learningFixtures from "./fixtures/learning-runs.json";
import visualFixtures from "./fixtures/visual-runs.json";

vi.mock("@/lib/api", () => ({ fetchDynamicProgrammingSteps: vi.fn() }));

// Runs captured from the real backend: graph and tree runs in visual-runs.json, and the hash
// table and Fibonacci runs the Learning tests use.
const visualRuns = visualFixtures as unknown as {
  graph: Record<string, { preset: string; response: GraphResponse }>;
  trees: Record<string, TreeResponse>;
};
const learningRuns = learningFixtures as unknown as Record<string, { algorithm: string; steps: unknown[] }>;

/**
 * The summary line under a drawing, found through its first label. It must not be a live region
 * or sit inside one, so autoplay never announces it, and it sits outside the drawing's scroller,
 * so it stays in view while a large drawing scrolls.
 */
function summary(firstLabel: string) {
  const line = screen.getByText(`${firstLabel}:`, { selector: "span" }).closest("p")!;
  expect(line.closest("[aria-live], [role='status'], [role='log'], [role='alert']")).toBeNull();
  expect(line.closest(".overflow-auto")).toBeNull();
  return line.textContent;
}

describe("graph summary", () => {
  function renderGraphStep(name: string, stepNumber: number) {
    const { preset: presetId, response } = visualRuns.graph[name];
    const preset = GRAPH_PRESETS.find((item) => item.id === presetId)!;
    const step = response.steps[stepNumber - 1];
    render(
      <GraphCanvas
        nodes={preset.nodes}
        edges={preset.edges}
        start={response.start}
        target={response.target}
        directed={response.directed}
        showStart={false}
        showTarget={false}
        step={step}
      />,
    );
    return step;
  }

  it("names the frontier and the visited nodes of a search", () => {
    expect(renderGraphStep("bfs_simple_path", 5).description).toBe("Add B to the queue.");
    expect(summary("Frontier")).toBe("Frontier: B · Visited: A");
  });

  it("adds the path once the search finds one", () => {
    renderGraphStep("bfs_simple_path", 24);
    expect(summary("Frontier")).toBe("Frontier: empty · Visited: A, B, C, D, E · Path: A → B → C → D → E");
  });

  it("names the order and the frontier of a topological sort", () => {
    expect(renderGraphStep("topological_dag", 7).description).toBe("Add B to the topological order.");
    expect(summary("Ordered")).toBe("Ordered: A → B · Frontier: C");
  });

  it("names the spanning tree, its weight, and the candidates left", () => {
    expect(renderGraphStep("kruskal_mst", 6).type).toBe("accept_edge");
    expect(summary("Spanning tree")).toBe("Spanning tree: D-E (1), B-C (2), A-C (3) · Weight: 6 · Candidates: 6 edges");
  });

  it("names Bellman-Ford's pass and the nodes it has reached", () => {
    expect(renderGraphStep("bellman_ford_negative", 1).type).toBe("visit");
    expect(summary("Pass")).toBe("Pass: none yet · Reached: A");
  });

  it("counts Bellman-Ford's passes against the limit of V - 1", () => {
    expect(renderGraphStep("bellman_ford_negative", 10).type).toBe("end_pass");
    expect(summary("Pass")).toBe("Pass: 1 of 4 · Reached: A, B, C");
  });

  it("adds Bellman-Ford's path once it stops early", () => {
    expect(renderGraphStep("bellman_ford_negative", 26).type).toBe("done");
    expect(summary("Pass")).toBe("Pass: 3 of 4 · Reached: A, B, C, D, E · Path: A → B → C → D → E");
  });

  it("names the negative cycle Bellman-Ford finds in its check", () => {
    expect(renderGraphStep("bellman_ford_cycle", 46).type).toBe("done");
    expect(summary("Pass")).toBe("Pass: negative-cycle check · Reached: A, B, C, D, E · Negative cycle: D → B → C → D");
  });

  it("shows no summary before a run", () => {
    const preset = GRAPH_PRESETS[0];
    const { container } = render(
      <GraphCanvas nodes={preset.nodes} edges={preset.edges} start="A" target="E" directed={false} showStart showTarget step={null} />,
    );
    expect(container.querySelector("p")).toBeNull();
  });
});

describe("tree summary", () => {
  function renderTreeStep(name: string, stepNumber: number) {
    const step = visualRuns.trees[name].steps[stepNumber - 1];
    render(<TreeCanvas tree={step.tree} step={step} />);
    return step;
  }

  it("names the path a value descends", () => {
    expect(renderTreeStep("bst_insert", 7).description).toBe("Compare 1 with 3 and move left.");
    expect(summary("Path")).toBe("Path: 8 → 3");
  });

  it("names the imbalanced node and the rotation of an AVL insert", () => {
    expect(renderTreeStep("avl_left_right", 10).type).toBe("imbalance");
    expect(summary("Path")).toBe("Path: 30 → 10 → 20 · Imbalanced: 30 · Rotation: left-right on 30, 10, 20");
  });

  it("names the node a delete is removing while it looks for the successor", () => {
    expect(renderTreeStep("bst_delete", 12).type).toBe("successor");
    expect(summary("Path")).toBe("Path: 8 → 3 → 6 → 4 · Deleting: 3");
  });

  it("names the nodes a traversal has visited", () => {
    expect(renderTreeStep("inorder_traversal", 6).description).toBe("Visit node 3.");
    expect(summary("Path")).toBe("Path: 8 → 3 · Visited: 1, 3");
  });
});

describe("hash table summary", () => {
  function renderHashStep(name: string, stepNumber: number) {
    const step = learningRuns[name].steps[stepNumber - 1] as HashTableStep;
    render(<HashTableView table={step.table} step={step} />);
    return step;
  }

  it("names the key and what its bucket holds", () => {
    expect(renderHashStep("hash_chaining_insert", 11).description).toBe("Insert 32 into bucket 2.");
    expect(summary("Key")).toBe("Key: 32 · Bucket 2: 12, 22, 32 (3 keys)");
  });

  it("names an empty bucket", () => {
    renderHashStep("hash_chaining_insert", 1);
    expect(summary("Key")).toBe("Key: 12 · Bucket 2: empty");
  });

  it("names the slot and the slots probed so far", () => {
    expect(renderHashStep("hash_probing_insert_wrap", 15).description).toBe("Insert 14 into slot 1.");
    expect(summary("Key")).toBe("Key: 14 · Slot 1: 14 · Probed: 4 → 0 → 1");
  });

  it("ends a search miss on the empty slot that stopped it", () => {
    expect(renderHashStep("hash_probing_absent", 10).type).toBe("done");
    expect(summary("Key")).toBe("Key: 19 · Slot 2: empty · Probed: 4 → 0 → 1 → 2");
  });

  it("names a tombstone that a delete probes past", () => {
    expect(renderHashStep("hash_probing_delete", 11).type).toBe("skip_tombstone");
    expect(summary("Key")).toBe("Key: 32 · Slot 3: tombstone · Probed: 2 → 3");
  });

  it("names the tombstones once a delete is done", () => {
    expect(renderHashStep("hash_probing_delete", 26).type).toBe("done");
    expect(summary("Tombstones")).toBe("Tombstones: slots 3, 4");
  });

  it("names the load factor once an insert is done", () => {
    expect(renderHashStep("hash_chaining_insert", 15).type).toBe("done");
    expect(summary("Load factor")).toBe("Load factor: 0.4");
  });

  it("shows string keys as typed", () => {
    expect(renderHashStep("hash_string_insert", 7).description).toBe("Insert act into bucket 4.");
    expect(summary("Key")).toBe("Key: act · Bucket 4: cat, act (2 keys)");
  });
});

describe("dynamic programming summary", () => {
  it("names the active cell and the cells it reads, with their row and column", () => {
    const step: DynamicProgrammingStep = {
      type: "compare",
      table: [
        [0, "inf", "inf"],
        [0, 1, 2],
        [0, 1, "inf"],
      ],
      active_cell: [2, 2],
      related_cells: [
        [1, 2],
        [2, 0],
      ],
      description: "Compare using coin 2.",
      pseudocode_line: 3,
      result: null,
    };
    render(
      <DynamicProgrammingTable
        table={step.table}
        step={step}
        rowLabels={["No coins", "Coin 1", "Coin 2"]}
        columnLabels={["Amount 0", "Amount 1", "Amount 2"]}
      />,
    );
    expect(summary("Active")).toBe("Active: [Coin 2, Amount 2] = inf · Reads: [Coin 1, Amount 2] = 2, [Coin 2, Amount 0] = 0");
  });

  it("names Fibonacci cells by n in the wrapped table", async () => {
    const run = learningRuns.fibonacci_15;
    vi.mocked(api.fetchDynamicProgrammingSteps).mockResolvedValue({
      algorithm: "fibonacci",
      steps: run.steps,
    } as unknown as DynamicProgrammingResponse);
    render(<DynamicProgrammingVisualizer algorithms={[]} isMetadataLoading={false} metadataError={null} />);

    fireEvent.click(screen.getByRole("button", { name: "Start visualization" }));
    await waitFor(() => expect(screen.getByText(/^Step [1-9]\d* \/ 31$/)).toBeTruthy());
    const pause = screen.queryByRole("button", { name: "Pause playback" });
    if (pause) fireEvent.click(pause);
    // Step 19 reads F(9) and F(8) before computing F(10), which sits in the second row.
    for (let guard = 0; guard < 40 && screen.queryByText("Step 19 / 31") === null; guard += 1) {
      const current = Number(screen.getByText(/^Step \d+ \/ 31$/).textContent!.match(/\d+/)![0]);
      fireEvent.click(screen.getByRole("button", { name: current < 19 ? "Next step" : "Prev step" }));
    }
    expect(screen.getAllByText("Read F(9) and F(8) before computing F(10).").length).toBeGreaterThan(0);
    expect(summary("Active")).toBe("Active: n 10 = 0 · Reads: n 9 = 34, n 8 = 21");
  });
});
