import random
from copy import deepcopy

import pytest

from app.algorithms.metadata import ALGORITHM_METADATA
from app.algorithms.trees import (
    avl_delete_steps,
    avl_insert_steps,
    bst_delete_steps,
    bst_insert_steps,
    bst_search_steps,
    inorder_traversal_steps,
    postorder_traversal_steps,
    preorder_traversal_steps,
)
from app.algorithms.trees.types import TreeNode, TreeStep


VALUES = [8, 3, 10, 1, 6, 14, 4, 7, 13]
EXPECTED_TREE: TreeNode = {
    "value": 8,
    "left": {
        "value": 3,
        "left": {"value": 1, "left": None, "right": None},
        "right": {
            "value": 6,
            "left": {"value": 4, "left": None, "right": None},
            "right": {"value": 7, "left": None, "right": None},
        },
    },
    "right": {
        "value": 10,
        "left": None,
        "right": {
            "value": 14,
            "left": {"value": 13, "left": None, "right": None},
            "right": None,
        },
    },
}
STEP_KEYS = {
    "type",
    "tree",
    "current_node",
    "target",
    "visited",
    "path",
    "result",
    "description",
    "pseudocode_line",
}
OPTIONAL_STEP_KEYS = {
    "imbalanced_node",
    "rotation_type",
    "rotation_nodes",
    "deleting_node",
}
# Deleting 13 removes a leaf, 10 a node with one child, and 3 a node with two
# children. 9 is not in the tree.
DELETIONS = [13, 10, 3, 9]
PSEUDOCODE_LENGTHS = {item.id: len(item.pseudocode) for item in ALGORITHM_METADATA}


@pytest.mark.parametrize(
    ("algorithm_id", "steps"),
    [
        ("bst_insert", bst_insert_steps(VALUES)),
        ("avl_insert", avl_insert_steps(VALUES)),
        ("bst_search", bst_search_steps(VALUES, 7)),
        ("inorder_traversal", inorder_traversal_steps(VALUES)),
        ("preorder_traversal", preorder_traversal_steps(VALUES)),
        ("postorder_traversal", postorder_traversal_steps(VALUES)),
        ("bst_delete", bst_delete_steps(VALUES, DELETIONS)),
        ("avl_delete", avl_delete_steps(VALUES, DELETIONS)),
    ],
)
def test_tree_algorithm_contract(
    algorithm_id: str,
    steps: list[TreeStep],
) -> None:
    assert steps
    assert steps[-1]["type"] == "done"

    for step in steps:
        assert set(step) >= STEP_KEYS
        assert set(step) - STEP_KEYS <= OPTIONAL_STEP_KEYS
        assert isinstance(step["visited"], list)
        assert isinstance(step["path"], list)
        assert step["description"]
        assert step["pseudocode_line"] is not None
        assert 1 <= step["pseudocode_line"] <= PSEUDOCODE_LENGTHS[algorithm_id]


def test_bst_insert_creates_expected_tree_and_inorder_result() -> None:
    values = VALUES.copy()
    original = values.copy()

    steps = bst_insert_steps(values)

    assert values == original
    assert steps[-1]["tree"] == EXPECTED_TREE
    assert steps[-1]["result"] == {
        "root": EXPECTED_TREE,
        "values": VALUES,
        "inorder": sorted(VALUES),
    }


def test_avl_insert_simple_case_does_not_rotate() -> None:
    steps = avl_insert_steps([20, 10, 30])
    final_tree = steps[-1]["tree"]

    assert "rotate" not in {step["type"] for step in steps}
    assert final_tree is not None
    assert final_tree["value"] == 20
    assert final_tree["height"] == 2
    assert final_tree["balance_factor"] == 0
    assert steps[-1]["result"] == {
        "root": final_tree,
        "values": [20, 10, 30],
        "inorder": [10, 20, 30],
        "height": 2,
        "balanced": True,
    }


