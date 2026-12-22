// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { act } from "react";
import { stable } from "./song-layout";
import maps from "./preview-maps.json";
import silverSS from "./assets/ranking-xh-small.png";
const requests = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: async () => ["/test/Cursor.png", "/test/normal-hitclap.wav"],
  save: async () => "/test/new.osk",
}));
vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => false,
  invoke: async (method: string, args: unknown) => {
    requests(method, args);
    if (method === "new_skin")
      return {
        id: 0,
        name: "untitled",
        prefix: "default",
        combo: "#ffc000",
        items: [],
        count: 1,
        config: { Version: "latest" },
      };
    if (method === "import_elements")
      return {
        id: 1,
        name: "files",
        prefix: "default",
        combo: "#ffc000",
        items: ["image/cursor", "sound/normal-hitclap"],
        count: 2,
      };
    if (method === "clear") return;
    if (method === "export_skin") return 3;
    if (method === "main_color") return "#ff8000";
    if (method === "measure")
      return {
        total: 12345,
        generated: 8,
        trimmed: 2,
        reduced: 5,
        saved: 800,
        skipped: 0,
      };
    if (method === "beatmap")
      return {
        title: "demo",
        cs: 4,
        ar: 8,
        leniency: 0.7,
        notes: [
          {
            start: 1000,
            end: 1000,
            x: 200,
            y: 150,
            path: [],
            number: 1,
            color: 0,
            spin: false,
            step: 1,
            spans: 1,
            sounds: [],
          },
        ],
      };
    if (method === "scene" || method === "song_select" || method === "results")
      return {
        sprites: {},
        config: { Combo1: "#bb44ff", Combo2: "#00ca00" },
      };
    if (method === "list_fonts")
      return [{ id: "1", name: "Arial-BoldMT", external: false }];
    if (method === "extras")
      return [
        { path: "old.psd", reason: "design source", review: false, bytes: 800 },
        {
          path: "extra/cover.png",
          reason: "preview",
          review: true,
          bytes: 100,
        },
        { path: "extra/alt.png", reason: "spare", review: true, bytes: 200 },
      ];
    if (method === "digit_sample")
      return { digits: [], circles: [], prefix: "default", overlap: 1 };
    if (method !== "demos") throw new Error(method);
    return ["base", "donor", "osu! default"].map((name, id) => ({
      id,
      name,
      combo: "#fff000",
      config: { Combo1: "#fff000", Author: "mixxer" },
      prefix: "default",
      count: 8,
      items: [
        "image/hitcircle",
        "image/hitcircleoverlay",
        "image/mania-note1",
        "image/taiko-barline",
        "image/fruit-apple",
        "image/my-unused-graphic",
        "sound/menuhit",
        "sound/spinnerbonus",
        "sound/drum-hitfinish",
        "sound/normal-slidertick",
        "digit/1",
        "digit/0",
        "image/cursor",
        "sound/normal-hitnormal",
        "sound/normal-hitclap",
        ...(id ? [] : ["sound/soft-hitnormal"]),
      ],
    }));
  },
}));

