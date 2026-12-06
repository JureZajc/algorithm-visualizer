import { ActionHalo } from "@/components/action-halo";
import { OverflowFrame } from "@/components/overflow-frame";
import { StateSummary, treeSummary } from "@/components/state-summary";
import type { LegendTone } from "@/components/ui-primitives";
import { useVisualizationDescriptionId } from "@/components/visualization-description";
import type { TreeNode, TreeStep, TreeStepType } from "@/types/trees";

interface TreeCanvasProps {
  tree: TreeNode | null;
  step: TreeStep | null;
}

interface PositionedNode {
  value: number;
  x: number;
  y: number;
  depth: number;
  left: number | null;
  right: number | null;
  height?: number;
  balanceFactor?: number;
}

interface Edge {
  source: number;
  target: number;
}

// Every color the tree draws is named by its legend tone, and each element carries that tone in
// `data-tone`, so a test can check the drawing against TreesVisualizer's legends.
type TreeTone = Extract<LegendTone, "amber" | "violet" | "sky" | "emerald" | "indigo" | "rose" | "fuchsia" | "pink">;

const NODE_CLASSES: Record<TreeTone | "default", { node: string; text: string }> = {
  amber: { node: "fill-amber-400 stroke-amber-600", text: "fill-black" },
  violet: { node: "fill-violet-500 stroke-violet-700", text: "fill-white" },
  sky: { node: "fill-sky-500 stroke-sky-700", text: "fill-white" },
  emerald: { node: "fill-emerald-500 stroke-emerald-700", text: "fill-white" },
  indigo: { node: "fill-indigo-500 stroke-indigo-700", text: "fill-white" },
  rose: { node: "fill-rose-500 stroke-rose-700", text: "fill-white" },
  fuchsia: { node: "fill-fuchsia-500 stroke-fuchsia-700", text: "fill-white" },
  pink: { node: "fill-pink-500 stroke-pink-700", text: "fill-white" },
  default: { node: "fill-white stroke-slate-400", text: "fill-slate-800" },
};

const EDGE_CLASSES: Record<Extract<TreeTone, "fuchsia" | "indigo" | "sky">, string> = {
  fuchsia: "stroke-fuchsia-500",
  indigo: "stroke-indigo-500",
  sky: "stroke-sky-400",
};

/**
 * The fill of the node a step acts on. Amber is the current action, the "Current" legend item.
 * A step that leaves the node in a state the legend names fills it with that state instead: an
 * inserted node or the node that takes a deleted one's place, a visited node, a found target.
 * Imbalance and rotation steps mark their nodes through `imbalanced_node` and `rotation_nodes`,
 * and a delete marks the node it is removing through `deleting_node`. Those take precedence over
 * this fill.
 */
const ACTIVE_NODE_TONES: Record<TreeStepType, TreeTone> = {
  compare: "amber",
  traverse: "amber",
  balance_check: "amber",
  successor: "amber",
  insert: "violet",
  delete: "violet",
  visit: "sky",
  found: "emerald",
  imbalance: "rose",
  rotate: "fuchsia",
  // These steps act on no node.
  not_found: "amber",
  done: "amber",
};

