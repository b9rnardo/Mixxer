import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Plan } from "./model";
import type { Scene, Sprite } from "./gameplay";
import guestAvatar from "./assets/imgi-plays.jpeg";
import silverSS from "./assets/ranking-xh-small.png";
import {
  cardPositions,
  scale,
  screen,
  songLayout,
  stable,
  starLayout,
} from "./song-layout";

// Fictitious beatmaps, with two expanded difficulties in the active set.
const rows = [
  ["orange", "Rain", "Io // Mei", "", 0],
  ["pink", "Colour Bloom", "Orchard // iris", "Collab", 5.28],
  [
    "blue",
    "Afterglow (Intro ver.)",
    "Moonlit Avenue // hikari",
    "Sora's Easy",
    1.25,
  ],
  [
    "white",
    "Afterglow (Intro ver.)",
    "Moonlit Avenue // hikari",
    "Normal",
    1.76,
  ],
  ["orange", "Summer Letters", "Suzu // Hello Sky", "", 0],
  ["orange", "Under a Paper Moon", "Kei // Nymph", "", 0],
  ["orange", "Under a Paper Moon", "Kei // JoJo", "", 0],
  ["orange", "Violet Hour", "Lumen // Aster", "", 0],
] as const;
const positions = cardPositions(
  rows.map(([color]) => color === "blue" || color === "white"),
  3,
);
const colors = {
  orange: "#e96800",
  blue: "#0096ec",
  pink: "#eb4999",
  white: "#ffffff",
  red: "#dc143c",
  black: "#000000",
  highlight: "#646464",
  back: "#ee3399",
  online: "#7616ce",
  user: "#0a1d4b",
  level: "#fcb806",
};
const players = [
  "Aster",
  "miko",
  "Nightfall",
  "-Sora-",
  "noctis",
  "TheSunrise",
  "Lapis",
  "cerulean",
];
const buttons = [
  ["selection-mode", 140],
  ["selection-mods", 197.6],
  ["selection-random", 245.6],
  ["selection-options", 293.6],
] as const;
export function Art({
  sprite,
  x,
  y,
  w = sprite.width * scale,
  h = sprite.height * scale,
  center = false,
  tint,
}: {
  sprite: Sprite;
  x: number;
  y: number;
  w?: number;
  h?: number;
  center?: boolean;
  tint?: string;
}) {
  return (
    <image
      href={sprite.url}
      x={center ? x - w / 2 : x}
      y={center ? y - h / 2 : y}
      width={w}
      height={h}
      preserveAspectRatio="none"
      filter={tint ? "url(#ss-" + tint + ")" : undefined}
    />
  );
}
export function Background({ config }: Pick<Scene, "config">) {
  const tints = {
    ...colors,
    active: config.SongSelectActiveText || "#000000",
    inactive: config.SongSelectInactiveText || "#ffffff",
  };
  return (
    <defs>
      {Object.entries(tints).map(([name, hex]) => (
        <filter key={name} id={"ss-" + name} colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            {/* Multiplicative skin tint, preserving the texture's alpha. */}
            <feFuncR
              type="linear"
              slope={parseInt(hex.slice(1, 3), 16) / 255}
            />
            <feFuncG
              type="linear"
              slope={parseInt(hex.slice(3, 5), 16) / 255}
            />
            <feFuncB type="linear" slope={parseInt(hex.slice(5), 16) / 255} />
          </feComponentTransfer>
        </filter>
      ))}
      <linearGradient id="ss-sky" x2="0" y2="1">
        <stop stopColor="#112745" />
        <stop offset=".37" stopColor="#5b749a" />
        <stop offset=".62" stopColor="#e79c9d" />
        <stop offset="1" stopColor="#151933" />
      </linearGradient>
      <radialGradient id="ss-light">
        <stop stopColor="#fff8e6" />
        <stop offset=".4" stopColor="#ffcfbb" stopOpacity=".55" />
        <stop offset="1" stopColor="#ef9295" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="ss-night">
        <stop stopColor="#01020a" stopOpacity=".95" />
        <stop offset=".27" stopColor="#010514" stopOpacity=".69" />
        <stop offset=".52" stopOpacity=".06" />
        <stop offset="1" stopOpacity=".4" />
      </linearGradient>
      <clipPath id="ss-board">
        <rect x="0" y="138" width="435" height="400.5" />
      </clipPath>
      <g id="ss-land">
        <rect width="1280" height="720" fill="url(#ss-sky)" />
        <circle cx="555" cy="305" r="323" fill="url(#ss-light)" />
        <circle cx="555" cy="305" r="97" fill="#fff4df" />
        {Array.from({ length: 137 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 347) % 1280}
            cy={((i * i + 147) * 17) % 396}
            r={0.45 + (i % 4) * 0.32}
            fill="white"
            opacity=".72"
          />
        ))}
        <path
          d="M0 440L298 287 356 332 371 325 466 386 480 380 520 398 602 346 614 352 706 283 740 300 853 207 1280 436V720H0Z"
          fill="#625677"
        />
        <path
          d="M0 341L260 291 355 368 441 391 506 436 561 420 625 395 672 371 730 363 869 272 1280 403V720H0Z"
          fill="#383951"
        />
        <path
          d="M0 380L235 296 395 446 523 496 711 421 884 310 1280 360V720H0Z"
          fill="#202237"
        />
        {Array.from({ length: 60 }, (_, i) => {
          const x = 225 + i * 11,
            y = 510 + Math.sin(i * 71) * 18 - Math.abs(i - 30) * 2;
          return (
            <g key={i}>
              <rect x={x} y={y} width="14" height="160" fill="#121729" />
              {Array.from({ length: 5 }, (_, k) => (
                <rect
                  key={k}
                  x={x + (k % 2) * 5}
                  y={y + 6 + 7 * k}
                  width="3"
                  height="2"
                  fill={i % 3 ? "#ffd4ae" : "#87acde"}
                  opacity={0.2 + ((i * k) % 7) / 10}
                />
              ))}
            </g>
          );
        })}
        <g stroke="#101320" fill="none">
          <path
            strokeWidth="10"
            d="M430 630L411 232M378 250L447 247M388 268L442 265"
          />
          <path
            strokeWidth="2"
            d="M-5 78Q202 290 391 248Q697 345 1125 130M-5 95Q180 332 399 268Q800 411 1195 134M-5 4Q200 316 429 248Q702 387 1144 162"
          />
          <path
            strokeWidth="6"
            d="M0 594H1280M0 558H1280M392 558V650M485 558V650M578 558V650M671 558V650"
          />
        </g>
        <path d="M0 613H1280V720H0Z" fill="#0c1122" />
      </g>
      <g id="ss-cover">
        <svg width="107" height="80" viewBox="144 0 960 720">
          <use href="#ss-land" />
        </svg>
      </g>
    </defs>
  );
}
function BackButton({ frames, rate }: { frames: Sprite[]; rate: number }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    if (frames.length < 2) return;
    const fps = Math.min(60, rate > 0 ? rate : frames.length);
    const timer = window.setInterval(
      () => setIndex((i) => (i + 1) % frames.length),
      1000 / fps,
    );
    return () => clearInterval(timer);
  }, [frames.length, rate]);
  const frame = frames[index] ?? frames[0];
  return <Art sprite={frame} x={0} y={720 - frame.height * scale} />;
}
function Stars({
  star,
  rating,
  active,
  old,
}: {
  star: Sprite;
  rating: number;
  active: boolean;
  old: boolean;
}) {
  const w = star.width * scale;
  const h = star.height * scale;
  return Array.from({ length: 10 }, (_, i) => {
    const { x, fraction, size } = starLayout(star.width, rating, i, old);
    const shadow = old ? 0.6 : 0.35;
    const sprite = (
      <Art
        sprite={star}
        x={0}
        y={0}
        center
        w={w * size}
        h={h * size}
        tint={active ? "active" : "inactive"}
      />
    );
    return (
      <g key={i} transform={`translate(${x} ${18 * screen})`}>
        <g opacity={30 / 255} style={{ mixBlendMode: "plus-lighter" }}>
          <Art sprite={star} x={0} y={0} center w={w * shadow} h={h * shadow} />
        </g>
        {fraction > 0 &&
          (old && fraction < 1 ? (
            <svg
              x={(-w * size) / 2}
              y={(-h * size) / 2}
              width={w * size * fraction}
              height={h * size}
              overflow="hidden"
            >
              <g transform={`translate(${(w * size) / 2} ${(h * size) / 2})`}>
                {sprite}
              </g>
            </svg>
          ) : (
            sprite
          ))}
      </g>
    );
  });
}