it("swaps the defaults category, overrides one digit, undoes and resets", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => null,
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => {
    await import("./main");
  });
  const get = (selector: string) =>
    document.querySelector<HTMLElement>(selector)!;
  const click = async (selector: string) =>
    act(async () => get(selector).click());
  const changeSelect = async (selector: string, value: string) =>
    act(async () => {
      const select = get(selector) as HTMLSelectElement;
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  const change = async (label: string, value: string) => {
    const button = 'button[aria-label="' + label + '"]';
    if (!get(button))
      return changeSelect('select[aria-label="' + label + '"]', value);
    await click(button);
    await click(
      value === "reset"
        ? ".sources .link"
        : ".source-option:nth-child(" + (Number(value) + 1) + ") button",
    );
    if (value !== "reset") await click(".sources .solid");
  };
  expect(document.body.textContent).not.toMatch(
    /osu! skin editor|originals stay untouched/i,
  );
  function expectClosed() {
    expect(
      document.querySelectorAll(".mix-section .disclosure").length,
    ).toBeGreaterThan(0);
    expect(
      document.querySelectorAll('.disclosure[aria-expanded="true"]'),
    ).toHaveLength(0);
    expect(document.querySelectorAll(".mix-section .entry")).toHaveLength(0);
  }
  await click(".imports button:first-child");
  expect(requests).toHaveBeenCalledWith("new_skin", undefined);
  expect((get(".blank-skin input") as HTMLInputElement).value).toBe("untitled");
  await enter(".blank-skin input", "first skin");
  await click(".imports button:first-child");
  expectClosed();
  await click('[aria-label="cursor"] .disclosure');
  expect(get('[aria-label="source for cursor"]').textContent).toBe("files 2");
  await click("nav button:nth-child(10)");
  await click(".review .solid");
  expect(requests).toHaveBeenCalledWith(
    "export_skin",
    expect.objectContaining({
      name: "first skin",
      plan: expect.objectContaining({
        base: 0,
        edits: {
          "image/cursor": { source: 1 },
          "sound/normal-hitclap": { source: 1 },
        },
      }),
    }),
  );
  await click("footer button:last-child");
  expect(get(".start button").textContent).toContain("try demo skins");
  await click(".start button");
  expectClosed();
  expect(get(".library button:nth-of-type(3)").textContent).toContain(
    "osu! default",
  );
  await click(".library button:nth-of-type(3)");
  expect(get(".library [aria-pressed=true]").textContent).toContain(
    "osu! default",
  );
  await click(".library button:nth-of-type(1)");
  await change("source for cursor category", "2");
  expect(get('[aria-label="source for cursor category"]').textContent).toBe(
    "osu! default",
  );
  await click('[aria-label="undo"]');
  expect(get('[aria-label="hitcircle"]')).toBeNull();
  expect(get(".list")?.textContent).not.toMatch(/hitsounds|sounds/);
  await click('[aria-label="other modes"] .disclosure');
  expect(get('[aria-label="mania notes"]')).toBeNull();
  await click('[aria-label="mania"] .disclosure');
  expect(get('[aria-label="mania notes"]')).toBeTruthy();
  await change("source for mania category", "1");
  expect(get('[aria-label="source for taiko category"]').textContent).toBe(
    "base",
  );
  expect(get('[aria-label="source for catch category"]').textContent).toBe(
    "base",
  );
  await click('[aria-label="undo"]');
  await enter(".list .search input", "mania-note1");
  expect(get(".mix-subgroup .entry").textContent).toBe("mania-note1");
  await enter(".list .search input", "");
  expectClosed();
  await click('[aria-label="gameplay"] .disclosure');
  expect(
    get('[aria-label="hitcircle"] .disclosure').getAttribute("aria-expanded"),
  ).toBe("false");
  await click('[aria-label="hitcircle"] .disclosure');
  expect(get('[aria-label="source for default-1"]')).toBeNull();
  await click('[aria-label="defaults"] .disclosure');
  await click('[aria-label="source for defaults category"]');
  expect(get(".sources .view-size").textContent).toBe("compact view");
  await click(".source-option:nth-child(2) button");
  expect(document.querySelectorAll(".digit-grid > div")).toHaveLength(10);
  expect(get('[aria-label="source for defaults category"]').textContent).toBe(
    "base",
  );
  await click(".sources .solid");
  const current = (k: string) => {
    const control = get('[aria-label="source for ' + k + '"]');
    return control instanceof HTMLSelectElement
      ? control.value
      : control.textContent;
  };
  expect(current("default-0")).toBe("donor");
  expect(current("default-1")).toBe("donor");
  expect(current("hitcircle")).toBe("base");
  await change("source for default-1", "0");
  expect(get('[aria-label="source for defaults category"]').textContent).toBe(
    "mixed",
  );
  await click('[aria-label="undo"]');
  expect(current("default-1")).toBe("donor");
  await change("source for defaults category", "reset");
  expect(current("default-0")).toBe("base");
  expect(current("default-1")).toBe("base");
  await click('[aria-label="source for hitcircle"]');
  expect(get(".sources .view-size").textContent).toBe("compact view");
  await click(".source-option:nth-child(2) button");
  expect(document.querySelectorAll(".source-grid > div")).toHaveLength(1);
  await click(".sources .solid");
  expect(current("hitcircle")).toBe("donor");
  expect(current("hitcircleoverlay")).toBe("base");
  expect(current("defaults category")).toBe("base");
  await click('[aria-label="reset selection"]');
  expect(current("hitcircle")).toBe("base");
  await change("source for hitcircle category", "1");
  expect(current("hitcircle")).toBe("donor");
  expect(current("hitcircleoverlay")).toBe("donor");
  expect(current("defaults category")).toBe("donor");
  await change("source for hitcircle", "0");
  expect(current("hitcircle")).toBe("base");
  expect(current("hitcircleoverlay")).toBe("donor");
  expect(current("defaults category")).toBe("donor");
  await change("source for hitcircle category", "reset");
  expect(current("defaults category")).toBe("base");
  await click('[aria-label="select defaults category"]');
  expect(document.querySelectorAll(".mix-section input:checked").length).toBe(
    3,
  );
  await click(".caption-count button");
  expect(document.querySelectorAll(".mix-section .entry").length).toBe(8);
  await click(".caption-count button");
  expect(document.querySelectorAll(".mix-section .entry").length).toBe(0);

  await click("nav button:nth-child(2)");
  expectClosed();
  expect(get('[aria-label="normal"]')).toBeNull();
  await click('[aria-label="source for gameplay hitsounds category"]');
  await click(".source-option:nth-child(2) button:last-child");
  await click(".sources .solid");
  expectClosed();
  expect(current("interface sounds category")).toBe("base");
  await enter(".list .search input", "spinnerbonus");
  expect(current("spinnerbonus")).toBe("1");
  await enter(".list .search input", "");
  await click('[aria-label="undo"]');
  await click('[aria-label="gameplay hitsounds"] .disclosure');
  expect(
    get('[aria-label="normal"] .disclosure').getAttribute("aria-expanded"),
  ).toBe("false");
  await click('[aria-label="normal"] .disclosure');
  expect(get('[aria-label="soft"] .disclosure')).toBeTruthy();
  await change("source for normal category", "1");
  expect(current("normal-hitclap")).toBe("1");
  expect(current("normal-hitnormal")).toBe("1");
  await click('[aria-label="soft"] .disclosure');
  expect(current("soft-hitnormal")).toBe("0");
  await click('[aria-label="source for gameplay hitsounds category"]');
  await click(".source-option:nth-child(2) button:last-child");
  await click(".sources .solid");
  expect(current("soft-hitnormal")).toBe("");
  expect(current("normal-hitclap")).toBe("1");
  await click('[aria-label="undo"]');
  expect(current("soft-hitnormal")).toBe("0");
  await change("source for soft category", "1");
  expect(current("soft-hitnormal")).toBe("");
  await click('[aria-label="undo"]');
  await click("nav button:nth-child(3)");
  expectClosed();
  expect(document.querySelectorAll(".mix-section")).toHaveLength(3);
  expect(get('[aria-label="hitsounds"] .disclosure')).toBeNull();
  await click('[aria-label="cursor"] .disclosure');
  await click('[aria-label="select cursor category"]');
  const hue = get('input[aria-label="hue"]') as HTMLInputElement;
  expect([hue.min, hue.max]).toEqual(["0", "359"]);
  const input = get('[aria-label="color hex"]') as HTMLInputElement;
  expect(input.value).toBe("#ff8000");
  expect(hue.value).toBe("30");
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, "#00FF00");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(hue.value).toEqual("120");
  expect(
    (get('[aria-label="color picker"]') as HTMLInputElement).value,
  ).toEqual("#00ff00");
  async function enter(selector: string, value: string, key = "Enter") {
    const field = get(selector) as HTMLInputElement;
    await act(async () => {
      field.focus();
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      field.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      field.blur();
    });
  }
  const saturation = get('input[aria-label="saturation"]') as HTMLInputElement;
  expect([saturation.min, saturation.value, saturation.max]).toEqual([
    "-100",
    "0",
    "100",
  ]);
  await enter('[aria-label="saturation value"]', "-25");
  expect(input.value).toBe("#00ff00");
  expect(saturation.value).toBe("-25");
  await enter('[aria-label="hue value"]', "240");
  expect(input.value).toBe("#0000ff");
  expect(saturation.value).toBe("-25");
  await click(".inspector fieldset .link");
  expect(input.value).toBe("#ff8000");
  expect(saturation.value).toBe("0");
  await enter('[aria-label="hue value"]', "120");
  await click("nav button:nth-child(5)");
  await click(".specimen .solid");
  expect(get('[aria-label="digit height"]')).toBeTruthy();
  const height = get('[aria-label="digit height"]') as HTMLInputElement;
  await enter('[aria-label="digit height value"]', "34");
  expect(height.value).toEqual("34");
  await enter('[aria-label="digit height value"]', "25", "Escape");
  expect(height.value).toEqual("34");
  await enter('[aria-label="digit height value"]', "200");
  expect(height.value).toEqual("100");
  await click('[aria-label="undo"]');
  expect(height.value).toEqual("34");
  expect(document.querySelector(".generator .note")).toBeNull();
  await click(".generator-controls .effect input");
  expect(get('[aria-label="gradient angle"]')).toBeTruthy();
  await click("nav button:nth-child(6)");
  expect(document.querySelectorAll(".cleanup details")).toHaveLength(2);
  expect(document.querySelectorAll(".cleanup details[open]")).toHaveLength(0);
  await click(".cleanup button");
  expect(document.querySelectorAll(".cleanup input:checked").length).toBe(1);
  await click(".review-all");
  expect(document.querySelectorAll(".cleanup input:checked")).toHaveLength(3);
  expect(document.querySelectorAll(".cleanup details[open]")).toHaveLength(0);
  await click(".review-all");
  expect(document.querySelectorAll(".cleanup input:checked")).toHaveLength(1);
  await click('[aria-label="undo"]');
  expect(document.querySelectorAll(".cleanup input:checked")).toHaveLength(3);
  await click(".review-all");
  await click("nav button:nth-child(7)");
  const fpsSelector = '[aria-label="animation framerate"]';
  const fps = get(fpsSelector) as HTMLInputElement;
  expect(fps.placeholder).toBe("auto");
  expect(fps.value).toBe("");
  await enter(fpsSelector, "48");
  for (const invalid of ["", "-1", "0", "1.5"]) {
    await enter(fpsSelector, invalid);
    expect(fps.value).toBe("48");
  }
  await click('[aria-label="undo"]');
  expect(fps.value).toBe("");
  await enter(".options .setting input", "my skin");
  await click(".config-head .modes button:nth-child(2)");
  await enter('[aria-label="combo 1 hex"]', "bb44ff");
  await click(".options .palette + .bar button");
  expect(get('[aria-label="combo 2 picker"]')).toBeTruthy();
  await click("nav button:nth-child(8)");
  const cut = get("#hit-cut") as HTMLSelectElement;
  expect(cut.value).toBe("off");
  await changeSelect("#hit-cut", "8");
  await changeSelect("#hit-cut", "12");
  await click('[aria-label="undo"]');
  expect(cut.value).toBe("8");
  await change("generate sd", "missing");
  await click(".options input[type=checkbox]");
  await click(".options .measure button");
  expect(requests).toHaveBeenCalledWith(
    "measure",
    expect.objectContaining({
      plan: expect.objectContaining({
        extras: { sd: "missing", optimize: true, hitCut: "8" },
      }),
    }),
  );
  expect(document.body.textContent).toContain("animations cut2");
  expect(document.body.textContent).toContain("800 b");
  await click("nav button:nth-child(9)");
  expect(get('[aria-label="gameplay preview"]')).toBeTruthy();
  await click(".transport button");
  expect(get('[aria-label="play"]')).toBeTruthy();
  expect(document.querySelectorAll(".viewer select")).toHaveLength(0);
  expect(requests).toHaveBeenCalledWith("beatmap", { id: maps[0].id });
  const random = vi.spyOn(Math, "random").mockReturnValue(0.999);
  await click('[aria-label="randomize map"]');
  random.mockRestore();
  expect(requests).toHaveBeenCalledWith("beatmap", { id: maps[14].id });
  expect(get('[aria-label="play"]')).toBeTruthy();
  expect(get(".viewer").textContent).not.toMatch(
    /song select|open \.osu|demo|cs [\d]|ar [\d]/i,
  );
  expect(get('[aria-label="expand preview"]')).toBeNull();
  expect(get('[aria-label="exit expanded view"]')).toBeNull();
  const volume = get('[aria-label="preview volume"]') as HTMLInputElement;
  expect([volume.min, volume.max, volume.value]).toEqual(["0", "100", "0"]);
  await click(".viewer .modes:last-child button:first-child");
  expect(get('[aria-label="play"]')).toBeTruthy();
  await click(".viewer .modes:last-child button:last-child");
  expect(get('[aria-label="play"]')).toBeTruthy();
  expect(get('[aria-label="song select preview"]')).toBeNull();
  await click(".song-toggle");
  expect(
    get('[aria-label="song select preview"]').getAttribute("viewBox"),
  ).toBe("0 0 1280 720");
  const board = get('[aria-label="song select preview"]');
  const menuImages = Array.from(board.querySelectorAll("image"));
  for (const texture of Object.values(stable)) {
    expect(texture.url).toBeTruthy();
    expect(
      menuImages.some((image) => image.getAttribute("href") === texture.url),
    ).toBe(true);
  }
  expect(board.querySelectorAll('use[href="#ss-cover"]')).toHaveLength(8);
  const grades = menuImages.filter(
    (image) => image.getAttribute("href") === silverSS,
  );
  expect(grades).toHaveLength(8);
  expect(grades[0].getAttribute("width")).toBe(String((34 * 720) / 768));
  expect(grades[0].getAttribute("height")).toBe(String((41 * 720) / 768));
  expect(get('[aria-label="gameplay preview"]')).toBeNull();
  await click(".song-toggle");
  expect(get('[aria-label="gameplay preview"]')).toBeTruthy();
  await click(".results-toggle");
  expect(get('[aria-label="results preview"]').getAttribute("viewBox")).toBe(
    "0 0 1280 720",
  );
  expect(get('[aria-label="gameplay preview"]')).toBeNull();
  const grade = get('[aria-label="result grade"]') as HTMLSelectElement;
  expect(grade.options.length).toBe(8);
  await act(async () => {
    grade.value = "sh";
    grade.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click(".results-controls .modes button:first-child");
  expect(requests).toHaveBeenCalledWith("results", {
    plan: expect.objectContaining({ edits: {}, ini: {} }),
  });
  expect(grade.value).toBe("sh");
  await click(".results-controls .modes button:last-child");
  expect(requests).toHaveBeenCalledWith("results", {
    plan: expect.objectContaining({
      extras: { sd: "missing", optimize: true, hitCut: "8" },
    }),
  });
  await click(".results-toggle");
  expect(get('[aria-label="play"]')).toBeTruthy();
  await click("nav button:nth-child(10)");
  expect((get(".review input") as HTMLInputElement).value).toBe("my skin");
  expect(document.body.textContent).toContain("missing only");
  expect(document.body.textContent).toContain("after frame 8");
  expect(document.body.textContent).toContain("#bb44ff");
  expect(document.body.textContent).toContain("34px");
  expect(document.body.textContent).toContain("old.psd");
  expect(document.body.textContent).not.toContain("extra/alt.png");
  expect(document.body.textContent).toContain("Arial-BoldMT");
  expect(document.body.textContent).toContain("#00ff00");
});

it("shows each number slot using the skin's configured font path", async () => {
  const { numberKeys } = await import("./source");
  const skin = {
    id: 0,
    name: "digits",
    prefix: "numbers",
    combo: "#ffffff",
    count: 4,
    items: ["digit/0", "digit/8", "image/font/score-0", "image/font/score-9"],
    config: { ScorePrefix: "Font\\Score", ComboPrefix: "Numbers" },
  };
  const score = numberKeys(skin, "score");
  expect(score).toHaveLength(10);
  expect([score[0], score[1], score[9]]).toEqual([
    "image/font/score-0",
    undefined,
    "image/font/score-9",
  ]);
  expect(numberKeys(skin, "combo")[8]).toBe("digit/8");
  expect(
    numberKeys({ ...skin, config: {}, items: ["image/score-8"] }, "combo")[8],
  ).toBeUndefined();
  expect(numberKeys(skin, "defaults")[0]).toBe("digit/0");
  const leaderboard = { ...skin, items: [...skin.items, "image/scoreentry-7"] };
  expect(
    numberKeys(leaderboard, "leaderboard numbers").filter(Boolean),
  ).toEqual(["image/scoreentry-7"]);
});