export function TreeCanvas({ tree, step }: TreeCanvasProps) {
  const descriptionId = useVisualizationDescriptionId();
  const layout = createTreeLayout(tree);
  const positions = new Map(layout.nodes.map((node) => [node.value, node]));
  const path = new Set(step?.path ?? []);
  const visited = new Set(step?.visited ?? []);
  const rotationValues = new Set(step?.rotation_nodes ?? []);
  const imbalancedValue = step?.imbalanced_node ?? null;
  const deletingValue = step?.deleting_node ?? null;
  const activeValue = step?.current_node ?? null;
  const pathValues = step?.path ?? [];
  const activePathEdges = new Set(
    pathValues
      .slice(1)
      .map((value, index) => edgeKey(pathValues[index], value)),
  );

  /** Whether the current step acts on the node, which draws the amber halo behind it. */
  function isActedOn(value: number) {
    return value === activeValue || value === imbalancedValue || rotationValues.has(value);
  }

  function nodeTone(value: number): TreeTone | null {
    if (value === imbalancedValue) return "rose";
    if (rotationValues.has(value)) return "fuchsia";
    if (value === deletingValue) return "pink";
    if (step && value === activeValue) return ACTIVE_NODE_TONES[step.type];
    if (visited.has(value)) return "sky";
    if (path.has(value)) return "indigo";
    return null;
  }

  function edgeTone(edge: Edge): keyof typeof EDGE_CLASSES | null {
    if (rotationValues.has(edge.source) && rotationValues.has(edge.target)) return "fuchsia";
    if (activePathEdges.has(edgeKey(edge.source, edge.target))) return "indigo";
    if (visited.has(edge.source) && visited.has(edge.target)) return "sky";
    return null;
  }

  return (
    <OverflowFrame
      className="max-h-[min(75vh,720px)] rounded-2xl border border-slate-200 bg-[radial-gradient(circle_at_center,rgba(20,184,166,0.10),transparent_64%)] shadow-inner"
      footer={step ? <StateSummary parts={treeSummary(step)} /> : null}
      label="Binary search tree"
    >
      {/* Never narrower than the layout, so large trees scroll instead of shrinking their nodes. */}
      <svg
        className="block h-auto w-full"
        style={{ minWidth: layout.width }}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="img"
        aria-label="Binary search tree visualization"
        aria-describedby={descriptionId}
      >
        <rect x="0" y="0" width={layout.width} height={layout.height} className="fill-transparent" />

        {layout.nodes.map((node) =>
          isActedOn(node.value) ? <ActionHalo key={`halo-${node.value}`} x={node.x} y={node.y} /> : null,
        )}

        {layout.edges.map((edge) => {
          const source = positions.get(edge.source);
          const target = positions.get(edge.target);
          if (!source || !target) return null;
          const tone = edgeTone(edge);

          return (
            <line
              key={`${edge.source}-${edge.target}`}
              x1={source.x}
              y1={source.y + 25}
              x2={target.x}
              y2={target.y - 25}
              strokeLinecap="round"
              strokeWidth={tone === "fuchsia" ? 7 : tone === "indigo" ? 6 : tone === "sky" ? 5 : 3}
              className={`${tone ? EDGE_CLASSES[tone] : "stroke-slate-300"} transition-all duration-200`}
              data-tone={tone ?? undefined}
            />
          );
        })}

        {layout.nodes.map((node) => {
          const tone = nodeTone(node.value);
          const classes = NODE_CLASSES[tone ?? "default"];
          const metrics = formatNodeMetrics(node);

          return (
            <g key={node.value} className="transition-all duration-200">
              <circle
                cx={node.x}
                cy={node.y}
                r="25"
                strokeWidth={isActedOn(node.value) ? 6 : 2.5}
                className={`${classes.node} drop-shadow-sm`}
                data-tone={tone ?? undefined}
              />
              <text
                x={node.x}
                y={node.y + 5}
                textAnchor="middle"
                className={`${classes.text} text-sm font-black`}
              >
                {node.value}
              </text>
              {metrics ? (
                <g>
                  <rect
                    x={node.x - 39}
                    y={node.y + 34}
                    width="78"
                    height="20"
                    rx="8"
                    className="fill-white stroke-slate-200"
                  />
                  <text
                    x={node.x}
                    y={node.y + 48}
                    textAnchor="middle"
                    className="fill-slate-600 font-mono text-[10px] font-bold"
                  >
                    {metrics}
                  </text>
                </g>
              ) : null}
              <title>{metrics ? `Node ${node.value}, ${metrics}` : `Node ${node.value}`}</title>
            </g>
          );
        })}

        {layout.nodes.length === 0 ? (
          <text
            x={layout.width / 2}
            y={layout.height / 2}
            textAnchor="middle"
            className="fill-slate-500 text-sm font-bold"
          >
            Start a visualization to draw the tree.
          </text>
        ) : null}
      </svg>
    </OverflowFrame>
  );
}

function edgeKey(source: number, target: number) {
  return `${source}->${target}`;
}

function formatNodeMetrics(node: PositionedNode) {
  if (typeof node.height !== "number" && typeof node.balanceFactor !== "number") {
    return null;
  }

  const heightLabel = typeof node.height === "number" ? `h${node.height}` : "";
  const balanceLabel = typeof node.balanceFactor === "number" ? `bf${node.balanceFactor}` : "";
  return [heightLabel, balanceLabel].filter(Boolean).join(" ");
}

function createTreeLayout(tree: TreeNode | null) {
  const nodes: PositionedNode[] = [];
  const edges: Edge[] = [];
  let column = 0;
  let maxDepth = 0;

  function walk(node: TreeNode | null, depth: number): number | null {
    if (!node) return null;

    const left = walk(node.left, depth + 1);
    const currentColumn = column;
    column += 1;
    const right = walk(node.right, depth + 1);
    maxDepth = Math.max(maxDepth, depth);

    if (left !== null) edges.push({ source: node.value, target: left });
    if (right !== null) edges.push({ source: node.value, target: right });
    nodes.push({
      value: node.value,
      x: 0,
      y: 0,
      depth,
      left,
      right,
      height: node.height,
      balanceFactor: node.balance_factor,
    });
    nodes[nodes.length - 1].x = currentColumn;
    return node.value;
  }

  walk(tree, 0);

  const width = Math.max(650, nodes.length * 76 + 80);
  const height = Math.max(360, maxDepth * 86 + 130);
  const usableWidth = width - 80;
  const denominator = Math.max(1, nodes.length - 1);

  for (const node of nodes) {
    node.x = Math.round(40 + (node.x * usableWidth) / denominator);
    node.y = 62 + node.depth * 86;
  }

  return { nodes, edges, width, height };
}
