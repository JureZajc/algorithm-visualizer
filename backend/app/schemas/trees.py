from typing import NotRequired, TypedDict, get_args

from pydantic import BaseModel, ConfigDict, Field, model_validator, with_config

from app.algorithms.trees.types import TreeAlgorithm, TreeStep


MAX_TREE_VALUES = 31
DELETE_ALGORITHMS = {"bst_delete", "avl_delete"}


@with_config(ConfigDict(extra="forbid"))
class TreeInput(TypedDict):
    values: list[int]
    # BST search only.
    target: NotRequired[int]
    # Delete operations only: the keys to delete, in order.
    deletions: NotRequired[list[int]]


class TreeRequest(BaseModel):
    algorithm: TreeAlgorithm
    values: list[int] = Field(min_length=1, max_length=MAX_TREE_VALUES)
    target: int | None = None
    # Keys may repeat or be missing from the tree; a delete reports each one
    # it does not find.
    deletions: list[int] | None = Field(
        default=None,
        min_length=1,
        max_length=MAX_TREE_VALUES,
    )

    @model_validator(mode="after")
    def validate_algorithm_input(self) -> "TreeRequest":
        """Validate unique BST values and algorithm-specific fields."""

        if len(self.values) != len(set(self.values)):
            raise ValueError("values must contain unique values.")
        if self.algorithm == "bst_search" and self.target is None:
            raise ValueError("BST search requires a target value.")
        if self.algorithm in DELETE_ALGORITHMS and self.deletions is None:
            raise ValueError("Tree delete requires values to delete.")
        return self

    def algorithm_input(self) -> TreeInput:
        algorithm_input: TreeInput = {"values": self.values.copy()}
        if self.algorithm == "bst_search" and self.target is not None:
            algorithm_input["target"] = self.target
        if self.algorithm in DELETE_ALGORITHMS and self.deletions is not None:
            algorithm_input["deletions"] = self.deletions.copy()
        return algorithm_input


class TreeResponse(BaseModel):
    algorithm: TreeAlgorithm
    input: TreeInput
    steps: list[TreeStep]
    step_count: int


TREES_REQUEST_MODELS: dict[str, type[BaseModel]] = {
    algorithm: TreeRequest for algorithm in get_args(TreeAlgorithm)
}
