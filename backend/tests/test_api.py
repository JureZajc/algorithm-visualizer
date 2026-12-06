import pytest
from starlette.testclient import TestClient

from app.main import app


client = TestClient(app)

SUPPORTED_ALGORITHMS = [
    "bubble_sort",
    "selection_sort",
    "insertion_sort",
    "merge_sort",
    "quick_sort",
    "heap_sort",
    "shell_sort",
    "cocktail_shaker_sort",
    "gnome_sort",
    "comb_sort",
    "counting_sort",
]

EXPECTED_ALGORITHM_IDS = {
    "sorting": SUPPORTED_ALGORITHMS,
    "searching": ["linear_search", "binary_search"],
    "graph": [
        "bfs",
        "dfs",
        "dijkstra",
        "a_star",
        "bellman_ford",
        "topological_sort",
        "kruskal",
        "prim",
    ],
    "dynamic_programming": [
        "fibonacci",
        "coin_change",
        "knapsack",
        "lcs",
        "edit_distance",
        "unique_paths",
    ],
    "backtracking": [
        "n_queens",
        "maze_solver",
        "permutations",
        "subsets",
        "sudoku_solver",
    ],
    "trees": [
        "bst_insert",
        "avl_insert",
        "bst_search",
        "inorder_traversal",
        "preorder_traversal",
        "postorder_traversal",
        "bst_delete",
        "avl_delete",
    ],
    "hash_tables": [
        "hash_insert_chaining",
        "hash_search_chaining",
        "hash_insert_linear_probing",
        "hash_search_linear_probing",
        "hash_delete_linear_probing",
    ],
}

GRAPH_REQUEST = {
    "nodes": ["A", "B", "C", "D"],
    "edges": [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "A", "target": "C", "weight": 4},
        {"source": "B", "target": "D", "weight": 2},
    ],
    "start": "A",
    "target": "D",
}


def test_root_module_reexports_canonical_app() -> None:
    from main import app as compatibility_app

    assert compatibility_app is app


def test_algorithms_endpoint() -> None:
    response = client.get("/algorithms")

    assert response.status_code == 200
    body = response.json()
    assert {
        category: [item["id"] for item in items] for category, items in body.items()
    } == EXPECTED_ALGORITHM_IDS

    required_fields = {
        "id",
        "label",
        "name",
        "category",
        "description",
        "time_complexity",
        "space_complexity",
        "notes",
        "pseudocode",
        "limits",
    }
    for category, items in body.items():
        for item in items:
            assert set(item) == required_fields
            assert item["category"] == category
            assert item["label"] == item["name"]
            assert set(item["time_complexity"]) == {"best", "average", "worst"}
            assert item["description"]
            assert item["space_complexity"]
            assert item["notes"]
            assert item["pseudocode"]


