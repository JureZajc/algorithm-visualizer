import random
from collections.abc import Callable
from copy import deepcopy
from itertools import pairwise

import pytest

from app.algorithms.graph import (
    a_star_steps,
    bellman_ford_steps,
    breadth_first_search_steps,
    depth_first_search_steps,
    dijkstra_steps,
    kruskal_steps,
    prim_steps,
    topological_sort_steps,
)
from app.algorithms.graph.bellman_ford import MAX_BELLMAN_FORD_STEPS
from app.algorithms.graph.types import GraphEdge, GraphStep
from app.algorithms.metadata import ALGORITHM_METADATA


GraphFunction = Callable[
    [list[str], list[GraphEdge], str, str, bool],
    list[GraphStep],
]

GRAPH_FUNCTIONS: list[GraphFunction] = [
    breadth_first_search_steps,
    depth_first_search_steps,
    dijkstra_steps,
    bellman_ford_steps,
]

NODES = ["A", "B", "C", "D"]
EDGES: list[GraphEdge] = [
    {"source": "A", "target": "B", "weight": 1},
    {"source": "A", "target": "C", "weight": 4},
    {"source": "B", "target": "D", "weight": 2},
]

STEP_KEYS = {
    "type",
    "current",
    "neighbor",
    "edge",
    "visited",
    "frontier",
    "distances",
    "previous",
    "path",
    "result",
    "frontier_edges",
    "mst_edges",
    "total_weight",
    "description",
    "pseudocode_line",
}
PSEUDOCODE_LENGTHS = {item.id: len(item.pseudocode) for item in ALGORITHM_METADATA}


@pytest.mark.parametrize("graph_function", GRAPH_FUNCTIONS)
def test_graph_algorithm_contract(graph_function: GraphFunction) -> None:
    nodes = NODES.copy()
    edges = deepcopy(EDGES)
    original_nodes = nodes.copy()
    original_edges = deepcopy(edges)

    steps = graph_function(nodes, edges, "A", "D", False)

    assert nodes == original_nodes
    assert edges == original_edges
    assert steps
    assert steps[-2]["type"] == "path_found"
    assert steps[-1]["type"] == "done"
    assert steps[-1]["path"] == steps[-2]["path"]

    # Bellman-Ford also numbers its passes.
    expected_keys = STEP_KEYS | (
        {"pass_number"} if graph_function is bellman_ford_steps else set()
    )
    for step in steps:
        assert set(step) == expected_keys
        assert isinstance(step["visited"], list)
        assert isinstance(step["frontier"], list)
        assert isinstance(step["path"], list)
        assert step["previous"] is not None
        assert step["description"]


def test_all_graph_steps_have_valid_pseudocode_lines() -> None:
    algorithm_steps = {
        "bfs": breadth_first_search_steps(NODES, EDGES, "A", "D"),
        "dfs": depth_first_search_steps(NODES, EDGES, "A", "D"),
        "dijkstra": dijkstra_steps(NODES, EDGES, "A", "D"),
        "a_star": a_star_steps(NODES, EDGES, "A", "D"),
        "bellman_ford": bellman_ford_steps(NODES, EDGES, "A", "D"),
        "topological_sort": topological_sort_steps(NODES, EDGES, True),
        "kruskal": kruskal_steps(NODES, EDGES),
        "prim": prim_steps(NODES, EDGES, "A"),
    }

    for algorithm_id, steps in algorithm_steps.items():
        for step in steps:
            assert 1 <= step["pseudocode_line"] <= PSEUDOCODE_LENGTHS[algorithm_id]


@pytest.mark.parametrize("graph_function", GRAPH_FUNCTIONS)
def test_graph_step_states_are_independent_copies(
    graph_function: GraphFunction,
) -> None:
    steps = graph_function(NODES, EDGES, "A", "D", False)

    for field in (
        "visited",
        "frontier",
        "previous",
        "path",
        "result",
        "frontier_edges",
        "mst_edges",
    ):
        assert len({id(step[field]) for step in steps}) == len(steps)

    edge_steps = [step for step in steps if step["edge"] is not None]
    assert len({id(step["edge"]) for step in edge_steps}) == len(edge_steps)

    distance_steps = [step for step in steps if step["distances"] is not None]
    assert len({id(step["distances"]) for step in distance_steps}) == len(
        distance_steps
    )


