import { hasItem } from "./categories";
import type { Edit, Plan, Skin } from "./model";

// Only numbered animation resources are sequences. Digits, mod icons,
// target markers and similarly named files in backup folders stay separate.
const dashed =
  /^(hit(?:0|50|100k?|300[gk]?)|followpoint|sliderfollowcircle|scorebar-colour|menu-back|play-skip|ranking-(?:accuracy|maxcombo|perfect)|comboburst(?:-mania|-fruits)?|fruit-(?:catcher-(?:idle|kiai|fail)|ryuuta)|lighting[ln]|mania-(?:note[12s][htl]?|hit(?:0|50|100|200|300g?)|stage-(?:light|bottom|left|right|hint)|warningarrow)|taiko-(?:flower-group|hit(?:0|100k?|300[gk]?))|taiko(?:hit|big)circleoverlay)-(\d+)$/;
const direct = /^(sliderb|pippidon(?:clear|fail|idle|kiai))(\d+)$/;

export function frameOwner(key: string, group?: string) {
  if (!key.startsWith("image/") || group === "score" || group === "combo")
    return;
  const name = key.slice(6);
  const match =
    direct.exec(name) ??
    dashed.exec(name) ??
    (group?.startsWith("mania ") && /^(.+)-(\d+)$/.exec(name));
  return match ? "image/" + match[1] : undefined;
}

const numeric = new Intl.Collator("en", { numeric: true });

// Keep the editor, selection, undo history and review keyed by logical item.
// The native layer still sees every file key, with SD/HD variants paired.
export function groupAnimations(skin: Skin): Skin {
  if (skin.animations) return skin;
  const sequences = new Map<string, string[]>();
  const items = new Set<string>();
  const groups = { ...skin.groups };
  for (const key of skin.items) {
    const owner = frameOwner(key, skin.groups?.[key]);
    items.add(owner ?? key);
    if (!owner) continue;
    if (groups[key]) groups[owner] = groups[key];
    if (!sequences.has(owner)) sequences.set(owner, []);
    sequences.get(owner)!.push(key);
  }
  if (!sequences.size) return skin;
  const animations: NonNullable<Skin["animations"]> = {};
  for (const [key, frames] of sequences) {
    frames.sort(numeric.compare);
    animations[key] = {
      frames,
      files: hasItem(skin, key) ? [key, ...frames] : frames,
    };
  }
  return { ...skin, items: [...items], groups, animations };
}

export function firstFrame(skin: Skin, key: string) {
  return skin.animations?.[key]?.frames[0] ?? key;
}

function files(skin: Skin, key: string) {
  return skin.animations?.[key]?.files ?? (hasItem(skin, key) ? [key] : []);
}

export function filePlan(plan: Plan, skins: Skin[]): Plan {
  const base = skins[plan.base];
  const edits: Record<string, Edit> = {};
  for (const [key, edit] of Object.entries(plan.edits)) {
    const source = skins[edit.source ?? plan.base];
    if (!base.animations?.[key] && !source.animations?.[key]) {
      edits[key] = edit;
      continue;
    }
    const next = new Set(edit.removed ? [] : files(source, key));
    for (const old of files(base, key)) {
      if (!next.has(old)) edits[old] = { source: edit.source, removed: true };
    }
    for (const frame of next) edits[frame] = edit;
  }
  return { ...plan, edits };
}