export function MenuBack({ sprites: s, config }: Scene) {
  const back = Object.keys(s)
    .filter((k) => /^menu-back-\d+$/.test(k))
    .sort((a, b) => Number(a.slice(10)) - Number(b.slice(10)))
    .map((k) => s[k]);
  if (!back.length && s["menu-back"]) back.push(s["menu-back"]);
  return back.length ? (
    <BackButton frames={back} rate={Number(config.AnimationFramerate)} />
  ) : (
    <g>
      {[60, 22].map((edge) => (
        <Art
          key={edge}
          sprite={stable.back}
          x={edge * screen - stable.back.width * scale}
          y={720 - stable.back.height * scale}
          tint="back"
        />
      ))}
      <circle cx="13.75" cy="688.5" r="9" />
      <path
        d="M16 684l-5 4.5 5 4.5"
        stroke="#ee3399"
        strokeWidth="3"
        fill="none"
      />
      <text
        x="56.75"
        y="688.5"
        dominantBaseline="central"
        textAnchor="middle"
        fontSize="19"
      >
        back
      </text>
    </g>
  );
}

function StableMenu({ sprites: s, config, guest }: Scene & { guest: boolean }) {
  const { oldCards, oldButtons } = songLayout({ sprites: s, config });
  const panel = s["menu-button-background"] ?? stable["menu-button-background"];
  const top = s["songselect-top"] ?? stable["songselect-top"];
  const bottom = s["songselect-bottom"] ?? stable["songselect-bottom"];
  const tab = s["selection-tab"] ?? stable["selection-tab"];
  // All sample scores have 100% accuracy with Hidden and Flashlight.
  const badge = s["ranking-xh-small"] ?? {
    url: silverSS,
    width: 34,
    height: 41,
  };
  return (
    <svg
      role="img"
      aria-label="song select preview"
      viewBox="0 0 1280 720"
      fill="white"
    >
      <Background config={config} />
      <use href="#ss-land" />
      <rect width="1280" height="720" fill="url(#ss-night)" />
      <g opacity=".15" style={{ mixBlendMode: "plus-lighter" }}>
        <Art
          sprite={s["mode-osu"] ?? stable["mode-osu"]}
          x={640}
          y={360}
          center
        />
      </g>
      <g clipPath="url(#ss-board)">
        {players.map((p, i) => (
          <g key={p} transform={`translate(5.5 ${145.5 + i * 33 * screen})`}>
            <g opacity={120 / 255}>
              <Art
                sprite={panel}
                x={-5.5}
                y={21 - (panel.height * scale * 0.55) / 2}
                w={panel.width * scale * 0.55}
                h={panel.height * scale * 0.55}
                tint={i ? "black" : "highlight"}
              />
            </g>
            <svg
              width="43"
              height="43"
              viewBox={`${i * 72 + 184} ${88 + i * 42} 286 286`}
            >
              <use href="#ss-land" />
            </svg>
            <rect
              width="43"
              height="43"
              fill={`hsl(${i * 49},65%,45%)`}
              opacity=".32"
            />
            <text
              x="21"
              y="30"
              textAnchor="middle"
              fontSize="24"
              fontWeight="bold"
            >
              {p[0]}
            </text>
            <Art sprite={badge} x={63.5} y={20.4} center />
            <text x="81.5" y="18" fontSize="20">
              {p}
            </text>
            <text x="81.5" y="36" fontSize="15">
              Score: 103 314 (73x)
            </text>
            <g textAnchor="end" fontSize="12">
              <text x="349.5" y="11">
                {i % 3 ? "HD,DT,HR,FL" : "HD,NC,HR,SD,FL"}
              </text>
              <text x="349.5" y="27">
                100.00%
              </text>
            </g>
          </g>
        ))}
      </g>
      <text x="123" y="560" fontWeight="bold" fontSize="17">
        Personal Best
      </text>
      <text x="96" y="601" fontSize="20">
        No personal record set
      </text>
      {rows.map(([color, title, artist, diff, rating], i) => {
        const { x, y } = positions[i];
        const active = color === "white";
        const expanded = active || color === "blue";
        const ink = active
          ? config.SongSelectActiveText || "#000000"
          : config.SongSelectInactiveText || "white";
        return (
          <g key={i} transform={`translate(${x} ${y})`} fill={ink}>
            <g opacity={(active ? 220 : 240) / 255}>
              <Art
                sprite={panel}
                x={0}
                y={(-panel.height * scale) / 2}
                tint={color}
              />
            </g>
            {!oldCards && (
              <use
                href="#ss-cover"
                x={5.2 * screen}
                y={0.25 * screen - 40}
                opacity={expanded ? 1 : 50 / 255}
                style={{ mixBlendMode: expanded ? "normal" : "plus-lighter" }}
              />
            )}
            <g
              transform={`translate(${(oldCards ? 23 : 83) * screen} ${oldCards ? -3 * screen : 0})`}
            >
              <g opacity={expanded && !active ? 50 / 255 : 1}>
                <text y={-16 * screen} dominantBaseline="middle" fontSize="20">
                  {title}
                </text>
                <text
                  x={screen}
                  y={-4 * screen}
                  dominantBaseline="middle"
                  fontSize="15.5"
                >
                  {artist}
                </text>
              </g>
              {diff && (
                <>
                  <text
                    x={screen}
                    y={7 * screen}
                    dominantBaseline="middle"
                    fontSize="15"
                    fontWeight="bold"
                  >
                    {diff}
                  </text>
                  <Stars
                    star={s.star ?? stable.star}
                    rating={rating}
                    active={active}
                    old={oldCards}
                  />
                </>
              )}
            </g>
          </g>
        );
      })}
      <rect
        x="1275.5"
        y="109.5"
        width="4.5"
        height="495"
        fill="#000"
        opacity=".5"
      />
      <rect x="1275.5" y="539" width="4.5" height="30" />
      <g opacity=".4">
        <Art
          sprite={stable["menu-button-background"]}
          x={1280 - 14 * screen}
          y={46 * screen}
          center
          tint="black"
        />
      </g>
      {top.width * scale < 1280 && (
        <svg
          x={top.width * scale - 0.5}
          y="0"
          width={1280 - top.width * scale + 0.5}
          height={top.height * scale}
          viewBox={`${Math.max(0, top.width - 1)} 0 1 ${top.height}`}
          preserveAspectRatio="none"
        >
          <Art sprite={top} x={0} y={0} w={top.width} h={top.height} />
        </svg>
      )}
      <Art sprite={top} x={0} y={0} />
      {s["selection-ranked"] ? (
        <Art sprite={s["selection-ranked"]} x={18} y={18} center />
      ) : (
        <path
          d="M10 19L18 11 27 19M10 26L18 18 27 26"
          stroke="#85c6e8"
          strokeWidth="3"
          fill="none"
        />
      )}
      <text x="36" y="20" fontSize="23">
        Moonlit Avenue - Afterglow (Intro ver.) [Normal]
      </text>
      <text x="36" y="33" fontSize="15">
        Mapped by hikari
      </text>
      <text x="4" y="50" fontWeight="bold" fontSize="15">
        Length: 00:31 BPM: 71-140 (140) Objects: 45
      </text>
      <text x="4" y="68" fontSize="15">
        Circles: 19 Sliders: 25 Spinners: 1
      </text>
      <text x="4" y="81" fontSize="10">
        CS:3.6 AR:5 OD:4 HP:3 Stars:1.76
      </text>
      <text
        x="749"
        y="49"
        fill="#92c3e6"
        fontSize="29"
        fontWeight="300"
        textLength="77"
        lengthAdjust="spacingAndGlyphs"
      >
        Group
      </text>
      <text
        x="1030"
        y="49"
        fill="#aed28b"
        fontSize="29"
        fontWeight="300"
        textLength="49"
        lengthAdjust="spacingAndGlyphs"
      >
        Sort
      </text>
      {[
        [833, 27, 180, "No Grouping", "#759cb8"],
        [1085, 27, 180, "By Title", "#8ba86f"],
        [7.5, 110.25, 288, "Global Ranking", "#1682b4"],
      ].map(([x, y, w, t, border]) => (
        <g key={t} transform={`translate(${x} ${y})`}>
          <rect
            width={w}
            height="22.5"
            rx="5"
            fill="#000"
            fillOpacity={0.5}
            stroke={String(border)}
          />
          <text x="4" y="16" fontSize="17">
            {t}
          </text>
          <path
            d="M-23 8l7 7 7-7"
            transform={`translate(${w} 0)`}
            stroke="white"
            strokeWidth="3"
            fill="none"
          />
        </g>
      ))}
      <rect
        x="310"
        y="111"
        width="21"
        height="21"
        rx="4"
        fill="#140e08"
        stroke="#593914"
      />
      <path d="M312 120a7 5 0 1 1 4 5l-3 2 1-4Z" />
      {[
        "Collections",
        "Recently Played",
        "By Artist",
        "By Difficulty",
        "No Grouping",
      ].map((t, i) => (
        <g
          key={t}
          transform={`translate(${1280 - (55 + (4 - i) * 74) * screen} ${41 * screen})`}
        >
          <Art
            sprite={tab}
            x={-70 * scale}
            y={-12 * scale}
            tint={i === 4 ? "white" : "red"}
          />
          <text
            x="0"
            y="0"
            dominantBaseline="central"
            textAnchor="middle"
            fill={i === 4 ? "black" : "white"}
            className={i === 4 ? undefined : "song-shadow"}
            fontWeight="bold"
            fontSize="12"
          >
            {t}
          </text>
        </g>
      ))}
      <text
        x={1280 - 220 * screen}
        y="97"
        fill="#adff2f"
        fontSize="17"
        fontWeight="bold"
        className="song-shadow"
      >
        Search:<tspan fill="white"> Type to search!</tspan>
      </text>
      <Art sprite={bottom} x={0} y={720 - bottom.height * scale} w={1280} />
      <MenuBack sprites={s} config={config} />
      {buttons.map(([key, x]) => {
        const sprite = s[key] ?? stable[key];
        return (
          <Art
            key={key}
            sprite={sprite}
            x={x * screen}
            y={oldButtons ? 426 * screen : 720 - sprite.height * scale}
          />
        );
      })}
      <g style={{ mixBlendMode: "plus-lighter" }}>
        <Art
          sprite={s["mode-osu-small"] ?? stable["mode-osu-small"]}
          center
          x={168.8 * screen}
          y={720 - 35 * screen}
        />
      </g>
      <g transform={`translate(${389.6 * screen} ${429 * screen})`}>
        <g opacity={200 / 255}>
          <Art sprite={stable.profile} x={-6} y={-6} tint="user" />
        </g>
        <Art sprite={stable.border} x={-6} y={-6} tint="black" />
        {guest ? (
          <image href={guestAvatar} width="69.375" height="69.375" />
        ) : (
          <svg width="69.375" height="69.375" viewBox="368 110 490 490">
            <use href="#ss-land" />
          </svg>
        )}
        {!guest && (
          <text x="306" y="52" textAnchor="end" opacity=".16" fontSize="44">
            #22171
          </text>
        )}
        <text x="72" y="14" fontSize="17">
          {guest ? "IMGI_Plays" : "hikari"}
        </text>
        <text x="72" y="32" fontSize="12">
          Performance: {guest ? "0" : "6,048"}pp
        </text>
        <text x="72" y="47" fontSize="12">
          Accuracy: {guest ? "0.00" : "98.48"}%
        </text>
        <text x="72" y="62" fontSize="12">
          Lv{guest ? 1 : 100}
        </text>
        <Art sprite={stable.levelBackground} x={120 * scale} y={62 * scale} />
        {!guest && (
          <svg
            x={120 * scale}
            y={62 * scale}
            width="20"
            height={stable.level.height * scale}
            overflow="hidden"
          >
            <Art sprite={stable.level} x={0} y={0} tint="level" />
          </svg>
        )}
      </g>
      <Art
        sprite={stable.logo}
        center
        x={1280 - 40 * screen}
        y={450 * screen}
        w={stable.logo.width * scale * 0.4}
        h={stable.logo.height * scale * 0.4}
      />
    </svg>
  );
}

export function SongSelect({ plan }: { plan: Plan }) {
  // Roll once per opening, including when comparing several skins in full view.
  const [guest] = useState(() => Math.random() < 0.01);
  const { scene, failure } = useMenuScene("song_select", plan);
  return scene ? (
    <StableMenu {...scene} guest={guest} />
  ) : (
    <p role="status">{failure || "loading…"}</p>
  );
}

export function useMenuScene(command: "song_select" | "results", plan: Plan) {
  const [scene, setScene] = useState<Scene>();
  const [failure, fail] = useState("");
  useEffect(() => {
    let stale = false;
    setScene(undefined);
    fail("");
    invoke<Scene>(command, { plan }).then(
      (value) => {
        if (!stale) setScene(value);
      },
      (e) => {
        if (!stale) fail(String(e));
      },
    );
    return () => {
      stale = true;
    };
  }, [command, plan]);
  return { scene, failure };
}