@pytest.mark.parametrize("graph_function", GRAPH_FUNCTIONS)
def test_unreachable_target_emits_not_found(graph_function: GraphFunction) -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
    ]

    steps = graph_function(NODES, edges, "A", "D", False)

    assert steps[-2]["type"] == "not_found"
    assert steps[-2]["path"] == []
    assert steps[-1]["type"] == "done"
    assert steps[-1]["path"] == []


@pytest.mark.parametrize("graph_function", GRAPH_FUNCTIONS)
def test_start_equal_to_target_returns_single_node_path(
    graph_function: GraphFunction,
) -> None:
    steps = graph_function(NODES, EDGES, "A", "A", False)

    assert steps[-2]["type"] == "path_found"
    assert steps[-2]["path"] == ["A"]
    assert steps[-1]["path"] == ["A"]


def test_breadth_first_search_returns_minimum_edge_path() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "A", "target": "C", "weight": 1},
        {"source": "B", "target": "E", "weight": 1},
        {"source": "E", "target": "D", "weight": 1},
        {"source": "C", "target": "D", "weight": 1},
    ]

    steps = breadth_first_search_steps(
        ["A", "B", "C", "D", "E"],
        edges,
        "A",
        "D",
    )

    assert steps[-1]["path"] == ["A", "C", "D"]
    assert steps[-1]["distances"] is None


def test_depth_first_search_returns_first_discovered_path() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "A", "target": "C", "weight": 1},
        {"source": "B", "target": "D", "weight": 1},
        {"source": "C", "target": "D", "weight": 1},
    ]

    steps = depth_first_search_steps(NODES, edges, "A", "D")

    assert steps[-1]["path"] == ["A", "B", "D"]
    assert steps[-1]["distances"] is None


def test_dijkstra_returns_expected_shortest_path() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 4},
        {"source": "A", "target": "C", "weight": 1},
        {"source": "C", "target": "B", "weight": 2},
        {"source": "B", "target": "D", "weight": 1},
        {"source": "C", "target": "D", "weight": 5},
    ]

    steps = dijkstra_steps(NODES, edges, "A", "D")

    assert steps[-1]["path"] == ["A", "C", "B", "D"]
    assert steps[-1]["distances"] == {"A": 0, "B": 3, "C": 1, "D": 4}


def test_graph_is_undirected_by_default() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
    ]

    steps = breadth_first_search_steps(["A", "B"], edges, "B", "A")

    assert steps[-1]["path"] == ["B", "A"]


def test_directed_graph_does_not_traverse_edges_backwards() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
    ]

    steps = breadth_first_search_steps(
        ["A", "B"],
        edges,
        "B",
        "A",
        directed=True,
    )

    assert steps[-2]["type"] == "not_found"


def test_dijkstra_rejects_negative_weights_without_mutating_input() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": -1},
    ]
    original = deepcopy(edges)

    with pytest.raises(ValueError, match="requires non-negative weights"):
        dijkstra_steps(["A", "B"], edges, "A", "B")

    assert edges == original


def test_a_star_matches_dijkstra_shortest_path_cost() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 4},
        {"source": "A", "target": "C", "weight": 1},
        {"source": "C", "target": "B", "weight": 2},
        {"source": "B", "target": "D", "weight": 1},
        {"source": "C", "target": "D", "weight": 5},
    ]
    heuristics = {"A": 3, "B": 1, "C": 3, "D": 0}

    a_star = a_star_steps(NODES, edges, "A", "D", heuristics=heuristics)
    dijkstra = dijkstra_steps(NODES, edges, "A", "D")

    assert a_star[-1]["path"] == ["A", "C", "B", "D"]
    assert a_star[-1]["distances"]["D"] == dijkstra[-1]["distances"]["D"]


def test_a_star_uses_zero_heuristic_by_default() -> None:
    steps = a_star_steps(NODES, EDGES, "A", "D")

    assert steps[-2]["type"] == "path_found"
    assert steps[-1]["path"] == ["A", "B", "D"]
    assert steps[-1]["distances"]["D"] == 3


