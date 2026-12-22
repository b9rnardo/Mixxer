import { useMemo, useState } from "react";
import type { Scene } from "./gameplay";
import { initial, type Plan, type Skin } from "./model";
import { Art, Background, MenuBack, useMenuScene } from "./song-select";
import { scale, screen } from "./song-layout";
import { CompareMode } from "./viewer";
import {
  grades,
  resultDefaults,
  resultLayout,
  resultPlay,
  resultText,
  type Grade,
} from "./result-layout";

const hits = ["hit300", "hit300g", "hit100", "hit100k", "hit50", "hit0"];

function Health({ grade, x, y }: { grade: Grade; x: number; y: number }) {
  const misses = grades[grade][4];
  const points = Array.from({ length: misses ? 101 : 2 }, (_, i) => {
    const drain = Math.max(
      0,
      Math.sin(i * 0.21) * 0.5 + Math.sin(i * 0.87) * 0.18 + 0.25,
    );
    const damage = misses ? Math.min(0.88, 0.08 + misses / 28) * drain : 0;
    return { x: i * (misses ? 1.86 : 186), y: 86 * damage };
  });
  return (
    <g
      transform={`translate(${x * screen} ${y * screen}) scale(${screen})`}
      strokeWidth="1.6"
      strokeLinecap="round"
    >
      {points.slice(1).map((p, i) => (
        <line
          key={i}
          x1={points[i].x}
          y1={points[i].y}
          x2={p.x}
          y2={p.y}
          stroke={p.y < 43 ? "yellowgreen" : "red"}
        />
      ))}
    </g>
  );
}

