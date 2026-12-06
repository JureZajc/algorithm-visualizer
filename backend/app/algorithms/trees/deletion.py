"""The search and removal that BST and AVL deletion share.

A node with no children is removed. A node with one child is replaced by that
child. A node with two children takes the value of its inorder successor, the
smallest value in its right subtree, and the successor's own node is removed
instead. The successor has no left child, so removing it is one of the first
two cases.
"""

from dataclasses import dataclass
from typing import Literal

from app.algorithms.trees.types import TreeNode, TreeStep, TreeValue, create_tree_step


ChildKey = Literal["left", "right"]


@dataclass(frozen=True)
class DeleteLines:
    """The pseudocode line each kind of delete step highlights."""

    compare: int
    not_found: int
    leaf: int
    one_child: int
    successor: int
    replace: int


@dataclass
class Deletion:
    root: TreeNode | None
    deleted: bool
    # The nodes from the root down to the parent of the node that left the
    # tree. Only their subtrees changed height, so AVL deletion rebalances them
    # from the bottom up.
    ancestors: list[TreeNode]


def delete_with_steps(
    root: TreeNode | None,
    key: TreeValue,
    steps: list[TreeStep],
    lines: DeleteLines,
) -> Deletion:
    """Delete key from the tree, appending a step for each comparison and change."""

    if root is None:
        steps.append(
            create_tree_step(
                "not_found",
                None,
                f"The tree is empty, so {key} is not in it.",
                target=key,
                pseudocode_line=lines.not_found,
            )
        )
        return Deletion(root, False, [])

    path_nodes: list[TreeNode] = []
    current: TreeNode | None = root
    while current is not None and current["value"] != key:
        path_nodes.append(current)
        side: ChildKey = "left" if key < current["value"] else "right"
        steps.append(
            create_tree_step(
                "compare",
                root,
                f"Compare {key} with {current['value']} and move {side}.",
                current_node=current["value"],
                target=key,
                path=_values(path_nodes),
                pseudocode_line=lines.compare,
            )
        )
        if current[side] is None:
            steps.append(
                create_tree_step(
                    "not_found",
                    root,
                    f"{current['value']} has no {side} child, so {key} is not in the tree.",
                    target=key,
                    path=_values(path_nodes),
                    pseudocode_line=lines.not_found,
                )
            )
            return Deletion(root, False, [])
        current = current[side]

    assert current is not None
    node = current
    parent = path_nodes[-1] if path_nodes else None
    path_nodes.append(node)
    left, right = node["left"], node["right"]

    if left is not None and right is not None:
        return _delete_with_successor(root, node, path_nodes, steps, lines)

    child = left if left is not None else right
    if child is None:
        found = f"Found {key}. It has no children, so it can be removed."
    else:
        found = f"Found {key}. It has one child, {child['value']}, which moves up into its place."
    line = lines.leaf if child is None else lines.one_child
    steps.append(
        create_tree_step(
            "found",
            root,
            found,
            current_node=key,
            target=key,
            path=_values(path_nodes),
            pseudocode_line=line,
            deleting_node=key,
        )
    )

    if parent is None:
        root = child
        if child is None:
            description = f"Remove {key}, the only node, which leaves the tree empty."
        else:
            description = f"Replace {key} with its child {child['value']}, which becomes the root."
    else:
        side = _side_of(parent, node)
        parent[side] = child
        if child is None:
            description = f"Remove {key}, the {side} child of {parent['value']}."
        else:
            description = f"Replace {key} with its child {child['value']}."
    ancestors = path_nodes[:-1]
    steps.append(
        create_tree_step(
            "delete",
            root,
            description,
            current_node=child["value"] if child is not None else None,
            target=key,
            path=_values(ancestors) + ([child["value"]] if child is not None else []),
            pseudocode_line=line,
        )
    )
    return Deletion(root, True, ancestors)


def _delete_with_successor(
    root: TreeNode,
    node: TreeNode,
    path_nodes: list[TreeNode],
    steps: list[TreeStep],
    lines: DeleteLines,
) -> Deletion:
    key = node["value"]
    steps.append(
        create_tree_step(
            "found",
            root,
            (
                f"Found {key}. It has two children, so its successor, the smallest "
                "value in its right subtree, takes its place."
            ),
            current_node=key,
            target=key,
            path=_values(path_nodes),
            pseudocode_line=lines.successor,
            deleting_node=key,
        )
    )

    successor = node["right"]
    assert successor is not None
    successor_parent = node
    chain = [successor]
    while True:
        if len(chain) == 1:
            moved = f"Move to {successor['value']}, the right child of {key}."
        else:
            moved = f"Move left to {successor['value']}."
        if successor["left"] is None:
            moved += f" It has no left child, so {successor['value']} is the successor of {key}."
        steps.append(
            create_tree_step(
                "successor",
                root,
                moved,
                current_node=successor["value"],
                target=key,
                path=_values(path_nodes + chain),
                pseudocode_line=lines.successor,
                deleting_node=key,
            )
        )
        if successor["left"] is None:
            break
        successor_parent = successor
        successor = successor["left"]
        chain.append(successor)

    value = successor["value"]
    transfer = successor["right"]
    node["value"] = value
    if successor_parent is node:
        node["right"] = transfer
    else:
        successor_parent["left"] = transfer
    description = f"Replace {key} with its successor {value}, and remove {value} from its old place."
    if transfer is not None:
        description += f" Its right child, {transfer['value']}, takes that place."
    steps.append(
        create_tree_step(
            "delete",
            root,
            description,
            current_node=value,
            target=key,
            path=_values(path_nodes),
            pseudocode_line=lines.replace,
        )
    )
    return Deletion(root, True, path_nodes + chain[:-1])


def _side_of(parent: TreeNode, child: TreeNode) -> ChildKey:
    return "left" if parent["left"] is child else "right"


def _values(nodes: list[TreeNode]) -> list[TreeValue]:
    return [node["value"] for node in nodes]
