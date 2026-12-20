import { it, expect } from "vitest";
import { initial, patch, resetColor } from "./model";
it("keeps unrelated edits while batching, then restores base", () => {
  const keys = ["sound/soft-hitclap", "sound/drum-hitnormal"];
  const first = patch(initial(), keys, { source: 1, pitch: -3 });
  const next = patch(first, [keys[0]], { speed: 120 });
  expect(next.edits[keys[0]]).toEqual({ pitch: -3, speed: 120, source: 1 });
  expect(next.edits[keys[1]]).toEqual(first.edits[keys[0]]);
  expect(patch(next, keys, { source: 0, pitch: 0, speed: 100 })).toEqual(
    initial(),
  );
});
it("applies a color to the batch and keeps its source when cleared", () => {
  const keys = ["image/sliderstartcircleoverlay", "image/hitcircle"];
  const start = patch(initial(), keys, { source: 1 });
  const result = patch(start, keys, {
    target: "#ffaabb",
    saturation: 25,
    light: -50,
  });
  expect(result.edits[keys[1]].target).toBe("#ffaabb");
  expect(patch(result, keys, resetColor)).toEqual(start);
});

it("adjusts saturation independently of the target hue", () => {
  const keys = ["image/cursor"];
  const changed = patch(initial(), keys, { saturation: -40 });
  expect(changed.edits[keys[0]]).toEqual({ saturation: -40 });
  expect(patch(changed, keys, { saturation: 0 })).toEqual(initial());
});
