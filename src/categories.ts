import rules from "./image-groups.json";
import { label, sound, type Plan, type Skin } from "./model";

// Shared sprites have one owner, so applying a second group can't silently
// overwrite the first. Keep a whole-menu source above the song select parts.
function patterns(table: Record<string, string>): [string, RegExp][] {
  return Object.entries(table).map(([name, expression]) => [
    name,
    new RegExp(expression),
  ]);
}
const songParts = patterns(rules.song);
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
const categories = patterns(rules.images);
const order = [
  "hitcircle",
  "defaults",
  "song select",
  ...Object.keys(rules.images).filter((name) => name !== "hitcircle"),
];
const natural = new Intl.Collator("en", { numeric: true });
export function category(key: string) {
  if (key.startsWith("digit/")) return "defaults";
  // Active number files already have digit keys, including custom prefixes.
  if (/^image\/default-\d$/.test(key)) return "extra images";
  const stem = label(key);
  if (sound(key)) return audioCategory(key);
  if (spare.test(stem)) return "extra images";
  if (songPart(key)) return "song select";
  return (
    categories.find(([, pattern]) => pattern.test(stem))?.[0] ?? "extra images"
  );
}

const spare = /\/|(?:[- _](?:backup|copy|old|alt)| \(\d+\))$/;
const audioCategories: [string, RegExp][] = [
  ["extra sounds", spare],
  ["normal", /^normal-hit(?:normal|whistle|finish|clap)$/],
  ["soft", /^soft-hit(?:normal|whistle|finish|clap)$/],
  ["drum", /^drum-hit(?:normal|whistle|finish|clap)$/],
  ["sliders", /^(?:(?:normal|soft|drum)-)?slider(?:slide|tick|whistle)$/],
  ["taiko", /^taiko-(?:normal|soft|drum)-hit(?:normal|whistle|finish|clap)$/],
  ["spinner", /^spinner(?:spin|bonus(?:-max)?)$/],
  ["nightcore", /^nightcore-(?:kick|clap|hat|finish)$/],
  ["countdown", /^(?:readys|count[123]s|gos|count)$/],
  [
    "playfield",
    /^(?:comboburst(?:-\d+)?|combobreak|failsound|applause(?:-[sabcd])?|section(?:pass|fail)|fountain-shoot|warning|low-health)$/,
  ],
  ["metronome", /^metronome(?:low|high)?$/],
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
    if (audioOnly !== sound(key)) continue;
    const name = audioOnly
      ? audioCategory(key)
      : (groups.get(key) ?? category(key));
    if (name === "extra images") continue;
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

type Section = { name: string; keys: string[] };
export type Group = Section & { children: Group[] };

const imageGroups: Record<string, string[]> = {
  gameplay: [
    "hitcircle",
    "defaults",
    "approach circle",
    "slider circles",
    "sliders",
    "reverse arrow",
    "follow points",
    "spinner",
    "hit results",
  ],
  hud: [
    "score",
    "combo",
    "leaderboard numbers",
    "health bar",
    "countdown",
    "key counter",
    "playfield",
  ],
  interface: [
    "home screen",
    "menu",
    "buttons",
    "mods",
    "pause & fail",
    "editor",
  ],
  results: ["grades", "ranking"],
  taiko: order.filter((name) => name.startsWith("taiko ")),
  catch: ["catch playfield", "catch fruits"],
  mania: ["mania stage", "mania keys", "mania notes", "mania results"],
};
const soundGroups: Record<string, string[]> = {
  "gameplay hitsounds": ["normal", "soft", "drum", "sliders", "spinner"],
  "gameplay effects": ["countdown", "playfield", "pause"],
  "interface sounds": [
    "home",
    "clicks",
    "hovers",
    "key input",
    "menu",
    "multiplayer",
    "metronome",
  ],
  "modes & mods": ["taiko", "nightcore"],
  extras: ["extra sounds", "other sounds"],
};

const modes = ["mania", "taiko", "catch"];
const imageLayout = [
  "gameplay",
  "cursor",
  "hud",
  "song select",
  "interface",
  "results",
  "target practice",
  "other modes",
];
function ancestors(section: Section) {
  const audio = sound(section.keys[0]);
  const groups = audio ? soundGroups : imageGroups;
  const parent = Object.keys(groups).find((name) =>
    groups[name].includes(section.name),
  );
  if (!parent) return [];
  return !audio && modes.includes(parent) ? ["other modes", parent] : [parent];
}

export function flatten(groups: Group[]): Group[] {
  return groups.flatMap((group) => [group, ...flatten(group.children)]);
}
export function groupSections(sections: Section[]): Group[] {
  const tree: Group[] = [];
  for (const section of sections) {
    let level = tree;
    for (const name of ancestors(section)) {
      let node = level.find((g) => g.name === name);
      if (!node) {
        node = { name, keys: [], children: [] };
        level.push(node);
      }
      node.keys.push(...section.keys);
      level = node.children;
    }
    const parts =
      section.name === "song select" ? songSections(section.keys) : [];
    level.push({
      ...section,
      children: parts.map((part) => ({ ...part, children: [] })),
    });
  }
  const other = tree.find((g) => g.name === "other modes");
  other?.children.sort((a, b) => modes.indexOf(a.name) - modes.indexOf(b.name));
  const layout = sound(sections[0]?.keys[0] ?? "")
    ? Object.keys(soundGroups)
    : imageLayout;
  return tree.sort((a, b) => layout.indexOf(a.name) - layout.indexOf(b.name));
}

export function filterSections(
  sections: ReturnType<typeof catalog>,
  filter: string,
  search: string,
  prefix: string,
) {
  const query = search.trim().toLowerCase();
  return sections
    .filter(
      (s) =>
        filter === "all" || s.name === filter || ancestors(s).includes(filter),
    )
    .map((section) => {
      const { name, keys } = section;
      return {
        name,
        keys:
          name.includes(query) ||
          ancestors(section).some((name) => name.includes(query))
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
      };
    })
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
