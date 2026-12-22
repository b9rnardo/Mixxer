import type { Sprite } from "./gameplay";

const images = import.meta.glob<string>("./assets/results/*@2x.png", {
  eager: true,
  import: "default",
  query: "?url",
});

// Native SD sizes. The supplied stable textures stay outside the skin library.
const sizes: Record<string, [number, number]> = {
  "ranking-panel": [622, 505],
  "ranking-accuracy": [192, 58],
  "ranking-maxcombo": [162, 50],
  "ranking-graph": [317, 152],
  "ranking-perfect": [478, 150],
  "ranking-title": [371, 124],
  "ranking-background-overlay": [662, 668],
  "ranking-x": [368, 445],
  "ranking-xh": [367, 445],
  "ranking-s": [341, 418],
  "ranking-sh": [341, 419],
  "ranking-a": [369, 422],
  "ranking-b": [358, 418],
  "ranking-c": [335, 419],
  "ranking-d": [361, 418],
  "pause-retry": [411, 122],
  "pause-replay": [411, 122],
  "selection-mod-hardrock": [68, 66],
  "selection-mod-hidden": [68, 66],
  "button-left": [16, 71],
  "button-middle": [283, 71],
  "button-right": [16, 71],
  hit0: [65, 65],
  hit50: [71, 57],
  hit100: [97, 57],
  hit100k: [61, 62],
  hit300: [103, 60],
  hit300g: [81, 82],
};
export const resultDefaults: Record<string, Sprite> = Object.fromEntries(
  Object.entries(sizes).map(([name, [width, height]]) => [
    name,
    { url: images[`./assets/results/${name}@2x.png`], width, height },
  ]),
);

// osu!standard sample plays on the same 1,000 objects. Silver grades use Hidden.
export const grades = {
  x: ["SS", 1000, 0, 0, 0, 1458, 12823782],
  xh: ["silver SS", 1000, 0, 0, 0, 1458, 13549694],
  s: ["S", 982, 17, 1, 0, 1326, 11254156],
  sh: ["silver S", 982, 17, 1, 0, 1326, 11891297],
  a: ["A", 920, 67, 12, 1, 878, 8461905],
  b: ["B", 814, 134, 45, 7, 516, 3940372],
  c: ["C", 685, 222, 79, 14, 345, 2520803],
  d: ["D", 529, 287, 153, 31, 132, 1027120],
} as const;
export type Grade = keyof typeof grades;

export function resultPlay(grade: Grade) {
  const [, great, good, meh, miss, combo, score] = grades[grade];
  const accuracy =
    (great * 6 + good * 2 + meh) / (6 * (great + good + meh + miss));
  return {
    score: String(score).padStart(8, "0"),
    combo: combo + "x",
    perfect: combo === 1458,
    hidden: grade.endsWith("h"),
    accuracy: (accuracy * 100).toFixed(2) + "%",
    counts: [
      great,
      Math.round((great * great) / 5000),
      good,
      Math.round(good * 0.36),
      meh,
      miss,
    ],
  };
}

export function resultLayout(version: string | undefined) {
  const old = Number(version || 1) <= 1;
  return {
    old,
    panel: old ? 46 : 64,
    rank: old ? 170 : 200,
    scoreScale: old ? 1.05 : 1.3,
    countOffset: old ? 25 : 16,
    label: old ? 312 : 300,
    graph: old ? 360 : 380,
    inset: old ? 10 : 5,
    perfect: old ? 200 : 260,
  };
}

// Stable centres the total using the width of '5'. All other strings advance
// by each sprite's own width, including any transparent padding in the skin.
export function resultText(
  sprites: Record<string, Sprite>,
  value: string,
  overlap: number,
  fixed: boolean,
) {
  let width = 0;
  const digits = [];
  for (const c of value) {
    const sprite =
      sprites["score-" + (c === "%" ? "percent" : c === "." ? "dot" : c)];
    if (!sprite) continue;
    const advance = fixed
      ? (sprites["score-5"]?.width ?? sprite.width)
      : sprite.width;
    if (!fixed && digits.length) width -= overlap;
    digits.push({
      sprite,
      x: width + Math.max(0, Math.floor((advance - sprite.width) / 2)),
    });
    width += advance - (fixed ? overlap : 0);
  }
  return { digits, width, height: digits[0]?.sprite.height ?? 0 };
}
