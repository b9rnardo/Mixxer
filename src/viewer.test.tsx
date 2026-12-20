// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi } from "vitest";
import { Viewer, randomMap, type PreviewSession } from "./viewer";
import { initial } from "./model";
import maps from "./preview-maps.json";
import { invoke } from "@tauri-apps/api/core";

const draw = vi.hoisted(() => vi.fn());
vi.mock("./gameplay", () => ({
  decode: async () => ({}),
  renderer: () => draw,
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

it("randomizes without choosing the current beatmap", () => {
  for (const m of maps) {
    const next = randomMap(m.id);
    expect(next).not.toBe(m.id);
    expect(maps.some((other) => other.id === next)).toBe(true);
    expect(randomMap(m.id, [m])).toBe(m.id);
  }
});

it("starts on the kiai hit, keeps live gain across maps and skips broken samples", async () => {
  const base = {
    name: "base",
    id: 0,
    prefix: "default",
    combo: "#ffffff",
    count: 2,
    items: ["sound/soft-hitclap"],
  };
  const plan = initial(base);
  const original = JSON.stringify(plan);
  const session: PreviewSession = { volume: 45 };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const gains: GainNode[] = [];
  const play = vi.fn(),
    stop = vi.fn(),
    close = vi.fn();
  class Audio {
    destination = {};
    async resume() {}
    async close() {
      close();
    }
    createGain() {
      const gain = {
        connect: vi.fn(),
        gain: { value: 1 },
      } as unknown as GainNode;
      gains.push(gain);
      return gain;
    }
    createBufferSource() {
      return { connect: vi.fn(), start: play, stop };
    }
    async decodeAudioData() {
      return {};
    }
  }
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("AudioContext", Audio);
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as CanvasRenderingContext2D,
  );
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const note = (time: number) => ({
    start: time,
    end: time,
    x: 42,
    y: 12,
    spans: 1,
    path: [],
    spin: false,
    number: 1,
    color: 0,
    step: 1,
    sounds: [["soft-hitnormal", "soft-hitclap"]],
  });
  vi.mocked(invoke).mockImplementation(async (method, args): Promise<any> => {
    if (method === "scene") return { sprites: {}, config: {} };
    if (method === "beatmap") {
      const kiai = (args as { id: number }).id === maps[0].id ? 2400 : 5600;
      return {
        cs: 4,
        ar: 8,
        leniency: 0.7,
        notes: [note(1000), note(kiai)],
        kiai,
      };
    }
    if (method === "preview") {
      if ((args as { key: string }).key.endsWith("clap"))
        throw Error("bad sample");
      return new ArrayBuffer(24);
    }
    throw Error(method);
  });
  const click = async (label: string) =>
    act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!
        .click(),
    );
  try {
    await act(async () =>
      root.render(<Viewer plan={plan} session={session} base={base} />),
    );
    expect(draw).toHaveBeenLastCalledWith(2400);
    expect(invoke).toHaveBeenCalledWith(
      "preview",
      expect.objectContaining({
        key: "sound/soft-hitnormal",
        gameplay: true,
      }),
    );
    expect(play).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(gains[0].gain.value).toBe(0.45);
    const input = container.querySelector<HTMLInputElement>(
      '[aria-label="preview volume"]',
    )!;
    async function volume(n: number) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(input, String(n));
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    await volume(100);
    expect(gains[0].gain.value).toBe(1);
    await volume(23);
    expect(gains[0].gain.value).toBe(0.23);
    expect(stop).not.toHaveBeenCalled();
    expect(gains).toHaveLength(1);
    await click("pause");
    expect(stop).toHaveBeenCalled();
    await click("randomize map");
    expect(draw).toHaveBeenLastCalledWith(5600);
    expect(input.value).toBe("23");
    expect(gains.at(-1)?.gain.value).toBe(0.23);
    expect(play).toHaveBeenCalledTimes(1);
    await click("play");
    expect(play).toHaveBeenCalledTimes(2);
    await click("mute preview");
    expect(input.value).toBe("0");
    expect(gains[0].gain.value).toBe(0);
    await click("unmute preview");
    expect(input.value).toBe("23");
    expect(gains).toHaveLength(1);
    expect(gains[0].gain.value).toBe(0.23);
    expect(JSON.stringify(plan)).toBe(original);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