def test_a_star_rejects_negative_weights_without_mutating_input() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": -1},
    ]
    original = deepcopy(edges)

    with pytest.raises(ValueError, match="requires non-negative weights"):
        a_star_steps(["A", "B"], edges, "A", "B")

    assert edges == original


def test_topological_sort_returns_valid_order_without_mutating_input() -> None:
    nodes = ["A", "B", "C", "D"]
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "A", "target": "C", "weight": 1},
        {"source": "B", "target": "D", "weight": 1},
        {"source": "C", "target": "D", "weight": 1},
    ]
    original_nodes = nodes.copy()
    original_edges = deepcopy(edges)

    steps = topological_sort_steps(nodes, edges, directed=True)
    result = steps[-1]["result"]
    positions = {node: index for index, node in enumerate(result)}

    assert nodes == original_nodes
    assert edges == original_edges
    assert steps
    assert steps[-1]["type"] == "done"
    assert len(result) == len(nodes)
    assert all(positions[edge["source"]] < positions[edge["target"]] for edge in edges)


def test_topological_sort_detects_cycle() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "B", "target": "C", "weight": 1},
        {"source": "C", "target": "A", "weight": 1},
    ]

    steps = topological_sort_steps(["A", "B", "C"], edges, directed=True)

    assert steps[-2]["type"] == "cycle_detected"
    assert steps[-1]["type"] == "done"
    assert len(steps[-1]["result"]) < 3


def test_topological_sort_rejects_undirected_graph() -> None:
    with pytest.raises(ValueError, match="requires a directed graph"):
        topological_sort_steps(NODES, EDGES, directed=False)


MST_EDGES: list[GraphEdge] = [
    {"source": "A", "target": "B", "weight": 1},
    {"source": "A", "target": "C", "weight": 4},
    {"source": "B", "target": "C", "weight": 2},
    {"source": "B", "target": "D", "weight": 5},
    {"source": "C", "target": "D", "weight": 3},
]


@pytest.mark.parametrize("algorithm", [kruskal_steps, prim_steps])
def test_mst_algorithm_contract_and_weight(
    algorithm: Callable[..., list[GraphStep]],
) -> None:
    nodes = NODES.copy()
    edges = deepcopy(MST_EDGES)
    original_nodes = nodes.copy()
    original_edges = deepcopy(edges)

    steps = (
        algorithm(nodes, edges, "A")
        if algorithm is prim_steps
        else algorithm(nodes, edges)
    )

    assert nodes == original_nodes
    assert edges == original_edges
    assert steps
    assert steps[-1]["type"] == "done"
    assert steps[-1]["total_weight"] == 6
    assert len(steps[-1]["mst_edges"]) == 3
    assert all(set(step) == STEP_KEYS for step in steps)


def test_kruskal_and_prim_agree_on_mst_weight() -> None:
    kruskal = kruskal_steps(NODES, MST_EDGES)
    prim = prim_steps(NODES, MST_EDGES, "A")

    assert kruskal[-1]["total_weight"] == prim[-1]["total_weight"] == 6


@pytest.mark.parametrize("algorithm", [kruskal_steps, prim_steps])
def test_mst_algorithms_return_forest_for_disconnected_graph(
    algorithm: Callable[..., list[GraphStep]],
) -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "C", "target": "D", "weight": 2},
    ]

    steps = (
        algorithm(NODES, edges, "A")
        if algorithm is prim_steps
        else algorithm(NODES, edges)
    )

    assert steps[-1]["type"] == "done"
    assert steps[-1]["total_weight"] == 3
    assert len(steps[-1]["mst_edges"]) == 2


# The frontend's "Negative weights" preset. Edges are inspected in this order,
# so the edges out of C and D come first, while C and D have no distance yet.
NEGATIVE_WEIGHT_NODES = ["A", "B", "C", "D", "E"]
NEGATIVE_WEIGHT_EDGES: list[GraphEdge] = [
    {"source": "C", "target": "D", "weight": 2},
    {"source": "D", "target": "E", "weight": 1},
    {"source": "A", "target": "B", "weight": 4},
    {"source": "A", "target": "C", "weight": 2},
    {"source": "B", "target": "C", "weight": -3},
]

