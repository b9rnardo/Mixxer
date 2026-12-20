import { useState, useEffect, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { Menu } from "@tauri-apps/api/menu";
import { version } from "../package.json";
import {
  FilePlus2,
  Plus,
  FolderOpen,
  Search,
  Undo2,
  Redo2,
  ArrowRight,
  Download,
  X,
  RotateCcw,
  Check,
} from "lucide-react";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/lato/latin-400.css";
import "@fontsource/lato/latin-700.css";
import "./style.css";
import {
  type Skin,
  type Edit,
  type Plan,
  initial,
  patch,
  label,
  defaultName,
  sound,
  number,
  describe,
} from "./model";
import {
  catalog,
  category,
  filterSections,
  sourceSummary,
  songSections,
  hasItem,
  matches,
} from "./categories";
import { SourceButton, SourcePicker, type SourceChoice } from "./source";
import { groupKeys, mixSource, unitKeys } from "./mix";
import { Category } from "./category";
import { Titlebar, win } from "./window";
import { Picture, Circles, usePlayer } from "./media";

import { Extras, Config } from "./settings";
import { SongSelect } from "./song-select";
import { Viewer, type PreviewSession } from "./viewer";
import { HueShift, Range } from "./color";
import { Generator, Cleanup } from "./tools";
const pages = [
  "mix",
  "hitsounds",
  "colors",
  "hitcircles",
  "defaults",
  "cleanup",
  "skin.ini",
  "extras",
  "preview",
  "export",
];
const mediaExtensions = ["png", "jpg", "jpeg", "wav", "ogg", "mp3", "flac"];
const filters = [{ name: "osu! skin", extensions: ["osk"] }];

type Prompt = { message: string; confirm: string; action: () => void };
type Imported = {
  skins: Skin[];
  skipped: string[];
  children?: string[] | null;
  duplicates?: number;
};
const folderKey = "mixxer.folders.v1";
function savedFolders(): Set<string> {
  try {
    const paths: unknown = JSON.parse(localStorage.getItem(folderKey) ?? "[]");
    if (Array.isArray(paths))
      return new Set(paths.filter((p) => typeof p === "string" && p));
  } catch {
    // An unavailable profile should never block a manual import.
  }
  return new Set();
}
function Confirm({ p, close }: { p: Prompt; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onCancel={close}>
      <p>{p.message}</p>
      <div className="bar">
        <button className="box" onClick={close}>
          cancel
        </button>
        <button
          className="solid"
          onClick={() => {
            close();
            p.action();
          }}
        >
          {p.confirm}
        </button>
      </div>
    </dialog>
  );
}
function Start({
  demo,
  children,
}: {
  demo: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="start">
      <div className="scene">
        <svg
          viewBox="0 0 740 240"
          role="img"
          aria-label="three hitcircles and a slider"
        >
          <defs>
            <pattern
              id="dots"
              width="18"
              height="18"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="9" cy="9" r=".85" fill="#39393e" />
            </pattern>
          </defs>
          <rect width="740" height="240" fill="url(#dots)" />
          <path
            stroke="#797982"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="0 14"
            fill="none"
            d="M142 153L308 85M432 146L600 85"
          />
          <path
            d="M308 85 Q374 90 432 146"
            stroke="#dddde5"
            strokeLinecap="round"
            fill="none"
            strokeWidth="81"
          />
          <path
            d="M308 85 Q374 90 432 146"
            stroke="#323238"
            strokeLinecap="round"
            fill="none"
            strokeWidth="75"
          />
          <g strokeWidth="3" fill="none">
            <circle
              cx="142"
              cy="153"
              r="62"
              stroke="#b5a2ff"
              strokeWidth="1.6"
            />
            <circle cx="142" cy="153" r="40" stroke="#fafafa" fill="#7563ba" />
            <circle cx="308" cy="85" r="39" stroke="#fafafa" fill="#7563ba" />
            <circle
              cx="432"
              cy="146"
              r="29"
              stroke="#898791"
              strokeWidth="1.5"
            />
            <circle cx="600" cy="85" r="40" stroke="#fafafa" fill="#378a76" />
            <circle
              cx="600"
              cy="85"
              r="73"
              stroke="#97eacd"
              strokeWidth="1.6"
            />
          </g>
          <g fill="white" fontSize="29" textAnchor="middle">
            <text x="142" y="163">
              1
            </text>
            <text x="308" y="95">
              2
            </text>
            <text x="600" y="95">
              1
            </text>
          </g>
          <path d="M191 76L181 93L201 88Z" fill="#fff" />
        </svg>
      </div>
      {children ?? (
        <div className="bar spread">
          <div>
            <h2>drop skins here</h2>
          </div>
          <button className="link" onClick={demo}>
            try two demo skins <ArrowRight />
          </button>
        </div>
      )}
    </div>
  );
}
function App() {
  const previewSession = useRef<PreviewSession>({});
  const contextMenu = useRef<Menu | null>(null);
  const [skins, setSkins] = useState<Skin[]>([]);
  const [started, setStarted] = useState(false);
  const [song, setSong] = useState(false);
  const remembered = useMemo(savedFolders, []);
  const loading = useRef(false);
  const [importing, progress] = useState("");
  const folders = skins.filter((s) => s.origin === "folder").length;
  const [page, go] = useState(0),
    [plans, history] = useState([initial()]),
    [index, seek] = useState(0);
  const plan = plans[index],
    base = skins[started ? plan.base : -1],
    edits = plan.edits;
  const name = plan.name,
    [query, search] = useState(""),
    [filter, selectGroup] = useState("all");
  const [expanded, expand] = useState<string[]>();
  const [selected, select] = useState<string[]>([]),
    [item, view] = useState("");
  const [busy, working] = useState(""),
    [message, notify] = useState(""),
    [prompt, ask] = useState<Prompt>(),
    [drop, drag] = useState(false);
  const [choice, pickSource] = useState<SourceChoice>();
  const [saved, record] = useState<Plan>();
  const player = usePlayer((e) => notify(e));
  const changes =
    Object.keys(edits).filter((k) => !plan.defaults || !k.startsWith("digit/"))
      .length +
    Number(plan.recipe.mode !== "original") +
    Number(!!plan.defaults) +
    Object.keys(plan.ini).length +
    Number(plan.extras.sd !== "off") +
    Number(plan.extras.hitCut !== "off") +
    Number(plan.extras.optimize) +
    Number(!!base && plan.name !== defaultName(base)) +
    plan.excluded.length;
  const dirty = !!changes && saved !== plan;
  function update(p: Plan) {
    if (JSON.stringify(plan) === JSON.stringify(p)) return;
    const next = [...plans.slice(0, index + 1), p].slice(-80);
    history(next);
    seek(next.length - 1);
  }
  function navigate(i: number) {
    go(i);
    expand(undefined);
    select([]);
    view("");
    search("");
    selectGroup("all");
    player.stop();
  }
  function start(s?: Skin) {
    setStarted(!!s);
    setSong(false);
    previewSession.current = {};
    history([initial(s)]);
    seek(0);
    navigate(0);

    record(undefined);
  }
  function confirm(message: string, action: () => void, ok = "discard") {
    if (dirty) ask({ message, confirm: ok, action });
    else action();
  }
  async function task(text: string, f: () => Promise<void>) {
    if (busy || loading.current) return;
    working(text);
    notify("");
    try {
      await f();
    } catch (e) {
      notify(String(e));
    } finally {
      working("");
    }
  }
  function add(newSkins: Skin[]) {
    if (!newSkins.length) return;
    setSkins([...skins, ...newSkins]);
    if (!base) start(newSkins[0]);
  }
  function newSkin() {
    confirm(
      "Start a new skin and discard unexported changes?",
      () =>
        void task("creating skin…", async () => {
          const blank = skins.find((s) => s.blank);
          if (blank) start(blank);
          else {
            const skin = { ...(await invoke<Skin>("new_skin")), blank: true };
            setSkins([...skins, skin]);
            start(skin);
          }
        }),
      "new skin",
    );
  }
  function addFiles(files?: string[]) {
    void task("adding files…", async () => {
      const paths =
        files ??
        (await open({
          multiple: true,
          directory: false,
          title: "Add skin elements",
          filters: [{ name: "Images and sounds", extensions: mediaExtensions }],
        }));
      if (!paths?.length) return;
      const elements = await invoke<Skin>("import_elements", { paths });
      elements.name = "files " + (elements.id + 1);
      setSkins([...skins, elements]);
      update(patch(plan, elements.items, { source: elements.id }));
      navigate(0);
    });
  }
  async function load(files?: string[], folder = false) {
    if (busy || importing || loading.current || choice || prompt) return;
    if (
      base &&
      files?.length &&
      files.every((path) =>
        mediaExtensions.includes(path.split(".").pop()!.toLowerCase()),
      )
    ) {
      addFiles(files);
      return;
    }
    loading.current = true;
    progress("importing skins…");
    notify("");
    const failures: string[] = [];
    let firstBatch = !skins.length;
    try {
      const selection =
        files ??
        (folder
          ? await open({
              directory: true,
              multiple: false,
              title: "Choose osu! Skins folder",
            })
          : await open({
              multiple: true,
              filters,
              title: "Import osu! skins",
            }));
      if (!selection) return;
      const paths = Array.isArray(selection) ? selection : [selection];
      for (const path of paths) {
        try {
          let found = 0;
          function append(batch: Imported) {
            found += batch.skins.length + (batch.duplicates ?? 0);
            if (batch.skipped.length)
              failures.push("skipped " + batch.skipped.join(", "));
            if (!batch.skins.length) return;
            setSkins((previous) => [...previous, ...batch.skins]);
            if (firstBatch) {
              if (batch.skins[0].origin !== "folder") start(batch.skins[0]);
              firstBatch = false;
            }
            if (
              batch.skins.some((skin) => skin.origin === "folder") &&
              !remembered.has(path)
            ) {
              remembered.add(path);
              try {
                localStorage.setItem(
                  folderKey,
                  JSON.stringify([...remembered]),
                );
              } catch {
                failures.push("could not remember folder");
              }
            }
          }
          const first = await invoke<Imported>("import_skin", { path });
          append(first);
          if (first.children) {
            const children = first.children;
            for (let i = 0; i < children.length;) {
              progress(`importing ${i}/${children.length}`);
              // Show the first usable skin early, then amortize catalog updates.
              const chunk = children.slice(i, i + (firstBatch ? 4 : 24));
              append(
                await invoke<Imported>("import_folders", { paths: chunk }),
              );
              i += chunk.length;
            }
            if (!found) failures.push("no valid skin folders found");
          }
        } catch (e) {
          failures.push(path.split(/[\\/]/).pop() + " · " + String(e));
        }
      }
    } catch (e) {
      failures.push(String(e));
    } finally {
      loading.current = false;
      progress("");
      if (failures.length) notify(failures.join(" / "));
    }
  }
  useEffect(() => {
    const paths = [...remembered];
    if (paths.length) void load(paths);
  }, []);
  const events = useRef({ load, close: () => {} });
  events.current = {
    load,
    close: () => {
      if (busy) return;
      confirm(
        "Close Mixxer and discard unexported changes?",
        () => void win?.destroy(),
        "close window",
      );
    },
  };
  useEffect(() => {
    if (!win) return;
    const listeners = [
      win.onDragDropEvent(({ payload }) => {
        drag(payload.type === "enter" || payload.type === "over");
        if (payload.type === "drop") events.current.load(payload.paths);
      }),
      win.onCloseRequested((e) => {
        e.preventDefault();
        events.current.close();
      }),
    ];
    return () => listeners.forEach((p) => void p.then((f) => f()));
  }, []);
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        busy ||
        prompt ||
        choice ||
        !(e.ctrlKey || e.metaKey) ||
        e.target instanceof HTMLInputElement
      )
        return;
      if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        seek((i) =>
          Math.max(0, Math.min(plans.length - 1, i + (e.shiftKey ? 1 : -1))),
        );
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [plans, busy, prompt, choice]);
  const sections = useMemo(() => {
    if (!base) return [];
    return catalog(
      skins,
      page === 1 ? "hitsounds" : page === 2 ? "colors" : "mix",
    )
      .map((section) => ({
        ...section,
        keys: section.keys.filter(
          (key) => !plan.defaults || !key.startsWith("digit/"),
        ),
      }))
      .filter((section) => section.keys.length);
  }, [skins, base, page, !!plan.defaults]);
  const groups = sections.map((s) => s.name);
  const hitKeys = useMemo(
    () =>
      page === 1
        ? sections
            .flatMap((s) => s.keys)
            .filter((key) => category(key) === "hitsounds")
        : [],
    [page, sections],
  );
  const filteredSections = filterSections(
    sections,
    filter,
    query,
    base?.prefix ?? "default",
  );
  const visible = filteredSections.flatMap((s) => s.keys);
  const openNames =
    expanded ??
    (query.trim() || filter !== "all"
      ? filteredSections.map((s) => s.name)
      : []);
  const allOpen = filteredSections.every((s) => openNames.includes(s.name));
  const active = visible.includes(item)
    ? item
    : (filteredSections.find((s) => openNames.includes(s.name))?.keys[0] ?? "");
  const sample =
    page === 0 &&
    !active &&
    visible.find(
      (k) =>
        !sound(k) &&
        !edits[k]?.removed &&
        hasItem(skins[edits[k]?.source ?? plan.base], k),
    );
  const display = (key: string) =>
    key.startsWith("digit/") ? base.prefix + "-" + key.slice(6) : label(key);
  const targets = selected.length ? selected : active ? [active] : [];
  const current = edits[active] ?? {};
  const source = skins[current.source ?? plan.base];
  const available = !current.removed && source && hasItem(source, active);
  const before =
    base && hasItem(base, active)
      ? base
      : available
        ? source
        : skins.find((s) => hasItem(s, active));
  const set = (change: Edit | null, keys = targets) =>
    update(patch(plan, keys, change));
  const original = initial(before);
  function applySource(skin: Skin, keys: string[]) {
    if (page === 1) {
      player.stop();
      update(mixSource(plan, base, skin, keys));
      notify("");
      return;
    }
    const matching = matches(keys, skin);
    set({ source: skin.id }, matching);
    notify(
      matching.length === keys.length
        ? ""
        : "applied " +
            matching.length +
            " of " +
            keys.length +
            " elements. missing matches were skipped.",
    );
  }
  function unitChoice(key: string): SourceChoice {
    const section = sections.find((s) => s.keys.includes(key))!;
    const keys = unitKeys(section, key);
    const group =
      keys.length === section.keys.length ? section.name : undefined;
    return {
      name: group ?? display(key),
      keys: group ? groupKeys(section, sections) : keys,
      group,
      focus: key,
    };
  }
  function selectionChoice(): SourceChoice {
    if (targets.length === 1) return unitChoice(targets[0]);
    const section = sections.find(
      (s) =>
        s.keys.length === targets.length &&
        s.keys.every((k) => targets.includes(k)),
    );
    return {
      name: section?.name ?? "selection",
      keys: section ? groupKeys(section, sections) : targets,
      group: section?.name,
    };
  }
  async function showSourceMenu(source: Skin, key: string) {
    try {
      const { Menu } = await import("@tauri-apps/api/menu");
      await contextMenu.current?.close();
      const menu = await Menu.new({
        items: [
          {
            text:
              source.origin === "archive"
                ? "Show .osk in folder"
                : "Show in folder",
            action: () =>
              void invoke("reveal_element", { source: source.id, key }).catch(
                (e) => notify(String(e)),
              ),
          },
        ],
      });
      contextMenu.current = menu;
      await menu.popup();
    } catch (e) {
      notify(String(e));
    }
  }
  function renderSongRows(keys: string[]) {
    const all = songSections(
      sections.find((s) => s.name === "song select")!.keys,
    );
    return songSections(keys).map((part) => {
      const scope = all.find((s) => s.name === part.name)!.keys;
      return (
        <div key={part.name} className="song-group">
          <div className="row subcategory">
            <span>{part.name}</span>
            {page === 0 && (
              <SourceButton
                name={part.name}
                summary={sourceSummary(plan, scope, skins)}
                onClick={() =>
                  pickSource({
                    name: part.name,
                    keys: scope,
                    group: part.name === "carousel" ? "song select" : undefined,
                  })
                }
              />
            )}
          </div>
          {part.keys.map(renderRow)}
        </div>
      );
    });
  }
  function renderRow(k: string) {
    const s = skins[edits[k]?.source ?? plan.base],
      has = !edits[k]?.removed && hasItem(s, k);
    const fallback = has ? s : skins.find((sk) => hasItem(sk, k))!;
    return (
      <div
        key={k}
        className={"row " + (active === k ? "active" : "")}
        onContextMenu={(event) => {
          event.preventDefault();
          if (fallback.origin) void showSourceMenu(fallback, k);
        }}
      >
        <input
          type="checkbox"
          aria-label={"select " + display(k)}
          checked={selected.includes(k)}
          onChange={(e) => {
            const next = e.target.checked
              ? [...selected, k]
              : selected.filter((a) => a !== k);
            view(e.target.checked ? k : (next[0] ?? k));
            select(next);
          }}
        />
        {edits[k]?.removed ? (
          <span className="thumb">–</span>
        ) : sound(k) ? (
          player.button(has ? plan : initial(fallback), k, k)
        ) : (
          <Picture
            mix={page === 0}
            item={k}
            plan={has ? plan : initial(fallback)}
            thumb
          />
        )}
        <button
          className="entry"
          title={display(k)}
          onClick={() => {
            view(k);
            if (!selected.includes(k)) select([]);
          }}
        >
          {!!edits[k] && <i />}
          {display(k)}
        </button>
        {page === 0 ? (
          <SourceButton
            name={display(k)}
            summary={has ? s.name : "not in mix"}
            onClick={() => pickSource(unitChoice(k))}
          />
        ) : (
          <select
            value={has ? s.id : ""}
            aria-label={"source for " + display(k)}
            onChange={(e) =>
              e.target.value === ""
                ? set(null, [k])
                : set({ source: Number(e.target.value) }, [k])
            }
          >
            {(!hasItem(base, k) || edits[k]?.removed) && (
              <option value="">not in mix</option>
            )}
            {skins
              .filter((sk) => hasItem(sk, k))
              .map((sk) => (
                <option value={sk.id} key={sk.id}>
                  {sk.name}
                </option>
              ))}
          </select>
        )}
      </div>
    );
  }
  function range(
    field: "speed" | "pitch",
    title: string,
    min: number,
    max: number,
    unit: string,
  ) {
    const v = current[field] ?? (field === "pitch" ? 0 : 100);
    return (
      <Range
        name={title}
        value={v}
        min={min}
        max={max}
        unit={unit}
        change={(value) =>
          set(
            { [field]: value },
            targets.filter(
              (k) => !edits[k]?.removed && (hasItem(base, k) || edits[k]),
            ),
          )
        }
      />
    );
  }
  function exportOriginals() {
    void task("exporting skins…", async () => {
      const path = await open({
        directory: true,
        multiple: false,
        title: "Export original skins",
      });
      if (!path) return;
      const failed = await invoke<string[]>("export_originals", { path });
      const count = folders - failed.length;
      notify(
        `exported ${count} of ${folders} skins` +
          (failed.length ? " · " + failed.join(" / ") : ""),
      );
    });
  }
  function exportMix(folder = false) {
    void task(folder ? "writing folder…" : "writing .osk…", async () => {
      let path = await save({
        title: folder
          ? "Choose a new skin folder name"
          : "Export a new osu! skin",
        defaultPath:
          name.replace(/[\\/:*?"<>|]/g, "_") + (folder ? "" : ".osk"),
        filters: folder ? [] : filters,
      });
      if (!path) return;
      if (!folder && !/\.osk$/i.test(path)) path += ".osk";
      const n = await invoke<number>(folder ? "export_folder" : "export_skin", {
        plan,
        path,
        name,
      });
      record(plan);
      notify("exported " + n + " files to " + path);
    });
  }
  const imports = (
    <div className="bar imports" inert={!!importing}>
      {base ? (
        <button className="box" onClick={() => addFiles()}>
          <Plus />
          add files
        </button>
      ) : (
        !skins.length && (
          <button className="box" onClick={newSkin}>
            <Plus />
            new skin
          </button>
        )
      )}
      <button className="solid" onClick={() => load()}>
        <FilePlus2 />
        import .osk
      </button>
      <button className="box" onClick={() => load(undefined, true)}>
        <FolderOpen />
        open folder
      </button>
    </div>
  );
  return (
    <>
      <Titlebar
        error={notify}
        busy={!!busy || !!importing}
        install={(version) =>
          ask({
            message: dirty
              ? "Discard unexported changes, update and restart Mixxer?"
              : `Update Mixxer to ${version} and restart?`,
            confirm: "update and restart",
            action: () =>
              void task("updating Mixxer…", () =>
                invoke<void>("install_update", { version }),
              ),
          })
        }
      />
      <div className="shell" inert={!!busy || (!!importing && !skins.length)}>
        <aside>
          <nav>
            {pages.map((p, i) => (
              <button
                key={p}
                aria-current={page === i ? "page" : undefined}
                disabled={!base && i > 0}
                onClick={() => navigate(i)}
              >
                <span>{number(i + 1)}</span>
                {p}
                {p === "export" && !!changes && <b>{changes}</b>}
              </button>
            ))}
          </nav>
          <div className="library">
            <div className="bar spread muted">
              {importing ? (
                <span role="status">{importing}</span>
              ) : (
                <>
                  skins <span>{number(skins.length)}</span>
                </>
              )}
            </div>
            {!skins.length ? (
              <p className="muted">no skins loaded</p>
            ) : (
              skins.map((s) => (
                <button
                  key={s.id}
                  title={s.name + " · " + s.count + " files"}
                  aria-pressed={base === s}
                  onClick={() => {
                    if (base !== s)
                      confirm(
                        "Changing the base resets your current mix. Continue?",
                        () => start(s),
                        "change base",
                      );
                  }}
                >
                  <span>{s.blank && s === base ? name || s.name : s.name}</span>
                  {base === s && <small>base</small>}
                </button>
              ))
            )}
          </div>
          <footer>
            {base || remembered.size ? (
              <>
                {base && (
                  <button
                    className="link"
                    disabled={!!importing}
                    onClick={newSkin}
                  >
                    new skin
                  </button>
                )}
                <button
                  className="link"
                  disabled={!!importing}
                  onClick={() =>
                    confirm(
                      "Unload all skins and discard unexported changes?",
                      () =>
                        void task("clearing…", async () => {
                          await invoke("clear");
                          remembered.clear();
                          setSkins([]);
                          start();
                          localStorage.removeItem(folderKey);
                        }),
                      "clear session",
                    )
                  }
                >
                  clear session
                </button>
              </>
            ) : (
              <span>v{version}</span>
            )}
          </footer>
        </aside>
        <main>
          <div className="bar spread heading">
            <h1>
              {pages[page]}
              {base && (
                <span className="crumb">
                  {" "}
                  / {base.blank ? name || base.name : base.name}
                </span>
              )}
            </h1>
            {base && (
              <div className="bar history">
                <button
                  title="undo"
                  aria-label="undo"
                  disabled={!index}
                  onClick={() => seek(index - 1)}
                >
                  <Undo2 />
                </button>
                <button
                  title="redo"
                  aria-label="redo"
                  disabled={index === plans.length - 1}
                  onClick={() => seek(index + 1)}
                >
                  <Redo2 />
                </button>
              </div>
            )}
            {page === 8 && base && (
              <button
                className="box song-toggle"
                onClick={() => setSong(!song)}
              >
                {song ? "gameplay" : "song select"}
              </button>
            )}
            {imports}
          </div>
          {!base ? (
            <Start
              demo={() =>
                void task("generating demos…", async () =>
                  add(await invoke<Skin[]>("demos")),
                )
              }
            >
              {skins.length ? (
                <div className="bar home-actions">
                  <button
                    className="solid"
                    onClick={() =>
                      pickSource({ name: "base skin", group: "base", keys: [] })
                    }
                  >
                    start a mix <ArrowRight />
                  </button>
                  <button
                    className="box"
                    onClick={newSkin}
                    disabled={!!importing}
                  >
                    <Plus />
                    new skin
                  </button>
                </div>
              ) : undefined}
            </Start>
          ) : page === 0 && !sections.length && base.blank ? (
            <section className="blank-skin scroll">
              <label className="setting">
                skin name
                <input
                  type="text"
                  value={name}
                  maxLength={256}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => update({ ...plan, name: e.target.value })}
                />
              </label>
              <label className="setting">
                author
                <input
                  type="text"
                  value={plan.ini.Author ?? ""}
                  maxLength={256}
                  onChange={(e) =>
                    update({
                      ...plan,
                      ini: { ...plan.ini, Author: e.target.value },
                    })
                  }
                />
              </label>
              <div className="bar">
                <button className="box" onClick={() => navigate(6)}>
                  skin.ini <ArrowRight />
                </button>
                <button className="box" onClick={() => navigate(4)}>
                  defaults <ArrowRight />
                </button>
              </div>
            </section>
          ) : page < 3 ? (
            <div className="workspace">
              <section className="list">
                <div className="bar filters">
                  <label className="search">
                    <Search />
                    <input
                      placeholder={
                        page === 1
                          ? "find a category or sound"
                          : "find a category or element"
                      }
                      type="search"
                      value={query}
                      onChange={(e) => {
                        search(e.target.value);
                        expand(undefined);
                        select([]);
                      }}
                    />
                  </label>
                  <select
                    aria-label="category"
                    value={filter}
                    onChange={(e) => {
                      selectGroup(e.target.value);
                      expand(undefined);
                      select([]);
                    }}
                  >
                    <option value="all">all categories</option>
                    {groups.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </div>
                {hitKeys.length > 0 && (
                  <button
                    className="link generated-link"
                    onClick={() =>
                      pickSource({
                        name: "all hitsounds",
                        group: "hitsounds",
                        keys: hitKeys,
                      })
                    }
                  >
                    replace all hitsounds
                  </button>
                )}
                {plan.defaults && page !== 1 && (
                  <button
                    className="link generated-link"
                    onClick={() => navigate(4)}
                  >
                    generated digits →
                  </button>
                )}
                <div className="row captions">
                  <input
                    type="checkbox"
                    aria-label="select filtered elements"
                    checked={
                      !!visible.length && selected.length === visible.length
                    }
                    onChange={(e) => {
                      select(e.target.checked ? visible : []);
                      view(visible[0]);
                    }}
                  />
                  <span className="caption-count">
                    {!!filteredSections.length && (
                      <button
                        className="link"
                        onClick={() =>
                          expand(
                            allOpen ? [] : filteredSections.map((s) => s.name),
                          )
                        }
                      >
                        {allOpen ? "collapse all" : "expand all"}
                      </button>
                    )}
                    {visible.length} {page === 1 ? "sounds" : "elements"}
                  </span>
                  <span>source</span>
                </div>
                <div className="scroll" key={filter + query + page}>
                  {filteredSections.map(({ name, keys }) => {
                    const shown = openNames.includes(name);
                    return (
                      <section
                        aria-label={name}
                        key={name}
                        className="mix-section"
                      >
                        <Category
                          name={name}
                          keys={keys}
                          plan={plan}
                          skins={skins}
                          expanded={shown}
                          selected={selected}
                          onSelect={(next, focus) => {
                            select(next);
                            view(focus);
                          }}
                          onToggle={() => {
                            expand(
                              shown
                                ? openNames.filter((x) => x !== name)
                                : [...openNames, name],
                            );
                            if (!shown && !selected.length) view(keys[0]);
                          }}
                          pickSource={
                            page === 0
                              ? () => {
                                  const full = sections.find(
                                    (s) => s.name === name,
                                  )!;
                                  pickSource({
                                    name,
                                    group: name,
                                    keys: groupKeys(full, sections),
                                  });
                                }
                              : undefined
                          }
                          onSource={(skin) => {
                            const scope =
                              page === 1
                                ? sections.find((s) => s.name === name)!.keys
                                : keys;
                            if (skin) applySource(skin, scope);
                            else set(null, scope);
                            if (!selected.length) view(keys[0]);
                          }}
                        />
                        {shown &&
                          (name === "song select"
                            ? renderSongRows(keys)
                            : keys.map(renderRow))}
                      </section>
                    );
                  })}
                  {!visible.length && (
                    <p className="note">no matching elements</p>
                  )}
                </div>
              </section>
              <section className="inspector" key={page}>
                {active ? (
                  <>
                    <div className="bar spread">
                      <h2 title={display(active)}>{display(active)}</h2>
                      <button
                        title="reset selection"
                        aria-label="reset selection"
                        onClick={() => {
                          if (page !== 0) return set(null);
                          const { keys, group } = selectionChoice();
                          update(mixSource(plan, base, null, keys, group));
                        }}
                      >
                        <RotateCcw />
                      </button>
                    </div>
                    {current.removed ? (
                      <div className="compare">
                        {sound(active) ? (
                          player.button(
                            original,
                            active,
                            "original/" + active,
                            "original",
                          )
                        ) : (
                          <div>
                            <Picture
                              mix={page === 0}
                              item={active}
                              plan={original}
                            />
                            <span>before</span>
                          </div>
                        )}
                        <span className="muted">not in mix</span>
                      </div>
                    ) : sound(active) ? (
                      <div className="compare">
                        {player.button(
                          original,
                          active,
                          "original/" + active,
                          "original",
                        )}
                        {player.button(
                          available ? plan : original,
                          active,
                          "edited/" + active,
                          "edited",
                        )}
                      </div>
                    ) : (
                      <div className="compare">
                        {[original, available ? plan : original].map((p, i) => (
                          <div key={i}>
                            <Picture mix={page === 0} item={active} plan={p} />
                            <span>{i ? "after" : "before"}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="bar spread">
                      <span>{targets.length} selected</span>
                      {!!selected.length && (
                        <button className="link" onClick={() => select([])}>
                          deselect
                        </button>
                      )}
                    </div>
                    {page === 0 ? (
                      <button
                        className="box wide"
                        aria-label="apply source to selection"
                        onClick={() => pickSource(selectionChoice())}
                      >
                        choose source
                      </button>
                    ) : (
                      <select
                        className="wide"
                        aria-label="apply source to selection"
                        value=""
                        onChange={(e) =>
                          applySource(skins[Number(e.target.value)], targets)
                        }
                      >
                        <option value="" disabled>
                          use elements from…
                        </option>
                        {skins.map((s) => (
                          <option value={s.id} key={s.id}>
                            {s.name} (
                            {targets.filter((k) => hasItem(s, k)).length})
                          </option>
                        ))}
                      </select>
                    )}
                    {page !== 0 && (
                      <fieldset disabled={!available}>
                        {page === 1 ? (
                          <>
                            {range("pitch", "pitch", -12, 12, " st")}
                            {range("speed", "speed", 50, 200, "%")}
                          </>
                        ) : (
                          <HueShift
                            key={source.id + "/" + active}
                            item={active}
                            source={source.id}
                            edit={current}
                            change={(edit) =>
                              set(
                                edit,
                                targets.filter(
                                  (k) =>
                                    !edits[k]?.removed &&
                                    (hasItem(base, k) || edits[k]),
                                ),
                              )
                            }
                          />
                        )}
                      </fieldset>
                    )}
                  </>
                ) : sample ? (
                  <>
                    <h2>{display(sample)}</h2>
                    <div className="mix-sample">
                      <Picture mix item={sample} plan={plan} />
                    </div>
                    <button
                      className="box wide"
                      onClick={() =>
                        pickSource({ ...unitChoice(sample), full: true })
                      }
                    >
                      full view
                    </button>
                  </>
                ) : (
                  <p className="muted">no selection</p>
                )}
              </section>
            </div>
          ) : page === 3 ? (
            <div className="scroll">
              <Circles
                plan={plan}
                baseColor={plan.ini.Combo1 || base.combo}
                update={update}
              />
            </div>
          ) : page === 4 ? (
            <Generator plan={plan} update={update} />
          ) : page === 5 ? (
            <Cleanup plan={plan} update={update} />
          ) : page === 6 ? (
            <Config base={base} plan={plan} update={update} />
          ) : page === 7 ? (
            <Extras plan={plan} update={update} />
          ) : page === 8 ? (
            song ? (
              <div className="song-stage">
                <SongSelect plan={plan} />
              </div>
            ) : (
              <Viewer
                base={base}
                plan={plan}
                session={previewSession.current}
              />
            )
          ) : (
            <section className="scroll review">
              <div className="bar">
                <label>
                  skin name
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => update({ ...plan, name: e.target.value })}
                  />
                </label>
                <button
                  className="box"
                  disabled={!!importing || !name.trim()}
                  onClick={() => exportMix(true)}
                >
                  <FolderOpen />
                  save folder
                </button>
                <button
                  className="solid"
                  onClick={() => exportMix()}
                  disabled={!!importing || !name.trim()}
                >
                  <Download />
                  export .osk
                </button>
              </div>
              {folders > 0 && (
                <div className="bar spread originals">
                  <span>original folders · {folders}</span>
                  <button
                    className="box"
                    disabled={!!importing}
                    onClick={exportOriginals}
                  >
                    <Download />
                    export all .osk
                  </button>
                </div>
              )}
              <div className="line">
                <span>base</span>
                <span>{base.name}</span>
                <span>{base.count} files</span>
              </div>
              <div className="line">
                <span>hitcircles</span>
                <span>{plan.recipe.mode}</span>
                <span>
                  {plan.recipe.mode !== "original" &&
                    plan.recipe.combo +
                      " · " +
                      (plan.recipe.dots ? "dots" : "numbers")}
                </span>
              </div>
              {plan.defaults && (
                <div className="line">
                  <span>defaults</span>
                  <span>{plan.defaults.fontName}</span>
                  <span>
                    {plan.defaults.size}px · {plan.defaults.gap}px spacing
                  </span>
                </div>
              )}
              {Object.entries(plan.ini).map(([key, value]) => (
                <div className="line" key={key}>
                  <span>skin.ini</span>
                  <span>{key}</span>
                  <span>{value || "default"}</span>
                </div>
              ))}
              {plan.extras.sd !== "off" && (
                <div className="line">
                  <span>extras</span>
                  <span>@2x → sd</span>
                  <span>
                    {plan.extras.sd === "missing"
                      ? "missing only"
                      : "replace sd"}
                  </span>
                </div>
              )}
              {plan.extras.hitCut !== "off" && (
                <div className="line">
                  <span>extras</span>
                  <span>cut x50 / x100 animation</span>
                  <span>after frame {plan.extras.hitCut}</span>
                </div>
              )}
              {plan.extras.optimize && (
                <div className="line">
                  <span>extras</span>
                  <span>optimize png</span>
                  <span>lossless</span>
                </div>
              )}
              {plan.excluded.length > 0 && (
                <details>
                  <summary>{plan.excluded.length} files excluded</summary>
                  {plan.excluded.map((path) => (
                    <p key={path}>{path}</p>
                  ))}
                </details>
              )}
              {Object.entries(edits)
                .filter(([key]) => !plan.defaults || !key.startsWith("digit/"))
                .map(([key, e]) => (
                  <div className="line" key={key}>
                    <span>{display(key)}</span>
                    <span>
                      {e.removed
                        ? "not in mix"
                        : skins[e.source ?? plan.base].name}
                    </span>
                    <span>
                      {e.removed ? "omitted" : describe(e) || "replaced"}
                    </span>
                  </div>
                ))}
              <p className="note">{changes} changes</p>
            </section>
          )}
        </main>
      </div>
      {drop && (
        <div className="veil">
          {base ? "drop skins or files" : "drop .osk files or folders"}
        </div>
      )}
      {(busy || (importing && !skins.length)) && (
        <div className="veil" role="status">
          {busy || importing}
        </div>
      )}
      {message && (
        <div role="status" className="toast">
          {message.startsWith("exported") && <Check />}
          <span>{message}</span>
          <button aria-label="dismiss" onClick={() => notify("")}>
            <X />
          </button>
        </div>
      )}
      {choice && (
        <SourcePicker
          choice={choice}
          skins={skins}
          plan={plan}
          close={() => pickSource(undefined)}
          choose={(skin) => {
            player.stop();
            if (choice.group === "base") {
              pickSource(undefined);
              if (skin) start(skin);
              return;
            }
            const { keys, group, focus } = choice;
            update(mixSource(plan, base, skin, keys, group));
            const shown = skin ?? base;
            const first =
              focus && hasItem(shown, focus)
                ? focus
                : keys.find((k) => hasItem(shown, k));
            if (first) view(first);
            pickSource(undefined);
          }}
        />
      )}
      {prompt && <Confirm p={prompt} close={() => ask(undefined)} />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