@pytest.mark.parametrize(
    ("values", "rotation_type"),
    [
        ([10, 20, 30], "left"),
        ([30, 20, 10], "right"),
        ([30, 10, 20], "left_right"),
        ([10, 30, 20], "right_left"),
    ],
)
def test_avl_insert_visualizes_rotation_cases(
    values: list[int],
    rotation_type: str,
) -> None:
    steps = avl_insert_steps(values)
    rotate_steps = [step for step in steps if step["type"] == "rotate"]
    imbalance_steps = [step for step in steps if step["type"] == "imbalance"]
    final_tree = steps[-1]["tree"]

    assert imbalance_steps
    assert imbalance_steps[-1]["rotation_type"] == rotation_type
    assert [step["rotation_type"] for step in rotate_steps] == (
        [rotation_type, rotation_type]
        if rotation_type in {"left_right", "right_left"}
        else [rotation_type]
    )
    assert all(set(step["rotation_nodes"]) == {10, 20, 30} for step in rotate_steps)
    assert final_tree is not None
    assert final_tree["value"] == 20
    assert final_tree["left"] is not None
    assert final_tree["left"]["value"] == 10
    assert final_tree["right"] is not None
    assert final_tree["right"]["value"] == 30
    assert final_tree["height"] == 2
    assert final_tree["balance_factor"] == 0
    assert steps[-1]["result"]["balanced"] is True


def test_avl_insert_final_tree_remains_balanced() -> None:
    steps = avl_insert_steps(VALUES)
    final_tree = steps[-1]["tree"]

    assert final_tree is not None
    assert _assert_avl_balanced(final_tree) == final_tree["height"]
    assert steps[-1]["result"]["inorder"] == sorted(VALUES)
    assert steps[-1]["result"]["balanced"] is True


def test_avl_step_states_are_independent_height_snapshots() -> None:
    steps = avl_insert_steps([10, 20, 30])
    first_tree = deepcopy(steps[0]["tree"])

    assert first_tree == {
        "value": 10,
        "left": None,
        "right": None,
        "height": 1,
        "balance_factor": 0,
    }
    assert steps[0]["tree"] == first_tree
    assert steps[0]["tree"] != steps[-1]["tree"]


def test_bst_search_finds_existing_value() -> None:
    steps = bst_search_steps(VALUES, 7)

    assert steps[-2]["type"] == "found"
    assert steps[-2]["result"] == {
        "found": True,
        "target": 7,
        "path": [8, 3, 6, 7],
    }
    assert steps[-1]["result"] == steps[-2]["result"]


def test_bst_search_returns_not_found_for_missing_value() -> None:
    steps = bst_search_steps(VALUES, 5)

    assert steps[-2]["type"] == "not_found"
    assert steps[-2]["result"] == {
        "found": False,
        "target": 5,
        "path": [8, 3, 6, 4],
    }
    assert steps[-1]["result"] == steps[-2]["result"]


def test_inorder_traversal_returns_sorted_values() -> None:
    steps = inorder_traversal_steps(VALUES)

    assert steps[-1]["result"] == {"order": sorted(VALUES)}
    assert steps[-1]["visited"] == sorted(VALUES)


def test_preorder_traversal_returns_expected_order() -> None:
    steps = preorder_traversal_steps(VALUES)

    assert steps[-1]["result"] == {
        "order": [8, 3, 1, 6, 4, 7, 10, 14, 13],
    }


def test_postorder_traversal_returns_expected_order() -> None:
    steps = postorder_traversal_steps(VALUES)

    assert steps[-1]["result"] == {
        "order": [1, 4, 7, 6, 3, 13, 14, 10, 8],
    }


def test_tree_step_states_are_independent_copies() -> None:
    steps = bst_insert_steps(VALUES)
    first_tree = deepcopy(steps[0]["tree"])

    assert len({id(step["visited"]) for step in steps}) == len(steps)
    assert len({id(step["path"]) for step in steps}) == len(steps)
    assert steps[0]["tree"] == first_tree
    assert steps[0]["tree"] != steps[-1]["tree"]


