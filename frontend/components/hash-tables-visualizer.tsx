"use client";

import { useEffect, useState } from "react";

import { HashTableView } from "@/components/hash-table-view";
import { LearningPanel } from "@/components/learning-panel";
import { StepControls } from "@/components/step-controls";
import { ActionRow, Button, ControlPanel, InputField, labelOptions, SelectField, SpeedField, type LegendItem } from "@/components/ui-primitives";
import { playbackStatus, VisualizationPanel } from "@/components/visualizer-panel";
import { Stat, VisualizerStats } from "@/components/visualizer-stats";
import { VisualizerWorkspace } from "@/components/visualizer-workspace";
import { useLearningPlayback } from "@/hooks/use-learning-playback";
import { useVisualizationRun } from "@/hooks/use-visualization-run";
import { fetchHashTableSteps } from "@/lib/api";
import {
  validateDeletions,
  validateHashValues,
  validateLinearCapacity,
  validateTableSize,
  validateTarget,
} from "@/lib/hash-tables-input";
import { hashTablesQuery, parseHashTablesQuery, type QueryStateProps } from "@/lib/url-state";
import type { MetadataSourceProps } from "@/types/algorithm";
import {
  HASH_TABLE_ALGORITHM_LABELS,
  type HashKey,
  type HashTableAlgorithm,
  type HashTableSnapshot,
  type HashTableStep,
  type HashTableStrategy,
} from "@/types/hash-tables";

const DEFAULT_VALUES = "12, 22, 32, 5";
const DEFAULT_TARGET = "32";
const DEFAULT_TABLE_SIZE = "10";
// Deleting 22 leaves a tombstone that the probe for 32 must pass, and 42 passes both
// tombstones before an empty slot shows that it is missing.
const DEFAULT_DELETIONS = "22, 32, 42";

// The colors HashTableView draws: tinted buckets for hashing, checking, probing, and
// tombstones, and filled keys for what happens to the active key.
const HASH: LegendItem = { label: "Hash", tone: "sky-soft" };
const CHECKED: LegendItem = { label: "Checked", tone: "indigo-soft" };
const COMPARE: LegendItem = { label: "Compare", tone: "amber" };
const COLLISION: LegendItem = { label: "Collision", tone: "rose" };
const INSERTED: LegendItem = { label: "Inserted", tone: "violet" };
const FOUND: LegendItem = { label: "Found", tone: "emerald" };
const NOT_FOUND: LegendItem = { label: "Not found", tone: "slate" };
const PROBE: LegendItem = { label: "Probe", tone: "cyan-soft" };
const TOMBSTONE: LegendItem = { label: "Tombstone", tone: "fuchsia-soft" };
const DELETED: LegendItem = { label: "Deleted", tone: "fuchsia" };
const LEGENDS: Record<HashTableAlgorithm, LegendItem[]> = {
  hash_insert_chaining: [HASH, CHECKED, COLLISION, INSERTED],
  hash_search_chaining: [HASH, CHECKED, COMPARE, FOUND, NOT_FOUND],
  hash_insert_linear_probing: [HASH, CHECKED, PROBE, COLLISION, INSERTED],
  hash_search_linear_probing: [HASH, CHECKED, PROBE, COMPARE, FOUND, NOT_FOUND],
  hash_delete_linear_probing: [HASH, CHECKED, PROBE, COMPARE, TOMBSTONE, DELETED, NOT_FOUND],
};

