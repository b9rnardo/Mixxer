import { expect, it } from "vitest";
import { trailAt } from "./trail";
const move = (t: number) => ({ x: t, y: 0 });
it("uses a 60 Hz sample grid and a 150 ms fade without cursormiddle", () => {
  const points = trailAt(1001, move, false, 64);
  expect(points).toHaveLength(9);
  expect(points[8].time).toBeCloseTo(1000);
  expect(points[1].x - points[0].x).toBeCloseTo(1000 / 60);
  expect(
    points.every((p) => p.opacity > 0 && p.opacity <= 1 && p.time >= 851),
  ).toBe(true);
  expect(points[0].opacity).toBeLessThan(points[8].opacity);
  expect(trailAt(1008, move, false, 64).map((p) => p.x)).toEqual(
    points.map((p) => p.x),
  );
});
it("spaces continuous trails by texture width, fades at rest and reconstructs after a seek", () => {
  const points = trailAt(1000, move, true, 25);
  expect(points.at(-1)?.x).toBeCloseTo(990);
  expect(points[1].x - points[0].x).toBeCloseTo(10);
  expect(points[0].time).toBeGreaterThanOrEqual(500);
  expect(trailAt(5000, () => ({ x: 1, y: 1 }), true, 25)).toEqual([]);
  expect(trailAt(5000, () => ({ x: 1, y: 1 }), false, 25)).toEqual([]);
  expect(trailAt(1000, move, true, 25)).toEqual(points);
});
