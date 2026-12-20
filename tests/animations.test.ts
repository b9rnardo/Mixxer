import { it, expect } from "vitest";
import { groupAnimations, filePlan, firstFrame } from "../src/animations";
import { catalog } from "../src/categories";
import { initial, patch, type Skin } from "../src/model";
import { mixSource } from "../src/mix";

function skin(id: number, names: string[], groups?: Skin["groups"]) {
  return groupAnimations({
    id,
    name: "skin " + id,
    count: names.length,
    items: names.map((s) => "image/" + s),
    prefix: "default",
    combo: "#ffffff",
    groups,
  });
}

it("groups actual sequences in numeric order and keeps independent graphics separate", () => {
  const s = skin(
    0,
    [
      "hit0-10",
      "hit0",
      "hit0-2",
      "hit0-0",
      "hit0-1",
      "hit100k-0",
      "sliderb10",
      "sliderb1",
      "sliderb-nd",
      "pippidonidle0",
      "menu-back-1",
      "menu-back-0",
      "score-1",
      "score-0",
      "combo-2",
      "scoreentry-3",
      "target-pt-1",
      "target-pt-2",
      "extras/hit0-0",
      "extras/hit0-1",
      "n/blue-1",
      "n/blue-0",
    ],
    { "image/n/blue-0": "mania notes", "image/n/blue-1": "mania notes" },
  );
  expect(s.animations?.["image/hit0"].frames).toEqual([
    "image/hit0-0",
    "image/hit0-1",
    "image/hit0-2",
    "image/hit0-10",
  ]);
  expect(firstFrame(s, "image/sliderb")).toBe("image/sliderb1");
  expect(s.items).toEqual(
    [
      "hit0",
      "hit100k",
      "sliderb",
      "sliderb-nd",
      "pippidonidle",
      "menu-back",
      "score-1",
      "score-0",
      "combo-2",
      "scoreentry-3",
      "target-pt-1",
      "target-pt-2",
      "extras/hit0-0",
      "extras/hit0-1",
      "n/blue",
    ].map((n) => "image/" + n),
  );
  expect(catalog([s]).find((g) => g.name === "mania notes")?.keys).toEqual([
    "image/n/blue",
  ]);
});

it("replaces the whole sequence on every swap, including static fallbacks and a previous longer donor", () => {
  const base = skin(0, ["hit0", "hit0-0", "hit0-1", "hit0-2", "hit100-0"]);
  const short = skin(1, ["hit0-0", "hit0-1"]);
  const long = skin(2, ["hit0-0", "hit0-1", "hit0-2", "hit0-3"]);
  const still = skin(3, ["hit0"]);
  const lib = [base, short, long, still];
  const key = ["image/hit0"];
  const previous = mixSource(initial(base), base, long, key);
  const replaced = mixSource(previous, base, short, key);
  expect(filePlan(replaced, lib).edits).toEqual({
    "image/hit0": { source: 1, removed: true },
    "image/hit0-0": { source: 1 },
    "image/hit0-1": { source: 1 },
    "image/hit0-2": { source: 1, removed: true },
  });
  expect(
    filePlan(patch(replaced, key, { light: 14 }), lib).edits["image/hit0-1"],
  ).toEqual({ source: 1, light: 14 });
  expect(filePlan(mixSource(replaced, base, still, key), lib).edits).toEqual({
    "image/hit0": { source: 3 },
    "image/hit0-0": { source: 3, removed: true },
    "image/hit0-1": { source: 3, removed: true },
    "image/hit0-2": { source: 3, removed: true },
  });
  expect(filePlan(mixSource(replaced, base, null, key), lib)).toEqual(
    initial(base),
  );
  expect(
    filePlan(mixSource(initial(still), still, short, key), lib).edits[
      "image/hit0"
    ].removed,
  ).toBe(true);
  expect(
    filePlan(mixSource(initial(short), short, base, key), lib).edits[
      "image/hit0"
    ],
  ).toEqual({ source: 0 });
  expect(
    filePlan(mixSource(initial(base), base, short, ["image/hit100"]), lib)
      .edits["image/hit100-0"].removed,
  ).toBe(true);
});
