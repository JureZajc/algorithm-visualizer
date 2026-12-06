import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";

import { ActionHalo } from "@/components/action-halo";
import { OverflowFrame } from "@/components/overflow-frame";
import { graphSummary, StateSummary } from "@/components/state-summary";
import type { LegendTone } from "@/components/ui-primitives";
import { useVisualizationDescriptionId } from "@/components/visualization-description";
import type { GraphEdge, GraphNodePosition, GraphStep, GraphStepType } from "@/types/graph";

/** What the number a step stores per node in `distances` means, such as "d" for "distance". */
export interface NodeValueLabel {
  symbol: string;
  name: string;
}

interface GraphCanvasProps {
  nodes: GraphNodePosition[];
  edges: GraphEdge[];
  start: string;
  target: string;
  directed: boolean;
  showStart: boolean;
  showTarget: boolean;
  step: GraphStep | null;
  /** Names the number drawn under each node. Without it, no number is drawn. */
  nodeValue?: NodeValueLabel;
  isPlacementActive?: boolean;
  /** Names the node waiting to be placed in the keyboard placement label. */
  pendingNodeId?: string | null;
  onCanvasClick?: (x: number, y: number) => void;
}

// Keyboard placement fills a fixed grid of slots, row by row, inside the clickable area.
const PLACEMENT_COLUMNS = [75, 175, 275, 375, 475, 575];
const PLACEMENT_ROWS = [70, 160, 250, 340];
const MIN_NODE_SPACING = 90;

/**
 * The first slot at least `MIN_NODE_SPACING` away from every node. When every slot is
 * crowded, the slot farthest from its nearest node.
 */
export function nextFreeNodePosition(nodes: GraphNodePosition[]) {
  let best = { x: PLACEMENT_COLUMNS[0], y: PLACEMENT_ROWS[0] };
  let bestDistance = -1;
  for (const y of PLACEMENT_ROWS) {
    for (const x of PLACEMENT_COLUMNS) {
      const nearest = Math.min(Infinity, ...nodes.map((node) => Math.hypot(node.x - x, node.y - y)));
      if (nearest >= MIN_NODE_SPACING) return { x, y };
      if (nearest > bestDistance) {
        best = { x, y };
        bestDistance = nearest;
      }
    }
  }
  return best;
}

// Every color the graph draws is named by its legend tone, and each element carries that tone in
// `data-tone`, so a test can check the drawing against GraphVisualizer's legends. Amber is the
// current action: the halo around each node the step acts on, the edge it acts on, and an acted-on
// node that has no state yet. The other tones are states that outlast the step.
type NodeTone = Extract<LegendTone, "amber" | "sky" | "violet" | "emerald" | "teal" | "rose" | "rose-soft">;
type EdgeTone = Extract<LegendTone, "amber" | "emerald" | "cyan" | "rose">;

const NODE_CLASSES: Record<NodeTone | "default", { node: string; text: string }> = {
  amber: { node: "fill-amber-400 stroke-amber-600", text: "fill-black" },
  sky: { node: "fill-sky-500 stroke-sky-700", text: "fill-white" },
  violet: { node: "fill-violet-500 stroke-violet-700", text: "fill-white" },
  emerald: { node: "fill-emerald-500 stroke-emerald-700", text: "fill-white" },
  teal: { node: "fill-teal-500 stroke-teal-700", text: "fill-white" },
  rose: { node: "fill-rose-500 stroke-rose-700", text: "fill-white" },
  "rose-soft": { node: "fill-rose-100 stroke-rose-500", text: "fill-slate-800" },
  default: { node: "fill-white stroke-slate-500", text: "fill-slate-800" },
};

const EDGE_CLASSES: Record<EdgeTone | "default", { edge: string; weight: string; markerId: string }> = {
  amber: { edge: "stroke-amber-500", weight: "fill-amber-800", markerId: "arrow-active" },
  emerald: { edge: "stroke-emerald-500", weight: "fill-emerald-800", markerId: "arrow-success" },
  cyan: { edge: "stroke-cyan-400", weight: "fill-cyan-800", markerId: "arrow-candidate" },
  rose: { edge: "stroke-rose-500", weight: "fill-rose-800", markerId: "arrow-reject" },
  default: { edge: "stroke-slate-400", weight: "fill-slate-700", markerId: "arrow-default" },
};

// The start and target rings, which the path algorithms' legends list.
const START_RING_TONE: LegendTone = "emerald-soft";
const TARGET_RING_TONE: LegendTone = "rose-soft";

interface NodeStates {
  /** The negative cycle Bellman-Ford found. */
  cycle: Set<string>;
  path: string[];
  result: Set<string>;
  frontier: Set<string>;
  visited: Set<string>;
}

/**
 * A node's state, or amber while the step acts on a node that has none. A state is more useful
 * than amber on an acted-on node: its halo already marks it as current, and the fill then shows
 * what the step did to it, such as joining the frontier.
 */