export function ResultsScreen({
  sprites,
  config,
  grade,
}: Scene & { grade: Grade }) {
  const layout = resultLayout(config.Version);
  const play = resultPlay(grade);
  const overlap = Number.parseInt(config.ScoreOverlap, 10) || 0;
  const sprite = (name: string) =>
    sprites[name] ?? sprites[name + "-0"] ?? resultDefaults[name];
  const title = sprite("ranking-title");
  const edge = sprite("button-left");
  const edgeWidth = (45 * edge.width) / edge.height;
  const graphInset = layout.inset;
  const right = (x: number) => 1280 - x * screen;
  function number(value: string, x: number, y: number, total = false) {
    const size = (total ? layout.scoreScale : 1.12) * scale;
    const { digits, width, height } = resultText(
      sprites,
      value,
      total && !layout.old ? -2 : overlap,
      total,
    );
    return (
      <g
        transform={`translate(${x * screen - (total ? (width * size) / 2 : 0)} ${y * screen - (total ? (height * size) / 2 : 0)}) scale(${size})`}
      >
        {digits.map(({ sprite: s, x }, i) => (
          <Art key={i} sprite={s} x={x} y={0} w={s.width} h={s.height} />
        ))}
      </g>
    );
  }
  return (
    <svg
      role="img"
      aria-label="results preview"
      viewBox="0 0 1280 720"
      fill="white"
    >
      <Background config={config} />
      <use href="#ss-land" />
      <rect width="1280" height="720" fill="black" opacity=".34" />
      <g className="results-glow" style={{ mixBlendMode: "plus-lighter" }}>
        <Art
          sprite={resultDefaults["ranking-background-overlay"]}
          center
          x={right(180)}
          y={layout.rank * screen}
        />
      </g>
      <Art sprite={sprite("ranking-panel")} x={0} y={layout.panel * screen} />
      <Art
        sprite={sprite("ranking-graph")}
        x={160 * screen}
        y={layout.graph * screen}
      />
      {number(play.score, 220, 94, true)}
      {play.counts.map((count, i) => (
        <g key={hits[i]}>
          {number(
            count + "x",
            80 + 200 * (i % 2),
            160 + 60 * Math.floor(i / 2) - layout.countOffset,
          )}
        </g>
      ))}
      {number(play.combo, 15, 330)}
      {number(play.accuracy, 194, 330)}
      <Art
        sprite={sprite("ranking-maxcombo")}
        x={5 * screen}
        y={layout.label * screen}
      />
      <Art
        sprite={sprite("ranking-accuracy")}
        x={182 * screen}
        y={layout.label * screen}
      />
      {hits.map((name, i) => {
        const hit = sprite(name);
        return (
          <Art
            key={name}
            sprite={hit}
            x={(40 + 200 * (i % 2)) * screen}
            y={(160 + 60 * Math.floor(i / 2)) * screen}
            center
            w={(hit.width * scale) / 2}
            h={(hit.height * scale) / 2}
          />
        );
      })}
      <Health
        grade={grade}
        x={160 + graphInset}
        y={layout.graph + graphInset}
      />
      <Art
        sprite={sprite("ranking-" + grade)}
        x={right(120)}
        y={layout.rank * screen}
        center
      />
      {play.hidden && (
        <Art
          sprite={sprite("selection-mod-hidden")}
          x={right(40)}
          y={260 * screen}
          center
        />
      )}
      <Art
        sprite={sprite("selection-mod-hardrock")}
        x={right(play.hidden ? 60 : 40)}
        y={260 * screen}
        center
      />
      {["retry", "replay"].map((button, i) => {
        const s =
          ((layout.old || button === "retry") &&
            sprites["ranking-" + button]) ||
          sprite("pause-" + button);
        return (
          <g key={button} opacity={178 / 255}>
            <Art
              sprite={s}
              x={1280 - s.width * scale}
              y={(360 + i * 60) * screen - (s.height * scale) / 2}
            />
          </g>
        );
      })}
      {play.perfect && (
        <Art
          sprite={sprite("ranking-perfect")}
          x={layout.perfect * screen}
          y={430 * screen}
          center
        />
      )}
      <rect width="1280" height={60 * screen} fill="black" opacity=".8" />
      <Art sprite={title} x={right(20) - title.width * scale} y={0} />
      <g className="song-shadow">
        <text x="1" y="28" fontSize="30">
          Moonlit Avenue - Afterglow (Intro ver.) [Insane]
        </text>
        <text x="2" y="50" fontSize="21">
          Beatmap by hikari
        </text>
        <text x="2" y="71" fontSize="21">
          Played by Aster on 1/9/2021 8:21:48 PM.
        </text>
      </g>
      <MenuBack sprites={sprites} config={config} />
      <g transform="translate(490 681)">
        <Art sprite={edge} x={0} y={0} w={edgeWidth} h={45} tint="online" />
        <Art
          sprite={sprite("button-middle")}
          x={edgeWidth}
          y={0}
          w={Math.max(0, 300 - edgeWidth * 2)}
          h={45}
          tint="online"
        />
        <Art
          sprite={sprite("button-right")}
          x={300 - edgeWidth}
          y={0}
          w={edgeWidth}
          h={45}
          tint="online"
        />
        <text
          x="150"
          y="22.5"
          dominantBaseline="central"
          textAnchor="middle"
          fontSize="28"
          className="song-shadow"
        >
          ▼ Online Ranking ▼
        </text>
      </g>
    </svg>
  );
}

export function Results({ plan, base }: { plan: Plan; base?: Skin }) {
  const [original, compare] = useState(false);
  const [grade, setGrade] = useState<Grade>("x");
  const selected = useMemo(
    () => (original && base ? initial(base) : plan),
    [base, original, plan],
  );
  const { scene, failure } = useMenuScene("results", selected);
  return (
    <>
      <div className="preview-controls results-controls">
        <label className="bar">
          grade
          <select
            aria-label="result grade"
            value={grade}
            onChange={(e) => setGrade(e.target.value as Grade)}
          >
            {Object.entries(grades).map(([key, [label]]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {base && <CompareMode original={original} compare={compare} />}
      </div>
      <div className="song-stage">
        {scene ? (
          <ResultsScreen {...scene} grade={grade} />
        ) : (
          <p role="status">{failure || "loading…"}</p>
        )}
      </div>
    </>
  );
}
