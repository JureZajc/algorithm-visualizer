from app.algorithms.graph.types import (
    GraphEdge,
    GraphStep,
    GraphStepType,
    create_graph_step,
)
from app.algorithms.graph.utils import reconstruct_path, validate_graph


# Every step copies each node's distance and predecessor, so this also caps the
# response size. Large graphs that need many passes, such as one with a
# negative cycle, are rejected.
MAX_BELLMAN_FORD_STEPS = 2_500

# The 1-based pseudocode lines in metadata.py.
INITIALIZE_LINE = 1
NEXT_PASS_LINE = 2
INSPECT_LINE = 3
RELAX_LINE = 4
STOP_EARLY_LINE = 5
CHECK_LINE = 6
REPORT_LINE = 7
DONE_LINE = 8

Distance = int | float


def _relaxation_edges(edges: list[GraphEdge], directed: bool) -> list[GraphEdge]:
    """Return the edges in input order, each followed by its reverse if undirected."""

    ordered: list[GraphEdge] = []
    for edge in edges:
        ordered.append(edge.copy())
        if not directed and edge["source"] != edge["target"]:
            ordered.append(
                {
                    "source": edge["target"],
                    "target": edge["source"],
                    "weight": edge["weight"],
                }
            )
    return ordered


def _sum_text(distance: Distance, weight: Distance) -> str:
    """Write d(u) + w as the learner would, with a minus sign for a negative w."""

    return f"{distance} - {-weight}" if weight < 0 else f"{distance} + {weight}"


def _count_text(count: int) -> str:
    return "1 update" if count == 1 else f"{count} updates"


def _find_cycle(previous: dict[str, str | None], edge: GraphEdge) -> list[str]:
    """Return the negative cycle behind an edge that still relaxes after V - 1 passes.

    Following predecessors back from the edge's target V times lands on the
    cycle, which is then read off from that node. The list starts and ends on
    the same node and follows the edges forwards.
    """

    predecessors = previous.copy()
    predecessors[edge["target"]] = edge["source"]
    node: str | None = edge["target"]
    for _ in range(len(predecessors)):
        if node is None:
            return []
        node = predecessors[node]
    if node is None:
        return []

    cycle = [node]
    current = predecessors[node]
    while current != node:
        if current is None or len(cycle) > len(predecessors):
            return []
        cycle.append(current)
        current = predecessors[current]
    cycle.append(node)
    cycle.reverse()
    return cycle


