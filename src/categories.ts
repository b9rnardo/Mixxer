import { label, sound, type Plan, type Skin } from "./model";

// Shared sprites have one owner, so applying a second group can't silently
// overwrite the first. Keep a whole-menu source above the song select parts.
const songParts: [string, RegExp][] = [
  ["carousel", /^(?:menu-button-background|star2?)$/],
  [
    "selection buttons",
    /^selection-(?:(?:mode|mods|random|options)(?:-over)?|tab)$/,
  ],
  ["back", /^menu-back(?:-\d+)?$/],
  ["mode indicators", /^mode-(?:osu|taiko|fruits|mania)(?:-med|-small)?$/],
  [
    "menu layout",
    /^(?:songselect-(?:top|bottom)|selection-(?:approved|ranked|question|loved|norecords|unranked|qualified)|beatmap-(?:download|import)|grade-[a-z]+)$/,
  ],
];
function songPart(key: string) {
  return songParts.find(([, pattern]) => pattern.test(label(key)))?.[0];
}
export function songSections(keys: string[]) {
  return songParts
    .map(([name, pattern]) => ({
      name,
      keys: keys.filter((key) => pattern.test(label(key))),
    }))
    .filter((part) => part.keys.length > 0);
}

// Only root assets or paths explicitly referenced by skin.ini belong to game groups.
const categories: [string, RegExp][] = [
  ["hitcircle", /^hitcircle(?:overlay)?$/],
  ["approach circle", /^approachcircle$/],
  ["cursor", /^(?:cursor(?:middle|trail|-ripple|-smoke)?|smoke)$/],
  ["slider circles", /^slider(?:start|end)circle(?:overlay)?$/],
  ["reverse arrow", /^reversearrow$/],
  [
    "sliders",
    /^slider(?:b(?:\d+|-nd|-spec)?|followcircle(?:-\d+)?|scorepoint)$/,
  ],
  ["follow points", /^followpoint(?:-\d+)?$/],
  [
    "spinner",
    /^spinner-(?:background|circle|metre|bottom|glow|middle2?|top|approachcircle|rpm|clear|spin|osu)$/,
  ],
  [
    "hit results",
    /^(?:hit(?:0|50|100k?|300[gk]?)(?:-\d+)?|lighting|particle(?:50|100|300)|slider(?:point10|point30|endmiss|tickmiss))$/,
  ],
  ["score", /^score-(?:\d|comma|dot|percent|x|pp)$/],
  ["combo", /^combo-(?:\d|comma|dot|percent|x|pp)$/],
  ["leaderboard numbers", /^scoreentry-(?:\d|comma|dot|percent|x)$/],
  ["health bar", /^scorebar-(?:bg|colour(?:-\d+)?|ki|kidanger2?|marker)$/],
  ["countdown", /^(?:count[123]|ready|go)$/],
  ["key counter", /^(?:inputoverlay-(?:key|background)|key-(?:bg|pressed))$/],
  [
    "playfield",
    /^(?:comboburst(?:-\d+)?|play-(?:skip(?:-\d+)?|unranked|warningarrow)|section-(?:pass|fail)|warningarrow|arrow-(?:pause|warning)|multi-skipped|masking-border)$/,
  ],
  [
    "pause & fail",
    /^(?:pause-(?:overlay|back|continue|retry|replay)|fail-background|continue)$/,
  ],
  ["grades", /^ranking-(?:xh?|sh?|[abcd])(?:-small)?$/],
  [
    "ranking",
    /^(?:ranking-(?:title|panel|(?:maxcombo|accuracy)(?:-\d+)?|graph|perfect|winner|replay|retry)|rank-forum)$/,
  ],
  [
    "target practice",
    /^(?:selection-mod-target|target(?:overlay)?(?:-pt-[1-5])?)$/,
  ],
  [
    "song select",
    new RegExp(songParts.map(([, pattern]) => pattern.source).join("|")),
  ],
  [
    "mods",
    /^selection-mod-(?:easy|nofail|halftime|hardrock|suddendeath|perfect|doubletime|nightcore|hidden|fadein|flashlight|relax2?|spunout|autoplay|cinema|scorev2|key(?:[1-9]|coop)|mirror|random|touchdevice|freemodallowed)$/,
  ],
  [
    "home screen",
    /^(?:menu-(?:background|snow)|welcome_text|options-offset-tick)$/,
  ],
  ["buttons", /^button-(?:left|middle|right)$/],
  [
    "menu",
    /^(?:menu-|back-|welcome-|jukebox-|chat-|user-|notify-|multi-|options-)/,
  ],
  ["editor", /^hitcircleselect$/],
  ["taiko pippidon", /^pippidon(?:idle|kiai|fail|clear)\d*$/],
  ["taiko slider bar", /^taiko-(?:flower-group(?:-\d+)?|slider(?:-fail)?)$/],
  [
    "taiko drum bar",
    /^taiko-(?:bar-left|bar-right(?:-glow)?|drum-(?:inner|outer)|barline)$/,
  ],
  ["taiko notes", /^taiko(?:(?:hit|big)circle(?:overlay(?:-\d+)?)?|-glow)$/],
  ["taiko drumroll", /^taiko-roll-(?:middle|end)$/],
  ["taiko swell", /^spinner-warning$/],
  ["taiko results", /^taiko-hit(?:0|100k?|300[gk]?)(?:-\d+)?$/],
  [
    "catch playfield",
    /^(?:comboburst-fruits|fruit-(?:catcher-(?:idle|kiai|fail)|ryuuta))(?:-\d+)?$/,
  ],
  [
    "catch fruits",
    /^fruit-(?:apple|grapes|orange|pear|bananas|drop)(?:-overlay)?$/,
  ],
  [
    "mania stage",
    /^(?:comboburst-mania|mania-(?:stage-(?:left|right|bottom|hint|light)|warningarrow)|lighting[ln])(?:-\d+)?$/,
  ],
  ["mania keys", /^mania-key[12s]d?$/],
  ["mania notes", /^mania-note[12s][htl]?(?:-\d+)?$/],
  ["mania results", /^mania-hit(?:0|50|100|200|300g?)(?:-\d+)?$/],
  [
    "extra images",
    /^(?:hitcircle|approachcircle|cursor|slider|followpoint|spinner-|score|combo-|selection-|songselect-|ranking-|mode-|taiko|pippidon|mania-|fruit-|target|inputoverlay-)/,
  ],
  ["other images", /.*/],
];
const order = [
  "hitcircle",
  "defaults",
  ...categories.slice(1).map(([name]) => name),
  "hitsounds",
  "gameplay sounds",
  "interface sounds",
  "extra sounds",
  "other sounds",
];
const natural = new Intl.Collator("en", { numeric: true });
export function category(key: string) {
  if (key.startsWith("digit/")) return "defaults";
  // Active number files already have digit keys, including custom prefixes.
  if (/^image\/default-\d$/.test(key)) return "extra images";
  const stem = label(key);
  if (sound(key)) {
    const group = audioCategory(key);
    if (
      [
        "normal",
        "soft",
        "drum",
        "sliders",
        "taiko",
        "spinner",
        "nightcore",
      ].includes(group)
    )
      return "hitsounds";
    if (group === "other sounds" || group === "extra sounds") return group;
    if (group === "gameplay" || group === "countdown") return "gameplay sounds";
    return "interface sounds";
  }
  if (spare.test(stem)) return "extra images";
  return categories.find(([, pattern]) => pattern.test(stem))![0];
}