def test_bst_delete_handles_each_case_in_turn() -> None:
    deletions = DELETIONS.copy()

    steps = bst_delete_steps(VALUES, deletions)

    assert deletions == DELETIONS
    assert _summary(steps) == [
        ("compare", 8, None),
        ("compare", 10, None),
        ("compare", 14, None),
        ("found", 13, 13),
        ("delete", None, None),
        ("compare", 8, None),
        ("found", 10, 10),
        ("delete", 14, None),
        ("compare", 8, None),
        ("found", 3, 3),
        ("successor", 6, 3),
        ("successor", 4, 3),
        ("delete", 4, None),
        ("compare", 8, None),
        ("compare", 14, None),
        ("not_found", None, None),
        ("done", None, None),
    ]
    assert [step["description"] for step in steps if step["type"] == "delete"] == [
        "Remove 13, the left child of 14.",
        "Replace 10 with its child 14.",
        "Replace 3 with its successor 4, and remove 4 from its old place.",
    ]
    assert steps[-2]["description"] == "14 has no left child, so 9 is not in the tree."
    final_tree: TreeNode = {
        "value": 8,
        "left": {
            "value": 4,
            "left": {"value": 1, "left": None, "right": None},
            "right": {
                "value": 6,
                "left": None,
                "right": {"value": 7, "left": None, "right": None},
            },
        },
        "right": {"value": 14, "left": None, "right": None},
    }
    assert steps[-1]["tree"] == final_tree
    assert steps[-1]["result"] == {
        "root": final_tree,
        "inorder": [1, 4, 6, 7, 8, 14],
        "deleted": [13, 10, 3],
        "missing": [9],
    }


def test_bst_delete_moves_the_successors_right_child_into_its_place() -> None:
    # The successor of 20 is 22, whose right child 24 takes its old place.
    steps = bst_delete_steps([20, 10, 30, 25, 22, 24], [20])

    successor_steps = [step for step in steps if step["type"] == "successor"]
    assert [step["current_node"] for step in successor_steps] == [30, 25, 22]
    assert successor_steps[-1]["path"] == [20, 30, 25, 22]
    delete = next(step for step in steps if step["type"] == "delete")
    assert delete["description"] == (
        "Replace 20 with its successor 22, and remove 22 from its old place. "
        "Its right child, 24, takes that place."
    )
    assert delete["current_node"] == 22
    assert steps[-1]["result"]["inorder"] == [10, 22, 24, 25, 30]


def test_bst_delete_can_empty_the_tree_and_then_misses_every_key() -> None:
    steps = bst_delete_steps([5, 9], [5, 9, 5])

    assert [step["description"] for step in steps] == [
        "Found 5. It has one child, 9, which moves up into its place.",
        "Replace 5 with its child 9, which becomes the root.",
        "Found 9. It has no children, so it can be removed.",
        "Remove 9, the only node, which leaves the tree empty.",
        "The tree is empty, so 5 is not in it.",
        "BST deletion is complete.",
    ]
    assert steps[3]["tree"] is None
    assert steps[-1]["result"] == {
        "root": None,
        "inorder": [],
        "deleted": [5, 9],
        "missing": [5],
    }


def test_avl_delete_rebalances_with_a_left_right_rotation() -> None:
    steps = avl_delete_steps(VALUES, DELETIONS)

    imbalance = next(step for step in steps if step["type"] == "imbalance")
    assert imbalance["description"] == (
        "Node 8 is imbalanced with balance factor 2; prepare a left-right rotation."
    )
    assert imbalance["target"] == 10
    assert imbalance["rotation_nodes"] == [8, 3, 6]
    assert [step["rotation_type"] for step in steps if step["type"] == "rotate"] == [
        "left_right",
        "left_right",
    ]
    final_tree = steps[-1]["tree"]
    assert final_tree is not None
    assert final_tree["value"] == 6
    assert _assert_avl_balanced(final_tree) == 3
    assert steps[-1]["result"] == {
        "root": final_tree,
        "inorder": [1, 4, 6, 7, 8, 14],
        "deleted": [13, 10, 3],
        "missing": [9],
        "height": 3,
        "balanced": True,
    }


def test_avl_delete_walks_to_the_root_updating_each_ancestor() -> None:
    steps = avl_delete_steps(VALUES, [13])

    # 13's successor 14 takes its place, so the walk starts there.
    assert [
        (step["current_node"], step["description"])
        for step in steps
        if step["type"] == "balance_check"
    ] == [
        (14, "Update node 14 to height 2 with balance factor 1."),
        (8, "Update node 8 to height 4 with balance factor 1."),
    ]


