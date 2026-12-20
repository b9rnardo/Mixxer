// Beatmap time is in milliseconds. Coordinates and distances use a 512 × 384 playfield.
export type Point = { x: number; y: number };
export type Note = Point & {
  start: number;
  end: number;
  number: number;
  color: number;
  spin: boolean;
  spans: number;
  step: number;
  path: [number, number][];
  sounds: string[][];
};
export type Chart = {
  kiai?: number | null;
  ar: number;
  cs: number;
  leniency: number;
  notes: Note[];
};
export const clamp = (n: number) => Math.max(0, Math.min(n, 1));
export const preempt = (ar: number) => 1200 + (5 - ar) * (ar > 5 ? 150 : 120);
export const circleScale = (cs: number) =>
  (1 - 0.14 * (cs - 5)) * 0.5 * 1.00041;
export function position(n: Note, progress: number): Point {
  if (!n.path.length) return { x: n.x, y: n.y };
  const f = clamp(progress) * (n.path.length - 1),
    a = Math.floor(f),
    b = Math.ceil(f),
    u = f - a;
  return {
    x: n.path[a][0] * (1 - u) + n.path[b][0] * u,
    y: n.path[a][1] * (1 - u) + n.path[b][1] * u,
  };
}
export function spanAt(n: Note, time: number) {
  const phase =
    n.spans * clamp((time - n.start) / Math.max(0.001, n.end - n.start));
  const span = Math.min(n.spans - 1, Math.floor(phase));
  const progress = phase - span;
  return { span, progress, distance: span % 2 ? 1 - progress : progress };
}
function spot(n: Note, t: number) {
  if (n.spin) {
    const theta = (t - n.start) * 0.037;
    return { x: 256 + 78 * Math.cos(theta), y: 192 + 78 * Math.sin(theta) };
  }
  return position(n, spanAt(n, t).distance);
}
export function indexAt(notes: { start: number }[], time: number) {
  let lo = 0,
    hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (notes[mid].start <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
export function cursorAt(notes: Note[], t: number) {
  const i = indexAt(notes, t),
    n = notes[i],
    next = notes[i + 1];
  if (n && t <= n.end) return spot(n, t);
  const from = n ? spot(n, n.end) : { x: 256, y: 192 };
  if (!next) return from;
  const to = spot(next, next.start);
  const duration = Math.min(420, next.start - (n?.end ?? -Infinity));
  const u = clamp(1 - (next.start - t) / Math.max(1, duration));
  const ease = u * u * (3 - 2 * u),
    bend = 0.38 * u * (1 - u);
  return {
    x: from.x + (to.x - from.x) * ease + (to.y - from.y) * bend,
    y: from.y + (to.y - from.y) * ease - (to.x - from.x) * bend,
  };
}
const close = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 3;
function stack(notes: Note[], window: number, scale: number) {
  const heights = new Int32Array(notes.length);
  for (let i = notes.length - 1; i > 0; i--) {
    if (notes[i].spin || heights[i] !== 0) continue;
    let top = i;
    for (let j = i - 1; j >= 0 && j >= i - 256; j--) {
      const n = notes[j];
      if (n.spin) continue;
      if (notes[top].start - n.end > window) break;
      const tail = position(n, n.spans % 2);
      if (!notes[i].path.length && n.path.length && close(tail, notes[top])) {
        const offset = heights[top] - heights[j] + 1;
        for (let k = j + 1; k <= i; k++)
          if (close(tail, notes[k])) heights[k] -= offset;
        break;
      }
      if (close(notes[i].path.length ? tail : n, notes[top])) {
        heights[j] = heights[top] + 1;
        top = j;
      }
    }
  }
  return notes.map((n, i) => {
    const offset = -6.4 * scale * heights[i];
    if (!offset) return n;
    return {
      ...n,
      x: n.x + offset,
      y: n.y + offset,
      path: n.path.map(([x, y]): [number, number] => [x + offset, y + offset]),
    };
  });
}
export function ticks(n: Note) {
  const result: number[] = [];
  if (n.step > 0 && n.end > n.start) {
    const limit = 1 - (10 * n.spans) / (n.end - n.start);
    for (let f = n.step; f < limit && result.length < 100; f += n.step)
      result.push(f);
  }
  return result;
}
type FollowPoint = Point & {
  start: number;
  dx: number;
  dy: number;
  angle: number;
};
const followFade = 400;
function connections(notes: Note[], early: number) {
  const lead = 800 * Math.min(1, early / 450);
  const points: FollowPoint[] = [];
  for (let i = 1; i < notes.length; i++) {
    const prev = notes[i - 1],
      next = notes[i];
    if (prev.spin || next.spin || next.number === 1) continue;
    const tail = position(prev, prev.spans % 2);
    const dx = next.x - tail.x,
      dy = next.y - tail.y;
    const distance = Math.floor(Math.hypot(dx, dy)),
      angle = Math.atan2(dy, dx);
    for (let d = 48; d < Math.min(distance - 32, 1600); d += 32) {
      const f = d / distance;
      points.push({
        x: tail.x + f * dx,
        y: tail.y + f * dy,
        dx,
        dy,
        angle,
        start: prev.end + f * (next.start - prev.end) - lead,
      });
    }
  }
  points.sort((a, b) => a.start - b.start);
  // A point can be visible before the next circle or after the previous one expires.
  return (time: number) => {
    const last = indexAt(points, time);
    const result = [];
    for (
      let i = indexAt(points, time - lead - followFade) + 1;
      i <= last;
      i++
    ) {
      const point = points[i],
        age = time - point.start;
      const remaining = (1 - clamp(age / followFade)) ** 2;
      result.push({
        x: point.x - point.dx * 0.1 * remaining,
        y: point.y - point.dy * 0.1 * remaining,
        angle: point.angle,
        age,
        size: 1 + 0.5 * remaining,
        opacity: clamp(age / followFade) * clamp(1 - (age - lead) / followFade),
      });
    }
    return result;
  };
}
export function timeline(chart: Chart) {
  const scale = circleScale(chart.cs),
    early = preempt(chart.ar);
  const notes = stack(chart.notes, chart.leniency * early, scale);
  const start = notes[0].start - early,
    events: { start: number; sounds: string[]; score: number }[] = [];
  let end = start;
  const endings: number[] = [];
  for (const n of notes) {
    end = Math.max(end, n.end);
    endings.push(end);
    if (n.path.length) {
      for (let k = 0; k <= n.spans; k++) {
        events.push({
          start: n.start + ((n.end - n.start) * k) / n.spans,
          sounds: n.sounds[k] ?? n.sounds[0] ?? [],
          score: k === n.spans ? 300 : 30,
        });
        if (k < n.spans)
          for (const f of ticks(n)) {
            const bank = (n.sounds[k]?.[0] ?? "normal").split("-")[0];
            events.push({
              start:
                n.start +
                ((n.end - n.start) * (k + (k % 2 ? 1 - f : f))) / n.spans,
              sounds: [bank + "-slidertick"],
              score: 10,
            });
          }
      }
    } else events.push({ start: n.end, sounds: n.sounds[0] ?? [], score: 300 });
  }
  events.sort((a, b) => a.start - b.start);
  let total = 0;
  for (const e of events) {
    total += e.score;
    e.score = total;
  }
  // Chart timestamps are absolute, while the scrubber starts at preempt.
  const cue =
    chart.kiai != null && chart.kiai >= start && chart.kiai <= end
      ? chart.kiai - start
      : Math.min(early * 0.66, 550);
  end += 450;
  function visible(t: number) {
    let a = 0,
      b = notes.length;
    while (a < b) {
      const mid = (a + b) >>> 1;
      if (endings[mid] < t - 350) a = mid + 1;
      else b = mid;
    }
    return { first: a, last: indexAt(notes, t + early) };
  }
  return {
    cue,
    notes,
    events,
    start,
    end,
    early,
    scale,
    visible,
    follow: connections(notes, early),
  };
}
export type Timeline = ReturnType<typeof timeline>;