const spare = /\/|(?:[- _](?:backup|copy|old|alt)| \(\d+\))$/;
const audioCategories: [string, RegExp][] = [
  ["extra sounds", spare],
  ["normal", /^normal-hit(?:normal|whistle|finish|clap)$/],
  ["soft", /^soft-hit(?:normal|whistle|finish|clap)$/],
  ["drum", /^drum-hit(?:normal|whistle|finish|clap)$/],
  ["sliders", /^(?:(?:normal|soft|drum)-)?slider(?:slide|tick|whistle)$/],
  ["taiko", /^taiko-(?:normal|soft|drum)-hit(?:normal|whistle|finish|clap)$/],
  ["spinner", /^spinner(?:spin|bonus)$/],
  ["nightcore", /^nightcore-(?:kick|clap|hat|finish)$/],
  ["countdown", /^(?:readys|count[123]s|gos|count)$/],
  [
    "gameplay",
    /^(?:comboburst(?:-\d+)?|combobreak|failsound|applause|section(?:pass|fail)|metronomelow|warning|low-health)$/,
  ],
  ["multiplayer", /^(?:match|multi|room|player|invite)-/],
  ["home", /^(?:welcome|seeya|heartbeat)$/],
  [
    "clicks",
    /^(?:check-(?:on|off)|select-(?:expand|difficulty)|click-(?:close|short-confirm)|menuback|menuhit|shutter|sliderbar)$/,
  ],
  ["hovers", /^(?:click-short|menuclick)$/],
  ["key input", /^key-(?:confirm|delete|movement|press-[1-4])$/],
  ["pause", /^pause-(?:hover|loop|(?:continue|retry|back)-(?:hover|click))$/],
  [
    "menu",
    /^(?:menu-|back-button-|coins-|button|notify|message|mod-|chat|hover|scroll|switch|filter|expand|collapse|difficulty|beatmap|direct|metronome|whoosh)/,
  ],
  ["other sounds", /.*/],
];

