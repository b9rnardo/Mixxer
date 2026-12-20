import { it, expect } from "vitest";
import {
  circleScale,
  preempt,
  timeline,
  position,
  spanAt,
  cursorAt,
  indexAt,
  type Note,
} from "./timeline";
const head: Note = {
  start: 1000,
  end: 1800,
  x: 100,
  y: 220,
  path: [
    [100, 220],
    [150, 200],
    [200, 220],
  ],
  spans: 2,
  step: 0.5,
  spin: false,
  sounds: [["normal-hitnormal"], ["soft-hitclap"], ["normal-hitfinish"]],
  number: 1,
  color: 0,
};
const next: Note = {
  ...head,
  start: 2100,
  end: 2100,
  path: [],
  x: 400,
  number: 2,
};
const chart = {
  title: "test",
  cs: 4,
  ar: 8,
  leniency: 0.7,
  notes: [head, next],
};
it("uses AR to time entry and CS to scale objects", () => {
  expect([0, 5, 10].map(preempt)).toEqual([1800, 1200, 450]);
  expect(circleScale(5) * 64).toBeCloseTo(32, 1);
  const line = timeline(chart);
  expect(line.visible(249).last).toBe(-1);
  expect(line.visible(250).last).toBe(0);
  expect(line.visible(2151).first).toBe(1);
  expect(line.visible(1350).last).toBe(1);
});
it("uses distance along the curve, reverses motion and schedules all edges", () => {
  const { notes, events } = timeline(chart);
  expect(events.map((e) => e.start)).toEqual([
    1000, 1200, 1400, 1600, 1800, 2100,
  ]);
  expect(events[1].sounds).toEqual(["normal-slidertick"]);
  expect(events[2].sounds).toEqual(["soft-hitclap"]);
  expect(spanAt(head, 1410).span).toBe(1);
  expect(cursorAt(notes, 1200)).toEqual({ x: 150, y: 200 });
  expect(cursorAt(notes, 1400)).toEqual({ x: 200, y: 220 });
  expect(cursorAt(notes, 1600)).toEqual({ x: 150, y: 200 });
  expect(cursorAt(notes, 1800)).toEqual(position(head, 0));
  expect(cursorAt(notes, 2100)).toEqual({ x: 400, y: 220 });
  expect(indexAt(events, 2100)).toBe(5);
});
it("stacks coincident notes without modifying the source", () => {
  const { notes } = timeline({
    ...chart,
    notes: [next, { ...next, start: 2200, end: 2200 }],
  });
  expect(notes[0].x).toBeLessThan(notes[1].x);
  expect(next.x).toBe(400);
});

it("times followpoints from the repeat tail independently of circle visibility", () => {
  const line = timeline({ ...chart, ar: 10 });
  expect(line.visible(1248).last).toBe(0);
  const entering = line.follow(1248)[0];
  expect(entering).toMatchObject({
    age: 200,
    x: 140.5,
    y: 220,
    opacity: 0.5,
    size: 1.125,
  });
  expect(line.follow(1448)[0]).toMatchObject({ x: 148, size: 1, opacity: 1 });
  expect(line.follow(2048)[0]).toMatchObject({ x: 148, size: 1, opacity: 0.5 });
  expect(line.follow(2248)[0].x).toBe(180);
  expect(line.follow(2450)).toEqual([]);
  expect(line.follow(1248)[0]).toEqual(entering);
  const once = timeline({ ...chart, notes: [{ ...head, spans: 1 }, next] });
  expect(once.follow(1650)[0].x).toBe(248);
});
it("skips followpoints at combo boundaries, spinners and short jumps", () => {
  for (const n of [
    { ...next, number: 1 },
    { ...next, spin: true },
    { ...next, x: 180 },
  ])
    expect(timeline({ ...chart, notes: [head, n] }).follow(1700)).toEqual([]);
});

it("converts a kiai timestamp to the playhead and falls back to the approach", () => {
  const atKiai = timeline({ ...chart, kiai: 1800 });
  expect(atKiai.start + atKiai.cue).toBe(1800);
  for (const kiai of [undefined, null, -500, 2300]) {
    const fallback = timeline({ ...chart, kiai });
    expect(fallback.cue).toBeGreaterThanOrEqual(0);
    expect(fallback.start + fallback.cue).toBeLessThan(head.start);
  }
  const zero = timeline({
    ...chart,
    kiai: 0,
    notes: [{ ...next, start: 0, end: 0 }],
  });
  expect(zero.start + zero.cue).toBe(0);
});
