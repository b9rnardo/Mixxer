import { useState, useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { Minus, Square, Copy, X, Sun, Moon, Download } from "lucide-react";
export const win = isTauri() ? getCurrentWindow() : null;
type Props = {
  error: (s: string) => void;
  install: (version: string) => void;
  busy: boolean;
};
export function Titlebar({ error, install, busy }: Props) {
  const [version, offer] = useState<string | null>(null);
  useEffect(() => {
    if (!win) return;
    void invoke<string | null>("check_update")
      .then(offer)
      .catch(() => {});
  }, []);
  const [max, setMax] = useState(false),
    [focused, focus] = useState(true);
  const [dark, theme] = useState(() =>
    localStorage.theme
      ? localStorage.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    localStorage.theme = document.documentElement.dataset.theme = dark
      ? "dark"
      : "light";
  }, [dark]);
  useEffect(() => {
    if (!win) return;
    const update = () => void win?.isMaximized().then(setMax);
    update();
    const listeners = [
      win.onResized(update),
      win.onFocusChanged((e) => focus(e.payload)),
    ];
    return () => listeners.forEach((p) => void p.then((f) => f()));
  }, []);
  const action = (p?: Promise<void>) => p?.catch((e) => error(String(e)));
  const toggle = () => action(win?.toggleMaximize());
  const name = max ? "restore window" : "maximize window";
  const themeLabel = dark ? "use light theme" : "use dark theme";
  return (
    <header className={focused ? "" : "unfocused"}>
      <div className="drag" data-tauri-drag-region>
        <strong>
          <svg
            width="32"
            height="24"
            viewBox="0 0 32 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <circle cx="10.5" cy="12" r="9" />
            <circle cx="21.5" cy="12" r="9" />
          </svg>
          mixxer
        </strong>
      </div>
      {version && (
        <button
          className="update-app"
          disabled={busy}
          onClick={() => install(version)}
        >
          <Download />
          update to {version}
        </button>
      )}
      <button
        title={themeLabel}
        aria-label={themeLabel}
        onClick={() => theme(!dark)}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
      <i />
      <button
        title="minimize window"
        aria-label="minimize window"
        onClick={() => action(win?.minimize())}
      >
        <Minus />
      </button>
      <button title={name} aria-label={name} onClick={toggle}>
        {max ? <Copy /> : <Square />}
      </button>
      <button
        title="close window"
        aria-label="close window"
        className="close"
        onClick={() => action(win?.close())}
      >
        <X />
      </button>
    </header>
  );
}
