import { hasItem } from "./categories";
import { type Skin, type Plan, label } from "./model";

type Section = { name: string; keys: string[] };
export function groupKeys(section: Section, sections: Section[]) {
  if (section.name !== "hitcircle") return section.keys;
  const defaults = sections.find((s) => s.name === "defaults");
  return defaults ? [...section.keys, ...defaults.keys] : section.keys;
}

// A frame, SD/HD pair or slider overlay should never leave stale variants behind.
function family(key: string) {
  if (!key.startsWith("image/")) return key;
  const stem = label(key);
  if (/^selection-(mode|mods|random|options)(-over)?$/.test(stem))
    return stem.replace(/-over$/, "");
  if (/^sliderb(?:\d+|-nd|-spec)?$/.test(stem)) return "sliderb";
  if (/^slider(start|end)circle(overlay)?$/.test(stem))
    return stem.replace(/overlay$/, "");
  if (/^pippidon(clear|fail|idle|kiai)\d*$/.test(stem))
    return stem.replace(/\d+$/, "");
  if (
    /^(hit(?:0|50|100k?|300[gk]?)|followpoint|sliderfollowcircle|scorebar-colour|menu-back|play-skip|ranking-(accuracy|maxcombo)|comboburst.*|mania-.+|taiko-.+|taiko(?:hit|big)circleoverlay|fruit-.+|lighting[ln])(-\d+)?$/.test(
      stem,
    )
  )
    return stem.replace(/-\d+$/, "");
  return key;
}

export function unitKeys(section: Section, key: string) {
  if (key === "image/hitcircle" || key === "image/cursor") return section.keys;
  const id = family(key);
  if (id === key) return [key];
  return section.keys.filter((k) => family(k) === id);
}

const settings: Record<string, string[]> = {
  cursor: ["CursorCentre", "CursorRotate", "CursorExpand", "CursorTrailRotate"],
  hitcircle: ["HitCircleOverlayAboveNumber", "HitCircleOverlap"],
  defaults: ["HitCircleOverlap"],
  sliders: [
    "SliderBallFlip",
    "AllowSliderBallTint",
    "SliderBorder",
    "SliderBall",
    "SliderTrackOverride",
  ],
  spinner: [
    "SpinnerFadePlayfield",
    "SpinnerNoBlink",
    "SpinnerFrequencyModulate",
    "SpinnerBackground",
  ],
  "song select": ["SongSelectActiveText", "SongSelectInactiveText"],
  score: ["ScoreOverlap", "ScorePrefix"],
  combo: ["ComboOverlap", "ComboPrefix"],
  playfield: ["ComboBurstRandom"],
  "key counter": ["InputOverlayText"],
  "gameplay hitsounds": ["LayeredHitSounds"],
};

// Replace the exact set from the selected skin. A base-only layer is omitted
// from the output, while donor-only edits from a previous choice disappear.
export function mixSource(
  plan: Plan,
  base: Skin,
  donor: Skin | null,
  keys: string[],
  group?: string | string[],
): Plan {
  const edits = { ...plan.edits };
  const ini = { ...plan.ini };
  for (const key of keys) {
    if (!donor || donor.id === base.id) delete edits[key];
    else if (hasItem(donor, key)) {
      const previous = edits[key]?.removed ? {} : edits[key];
      edits[key] = { ...previous, source: donor.id };
    } else if (hasItem(base, key))
      edits[key] = { source: donor.id, removed: true };
    else delete edits[key];
  }
  const groups = Array.isArray(group) ? group : [group ?? ""];
  for (const field of new Set(groups.flatMap((name) => settings[name] ?? []))) {
    if (plan.defaults && field === "HitCircleOverlap") continue;
    const value = donor?.config?.[field] ?? "";
    if (!donor || value === (base.config?.[field] ?? "")) delete ini[field];
    else ini[field] = value;
  }
  return { ...plan, edits, ini };
}
