import { useEffect, useRef, useState, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";

import { Pause, Shuffle, Play, Volume2, VolumeX } from "lucide-react";
import { PreviewAudio } from "./previewAudio";
import maps from "./preview-maps.json";
import { initial, type Plan, type Skin } from "./model";
import { decode, renderer, type Atlas, type Scene } from "./gameplay";
import { timeline, indexAt, type Chart } from "./timeline";
export type PreviewSession = {
  mapId?: number;
  chart?: Chart;
  time?: number;
  volume?: number;
  lastVolume?: number;
  cuePending?: boolean;

  paused?: boolean;
};
const stamp = (t: number) =>
  Math.floor(t / 60000) +
  ":" +
  String(Math.floor(t / 1000) % 60).padStart(2, "0");
export function randomMap(current: number, choices = maps) {
  const candidates = choices.filter((m) => m.id !== current);
  return (
    candidates[Math.floor(Math.random() * candidates.length)]?.id ?? current
  );
}

function useSounds(volume: number, plan: Plan, base: Skin, chart?: Chart) {
  const player = useRef<PreviewAudio | undefined>(undefined);
  const [bank, ready] = useState<{
    plan: Plan;
    chart: Chart;
    failure: string;
  }>();
  // Keep the same output across map changes and mute/unmute. Only the
  // buffers depend on the skin and beatmap, never the gain.
  const enabled = volume > 0 || !!player.current;
  useEffect(
    () => () => {
      player.current?.close();
      player.current = undefined;
    },
    [],
  );
  useEffect(() => {
    if (!enabled || !chart) {
      ready(undefined);
      return;
    }
    let stale = false;
    try {
      player.current ??= new PreviewAudio(new AudioContext());
    } catch {
      ready({ plan, chart, failure: "audio unavailable" });
      return;
    }
    const audio = player.current;
    void audio
      .load(plan, base, chart)
      .catch(() => "audio unavailable")
      .then((failure) => {
        if (!stale) ready({ plan, chart, failure });
      });
    return () => {
      stale = true;
      audio.stop();
    };
  }, [plan, base, chart, enabled]);
  useEffect(() => {
    player.current?.setVolume(volume);
  }, [volume, plan, chart]);
  const active = bank && bank.plan === plan && bank.chart === chart;
  return {
    player,
    waiting: !!(enabled && chart && !active),
    failure: volume && active ? bank.failure : "",
  };
}

function Playback({
  session,
  scene,
  chart,
  plan,
  base,
}: {
  session: PreviewSession;
  scene?: Scene;
  chart?: Chart;
  plan: Plan;
  base: Skin;
}) {
  const [paused, pause] = useState(!!session.paused);
  const [volume, setVolume] = useState(session.volume ?? 0);
  function adjustVolume(value: number) {
    session.volume = value;
    if (value) session.lastVolume = value;
    setVolume(value);
  }
  const [failure, fail] = useState("");
  const [textures, setTextures] = useState<{ scene: Scene; atlas: Atlas }>();
  const canvas = useRef<HTMLCanvasElement>(null),
    slider = useRef<HTMLInputElement>(null),
    clock = useRef<HTMLOutputElement>(null);
  const line = useMemo(() => chart && timeline(chart), [chart]);
  const {
    player,
    waiting,
    failure: audioFailure,
  } = useSounds(volume, plan, base, chart);
  useEffect(() => {
    fail("");
    if (!scene) return;
    let stale = false;
    decode(scene.sprites)
      .then((atlas) => {
        if (!stale) setTextures({ scene, atlas });
      })
      .catch((e) => {
        if (!stale) fail(String(e));
      });
    return () => {
      stale = true;
    };
  }, [scene]);
  const draw = useMemo(() => {
    if (!line || !textures || textures.scene !== scene || !canvas.current)
      return;
    const ctx = canvas.current.getContext("2d");
    if (ctx) return renderer(ctx, textures.atlas, scene.config, line);
  }, [line, textures, scene]);
  const paint = useRef<(time: number) => void>(() => {});
  useEffect(() => {
    if (!line || !draw || (waiting && session.time === undefined)) return;
    let id = 0,
      previous = performance.now(),
      stampLast = 0;
    const duration = line.end - line.start;
    function render(ms: number) {
      session.time = ms;
      draw!(line!.start + ms);
      if (slider.current) slider.current.value = String(ms);
      if (clock.current && clock.current.value !== stamp(ms))
        clock.current.value = stamp(ms);
    }
    paint.current = (ms) => {
      session.cuePending = false;
      player.current?.stop();
      previous = performance.now();
      render(ms);
    };
    function frame(now: number) {
      const before = session.time ?? 0;
      const elapsed = Math.max(0, now - previous);
      previous = now;
      const next = (before + elapsed) % duration;
      if (elapsed < 120) {
        const from = next < before ? 0 : before;
        const last = indexAt(line!.events, line!.start + next);
        for (
          let i = indexAt(line!.events, line!.start + from) + 1;
          i <= last;
          i++
        )
          player.current?.play(line!.events[i].sounds);
      }
      if (now - stampLast > 1000 / 120) {
        render(next);
        stampLast = now;
      } else session.time = next;
      id = requestAnimationFrame(frame);
    }
    const start = session.time ?? line.cue;
    if (session.time === undefined) session.cuePending = true;
    render(start);
    if (!paused) {
      // The regular interval excludes its left endpoint. Play a hit exactly
      // on the first kiai once, including after a paused map switch.
      if (session.cuePending) {
        session.cuePending = false;
        const time = line.start + start;
        for (
          let i = indexAt(line.events, time);
          i >= 0 && line.events[i].start === time;
          i--
        )
          player.current?.play(line.events[i].sounds);
      }
      previous = performance.now();
      id = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(id);
      player.current?.stop();
      paint.current = () => {};
    };
  }, [draw, line, paused, session, player, waiting]);
  function toggle() {
    session.paused = !paused;
    pause(!paused);
  }
  const total = line ? line.end - line.start : 0;
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector("dialog[open]")
      )
        return;
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("button,select,input")
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) toggle();
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        paint.current(
          Math.max(
            0,
            Math.min(
              total,
              (session.time || 0) +
                (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1000 : 100),
            ),
          ),
        );
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [total, session, paused]);
  return (
    <>
      <div className="scene-frame playback">
        <canvas
          ref={canvas}
          width={2049}
          height={1152}
          aria-label="gameplay preview"
          onClick={toggle}
        />
        {(!draw || (waiting && session.time === undefined)) && (
          <span role="status">{failure || "rendering…"}</span>
        )}
      </div>
      <div className="bar transport">
        <button aria-label={paused ? "play" : "pause"} onClick={toggle}>
          {paused ? <Play /> : <Pause />}
        </button>
        <output ref={clock}>0:00</output>
        <input
          ref={slider}
          type="range"
          aria-label="playback time"
          min={0}
          max={total}
          step={1}
          defaultValue={0}
          onInput={(e) => paint.current(Number(e.currentTarget.value))}
        />
        <span>{stamp(total)}</span>
        <button
          aria-label={volume ? "mute preview" : "unmute preview"}
          onClick={() => adjustVolume(volume ? 0 : (session.lastVolume ?? 45))}
        >
          {volume ? <Volume2 /> : <VolumeX />}
        </button>
        <input
          type="range"
          className="preview-volume"
          aria-label="preview volume"
          aria-valuetext={volume + "%"}
          min={0}
          max={100}
          value={volume}
          onChange={(e) => adjustVolume(Number(e.currentTarget.value))}
        />
        <output className="volume-value">{volume}%</output>
      </div>
      {((failure && draw) || audioFailure) && (
        <p role="alert">{failure || audioFailure}</p>
      )}
    </>
  );
}

