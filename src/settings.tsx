import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ColorField } from "./color";
import { defaultName, type Plan, type Skin } from "./model";

type Props = { plan: Plan; update: (p: Plan) => void };
type Report = {
  generated: number;
  trimmed: number;
  reduced: number;
  saved: number;
  total: number;
  skipped: number;
};
const bytes = (n: number) =>
  n < 1024
    ? n + " b"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " kb"
      : (n / 1048576).toFixed(2) + " mb";

export function Extras({ plan, output, update }: Props & { output: Plan }) {
  const { sd, hitCut, optimize } = plan.extras;
  function setExtras(change: Partial<Plan["extras"]>) {
    update({ ...plan, extras: { ...plan.extras, ...change } });
  }
  const [pending, wait] = useState(false);
  const [result, show] = useState<{
    plan: Plan;
    data?: Report;
    error?: string;
  }>();
  async function measure() {
    wait(true);
    show(undefined);
    try {
      show({
        plan,
        data: await invoke<Report>("measure", {
          plan: output,
          name: plan.name,
        }),
      });
    } catch (e) {
      show({ plan, error: String(e) });
    } finally {
      wait(false);
    }
  }
  const report = result?.plan === plan ? result.data : undefined;
  return (
    <section className="scroll options">
      <div className="setting">
        <label htmlFor="sd">@2x → sd</label>
        <select
          id="sd"
          aria-label="generate sd"
          value={sd}
          onChange={(e) => setExtras({ sd: e.target.value as typeof sd })}
        >
          <option value="off">off</option>
          <option value="missing">missing only</option>
          <option value="replace">replace sd</option>
        </select>
      </div>
      <div className="setting">
        <label htmlFor="hit-cut">cut x50 / x100 animation</label>
        <select
          id="hit-cut"
          value={hitCut}
          onChange={(e) =>
            setExtras({ hitCut: e.target.value as typeof hitCut })
          }
        >
          <option value="off">off</option>
          <option value="8">after frame 8</option>
          <option value="12">after frame 12</option>
        </select>
      </div>
      <label className="setting">
        optimize png · lossless
        <input
          type="checkbox"
          checked={optimize}
          onChange={(e) => setExtras({ optimize: e.target.checked })}
        />
      </label>
      <div className="bar spread measure">
        <button
          className="solid"
          disabled={pending || !plan.name.trim()}
          onClick={measure}
        >
          {pending ? "checking…" : "check sizes"}
        </button>
        {report && <span>{bytes(report.total)} · unpacked</span>}
      </div>
      {result?.plan === plan && result.error && (
        <p role="alert">{result.error}</p>
      )}
      {report && (
        <>
          <div className="setting">
            sd generated<span>{report.generated}</span>
          </div>
          {hitCut !== "off" && (
            <div className="setting">
              animations cut<span>{report.trimmed}</span>
            </div>
          )}
          <div className="setting">
            pngs reduced<span>{report.reduced}</span>
          </div>
          <div className="setting">
            compression savings<span>{bytes(report.saved)}</span>
          </div>
          {report.skipped > 0 && (
            <div className="setting">
              skipped<span>{report.skipped}</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}

const toggles: Record<string, boolean> = {
  CursorCentre: true,
  CursorExpand: true,
  CursorRotate: true,
  CursorTrailRotate: true,
  HitCircleOverlayAboveNumber: true,
  LayeredHitSounds: true,
  SliderBallFlip: true,
  AllowSliderBallTint: false,
  ComboBurstRandom: false,
  SpinnerFadePlayfield: false,
  SpinnerFrequencyModulate: true,
  SpinnerNoBlink: false,
};
const palette: Record<string, string> = {
  SliderTrackOverride: "#333333",
  SliderBorder: "#ffffff",
  SliderBall: "#02aaff",
  SongSelectActiveText: "#000000",
  SongSelectInactiveText: "#ffffff",
  InputOverlayText: "#000000",
  MenuGlow: "#004e9b",
  SpinnerBackground: "#646464",
  StarBreakAdditive: "#ffb6c1",
};
const title = (key: string) =>
  key.replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase();
const versions = [
  "latest",
  "2.7",
  "2.6",
  "2.5",
  "2.4",
  "2.3",
  "2.2",
  "2.1",
  "2.0",
  "1.0",
];
function Integer({
  name,
  value,
  change,
}: {
  name: string;
  value: string;
  change: (n: string) => void;
}) {
  const [draft, set] = useState<string>();
  const fps = name === "animation framerate";
  return (
    <label className="setting">
      {name}
      <input
        type="number"
        aria-label={name}
        placeholder={fps ? "auto" : undefined}
        min={fps ? 1 : -2048}
        max={fps ? 1000 : 2048}
        value={draft ?? value}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.currentTarget.value = value;
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          const input = e.currentTarget;
          if (input.validity.valid && (!fps || input.value !== "")) {
            const v = fps ? String(input.valueAsNumber) : input.value;
            if (v !== value) change(v);
          }
          set(undefined);
        }}
      />
    </label>
  );
}
export function Config({ plan, base, update }: Props & { base: Skin }) {
  const [tab, go] = useState("general");
  const values = { ...base.config, ...plan.ini };
  const converted = plan.recipe.mode !== "original";
  function edit(key: string, value: string) {
    const ini = { ...plan.ini };
    if (value === (base.config?.[key] ?? "")) delete ini[key];
    else ini[key] = value;
    update({
      ...plan,
      ini,
      recipe: !converted
        ? { ...plan.recipe, combo: ini.Combo1 || base.combo }
        : plan.recipe,
    });
  }
  const version = values.Version || "1.0";
  const combos = Array.from({ length: 8 }, (_, i) => "Combo" + (i + 1));
  const last = Math.max(1, ...combos.map((k, i) => (values[k] ? i + 1 : 0)));
  return (
    <section className="scroll options">
      <div className="bar spread config-head">
        <div className="bar modes">
          {["general", "colors", "fonts"].map((t) => (
            <button
              className="box"
              key={t}
              aria-pressed={tab === t}
              onClick={() => go(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <button
          className="link"
          disabled={
            !Object.keys(plan.ini).length && plan.name === defaultName(base)
          }
          onClick={() =>
            update({
              ...plan,
              ini: {},
              name: defaultName(base),
              recipe: converted
                ? plan.recipe
                : { ...plan.recipe, combo: base.combo },
            })
          }
        >
          reset skin.ini
        </button>
      </div>
      {tab === "general" && (
        <>
          <label className="setting">
            name
            <input
              type="text"
              value={plan.name}
              maxLength={256}
              onChange={(e) => update({ ...plan, name: e.target.value })}
            />
          </label>
          <label className="setting">
            author
            <input
              type="text"
              value={values.Author ?? ""}
              maxLength={256}
              onChange={(e) => edit("Author", e.target.value)}
            />
          </label>
          <label className="setting">
            version
            <select
              value={version}
              onChange={(e) => edit("Version", e.target.value)}
            >
              {[...new Set([...versions, version])].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <Integer
            name="animation framerate"
            value={
              Number(values.AnimationFramerate) > 0
                ? values.AnimationFramerate
                : ""
            }
            change={(v) => edit("AnimationFramerate", v)}
          />
          <div className="switches">
            {Object.entries(toggles).map(([k, def]) => {
              const locked = k === "HitCircleOverlayAboveNumber" && converted;
              return (
                <label key={k} className="setting">
                  {title(k)}
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={!locked && (values[k] ? values[k] === "1" : def)}
                    onChange={(e) => edit(k, e.target.checked ? "1" : "0")}
                  />
                </label>
              );
            })}
          </div>
        </>
      )}
      {tab === "colors" && (
        <>
          {converted ? (
            <ColorField
              title="combo 1"
              value={plan.recipe.combo}
              change={(combo) =>
                update({ ...plan, recipe: { ...plan.recipe, combo } })
              }
            />
          ) : (
            <>
              <div className="palette">
                {combos.slice(0, last).map((k) => (
                  <ColorField
                    key={k}
                    title={title(k)}
                    value={values[k] || base.combo}
                    change={(v) => edit(k, v)}
                  />
                ))}
              </div>
              <div className="bar">
                <button
                  className="link"
                  disabled={last >= 8}
                  onClick={() =>
                    edit(
                      combos[last],
                      ["#ffc000", "#00ca00", "#127cff", "#f21839"][last % 4],
                    )
                  }
                >
                  + combo
                </button>
                <button
                  className="link"
                  disabled={last <= 1}
                  onClick={() => edit(combos[last - 1], "")}
                >
                  − combo
                </button>
              </div>
            </>
          )}
          <div className="palette effect">
            {Object.entries(palette).map(([k, fallback]) => (
              <div className="optional-color" key={k}>
                <input
                  type="checkbox"
                  aria-label={"enable " + title(k)}
                  checked={!!values[k]}
                  onChange={(e) => edit(k, e.target.checked ? fallback : "")}
                />
                <ColorField
                  title={title(k)}
                  value={
                    values[k] ||
                    (k === "SliderTrackOverride" ? plan.recipe.combo : fallback)
                  }
                  change={(v) => edit(k, v)}
                />
              </div>
            ))}
          </div>
        </>
      )}
      {tab === "fonts" && (
        <>
          <div className="setting">
            hitcircle prefix<span>{base.prefix}</span>
          </div>
          {["HitCircleOverlap", "ScoreOverlap", "ComboOverlap"].map((k) =>
            k === "HitCircleOverlap" && (converted || plan.defaults) ? (
              <div key={k} className="setting">
                hitcircle overlap<span>auto</span>
              </div>
            ) : (
              <Integer
                key={k}
                name={title(k)}
                value={values[k] || (k === "HitCircleOverlap" ? "-2" : "0")}
                change={(v) => edit(k, v)}
              />
            ),
          )}
        </>
      )}
    </section>
  );
}
