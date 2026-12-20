import { type Point } from "./timeline";

type TrailPoint = Point & { time: number; opacity: number };

// Sample the map clock, not animation frames. This also reconstructs the same
// trail on pause, seek and original/edited comparisons.
export function trailAt(
  time: number,
  sample: (t: number) => Point,
  continuous: boolean,
  width: number,
): TrailPoint[] {
  const life = continuous ? 500 : 150;
  const points: TrailPoint[] = [];
  const add = (p: Point, t: number) =>
    points.push({
      ...p,
      time: t,
      opacity: Math.pow(Math.max(0, 1 - (time - t) / life), 1.7),
    });
  if (!continuous) {
    const interval = 1000 / 60;
    const last = Math.floor(time / interval);
    let previous = sample((last - 9) * interval);
    for (let frame = last - 8; frame <= last; frame++) {
      const t = frame * interval,
        p = sample(t);
      if (Math.hypot(p.x - previous.x, p.y - previous.y) > 0.1) add(p, t);
      previous = p;
    }
    return points;
  }
  const spacing = Math.max(1, width / 2.5);
  let from = sample(time),
    remaining = spacing;
  // Walk backwards along the actual curve, keeping the nearest stamp clear of the cursor.
  for (let age = 4; age <= life && points.length < 2048; age += 4) {
    const to = sample(time - age),
      dx = to.x - from.x,
      dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    while (length >= remaining && points.length < 2048) {
      const f = remaining / length;
      add({ x: from.x + f * dx, y: from.y + f * dy }, time - age + 4 * (1 - f));
      remaining += spacing;
    }
    remaining -= length;
    from = to;
  }
  return points.reverse();
}
