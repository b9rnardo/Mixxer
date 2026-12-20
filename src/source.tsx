import { useEffect, useRef, useState } from "react";
import { Check, Search, X, RotateCcw, ChevronDown } from "lucide-react";
import { hasItem, sourceId } from "./categories";
import { initial, sound, type Plan, type Skin } from "./model";
import { Picture, usePlayer } from "./media";

export type SourceChoice = {
  name: string;
  keys: string[];
  group?: string;
  focus?: string;
};

export function SourceButton({
  name,
  summary,
  onClick,
}: {
  name: string;
  summary: string;
  onClick: () => void;
}) {
  return (
    <button
      className="source-button"
      aria-label={"source for " + name}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <span>{summary}</span>
      <ChevronDown size={14} />
    </button>
  );
}

export function SourcePicker({
  choice,
  skins,
  plan,
  choose,
  close,
}: {
  choice: SourceChoice;
  skins: Skin[];
  plan: Plan;
  choose: (skin: Skin | null) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [search, filter] = useState("");
  const [error, report] = useState("");
  const player = usePlayer(report);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
    return () => dialog.close();
  }, []);
  const { name, keys, focus } = choice;
  const term = search.trim().toLowerCase();
  const selected = sourceId(plan, keys, skins);
  const sources = skins.flatMap((skin) => {
    if (!skin.name.toLowerCase().includes(term)) return [];
    if (
      choice.group === "hitcircle" &&
      !keys.some((k) => k.startsWith("image/") && hasItem(skin, k))
    )
      return [];
    const key =
      focus && hasItem(skin, focus)
        ? focus
        : keys.find((k) => hasItem(skin, k));
    return key ? [{ skin, key }] : [];
  });
  return (
    <dialog
      ref={ref}
      className="sources"
      aria-label={"source for " + name}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) {
          const box = ref.current.getBoundingClientRect();
          if (
            e.clientX < box.left ||
            e.clientX > box.right ||
            e.clientY < box.top ||
            e.clientY > box.bottom
          )
            close();
        }
      }}
    >
      <div className="bar spread">
        <h2>{name}</h2>
        <button aria-label="close" onClick={close}>
          <X />
        </button>
      </div>
      <label className="search">
        <Search />
        <input
          type="search"
          placeholder="find a skin"
          value={search}
          onChange={(e) => filter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && sources.length) choose(sources[0].skin);
          }}
        />
        <small>{sources.length}</small>
      </label>
      <div className="source-list" key={term}>
        {sources.map(({ skin, key }) => (
          <div key={skin.id} className="source-option">
            {sound(key) ? (
              player.button(initial(skin), key, String(skin.id))
            ) : (
              <Picture mix item={key} plan={initial(skin)} thumb />
            )}
            <button onClick={() => choose(skin)}>
              <span>{skin.name}</span>
              {skin.id === plan.base && <small>base</small>}
              {selected === skin.id && <Check size={15} />}
            </button>
          </div>
        ))}
        {!sources.length && <p className="muted">no matching skins</p>}
      </div>
      {error && <p role="status">{error}</p>}
      <button className="link" onClick={() => choose(null)}>
        <RotateCcw size={14} />
        reset source
      </button>
    </dialog>
  );
}
