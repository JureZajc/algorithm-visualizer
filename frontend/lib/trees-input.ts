import { CATALOG_LIMITS } from "@/types/generated/catalog";

// Every tree algorithm takes the same request, so any one's limits apply.
const VALUE_LIMITS = CATALOG_LIMITS.trees.bst_insert.values;
const DELETION_LIMITS = CATALOG_LIMITS.trees.bst_delete.deletions;

export type ParsedValues =
  | { ok: true; values: number[] }
  | { ok: false; error: string };

export type ParsedDeletions =
  | { ok: true; deletions: number[] | null }
  | { ok: false; error: string };

export type ParsedTarget =
  | { ok: true; target: number | null }
  | { ok: false; error: string };

export function validateTreeValues(raw: string): ParsedValues {
  const parsed = parseIntegerList(raw, VALUE_LIMITS, "values");
  if (!parsed.ok) return parsed;
  const { values } = parsed;

  const seen = new Set<number>();
  for (const value of values) {
    if (seen.has(value)) {
      return { ok: false, error: `Tree values must be unique. Duplicate value: ${value}.` };
    }
    seen.add(value);
  }
  return { ok: true, values };
}

/** The values a delete removes, in order. They may repeat or be missing from the tree. */
export function validateDeletions(raw: string, isDelete: boolean): ParsedDeletions {
  if (!isDelete) {
    return { ok: true, deletions: null };
  }
  const parsed = parseIntegerList(raw, DELETION_LIMITS, "values to delete");
  return parsed.ok ? { ok: true, deletions: parsed.values } : parsed;
}

function parseIntegerList(raw: string, limits: { min_items: number; max_items: number }, noun: string): ParsedValues {
  if (raw.trim().length === 0) {
    return { ok: false, error: `Enter ${limits.min_items} to ${limits.max_items} comma-separated integer ${noun}.` };
  }

  const parts = raw.split(",").map((part) => part.trim());
  if (parts.some((part) => part.length === 0)) {
    return { ok: false, error: "Use commas between values without empty entries." };
  }

  const values = parts.map((part) => Number(part));
  if (values.some((value) => !Number.isInteger(value))) {
    return { ok: false, error: "Tree values must be numbers, like 10, 20, 30." };
  }
  if (values.length < limits.min_items || values.length > limits.max_items) {
    return { ok: false, error: `Enter ${limits.min_items} to ${limits.max_items} ${noun}.` };
  }
  return { ok: true, values };
}

export function validateTarget(raw: string, isSearch: boolean): ParsedTarget {
  if (!isSearch) {
    return { ok: true, target: null };
  }

  const target = Number(raw);
  if (raw.trim().length === 0 || !Number.isInteger(target)) {
    return { ok: false, error: "Enter an integer target value." };
  }
  return { ok: true, target };
}