function nodeTone(step: GraphStep | null, nodeId: string, states: NodeStates): NodeTone | null {
  // Bellman-Ford names the nodes on its negative cycle. Topological sort names none: its cycle
  // leaves the whole graph without an order.
  if (states.cycle.size > 0) {
    if (states.cycle.has(nodeId)) return "rose";
  } else if (step?.type === "cycle_detected") {
    return "rose-soft";
  }
  if (states.path.includes(nodeId)) return "emerald";
  if (states.result.has(nodeId)) return "teal";
  if (states.frontier.has(nodeId)) return "violet";
  if (states.visited.has(nodeId)) return "sky";
  if (step && (step.current === nodeId || step.neighbor === nodeId)) return "amber";
  return null;
}

/**
 * The edge the step acts on is amber, unless the step accepted it into the tree or rejected it.
 * An edge of a negative cycle is rose.
 */
function edgeTone(stepType: GraphStepType | null, isActive: boolean, isTreeOrPath: boolean, isCandidate: boolean, isCycle: boolean): EdgeTone | null {
  if (isCycle) return "rose";
  if (isActive) return stepType === "reject_edge" ? "rose" : isTreeOrPath ? "emerald" : "amber";
  if (isTreeOrPath) return "emerald";
  if (isCandidate) return "cyan";
  return null;
}

function edgeKey(source: string, target: string, directed: boolean) {
  return directed ? `${source}->${target}` : [source, target].sort().join("--");
}

function edgeKeys(edges: GraphEdge[], directed: boolean) {
  return new Set(edges.map((edge) => edgeKey(edge.source, edge.target, directed)));
}

function Marker({ id, colorClass }: { id: string; colorClass: string }) {
  return (
    <marker id={id} markerWidth="9" markerHeight="9" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L0,6 L9,3 z" className={colorClass} />
    </marker>
  );
}

