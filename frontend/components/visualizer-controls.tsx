import { useState } from "react";

import { StepControls } from "@/components/step-controls";
import { ActionRow, Button, ControlPanel, InputField, labelOptions, presetOptions, SelectField, SpeedField } from "@/components/ui-primitives";
import type { SortingPreset } from "@/lib/array-presets";
import { validateCountDraft } from "@/lib/sorting-input";
import { ALGORITHM_LABELS, type SortingAlgorithm } from "@/types/sorting";

interface VisualizerControlsProps {
  algorithm: SortingAlgorithm;
  count: number;
  speed: number;
  isLoading: boolean;
  isPlaying: boolean;
  learningBlocked?: boolean;
  currentStepIndex: number;
  totalSteps: number;
  presetId: string;
  presets: SortingPreset[];
  onAlgorithmChange: (algorithm: SortingAlgorithm) => void;
  onCountChange: (count: number) => void;
  onSpeedChange: (speed: number) => void;
  onGenerate: (count: number) => void;
  onStart: (count: number) => void;
  onTogglePlayback: () => void;
  onPreviousStep: () => void;
  onNextStep: () => void;
  onJumpToStart: () => void;
  onJumpToEnd: () => void;
  onRestart: () => void;
  onSeek: (index: number) => void;
  onReset: () => void;
  onPresetChange: (presetId: string) => void;
}

export function VisualizerControls(props: VisualizerControlsProps) {
  const [countDraft, setCountDraft] = useState(String(props.count));
  const countValidation = validateCountDraft(countDraft);
  const hasCountError = countValidation.error !== null;

  function commitCount(): number {
    if (countValidation.value === null) return props.count;
    setCountDraft(String(countValidation.value));
    props.onCountChange(countValidation.value);
    return countValidation.value;
  }

  return (
    <ControlPanel className="md:grid-cols-2 xl:grid-cols-4" label="Sorting controls">
      <SelectField
        label="Sorting algorithm"
        options={labelOptions(ALGORITHM_LABELS)}
        value={props.algorithm}
        disabled={props.isPlaying || props.isLoading}
        onChange={props.onAlgorithmChange}
      />

      <SelectField
        label="Sample preset"
        options={presetOptions(props.presets)}
        placeholder="Choose a preset"
        value={props.presetId}
        disabled={props.isPlaying || props.isLoading}
        onChange={props.onPresetChange}
      />

      <InputField
        error={countValidation.error}
        helperText="Use 5 to 50 values."
        label="Random values"
        type="number"
        min={5}
        max={50}
        value={countDraft}
        disabled={props.isPlaying || props.isLoading}
        onBlur={commitCount}
        onChange={(event) => setCountDraft(event.target.value)}
      />

      <SpeedField min={80} max={1000} step={20} value={props.speed} onChange={props.onSpeedChange} />

      <ActionRow className="md:col-span-2 xl:col-span-4">
        <Button disabled={props.isPlaying || props.isLoading || hasCountError} onClick={() => props.onGenerate(commitCount())}>
          Generate numbers
        </Button>
        <Button variant="primary" disabled={props.isPlaying || props.isLoading || hasCountError} onClick={() => props.onStart(commitCount())}>
          {props.isLoading ? "Loading steps..." : "Start visualization"}
        </Button>
        <Button disabled={props.isLoading} onClick={props.onReset}>
          Reset run
        </Button>
      </ActionRow>

      <div className="md:col-span-2 xl:col-span-4">
        <StepControls
          currentStepIndex={props.currentStepIndex}
          totalSteps={props.totalSteps}
          isLoading={props.isLoading}
          isPlaying={props.isPlaying}
          learningBlocked={props.learningBlocked}
          onTogglePlayback={props.onTogglePlayback}
          onPrevious={props.onPreviousStep}
          onNext={props.onNextStep}
          onJumpToStart={props.onJumpToStart}
          onJumpToEnd={props.onJumpToEnd}
          onRestart={props.onRestart}
          onSeek={props.onSeek}
        />
      </div>
    </ControlPanel>
  );
}
