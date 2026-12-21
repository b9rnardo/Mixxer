// @vitest-environment jsdom
import guestAvatar from "../src/assets/imgi-plays.jpeg";
import { act } from "react";
import { expect, it, vi } from "vitest";

const { invoke, open, menu, popup } = vi.hoisted(() => ({
  invoke: vi.fn(),
  open: vi.fn(),
  menu: vi.fn(),
  popup: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false, invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open, save: vi.fn() }));
vi.mock("@tauri-apps/api/menu", () => ({ Menu: { new: menu } }));

it("loads one collection, reveals the selected source, and exports original folders", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  document.body.innerHTML = '<div id="root"></div>';
  open.mockResolvedValueOnce("/osu/Skins").mockResolvedValueOnce("/exports");
  menu.mockResolvedValue({ popup, close: vi.fn() });
  invoke.mockImplementation(async (method) => {
    if (method === "import_skin")
      return {
        skipped: [],
        skins: ["red", "blue"].map((name, id) => ({
          id,
          name,
          items: [
            "image/cursor",
            ...Array.from(
              { length: id ? 1 : 16 },
              (_, i) => "image/menu-part-" + i,
            ),
            "image/hit0-0",
            "image/hit0-1",
            ...(id ? [] : ["image/hit0", "image/hit0-2", "image/hit0-10"]),
            "image/selection-mode",
            "image/menu-button-background",
            "image/star",
            ...(id
              ? []
              : [
                  "image/cursortrail",
                  "image/selection-mode-over",
                  "image/star2",
                ]),
          ],
          origin: "folder",
          prefix: "default",
          count: 2,
          combo: "#ffffff",
        })),
      };
    if (method === "song_select") return { sprites: {}, config: {} };
    if (method === "export_originals") return [];
    if (method !== "reveal_element") throw new Error(method);
  });
  await act(async () => {
    await import("../src/main");
  });
  const get = (selector: string) =>
    document.querySelector<HTMLElement>(selector)!;
  const click = async (selector: string) =>
    act(async () => get(selector).click());
  await click(".imports button:last-child");
  expect(open).toHaveBeenCalledWith(
    expect.objectContaining({ directory: true, multiple: false }),
  );
  expect(invoke).toHaveBeenCalledWith("import_skin", { path: "/osu/Skins" });
  expect(document.querySelectorAll(".library button")).toHaveLength(2);
  expect(get('.library [aria-pressed="true"]')).toBeNull();
  await click(".start .solid");
  expect(get(".source-option small")).toBeNull();
  await click(".source-option button");
  await click('[aria-label="source for interface category"]');
  expect(document.querySelectorAll(".source-grid .picture")).toHaveLength(15);
  await click('[aria-label="next images"]');
  expect(document.querySelectorAll(".source-grid .picture")).toHaveLength(1);
  expect(get(".source-grid small").textContent).toBe("menu-part-15");
  await click(".source-option:nth-child(2) button");
  expect(get(".source-pages")).toBeNull();
  expect(get(".source-grid small").textContent).toBe("menu-part-0");
  await click('.sources [aria-label="close"]');
  await click('[aria-label="gameplay"] .disclosure');
  await click('[aria-label="hit results"] .disclosure');
  const results = '[aria-label="hit results"] ';
  expect(document.querySelectorAll(results + ".entry")).toHaveLength(1);
  expect(get(results + ".entry").textContent).toBe("hit0");
  await click('[aria-label="source for hit0"]');
  expect(get(".sources.wide")).toBeTruthy();
  expect(document.querySelectorAll(".source-grid > div")).toHaveLength(1);
  await click(".source-option:nth-child(2) button");
  expect(get('[aria-label="source for hit0"]').textContent).toBe("red");
  await click(".sources .solid");
  expect(get('[aria-label="source for hit0"]').textContent).toBe("blue");
  await click('[aria-label="undo"]');
  expect(get('[aria-label="source for hit0"]').textContent).toBe("red");
  await click('[aria-label="gameplay"] .disclosure');
  await click('[aria-label="song select"] .disclosure');
  const roll = vi.spyOn(Math, "random").mockReturnValue(0.00999);
  await click('[aria-label="source for carousel category"]');
  const profile = () => get('.song-stage [aria-label="song select preview"]');
  expect(profile().textContent).toContain("IMGI_Plays");
  expect(profile().textContent).toContain("Performance: 0pp");
  expect(profile().textContent).not.toContain("#22171");
  expect(profile().querySelector(`image[href="${guestAvatar}"]`)).toBeTruthy();
  roll.mockReturnValue(0.01);
  await click(".source-option:nth-child(2) button");
  expect(profile().textContent).toContain("IMGI_Plays");
  await click(".song-parts");
  await click(".song-parts");
  expect(profile().textContent).not.toContain("IMGI_Plays");
  expect(profile().textContent).toContain("#22171");
  roll.mockRestore();
  await click(".sources .solid");
  await click('[aria-label="carousel"] .disclosure');
  expect(get('[aria-label="source for star2"]').textContent).toBe("not in mix");
  expect(
    get('[aria-label="source for selection buttons category"]').textContent,
  ).toBe("red");
  await click('[aria-label="selection buttons"] .disclosure');
  await click('[aria-label="source for selection-mode"]');
  await click(".source-option:nth-child(2) button");
  await click(".sources .solid");
  expect(get('[aria-label="source for selection-mode-over"]').textContent).toBe(
    "not in mix",
  );
  await click('[aria-label="song select"] .disclosure');
  await click('[aria-label="cursor"] .disclosure');
  expect(JSON.parse(localStorage.getItem("mixxer.folders.v1")!)).toEqual([
    "/osu/Skins",
  ]);
  await click('[aria-label="source for cursor"]');
  const search = get(".sources input") as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(search, "blu");
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(document.querySelectorAll(".source-option")).toHaveLength(1);
  await click(".source-option button");
  await click(".sources .solid");
  expect(get('[aria-label="source for cursor category"]').textContent).toBe(
    "blue",
  );
  expect(get('[aria-label="source for cursortrail"]').textContent).toBe(
    "not in mix",
  );
  await click('[aria-label="undo"]');
  expect(get('[aria-label="source for cursortrail"]').textContent).toBe("red");
  await click('[aria-label="redo"]');
  await act(async () => {
    get(".row .entry").dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
  });
  await vi.waitFor(() => expect(popup).toHaveBeenCalled());
  const item = menu.mock.calls[0][0].items[0];
  expect(item.text).toBe("Show in folder");
  expect(invoke).not.toHaveBeenCalledWith("reveal_element", expect.anything());
  item.action();
  expect(invoke).toHaveBeenCalledWith("reveal_element", {
    source: 1,
    key: "image/cursor",
  });
  await click("nav button:nth-child(10)");
  await click(".originals button");
  expect(invoke).toHaveBeenCalledWith("export_originals", { path: "/exports" });
  expect(get(".toast").textContent).toContain("exported 2 of 2 skins");
  expect(get(".review").textContent).toContain("blue");
});
