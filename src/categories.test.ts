import { it, expect } from "vitest";
import {
  catalog,
  category,
  filterSections,
  groupSections,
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

it("groups digit and image variants once in gameplay order", () => {
  expect(sections.map((s) => s.name)).toEqual([
    "hitcircle",
    "defaults",
    "cursor",
    "sliders",
  ]);
  expect(sections[1].keys).toEqual(["digit/0", "digit/9"]);
  expect(sections[3].keys).toEqual([
    "image/sliderb2",
    "image/sliderb10",
    "image/sliderscorepoint",
  ]);
  expect(category("image/selection-mod-hardrock")).toBe("mods");
  expect(category("image/scorebar-colour-1")).toBe("health bar");
  expect(category("sound/menuhit")).toBe("clicks");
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
    "playfield",
    "multiplayer",
    "hovers",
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
    groups: { "image/font/my-0": "score", "image/notes/left": "mania notes" },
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
  expect(keys("extra images")).toBeUndefined();
  expect(keys("extra sounds")).toBeUndefined();
  expect(catalog([skin], "hitsounds")).toEqual([
    { name: "extra sounds", keys: ["sound/extras/normal-hitnormal"] },
  ]);
  expect(keys("score")).toEqual(["image/font/my-0"]);
  expect(keys("leaderboard numbers")).toEqual(["image/scoreentry-1"]);
  expect(keys("mania notes")).toEqual(["image/notes/left"]);
  expect(keys("hit results")).toEqual(["image/particle100"]);
  expect(keys("ranking")).toEqual(["image/rank-forum"]);
  expect(keys("other images")).toBeUndefined();
  expect(sections.flatMap((s) => s.keys).sort()).toEqual(
    skin.items
      .filter(
        (k) =>
          !k.startsWith("sound/") &&
          (!category(k).includes("extra") || Object.hasOwn(skin.groups, k)),
      )
      .sort(),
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

it("keeps controls, gameplay cues and alternate files out of replace all hitsounds", () => {
  const sounds = [
    "normal-hitclap",
    "drum-sliderslide",
    "sliderbar",
    "count1s",
    "comboburst-2",
    "seeya",
    "key-press-2",
    "normal-hitclap-spare",
    "backup/normal-hitnormal",
  ].map((x) => "sound/" + x);
  const skin = { ...base, items: sounds };
  expect(catalog([skin])).toEqual([]);
  const groups = groupSections(catalog([skin], "hitsounds"));
  expect(groups.find((g) => g.name === "gameplay hitsounds")?.keys).toEqual([
    "sound/normal-hitclap",
    "sound/drum-sliderslide",
  ]);
  expect(groups.find((g) => g.name === "interface sounds")?.keys).toContain(
    "sound/sliderbar",
  );
  expect(groups.find((g) => g.name === "gameplay effects")?.keys).toEqual([
    "sound/count1s",
    "sound/comboburst-2",
  ]);
  expect(groups.flatMap((g) => g.keys).sort()).toEqual(sounds.sort());
});

it("preserves separate groups for ranked results, mode sprites and countdown", () => {
  for (const [stem, expected] of Object.entries({
    count2: "countdown",
    "comboburst-12": "playfield",
    "ranking-sh-small": "grades",
    "ranking-perfect": "ranking",
    "inputoverlay-key": "key counter",
    "targetoverlay-pt-4": "target practice",
    "fruit-pear-overlay": "catch fruits",
    "comboburst-fruits-0": "catch playfield",
    "taikobigcircleoverlay-2": "taiko notes",
    "taiko-hit300k-1": "taiko results",
    pippidonidle12: "taiko pippidon",
    "mania-notesh-1": "mania notes",
    "mania-key2d": "mania keys",
    "lightingl-1": "mania stage",
    "mania-hit300g": "mania results",
    "spinner-top-large": "extra images",
    "selection-mods-spare": "extra images",
    "scorebar-bg-test": "extra images",
  }))
    expect(category("image/" + stem), stem).toBe(expected);
});

it("filters song select parts by name and lists shared images just once", () => {
  const items = [
    "star",
    "star2",
    "menu-button-background",
    "menu-back-1",
    "selection-options-over",
    "mode-osu-small",
    "songselect-top",
  ].map((s) => "image/" + s);
  const groups = catalog([
    { ...base, items },
    { ...donor, items },
  ]);
  expect(groups).toHaveLength(1);
  expect(groups[0].keys).toHaveLength(items.length);
  expect(filterSections(groups, "all", "carousel", "default")[0].keys).toEqual([
    "image/menu-button-background",
    "image/star",
    "image/star2",
  ]);
  expect(
    filterSections(groups, "song select", "mode indicators", "default")[0].keys,
  ).toEqual(["image/mode-osu-small"]);
});

it("keeps gameplay hitsounds separate from modes, effects and UI, even when searching", () => {
  const items = [
    "normal-hitnormal",
    "soft-hitfinish",
    "drum-hitclap",
    "normal-slidertick",
    "spinnerbonus-max",
    "spinnerspin",
    "nightcore-hat",
    "taiko-drum-hitclap",
    "menuhit",
    "combobreak",
    "count2s",
    "back-button-click",
  ].map((k) => "sound/" + k);
  const list = catalog(
    [
      { ...base, items },
      { ...donor, items },
    ],
    "hitsounds",
  );
  const groups = groupSections(list);
  expect(groups.map((g) => g.name)).toEqual([
    "gameplay hitsounds",
    "gameplay effects",
    "interface sounds",
    "modes & mods",
  ]);
  expect(groups[0].children.map((g) => g.name)).toEqual([
    "normal",
    "soft",
    "drum",
    "sliders",
    "spinner",
  ]);
  expect(groups[0].keys).toEqual(items.slice(0, 6));
  expect(groups.flatMap((g) => g.keys).sort()).toEqual([...items].sort());
  expect(
    filterSections(list, "all", "hitsounds", "default").flatMap((s) => s.keys),
  ).toEqual(items.slice(0, 6));
  expect(
    filterSections(list, "gameplay hitsounds", "clap", "default").flatMap(
      (s) => s.keys,
    ),
  ).toEqual(["sound/drum-hitclap"]);
});

it("groups gameplay graphics separately from the cursor, HUD and menus", () => {
  const list = catalog([
    base,
    donor,
    {
      ...base,
      items: ["image/score-1", "image/selection-mod-hardrock", "image/star"],
    },
  ]);
  const groups = groupSections(list);
  expect(groups.map((g) => g.name)).toEqual([
    "gameplay",
    "cursor",
    "hud",
    "song select",
    "interface",
  ]);
  expect(groups[0].children.map((g) => g.name)).toEqual([
    "hitcircle",
    "defaults",
    "sliders",
  ]);
  expect(groups[3].children[0].name).toBe("carousel");
  expect(
    filterSections(list, "gameplay", "default-9", "default").flatMap(
      (s) => s.keys,
    ),
  ).toEqual(["digit/9"]);
});

it("keeps the other modes nested and selects each file once", () => {
  const list = catalog([
    {
      ...base,
      items: [
        "image/mania-note1",
        "image/mania-key1",
        "image/taiko-roll-end",
        "image/fruit-grapes",
        "image/misc",
        "image/backup/fruit-grapes",
      ],
    },
  ]);
  const [other] = groupSections(list);
  expect(other.name).toBe("other modes");
  expect(other.keys).toHaveLength(4);
  expect(other.children.map((c) => c.name)).toEqual([
    "mania",
    "taiko",
    "catch",
  ]);
  expect(other.children[0].children.map((c) => c.name)).toEqual([
    "mania keys",
    "mania notes",
  ]);
  expect(filterSections(list, "other modes", "grapes", "default")).toEqual([
    { name: "catch fruits", keys: ["image/fruit-grapes"] },
  ]);
});
