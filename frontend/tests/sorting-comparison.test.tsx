import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SortingComparison } from "@/components/sorting-comparison";
import { MetricTile } from "@/components/ui-primitives";
import * as api from "@/lib/api";
import type { SortingAlgorithm, SortingStepsResponse } from "@/types/sorting";

vi.mock("@/lib/api", () => ({
  fetchSortingSteps: vi.fn(),
  generateRandomNumbers: vi.fn(),
}));

const props = { algorithms: [], isMetadataLoading: false, metadataError: null };

/** A response with the given step count; the steps themselves are not drawn. */
function response(algorithm: SortingAlgorithm, stepCount: number): SortingStepsResponse {
  return { algorithm, input: { numbers: [] }, steps: [], step_count: stepCount } as unknown as SortingStepsResponse;
}

/** Runs the default comparison, Bubble, Selection, and Insertion Sort, with these step counts. */
async function compare(bubble: number, selection: number, insertion: number) {
  const counts: Partial<Record<SortingAlgorithm, number>> = { bubble_sort: bubble, selection_sort: selection, insertion_sort: insertion };
  vi.mocked(api.fetchSortingSteps).mockImplementation(async (_numbers, algorithm) => response(algorithm, counts[algorithm]!));
  render(<SortingComparison {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Run comparison" }));
  return screen.findByRole("img", { name: "Step count chart" });
}

function description(element: HTMLElement) {
  const id = element.getAttribute("aria-describedby");
  expect(id).toBeTruthy();
  return document.getElementById(id!)?.textContent;
}

function numbers(count: number) {
  return Array.from({ length: count }, (_, index) => index + 1);
}

beforeEach(() => {
  for (const mock of Object.values(api)) vi.mocked(mock).mockReset();
});

describe("Compare results", () => {
  it("shows each count in a card as a term and its value", async () => {
    await compare(120, 90, 40);
    const card = screen.getAllByRole("article").find((article) => within(article).queryByRole("heading", { name: "Insertion Sort" }))!;
    const term = within(card).getByText("Total steps");
    expect(term.tagName).toBe("DT");
    expect(term.nextElementSibling?.tagName).toBe("DD");
    expect(term.nextElementSibling?.textContent).toBe("40");
    expect(within(card).getByText("Fewest steps")).toBeTruthy();
  });
});

describe("Compare step count chart", () => {
  it("is described by a visible summary of every count and the fewest", async () => {
    const chart = await compare(120, 90, 40);
    expect(description(chart)).toBe("Bubble Sort took 120 steps, Selection Sort 90, and Insertion Sort 40. Insertion Sort took the fewest.");
    expect(screen.getByText(/took the fewest/).closest("[aria-live]")).toBeTruthy();
  });

  it("names every algorithm that ties for the fewest", async () => {
    const chart = await compare(40, 90, 40);
    expect(description(chart)).toBe("Bubble Sort took 40 steps, Selection Sort 90, and Insertion Sort 40. Bubble Sort and Insertion Sort tied for the fewest.");
  });
});

describe("Compare shared input", () => {
  it("states the count when every value fits", () => {
    render(<SortingComparison {...props} initialQuery={`numbers=${numbers(18).join(",")}`} />);
    expect(screen.getByText("18 values")).toBeTruthy();
    expect(screen.getByText(`[${numbers(18).join(", ")}]`)).toBeTruthy();
    expect(screen.queryByText(/^Showing/)).toBeNull();
  });

  it("says how many values it hides past the first 18", () => {
    render(<SortingComparison {...props} initialQuery={`numbers=${numbers(40).join(",")}`} />);
    expect(screen.getByText("Showing 18 of 40 values")).toBeTruthy();
    expect(screen.getByText(`[${numbers(18).join(", ")}, …]`)).toBeTruthy();
    expect(screen.queryByText("40 values")).toBeNull();
  });
});

describe("MetricTile", () => {
  it("renders its label and value as spans outside a description list", () => {
    render(<MetricTile label="Depth">3</MetricTile>);
    const label = screen.getByText("Depth");
    expect(label.tagName).toBe("SPAN");
    expect(label.nextElementSibling?.tagName).toBe("SPAN");
  });

  it("groups a dt and a dd directly under the list inside one", () => {
    const { container } = render(<dl><MetricTile inDescriptionList label="Swaps">7</MetricTile></dl>);
    const tile = container.querySelector("dl > div")!;
    expect([...tile.children].map((child) => `${child.tagName} ${child.textContent}`)).toEqual(["DT Swaps", "DD 7"]);
  });
});