export function audioCategory(key: string) {
  const stem = label(key);
  return audioCategories.find(([, pattern]) => pattern.test(stem))![0];
}

export function catalog(
  skins: Skin[],
  mode: "mix" | "hitsounds" | "colors" = "mix",
) {
  const audioOnly = mode === "hitsounds";
  const sections = new Map<string, string[]>();
  const keys = new Set<string>();
  const groups = new Map<string, string>();
  for (const skin of skins) {
    for (const key of skin.items) keys.add(key);
    for (const [key, group] of Object.entries(skin.groups ?? {})) {
      if (!groups.has(key)) groups.set(key, group);
    }
  }
  for (const key of keys) {
    if (mode !== "mix" && audioOnly !== sound(key)) continue;
    const name = audioOnly
      ? audioCategory(key)
      : (groups.get(key) ?? category(key));
    if (!sections.has(name)) sections.set(name, []);
    sections.get(name)!.push(key);
  }
  return (audioOnly ? audioCategories.map(([name]) => name) : order)
    .filter((name) => sections.has(name))
    .map((name) => ({
      name,
      keys: sections
        .get(name)!
        .sort((a, b) => natural.compare(label(a), label(b))),
    }));
}

export function filterSections(
  sections: ReturnType<typeof catalog>,
  filter: string,
  search: string,
  prefix: string,
) {
  const query = search.trim().toLowerCase();
  return sections
    .filter((s) => filter === "all" || s.name === filter)
    .map(({ name, keys }) => ({
      name,
      keys: name.includes(query)
        ? keys
        : keys.filter(
            (k) =>
              label(k).includes(query) ||
              (name === "song select" && songPart(k)?.includes(query)) ||
              (k.startsWith("digit/") &&
                (
                  "digit " +
                  k.slice(6) +
                  " " +
                  prefix +
                  "-" +
                  k.slice(6)
                ).includes(query)),
          ),
    }))
    .filter((s) => s.keys.length > 0);
}

export function sourceId(plan: Plan, keys: string[], skins: Skin[]) {
  const base = skins[plan.base];
  const ids = new Set(
    keys
      .map(
        (k) =>
          plan.edits[k]?.source ?? (hasItem(base, k) ? base.id : undefined),
      )
      .filter((id) => id !== undefined),
  );
  if (ids.size > 1) return "mixed";
  const [id] = ids;
  return id;
}
export function sourceSummary(plan: Plan, keys: string[], skins: Skin[]) {
  const id = sourceId(plan, keys, skins);
  if (id === "mixed") return id;
  return id === undefined ? "not in mix" : skins[id].name;
}

// Skin summaries are immutable. Reuse the index across category rows and renders.
const itemSets = new WeakMap<string[], Set<string>>();
export function hasItem(skin: Skin, key: string) {
  let items = itemSets.get(skin.items);
  if (!items) {
    items = new Set(skin.items);
    itemSets.set(skin.items, items);
  }
  return items.has(key);
}
export function matches(keys: string[], skin: Skin) {
  return keys.filter((k) => hasItem(skin, k));
}
