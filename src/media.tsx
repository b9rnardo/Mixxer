import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Play, Square } from "lucide-react";
import { type Plan, type Skin, label } from "./model";

function preview(plan: Plan, key: string, thumb = false, composite = false) {
  return invoke<ArrayBuffer>("preview", { plan, key, thumb, composite });
}
type PictureProps = {
  plan: Plan;
  item: string;
  skin?: Skin;
  thumb?: boolean;
  mix?: boolean;
};

export function Picture(props: PictureProps) {
  const { skin, item, plan } = props;
  const frames = skin?.animations?.[item]?.frames;
  if (!frames) return <Still {...props} />;
  const rate = Number(
    plan.ini.AnimationFramerate ?? skin?.config?.AnimationFramerate,
  );
  const fps = Math.min(60, rate > 0 ? rate : frames.length);
  return <Animation {...props} frames={frames} fps={fps} />;
}

function Animation({
  item,
  plan,
  thumb = false,
  frames,
  fps,
}: PictureProps & { frames: string[]; fps: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, show] = useState("");
  const [error, fail] = useState("");
  const edit = plan.edits[item];
  const latest = useRef(plan);
  latest.current = plan;
  useEffect(() => {
    let stop: (() => void) | undefined;
    let closed = false;
    show("");
    fail("");
    // Fetch one frame at a time, only for visible tiles. Reuse compressed
    // frames across loops, with bounded memory for long, high-res sequences.
    function play() {
      let stopped = false,
        index = 0,
        timer = 0,
        bytes = 0;
      const cache = new Map<string, string>();
      let transient = "";
      const step = async () => {
        const started = performance.now();
        const key = frames[index];
        try {
          let url = cache.get(key);
          if (!url) {
            const data = await preview(
              { ...latest.current, edits: { [key]: edit ?? {} } },
              key,
              thumb,
            );
            if (stopped) return;
            const blob = new Blob([data], { type: "image/png" });
            url = URL.createObjectURL(blob);
            if (bytes + blob.size <= (thumb ? 2 : 16) * 1024 * 1024) {
              cache.set(key, url);
              bytes += blob.size;
            }
          }
          if (transient) URL.revokeObjectURL(transient);
          transient = cache.has(key) ? "" : url;
          show(url);
          fail("");
        } catch (e) {
          if (!stopped) fail(String(e));
        }
        if (!stopped && frames.length > 1) {
          index = (index + 1) % frames.length;
          timer = window.setTimeout(
            step,
            Math.max(0, 1000 / fps - (performance.now() - started)),
          );
        }
      };
      timer = window.setTimeout(step, thumb ? 80 : 12);
      return () => {
        stopped = true;
        clearTimeout(timer);
        if (transient) URL.revokeObjectURL(transient);
        for (const url of cache.values()) URL.revokeObjectURL(url);
        cache.clear();
      };
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (closed) return;
      if (entry.isIntersecting) stop ??= play();
      else if (stop) {
        stop();
        stop = undefined;
        show("");
      }
    });
    observer.observe(ref.current!);
    return () => {
      closed = true;
      observer.disconnect();
      stop?.();
    };
  }, [plan.base, edit, frames, thumb, fps]);
  return (
    <div
      ref={ref}
      className={thumb ? "thumb" : "picture"}
      title={error || label(item)}
    >
      {src ? (
        <img src={src} alt={label(item)} />
      ) : error ? (
        thumb ? (
          "!"
        ) : (
          error
        )
      ) : (
        "…"
      )}
    </div>
  );
}

function Still({ plan, item, thumb = false, mix = false }: PictureProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, set] = useState(""),
    [failure, fail] = useState("");
  const composite = mix && item === "image/hitcircle";
  const change = JSON.stringify(
    composite
      ? [
          plan.edits[item],
          plan.edits["image/hitcircleoverlay"],
          plan.edits["digit/1"],
          plan.recipe.combo,
          plan.ini,
          plan.defaults,
        ]
      : plan.edits[item],
  );
  const latest = useRef(plan);
  latest.current = plan;
  const request = useRef<() => void>(() => {});
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  useEffect(() => {
    set("");
    fail("");
    let closed = false,
      visible = false,
      running = false,
      pending = false,
      timer = 0;
    // Only one render in flight per element. Continuous drags can show
    // intermediate frames and only the most recent edit waits in the queue.
    const render = async () => {
      timer = 0;
      if (closed || !visible || running || !pending) return;
      pending = false;
      running = true;
      const p = latest.current;
      try {
        const data = await preview(
          composite ? p : { ...p, edits: { [item]: p.edits[item] ?? {} } },
          item,
          thumb,
          composite,
        );
        if (!closed) {
          fail("");
          set(URL.createObjectURL(new Blob([data], { type: "image/png" })));
        }
      } catch (e) {
        if (!closed && !pending) {
          set("");
          fail(String(e));
        }
      } finally {
        running = false;
        if (pending && !closed) schedule();
      }
    };
    const schedule = () => {
      pending = true;
      if (!running && visible && !timer)
        timer = window.setTimeout(render, thumb ? 80 : 12);
    };
    request.current = schedule;
    const observer = new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (visible && pending) schedule();
    });
    observer.observe(ref.current!);
    return () => {
      closed = true;
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [plan.base, item, thumb, composite]);
  useEffect(() => {
    request.current();
  }, [plan.base, item, thumb, composite, change]);
  return (
    <div
      ref={ref}
      className={thumb ? "thumb" : "picture"}
      title={failure || label(item)}
    >
      {src ? (
        <img src={src} alt={label(item)} />
      ) : failure ? (
        thumb ? (
          "!"
        ) : (
          failure
        )
      ) : (
        "…"
      )}
    </div>
  );
}

