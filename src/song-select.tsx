import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Plan } from "./model";
import type { Scene, Sprite } from "./gameplay";
import guestAvatar from "./assets/imgi-plays.jpeg";
import silverSS from "./assets/ranking-xh-small.png";

// Coordinates measured on the 1280 x 720 stable song-select reference.
// SD skin textures use osu!'s 768-high space. The backend has already halved HD dimensions.
const scale = 720 / 768;
const rows = [
  [821, 43, "orange", "Northern Lights", "Lumen // Atlas", "Another", 7],
  [809, 115, "pink", "Colour Bloom", "Orchard // iris", "Collab", 5],
  [
    721,
    202,
    "blue",
    "Afterglow (Intro ver.)",
    "Moonlit Avenue // hikari",
    "Sora's Easy",
    1,
  ],
  [
    707,
    289,
    "white",
    "Afterglow (Intro ver.)",
    "Moonlit Avenue // hikari",
    "Normal",
    2,
  ],
  [787, 376, "orange", "Summer Letters", "Suzu // Hello Sky", "", 0],
  [798, 448, "orange", "Under a Paper Moon", "Kei // Nymph", "", 0],
  [809, 520, "orange", "Under a Paper Moon", "Kei // JoJo", "", 0],
  [820, 592, "orange", "Violet Hour", "Lumen // Aster", "", 0],
] as const;
const colors = {
  orange: "#df721d",
  blue: "#328cda",
  pink: "#cb4286",
  white: "#ffffff",
  red: "#eb1e46",
  black: "#000000",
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
  ["selection-mode", 210, 86.4, "Mode"],
  ["selection-mods", 296.4, 72, "Mods"],
  ["selection-random", 368.4, 72, "Random"],
  ["selection-options", 440.4, 72, "Beatmap"],
] as const;
function Art({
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
function Background() {
  return (
    <defs>
      {Object.entries(colors).map(([name, hex]) => (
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
      <linearGradient id="ss-panel" x2="0" y2="1">
        <stop stopOpacity=".17" />
        <stop offset=".15" stopOpacity="0" />
        <stop offset=".8" stopOpacity="0" />
        <stop offset="1" stopOpacity=".22" />
      </linearGradient>
      <linearGradient id="ss-button" x2="0" y2="1">
        <stop stopColor="#414141" />
        <stop offset="1" stopColor="#030303" />
      </linearGradient>
      <pattern id="ss-tri" width="42" height="36" patternUnits="userSpaceOnUse">
        <path
          fill="white"
          opacity=".11"
          d="M0 0h42l-10 18H11zM11 18l10 18H0z"
        />
      </pattern>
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
      <path
        id="ss-star"
        d="M0 -8L2.6 -2.6L8 -2L4 2L5 8L0 5L-5 8L-4 2L-8 -2L-2.6 -2.6Z"
      />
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
function StableMenu({ sprites: s, config, guest }: Scene & { guest: boolean }) {
  const back = Object.keys(s)
    .filter((k) => /^menu-back-\d+$/.test(k))
    .sort((a, b) => Number(a.slice(10)) - Number(b.slice(10)))
    .map((k) => s[k]);
  if (!back.length && s["menu-back"]) back.push(s["menu-back"]);
  const panel = s["menu-button-background"];
  const old = panel && Number(config.Version ?? 1) < 2.2;
  const top = s["songselect-top"],
    bottom = s["songselect-bottom"];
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
      <Background />
      <use href="#ss-land" />
      <rect width="1280" height="720" fill="url(#ss-night)" />
      {s["mode-osu"] && (
        <g opacity=".15">
          <Art sprite={s["mode-osu"]} x={640} y={360} center />
        </g>
      )}
      {players.map((p, i) => (
        <g key={p} transform={`translate(9 ${145 + i * 49.5})`}>
          {panel ? (
            <g opacity={i ? 0.32 : 0.5}>
              <Art
                sprite={panel}
                x={-5}
                y={22 - panel.height * 0.27}
                w={panel.width * 0.54}
                h={panel.height * 0.54}
                tint={i ? "black" : "white"}
              />
            </g>
          ) : (
            <rect
              width="350"
              height="44"
              fill={i ? "#000" : "#fff"}
              opacity={i ? ".26" : ".12"}
            />
          )}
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
          <Art sprite={badge} x={64} y={22} center />
          <text x="85" y="18" fontSize="20">
            {p}
          </text>
          <text x="85" y="36" fontSize="15">
            Score: 103 314 (73x)
          </text>
          <g textAnchor="end" fontSize="12">
            <text x="346" y="11">
              {i % 3 ? "HD,DT,HR,FL" : "HD,NC,HR,SD,FL"}
            </text>
            <text x="346" y="27">
              100.00%
            </text>
          </g>
        </g>
      ))}
      <text x="123" y="560" fontWeight="bold" fontSize="17">
        Personal Best
      </text>
      <text x="96" y="601" fontSize="20">
        No personal record set
      </text>
      {rows.map(([x, y, color, title, artist, diff, count], i) => {
        const active = i === 3,
          open = active || i === 2;
        const ink = active
          ? config.SongSelectActiveText || "#080808"
          : config.SongSelectInactiveText || "white";
        return (
          <g key={i} transform={`translate(${x} ${y})`} fill={ink}>
            {panel ? (
              <Art
                sprite={panel}
                x={-8}
                y={41 - (panel.height * scale) / 2}
                tint={color}
              />
            ) : (
              <>
                <rect
                  x="-2"
                  y="-2"
                  width="652"
                  height="85"
                  rx="4"
                  fill="#000"
                  opacity=".35"
                />
                <rect
                  width="648"
                  height="81"
                  rx="2"
                  fill={colors[color]}
                  fillOpacity={active ? 0.91 : 0.85}
                  stroke="#000"
                  strokeOpacity=".65"
                />
                <rect width="648" height="81" fill="url(#ss-panel)" />
              </>
            )}
            {!old && <use href="#ss-cover" y="1" opacity={open ? 1 : 0.21} />}
            <g transform={`translate(${old ? 13 : 120} 0)`}>
              <g opacity={i === 2 || i === 0 ? 0.2 : 1}>
                <text y="23" fontSize="20">
                  {title}
                </text>
                <text y="39" fontSize="15.5">
                  {artist}
                </text>
              </g>
              {i > 0 && (
                <text y="55" fontSize="15" fontWeight="bold">
                  {diff}
                </text>
              )}
              {diff &&
                Array.from({ length: 10 }, (_, n) => (
                  <g
                    key={n}
                    opacity={n <= count ? 1 : 0.3}
                    fill={n <= count ? ink : "white"}
                    transform={`translate(${10 + n * 26} 68) scale(${n < count ? 1 : n === count ? 0.72 : 0.55})`}
                  >
                    {s.star ? (
                      <Art
                        sprite={s.star}
                        x={0}
                        y={0}
                        w={16}
                        h={16}
                        center
                        tint={active ? "black" : "white"}
                      />
                    ) : (
                      <use href="#ss-star" />
                    )}
                  </g>
                ))}
            </g>
          </g>
        );
      })}
      <rect x="1275" y="74" width="5" height="560" fill="#000" opacity=".23" />
      <rect x="1275" y="539" width="5" height="30" />
      {top ? (
        <>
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
        </>
      ) : (
        <path
          d="M-2 -2H1282V75H473Q392 75 350 132Q346 138 336 138H-2Z"
          fill="black"
          stroke="#354aa5"
          strokeWidth="3"
        />
      )}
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
        fill="#a4bdcf"
        fontSize="29"
        textLength="77"
        lengthAdjust="spacingAndGlyphs"
      >
        Group
      </text>
      <text
        x="1030"
        y="49"
        fill="#b9cb91"
        fontSize="29"
        textLength="49"
        lengthAdjust="spacingAndGlyphs"
      >
        Sort
      </text>
      {[
        [833, 27, 180, "No Grouping"],
        [1086, 27, 180, "By Title"],
        [8, 110, 288, "Global Ranking"],
      ].map(([x, y, w, t]) => (
        <g key={t} transform={`translate(${x} ${y})`}>
          <rect width={w} height="22" rx="5" fill="#000" stroke="#69859c" />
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
        <g key={t} transform={`translate(${691 + i * 111} 53)`}>
          {s["selection-tab"] ? (
            <Art
              sprite={s["selection-tab"]}
              x={0}
              y={0}
              w={129}
              h={20}
              tint={i === 4 ? "white" : "red"}
            />
          ) : (
            <rect
              width="129"
              height="20"
              rx="4"
              fill={i === 4 ? "white" : "#bc1f40"}
              stroke="#671128"
            />
          )}
          <text
            x="64"
            y="13"
            fill={i === 4 ? "black" : "white"}
            fontWeight={i === 4 ? "bold" : "normal"}
            fontSize="12"
            textAnchor="middle"
          >
            {t}
          </text>
        </g>
      ))}
      <text x="952" y="97" fill="#bbeb70" fontSize="18">
        Search:<tspan fill="white"> Type to search!</tspan>
      </text>
      {bottom ? (
        <Art sprite={bottom} x={0} y={720 - bottom.height * scale} w={1280} />
      ) : (
        <>
          <rect y="636" width="1280" height="84" fill="black" />
          <rect y="635" width="1280" height="3" fill="#3657bb" />
        </>
      )}
      {back.length ? (
        <BackButton frames={back} rate={Number(config.AnimationFramerate)} />
      ) : (
        <g>
          <path d="M0 666H88L80 708H0Z" fill="#d94187" />
          <circle cx="13" cy="687" r="9" />
          <path
            d="M15 682L10 687 15 692"
            stroke="#9e3560"
            strokeWidth="3"
            fill="none"
          />
          <text x="36" y="694" fontSize="19">
            back
          </text>
        </g>
      )}
      {buttons.map(([key, x, w, title], i) =>
        s[key] ? (
          <Art
            key={key}
            sprite={s[key]}
            x={x}
            y={720 - s[key].height * scale}
          />
        ) : (
          <g
            key={key}
            transform={`translate(${x} 636)`}
            textAnchor="middle"
            fill="#ddd"
            fontSize="16"
          >
            <rect
              width={w - 2}
              height="87"
              stroke="#555"
              fill="url(#ss-button)"
            />
            <rect
              width={w - 2}
              height="3"
              fill={["#a453ad", "#d4498f", "#adc549", "#5694db"][i]}
            />
            <text
              x={w / 2 - 1}
              textLength={[42, 39, 59, 63][i]}
              lengthAdjust="spacingAndGlyphs"
              y={[71, 47, 47, 39][i]}
            >
              {title}
            </text>
            {i === 3 && (
              <text x="35" y="59">
                Options
              </text>
            )}
            {i > 0 && (
              <text fontSize="13" x={w - 13} y="81">
                F{i}
              </text>
            )}
          </g>
        ),
      )}
      {s["mode-osu-small"] ? (
        <Art sprite={s["mode-osu-small"]} center x={253} y={667.5} />
      ) : (
        <g>
          <circle
            cx="253"
            cy="668"
            r="13"
            fill="none"
            stroke="white"
            strokeWidth="3"
          />
          <circle cx="253" cy="668" r="10" />
          <text x="248" y="674" fill="#222" fontSize="17">
            1
          </text>
        </g>
      )}
      {guest ? (
        <image href={guestAvatar} x="590" y="649" width="70" height="70" />
      ) : (
        <svg x="590" y="649" width="70" height="70" viewBox="368 110 490 490">
          <use href="#ss-land" />
        </svg>
      )}
      <text x="665" y="662" fontSize="17">
        {guest ? "IMGI_Plays" : "hikari"}
      </text>
      <text x="665" y="680" fontSize="12">
        Performance: {guest ? "0" : "6,048"}pp
      </text>
      <text x="665" y="695" fontSize="12">
        Accuracy: {guest ? "0.00" : "98.48"}%
      </text>
      <text x="665" y="711" fontSize="11">
        Lv{guest ? 1 : 100}
      </text>
      {!guest && (
        <text x="747" y="702" opacity=".16" fontSize="38">
          #22171
        </text>
      )}
      <rect
        x="705"
        y="710"
        rx="3"
        width="184"
        height="8"
        fill="#222"
        stroke="#666"
      />
      {!guest && <rect x="706" y="711" width="20" height="6" fill="#d6b542" />}
      <circle cx="1220" cy="675" r="116" fill="white" opacity=".035" />
      <circle
        cx="1220"
        cy="675"
        r="91"
        fill="#de729f"
        stroke="white"
        strokeWidth="10"
      />
      <circle cx="1220" cy="675" r="86" fill="url(#ss-tri)" />
      <text
        x="1150"
        y="695"
        fontSize="69"
        textLength="132"
        lengthAdjust="spacingAndGlyphs"
        fontWeight="bold"
      >
        osu!
      </text>
    </svg>
  );
}

export function SongSelect({ plan }: { plan: Plan }) {
  // Roll once per opening, including when comparing several skins in full view.
  const [guest] = useState(() => Math.random() < 0.01);
  const [scene, setScene] = useState<Scene>();
  const [failure, fail] = useState("");
  useEffect(() => {
    let stale = false;
    setScene(undefined);
    fail("");
    invoke<Scene>("song_select", { plan }).then(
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
  }, [plan]);
  return scene ? (
    <StableMenu {...scene} guest={guest} />
  ) : (
    <p role="status">{failure || "loading…"}</p>
  );
}
