"use client";

import { useEffect, useState } from "react";

import { LearningPanel } from "@/components/learning-panel";
import { StepControls } from "@/components/step-controls";
import { TreeCanvas } from "@/components/tree-canvas";
import {
  ActionRow,
  Button,
  ControlPanel,
  InputField,
  labelOptions,
  SelectField,
  SpeedField,
  VisualizationEmptyState,
  type LegendItem,
} from "@/components/ui-primitives";
import { playbackStatus, VisualizationPanel } from "@/components/visualizer-panel";
import { Stat, VisualizerStats } from "@/components/visualizer-stats";
import { VisualizerWorkspace } from "@/components/visualizer-workspace";
import { useLearningPlayback } from "@/hooks/use-learning-playback";
import { useVisualizationRun } from "@/hooks/use-visualization-run";
import { fetchTreeSteps } from "@/lib/api";
import { validateDeletions, validateTarget, validateTreeValues } from "@/lib/trees-input";
import { parseTreesQuery, treesQuery, type QueryStateProps } from "@/lib/url-state";
import type { MetadataSourceProps } from "@/types/algorithm";
import {
  TREE_ALGORITHM_LABELS,
  type TreeAlgorithm,
  type TreeRotationType,
  type TreeStep,
} from "@/types/trees";

const DEFAULT_VALUES = "8, 3, 10, 1, 6, 14, 4, 7, 13";
const DEFAULT_TARGET = 7;
// Deleting 13 removes a leaf, 10 a node with one child, and 3 a node with two children; 9 is
// missing. In the AVL tree, deleting 10 leaves 8 imbalanced, so it also shows a rotation.
const DEFAULT_DELETIONS = "13, 10, 3, 9";
const ROTATION_LABELS: Record<TreeRotationType, string> = {
  left: "Left rotation",
  right: "Right rotation",
  left_right: "Left-right rotation",
  right_left: "Right-left rotation",
};

// The colors TreeCanvas draws, which tags each element with its tone. Amber is the current action
// in every step: the halo around each node the step acts on, and the fill of a node it compares,
// checks, or moves through. The legend test checks every run's drawing against these lists.
const CURRENT: LegendItem = { label: "Current", tone: "amber" };
const INSERTED: LegendItem = { label: "Inserted", tone: "violet" };
const PATH: LegendItem = { label: "Path", tone: "indigo" };
const VISITED: LegendItem = { label: "Visited", tone: "sky" };
const IMBALANCED: LegendItem = { label: "Imbalanced", tone: "rose" };
const ROTATION: LegendItem = { label: "Rotation", tone: "fuchsia" };
const DELETING: LegendItem = { label: "Deleting", tone: "pink" };
const REPLACEMENT: LegendItem = { label: "Replacement", tone: "violet" };
const TRAVERSAL_LEGEND = [CURRENT, PATH, VISITED];
export const LEGENDS: Record<TreeAlgorithm, LegendItem[]> = {
  bst_insert: [CURRENT, INSERTED, PATH, VISITED],
  avl_insert: [CURRENT, INSERTED, PATH, IMBALANCED, ROTATION, VISITED],
  bst_search: [CURRENT, PATH, { label: "Found", tone: "emerald" }],
  inorder_traversal: TRAVERSAL_LEGEND,
  preorder_traversal: TRAVERSAL_LEGEND,
  postorder_traversal: TRAVERSAL_LEGEND,
  bst_delete: [CURRENT, PATH, DELETING, REPLACEMENT, VISITED],
  avl_delete: [CURRENT, PATH, DELETING, REPLACEMENT, IMBALANCED, ROTATION, VISITED],
};

