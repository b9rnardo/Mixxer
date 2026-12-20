import { it, expect } from "vitest";
import { initial, patch, type Skin } from "../src/model";
import { catalog, sourceSummary } from "../src/categories";
import { groupKeys, mixSource, unitKeys, unitScope } from "../src/mix";

const base: Skin = {
  id: 0,
  name: "base",
  prefix: "default",
  count: 5,
  combo: "#ff7000",
  items: [
    "image/hitcircle",
    "image/hitcircleoverlay",
    "digit/0",
    "image/hit50-0",
    "image/hit50-1",
  ],
  config: { HitCircleOverlap: "5", HitCircleOverlayAboveNumber: "1" },
};
const donor: Skin = {
  ...base,
  name: "blue",
  id: 1,
  items: [
    "image/hitcircle",
    "digit/0",
    "digit/1",
    "image/hit50",
    "image/hit100",
    "image/backup/hitcircleoverlay",
  ],
  config: { HitCircleOverlap: "-4" },
};
const lib = [base, donor];
const sections = catalog(lib);
it("changes circles with digits and config without retaining old overlays", () => {
  const group = sections[0];
  const keys = groupKeys(group, sections);
  expect(keys).toEqual([
    "image/hitcircle",
    "image/hitcircleoverlay",
    "digit/0",
    "digit/1",
  ]);
  const mixed = mixSource(initial(base), base, donor, keys, group.name);
  expect(mixed.ini).toEqual({
    HitCircleOverlap: "-4",
    HitCircleOverlayAboveNumber: "",
  });
  expect(mixed.edits["image/hitcircleoverlay"]).toEqual({
    source: 1,
    removed: true,
  });
  expect(mixed.edits["digit/1"]).toEqual({ source: 1 });
  expect(sourceSummary(mixed, keys, lib)).toBe("blue");
  expect(mixSource(mixed, base, null, keys, group.name)).toEqual(initial(base));
  expect(
    patch(mixed, ["image/hitcircleoverlay"], { source: 0 }).edits[
      "image/hitcircleoverlay"
    ],
  ).toBeUndefined();
});
it("switches a whole animation to static and back without affecting other results", () => {
  const group = sections.find((s) => s.name === "hit results")!;
  const keys = unitKeys(group, "image/hit50-1");
  expect(keys).toEqual(["image/hit50", "image/hit50-0", "image/hit50-1"]);
  expect(unitKeys(group, "image/hit50")).toEqual(keys);
  const mixed = mixSource(initial(base), base, donor, keys);
  expect(mixed.edits["image/hit50-1"].removed).toBe(true);
  expect(mixed.edits["image/hit50"].source).toBe(1);
  expect(mixed.edits["image/hit100"]).toBeUndefined();
  expect(mixSource(mixed, base, base, keys)).toEqual(initial(base));
});

it("keeps single circle layers independent even when no other layer exists", () => {
  const plan = {
    ...initial(base),
    ini: { HitCircleOverlap: "19", HitCircleOverlayAboveNumber: "0" },
    edits: { "digit/0": { source: 1 } },
  };
  for (const key of ["image/hitcircle", "image/hitcircleoverlay"]) {
    for (const section of [sections[0], { name: "hitcircle", keys: [key] }]) {
      const { keys, group } = unitScope(section, key);
      expect(keys).toEqual([key]);
      expect(group).toBeUndefined();
      const mixed = mixSource(plan, base, donor, keys, group);
      expect(mixed.ini).toEqual(plan.ini);
      expect(mixed.edits["digit/0"]).toEqual(plan.edits["digit/0"]);
      expect(mixSource(mixed, base, null, keys, group)).toEqual(plan);
    }
  }
});
