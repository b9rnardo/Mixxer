import { createCanvas, loadImage } from "@napi-rs/canvas";
import { it, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { renderer, type Scene, type Atlas } from "../src/gameplay";
import { timeline, type Chart } from "../src/timeline";

const factory = (w: number, h: number) =>
  createCanvas(w, h) as unknown as HTMLCanvasElement;
const context = (canvas: ReturnType<typeof createCanvas>) =>
  canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
it("renders repeatable pixels while seeking across a curved slider", () => {
  const chart: Chart = {
    cs: 4,
    ar: 8,
    leniency: 0.7,
    notes: [
      {
        start: 1000,
        end: 2200,
        x: 120,
        y: 180,
        path: [
          [120, 180],
          [200, 100],
          [300, 180],
        ],
        spans: 2,
        step: 0.5,
        spin: false,
        sounds: [],
        number: 1,
        color: 0,
      },
    ],
  };
  const screen = createCanvas(683, 384);
  const draw = renderer(
    context(screen),
    {},
    { Combo1: "#ef7722" },
    timeline(chart),
    factory,
  );
  draw(700);
  const before = screen.toBuffer("image/png");
  draw(1350);
  expect(before.equals(screen.toBuffer("image/png"))).toBe(false);
  draw(700);
  expect(before.equals(screen.toBuffer("image/png"))).toBe(true);
  draw(2600);
  expect(
    screen
      .getContext("2d")
      .getImageData(340, 192, 1, 1)
      .data.slice(0, 3)
      .join(),
  ).toBe("12,12,18");
});
const path = process.env.MIXXER_PROOF_DIR;
it.runIf(path)(
  "renders the Rust demo fixture using real skin textures",
  async () => {
    const { scene, chart }: { scene: Scene; chart: Chart } = JSON.parse(
      readFileSync(path + "/demo.json", "utf8"),
    );
    const screen = createCanvas(1366, 768);
    const atlas: Atlas = {};
    for (const [id, sprite] of Object.entries(scene.sprites))
      atlas[id] = {
        ...sprite,
        image: (await loadImage(sprite.url)) as unknown as CanvasImageSource,
      };
    const draw = renderer(
      context(screen),
      atlas,
      scene.config,
      timeline(chart),
      factory,
    );
    for (const ms of [
      10450, 10610, 11300, 12450, 75055, 76754, 111300, 185500,
    ]) {
      draw(ms);
      const png = screen.toBuffer("image/png");
      expect(png.length).toBeGreaterThan(9000);
      writeFileSync(path + "/frame-" + ms + ".png", png);
    }
  },
);
it("moves accuracy by the transparent percent advance and respects regular glyphs", () => {
  const note = {
    start: 1000,
    end: 1000,
    x: 256,
    y: 192,
    path: [],
    spans: 1,
    step: 1,
    spin: false,
    sounds: [],
    number: 1,
    color: 0,
  };
  const line = timeline({ cs: 4, ar: 8, leniency: 0.7, notes: [note] });
  const tex = (width: number, height: number, color: string) => {
    const image = createCanvas(width, height);
    const ctx = image.getContext("2d");
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
    return {
      url: "",
      image: image as unknown as CanvasImageSource,
      width,
      height,
    };
  };
  const atlas: Atlas = {
    "score-0": tex(30, 38, "red"),
    "score-1": tex(24, 38, "red"),
    "score-dot": tex(7, 25, "green"),
    "score-percent": tex(2222, 46, "white"),
  };
  const screen = createCanvas(1366, 768);
  const draw = renderer(
    context(screen),
    atlas,
    { ScoreOverlap: "4" },
    line,
    factory,
  );
  const row = (x = 1200, w = 166) =>
    screen.getContext("2d").getImageData(x, 75, w, 1).data;
  draw(750);
  expect(
    row(0, 100).filter((v, i) => i % 4 === 0 && v > 245).length,
  ).toBeGreaterThan(50);
  expect(row(0, 1366).filter((v, i) => i % 4 === 2 && v > 245)).toHaveLength(0);
  expect(row().filter((v, i) => i % 4 === 0 && v > 245)).toHaveLength(0);
  atlas["score-percent"] = tex(500, 46, "white");
  draw(750);
  expect(
    row(985, 90).filter((v, i) => i % 4 === 0 && v > 245).length,
  ).toBeGreaterThan(50);
  expect(row(0, 1366).filter((v, i) => i % 4 === 2 && v > 245)).toHaveLength(0);
  atlas["score-percent"] = tex(28, 38, "yellow");
  draw(750);
  expect(
    row().filter((v, i) => i % 4 === 1 && v === 255).length,
  ).toBeGreaterThan(12);
});
it("loops followpoint frames from each point's fade-in and respects skin FPS", () => {
  const note = {
    start: 1000,
    end: 1000,
    x: 100,
    y: 220,
    path: [],
    spans: 1,
    step: 1,
    spin: false,
    sounds: [],
    number: 1,
    color: 0,
  };
  const line = timeline({
    cs: 5,
    ar: 10,
    leniency: 0.7,
    notes: [note, { ...note, x: 400, number: 2, start: 1600, end: 1600 }],
  });
  const atlas: Atlas = {};
  for (let i = 0; i < 10; i++) {
    const image = createCanvas(16, 16),
      ctx = image.getContext("2d");
    ctx.fillStyle = i === 4 ? "red" : i === 9 ? "blue" : "lime";
    ctx.fillRect(0, 0, 16, 16);
    atlas["followpoint:" + i] = {
      image: image as unknown as CanvasImageSource,
      url: "",
      width: 16,
      height: 16,
    };
  }
  const screen = createCanvas(1366, 768);
  const point = () =>
    Array.from(screen.getContext("2d").getImageData(523, 425, 1, 1).data).slice(
      0,
      3,
    );
  const draw = renderer(context(screen), atlas, {}, line, factory);
  draw(746);
  expect(point()).toEqual([255, 0, 0]);
  draw(1346);
  expect(point()[1]).toBeGreaterThan(90);
  draw(746);
  expect(point()).toEqual([255, 0, 0]);
  renderer(
    context(screen),
    atlas,
    { AnimationFramerate: "20" },
    line,
    factory,
  )(746);
  expect(point()).toEqual([0, 0, 255]);
});
