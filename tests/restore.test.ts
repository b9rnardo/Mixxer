// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";

const { invoke, open } = vi.hoisted(() => ({ invoke: vi.fn(), open: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false, invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open, save: vi.fn() }));

it("restores 153 skin paths progressively and preserves the user's base until cleared", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  document.body.innerHTML = '<div id="root"></div>';
  const root = "/osu/Skins";
  localStorage.setItem("mixxer.folders.v1", JSON.stringify([root]));
  const children = Array.from({ length: 153 }, (_, i) => root + "/" + i);
  let next!: () => void;
  let imported = 0;
  invoke.mockImplementation(async (method, args) => {
    if (method === "import_skin") return { children, skins: [], skipped: [] };
    if (method === "clear") return;
    if (method !== "import_folders") throw new Error(method);
    if (imported === 4)
      await new Promise<void>((done) => {
        next = done;
      });
    return {
      skipped: [],
      skins: args.paths.map((path: string) => ({
        id: imported++,
        name: path,
        origin: "folder",
        prefix: "default",
        items: ["image/cursor"],
        combo: "#fff",
        count: 1,
      })),
    };
  });
  await act(async () => {
    await import("../src/main");
  });
  const list = () =>
    document.querySelectorAll<HTMLButtonElement>(".library button");
  expect(open).not.toHaveBeenCalled();
  expect(list()).toHaveLength(4);
  expect(document.querySelector('.library [aria-pressed="true"]')).toBeNull();
  expect(document.querySelector(".start")?.textContent).toContain(
    "start a mix",
  );
  expect(document.querySelector(".shell")?.hasAttribute("inert")).toBe(false);
  await act(async () => list()[1].click());
  await act(async () => next());
  expect(list()).toHaveLength(153);
  expect(list()[1].getAttribute("aria-pressed")).toBe("true");
  await act(async () =>
    document
      .querySelector<HTMLButtonElement>("footer button:last-child")!
      .click(),
  );
  expect(list()).toHaveLength(0);
  expect(localStorage.getItem("mixxer.folders.v1")).toBeNull();
});
