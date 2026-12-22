import { useMemo, useEffect, useRef, useState } from "react";
import {
  Check,
  Search,
  X,
  RotateCcw,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { category, hasItem, sourceId } from "./categories";
import { label, initial, sound, type Plan, type Skin } from "./model";
import { Results } from "./results";
import { SongSelect } from "./song-select";
import { Picture, usePlayer } from "./media";

export type SourceChoice = {
  name: string;
  keys: string[];
  group?: string;
  settingGroups?: string[];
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

export function numberKeys(skin: Skin, group: string) {
  const field = group === "combo" ? "ComboPrefix" : "ScorePrefix";
  const prefix = (
    skin.config?.[field]?.trim() || (group === "combo" ? "combo" : "score")
  )
    .toLowerCase()
    .replaceAll("\\", "/");
  return Array.from({ length: 10 }, (_, i) => {
    const key =
      group === "leaderboard numbers"
        ? "image/scoreentry-" + i
        : group === "defaults" ||
            prefix === skin.prefix.toLowerCase().replaceAll("\\", "/")
          ? "digit/" + i
          : "image/" + prefix + "-" + i;
    return hasItem(skin, key) ? key : undefined;
  });
}

const pageSize = 15;

function Details({
  skin,
  choice,
  player,
}: {
  skin: Skin;
  choice: SourceChoice;
  player: ReturnType<typeof usePlayer>;
}) {
  const plan = useMemo(() => initial(skin), [skin]);
  const group =
    choice.group ?? skin.groups?.[choice.keys[0]] ?? category(choice.keys[0]);
  const [parts, showParts] = useState(false);
  const song = group === "song select" && choice.keys.length > 1;
  const results =
    ["results", "ranking", "grades"].includes(group) && choice.keys.length > 1;
  return (
    <>
      {results && !parts ? (
        <Results plan={plan} />
      ) : song && !parts ? (
        <div className="song-stage">
          <SongSelect plan={plan} />
        </div>
      ) : (
        <SourceFiles
          key={skin.id}
          skin={skin}
          plan={plan}
          choice={choice}
          group={group}
          player={player}
        />
      )}
      {(song || results) && (
        <button className="link song-parts" onClick={() => showParts(!parts)}>
          {parts ? (results ? "results" : "song select") : "all images"}
        </button>
      )}
    </>
  );
}

function SourceFiles({
  skin,
  plan,
  choice,
  group,
  player,
}: {
  skin: Skin;
  plan: Plan;
  choice: SourceChoice;
  group: string;
  player: ReturnType<typeof usePlayer>;
}) {
  const [page, setPage] = useState(0);
  const numbers = [
    "score",
    "combo",
    "defaults",
    "leaderboard numbers",
  ].includes(group);
  const keys = choice.keys.filter((k) => hasItem(skin, k));
  if (!keys.length && !numbers)
    return <p className="muted">no matching elements</p>;
  if (keys.some(sound))
    return (
      <div className="source-details">
        <div className="source-grid">
          {keys.map((key) => (
            <div key={key}>
              {player.button(plan, key, skin.id + key, label(key))}
            </div>
          ))}
        </div>
      </div>
    );

  const digits = numbers ? numberKeys(skin, group) : [];
  const images = [
    ...digits.map((key, i) => ({ key, caption: i })),
    ...keys
      .filter((key) => !digits.includes(key))
      .map((key) => ({ key, caption: label(key) })),
  ];
  const start = page * pageSize;
  const visible = images.slice(start, start + pageSize);
  const pages = Math.ceil(images.length / pageSize);
  // Keep digits in two rows of five and fit other sets in up to three rows.
  const columns = numbers
    ? 5
    : Math.min(visible.length, Math.ceil(Math.sqrt(visible.length * 1.5)));
  return (
    <>
      <div
        className={
          numbers ? "source-grid images digit-grid" : "source-grid images"
        }
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {visible.map(({ key, caption }) => (
          <div key={key ?? caption}>
            {key ? (
              <Picture skin={skin} plan={plan} item={key} />
            ) : (
              <div className="picture">–</div>
            )}
            <small>{caption}</small>
          </div>
        ))}
      </div>
      {pages > 1 && (
        <div className="bar source-pages">
          <button
            aria-label="previous images"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          <small>
            {page + 1} / {pages}
          </small>
          <button
            aria-label="next images"
            disabled={page + 1 === pages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </>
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
  const [full, expand] = useState(choice.group !== "base");
  const [candidate, inspect] = useState<number>();
  const basePicker = choice.group === "base";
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
    if (basePicker)
      return [
        {
          skin,
          key: hasItem(skin, "image/hitcircle")
            ? "image/hitcircle"
            : skin.items.find((k) => !sound(k)),
        },
      ];
    if (
      choice.group === "hitcircle" &&
      !keys.some((k) => k.startsWith("image/") && hasItem(skin, k))
    )
      return [];
    const key =
      focus && hasItem(skin, focus)
        ? focus
        : keys.find((k) => hasItem(skin, k));
    return key || choice.group === "gameplay hitsounds" ? [{ skin, key }] : [];
  });
  const preview =
    sources.find(({ skin }) => skin.id === (candidate ?? selected))?.skin ??
    sources[0]?.skin;
  function select(skin: Skin) {
    if (!full) return choose(skin);
    player.stop();
    inspect(skin.id);
  }
  return (
    <dialog
      ref={ref}
      className={full ? "sources wide" : "sources"}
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
        {!basePicker && (
          <button
            className="box view-size"
            onClick={() => {
              player.stop();
              expand(!full);
            }}
          >
            {full ? "compact view" : "full view"}
          </button>
        )}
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
            if (e.key === "Enter" && sources.length) select(sources[0].skin);
          }}
        />
        <small>{sources.length}</small>
      </label>
      <div className="source-body">
        <div className="source-list" key={term}>
          {sources.map(({ skin, key }) => (
            <div
              key={skin.id}
              className="source-option"
              data-active={full && preview === skin}
            >
              {!key ? (
                <span className="muted">–</span>
              ) : sound(key) ? (
                player.button(initial(skin), key, String(skin.id))
              ) : (
                <Picture
                  skin={skin}
                  mix={!!choice.group}
                  item={key}
                  plan={initial(skin)}
                  thumb
                />
              )}
              <button onClick={() => select(skin)}>
                <span>{skin.name}</span>
                {sound(keys[0] ?? "") && (
                  <small>
                    {keys.filter((k) => hasItem(skin, k)).length}/{keys.length}
                  </small>
                )}
                {!basePicker && skin.id === plan.base && <small>base</small>}
                {selected === skin.id && <Check size={15} />}
              </button>
            </div>
          ))}
          {!sources.length && <p className="muted">no matching skins</p>}
        </div>
        {full && preview && (
          <section className="source-preview">
            <h2>{preview.name}</h2>
            <Details skin={preview} choice={choice} player={player} />
          </section>
        )}
      </div>
      {error && <p role="status">{error}</p>}
      {!basePicker && (
        <div className="bar spread">
          <button className="link" onClick={() => choose(null)}>
            <RotateCcw size={14} />
            reset source
          </button>
          {full && (
            <button
              className="solid"
              disabled={!preview}
              onClick={() => choose(preview)}
            >
              use skin <Check size={15} />
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}
