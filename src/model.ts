export type Skin = {
  origin?: "folder" | "archive" | "files" | null;
  blank?: boolean;
  name: string;
  id: number;
  items: string[];
  animations?: Record<string, { frames: string[]; files: string[] }>;
  prefix: string;
  count: number;
  config?: Record<string, string>;
  groups?: Record<string, string>;
  combo: string;
};
export type Edit = {
  removed?: boolean;
  source?: number;
  target?: string;
  saturation?: number;
  light?: number;
  pitch?: number;
  speed?: number;
};
export type Recipe = { mode: string; combo: string; dots: boolean };
export type Gradient = { color: string; angle: number; scale: number };
export type Shadow = {
  color: string;
  opacity: number;
  angle: number;
  distance: number;
  spread: number;
  blur: number;
};
export type Defaults = {
  font: string;
  fontName: string;
  size: number;
  gap: number;
  fill: string;
  gradient?: Gradient;
  shadow?: Shadow;
};
export type Plan = {
  name: string;
  ini: Record<string, string>;
  extras: {
    sd: "off" | "missing" | "replace";
    hitCut: "off" | "8" | "12";
    optimize: boolean;
  };
  defaults?: Defaults;
  excluded: string[];
  base: number;
  edits: Record<string, Edit>;
  recipe: Recipe;
};
export const resetColor: Edit = {
  target: undefined,
  saturation: undefined,
  light: undefined,
};
export const defaultName = (s: Skin) => (s.blank ? s.name : s.name + " mix");
export const initial = (s?: Skin): Plan => ({
  base: s?.id ?? 0,
  name: s ? defaultName(s) : "",
  ini: {},
  extras: { sd: "off", hitCut: "off", optimize: false },
  excluded: [],
  edits: {},
  recipe: { mode: "original", combo: s?.combo ?? "#ffffff", dots: true },
});
export const sound = (key: string) => key.startsWith("sound/");
export const label = (key: string) =>
  key.startsWith("digit/") ? "default-" + key.slice(6) : key.slice(6);
export function patch(plan: Plan, keys: string[], change: Edit | null) {
  const edits = { ...plan.edits };
  for (const key of keys) {
    const next = change ? { ...edits[key], ...change } : {};
    if (change?.source !== undefined) delete next.removed;
    if (next.source === plan.base) delete next.source;
    if (next.pitch === 0) delete next.pitch;
    if (next.speed === 100) delete next.speed;
    if (!next.target) delete next.target;
    if (!next.saturation) delete next.saturation;
    if (!next.light) delete next.light;
    if (Object.keys(next).length) edits[key] = next;
    else delete edits[key];
  }
  return { ...plan, edits };
}
export function describe(e: Edit) {
  return [
    e.pitch && e.pitch + " st",
    e.speed && e.speed + "% speed",
    e.target && "hue " + e.target,
    e.saturation && e.saturation + "% saturation",
    e.light && e.light + "% lightness",
  ]
    .filter(Boolean)
    .join(" · ");
}
export const number = (i: number) => "[" + String(i).padStart(2, "0") + "]";