export function GraphCanvas({
  nodes,
  edges,
  start,
  target,
  directed,
  showStart,
  showTarget,
  step,
  nodeValue,
  isPlacementActive = false,
  pendingNodeId = null,
  onCanvasClick,
}: GraphCanvasProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const descriptionId = useVisualizationDescriptionId();
  const canPlaceNode = isPlacementActive && onCanvasClick !== undefined;

  // Starting a placement disables the editor control that had focus. Catch that focus here,
  // so a keyboard user lands on the surface instead of the top of the page.
  useEffect(() => {
    if (!canPlaceNode) return;
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.matches(":disabled")) {
      surfaceRef.current?.focus();
    }
  }, [canPlaceNode]);

  const positions = new Map(nodes.map((node) => [node.id, node]));
  const path = step?.path ?? [];
  const cycle = step?.cycle ?? [];
  const states: NodeStates = {
    cycle: new Set(cycle),
    path,
    result: new Set(step?.result ?? []),
    frontier: new Set(step?.frontier ?? []),
    visited: new Set(step?.visited ?? []),
  };
  const pathEdges = new Set(path.slice(1).map((node, index) => edgeKey(path[index], node, directed)));
  const cycleEdges = new Set(cycle.slice(1).map((node, index) => edgeKey(cycle[index], node, directed)));
  const candidateEdges = edgeKeys(step?.frontier_edges ?? [], false);
  const mstEdges = edgeKeys(step?.mst_edges ?? [], false);
  const activeEdgeKey = step?.edge ? edgeKey(step.edge.source, step.edge.target, directed) : null;

  function handleCanvasClick(event: MouseEvent<SVGRectElement>) {
    const svg = event.currentTarget.ownerSVGElement;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix || !onCanvasClick) return;

    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const graphPoint = point.matrixTransform(matrix.inverse());
    onCanvasClick(
      Math.min(618, Math.max(32, graphPoint.x)),
      Math.min(378, Math.max(32, graphPoint.y)),
    );
  }

  function placeAtNextFreePosition() {
    const { x, y } = nextFreeNodePosition(nodes);
    onCanvasClick?.(x, y);
  }

  function handleSurfaceKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    placeAtNextFreePosition();
  }

  // Pointer clicks land on the SVG and use the click position. A click on the surface itself
  // comes from assistive technology activating the button.
  function handleSurfaceClick(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) placeAtNextFreePosition();
  }

  const placementSurfaceProps = canPlaceNode
    ? {
        "aria-label": pendingNodeId
          ? `Place node ${pendingNodeId} at the next free position`
          : "Place the new node at the next free position",
        role: "button",
        tabIndex: 0,
        onClick: handleSurfaceClick,
        onKeyDown: handleSurfaceKeyDown,
      }
    : {};

  return (
    <OverflowFrame
      className="rounded-2xl border border-slate-200 bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.10),transparent_64%)] shadow-inner"
      focusable={!canPlaceNode}
      footer={step ? <StateSummary parts={graphSummary(step, nodes.length)} /> : null}
      label="Graph"
    >
      {/* A readable minimum width; narrow screens scroll the graph instead of shrinking it. */}
      <div
        {...placementSurfaceProps}
        className="min-w-[560px] rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-indigo-300"
        ref={surfaceRef}
      >
        <svg className="block h-auto min-h-[360px] w-full" viewBox="0 0 650 410" role="img" aria-label="Weighted graph algorithm visualization" aria-describedby={descriptionId}>
          <defs>
            <Marker id="arrow-default" colorClass="fill-slate-400" />
            <Marker id="arrow-active" colorClass="fill-amber-500" />
            <Marker id="arrow-success" colorClass="fill-emerald-500" />
            <Marker id="arrow-reject" colorClass="fill-rose-500" />
            <Marker id="arrow-candidate" colorClass="fill-cyan-400" />
          </defs>

          <rect
            x="0"
            y="0"
            width="650"
            height="410"
            className={isPlacementActive ? "cursor-crosshair fill-transparent" : "fill-transparent"}
            onClick={isPlacementActive ? handleCanvasClick : undefined}
          />

          {step
            ? nodes
                .filter((node) => node.id === step.current || node.id === step.neighbor)
                .map((node) => <ActionHalo key={`halo-${node.id}`} x={node.x} y={node.y} />)
            : null}

          {edges.map((edge, index) => {
            const source = positions.get(edge.source);
            const targetNode = positions.get(edge.target);
            if (!source || !targetNode) return null;

            const key = edgeKey(edge.source, edge.target, directed);
            const undirectedKey = edgeKey(edge.source, edge.target, false);
            const isTreeOrPath = pathEdges.has(key) || mstEdges.has(undirectedKey);
            const isCandidate = candidateEdges.has(undirectedKey);
            const isActive = activeEdgeKey === key;
            const tone = edgeTone(step?.type ?? null, isActive, isTreeOrPath, isCandidate, cycleEdges.has(key));
            const classes = EDGE_CLASSES[tone ?? "default"];
            const midX = (source.x + targetNode.x) / 2;
            const midY = (source.y + targetNode.y) / 2;

            return (
              <g data-tone={tone ?? undefined} key={`${edge.source}-${edge.target}-${index}`}>
                <line
                  x1={source.x}
                  y1={source.y}
                  x2={targetNode.x}
                  y2={targetNode.y}
                  strokeWidth={isActive ? 7 : isTreeOrPath ? 6 : isCandidate ? 4 : 3}
                  strokeDasharray={isCandidate && !isActive ? "8 6" : undefined}
                  strokeLinecap="round"
                  markerEnd={directed ? `url(#${classes.markerId})` : undefined}
                  className={`${classes.edge} transition-all duration-200`}
                />
                <circle cx={midX} cy={midY} r="14" strokeWidth="2" className={`fill-white ${classes.edge}`} />
                <text x={midX} y={midY + 4} textAnchor="middle" className={`${classes.weight} text-[11px] font-black`}>{edge.weight}</text>
              </g>
            );
          })}

          {nodes.map((node) => {
            const isActive = step !== null && (step.current === node.id || step.neighbor === node.id);
            const tone = nodeTone(step, node.id, states);
            const classes = NODE_CLASSES[tone ?? "default"];
            const value = nodeValue ? step?.distances?.[node.id] : undefined;

            return (
              <g key={node.id} className="transition-all duration-200">
                {showStart && node.id === start ? <circle cx={node.x} cy={node.y} r="32" strokeWidth="3" strokeDasharray="5 4" className="fill-none stroke-emerald-500" data-tone={START_RING_TONE} /> : null}
                {showTarget && node.id === target ? <circle cx={node.x} cy={node.y} r="36" strokeWidth="3" className="fill-none stroke-rose-500" data-tone={TARGET_RING_TONE} /> : null}
                <circle cx={node.x} cy={node.y} r="25" strokeWidth={isActive ? 6 : 2.5} className={`${classes.node} drop-shadow-sm`} data-tone={tone ?? undefined} />
                <text x={node.x} y={node.y + 5} textAnchor="middle" className={`${classes.text} text-sm font-black`}>{node.id}</text>
                {nodeValue && value !== undefined ? <text x={node.x} y={node.y + 48} textAnchor="middle" className="fill-slate-700 text-[11px] font-bold">{nodeValue.symbol} = {value}</text> : null}
                <title>{`Node ${node.id}${showStart && node.id === start ? ", start" : ""}${showTarget && node.id === target ? ", target" : ""}${nodeValue && value !== undefined ? `, ${nodeValue.name} ${value}` : ""}`}</title>
              </g>
            );
          })}
        </svg>
      </div>
    </OverflowFrame>
  );
}
