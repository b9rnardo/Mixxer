import type { Scene, Sprite } from "./gameplay";

// Stable lays out positions in a 480-high window and textures in 768-high SD
// pixels. Keep both transforms independent of the preview's CSS dimensions.
export const screen = 720 / 480;
export const scale = 720 / 768;

const images = import.meta.glob<string>("./assets/song-select/*@2x.png", {
  eager: true,
  import: "default",
  query: "?url",
});
function texture(name: string, width: number, height: number): Sprite {
  return { url: images[`./assets/song-select/${name}@2x.png`], width, height };
}

// Preview only. Never merge the default layers into a skin or a source list.
export const stable = {
  "menu-button-background": texture("menu-button-background", 699, 103),
  "songselect-top": texture("songselect-top", 1366, 155),
  "songselect-bottom": texture("songselect-bottom", 320, 101),
  "selection-tab": texture("selection-tab", 143, 24),
  "selection-mode": texture("selection-mode", 88, 90),
  "selection-mods": texture("selection-mods", 74, 90),
  "selection-random": texture("selection-random", 74, 90),
  "selection-options": texture("selection-options", 77, 90),
  "mode-osu": texture("mode-osu", 248, 248),
  "mode-osu-small": texture("mode-osu-small", 32, 32),
  star: texture("star", 45, 46),
  back: texture("back-button-layer", 160, 58),
  logo: texture("menu-osu", 540, 540),
  profile: texture("user-bg", 330, 86),
  border: texture("user-border", 330, 86),
  level: texture("levelbar", 200, 14),
  levelBackground: texture("levelbar-bg", 200, 14),
};

export function songLayout({ sprites, config }: Scene) {
  const version = Number(config.Version || "1");
  return {
    // "latest" compares false to both legacy thresholds.
    oldCards: !!sprites["menu-button-background"] && version < 2.2,
    oldButtons: !!sprites["selection-mods"] && version <= 1,
  };
}

// At rest the active difficulty is centred at y=220. Expanded difficulties
// share a 50-unit indent and add ten units to the gaps on either side.
export function cardPositions(expanded: readonly boolean[], selected: number) {
  let cursor = 0;
  const offsets = expanded.map((open, i) => {
    if (i) cursor += open || expanded[i - 1] ? 58 : 48;
    return cursor;
  });
  return offsets.map((offset, i) => {
    const y = 220 + offset - offsets[selected];
    const curve = Math.min(200, Math.abs(y / 480 - 0.5) * 75);
    return {
      x: 1280 + (curve - 340 - (expanded[i] ? 50 : 0)) * screen,
      y: y * screen,
    };
  });
}

export function starLayout(
  width: number,
  rating: number,
  index: number,
  old: boolean,
) {
  const remaining = rating - index;
  const step = width * scale * 0.6;
  return {
    x: (index + 0.5) * step,
    fraction: Math.max(0, Math.min(1, remaining)),
    size: old
      ? 0.6
      : 0.6 * Math.max(0.5, Math.min(1, remaining) + index * 0.04),
  };
}
