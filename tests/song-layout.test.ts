import { expect, it } from "vitest";
import {
  cardPositions,
  songLayout,
  stable,
  starLayout,
} from "../src/song-layout";

it("centres the selected difficulty and curves the neighbouring sets", () => {
  const cards = cardPositions(
    [false, false, true, true, false, false, false, false],
    3,
  );
  expect(cards.map(({ y }) => y)).toEqual([
    84, 156, 243, 330, 417, 489, 561, 633,
  ]);
  expect(cards[3]).toEqual({ x: 699.6875, y: 330 });
  expect(cards[2].x).toBeCloseTo(713.28125);
  expect(cards[4].x).toBeCloseTo(778.90625);
});

it("applies the card and button version thresholds only to custom textures", () => {
  const panel = { "menu-button-background": stable["menu-button-background"] };
  const mods = { "selection-mods": stable["selection-mods"] };
  for (const [Version, oldCards, oldButtons] of [
    ["", true, true],
    ["1.0", true, true],
    ["2.1", true, false],
    ["2.2", false, false],
    ["latest", false, false],
  ] as const) {
    const config = { Version };
    expect(songLayout({ sprites: panel, config })).toEqual({
      oldCards,
      oldButtons: false,
    });
    expect(songLayout({ sprites: mods, config })).toEqual({
      oldCards: false,
      oldButtons,
    });
    expect(songLayout({ sprites: {}, config })).toEqual({
      oldCards: false,
      oldButtons: false,
    });
  }
});

it("spaces stars by texture width, clipping old ratings and scaling modern ones", () => {
  const last = starLayout(32, 1.25, 1, true);
  expect(last).toEqual({ x: 27, fraction: 0.25, size: 0.6 });
  expect(starLayout(32, 1.25, 1, false).size).toBeCloseTo(0.3);
  expect(starLayout(64, 1.25, 1, false).x).toBe(2 * last.x);
  expect(starLayout(32, 1.25, 2, false).fraction).toBe(0);
  expect(starLayout(32, 5.28, 4, false).size).toBeCloseTo(0.696);
});