export function HashTablesVisualizer({ initialQuery, onQueryChange, ...props }: MetadataSourceProps & QueryStateProps) {
  const [restored] = useState(() => parseHashTablesQuery(initialQuery));
  const [algorithm, setAlgorithm] = useState<HashTableAlgorithm>(restored.algorithm ?? "hash_insert_chaining");
  const [valuesInput, setValuesInput] = useState(restored.values ?? DEFAULT_VALUES);
  const [tableSizeInput, setTableSizeInput] = useState(restored.tableSize ?? DEFAULT_TABLE_SIZE);
  const [targetInput, setTargetInput] = useState(restored.target ?? DEFAULT_TARGET);
  const [deletionsInput, setDeletionsInput] = useState(restored.deletions ?? DEFAULT_DELETIONS);
  const [speed, setSpeed] = useState(520);
  const run = useVisualizationRun();
  const playback = useLearningPlayback<HashTableStep>(speed, algorithm);
  const isLoading = run.isLoading;
  const currentStep = playback.currentStep;
  const isSearch = isSearchAlgorithm(algorithm);
  const isDelete = algorithm === "hash_delete_linear_probing";
  const query = hashTablesQuery({
    algorithm,
    values: valuesInput,
    tableSize: tableSizeInput,
    target: isSearch ? targetInput : undefined,
    deletions: isDelete ? deletionsInput : undefined,
  });
  useEffect(() => {
    onQueryChange?.(query);
  }, [onQueryChange, query]);
  const strategy = strategyForAlgorithm(algorithm);
  const valuesValidation = validateHashValues(valuesInput);
  const tableSizeValidation = validateTableSize(tableSizeInput);
  const targetValidation = validateTarget(targetInput, isSearch);
  const deletionsValidation = validateDeletions(deletionsInput, isDelete);
  const capacityError = validateLinearCapacity(
    strategy,
    valuesValidation,
    tableSizeValidation,
  );
  const hasValidationError =
    !valuesValidation.ok ||
    !tableSizeValidation.ok ||
    !targetValidation.ok ||
    !deletionsValidation.ok ||
    capacityError !== null;
  const editingDisabled = playback.isPlaying || isLoading;
  const displayedTable =
    currentStep?.table ??
    createPreviewTable(
      tableSizeValidation.ok ? tableSizeValidation.tableSize : 10,
      strategy,
    );
  const result = formatResult(algorithm, playback.isComplete, currentStep);
  const resultLabel = isSearch ? "Search result" : isDelete ? "Delete result" : "Insert result";

  function resetForInputChange() {
    run.clearError();
    playback.reset();
  }

  function changeAlgorithm(next: HashTableAlgorithm) {
    setAlgorithm(next);
    resetForInputChange();
  }

  function startVisualization() {
    if (
      !valuesValidation.ok ||
      !tableSizeValidation.ok ||
      !targetValidation.ok ||
      !deletionsValidation.ok ||
      capacityError !== null
    ) {
      return;
    }

    const request = {
      algorithm,
      values: valuesValidation.values,
      table_size: tableSizeValidation.tableSize,
      ...(isSearch ? { target: targetValidation.target } : {}),
      ...(isDelete ? { deletions: deletionsValidation.deletions } : {}),
    };
    return run.start({
      onStart: playback.reset,
      request: (signal) => fetchHashTableSteps(request, signal),
      onSuccess: (response) => playback.load(response.steps),
      errorMessage: "Could not load hash table steps.",
    });
  }

  const controls = (
    <ControlPanel className="md:grid-cols-2 xl:grid-cols-6" label="Hash table controls">
      <SelectField
        className="xl:col-span-2"
        label="Hash table operation"
        options={labelOptions(HASH_TABLE_ALGORITHM_LABELS)}
        value={algorithm}
        disabled={editingDisabled}
        onChange={changeAlgorithm}
      />

      <InputField
        className="xl:col-span-2"
        error={!valuesValidation.ok ? valuesValidation.error : capacityError}
        helperText="Use 1 to 31 comma-separated keys."
        label="Values"
        value={valuesInput}
        disabled={editingDisabled}
        onChange={(event) => {
          setValuesInput(event.target.value);
          resetForInputChange();
        }}
      />

      <InputField
        error={tableSizeValidation.ok ? undefined : tableSizeValidation.error}
        helperText="Use a table size from 2 to 31."
        // The values field shows the capacity error, which this size causes as much as the values do.
        invalid={!tableSizeValidation.ok || capacityError !== null}
        label="Table size"
        type="number"
        min={2}
        max={31}
        value={tableSizeInput}
        disabled={editingDisabled}
        onChange={(event) => {
          setTableSizeInput(event.target.value);
          resetForInputChange();
        }}
      />

      {isSearch ? (
        <InputField
          error={targetValidation.ok ? undefined : targetValidation.error}
          helperText="Use a number or string key."
          label="Target"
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
          helperText="Use 1 to 31 keys, deleted in order."
          label="Keys to delete"
          value={deletionsInput}
          disabled={editingDisabled}
          onChange={(event) => {
            setDeletionsInput(event.target.value);
            resetForInputChange();
          }}
        />
      ) : null}

      <SpeedField min={100} max={1200} step={20} value={speed} onChange={setSpeed} />

      <ActionRow className="md:col-span-2 xl:col-span-6">
        <Button
          variant="primary"
          disabled={editingDisabled || hasValidationError}
          onClick={startVisualization}
        >
          {isLoading ? "Loading steps..." : "Start visualization"}
        </Button>
        <Button
          disabled={isLoading}
          onClick={playback.reset}
        >
          Reset run
        </Button>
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
          title={HASH_TABLE_ALGORITHM_LABELS[algorithm]}
          status={playbackStatus({
            hasError: run.error !== null,
            hasValidationError,
            isComplete: playback.isComplete,
            isLoading,
            isPlaying: playback.isPlaying,
            totalSteps: playback.steps.length,
          })}
          description={currentStep?.description ?? "Enter keys and start the hash table visualization."}
          legend={LEGENDS[algorithm]}
          resultSummary={playback.isComplete ? <span>{resultLabel}: <span className="font-mono text-xs">{result}</span></span> : null}
        >
          <HashTableView table={displayedTable} step={currentStep} />
        </VisualizationPanel>
      }
      pseudocodeLine={currentStep?.pseudocode_line}
      stats={
        <VisualizerStats
          algorithmName={HASH_TABLE_ALGORITHM_LABELS[algorithm]}
          currentStep={playback.currentStepIndex + 1}
          totalSteps={playback.steps.length}
          elapsedMs={playback.elapsedMs}
          resultLabel={resultLabel}
          result={<span className="font-mono text-xs font-medium">{result}</span>}
        >
          <Stat label="Input values"><span className="font-mono text-xs">{valuesValidation.ok ? formatKeyList(valuesValidation.values) : "Invalid input"}</span></Stat>
          <Stat label="Table size"><span className="font-mono text-xs">{tableSizeValidation.ok ? tableSizeValidation.tableSize : "Invalid"}</span></Stat>
          <Stat label="Hash index"><span className="font-mono text-xs">{currentStep?.hash_index ?? "None"}</span></Stat>
          <Stat label="Visited buckets"><span className="font-mono text-xs">{currentStep?.visited_buckets.length ? currentStep.visited_buckets.join(" -> ") : "None"}</span></Stat>
          {isDelete ? (
            <Stat label="Tombstones"><span className="font-mono text-xs">{displayedTable.tombstones.length ? displayedTable.tombstones.join(", ") : "None"}</span></Stat>
          ) : null}
        </VisualizerStats>
      }
    />
  );
}