def test_avl_delete_uses_a_single_rotation_when_the_taller_child_is_balanced() -> None:
    # Deleting 30 leaves 20 left-heavy, and its left child 10 has balance 0.
    steps = avl_delete_steps([20, 10, 30, 5, 15], [30])

    imbalance = next(step for step in steps if step["type"] == "imbalance")
    assert imbalance["rotation_type"] == "right"
    assert imbalance["pseudocode_line"] == 6
    rotate = next(step for step in steps if step["type"] == "rotate")
    assert rotate["pseudocode_line"] == 8
    final_tree = steps[-1]["tree"]
    assert final_tree is not None
    assert final_tree["value"] == 10
    assert _assert_avl_balanced(final_tree) == 3


def test_avl_delete_can_rotate_at_more_than_one_ancestor() -> None:
    steps = avl_delete_steps([1, 2, 5, 10, 9, 3, 4, 11, 8, 7, 6, 12], [1])

    assert [
        (step["imbalanced_node"], step["rotation_type"])
        for step in steps
        if step["type"] == "imbalance"
    ] == [(2, "left"), (5, "left")]
    assert _assert_avl_balanced(steps[-1]["tree"]) == 4


def test_avl_delete_keeps_ancestor_heights_until_the_walk_reaches_them() -> None:
    steps = avl_delete_steps([1, 2, 5, 10, 9, 3, 4, 11, 8, 7, 6, 12], [1])

    first_rotation = next(step for step in steps if step["type"] == "rotate")
    root = first_rotation["tree"]
    assert root is not None
    # 5 is the root, and its next balance check updates it.
    assert root["value"] == 5
    assert (root["height"], root["balance_factor"]) == (5, -1)
    check = next(
        step
        for step in steps
        if step["type"] == "balance_check" and step["current_node"] == 5
    )
    assert check["description"] == "Update node 5 to height 5 with balance factor -2."


@pytest.mark.parametrize("seed", range(40))
def test_deletes_keep_valid_trees_on_random_input(seed: int) -> None:
    rng = random.Random(seed)
    values = rng.sample(range(-40, 40), rng.randint(1, 31))
    deletions = [rng.choice([*values, 99, -99]) for _ in range(rng.randint(1, 31))]
    remaining = set(values)
    deleted: list[int] = []
    missing: list[int] = []
    for key in deletions:
        if key in remaining:
            remaining.remove(key)
            deleted.append(key)
        else:
            missing.append(key)

    bst = bst_delete_steps(values, deletions)
    avl = avl_delete_steps(values, deletions)

    for steps in (bst, avl):
        assert steps[-1]["result"]["inorder"] == sorted(remaining)
        assert steps[-1]["result"]["deleted"] == deleted
        assert steps[-1]["result"]["missing"] == missing
        for step in steps:
            assert _inorder(step["tree"]) == sorted(_inorder(step["tree"]))
    assert avl[-1]["result"]["balanced"] is True
    # Between deletions, every AVL height and balance factor is current. A
    # deletion starts by comparing with the root.
    for step in avl:
        if step["type"] == "done" or (
            step["type"] == "compare" and len(step["path"]) == 1
        ):
            _assert_avl_balanced(step["tree"])


def _summary(steps: list[TreeStep]) -> list[tuple[str, int | None, int | None]]:
    return [
        (step["type"], step["current_node"], step.get("deleting_node"))
        for step in steps
    ]


def _inorder(node: TreeNode | None) -> list[int]:
    if node is None:
        return []
    return [*_inorder(node["left"]), node["value"], *_inorder(node["right"])]


def _assert_avl_balanced(node: TreeNode | None) -> int:
    if node is None:
        return 0
    left_height = _assert_avl_balanced(node["left"])
    right_height = _assert_avl_balanced(node["right"])
    expected_height = max(left_height, right_height) + 1
    expected_balance = left_height - right_height

    assert node["height"] == expected_height
    assert node["balance_factor"] == expected_balance
    assert abs(expected_balance) <= 1
    return expected_height