def bellman_ford_steps(
    nodes: list[str],
    edges: list[GraphEdge],
    start: str,
    target: str,
    directed: bool = False,
    max_steps: int | None = MAX_BELLMAN_FORD_STEPS,
) -> list[GraphStep]:
    """Find a minimum-weight path, allowing negative weights, with Bellman-Ford.

    Each pass inspects every edge in input order. The search stops early after a
    pass that changes no distance. Otherwise, after V - 1 passes, one more check
    of every edge finds any negative cycle reachable from the start.
    """

    validate_graph(nodes, edges, start, target)

    relaxation_edges = _relaxation_edges(edges, directed)
    pass_count = len(nodes) - 1
    distances: dict[str, Distance] = {start: 0}
    previous: dict[str, str | None] = {node: None for node in nodes}
    steps: list[GraphStep] = []

    def add_step(
        step_type: GraphStepType,
        line: int,
        pass_number: int,
        description: str,
        *,
        current: str | None = None,
        neighbor: str | None = None,
        edge: GraphEdge | None = None,
        path: list[str] | None = None,
        cycle: list[str] | None = None,
    ) -> None:
        if max_steps is not None and len(steps) >= max_steps:
            raise ValueError(
                f"Bellman-Ford step limit of {max_steps} was exceeded. "
                "Try a graph with fewer nodes or edges."
            )
        steps.append(
            create_graph_step(
                step_type,
                current=current,
                neighbor=neighbor,
                edge=edge,
                visited=[],
                frontier=[],
                distances=distances,
                previous=previous,
                path=path or [],
                description=description,
                pseudocode_line=line,
                pass_number=pass_number,
                cycle=cycle,
            )
        )

    add_step(
        "visit",
        INITIALIZE_LINE,
        0,
        f"Set start node {start}'s distance to 0. Every other node starts at infinity.",
        current=start,
    )

    last_pass = 0
    settled = False
    for pass_number in range(1, pass_count + 1):
        last_pass = pass_number
        changes = 0
        for edge in relaxation_edges:
            source = edge["source"]
            neighbor = edge["target"]
            source_distance = distances.get(source)
            if source_distance is None:
                add_step(
                    "inspect_edge",
                    INSPECT_LINE,
                    pass_number,
                    f"Pass {pass_number}: inspect edge from {source} to {neighbor}. "
                    f"{source} has no distance yet, so this edge cannot "
                    f"lower {neighbor}'s.",
                    current=source,
                    neighbor=neighbor,
                    edge=edge,
                )
                continue

            add_step(
                "inspect_edge",
                INSPECT_LINE,
                pass_number,
                f"Pass {pass_number}: inspect edge from {source} to {neighbor}.",
                current=source,
                neighbor=neighbor,
                edge=edge,
            )
            candidate = source_distance + edge["weight"]
            known = distances.get(neighbor)
            if known is not None and candidate >= known:
                continue

            distances[neighbor] = candidate
            previous[neighbor] = source
            changes += 1
            add_step(
                "relax",
                RELAX_LINE,
                pass_number,
                f"Update distance to {neighbor} to {candidate}: "
                f"{_sum_text(source_distance, edge['weight'])} is less than "
                f"{'infinity' if known is None else known}.",
                current=source,
                neighbor=neighbor,
                edge=edge,
            )

        if changes == 0:
            settled = True
            add_step(
                "end_pass",
                STOP_EARLY_LINE,
                pass_number,
                f"Pass {pass_number} made no update, so every distance is "
                "final and Bellman-Ford stops early.",
            )
            break
        if pass_number < pass_count:
            add_step(
                "end_pass",
                NEXT_PASS_LINE,
                pass_number,
                f"Pass {pass_number} made {_count_text(changes)}, "
                f"so Bellman-Ford starts pass {pass_number + 1}.",
            )
        else:
            add_step(
                "end_pass",
                CHECK_LINE,
                pass_number,
                f"Pass {pass_number} made {_count_text(changes)}. "
                f"After {pass_count} passes, only a negative cycle can still "
                "lower a distance, so Bellman-Ford checks every edge once more.",
            )

    if not settled:
        # With one node there are no passes, but a negative self-loop is still
        # a negative cycle.
        check_pass = pass_count + 1
        last_pass = check_pass
        for edge in relaxation_edges:
            source = edge["source"]
            neighbor = edge["target"]
            add_step(
                "inspect_edge",
                CHECK_LINE,
                check_pass,
                f"Check edge from {source} to {neighbor} for a negative cycle.",
                current=source,
                neighbor=neighbor,
                edge=edge,
            )
            source_distance = distances.get(source)
            if source_distance is None:
                continue
            candidate = source_distance + edge["weight"]
            known = distances.get(neighbor)
            if known is not None and candidate >= known:
                continue

            cycle = _find_cycle(previous, edge)
            if len(cycle) == 3 and not directed:
                cause = (
                    f" An undirected edge with a negative weight is a negative "
                    f"cycle on its own: going back and forth between "
                    f"{cycle[0]} and {cycle[1]} keeps lowering the distance."
                )
            else:
                cause = ""
            cycle_text = f": {' -> '.join(cycle)}" if cycle else ""
            add_step(
                "cycle_detected",
                REPORT_LINE,
                check_pass,
                f"{_sum_text(source_distance, edge['weight'])} = {candidate} is "
                f"still less than {neighbor}'s {'infinity' if known is None else known}, "
                f"so the graph has a negative cycle{cycle_text}. "
                f"No shortest path exists to a node the cycle reaches.{cause}",
                current=source,
                neighbor=neighbor,
                edge=edge,
                cycle=cycle,
            )
            add_step(
                "done",
                DONE_LINE,
                check_pass,
                "Bellman-Ford is complete.",
                cycle=cycle,
            )
            return steps

    found = target in distances
    path = reconstruct_path(previous, start, target) if found else []
    outcome: GraphStepType = "path_found" if found else "not_found"
    add_step(
        outcome,
        REPORT_LINE,
        last_pass,
        f"Found shortest path: {' -> '.join(path)}, with distance {distances[target]}."
        if found
        else f"No path exists from {start} to {target}.",
        current=target if found else None,
        path=path,
    )
    add_step(
        "done",
        DONE_LINE,
        last_pass,
        "Bellman-Ford is complete.",
        current=target if found else None,
        path=path,
    )
    return steps
