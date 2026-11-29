import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MetricTile } from "@/components/ui-primitives";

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
