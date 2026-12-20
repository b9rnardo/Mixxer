import { fontReady, gameFont, suppliedFont } from "./game-font";
import { trailAt } from "./trail";
import {
  clamp,
  cursorAt,
  indexAt,
  position,
  spanAt,
  ticks,
  type Note,
  type Point,
  type Timeline,
} from "./timeline";

export type Sprite = { url: string; width: number; height: number };
export type Scene = {
  sprites: Record<string, Sprite>;
  config: Record<string, string>;
};
export type Texture = Sprite & { image: CanvasImageSource };
export type Atlas = Record<string, Texture>;
export async function decode(sprites: Scene["sprites"]): Promise<Atlas> {
  const atlas: Atlas = {};
  const fonts: Promise<FontFace[]>[] = [];
  if (sprites["inputoverlay-key"] && document.fonts) {
    if (keyNames.some((name) => !sprites["key-" + name]))
      fonts.push(document.fonts.load("400 19.2px Aller, Lato", "K1M2"));
    if (Array.from("0123456789").some((n) => !sprites["scoreentry-" + n]))
      fonts.push(document.fonts.load("700 17px Aller, Lato", "0123456789"));
  }
  const ready = Promise.allSettled([fontReady, ...fonts]);
  await Promise.all(
    Object.entries(sprites).map(async ([id, s]) => {
      const image = new Image();
      image.src = s.url;
      try {
        await image.decode();
      } catch {
        throw Error("Cannot load " + id + ".png.");
      }
      atlas[id] = { ...s, image };
    }),
  );
  await ready;
  return atlas;
}
const keyNames = ["K1", "K2", "M1", "M2"];
type Context = CanvasRenderingContext2D;
type Factory = (w: number, h: number) => HTMLCanvasElement;
const surface: Factory = (w, h) => {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  return el;
};
const W = 1366,
  H = 768,
  field = (H - 200) / 384;
const origin = { x: W / 2 - field * 256, y: H / 2 - field * 192 };
const out = (v: number) => 1 - (1 - clamp(v)) ** 2;
const heading = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
const rgb = (s: string) =>
  [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const tint = (pixels: Uint8ClampedArray, color: string) => {
  const [r, g, b] = rgb(color);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] *= r / 255;
    pixels[i + 1] *= g / 255;
    pixels[i + 2] *= b / 255;
  }
};

// Bake the radial track profile once per curve, leaving its transparent centre
// independent of how often the path crosses itself.
function track(
  n: Note,
  r: number,
  color: string,
  border: string,
  factory: Factory,
) {
  const margin = r + 2;
  let minX = 512,
    minY = 384,
    maxX = 0,
    maxY = 0;
  for (const [x, y] of n.path) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const x = Math.max(-256, minX - margin),
    y = Math.max(-96, minY - margin);
  const w = Math.max(1, Math.ceil(Math.min(768, maxX + margin) - x)),
    h = Math.max(1, Math.ceil(Math.min(480, maxY + margin) - y));
  const density = 3;
  const canvas = factory(w * density, h * density),
    c = canvas.getContext("2d")!;
  c.scale(density, density);
  c.translate(-x, -y);
  c.lineCap = c.lineJoin = "round";
  c.beginPath();
  c.moveTo(n.path[0][0], n.path[0][1]);
  for (const point of n.path) c.lineTo(...point);
  function stroke(width: number, fill: string) {
    c.strokeStyle = fill;
    c.lineWidth = 2 * r * width;
    c.stroke();
  }
  for (let i = 0; i < 6; i++) stroke(1 - i / 76, "rgba(0,0,0,.046)");
  stroke(118 / 128, border);
  c.globalCompositeOperation = "destination-out";
  stroke(104 / 128, "black");
  c.globalCompositeOperation = "destination-over";
  const base = rgb(color);
  // Draw wide to narrow with opaque strokes, then apply one fill alpha.
  const body = factory(canvas.width, canvas.height),
    b = body.getContext("2d")!;
  b.scale(density, density);
  b.translate(-x, -y);
  b.lineCap = b.lineJoin = "round";
  b.beginPath();
  b.moveTo(n.path[0][0], n.path[0][1]);
  for (const p of n.path) b.lineTo(...p);
  for (let i = 0; i < 24; i++) {
    const f = i / 24;
    const rgb = base.map((v) =>
      Math.round((v / 1.1) * (1 - f) + Math.min(255, v * 1.125 + 63.75) * f),
    );
    b.strokeStyle = "rgb(" + rgb.join(",") + ")";
    b.lineWidth = 2 * r * (104 / 128) * (1 - f);
    b.stroke();
  }
  c.globalAlpha = 0.7;
  c.drawImage(body, x, y, w, h);
  return { canvas, x, y, w, h };
}

