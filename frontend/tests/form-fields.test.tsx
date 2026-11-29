import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { InputField, labelOptions, presetOptions, SelectField } from "@/components/ui-primitives";

type Shape = "circle" | "square";
const SHAPES = labelOptions<Shape>({ circle: "Circle", square: "Square" });

/** The text of the element that `aria-describedby` points at, or null without one. */
function description(control: HTMLElement) {
  const id = control.getAttribute("aria-describedby");
  return id === null ? null : document.getElementById(id)!.textContent;
}

describe("labelOptions", () => {
  it("turns a labels record into options in key order", () => {
    expect(SHAPES).toEqual([
      { label: "Circle", value: "circle" },
      { label: "Square", value: "square" },
    ]);
  });
});

describe("presetOptions", () => {
  it("chooses each preset by its id", () => {
    expect(presetOptions([{ id: "small", label: "Small" }])).toEqual([{ label: "Small", value: "small" }]);
  });
});

describe("SelectField", () => {
  it("is named by its label and lists its options", () => {
    render(<SelectField label="Shape" options={SHAPES} value="square" onChange={() => {}} />);
    const select = screen.getByRole("combobox", { name: "Shape" }) as HTMLSelectElement;
    expect(select.value).toBe("square");
    expect([...select.options].map((option) => [option.value, option.text])).toEqual([["circle", "Circle"], ["square", "Square"]]);
  });

  it("passes the chosen value to onChange", () => {
    const onChange = vi.fn<(value: Shape) => void>();
    render(<SelectField label="Shape" options={SHAPES} value="circle" onChange={onChange} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Shape" }), { target: { value: "square" } });
    expect(onChange).toHaveBeenCalledWith("square");
  });

  it("shows a disabled placeholder first while no option is chosen", () => {
    render(<SelectField label="Preset" options={SHAPES} placeholder="Choose a preset" value="" onChange={() => {}} />);
    const select = screen.getByRole("combobox", { name: "Preset" }) as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(select.options[0].text).toBe("Choose a preset");
    expect(select.options[0].disabled).toBe(true);
    expect(select.options).toHaveLength(3);
  });

  it("forwards disabled", () => {
    render(<SelectField disabled label="Shape" options={SHAPES} value="circle" onChange={() => {}} />);
    expect((screen.getByRole("combobox", { name: "Shape" }) as HTMLSelectElement).disabled).toBe(true);
  });

  it("is described by its message only while it has one, and invalid only with an error", () => {
    const { rerender } = render(<SelectField label="Shape" options={SHAPES} value="circle" onChange={() => {}} />);
    const select = screen.getByRole("combobox", { name: "Shape" });
    expect(description(select)).toBeNull();
    expect(select.getAttribute("aria-invalid")).toBeNull();

    rerender(<SelectField helperText="Pick any shape." label="Shape" options={SHAPES} value="circle" onChange={() => {}} />);
    expect(description(select)).toBe("Pick any shape.");
    expect(select.getAttribute("aria-invalid")).toBeNull();

    rerender(<SelectField error="Squares only." helperText="Pick any shape." label="Shape" options={SHAPES} value="circle" onChange={() => {}} />);
    expect(description(select)).toBe("Squares only.");
    expect(screen.getByRole("alert").id).toBe(select.getAttribute("aria-describedby"));
    expect(select.getAttribute("aria-invalid")).toBe("true");
  });
});

describe("InputField", () => {
  it("is named by its label and forwards the input's props", () => {
    const onBlur = vi.fn();
    const onChange = vi.fn();
    render(<InputField label="Random values" max={40} min={5} placeholder="10" type="number" value="12" onBlur={onBlur} onChange={onChange} />);
    const input = screen.getByRole("spinbutton", { name: "Random values" }) as HTMLInputElement;
    expect([input.type, input.min, input.max, input.placeholder, input.value]).toEqual(["number", "5", "40", "10", "12"]);

    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it("has no description or invalid state without a message", () => {
    render(<InputField label="Node ID" value="" onChange={() => {}} />);
    const input = screen.getByRole("textbox", { name: "Node ID" });
    expect(description(input)).toBeNull();
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("is described by its helper text, then by its error, which marks it invalid", () => {
    const { rerender } = render(<InputField helperText="Use an integer target." label="Target" value="4" onChange={() => {}} />);
    const input = screen.getByRole("textbox", { name: "Target" });
    expect(description(input)).toBe("Use an integer target.");
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(input.className).not.toContain("border-rose-300");

    rerender(<InputField error="Enter a whole number." helperText="Use an integer target." label="Target" value="4.5" onChange={() => {}} />);
    expect(description(input)).toBe("Enter a whole number.");
    expect(screen.getByRole("alert").id).toBe(input.getAttribute("aria-describedby"));
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.className).toContain("border-rose-300");
  });

  it("can be invalid while its message stays helper text", () => {
    render(<InputField helperText="Use a table size from 2 to 31." invalid label="Table size" value="3" onChange={() => {}} />);
    const input = screen.getByRole("textbox", { name: "Table size" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(description(input)).toBe("Use a table size from 2 to 31.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("gives each field its own message id unless one is passed", () => {
    render(<>
      <InputField helperText="First." label="First" value="" onChange={() => {}} />
      <InputField helperText="Second." label="Second" value="" onChange={() => {}} />
      <InputField helperText="Third." label="Third" messageId="third-message" value="" onChange={() => {}} />
    </>);
    const [first, second, third] = screen.getAllByRole("textbox");
    expect(first.getAttribute("aria-describedby")).not.toBe(second.getAttribute("aria-describedby"));
    expect([description(first), description(second)]).toEqual(["First.", "Second."]);
    expect(third.getAttribute("aria-describedby")).toBe("third-message");
    expect(description(third)).toBe("Third.");
  });
});
