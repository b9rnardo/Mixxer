// @vitest-environment jsdom
import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ResultsScreen } from "../src/results";
import {
  grades,
  resultDefaults,
  resultLayout,
  resultPlay,
  resultText,
  type Grade,
} from "../src/result-layout";
import type { Scene } from "../src/gameplay";
import { category } from "../src/categories";
import { frameOwner } from "../src/animations";

function preview(
  grade: Grade,
  sprites: Scene["sprites"] = {},
  Version = "latest",
) {
  const box = document.createElement("div");
  box.innerHTML = renderToStaticMarkup(
    <ResultsScreen grade={grade} sprites={sprites} config={{ Version }} />,
  );
  return Array.from(box.querySelectorAll("image"), (img) =>
    img.getAttribute("href"),
  );
}

it("displays all eight full-size grades and the offline result panel on a blank skin", () => {
  for (const grade of Object.keys(grades) as Grade[]) {
    const urls = preview(grade);
    for (const name of [
      "ranking-" + grade,
      "ranking-panel",
      "ranking-title",
      "ranking-graph",
      "ranking-maxcombo",
      "ranking-accuracy",
      "hit0",
      "hit100k",
      "hit300g",
      "pause-retry",
      "pause-replay",
    ]) {
      expect(resultDefaults[name].url).toBeTruthy();
      expect(urls).toContain(resultDefaults[name].url);
    }
    expect(urls.includes(resultDefaults["ranking-perfect"].url)).toBe(
      grade.startsWith("x"),
    );
    expect(urls.includes(resultDefaults["selection-mod-hidden"].url)).toBe(
      grade.endsWith("h"),
    );
  }
  expect(resultPlay("x").accuracy).toBe("100.00%");
  expect(resultPlay("s").accuracy).toBe("98.78%");
  expect(resultPlay("a").score).toHaveLength(8);
});

it("uses custom textures individually, prioritizing the static judgement and honoring the old replay override", () => {
  const art = (url: string) => ({ width: 1, height: 1, url });
  const skin = {
    "ranking-panel": art("transparent"),
    "ranking-s": art("custom"),
    "ranking-x-small": art("small"),
    "ranking-perfect-0": art("perfect"),
    "ranking-retry": art("retry"),
    "ranking-replay": art("old replay"),
    "pause-replay": art("new replay"),
    hit300: art("static"),
    "hit300-0": art("frame"),
    "hit0-0": art("miss"),
  };
  const urls = preview("s", skin);
  expect(urls).toEqual(
    expect.arrayContaining([
      "transparent",
      "custom",
      "retry",
      "new replay",
      "static",
      "miss",
    ]),
  );
  for (const name of [
    "frame",
    "old replay",
    "small",
    "perfect",
    resultDefaults["ranking-panel"].url,
  ])
    expect(urls).not.toContain(name);
  expect(preview("x", skin, "1.0")).toEqual(
    expect.arrayContaining([
      "old replay",
      "perfect",
      resultDefaults["ranking-x"].url,
    ]),
  );
  expect(frameOwner("image/ranking-perfect-0")).toBe("image/ranking-perfect");
  expect(category("image/ranking-perfect-0")).toBe("ranking");
});

it("uses stable anchors in 480-high units for both skin versions", () => {
  expect(resultLayout("1.0")).toMatchObject({
    panel: 46,
    rank: 170,
    graph: 360,
    label: 312,
    perfect: 200,
  });
  for (const version of ["2.0", "2.7", "latest"]) {
    expect(resultLayout(version)).toMatchObject({
      panel: 64,
      rank: 200,
      graph: 380,
      label: 300,
      perfect: 260,
    });
  }
});

it("uses a fixed width for the total and keeps overlap and transparent padding on accuracy", () => {
  const glyph = (width: number) => ({ url: "test", width, height: 42 });
  const font = {
    "score-5": glyph(24),
    "score-1": glyph(8),
    "score-dot": glyph(4),
    "score-percent": glyph(830),
  };
  const score = resultText(font, "15", -2, true);
  expect(score.digits.map((d) => d.x)).toEqual([8, 26]);
  expect(score.width).toBe(52);
  const acc = resultText(font, "1.5%", 2, false);
  expect(acc.digits.map((d) => d.x)).toEqual([0, 6, 8, 30]);
  expect(acc.width).toBe(860);
});
