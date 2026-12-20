// @vitest-environment jsdom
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
          items: ["image/cursor"],
          origin: "folder",
          prefix: "default",
          count: 2,
          combo: "#ffffff",
        })),
      };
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
  await click('[aria-label="cursor"] .disclosure');
  const select = get('[aria-label="source for cursor"]') as HTMLSelectElement;
  await act(async () => {
    select.value = "1";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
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