export function Viewer({
  plan,
  base,
  session,
}: {
  plan: Plan;
  base: Skin;
  session: PreviewSession;
}) {
  const [mapId, chooseMap] = useState(session.mapId ?? maps[0].id);
  const [chart, select] = useState(session.chart);
  const [chartError, mapError] = useState("");
  function changeMap(id: number) {
    if (id === mapId) return;
    session.mapId = id;
    session.chart = undefined;
    session.time = undefined;
    select(undefined);
    mapError("");
    chooseMap(id);
  }
  useEffect(() => {
    if (session.chart) return;
    let stale = false;
    invoke<Chart>("beatmap", { id: mapId })
      .then((chart) => {
        if (stale) return;
        session.chart = chart;
        session.time = undefined;
        select(chart);
      })
      .catch((e) => {
        if (!stale) mapError(String(e));
      });
    return () => {
      stale = true;
    };
  }, [session, mapId]);
  const map = maps.find((m) => m.id === mapId) ?? maps[0];
  const [original, compare] = useState(false);
  const [data, show] = useState<{ plan: Plan; scene: Scene }>();
  const [error, fail] = useState("");
  const selected = useMemo(
    () => (original ? initial(base) : plan),
    [base, original, plan],
  );
  const scene = data?.plan === selected ? data.scene : undefined;
  useEffect(() => {
    let stale = false;
    fail("");
    invoke<Scene>("scene", { plan: selected })
      .then((scene) => {
        if (!stale) show({ plan: selected, scene });
      })
      .catch((e) => {
        if (!stale) fail(String(e));
      });
    return () => {
      stale = true;
    };
  }, [selected]);
  return (
    <section className="scroll viewer">
      <div className="preview-controls">
        <button
          className="box shuffle"
          aria-label="randomize map"
          disabled={maps.length < 2}
          onClick={() => changeMap(randomMap(mapId))}
        >
          <Shuffle aria-hidden="true" /> random map
        </button>
        <span className="map-title">
          {map.stars.toFixed(2)}★ · {map.artist} – {map.title}
        </span>
        <CompareMode original={original} compare={compare} />
      </div>
      {error || chartError ? (
        <p role="alert">{error || chartError}</p>
      ) : (
        <Playback
          session={session}
          plan={selected}
          base={base}
          chart={chart}
          scene={scene}
        />
      )}
    </section>
  );
}

export function CompareMode({
  original,
  compare,
}: {
  original: boolean;
  compare: (value: boolean) => void;
}) {
  return (
    <div className="bar modes">
      {["original", "edited"].map((v, i) => (
        <button
          key={v}
          className="box"
          aria-pressed={original === !i}
          onClick={() => compare(!i)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