export function usePlayer(error: (e: string) => void) {
  const [active, set] = useState("");
  const current = useRef<HTMLAudioElement | null>(null);
  const seq = useRef(0);
  function stop() {
    seq.current++;
    if (current.current) {
      current.current.pause();
      URL.revokeObjectURL(current.current.src);
      current.current = null;
    }
    set("");
  }
  useEffect(() => () => stop(), []);
  async function play(plan: Plan, item: string, id: string) {
    stop();
    if (active === id) return;
    const n = seq.current;
    set(id);
    try {
      const data = await preview(plan, item);
      if (seq.current !== n) return;
      const player = (current.current = new Audio(
        URL.createObjectURL(new Blob([data], { type: "audio/wav" })),
      ));
      player.onended = () => {
        if (seq.current === n) stop();
      };
      await player.play();
    } catch (e) {
      if (seq.current === n) {
        stop();
        error(String(e));
      }
    }
  }
  function button(plan: Plan, item: string, id: string, text = "") {
    const title = (active === id ? "stop " : "play ") + (text || label(item));
    return (
      <button
        className={text ? "box play" : "play"}
        title={title}
        aria-label={title}
        onClick={() => play(plan, item, id)}
      >
        {active === id ? (
          <Square fill="currentColor" />
        ) : (
          <Play fill="currentColor" />
        )}
        {text}
      </button>
    );
  }
  return { button, stop };
}

type Proof = { circles: string[]; sliders: string[]; overlap: number };
export function Circles({
  baseColor,
  plan,
  update,
}: {
  baseColor: string;
  plan: Plan;
  update: (p: Plan) => void;
}) {
  const [proof, set] = useState<Proof>(),
    [failure, fail] = useState("");
  useEffect(() => {
    let stale = false;
    set(undefined);
    fail("");
    const id = setTimeout(
      () =>
        invoke<Proof>("proof", { plan })
          .then((p) => {
            if (!stale) set(p);
          })
          .catch((e) => {
            if (!stale) fail(String(e));
          }),
      140,
    );
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [plan]);
  const r = plan.recipe;
  const patch = (props: Partial<typeof r>) =>
    update({ ...plan, recipe: { ...r, ...props } });
  return (
    <>
      <div className="bar modes">
        {["original", "insta-fade", "triple stack"].map((mode) => (
          <button
            className="box"
            key={mode}
            aria-pressed={mode === r.mode}
            onClick={() =>
              patch(mode === "original" ? { mode, combo: baseColor } : { mode })
            }
          >
            {mode}
          </button>
        ))}
        {r.mode !== "original" && (
          <>
            <label className="bar">
              combo{" "}
              <input
                aria-label="combo color"
                type="color"
                value={r.combo}
                onChange={(e) => patch({ combo: e.target.value })}
              />
              {r.combo}
            </label>
            <select
              aria-label="circle labels"
              value={r.dots ? "dots" : "numbers"}
              onChange={(e) => patch({ dots: e.target.value === "dots" })}
            >
              <option disabled={!!plan.defaults}>dots</option>
              <option>numbers</option>
            </select>
          </>
        )}
      </div>
      <div className="stage">
        {proof ? (
          <div className="canvas">
            <span>combo</span>
            <span>9</span>
            <span>10</span>
            <span>11</span>
            {(["circles", "sliders"] as const).map((key, j) => [
              <span key={key}>{j ? "sliders" : "hitcircles"}</span>,
              ...proof[key].map((url, i) => (
                <div key={key + i}>
                  <img src={url} alt={key + " combo " + (9 + i)} />
                </div>
              )),
            ])}
          </div>
        ) : (
          <p role="status">{failure || "rendering…"}</p>
        )}
      </div>
      <div className="bar spread">
        <span>hitcircle overlap · {proof?.overlap ?? "—"} px</span>
      </div>
    </>
  );
}
