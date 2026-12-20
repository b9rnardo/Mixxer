import { label, sound, type Plan, type Skin } from "./model";

// Only root assets or paths explicitly referenced by skin.ini belong to game groups.
const categories: [string, RegExp][] = [
  ["hitcircle", /^hitcircle(?:overlay)?$/],
  ["approach circle", /^approachcircle$/],
  ["cursor", /^(?:cursor(?:middle|trail|-ripple|-smoke)?|smoke)$/],
  [
    "sliders",
    /^(?:slider(?:b(?:\d+|-nd|-spec)?|(?:start|end)circle(?:overlay)?|followcircle(?:-\d+)?|scorepoint|point10|point30|endmiss|tickmiss)|reversearrow)$/,
  ],
  ["follow points", /^followpoint(?:-\d+)?$/],
  ["spinner", /^spinner-/],
  [
    "hit results",
    /^(?:hit(?:0|50|100k?|300[gk]?)|lighting|particle(?:50|100|300))(?:-\d+)?$/,
  ],
  ["score", /^(?:score|scoreentry)-(?:[0-9]|comma|dot|percent|x|pp)$/],
  ["combo", /^(?:combo(?:burst(?:-\d+)?|-\w+)|count[123]|ready|go)$/],
  ["health bar", /^scorebar-/],
  [
    "gameplay",
    /^(play-|section-|warningarrow|arrow-|multi-skipped|inputoverlay|key-|masking-border)/,
  ],
  ["pause & fail", /^(pause-|fail-|continue)/],
  ["ranking", /^(ranking-|rank-forum)/],
  ["mods", /^selection-mod-/],
  [
    "song select",
    /^(menu-back(?:-\d+)?$|selection-|songselect-|star|mode-|menu-button-background|beatmap-|grade-)/,
  ],
  [
    "menu",
    /^(menu-|button-|back-|welcome|jukebox-|chat-|user-|notify-|multi-|options-)/,
  ],
  ["editor", /^hitcircleselect$/],
  ["target practice", /^target(?:-.*)?$/],
  ["taiko", /^(taiko|pippidon)/],
  ["catch", /^(fruit-|catcher-|catch-|banana|comboburst-fruits)/],
  ["mania", /^(mania|lighting[ln]|comboburst-mania)/],
  [
    "extra images",
    /^(hitcircle|approachcircle|cursor|slider|followpoint|score-)/,
  ],
  ["other images", /.*/],
];
const order = [
  "hitcircle",
  "defaults",
  ...categories.slice(1).map(([name]) => name),
  "hitsounds",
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
  if (
    stem.includes("/") ||
    /(?:[- _](?:backup|copy|old|alt)| \(\d+\))$/.test(stem)
  )
    return sound(key) ? "extra sounds" : "extra images";
  if (sound(key)) {
    if (
      /^((taiko-)?(normal|soft|drum)-|spinner|combobreak|slider|nightcore-)/.test(
        stem,
      )
    )
      return "hitsounds";
    return /^(menu|click|check|select|applause|pause|fail|section|welcome|heartbeat|back|shutter|match|count|ready|go|key-)/.test(
      stem,
    )
      ? "interface sounds"
      : "other sounds";
  }
  return categories.find(([, pattern]) => pattern.test(stem))![0];
}

const audioCategories: [string, RegExp][] = [
  ["extra sounds", /\/|(?:[- _](?:backup|copy|old|alt)| \(\d+\))$/],
  ["normal", /^normal-(?!-*slider)/],
  ["soft", /^soft-(?!-*slider)/],
  ["drum", /^drum-(?!-*slider)/],
  ["sliders", /^(?:(?:normal|soft|drum)-+)?slider/],
  ["taiko", /^taiko/],
  ["spinner", /^spinner/],
  ["nightcore", /^nightcore-/],
  [
    "gameplay",
    /^(?:combobreak|fail|applause|section|pause|heartbeat|warning|count|ready|go(?:s|$)|low-health)/,
  ],
  ["multiplayer", /^(?:match|multi-|room|player-|invite)/],
  [
    "menu",
    /^(?:menu|click|check|select|welcome|back|shutter|key-|coins-|button|notify|message|mod-|chat|hover|scroll|switch|filter|expand|collapse|difficulty|pause-menu|beatmap|direct|metronome|whoosh)/,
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
