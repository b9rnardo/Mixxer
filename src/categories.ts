import { label, sound, type Plan, type Skin } from "./model";

// The order here is also the navigation order. Match paths by basename so
// related assets inside subfolders appear next to their root-level variants.
const categories: [string, RegExp][] = [
  ["hitcircle", /^hitcircle/],
  ["defaults", /^default-\d$/],
  ["approach circle", /^approachcircle/],
  ["cursor", /^(cursor|smoke)/],
  ["sliders", /^(slider|reversearrow)/],
  ["follow points", /^followpoint/],
  ["spinner", /^spinner/],
  ["hit results", /^(hit(0|50|100|300)|lighting)/],
  ["score", /^score-/],
  ["combo", /^(combo|count[123]|ready|go\b)/],
  ["health bar", /^(scorebar|healthbar)/],
  [
    "gameplay",
    /^(play-|section-|warningarrow|arrow-|multi-skipped|inputoverlay|key-)/,
  ],
  ["pause & fail", /^(pause-|fail-|continue)/],
  ["ranking", /^ranking-/],
  ["mods", /^selection-mod/],
  [
    "song select",
    /^(selection-|songselect-|star|mode-|menu-button-background|beatmap-|grade-)/,
  ],
  [
    "menu",
    /^(menu-|button-|back-|welcome|jukebox-|chat-|user-|notify-|multi-)/,
  ],
  ["taiko", /^(taiko|pippidon)/],
  ["catch", /^(fruit-|catcher-|catch-|banana)/],
  ["mania", /^mania/],
  ["other images", /.*/],
];
const order = [
  ...categories.map(([name]) => name),
  "hitsounds",
  "interface sounds",
  "other sounds",
];
const natural = new Intl.Collator("en", { numeric: true });
export function category(key: string) {
  if (key.startsWith("digit/")) return "defaults";
  const stem = label(key).split("/").pop()!;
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
  const stem = label(key).split("/").pop()!;
  return audioCategories.find(([, pattern]) => pattern.test(stem))![0];
}

export function catalog(
  skins: Skin[],
  mode: "mix" | "hitsounds" | "colors" = "mix",
) {
  const audioOnly = mode === "hitsounds";
  const sections = new Map<string, string[]>();
  const keys = new Set(skins.flatMap((s) => s.items));
  for (const key of keys) {
    if (mode !== "mix" && audioOnly !== sound(key)) continue;
    const name = audioOnly ? audioCategory(key) : category(key);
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

export function sourceSummary(plan: Plan, keys: string[], skins: Skin[]) {
  const base = skins[plan.base];
  const ids = new Set(
    keys.map(
      (k) =>
        plan.edits[k]?.source ?? (base.items.includes(k) ? base.id : undefined),
    ),
  );
  if (ids.size > 1) return "mixed";
  const [id] = ids;
  return id === undefined ? "not in mix" : skins[id].name;
}

export function matches(keys: string[], skin: Skin) {
  const files = new Set(skin.items);
  return keys.filter((k) => files.has(k));
}
