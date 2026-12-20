import { it, expect } from "vitest";
import {
  catalog,
  category,
  filterSections,
  matches,
  sourceSummary,
} from "./categories";
import { initial, patch } from "./model";
const base = {
  id: 0,
  name: "base",
  prefix: "font/n",
  combo: "#ffffff",
  count: 6,
  items: [
    "digit/9",
    "image/cursor",
    "image/hitcircleoverlay",
    "image/hitcircle",
    "digit/0",
    "sound/normal-hitnormal",
  ],
};
const donor = {
  ...base,
  id: 1,
  name: "donor",
  items: [
    "digit/0",
    "image/hitcircle",
    "image/sliderscorepoint",
    "image/sliderb10",
    "image/sliderb2",
  ],
};
const sections = catalog([base, donor]);

it("groups digits, sound and image variants once in gameplay order", () => {
  expect(sections.map((s) => s.name)).toEqual([
    "hitcircle",
    "defaults",
    "cursor",
    "sliders",
    "hitsounds",
  ]);
  expect(sections[1].keys).toEqual(["digit/0", "digit/9"]);
  expect(sections[3].keys).toEqual([
    "image/sliderb2",
    "image/sliderb10",
    "image/sliderscorepoint",
  ]);
  expect(category("image/selection-mod-hardrock")).toBe("mods");
  expect(category("image/scorebar-colour-1")).toBe("health bar");
  expect(category("sound/menuhit")).toBe("interface sounds");
});
it("narrows category changes to matches and keeps missing files", () => {
  const keys = sections[0].keys;
  const plan = patch(initial(base), matches(keys, donor), { source: 1 });
  expect(sourceSummary(plan, keys, [base, donor])).toBe("mixed");
  expect(plan.edits).toEqual({ "image/hitcircle": { source: 1 } });
  expect(patch(plan, keys, null)).toEqual(initial(base));
});
it("finds custom prefixes, standard names, categories and individual elements", () => {
  const search = (q: string) =>
    filterSections(sections, "all", q, base.prefix).flatMap((s) => s.keys);
  expect(search("Defaults")).toEqual(["digit/0", "digit/9"]);
  expect(search("font/n-9")).toEqual(["digit/9"]);
  expect(search("default-9")).toEqual(["digit/9"]);
  expect(search("overlay")).toEqual(["image/hitcircleoverlay"]);
  expect(filterSections(sections, "defaults", "overlay", base.prefix)).toEqual(
    [],
  );
});

it("organizes audio by sample set and purpose without dropping or duplicating sounds", () => {
  const clips = [
    "normal-hitnormal",
    "soft-hitwhistle",
    "drum-hitfinish",
    "normal-slidertick",
    "soft-sliderslide",
    "spinnerspin",
    "nightcore-hat",
    "combobreak",
    "menuclick",
    "match-start",
    "taiko-normal-hitnormal",
    "misc",
  ].map((k) => "sound/" + k);
  const audio = catalog(
    [{ ...base, items: [...clips, "image/sliderb"] }],
    "hitsounds",
  );
  expect(audio.map((s) => s.name)).toEqual([
    "normal",
    "soft",
    "drum",
    "sliders",
    "taiko",
    "spinner",
    "nightcore",
    "gameplay",
    "multiplayer",
    "menu",
    "other sounds",
  ]);
  expect(audio.find((s) => s.name === "sliders")?.keys).toEqual(
    clips.slice(3, 5),
  );
  expect(audio.flatMap((s) => s.keys).sort()).toEqual(clips.sort());
});

it("uses mix categories for colors and leaves out sounds", () => {
  const colors = catalog([base, donor], "colors");
  expect(colors).toEqual(sections.slice(0, 4));
  expect(
    filterSections(colors, "defaults", "font/n-9", base.prefix)[0].keys,
  ).toEqual(["digit/9"]);
});

it("separates unused variants and preserves configured gameplay paths", () => {
  const skin = {
    ...base,
    groups: { "image/font/my-0": "score", "image/notes/left": "mania" },
    items: [
      "image/hitcircle",
      "image/hitcircleoverlay",
      "image/hitcircleselect",
      "image/hitcircleoverlay-0",
      "image/hitcircle copy",
      "image/alt/hitcircleoverlay",
      "image/extra/scorebar-colour-1",
      "image/scoreentry-1",
      "image/font/my-0",
      "image/notes/left",
      "image/particle100",
      "image/rank-forum",
      "sound/extras/normal-hitnormal",
    ],
  };
  const sections = catalog([skin]);
  const keys = (name: string) => sections.find((s) => s.name === name)?.keys;
  expect(keys("hitcircle")).toEqual([
    "image/hitcircle",
    "image/hitcircleoverlay",
  ]);
  expect(keys("editor")).toEqual(["image/hitcircleselect"]);
  expect(keys("extra images")).toHaveLength(4);
  expect(keys("extra sounds")).toEqual(["sound/extras/normal-hitnormal"]);
  expect(keys("score")).toEqual(["image/font/my-0", "image/scoreentry-1"]);
  expect(keys("mania")).toEqual(["image/notes/left"]);
  expect(keys("hit results")).toEqual(["image/particle100"]);
  expect(keys("ranking")).toEqual(["image/rank-forum"]);
  expect(keys("other images")).toBeUndefined();
  expect(sections.flatMap((s) => s.keys).sort()).toEqual(
    [...skin.items].sort(),
  );
});

it("includes navigation controls in song select and separates actual mod icons", () => {
  for (const stem of [
    "menu-back",
    "menu-back-0",
    "selection-mode",
    "selection-mods",
    "selection-options",
    "selection-random",
    "menu-button-background",
  ]) {
    expect(category("image/" + stem)).toBe("song select");
  }
  expect(category("image/selection-mod-hardrock")).toBe("mods");
  expect(category("image/backup/menu-back")).toBe("extra images");
});