export function renderer(
  ctx: Context,
  atlas: Atlas,
  config: Scene["config"],
  line: Timeline,
  factory = surface,
) {
  const { scale, early, notes } = line;
  const radius = scale * 64;
  const colors = Array.from(
    { length: 8 },
    (_, i) => config["Combo" + (i + 1)],
  ).filter(Boolean);
  if (!colors.length) colors.push("#ffc000", "#00ca00", "#127cff", "#f21839");
  const color = (n: Note) => colors[n.color % colors.length] ?? colors[0];
  const tints = new Map<string, CanvasImageSource>();
  const tracks = new Map<Note, ReturnType<typeof track>>();
  const frames: Record<string, number> = {};
  for (const key in atlas)
    if (key.includes(":")) {
      const stem = key.split(":")[0];
      frames[stem] = (frames[stem] || 0) + 1;
    }
  const fps = Number(config.AnimationFramerate);
  function frame(id: string, ms: number, loop = true) {
    const count = frames[id];
    if (!count) return id;
    const rate =
      fps > 0
        ? fps
        : id === "followpoint" || id === "scorebar-colour"
          ? count
          : 60;
    const i = Math.max(0, Math.floor((ms * rate) / 1000));
    return id + ":" + (loop ? i % count : Math.min(i, count - 1));
  }
  function sprite(
    id: string,
    p: Point,
    size = 1,
    alpha = 1,
    angle = 0,
    hue = "",
    flip = false,
    corner = false,
  ) {
    const s = atlas[id];
    if (!s || alpha <= 0) return false;
    let image = s.image;
    if (hue && hue !== "#ffffff") {
      const key = id + hue;
      if (!tints.has(key)) {
        const copy = factory(
            Math.min(2048, Math.round(s.width * 2)),
            Math.min(2048, Math.round(s.height * 2)),
          ),
          c = copy.getContext("2d")!;
        c.drawImage(image, 0, 0, copy.width, copy.height);
        const data = c.getImageData(0, 0, copy.width, copy.height);
        tint(data.data, hue);
        c.putImageData(data, 0, 0);
        if (tints.size >= 80) tints.delete(tints.keys().next().value!);
        tints.set(key, copy);
      }
      image = tints.get(key)!;
    }
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    ctx.scale(flip ? -size : size, size);
    if (id.startsWith("followpoint")) {
      ctx.beginPath();
      ctx.rect(-64, -32, 128, 64);
      ctx.clip();
    }
    ctx.drawImage(
      image,
      corner ? 0 : -s.width / 2,
      corner ? 0 : -s.height / 2,
      s.width,
      s.height,
    );
    ctx.restore();
    return true;
  }
  function ring(
    p: Point,
    r: number,
    hue: string,
    alpha: number,
    stroke = 2,
    fill = false,
  ) {
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = hue;
      ctx.fill();
    } else {
      ctx.lineWidth = stroke;
      ctx.strokeStyle = hue;
      ctx.stroke();
    }
    ctx.restore();
  }
  function digits(
    kind: "score" | "combo" | "digit",
    text: string,
    p: Point,
    size: number,
    alpha: number,
  ) {
    const ids = Array.from(
      text,
      (c) => kind + "-" + (c === "." ? "dot" : c === "%" ? "percent" : c),
    );
    if (
      kind === "combo" &&
      (!config.ComboPrefix?.trim() ||
        ids.some((id) => id !== "combo-x" && !atlas[id]))
    )
      return;
    if (!ids.some((id) => atlas[id])) {
      ctx.save();
      ctx.globalAlpha *= clamp(alpha);
      ctx.textBaseline = "middle";
      ctx.textAlign = kind === "score" ? "right" : "center";
      ctx.font =
        "bold " + size * (kind === "digit" ? 45 : 38) + "px " + gameFont;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(text, p.x, p.y);
      ctx.restore();
      return;
    }
    const overlap =
      Number(
        config[
          kind === "digit"
            ? "HitCircleOverlap"
            : kind === "score"
              ? "ScoreOverlap"
              : "ComboOverlap"
        ] ?? (kind === "digit" ? -2 : 0),
      ) || 0;
    // Wide percent textures are invisible spacers. Preserve their full advance.
    const reference = atlas["score-5"] ?? atlas["score-0"];
    const height = reference?.height || 38;
    const cells = ids.map((id) => {
      const image = atlas[id];
      const symbol =
        id === "score-percent" ? "%" : id === "score-dot" ? "." : "";
      const spacer = symbol === "%" && image && image.width > height * 3;
      const fallback = symbol && !image ? symbol : "";
      const width = fallback
        ? symbol === "%"
          ? height
          : height * 0.3
        : kind === "score" && !symbol
          ? (reference?.width ?? image?.width ?? 0)
          : (image?.width ?? 0);
      return { id, width, fallback, spacer };
    });
    const width =
      cells.reduce((a, c) => a + c.width, 0) - (cells.length - 1) * overlap;
    let x =
      p.x - size * width * (kind === "digit" ? 0.5 : kind === "combo" ? 0 : 1);
    if (cells.some((cell) => cell.spacer)) x = Math.max(5, x);
    for (const cell of cells) {
      const center = x + (cell.width * size) / 2;
      if (cell.fallback) {
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = height * size * 0.93 + "px " + gameFont;
        ctx.fillStyle = "white";
        ctx.fillText(cell.fallback, center, p.y, cell.width * size);
        ctx.restore();
      } else if (!cell.spacer)
        sprite(cell.id, { x: center, y: p.y }, size, alpha);
      x += (cell.width - overlap) * size;
    }
  }
  const overlayAbove = config.HitCircleOverlayAboveNumber !== "0";
  function circle(
    n: Note,
    p: Point,
    stem: string,
    alpha: number,
    elapsed: number,
    number: boolean,
  ) {
    if (!atlas[stem]) stem = "hitcircle";
    const size = scale * (1 + 0.4 * out(elapsed / 240)),
      opacity = alpha * clamp(1 - elapsed / 240);
    if (!sprite(stem, p, size, opacity, 0, color(n)) && !atlas[stem]) {
      ring(p, size * 58, color(n), opacity * 0.75, 0, true);
      ring(p, size * 59, "white", opacity, 4 * scale);
    }
    const overlay = () => sprite(stem + "overlay", p, size, opacity);
    if (!overlayAbove) overlay();
    if (number)
      digits(
        "digit",
        String(n.number),
        p,
        scale * 0.8,
        alpha * clamp(1 - elapsed / 50),
      );
    if (overlayAbove) overlay();
  }
  function slider(n: Note, time: number, alpha: number) {
    const age = time - n.start,
      after = time - n.end;
    const bodyAlpha = alpha * clamp(1 - after / 240);
    if (!tracks.has(n)) {
      if (tracks.size >= 6) tracks.delete(tracks.keys().next().value!);
      tracks.set(
        n,
        track(
          n,
          radius,
          config.SliderTrackOverride || color(n),
          config.SliderBorder || "#ffffff",
          factory,
        ),
      );
    }
    const body = tracks.get(n)!;
    ctx.save();
    ctx.globalAlpha = bodyAlpha;
    ctx.drawImage(body.canvas, body.x, body.y, body.w, body.h);
    ctx.restore();
    const { span, distance, progress } = spanAt(n, time);
    const reversed = span % 2 === 1;
    const target = position(n, reversed ? 0 : 1);
    circle(n, target, "sliderendcircle", bodyAlpha, 0, false);
    if (span + 1 < n.spans && after < 0) {
      const angle = heading(target, position(n, reversed ? 0.015 : 0.985));
      if (
        !sprite(
          "reversearrow",
          target,
          scale * (1 + 0.12 * (1 - progress) ** 4),
          alpha,
          angle,
        )
      ) {
        ctx.save();
        ctx.translate(target.x, target.y);
        ctx.rotate(angle);
        ctx.globalAlpha *= alpha;
        ctx.strokeStyle = "white";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-7, -10);
        ctx.lineTo(5, 0);
        ctx.lineTo(-7, 10);
        ctx.stroke();
        ctx.restore();
      }
    }
    for (const f of ticks(n)) {
      if ((reversed ? 1 - f : f) <= progress) continue;
      const tick = position(n, f);
      if (!sprite("sliderscorepoint", tick, scale, bodyAlpha))
        ring(tick, 3, "white", bodyAlpha, 0, true);
    }
    if (age < 240) circle(n, n, "sliderstartcircle", alpha, age, true);
    if (age < 0 || after > 200) return;
    const p = position(n, distance);
    const angle = heading(
      position(n, distance - 0.004),
      position(n, distance + 0.004),
    );
    const fade = clamp(age / 60) * clamp(1 - after / 200);
    const size = scale * (0.5 + 0.5 * out(age / 180) - 0.2 * out(after / 200));
    if (!sprite(frame("sliderfollowcircle", age), p, size, fade))
      ring(p, 99 * size, "white", fade * 0.65, 1.6);
    if (after >= 0) return;
    const ballHue =
      config.AllowSliderBallTint === "1" ? color(n) : config.SliderBall || "";
    const flip = reversed && config.SliderBallFlip !== "0";
    sprite("sliderb-nd", p, scale);
    if (!sprite(frame("sliderb", age), p, scale, 1, angle, ballHue, flip)) {
      ring(p, radius * 0.82, ballHue || "#282834", 1, 0, true);
      ring(p, radius * 0.8, "white", 1, 2);
    }
    sprite("sliderb-spec", p, scale);
  }
  function spinner(n: Note, time: number, alpha: number) {
    const centre = { x: 256, y: 192 },
      age = Math.max(0, time - n.start),
      angle = 0.037 * age;
    const progress = clamp(age / Math.max(1, n.end - n.start));
    ctx.save();
    ctx.globalAlpha = alpha * clamp(1 - (time - n.end) / 240);
    sprite("spinner-background", centre, 1 / field);
    if (
      !sprite("spinner-bottom", centre, 0.58, 1, -angle * 0.12) &&
      !sprite("spinner-circle", centre, 0.58, 1, angle)
    )
      ring(centre, 105, color(n), 0.7, 6);
    sprite("spinner-glow", centre, 0.58, progress);
    sprite("spinner-top", centre, 0.58, 1, angle * 0.4);
    sprite("spinner-middle2", centre, 0.58, 1, -angle);
    sprite("spinner-middle", centre, 0.58, 1, angle);
    if (!sprite("spinner-approachcircle", centre, 0.6 * (1 - progress)))
      ring(centre, 165 * (1 - progress), "white", 0.8);
    if (progress === 1) sprite("spinner-clear", centre, 0.65);
    ctx.restore();
  }
  function healthBar(time: number) {
    sprite("scorebar-bg", { x: 0, y: 0 }, 1, 1, 0, "", false, true);
    const id = frame("scorebar-colour", time);
    const fill = atlas[id];
    if (!fill) return;
    const modern = !!atlas["scorebar-marker"];
    const p = modern ? { x: 12, y: 12.5 } : { x: 5, y: 16 };
    sprite(id, p, 1, 1, 0, "", false, true);
    if (fill.width <= 1 && fill.height <= 1) return;
    ctx.save();
    if (modern) ctx.globalCompositeOperation = "lighter";
    sprite(modern ? "scorebar-marker" : "scorebar-ki", {
      x: p.x + fill.width,
      y: p.y + fill.height / 2,
    });
    ctx.restore();
  }
  function keyLabel(p: Point, index: number, count: number, size: number) {
    const color = config.InputOverlayText || "#000000";
    if (
      !count &&
      !suppliedFont &&
      sprite("key-" + keyNames[index], p, size, 1, 0, color)
    )
      return;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(size, size);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    if (!count) {
      // Button names use the interface font even when a skin supplies digits.
      ctx.font = "400 19.2px " + gameFont;
      ctx.fillText(keyNames[index], 0, 7);
    } else {
      // A missing scoreentry glyph occupies an 11 x 14 SD cell. Keep
      // neighbouring custom digits and the one-pixel overlap intact.
      const text = String(count);
      const ids = Array.from(text, (digit) => "scoreentry-" + digit);
      const width = ids.reduce((w, id) => w + (atlas[id]?.width ?? 11) - 1, 1);
      let x = -width / 2;
      ctx.font = "700 17px " + gameFont;
      for (const [i, id] of ids.entries()) {
        const advance = atlas[id]?.width ?? 11;
        const center = x + advance / 2;
        if (!sprite(id, { x: center, y: 0 }, 1, 1, 0, color))
          ctx.fillText(text[i], center, 6);
        x += advance - 1;
      }
    }
    ctx.restore();
  }
  function keyCounter(time: number) {
    const unit = H / 480;
    const bg = atlas["inputoverlay-background"];
    if (bg) {
      ctx.save();
      ctx.translate(W, 200 * unit);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(bg.image, 0, 0, bg.width * 1.05, bg.height);
      ctx.restore();
    }
    const key = atlas["inputoverlay-key"];
    if (!key || key.width <= 1 || key.height <= 1) return;
    const current = indexAt(notes, time);
    for (let i = 0; i < 4; i++) {
      const held =
        current >= 0 && i === current % 2 && time < notes[current].end + 60;
      const p = { x: W - 15 * unit, y: (219 + i * 29.5) * unit };
      const size = held ? 0.8 : 1;
      sprite("inputoverlay-key", p, size, 1, 0, held ? "#ffde00" : "");
      if (bg && bg.width > 1 && bg.height > 1) {
        // Autoplay alternates the two keyboard inputs, including after seeking.
        const count = i < 2 ? Math.floor((current + 2 - i) / 2) : 0;
        keyLabel(p, i, count, size);
      }
    }
  }
  function hud(time: number) {
    const index = indexAt(line.events, time);
    const score = String(line.events[index]?.score ?? 0).padStart(8, "0");
    healthBar(time);
    const glyph = atlas["score-5"] ?? atlas["score-0"];
    digits(
      "score",
      score,
      { x: W - 9.6, y: glyph ? glyph.height * 0.48 : 34 },
      0.96,
      1,
    );
    digits("score", "100.00%", { x: W - 8, y: 75 }, 0.576, 1);
    if (index >= 0)
      digits(
        "combo",
        String(index + 1) + "x",
        { x: 16, y: H - 46 },
        1.32 + 0.16 * clamp(1 - (time - line.events[index].start) / 140),
        1,
      );
    keyCounter(time);
  }
  return function draw(time: number) {
    ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.height / H, 0, 0);
    ctx.fillStyle = "#0c0c12";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(origin.x, origin.y);
    ctx.scale(field, field);
    const { first, last } = line.visible(time);
    for (const point of line.follow(time)) {
      const size = scale * point.size;
      const id = frame("followpoint", point.age);
      if (atlas[id]) sprite(id, point, size, point.opacity, point.angle);
      else ring(point, size * 3.2, "#eeeeff", point.opacity * 0.5, 0, true);
    }
    for (let i = last; i >= first; i--) {
      const n = notes[i];
      if (time > n.end + 330) continue;
      const age = time - n.start;
      const alpha = clamp((age + early) / 400);
      if (n.spin) spinner(n, time, alpha);
      else if (n.path.length) slider(n, time, alpha);
      else circle(n, n, "hitcircle", alpha, age, true);
      if (time >= n.end && time < n.end + 320)
        sprite(
          frame("hit300", time - n.end, false),
          position(n, n.spans % 2),
          scale,
          clamp(1 - (time - n.end) / 320),
        );
    }
    for (let i = last; i >= first; i--) {
      const n = notes[i],
        remaining = n.start - time;
      if (n.spin || remaining <= 0) continue;
      const size = scale * (1 + (3 * remaining) / early),
        alpha = 0.9 * clamp((early - remaining) / Math.min(800, early));
      if (!sprite("approachcircle", n, size, alpha, 0, color(n)))
        ring(n, size * 61, color(n), alpha, 1.5);
    }
    ctx.restore();
    hud(time);
    const screen = (t: number) => {
      const p = cursorAt(notes, t);
      return { x: origin.x + p.x * field, y: origin.y + p.y * field };
    };
    const rotationAt = (ms: number) =>
      config.CursorRotate === "0" ? 0 : ms * 0.0007;
    const rotation = rotationAt(time);
    const continuous = !!atlas.cursormiddle;
    if (atlas.cursortrail) {
      const trail = trailAt(time, screen, continuous, atlas.cursortrail.width);
      for (const part of trail) {
        sprite(
          "cursortrail",
          part,
          1,
          part.opacity,
          config.CursorTrailRotate === "0" ? 0 : rotationAt(part.time),
          "",
          false,
          !continuous && config.CursorCentre === "0",
        );
      }
    }
    const p = screen(time);
    const current = notes[indexAt(notes, time)];
    const size =
      config.CursorExpand !== "0" && current
        ? 1 + 0.2 * clamp(1 - (time - current.end) / 110)
        : 1;
    if (
      !sprite(
        "cursor",
        p,
        size,
        1,
        rotation,
        "",
        false,
        config.CursorCentre === "0",
      )
    )
      ring(p, 8, "#ffda79", 1, 0, true);
    sprite("cursormiddle", p, size);
  };
}
