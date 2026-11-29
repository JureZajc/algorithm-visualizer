/** Clears the graph's start (32) and target (36) rings, so they stay visible on top of it. */
export const ACTION_HALO_RADIUS = 40;

/**
 * The halo behind each node that the current step acts on. It is always amber, the "Current" item
 * in the graph and tree legends, whatever the step does, so the current action reads the same way
 * in every step and in both drawings, and its size is a cue besides color.
 * Draw it before the edges, so edges, weights, and node labels stay on top of it.
 */
export function ActionHalo({ x, y }: { x: number; y: number }) {
  return (
    <circle
      aria-hidden="true"
      className="pointer-events-none fill-amber-200"
      cx={x}
      cy={y}
      data-action-halo=""
      data-tone="amber"
      r={ACTION_HALO_RADIUS}
    />
  );
}