@pytest.mark.parametrize("algorithm", SUPPORTED_ALGORITHMS)
def test_sorting_steps_endpoint(algorithm: str) -> None:
    numbers = [5, 3, 8, 1]

    response = client.post(
        "/sorting/steps",
        json={"numbers": numbers, "algorithm": algorithm},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == algorithm
    assert body["initial"] == numbers
    assert body["steps"]
    assert body["steps"][-1]["type"] == "done"
    assert body["steps"][-1]["array"] == sorted(numbers)
    assert body["step_count"] == len(body["steps"])


def test_sorting_steps_endpoint_rejects_unsupported_algorithm() -> None:
    response = client.post(
        "/sorting/steps",
        json={"numbers": [3, 2, 1], "algorithm": "radix_sort"},
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("algorithm", "numbers", "target", "outcome"),
    [
        ("linear_search", [4, 2, 7, 2], 7, "found"),
        ("linear_search", [4, 2, 7, 2], 9, "not_found"),
        ("binary_search", [2, 4, 7, 9], 7, "found"),
        ("binary_search", [2, 4, 7, 9], 3, "not_found"),
    ],
)
def test_searching_steps_endpoint(
    algorithm: str,
    numbers: list[int],
    target: int,
    outcome: str,
) -> None:
    response = client.post(
        "/searching/steps",
        json={"numbers": numbers, "algorithm": algorithm, "target": target},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == algorithm
    assert body["target"] == target
    assert body["initial"] == numbers
    assert body["steps"]
    assert outcome in {step["type"] for step in body["steps"]}
    assert body["steps"][-1]["type"] == "done"
    assert body["step_count"] == len(body["steps"])


def test_searching_steps_endpoint_rejects_unsupported_algorithm() -> None:
    response = client.post(
        "/searching/steps",
        json={"numbers": [1, 2, 3], "algorithm": "jump_search", "target": 2},
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("payload", "expected_result"),
    [
        (
            {
                "algorithm": "bst_insert",
                "values": [8, 3, 10, 1, 6, 14, 4, 7, 13],
            },
            {"inorder": [1, 3, 4, 6, 7, 8, 10, 13, 14]},
        ),
        (
            {
                "algorithm": "avl_insert",
                "values": [8, 3, 10, 1, 6, 14, 4, 7, 13],
            },
            {"inorder": [1, 3, 4, 6, 7, 8, 10, 13, 14], "balanced": True},
        ),
        (
            {
                "algorithm": "bst_search",
                "values": [8, 3, 10, 1, 6, 14, 4, 7, 13],
                "target": 7,
            },
            {"found": True, "target": 7, "path": [8, 3, 6, 7]},
        ),
        (
            {
                "algorithm": "inorder_traversal",
                "values": [8, 3, 10, 1, 6, 14, 4, 7, 13],
            },
            {"order": [1, 3, 4, 6, 7, 8, 10, 13, 14]},
        ),
        (
            {
                "algorithm": "preorder_traversal",
                "values": [8, 3, 10, 1, 6, 14, 4, 7, 13],
            },
            {"order": [8, 3, 1, 6, 4, 7, 10, 14, 13]},
        ),
        (
            {
                "algorithm": "postorder_traversal",
                "values": [8, 3, 10, 1, 6, 14, 4, 7, 13],
            },
            {"order": [1, 4, 7, 6, 3, 13, 14, 10, 8]},
        ),
        (
            {
                "algorithm": "bst_delete",
                "values": [8, 3, 10, 1, 6, 14, 4, 7, 13],
                "deletions": [13, 10, 3, 9],
            },
            {"inorder": [1, 4, 6, 7, 8, 14], "deleted": [13, 10, 3], "missing": [9]},
        ),
        (
            {
                "algorithm": "avl_delete",
                "values": [8, 3, 10, 1, 6, 14, 4, 7, 13],
                "deletions": [13, 10, 3, 9],
            },
            {"height": 3, "balanced": True, "deleted": [13, 10, 3], "missing": [9]},
        ),
    ],
)
def test_tree_steps_endpoint(
    payload: dict[str, object],
    expected_result: dict[str, object],
) -> None:
    response = client.post("/trees/steps", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == payload["algorithm"]
    assert body["input"]["values"] == payload["values"]
    assert body["steps"]
    assert body["steps"][-1]["type"] == "done"
    assert expected_result.items() <= body["steps"][-1]["result"].items()
    assert body["step_count"] == len(body["steps"])


def test_tree_steps_endpoint_returns_not_found_for_missing_target() -> None:
    response = client.post(
        "/trees/steps",
        json={
            "algorithm": "bst_search",
            "values": [8, 3, 10, 1, 6],
            "target": 5,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert "not_found" in {step["type"] for step in body["steps"]}
    assert body["steps"][-1]["result"] == {
        "found": False,
        "target": 5,
        "path": [8, 3, 6],
    }


def test_tree_steps_endpoint_rejects_duplicate_values() -> None:
    response = client.post(
        "/trees/steps",
        json={"algorithm": "bst_insert", "values": [8, 3, 8]},
    )

    assert response.status_code == 422


def test_tree_steps_endpoint_requires_search_target() -> None:
    response = client.post(
        "/trees/steps",
        json={"algorithm": "bst_search", "values": [8, 3, 10]},
    )

    assert response.status_code == 422


@pytest.mark.parametrize("algorithm", ["bst_delete", "avl_delete"])
def test_tree_steps_endpoint_requires_values_to_delete(algorithm: str) -> None:
    response = client.post(
        "/trees/steps",
        json={"algorithm": algorithm, "values": [8, 3, 10]},
    )

    assert response.status_code == 422
    assert "Tree delete requires values to delete." in response.text


def test_tree_steps_endpoint_passes_deletions_only_to_delete() -> None:
    payload = {"values": [8, 3, 10], "target": 3, "deletions": [3, 3]}

    delete = client.post("/trees/steps", json={**payload, "algorithm": "bst_delete"})
    search = client.post("/trees/steps", json={**payload, "algorithm": "bst_search"})

    # A repeated key is deleted once and then reported missing.
    assert delete.json()["input"] == {"values": [8, 3, 10], "deletions": [3, 3]}
    assert delete.json()["steps"][-1]["result"]["missing"] == [3]
    assert search.json()["input"] == {"values": [8, 3, 10], "target": 3}


@pytest.mark.parametrize(
    "deletions",
    [[], [1] * 32, [1.5], ["one"]],
    ids=["empty", "too-many", "fraction", "text"],
)
def test_tree_steps_endpoint_bounds_deletions(deletions: list[object]) -> None:
    response = client.post(
        "/trees/steps",
        json={"algorithm": "bst_delete", "values": [8, 3, 10], "deletions": deletions},
    )

    assert response.status_code == 422


def test_tree_steps_endpoint_rejects_unsupported_algorithm() -> None:
    response = client.post(
        "/trees/steps",
        json={"algorithm": "red_black_insert", "values": [8, 3, 10]},
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("payload", "expected_result"),
    [
        (
            {
                "algorithm": "hash_insert_chaining",
                "values": [12, 22, 32, 5],
                "table_size": 10,
            },
            {"strategy": "separate_chaining", "table_size": 10},
        ),
        (
            {
                "algorithm": "hash_search_chaining",
                "values": [12, 22, 32, 5],
                "table_size": 10,
                "target": 32,
            },
            {"found": True, "target": 32, "bucket": 2},
        ),
        (
            {
                "algorithm": "hash_insert_linear_probing",
                "values": [12, 22, 32, 5],
                "table_size": 10,
            },
            {"strategy": "linear_probing", "table_size": 10},
        ),
        (
            {
                "algorithm": "hash_search_linear_probing",
                "values": [12, 22, 32, 5],
                "table_size": 10,
                "target": 32,
            },
            {"found": True, "target": 32, "bucket": 4},
        ),
        (
            {
                "algorithm": "hash_delete_linear_probing",
                "values": [12, 22, 32, 5],
                "table_size": 10,
                "deletions": [22, 32, 42],
            },
            {"deleted": [22, 32], "missing": [42]},
        ),
    ],
)
def test_hash_table_steps_endpoint(
    payload: dict[str, object],
    expected_result: dict[str, object],
) -> None:
    response = client.post("/hash-tables/steps", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == payload["algorithm"]
    assert body["input"]["values"] == payload["values"]
    assert body["input"]["table_size"] == payload["table_size"]
    assert body["steps"]
    assert body["steps"][-1]["type"] == "done"
    assert expected_result.items() <= body["steps"][-1]["result"].items()
    assert body["step_count"] == len(body["steps"])

    required_step_fields = {
        "type",
        "table",
        "key",
        "hash_index",
        "active_bucket",
        "active_item",
        "visited_buckets",
        "result",
        "description",
        "pseudocode_line",
    }
    assert set(body["steps"][0]) == required_step_fields


def test_hash_table_steps_endpoint_returns_not_found_for_missing_target() -> None:
    response = client.post(
        "/hash-tables/steps",
        json={
            "algorithm": "hash_search_linear_probing",
            "values": [12, 22, 32, 5],
            "table_size": 10,
            "target": 42,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert "not_found" in {step["type"] for step in body["steps"]}
    assert body["steps"][-1]["result"] == {
        "found": False,
        "target": 42,
        "bucket": 6,
        "visited_buckets": [2, 3, 4, 5, 6],
    }


def test_hash_table_steps_endpoint_requires_search_target() -> None:
    response = client.post(
        "/hash-tables/steps",
        json={
            "algorithm": "hash_search_chaining",
            "values": [12, 22, 32],
            "table_size": 10,
        },
    )

    assert response.status_code == 422


def test_hash_table_steps_endpoint_requires_keys_to_delete() -> None:
    response = client.post(
        "/hash-tables/steps",
        json={
            "algorithm": "hash_delete_linear_probing",
            "values": [12, 22, 32],
            "table_size": 10,
        },
    )

    assert response.status_code == 422
    assert "Hash table delete requires keys to delete." in response.text


def test_hash_table_steps_endpoint_passes_deletions_only_to_delete() -> None:
    payload = {
        "values": [12, 22, 32],
        "table_size": 10,
        "target": 22,
        "deletions": [22],
    }

    delete = client.post(
        "/hash-tables/steps",
        json={**payload, "algorithm": "hash_delete_linear_probing"},
    )
    search = client.post(
        "/hash-tables/steps",
        json={**payload, "algorithm": "hash_search_linear_probing"},
    )

    assert delete.json()["input"] == {
        "values": [12, 22, 32],
        "table_size": 10,
        "deletions": [22],
    }
    assert search.json()["input"] == {
        "values": [12, 22, 32],
        "table_size": 10,
        "target": 22,
    }


@pytest.mark.parametrize(
    "deletions",
    [[], [12] * 32, [""], ["k" * 33]],
    ids=["empty", "too-many", "blank-key", "long-key"],
)
def test_hash_table_steps_endpoint_bounds_deletions(deletions: list[object]) -> None:
    response = client.post(
        "/hash-tables/steps",
        json={
            "algorithm": "hash_delete_linear_probing",
            "values": [12, 22, 32],
            "table_size": 10,
            "deletions": deletions,
        },
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    "algorithm",
    ["hash_insert_linear_probing", "hash_delete_linear_probing"],
)
def test_hash_table_steps_endpoint_rejects_overfull_linear_table(
    algorithm: str,
) -> None:
    response = client.post(
        "/hash-tables/steps",
        json={
            "algorithm": algorithm,
            "values": [1, 2, 3],
            "table_size": 2,
            "deletions": [1],
        },
    )

    assert response.status_code == 422


def test_hash_table_steps_endpoint_rejects_unsupported_algorithm() -> None:
    response = client.post(
        "/hash-tables/steps",
        json={"algorithm": "hash_delete", "values": [12], "table_size": 10},
    )

    assert response.status_code == 422


def test_binary_search_endpoint_rejects_unsorted_input() -> None:
    response = client.post(
        "/searching/steps",
        json={
            "numbers": [3, 1, 2],
            "algorithm": "binary_search",
            "target": 2,
        },
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "Binary search requires numbers sorted in ascending order."
    }


@pytest.mark.parametrize("algorithm", ["bfs", "dfs", "dijkstra", "bellman_ford"])
def test_graph_steps_endpoint(algorithm: str) -> None:
    request = {**GRAPH_REQUEST, "algorithm": algorithm}

    response = client.post("/graph/steps", json=request)

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == algorithm
    assert body["nodes"] == request["nodes"]
    assert body["edges"] == request["edges"]
    assert body["start"] == request["start"]
    assert body["target"] == request["target"]
    assert body["directed"] is False
    assert body["steps"][-2]["type"] == "path_found"
    assert body["steps"][-1]["type"] == "done"
    assert body["step_count"] == len(body["steps"])


def test_graph_steps_endpoint_supports_default_edge_weight() -> None:
    response = client.post(
        "/graph/steps",
        json={
            "nodes": ["A", "B"],
            "edges": [{"source": "A", "target": "B"}],
            "start": "A",
            "target": "B",
            "algorithm": "bfs",
        },
    )

    assert response.status_code == 200
    assert response.json()["edges"] == [{"source": "A", "target": "B", "weight": 1}]


def test_graph_steps_endpoint_rejects_unsupported_algorithm() -> None:
    response = client.post(
        "/graph/steps",
        json={**GRAPH_REQUEST, "algorithm": "floyd_warshall"},
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("payload", "expected_result"),
    [
        ({"algorithm": "fibonacci", "n": 8}, 21),
        (
            {"algorithm": "coin_change", "coins": [1, 3, 4], "amount": 6},
            2,
        ),
        (
            {
                "algorithm": "knapsack",
                "weights": [2, 3, 4, 5],
                "values": [3, 4, 5, 6],
                "capacity": 5,
            },
            7,
        ),
        ({"algorithm": "lcs", "text_a": "ABCDEF", "text_b": "ACE"}, "ACE"),
        (
            {
                "algorithm": "edit_distance",
                "text_a": "kitten",
                "text_b": "sitting",
            },
            3,
        ),
        ({"algorithm": "unique_paths", "rows": 3, "cols": 7}, 28),
    ],
)
def test_dynamic_programming_steps_endpoint(
    payload: dict[str, object],
    expected_result: int | str,
) -> None:
    response = client.post("/dynamic-programming/steps", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == payload["algorithm"]
    assert body["input"]
    assert body["steps"]
    assert body["steps"][-1]["type"] == "done"
    assert body["steps"][-1]["result"] == expected_result
    assert body["step_count"] == len(body["steps"])

    required_step_fields = {
        "type",
        "table",
        "active_cell",
        "related_cells",
        "description",
        "pseudocode_line",
        "result",
    }
    assert set(body["steps"][0]) == required_step_fields


def test_dynamic_programming_steps_endpoint_uses_defaults() -> None:
    response = client.post(
        "/dynamic-programming/steps",
        json={"algorithm": "fibonacci"},
    )

    assert response.status_code == 200
    assert response.json()["input"] == {"n": 8}


def test_dynamic_programming_steps_endpoint_rejects_unsupported_algorithm() -> None:
    response = client.post(
        "/dynamic-programming/steps",
        json={"algorithm": "matrix_chain"},
    )

    assert response.status_code == 422


def test_dynamic_programming_steps_endpoint_rejects_invalid_input() -> None:
    response = client.post(
        "/dynamic-programming/steps",
        json={"algorithm": "fibonacci", "n": 41},
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("payload", "expected_result"),
    [
        (
            {"algorithm": "n_queens", "size": 4},
            {"solved": True, "size": 4, "solution": [[0, 1], [1, 3], [2, 0], [3, 2]]},
        ),
        (
            {"algorithm": "maze_solver", "rows": 5, "cols": 6, "preset": "classic"},
            {
                "solved": True,
                "rows": 5,
                "cols": 6,
                "preset": "classic",
                # Down through the wall rows' gaps at columns 2 and 5.
                "path": [
                    [0, 0],
                    [0, 1],
                    [0, 2],
                    [1, 2],
                    [2, 2],
                    [2, 3],
                    [2, 4],
                    [2, 5],
                    [3, 5],
                    [4, 5],
                ],
            },
        ),
        (
            {"algorithm": "permutations", "values": ["A", "B", "C"]},
            {
                "values": ["A", "B", "C"],
                "permutations": [
                    ["A", "B", "C"],
                    ["A", "C", "B"],
                    ["B", "A", "C"],
                    ["B", "C", "A"],
                    ["C", "A", "B"],
                    ["C", "B", "A"],
                ],
                "count": 6,
            },
        ),
        (
            {"algorithm": "subsets", "values": ["A", "B", "C"]},
            {
                "values": ["A", "B", "C"],
                "subsets": [
                    ["A", "B", "C"],
                    ["A", "B"],
                    ["A", "C"],
                    ["A"],
                    ["B", "C"],
                    ["B"],
                    ["C"],
                    [],
                ],
                "count": 8,
            },
        ),
    ],
)
def test_backtracking_steps_endpoint(
    payload: dict[str, object],
    expected_result: dict[str, object],
) -> None:
    response = client.post("/backtracking/steps", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == payload["algorithm"]
    assert body["input"]
    assert body["steps"]
    assert body["steps"][-1]["type"] == "done"
    assert body["steps"][-1]["result"] == expected_result
    assert body["step_count"] == len(body["steps"])

    required_step_fields = {
        "type",
        "grid",
        "active_cell",
        "related_cells",
        "description",
        "pseudocode_line",
        "result",
    }
    assert set(body["steps"][0]) == required_step_fields


def test_backtracking_steps_endpoint_uses_defaults() -> None:
    response = client.post(
        "/backtracking/steps",
        json={"algorithm": "n_queens"},
    )

    assert response.status_code == 200
    assert response.json()["input"] == {"size": 4}


def test_backtracking_steps_endpoint_rejects_unsupported_algorithm() -> None:
    response = client.post(
        "/backtracking/steps",
        json={"algorithm": "sudoku"},
    )

    assert response.status_code == 422


def test_backtracking_steps_endpoint_rejects_invalid_input() -> None:
    response = client.post(
        "/backtracking/steps",
        json={"algorithm": "maze_solver", "rows": 16, "cols": 7},
    )

    assert response.status_code == 422


def test_backtracking_steps_endpoint_supports_custom_maze() -> None:
    response = client.post(
        "/backtracking/steps",
        json={
            "algorithm": "maze_solver",
            "rows": 3,
            "cols": 4,
            "preset": "classic",
            "grid": [
                ["empty", "wall", "empty", "empty"],
                ["start", "empty", "empty", "wall"],
                ["wall", "empty", "end", "empty"],
            ],
            "start": [1, 0],
            "end": [2, 2],
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["steps"][-1]["result"]["path"] == [
        [1, 0],
        [1, 1],
        [1, 2],
        [2, 2],
    ]


def test_backtracking_steps_endpoint_supports_sudoku_solver() -> None:
    response = client.post(
        "/backtracking/steps",
        json={
            "algorithm": "sudoku_solver",
            "board": [
                ["5", "3", "4", "6", "7", "8", "9", ".", "."],
                ["6", "7", "2", "1", "9", "5", "3", "4", "8"],
                ["1", "9", "8", "3", "4", "2", "5", "6", "7"],
                ["8", "5", "9", "7", "6", "1", "4", "2", "3"],
                ["4", "2", "6", "8", "5", "3", "7", "9", "1"],
                ["7", "1", "3", "9", "2", "4", "8", "5", "6"],
                ["9", "6", "1", "5", "3", "7", "2", "8", "4"],
                ["2", "8", "7", "4", "1", "9", "6", "3", "5"],
                ["3", "4", "5", "2", "8", "6", "1", "7", "9"],
            ],
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == "sudoku_solver"
    assert body["steps"]
    assert body["steps"][-1]["type"] == "done"
    assert body["steps"][-1]["result"]["solved"] is True
    assert body["steps"][-1]["result"]["solution"][0] == [
        "5",
        "3",
        "4",
        "6",
        "7",
        "8",
        "9",
        "1",
        "2",
    ]
    assert body["step_count"] == len(body["steps"])
    assert body["initial_board"][0] == ["5", "3", "4", "6", "7", "8", "9", ".", "."]
    assert len(body["fixed_cells"]) == 79
    assert [0, 0] in body["fixed_cells"]
    assert [0, 7] not in body["fixed_cells"]
    for step in body["steps"]:
        assert set(step["result"]) == {"solved", "solution", "tried_value", "conflicts"}


def test_backtracking_steps_endpoint_sends_sudoku_run_data_once() -> None:
    response = client.post(
        "/backtracking/steps",
        json={
            "algorithm": "sudoku_solver",
            "board": [[0] * 9, *([["."] * 9] * 8)],
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["initial_board"] == [["."] * 9 for _ in range(9)]
    assert body["fixed_cells"] == []
    assert body["steps"][0]["grid"] == body["initial_board"]


def test_backtracking_steps_endpoint_solves_default_sudoku_quickly() -> None:
    response = client.post("/backtracking/steps", json={"algorithm": "sudoku_solver"})

    assert response.status_code == 200
    body = response.json()
    assert body["step_count"] < 2_000
    assert body["steps"][-1]["result"]["solved"] is True
    assert body["steps"][0]["grid"] == body["initial_board"]
    assert body["input"]["board"] == body["initial_board"]


@pytest.mark.parametrize(
    "payload",
    [
        {"algorithm": "n_queens", "size": 4},
        {"algorithm": "maze_solver", "rows": 5, "cols": 6},
        {"algorithm": "permutations", "values": ["A", "B"]},
        {"algorithm": "subsets", "values": ["A", "B"]},
    ],
)
def test_backtracking_steps_endpoint_omits_sudoku_run_data_for_other_algorithms(
    payload: dict[str, object],
) -> None:
    response = client.post("/backtracking/steps", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["initial_board"] is None
    assert body["fixed_cells"] is None


@pytest.mark.parametrize("algorithm", ["permutations", "subsets"])
def test_backtracking_list_steps_send_each_result_once(algorithm: str) -> None:
    response = client.post(
        "/backtracking/steps",
        json={"algorithm": algorithm, "values": ["A", "B", "C"]},
    )

    assert response.status_code == 200
    steps = response.json()["steps"]
    added = [
        step["result"]["generated_item"]
        for step in steps
        if step["type"] == "solution_found"
    ]
    assert all("generated" not in step["result"] for step in steps)
    assert added == steps[-1]["result"][algorithm]


@pytest.mark.parametrize(
    "payload",
    [
        {"algorithm": "sudoku_solver", "board": [["."] * 9 for _ in range(8)]},
        {
            "algorithm": "sudoku_solver",
            "board": [["X", *["."] * 8], *(["."] * 9 for _ in range(8))],
        },
    ],
)
def test_backtracking_steps_endpoint_rejects_invalid_sudoku(
    payload: dict[str, object],
) -> None:
    response = client.post("/backtracking/steps", json=payload)

    assert response.status_code == 422


def test_backtracking_steps_endpoint_rejects_overlapping_custom_maze_points() -> None:
    response = client.post(
        "/backtracking/steps",
        json={
            "algorithm": "maze_solver",
            "rows": 3,
            "cols": 3,
            "start": [1, 1],
            "end": [1, 1],
        },
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"algorithm": "permutations", "values": []},
        {"algorithm": "permutations", "values": ["A", ""]},
        {"algorithm": "permutations", "values": ["A", "B" * 13]},
        {"algorithm": "permutations", "values": ["1", "2", "3", "4", "5", "6", "7"]},
        {
            "algorithm": "subsets",
            "values": ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"],
        },
    ],
)
def test_backtracking_steps_endpoint_rejects_invalid_list_values(
    payload: dict[str, object],
) -> None:
    response = client.post("/backtracking/steps", json=payload)

    assert response.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {**GRAPH_REQUEST, "nodes": ["A", "A", "C", "D"]},
        {**GRAPH_REQUEST, "start": "missing"},
        {**GRAPH_REQUEST, "target": "missing"},
        {
            **GRAPH_REQUEST,
            "edges": [{"source": "missing", "target": "A", "weight": 1}],
        },
        {
            **GRAPH_REQUEST,
            "edges": [{"source": "A", "target": "missing", "weight": 1}],
        },
        {
            **GRAPH_REQUEST,
            "edges": [{"source": "A", "target": "D", "weight": "NaN"}],
        },
        {
            **GRAPH_REQUEST,
            "edges": [{"source": "A", "target": "D", "weight": "Infinity"}],
        },
        {**GRAPH_REQUEST, "nodes": ["A", "B", "C", "D", ""]},
        {**GRAPH_REQUEST, "nodes": ["A", "B", "C", "D", "  "]},
    ],
)
def test_graph_steps_endpoint_rejects_invalid_graph(
    payload: dict[str, object],
) -> None:
    response = client.post(
        "/graph/steps",
        json={**payload, "algorithm": "bfs"},
    )

    assert response.status_code == 422


def test_dijkstra_endpoint_rejects_negative_weights() -> None:
    response = client.post(
        "/graph/steps",
        json={
            **GRAPH_REQUEST,
            "algorithm": "dijkstra",
            "edges": [{"source": "A", "target": "D", "weight": -1}],
        },
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "Dijkstra's algorithm requires non-negative weights."
    }


def test_bellman_ford_endpoint_accepts_negative_weights() -> None:
    response = client.post(
        "/graph/steps",
        json={
            **GRAPH_REQUEST,
            "algorithm": "bellman_ford",
            "edges": [
                {"source": "A", "target": "B", "weight": 4},
                {"source": "B", "target": "D", "weight": -3},
            ],
            "directed": True,
        },
    )

    assert response.status_code == 200
    steps = response.json()["steps"]
    assert steps[-1]["path"] == ["A", "B", "D"]
    assert steps[-1]["distances"]["D"] == 1
    assert all("pass_number" in step for step in steps)


def test_bellman_ford_endpoint_reports_a_step_limit_as_a_validation_error() -> None:
    nodes = [f"N{index}" for index in range(30)]
    # A negative cycle through every node runs all 29 passes and the check.
    edges = [
        {"source": source, "target": target, "weight": -1}
        for source, target in zip(nodes, nodes[1:] + nodes[:1], strict=True)
    ] * 4

    response = client.post(
        "/graph/steps",
        json={
            "nodes": nodes,
            "edges": edges,
            "start": "N0",
            "target": "N29",
            "algorithm": "bellman_ford",
            "directed": True,
        },
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "Bellman-Ford step limit of 2500 was exceeded. "
        "Try a graph with fewer nodes or edges."
    }


def test_a_star_steps_endpoint() -> None:
    response = client.post(
        "/graph/steps",
        json={
            **GRAPH_REQUEST,
            "algorithm": "a_star",
            "heuristics": {"A": 2, "B": 1, "C": 4, "D": 0},
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == "a_star"
    assert body["heuristics"] == {"A": 2, "B": 1, "C": 4, "D": 0}
    assert body["steps"][-2]["type"] == "path_found"
    assert body["steps"][-1]["type"] == "done"
    assert body["steps"][-1]["distances"]["D"] == 3


def test_a_star_endpoint_uses_zero_heuristic_when_omitted() -> None:
    response = client.post(
        "/graph/steps",
        json={**GRAPH_REQUEST, "algorithm": "a_star"},
    )

    assert response.status_code == 200
    assert response.json()["heuristics"] is None
    assert response.json()["steps"][-1]["distances"]["D"] == 3


def test_a_star_endpoint_rejects_negative_weights() -> None:
    response = client.post(
        "/graph/steps",
        json={
            **GRAPH_REQUEST,
            "algorithm": "a_star",
            "edges": [{"source": "A", "target": "D", "weight": -1}],
        },
    )

    assert response.status_code == 422
    assert response.json() == {"detail": "A* search requires non-negative weights."}


@pytest.mark.parametrize(
    "heuristics",
    [
        {"missing": 1},
        {"A": -1},
        {"A": "NaN"},
    ],
)
def test_graph_endpoint_rejects_invalid_heuristics(
    heuristics: dict[str, object],
) -> None:
    response = client.post(
        "/graph/steps",
        json={
            **GRAPH_REQUEST,
            "algorithm": "a_star",
            "heuristics": heuristics,
        },
    )

    assert response.status_code == 422


TOPOLOGICAL_REQUEST = {
    "nodes": ["A", "B", "C", "D"],
    "edges": [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "A", "target": "C", "weight": 1},
        {"source": "B", "target": "D", "weight": 1},
        {"source": "C", "target": "D", "weight": 1},
    ],
    "start": "A",
    "target": "D",
    "algorithm": "topological_sort",
    "directed": True,
}


def test_topological_sort_steps_endpoint() -> None:
    response = client.post("/graph/steps", json=TOPOLOGICAL_REQUEST)

    assert response.status_code == 200
    body = response.json()
    positions = {node: index for index, node in enumerate(body["steps"][-1]["result"])}
    assert all(
        positions[edge["source"]] < positions[edge["target"]]
        for edge in TOPOLOGICAL_REQUEST["edges"]
    )
    assert body["steps"][-1]["type"] == "done"


def test_topological_sort_endpoint_detects_cycle() -> None:
    response = client.post(
        "/graph/steps",
        json={
            **TOPOLOGICAL_REQUEST,
            "nodes": ["A", "B", "C"],
            "edges": [
                {"source": "A", "target": "B", "weight": 1},
                {"source": "B", "target": "C", "weight": 1},
                {"source": "C", "target": "A", "weight": 1},
            ],
            "target": "C",
        },
    )

    assert response.status_code == 200
    assert response.json()["steps"][-2]["type"] == "cycle_detected"
    assert response.json()["steps"][-1]["type"] == "done"


def test_topological_sort_endpoint_rejects_undirected_graph() -> None:
    response = client.post(
        "/graph/steps",
        json={**TOPOLOGICAL_REQUEST, "directed": False},
    )

    assert response.status_code == 422
    assert response.json() == {"detail": "Topological sort requires a directed graph."}


MST_REQUEST = {
    "nodes": ["A", "B", "C", "D"],
    "edges": [
        {"source": "A", "target": "B", "weight": 1},
        {"source": "A", "target": "C", "weight": 4},
        {"source": "B", "target": "C", "weight": 2},
        {"source": "B", "target": "D", "weight": 5},
        {"source": "C", "target": "D", "weight": 3},
    ],
    "start": "A",
    "target": "D",
}


@pytest.mark.parametrize("algorithm", ["kruskal", "prim"])
def test_mst_steps_endpoint(algorithm: str) -> None:
    response = client.post(
        "/graph/steps",
        json={**MST_REQUEST, "algorithm": algorithm, "directed": True},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["algorithm"] == algorithm
    assert body["steps"][-1]["type"] == "done"
    assert body["steps"][-1]["total_weight"] == 6
    assert len(body["steps"][-1]["mst_edges"]) == 3


@pytest.mark.parametrize(
    "payload",
    [
        {"size": 51},
        {"size": -1},
        {"size": 5, "min_value": -1_000_001},
        {"size": 5, "max_value": 1_000_001},
        {"size": 5, "min_value": 10, "max_value": 1},
    ],
)
def test_random_numbers_endpoint_rejects_out_of_bounds_input(
    payload: dict[str, object],
) -> None:
    response = client.post("/numbers/random", json=payload)

    assert response.status_code == 422


def test_random_numbers_endpoint_accepts_maximum_size() -> None:
    response = client.post("/numbers/random", json={"size": 50})

    assert response.status_code == 200
    assert len(response.json()["numbers"]) == 50


@pytest.mark.parametrize(
    "numbers",
    [
        list(range(51)),
        [0, 1_000_001],
        [-1_000_001, 0],
    ],
)
def test_sorting_steps_endpoint_rejects_out_of_bounds_numbers(
    numbers: list[int],
) -> None:
    response = client.post(
        "/sorting/steps",
        json={"numbers": numbers, "algorithm": "counting_sort"},
    )

    assert response.status_code == 422


def test_sorting_steps_endpoint_accepts_maximum_length() -> None:
    response = client.post(
        "/sorting/steps",
        json={"numbers": list(range(50, 0, -1)), "algorithm": "bubble_sort"},
    )

    assert response.status_code == 200


@pytest.mark.parametrize(
    "payload",
    [
        {"numbers": list(range(51)), "target": 3},
        {"numbers": [1, 2, 3], "target": 1_000_001},
    ],
)
def test_searching_steps_endpoint_rejects_out_of_bounds_input(
    payload: dict[str, object],
) -> None:
    response = client.post(
        "/searching/steps",
        json={**payload, "algorithm": "linear_search"},
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {
            "nodes": [str(index) for index in range(31)],
            "edges": [],
            "start": "0",
            "target": "1",
        },
        {
            "nodes": ["A", "B"],
            "edges": [{"source": "A", "target": "B"}] * 201,
            "start": "A",
            "target": "B",
        },
        {
            "nodes": ["A", "B" * 21],
            "edges": [],
            "start": "A",
            "target": "A",
        },
    ],
)
def test_graph_steps_endpoint_rejects_oversized_graph(
    payload: dict[str, object],
) -> None:
    response = client.post("/graph/steps", json={**payload, "algorithm": "bfs"})

    assert response.status_code == 422


def test_graph_steps_endpoint_accepts_maximum_graph_size() -> None:
    nodes = [str(index) for index in range(30)]
    edges = [
        {"source": source, "target": target}
        for index, source in enumerate(nodes)
        for target in nodes[index + 1 :]
    ][:200]

    response = client.post(
        "/graph/steps",
        json={
            "nodes": nodes,
            "edges": edges,
            "start": "0",
            "target": "29",
            "algorithm": "bfs",
        },
    )

    assert response.status_code == 200


def test_hash_table_steps_endpoint_rejects_oversized_string_key() -> None:
    response = client.post(
        "/hash-tables/steps",
        json={
            "algorithm": "hash_insert_chaining",
            "values": ["k" * 33],
            "table_size": 10,
        },
    )

    assert response.status_code == 422


def test_backtracking_steps_endpoint_limits_sudoku_search() -> None:
    # Row-major brute force needs millions of steps for this valid puzzle.
    response = client.post(
        "/backtracking/steps",
        json={
            "algorithm": "sudoku_solver",
            "board": [
                [0, 0, 0, 0, 0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0, 3, 0, 8, 5],
                [0, 0, 1, 0, 2, 0, 0, 0, 0],
                [0, 0, 0, 5, 0, 7, 0, 0, 0],
                [0, 0, 4, 0, 0, 0, 1, 0, 0],
                [0, 9, 0, 0, 0, 0, 0, 0, 0],
                [5, 0, 0, 0, 0, 0, 0, 7, 3],
                [0, 0, 2, 0, 1, 0, 0, 0, 0],
                [0, 0, 0, 0, 4, 0, 0, 0, 9],
            ],
        },
    )

    assert response.status_code == 422
    assert "step limit" in response.json()["detail"]


def test_backtracking_steps_endpoint_rejects_former_classic_sudoku_preset() -> None:
    # Brute force needs 79,464 steps for this puzzle, above the 10,000 limit.
    response = client.post(
        "/backtracking/steps",
        json={
            "algorithm": "sudoku_solver",
            "board": [
                ["5", "3", ".", ".", "7", ".", ".", ".", "."],
                ["6", ".", ".", "1", "9", "5", ".", ".", "."],
                [".", "9", "8", ".", ".", ".", ".", "6", "."],
                ["8", ".", ".", ".", "6", ".", ".", ".", "3"],
                ["4", ".", ".", "8", ".", "3", ".", ".", "1"],
                ["7", ".", ".", ".", "2", ".", ".", ".", "6"],
                [".", "6", ".", ".", ".", ".", "2", "8", "."],
                [".", ".", ".", "4", "1", "9", ".", ".", "5"],
                [".", ".", ".", ".", "8", ".", ".", "7", "9"],
            ],
        },
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Sudoku step limit of 10000 was exceeded."


def test_random_numbers_endpoint_accepts_equal_bounds() -> None:
    response = client.post(
        "/numbers/random",
        json={"size": 3, "min_value": 7, "max_value": 7},
    )

    assert response.status_code == 200
    assert response.json()["numbers"] == [7, 7, 7]