# The frontend's "Negative cycle" preset: B -> C -> D -> B weighs -1.
NEGATIVE_CYCLE_EDGES: list[GraphEdge] = [
    {"source": "A", "target": "B", "weight": 1},
    {"source": "B", "target": "C", "weight": 2},
    {"source": "C", "target": "D", "weight": 1},
    {"source": "D", "target": "B", "weight": -4},
    {"source": "D", "target": "E", "weight": 2},
]


def test_bellman_ford_finds_a_path_through_a_negative_edge() -> None:
    edges = deepcopy(NEGATIVE_WEIGHT_EDGES)

    steps = bellman_ford_steps(NEGATIVE_WEIGHT_NODES, edges, "A", "E", True)

    assert edges == NEGATIVE_WEIGHT_EDGES
    assert steps[-2]["type"] == "path_found"
    assert steps[-1]["path"] == ["A", "B", "C", "D", "E"]
    assert steps[-1]["distances"] == {"A": 0, "B": 4, "C": 1, "D": 3, "E": 4}
    # Pass 1 reaches C, pass 2 carries it on to D and E, and pass 3 changes
    # nothing, so the search stops before pass 4.
    passes = [step for step in steps if step["type"] == "end_pass"]
    assert [step["pass_number"] for step in passes] == [1, 2, 3]
    assert [step["pseudocode_line"] for step in passes] == [2, 2, 5]
    assert steps[-1]["pass_number"] == 3


def test_bellman_ford_numbers_steps_by_pass() -> None:
    steps = bellman_ford_steps(
        NEGATIVE_WEIGHT_NODES, NEGATIVE_WEIGHT_EDGES, "A", "E", True
    )

    assert steps[0]["type"] == "visit"
    assert steps[0]["pass_number"] == 0
    assert steps[0]["distances"] == {"A": 0}
    numbers = [step["pass_number"] for step in steps]
    assert numbers == sorted(numbers)
    # Each pass inspects every edge once, in input order.
    for pass_number in (1, 2, 3):
        inspected = [
            step["edge"]
            for step in steps
            if step["type"] == "inspect_edge" and step["pass_number"] == pass_number
        ]
        assert inspected == NEGATIVE_WEIGHT_EDGES


def test_bellman_ford_relaxes_each_edge_in_both_directions_when_undirected() -> None:
    steps = bellman_ford_steps(NODES, EDGES, "A", "D", False)

    first_pass = [
        (step["current"], step["neighbor"])
        for step in steps
        if step["type"] == "inspect_edge" and step["pass_number"] == 1
    ]
    assert first_pass == [
        ("A", "B"),
        ("B", "A"),
        ("A", "C"),
        ("C", "A"),
        ("B", "D"),
        ("D", "B"),
    ]


def test_bellman_ford_matches_dijkstra_on_non_negative_weights() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 4},
        {"source": "A", "target": "C", "weight": 1},
        {"source": "C", "target": "B", "weight": 2},
        {"source": "B", "target": "D", "weight": 1},
        {"source": "C", "target": "D", "weight": 5},
    ]

    bellman_ford = bellman_ford_steps(NODES, edges, "A", "D")
    dijkstra = dijkstra_steps(NODES, edges, "A", "D")

    assert bellman_ford[-1]["path"] == dijkstra[-1]["path"] == ["A", "C", "B", "D"]
    assert bellman_ford[-1]["distances"] == dijkstra[-1]["distances"]


def test_bellman_ford_reports_a_negative_cycle() -> None:
    steps = bellman_ford_steps(
        NEGATIVE_WEIGHT_NODES, NEGATIVE_CYCLE_EDGES, "A", "E", True
    )

    detected, done = steps[-2], steps[-1]
    assert detected["type"] == "cycle_detected"
    assert detected["pass_number"] == len(NEGATIVE_WEIGHT_NODES)
    assert detected["cycle"] == ["D", "B", "C", "D"]
    assert detected["path"] == []
    assert detected["edge"] == {"source": "B", "target": "C", "weight": 2}
    assert "negative cycle: D -> B -> C -> D" in detected["description"]
    assert done["type"] == "done"
    assert done["cycle"] == detected["cycle"]
    # All four passes change a distance, so the check pass runs.
    assert [
        step["pseudocode_line"] for step in steps if step["type"] == "end_pass"
    ] == [2, 2, 2, 6]
    assert all("cycle" not in step for step in steps[:-2])


