// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true, invoke }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => {
    const listen = async () => () => {};
    return {
      isMaximized: async () => false,
      onResized: listen,
      onFocusChanged: listen,
      onDragDropEvent: listen,
      onCloseRequested: listen,
    };
  },
}));

it("checks once without blocking startup and waits for confirmation before installing", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  document.body.innerHTML = '<div id="root"></div>';
  let resolve!: (version: string) => void;
  invoke.mockReturnValueOnce(new Promise<string>((done) => (resolve = done)));
  await act(async () => {
    await import("../src/main");
  });
  const find = (selector: string) =>
    document.querySelector<HTMLElement>(selector);
  const click = async (selector: string) =>
    act(async () => find(selector)!.click());
  expect(invoke).toHaveBeenCalledWith("check_update");
  expect(find(".imports button:enabled")).toBeTruthy();
  expect(find(".update-app")).toBeNull();
  await act(async () => resolve("1.2.3"));
  expect(find(".update-app")?.textContent).toContain("1.2.3");
  await click(".update-app");
  expect(find("dialog[open]")?.textContent).toContain("restart");
  await click("dialog .box");
  expect(invoke).toHaveBeenCalledTimes(1);
  invoke.mockResolvedValueOnce({
    id: 0,
    name: "untitled",
    items: [],
    prefix: "default",
    combo: "#ffffff",
    count: 1,
  });
  await click(".imports button:first-child");
  await click("nav button:nth-child(8)");
  await click(".options input[type=checkbox]");
  await click(".update-app");
  expect(find("dialog")?.textContent).toContain("unexported changes");
  invoke.mockRejectedValueOnce("Update failed.");
  await click("dialog .solid");
  expect(invoke).toHaveBeenLastCalledWith("install_update", {
    version: "1.2.3",
  });
  expect(find(".toast")?.textContent).toContain("Update failed.");
  expect(find(".update-app:enabled")).toBeTruthy();
  expect(invoke.mock.calls.filter(([m]) => m === "check_update")).toHaveLength(
    1,
  );
});