function isSearchAlgorithm(algorithm: HashTableAlgorithm) {
  return algorithm === "hash_search_chaining" || algorithm === "hash_search_linear_probing";
}

function strategyForAlgorithm(algorithm: HashTableAlgorithm): HashTableStrategy {
  return algorithm === "hash_insert_chaining" || algorithm === "hash_search_chaining"
    ? "separate_chaining"
    : "linear_probing";
}

function createPreviewTable(
  tableSize: number,
  strategy: HashTableStrategy,
): HashTableSnapshot {
  return {
    strategy,
    size: tableSize,
    buckets: Array.from({ length: tableSize }, (_, index) => ({
      index,
      items: [],
    })),
    tombstones: [],
  };
}

function formatResult(
  algorithm: HashTableAlgorithm,
  isComplete: boolean,
  currentStep: HashTableStep | null,
) {
  if (!isComplete || !currentStep?.result) return "Waiting for completion";

  if (isSearchAlgorithm(algorithm)) {
    const target = currentStep.result.target;
    const bucket = currentStep.result.bucket;
    return currentStep.result.found === true
      ? `Found ${target} at bucket ${bucket}`
      : `${target} was not found`;
  }

  const { deleted, missing } = currentStep.result;
  if (Array.isArray(deleted) && Array.isArray(missing)) {
    const removed = `${deleted.length} ${deleted.length === 1 ? "key" : "keys"} deleted`;
    return missing.length > 0 ? `${removed}, ${formatKeyList(missing as HashKey[])} not found` : removed;
  }

  const values = currentStep.result.values;
  if (Array.isArray(values)) {
    return `${values.length} keys inserted`;
  }
  return "Complete";
}

function formatKeyList(values: HashKey[]) {
  return values.map(String).join(", ");
}
