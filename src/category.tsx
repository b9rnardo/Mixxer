import { ChevronDown, ChevronRight } from "lucide-react";
import { sound, type Skin, type Plan } from "./model";
import { SourceButton } from "./source";
import { Picture } from "./media";
import { hasItem, matches, sourceSummary } from "./categories";

type Props = {
  name: string;
  keys: string[];
  skins: Skin[];
  plan: Plan;
  expanded: boolean;
  selected: string[];
  onToggle: () => void;
  onSelect: (next: string[], focus: string) => void;
  pickSource?: () => void;
  onSource: (skin: Skin | null) => void;
};

export function Category({
  name,
  keys,
  skins,
  plan,
  expanded,
  selected,
  onToggle,
  onSelect,
  pickSource,
  onSource,
}: Props) {
  const thumbnail =
    pickSource &&
    keys.find(
      (k) =>
        !sound(k) &&
        !plan.edits[k]?.removed &&
        hasItem(skins[plan.edits[k]?.source ?? plan.base], k),
    );
  const checked = keys.filter((k) => selected.includes(k)).length;
  const changed = keys.some((k) => plan.edits[k]);
  const summary = sourceSummary(plan, keys, skins);
  return (
    <div className="row category">
      <input
        type="checkbox"
        aria-label={"select " + name + " category"}
        checked={checked === keys.length}
        ref={(node) => {
          if (node) node.indeterminate = checked > 0 && checked < keys.length;
        }}
        onChange={(e) => {
          const next = e.target.checked
            ? [...new Set([...selected, ...keys])]
            : selected.filter((k) => !keys.includes(k));
          onSelect(next, e.target.checked ? keys[0] : (next[0] ?? keys[0]));
        }}
      />
      <button
        className="disclosure"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        {expanded ? <ChevronDown /> : <ChevronRight />}
        {thumbnail && !expanded && (
          <Picture
            skin={skins[plan.edits[thumbnail]?.source ?? plan.base]}
            mix
            thumb
            item={thumbnail}
            plan={plan}
          />
        )}
        <span>{name.replace(/^(mania|taiko|catch) /, "")}</span>
        <small>{keys.length}</small>
        {changed && <i aria-label="edited" />}
      </button>
      {pickSource ? (
        <SourceButton
          name={name + " category"}
          summary={summary}
          onClick={pickSource}
        />
      ) : (
        <select
          aria-label={"source for " + name + " category"}
          value=""
          onChange={(e) =>
            onSource(
              e.target.value === "reset" ? null : skins[Number(e.target.value)],
            )
          }
        >
          <option value="" disabled>
            {summary}
          </option>
          {skins.map((s) => {
            const count = matches(keys, s).length;
            return (
              <option
                key={s.id}
                value={s.id}
                disabled={!count && !keys[0].startsWith("sound/")}
              >
                {s.name} ({count}/{keys.length})
              </option>
            );
          })}
          {changed && <option value="reset">reset category</option>}
        </select>
      )}
    </div>
  );
}
