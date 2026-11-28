import type { LearningQuestion } from "./types";

const MAX_CHECKPOINTS = 8;
const MIN_SPACING = 3;

// Checkpoints are chosen in two passes. Every selection keeps at most eight checkpoints,
// at least three steps apart, strictly between step 0 and the end of the run.
//
// 1. The greedy pass splits the run into eight bins and takes at most one candidate per
//    bin, preferring the kind it has used least, then the lower step.
// 2. A greedy pick in one bin can rule out every candidate of another kind in the next,
//    so some runs never ask about a kind they offer. If any selection with at most one
//    checkpoint fewer than the greedy one covers more kinds, return the best of those:
//    most kinds, then most checkpoints, then the smallest largest gap between neighbouring
//    points (counting from step 0 and to the last step), then the earliest first
//    checkpoint. Otherwise keep the greedy selection.
//
// The second pass doesn't enumerate subsets, because long runs have thousands of
// candidates. It is a dynamic program over the candidates sorted by step, keyed on the
// number of checkpoints and the kinds they cover.
export function selectCheckpoints(candidates: readonly LearningQuestion[], stepCount: number): LearningQuestion[] {
  const greedy = greedySelection(candidates, stepCount);
  return varietySelection(candidates, stepCount, greedy) ?? greedy;
}

function greedySelection(candidates: readonly LearningQuestion[], stepCount: number): LearningQuestion[] {
  const selected: LearningQuestion[] = [];
  const kindCounts: Record<string, number> = {};
  for (let bin = 0; bin < MAX_CHECKPOINTS; bin++) {
    const available = candidates.filter((candidate) => inRange(candidate, stepCount) &&
      Math.floor((candidate.stepIndex - 1) * MAX_CHECKPOINTS / Math.max(1, stepCount - 1)) === bin &&
      selected.every((other) => Math.abs(other.stepIndex - candidate.stepIndex) >= MIN_SPACING));
    available.sort((a, b) => (kindCounts[a.kind] ?? 0) - (kindCounts[b.kind] ?? 0) || a.stepIndex - b.stepIndex || a.id.localeCompare(b.id));
    const candidate = available[0];
    if (candidate) {
      selected.push(candidate);
      kindCounts[candidate.kind] = (kindCounts[candidate.kind] ?? 0) + 1;
    }
  }
  return selected;
}

function inRange(candidate: LearningQuestion, stepCount: number): boolean {
  return candidate.stepIndex > 0 && candidate.stepIndex < stepCount;
}

// The best selection that starts at a candidate and runs to the end of the run, for one
// checkpoint count and set of covered kinds.
interface Suffix {
  gap: number; // largest gap from this candidate's step to the last step
  next: number; // pool index of the following checkpoint, or -1
  nextKey: number; // key of the following checkpoint's suffix
}

interface FrontierEntry { step: number; gap: number; index: number }

function varietySelection(candidates: readonly LearningQuestion[], stepCount: number, greedy: readonly LearningQuestion[]): LearningQuestion[] | null {
  const pool = candidates.filter((candidate) => inRange(candidate, stepCount))
    .sort((a, b) => a.stepIndex - b.stepIndex || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
  const kinds = [...new Set(pool.map((candidate) => candidate.kind))].sort();
  const greedyKinds = new Set(greedy.map((candidate) => candidate.kind)).size;
  // Bit masks need fewer than 31 kinds; an algorithm has a handful at most.
  if (kinds.length <= greedyKinds || kinds.length > 30) return null;
  const bits = pool.map((candidate) => 1 << kinds.indexOf(candidate.kind));
  const key = (count: number, mask: number) => mask * 16 + count;
  const lastStep = stepCount - 1;

  // suffixes[i] maps key(count, kinds) to the best suffix that starts at pool[i]. A frontier
  // holds, for one key, the suffixes far enough after the candidate being processed. An
  // entry is dropped once an earlier entry has a gap no larger, since that one is always
  // at least as good. The rest keep steps falling and gaps rising, so the best follower
  // for a step is found by binary search.
  const suffixes: Map<number, Suffix>[] = pool.map(() => new Map());
  const frontiers = new Map<number, FrontierEntry[]>();
  let inserted = pool.length;
  for (let i = pool.length - 1; i >= 0; i--) {
    const step = pool[i].stepIndex;
    while (inserted - 1 > i && pool[inserted - 1].stepIndex >= step + MIN_SPACING) {
      inserted--;
      for (const [suffixKey, suffix] of suffixes[inserted]) {
        const frontier = frontiers.get(suffixKey) ?? [];
        while (frontier.length > 0 && frontier[frontier.length - 1].gap >= suffix.gap) frontier.pop();
        frontier.push({ step: pool[inserted].stepIndex, gap: suffix.gap, index: inserted });
        frontiers.set(suffixKey, frontier);
      }
    }
    const own = suffixes[i];
    own.set(key(1, bits[i]), { gap: lastStep - step, next: -1, nextKey: -1 });
    for (const [frontierKey, frontier] of frontiers) {
      const count = frontierKey % 16;
      if (count >= MAX_CHECKPOINTS) continue;
      const follower = bestFollower(frontier, step);
      const ownKey = key(count + 1, Math.floor(frontierKey / 16) | bits[i]);
      const existing = own.get(ownKey);
      if (!existing || follower.gap < existing.gap) own.set(ownKey, { gap: follower.gap, next: follower.index, nextKey: frontierKey });
    }
  }

  let best: Option | null = null;
  for (let i = 0; i < pool.length; i++) {
    const step = pool[i].stepIndex;
    for (const [suffixKey, suffix] of suffixes[i]) {
      const count = suffixKey % 16;
      const covered = bitCount(Math.floor(suffixKey / 16));
      if (count < greedy.length - 1 || covered <= greedyKinds) continue;
      const option = { kinds: covered, count, gap: Math.max(step, suffix.gap), step, index: i, key: suffixKey };
      if (!best || isBetter(option, best)) best = option;
    }
  }
  if (!best) return null;
  const selected: LearningQuestion[] = [];
  for (let index = best.index, suffixKey = best.key; index >= 0;) {
    const suffix = suffixes[index].get(suffixKey)!;
    selected.push(pool[index]);
    index = suffix.next;
    suffixKey = suffix.nextKey;
  }
  return selected;
}

function bestFollower(frontier: readonly FrontierEntry[], step: number): { gap: number; index: number } {
  // The cost of following `step` with an entry is the larger of the gap to it and its own
  // gap. The first term falls and the second rises along the frontier, so the cheapest
  // entry sits where they cross.
  let low = 0;
  let high = frontier.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (frontier[middle].gap >= frontier[middle].step - step) high = middle;
    else low = middle + 1;
  }
  const after = frontier[low];
  const before = frontier[low - 1];
  if (after && (!before || after.gap <= before.step - step)) return { gap: after.gap, index: after.index };
  return { gap: before.step - step, index: before.index };
}

// A full selection, ranked by the rule above. The pool index and key only break exact ties,
// so the result never depends on candidate order.
interface Option { kinds: number; count: number; gap: number; step: number; index: number; key: number }

function isBetter(a: Option, b: Option): boolean {
  return (a.kinds - b.kinds || a.count - b.count || b.gap - a.gap || b.step - a.step || b.index - a.index || b.key - a.key) > 0;
}

function bitCount(mask: number): number {
  let count = 0;
  for (let rest = mask; rest; rest &= rest - 1) count++;
  return count;
}