def test_bellman_ford_treats_an_undirected_negative_edge_as_a_cycle() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 2},
        {"source": "B", "target": "C", "weight": -1},
    ]

    steps = bellman_ford_steps(["A", "B", "C"], edges, "A", "C", False)

    assert steps[-2]["type"] == "cycle_detected"
    assert steps[-2]["cycle"] == ["B", "C", "B"]
    assert "An undirected edge with a negative weight" in steps[-2]["description"]


def test_bellman_ford_finds_a_negative_self_loop_on_a_single_node() -> None:
    edges: list[GraphEdge] = [{"source": "A", "target": "A", "weight": -1}]

    steps = bellman_ford_steps(["A"], edges, "A", "A")

    # One node means no passes, so the check runs straight away.
    assert [step["type"] for step in steps] == [
        "visit",
        "inspect_edge",
        "cycle_detected",
        "done",
    ]
    assert steps[-1]["cycle"] == ["A", "A"]


def test_bellman_ford_ignores_a_negative_cycle_the_start_cannot_reach() -> None:
    edges: list[GraphEdge] = [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "C", "target": "D", "weight": -2},
        {"source": "D", "target": "C", "weight": 1},
    ]

    steps = bellman_ford_steps(NODES, edges, "A", "B", True)

    assert steps[-2]["type"] == "path_found"
    assert steps[-1]["path"] == ["A", "B"]


def test_bellman_ford_rejects_a_run_past_the_step_limit() -> None:
    assert MAX_BELLMAN_FORD_STEPS == 2_500

    with pytest.raises(ValueError, match="Bellman-Ford step limit of 10 was exceeded"):
        bellman_ford_steps(
            NEGATIVE_WEIGHT_NODES, NEGATIVE_CYCLE_EDGES, "A", "E", True, max_steps=10
        )


def _floyd_warshall(
    nodes: list[str], edges: list[GraphEdge]
) -> dict[str, dict[str, float]]:
    distance = {
        source: {target: 0.0 if source == target else float("inf") for target in nodes}
        for source in nodes
    }
    for edge in edges:
        distance[edge["source"]][edge["target"]] = min(
            distance[edge["source"]][edge["target"]], edge["weight"]
        )
    for middle in nodes:
        for source in nodes:
            for target in nodes:
                through = distance[source][middle] + distance[middle][target]
                distance[source][target] = min(distance[source][target], through)
    return distance


def test_bellman_ford_agrees_with_floyd_warshall_on_random_graphs() -> None:
    generator = random.Random(7)
    cycles = 0
    for _ in range(300):
        nodes = [chr(ord("A") + index) for index in range(generator.randint(1, 6))]
        edges: list[GraphEdge] = [
            {
                "source": generator.choice(nodes),
                "target": generator.choice(nodes),
                "weight": generator.randint(-3, 8),
            }
            for _ in range(generator.randint(0, 10))
        ]
        start, target = generator.choice(nodes), generator.choice(nodes)

        steps = bellman_ford_steps(nodes, edges, start, target, True)

        reference = _floyd_warshall(nodes, edges)
        reachable = [node for node in nodes if reference[start][node] < float("inf")]
        if any(reference[node][node] < 0 for node in reachable):
            cycles += 1
            cycle = steps[-1]["cycle"]
            assert steps[-2]["type"] == "cycle_detected"
            assert cycle[0] == cycle[-1] and len(cycle) >= 2
            pairs = list(pairwise(cycle))
            lightest = [
                min(
                    edge["weight"]
                    for edge in edges
                    if (edge["source"], edge["target"]) == pair
                )
                for pair in pairs
            ]
            assert sum(lightest) < 0
        else:
            final = steps[-1]["distances"]
            assert final is not None
            assert final == {node: reference[start][node] for node in reachable}
            assert (steps[-2]["type"] == "path_found") == (target in reachable)
    # The sample covers both outcomes.
    assert 20 < cycles < 280
