import { Fragment } from "react";

import type { DynamicProgrammingCell, DynamicProgrammingStep, TablePosition } from "@/types/dynamic-programming";
import type { GraphEdge, GraphStep } from "@/types/graph";
import type { HashKey, HashTableSnapshot, HashTableStep } from "@/types/hash-tables";
import type { TreeRotationType, TreeStep } from "@/types/trees";

/** One labelled value of a summary, such as "Frontier: B, C". */
export interface SummaryPart {
  label: string;
  value: string;
}

/**
 * One line under a drawing that states what the current step holds, in the legend's words. It is
 * deliberately not a live region: the panel announces the step description when playback rests,
 * and this line must not add an announcement on every autoplay tick.
 */
export function StateSummary({ parts }: { parts: SummaryPart[] }) {
  if (parts.length === 0) return null;
  return (
    <p className="m-0 mt-3 break-words text-sm leading-6 text-slate-600">
      {parts.map((part, index) => (
        <Fragment key={part.label}>
          {index > 0 ? " · " : null}
          <span className="font-semibold text-slate-800">{part.label}:</span> {part.value}
        </Fragment>
      ))}
    </p>
  );
}

function list(values: Array<string | number>, separator = ", ", empty = "empty") {
  return values.length > 0 ? values.join(separator) : empty;
}

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function formatEdge(edge: GraphEdge) {
  return `${edge.source}-${edge.target} (${edge.weight})`;
}

/**
 * Where a Bellman-Ford step is: before the first pass, in one of the V - 1 passes, or in the
 * check for a negative cycle that follows them.
 */
export function bellmanFordPassText(passNumber: number, nodeCount: number) {
  const passes = nodeCount - 1;
  if (passNumber === 0) return "none yet";
  return passNumber <= passes ? `${passNumber} of ${passes}` : "negative-cycle check";
}

/**
 * The frontier and visited nodes of a search, the order and frontier of a topological sort, the
 * spanning tree and its candidates, or Bellman-Ford's pass and reached nodes, with the path once
 * one is found. `nodeCount` sets how many passes Bellman-Ford can take.
 */
export function graphSummary(step: GraphStep, nodeCount: number): SummaryPart[] {
  // Only Bellman-Ford numbers its passes. It keeps no frontier and marks no node as visited.
  if (step.pass_number !== undefined) {
    const parts: SummaryPart[] = [
      { label: "Pass", value: bellmanFordPassText(step.pass_number, nodeCount) },
      { label: "Reached", value: list(Object.keys(step.distances ?? {}), ", ", "none") },
    ];
    if (step.cycle?.length) parts.push({ label: "Negative cycle", value: step.cycle.join(" → ") });
    else if (step.path?.length) parts.push({ label: "Path", value: step.path.join(" → ") });
    return parts;
  }

  // Kruskal and Prim keep a running weight; no other algorithm sets one.
  if (typeof step.total_weight === "number") {
    return [
      { label: "Spanning tree", value: list((step.mst_edges ?? []).map(formatEdge), ", ", "no edges yet") },
      { label: "Weight", value: String(step.total_weight) },
      { label: "Candidates", value: plural((step.frontier_edges ?? []).length, "edge") },
    ];
  }

  // Topological sort keeps no predecessors; its visited nodes are the order it has built.
  const parts: SummaryPart[] =
    step.previous === null
      ? [
          { label: "Ordered", value: list(step.result ?? [], " → ", "none") },
          { label: "Frontier", value: list(step.frontier ?? []) },
        ]
      : [
          { label: "Frontier", value: list(step.frontier ?? []) },
          { label: "Visited", value: list(step.visited ?? [], ", ", "none") },
        ];
  if (step.path?.length) parts.push({ label: "Path", value: step.path.join(" → ") });
  return parts;
}

const ROTATION_NAMES: Record<TreeRotationType, string> = {
  left: "left",
  right: "right",
  left_right: "left-right",
  right_left: "right-left",
};

/** The path from the root, the nodes visited so far, the node being deleted, and an AVL imbalance or rotation. */
export function treeSummary(step: TreeStep): SummaryPart[] {
  const parts: SummaryPart[] = [];
  if (step.path?.length) parts.push({ label: "Path", value: step.path.join(" → ") });
  if (typeof step.deleting_node === "number") parts.push({ label: "Deleting", value: String(step.deleting_node) });
  if (step.visited?.length) parts.push({ label: "Visited", value: step.visited.join(", ") });
  if (typeof step.imbalanced_node === "number") parts.push({ label: "Imbalanced", value: String(step.imbalanced_node) });
  if (step.rotation_type) {
    const nodes = step.rotation_nodes?.length ? ` on ${step.rotation_nodes.join(", ")}` : "";
    parts.push({ label: "Rotation", value: `${ROTATION_NAMES[step.rotation_type]}${nodes}` });
  }
  return parts;
}

function formatKeys(keys: HashKey[]) {
  return keys.map(String).join(", ");
}

/**
 * The key, the bucket or slot the step looks at with what it holds, and for linear probing the
 * slots probed so far. Once an insert finishes, the load factor.
 */
export function hashTableSummary(table: HashTableSnapshot, step: HashTableStep): SummaryPart[] {
  const focus = step.active_bucket ?? step.visited_buckets.at(-1) ?? step.hash_index;
  if (focus === null) {
    const loadFactor = step.result?.load_factor;
    if (typeof loadFactor === "number") return [{ label: "Load factor", value: String(loadFactor) }];
    // A finished delete has no slot in focus, so it names the tombstones it left.
    if (step.result && "deleted" in step.result) {
      const { tombstones } = table;
      return [{ label: "Tombstones", value: tombstones.length > 0 ? `${tombstones.length === 1 ? "slot" : "slots"} ${tombstones.join(", ")}` : "none" }];
    }
    return [];
  }

  const items = table.buckets.find((bucket) => bucket.index === focus)?.items ?? [];
  if (table.strategy === "linear_probing") {
    const contents = items.length > 0 ? formatKeys(items) : table.tombstones.includes(focus) ? "tombstone" : "empty";
    const parts: SummaryPart[] = [
      { label: "Key", value: String(step.key) },
      { label: `Slot ${focus}`, value: contents },
    ];
    if (step.visited_buckets.length > 0) parts.push({ label: "Probed", value: step.visited_buckets.join(" → ") });
    return parts;
  }
  return [
    { label: "Key", value: String(step.key) },
    { label: `Bucket ${focus}`, value: items.length > 0 ? `${formatKeys(items)} (${plural(items.length, "key")})` : "empty" },
  ];
}

/** The active cell and the cells it reads, each with its value. */
export function dynamicProgrammingSummary(
  table: DynamicProgrammingCell[][],
  step: DynamicProgrammingStep,
  cellName: (rowIndex: number, columnIndex: number) => string,
): SummaryPart[] {
  if (!step.active_cell) return [];
  const describe = ([row, column]: TablePosition) => `${cellName(row, column)} = ${table[row]?.[column] ?? "?"}`;
  const parts: SummaryPart[] = [{ label: "Active", value: describe(step.active_cell) }];
  if (step.related_cells.length > 0) parts.push({ label: "Reads", value: step.related_cells.map(describe).join(", ") });
  return parts;
}