export function TreesVisualizer({ initialQuery, onQueryChange, ...props }: MetadataSourceProps & QueryStateProps) {
  const [restored] = useState(() => parseTreesQuery(initialQuery));
  const [algorithm, setAlgorithm] = useState<TreeAlgorithm>(restored.algorithm ?? "bst_insert");
  const [valuesInput, setValuesInput] = useState(restored.values ?? DEFAULT_VALUES);
  const [targetInput, setTargetInput] = useState(restored.target ?? String(DEFAULT_TARGET));
  const [deletionsInput, setDeletionsInput] = useState(restored.deletions ?? DEFAULT_DELETIONS);
  const [speed, setSpeed] = useState(520);
  const run = useVisualizationRun();
  const playback = useLearningPlayback<TreeStep>(speed, algorithm);
  const isLoading = run.isLoading;
  const currentStep = playback.currentStep;
  const isSearch = algorithm === "bst_search";
  const isDelete = algorithm === "bst_delete" || algorithm === "avl_delete";
  const isAvl = algorithm === "avl_insert" || algorithm === "avl_delete";
  const query = treesQuery({
    algorithm,
    values: valuesInput,
    target: isSearch ? targetInput : undefined,
    deletions: isDelete ? deletionsInput : undefined,
  });
  useEffect(() => {
    onQueryChange?.(query);
  }, [onQueryChange, query]);
  const isInsert = algorithm === "bst_insert" || algorithm === "avl_insert";
  const valuesValidation = validateTreeValues(valuesInput);
  const targetValidation = validateTarget(targetInput, isSearch);
  const deletionsValidation = validateDeletions(deletionsInput, isDelete);
  const displayedTree = currentStep?.tree ?? null;
  const editingDisabled = playback.isPlaying || isLoading;
  const hasValidationError = !valuesValidation.ok || !targetValidation.ok || !deletionsValidation.ok;

  function resetForInputChange() {
    run.clearError();
    playback.reset();
  }

  function changeAlgorithm(next: TreeAlgorithm) {
    setAlgorithm(next);
    resetForInputChange();
  }

  function startVisualization() {
    if (!valuesValidation.ok || !targetValidation.ok || !deletionsValidation.ok) {
      return;
    }

    const request = {
      algorithm,
      values: valuesValidation.values,
      ...(isSearch ? { target: targetValidation.target } : {}),
      ...(isDelete ? { deletions: deletionsValidation.deletions } : {}),
    };
    return run.start({
      onStart: playback.reset,
      request: (signal) => fetchTreeSteps(request, signal),
      onSuccess: (response) => playback.load(response.steps),
      errorMessage: "Could not load tree steps.",
    });
  }

  const result = formatResult(algorithm, playback.isComplete, currentStep);
  const resultLabel = isSearch
    ? "Search result"
    : isInsert
      ? "Final inorder"
      : isDelete
        ? "Delete result"
        : "Traversal order";
  const rotationLabel = formatRotationType(currentStep?.rotation_type ?? null);

  const controls = (
    <ControlPanel className="md:grid-cols-2 xl:grid-cols-6" label="Tree controls">
      <SelectField className="xl:col-span-2" label="Tree algorithm" options={labelOptions(TREE_ALGORITHM_LABELS)} value={algorithm} disabled={editingDisabled} onChange={changeAlgorithm} />
      <InputField
        className="xl:col-span-2"
        error={valuesValidation.ok ? undefined : valuesValidation.error}
        helperText="Use 1 to 31 unique comma-separated integers."
        label="Values"
        value={valuesInput}
        disabled={editingDisabled}
        onChange={(event) => {
          setValuesInput(event.target.value);
          resetForInputChange();
        }}
      />
      {isSearch ? (
        <InputField
          error={targetValidation.ok ? undefined : targetValidation.error}
          helperText="Use an integer target."
          label="Target"
          type="number"
          value={targetInput}
          disabled={editingDisabled}
          onChange={(event) => {
            setTargetInput(event.target.value);
            resetForInputChange();
          }}
        />
      ) : null}
      {isDelete ? (
        <InputField
          error={deletionsValidation.ok ? undefined : deletionsValidation.error}
          helperText="Use 1 to 31 integers, deleted in order."
          label="Values to delete"
          value={deletionsInput}
          disabled={editingDisabled}
          onChange={(event) => {
            setDeletionsInput(event.target.value);
            resetForInputChange();
          }}
        />
      ) : null}
      <SpeedField min={120} max={1200} step={20} value={speed} onChange={setSpeed} />
      <ActionRow className="md:col-span-2 xl:col-span-6">
        <Button variant="primary" disabled={editingDisabled || hasValidationError} onClick={startVisualization}>{isLoading ? "Loading steps..." : "Start visualization"}</Button>
        <Button disabled={isLoading} onClick={playback.reset}>Reset run</Button>
      </ActionRow>
      <div className="md:col-span-2 xl:col-span-6">
        <StepControls
          currentStepIndex={playback.currentStepIndex}
          totalSteps={playback.steps.length}
          isLoading={isLoading}
          isPlaying={playback.isPlaying}
          learningBlocked={playback.learning.blocked}
          onTogglePlayback={playback.toggle}
          onPrevious={playback.previous}
          onNext={playback.next}
          onJumpToStart={playback.jumpToStart}
          onJumpToEnd={playback.jumpToEnd}
          onRestart={playback.restart}
          onSeek={playback.seek}
        />
      </div>
    </ControlPanel>
  );

  return (
    <VisualizerWorkspace
      algorithmId={algorithm}
      metadata={props}
      controls={controls}
      notices={<LearningPanel learning={playback.learning} isLoading={isLoading} />}
      error={run.error}
      visualization={
        <VisualizationPanel
          title={TREE_ALGORITHM_LABELS[algorithm]}
          className="min-w-0 p-4 sm:p-5"
          status={playbackStatus({
            hasError: run.error !== null,
            hasValidationError,
            isComplete: playback.isComplete,
            isLoading,
            isPlaying: playback.isPlaying,
            totalSteps: playback.steps.length,
          })}
          description={currentStep?.description ?? "Enter unique values and start the tree visualization."}
          legend={LEGENDS[algorithm]}
          resultSummary={playback.isComplete ? <span>{resultLabel}: <span className="font-mono text-xs">{result}</span></span> : null}
        >
          {displayedTree ? (
            <TreeCanvas tree={displayedTree} step={currentStep} />
          ) : currentStep ? (
            <VisualizationEmptyState title="Empty tree" description="Every value has been deleted, so the tree has no nodes left." />
          ) : (
            <VisualizationEmptyState
              title="No tree yet"
              description="Start the visualization to build the tree from your values, one step at a time."
            />
          )}
        </VisualizationPanel>
      }
      pseudocodeLine={currentStep?.pseudocode_line}
      stats={
        <VisualizerStats algorithmName={TREE_ALGORITHM_LABELS[algorithm]} currentStep={playback.currentStepIndex + 1} totalSteps={playback.steps.length} elapsedMs={playback.elapsedMs} resultLabel={resultLabel} result={<span className="font-mono text-xs font-medium">{result}</span>}>
          <Stat label="Input values"><span className="font-mono text-xs">{valuesValidation.ok ? valuesValidation.values.join(", ") : "Invalid input"}</span></Stat>
          {isSearch ? <Stat label="Search path"><span className="font-mono text-xs">{currentStep?.path.join(", ") || "Empty"}</span></Stat> : null}
          {isAvl ? <Stat label="Rotation"><span className="font-mono text-xs">{rotationLabel}</span></Stat> : null}
          {!isSearch ? <Stat label="Visited order"><span className="font-mono text-xs">{currentStep?.visited.join(", ") || "Empty"}</span></Stat> : null}
        </VisualizerStats>
      }
    />
  );
}

function formatResult(
  algorithm: TreeAlgorithm,
  isComplete: boolean,
  currentStep: TreeStep | null,
) {
  if (!isComplete || !currentStep?.result) return "Waiting for completion";

  if (algorithm === "bst_search") {
    const found = currentStep.result.found === true;
    const target = currentStep.result.target;
    return found ? `Found ${target}` : `${target} was not found`;
  }

  const { deleted, missing } = currentStep.result;
  if (Array.isArray(deleted) && Array.isArray(missing)) {
    const removed = `${deleted.length} ${deleted.length === 1 ? "value" : "values"} deleted`;
    return missing.length > 0 ? `${removed}, ${missing.join(", ")} not found` : removed;
  }

  if ((algorithm === "bst_insert" || algorithm === "avl_insert") && Array.isArray(currentStep.result.inorder)) {
    return `[${currentStep.result.inorder.join(", ")}]`;
  }

  if (Array.isArray(currentStep.result.order)) {
    return `[${currentStep.result.order.join(", ")}]`;
  }

  return "Complete";
}

function formatRotationType(rotationType: TreeRotationType | null) {
  if (rotationType === null) return "None";
  return ROTATION_LABELS[rotationType];
}
