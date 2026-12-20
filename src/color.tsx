import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { resetColor, type Edit } from "./model";

export function hueOf(hex: string): number | null {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const high = Math.max(r, g, b),
    delta = high - Math.min(r, g, b);
  if (!delta) return null;
  const sector =
    high === r
      ? (g - b) / delta
      : high === g
        ? 2 + (b - r) / delta
        : 4 + (r - g) / delta;
  return Math.round((sector * 60 + 360) % 360) % 360;
}
export function hueColor(h: number) {
  const x = Math.round(255 * (1 - Math.abs(((h / 60) % 2) - 1)));
  const channels = [
    [255, x, 0],
    [x, 255, 0],
    [0, 255, x],
    [0, x, 255],
    [x, 0, 255],
    [255, 0, x],
  ][Math.floor(h / 60) % 6];
  return "#" + channels.map((c) => c.toString(16).padStart(2, "0")).join("");
}
export function ColorField({
  title,
  value,
  change,
}: {
  title: string;
  value: string;
  change: (v: string) => void;
}) {
  const [draft, set] = useState(value);
  useEffect(() => set(value), [value]);
  const valid = /^#?[0-9a-f]{6}$/i.test(draft);
  return (
    <div className="bar spread color-field">
      <span>{title}</span>
      <div className="bar">
        <input
          type="color"
          aria-label={title + " picker"}
          value={value}
          onChange={(e) => change(e.target.value)}
        />
        <input
          className="hex"
          aria-label={title + " hex"}
          type="text"
          spellCheck={false}
          maxLength={7}
          value={draft}
          aria-invalid={!valid}

          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const raw = e.target.value.trim();
            set(raw);
            if (/^#?[0-9a-f]{6}$/i.test(raw))
              change("#" + raw.replace("#", "").toLowerCase());
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
          onBlur={() => set(value)}
        />
      </div>
    </div>
  );
}
export function Range({
  name,
  value,
  min,
  max,
  unit = "",
  change,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  change: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="field">
      <span className="bar spread">
        {name}
        <label className="numeric">
          <input
            type="text"
            inputMode="numeric"
            aria-label={name + " value"}
            value={draft ?? String(value)}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                e.stopPropagation();
                e.currentTarget.value = String(value);
                e.currentTarget.blur();
              }
            }}
            onBlur={(e) => {
              const raw = e.currentTarget.value.trim();
              const n = Math.min(max, Math.max(min, Number(raw)));
              if (/^[+-]?\d+$/.test(raw) && n !== value) change(n);
              setDraft(null);
            }}
          />
          {unit}
        </label>
      </span>
      <input
        className={name === "hue" ? "hue" : ""}
        aria-label={name}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </div>
  );
}
export function HueShift({
  item,
  source,
  edit,
  change,
}: {
  item: string;
  source: number;
  edit: Edit;
  change: (e: Edit) => void;
}) {
  const [original, setOriginal] = useState<string | null>();
  useEffect(() => {
    let stale = false;
    invoke<string | null>("main_color", { key: item, source })
      .then((color) => {
        if (!stale) setOriginal(color);
      })
      .catch(() => {
        if (!stale) setOriginal(undefined);
      });
    return () => {
      stale = true;
    };
  }, [item, source]);
  const value = edit.target ?? original ?? "#808080";
  const h = hueOf(value);
  const neutral = !!edit.target && h === null;
  const apply = (target: string) => {
    if (hueOf(target) === null) change({ target, saturation: -100 });
    else if (neutral) change({ target, saturation: undefined });
    else change({ target });
  };
  return (
    <>
      <div className="bar spread">
        <span>{original === null ? "grayscale" : "target hue"}</span>
        <button className="link" onClick={() => change(resetColor)}>
          reset color
        </button>
      </div>
      <ColorField title="color" value={value} change={apply} />
      <Range
        name="hue"
        value={h ?? 0}
        min={0}
        max={359}
        unit="°"
        change={(v) => apply(hueColor(v))}
      />
      <Range
        name="saturation"
        value={edit.saturation ?? 0}
        min={-100}
        max={100}
        unit="%"
        change={(saturation) =>
          change(neutral ? { target: undefined, saturation } : { saturation })
        }
      />
      <Range
        name="lightness"
        value={edit.light ?? 0}
        min={-100}
        max={100}
        unit="%"
        change={(light) => change({ light })}
      />
    </>
  );
}
