import { it, expect } from "vitest";
import { hueOf, hueColor } from "./color";

it("reads the destination hue independently of brightness and saturation", () => {
  for (const color of ["#0000ff", "#3434ab", "#fefeff"])
    expect(hueOf(color)).toBe(240);
  for (const color of ["#000000", "#808080", "#ffffff"])
    expect(hueOf(color)).toBeNull();
});
it("keeps the hue slider and hex picker in sync across the red boundary", () => {
  for (let hue = 0; hue < 360; hue++) expect(hueOf(hueColor(hue))).toBe(hue);
});
