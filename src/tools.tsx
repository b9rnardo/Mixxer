import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen } from "lucide-react";
import { ColorField, Range } from "./color";
import type { Plan, Defaults } from "./model";

type Props = { plan: Plan; update: (p: Plan) => void };
type Font = { id: string; name: string; external: boolean };
type Sample = {
  digits: (string | null)[];
  circles: string[];
  overlap: number;
  prefix: string;
};
const fontData = (f: Font) => ({ font: f.id, fontName: f.name });
const gradient = { color: "#ffffff", angle: 90, scale: 100 };
const shadow = {
  color: "#000000",
  angle: 120,
  distance: 3,
  opacity: 70,
  spread: 10,
  blur: 4,
};

export function Generator({ plan, update }: Props) {
  const [fonts, list] = useState<Font[]>([]);
  const [failure, fail] = useState(""),
    [loadError, warn] = useState("");
  const [query, search] = useState(""),
    [sample, show] = useState<Sample>(),
    [busy, wait] = useState(false);
  const d = plan.defaults;
  useEffect(() => {
    invoke<Font[]>("list_fonts")
      .then(list)
      .catch((e) => warn(String(e)));
  }, []);
  const match = fonts.filter((f) =>
    f.name.toLowerCase().includes(query.toLowerCase()),
  );
  const preferred =
    match.find((f) =>
      /^(arial-boldmt|arial-bold|dejavusans-bold|liberationsans-bold)$/i.test(
        f.name,
      ),
    ) ?? match[0];
  function apply(patch: Partial<Defaults>) {
    const initial = d ?? {
      ...fontData(preferred),
      size: 42,
      gap: 3,
      fill: "#ffffff",
    };
    update({
      ...plan,
      defaults: { ...initial, ...patch },
      recipe: { ...plan.recipe, dots: false },
    });
  }
  async function load() {
    try {
      const path = await open({
        title: "Choose a font",
        filters: [
          { name: "font files", extensions: ["ttf", "otf", "ttc", "otc"] },
        ],
      });
      if (!path) return;
      const added = await invoke<Font[]>("load_font", { path });
      list([...added, ...fonts]);
      search("");
      warn("");
      const first = added[0];
      update({
        ...plan,
        defaults: {
          size: 42,
          gap: 3,
          fill: "#ffffff",
          ...d,
          ...fontData(first),
        },
        recipe: { ...plan.recipe, dots: false },
      });
    } catch (e) {
      warn(String(e));
    }
  }
  useEffect(() => {
    let stale = false;
    wait(true);
    fail("");
    const id = setTimeout(
      () =>
        invoke<Sample>("digit_sample", { plan })
          .then((result) => {
            if (!stale) show(result);
          })
          .catch((e) => {
            if (!stale) {
              fail(String(e));
              show(undefined);
            }
          })
          .finally(() => {
            if (!stale) wait(false);
          }),
      140,
    );
    return () => {
      clearTimeout(id);
      stale = true;
    };
  }, [plan]);
  const g = d?.gradient,
    sh = d?.shadow;
  return (
    <div className="generator">
      <section className="scroll specimen">
        <div className="bar spread">
          <h2>hitcircle numbers</h2>
          {d ? (
            <button
              className="link"
              onClick={() => update({ ...plan, defaults: undefined })}
            >
              restore skin digits
            </button>
          ) : (
            <button
              className="solid"
              disabled={!preferred}
              onClick={() => apply({})}
            >
              generate defaults
            </button>
          )}
        </div>
        <div className="digit-stage">
          {sample ? (
            <>
              <div className="digit-grid">
                {sample.digits.map((url, n) =>
                  url ? (
                    <img key={n} src={url} alt={"digit " + n} />
                  ) : (
                    <span
                      key={n}
                      className="muted"
                      aria-label={"missing digit " + n}
                    >
                      —
                    </span>
                  ),
                )}
              </div>
              <div className="number-proof">
                {sample.circles.map((url, i) => (
                  <div key={i}>
                    <img src={url} alt={"combo " + (i + 9)} />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p role="status">{failure || "rendering…"}</p>
          )}
        </div>
        {sample && (
          <>
            <div className="bar spread">
              <span>{sample.prefix}-0…9</span>
              <span>
                {busy ? "rendering…" : d ? "sd + @2x" : "skin digits"}
              </span>
            </div>
            <div className="bar spread">
              <span>hitcircle overlap</span>
              <span>{sample.overlap} px</span>
            </div>
          </>
        )}
      </section>
      <section className="inspector generator-controls">
        <div className="bar spread">
          <h2>typeface</h2>
          <button className="link" onClick={load}>
            <FolderOpen />
            load font
          </button>
        </div>
        {loadError && <p role="alert">{loadError}</p>}
        <input
          type="search"
          className="font-query"
          placeholder="find a font"
          aria-label="find a font"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="font"
          className="wide"
          value={d?.font ?? ""}
          onChange={(e) => {
            const f = fonts.find((f) => f.id === e.target.value);
            if (f) {
              apply(fontData(f));
              search("");
            }
          }}
        >
          <option disabled value="">
            {preferred?.name ??
              (fonts.length ? "no matching fonts" : "loading fonts…")}
          </option>
          {d && !match.some((f) => f.id === d.font) && (
            <option value={d.font}>{d.fontName}</option>
          )}
          {match.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
              {f.external ? " · file" : ""}
            </option>
          ))}
        </select>
        {d && (
          <>
            <Range
              name="digit height"
              value={d.size}
              min={8}
              max={100}
              unit=" px"
              change={(size) => apply({ size })}
            />
            <Range
              name="spacing"
              value={d.gap}
              min={-4}
              max={20}
              unit=" px"
              change={(gap) => apply({ gap })}
            />
            <ColorField
              title={g ? "start" : "fill"}
              value={d.fill}
              change={(fill) => apply({ fill })}
            />
            <label className="bar effect">
              <input
                type="checkbox"
                checked={!!g}
                onChange={(e) =>
                  apply({
                    gradient: e.target.checked
                      ? {
                          ...gradient,
                          color:
                            d.fill === "#ffffff" ? "#a494fc" : gradient.color,
                        }
                      : undefined,
                  })
                }
              />
              gradient overlay
            </label>
            {g && (
              <>
                <ColorField
                  title="end"
                  value={g.color}
                  change={(color) => apply({ gradient: { ...g, color } })}
                />
                <Range
                  name="gradient angle"
                  value={g.angle}
                  min={-180}
                  max={180}
                  unit="°"
                  change={(angle) => apply({ gradient: { ...g, angle } })}
                />
                <Range
                  name="scale"
                  value={g.scale}
                  min={10}
                  max={300}
                  unit="%"
                  change={(scale) => apply({ gradient: { ...g, scale } })}
                />
                <button
                  className="link"
                  onClick={() =>
                    apply({ fill: g.color, gradient: { ...g, color: d.fill } })
                  }
                >
                  reverse gradient
                </button>
              </>
            )}
            <label className="bar effect">
              <input
                type="checkbox"
                checked={!!sh}
                onChange={(e) =>
                  apply({ shadow: e.target.checked ? shadow : undefined })
                }
              />
              drop shadow
            </label>
            {sh && (
              <>
                <ColorField
                  title="shadow"
                  value={sh.color}
                  change={(color) => apply({ shadow: { ...sh, color } })}
                />
                <Range
                  name="opacity"
                  value={sh.opacity}
                  min={0}
                  max={100}
                  unit="%"
                  change={(opacity) => apply({ shadow: { ...sh, opacity } })}
                />
                <Range
                  name="light angle"
                  value={sh.angle}
                  min={-180}
                  max={180}
                  unit="°"
                  change={(angle) => apply({ shadow: { ...sh, angle } })}
                />
                <Range
                  name="distance"
                  value={sh.distance}
                  min={0}
                  max={24}
                  unit=" px"
                  change={(distance) => apply({ shadow: { ...sh, distance } })}
                />
                <Range
                  name="spread"
                  value={sh.spread}
                  min={0}
                  max={100}
                  unit="%"
                  change={(spread) => apply({ shadow: { ...sh, spread } })}
                />
                <Range
                  name="size"
                  value={sh.blur}
                  min={0}
                  max={24}
                  unit=" px"
                  change={(blur) => apply({ shadow: { ...sh, blur } })}
                />
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

type Extra = { path: string; reason: string; bytes: number; review: boolean };
function size(n: number) {
  return n < 1024
    ? n + " b"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " kb"
      : (n / 1048576).toFixed(1) + " mb";
}
export function Cleanup({ plan, update }: Props) {
  const [files, set] = useState<Extra[]>(),
    [error, fail] = useState("");
  const chosen = new Set(plan.excluded);
  useEffect(() => {
    let stale = false;
    invoke<Extra[]>("extras", { base: plan.base, ini: plan.ini })
      .then((data) => {
        if (!stale) set(data);
      })
      .catch((e) => {
        if (!stale) fail(String(e));
      });
    return () => {
      stale = true;
    };
  }, [plan.base, plan.ini]);
  if (!files) return <p>{error || "scanning files…"}</p>;
  const suggested = files.filter((f) => !f.review);
  const review = files.filter((f) => f.review);
  const allReviewed = review.every((f) => chosen.has(f.path));
  function selectGroup(items: Extra[], select: boolean) {
    const next = new Set(chosen);
    for (const file of items) {
      if (select) next.add(file.path);
      else next.delete(file.path);
    }
    update({ ...plan, excluded: [...next] });
  }
  const total = files.reduce(
    (n, f) => n + (chosen.has(f.path) ? f.bytes : 0),
    0,
  );
  return (
    <section className="cleanup">
      <div className="bar spread">
        <h2>extra files {files.length}</h2>
        <div className="bar">
          <button
            disabled={!suggested.length}
            className="link"
            onClick={() => selectGroup(suggested, true)}
          >
            select suggested
          </button>
          <button
            className="link"
            disabled={!chosen.size}
            onClick={() => update({ ...plan, excluded: [] })}
          >
            clear
          </button>
        </div>
      </div>
      <div className="scroll">
        {!files.length && <p>no extra files detected.</p>}
        {[suggested, review].map(
          (items, i) =>
            items.length > 0 && (
              <details key={i}>
                <summary>
                  {i ? "review manually" : "suggested"}{" "}
                  <span className="muted">
                    {items.filter((f) => chosen.has(f.path)).length}/
                    {items.length}
                  </span>
                  {i === 1 && (
                    <button
                      className="link review-all"
                      onClick={(event) => {
                        event.preventDefault();
                        selectGroup(review, !allReviewed);
                      }}
                    >
                      {allReviewed ? "deselect all" : "select all"}
                    </button>
                  )}
                </summary>
                {items.map((f) => (
                  <label key={f.path} className="extra">
                    <input
                      type="checkbox"
                      checked={chosen.has(f.path)}
                      onChange={(e) => {
                        if (e.target.checked) chosen.add(f.path);
                        else chosen.delete(f.path);
                        update({ ...plan, excluded: [...chosen] });
                      }}
                    />
                    <span>{f.path}</span>
                    <span className="muted">{f.reason}</span>
                    <span>{size(f.bytes)}</span>
                  </label>
                ))}
              </details>
            ),
        )}
      </div>
      <div className="bar spread summary">
        <span>{chosen.size} excluded</span>
        <span>{size(total)} saved</span>
      </div>
    </section>
  );
}
