import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  MapPin,
  ChevronDown,
  ClipboardList,
  Map as MapIcon,
  Backpack,
  Search,
  X,
  Plus,
  Crosshair,
  KeyRound,
  Package,
  Flag,
  HelpCircle,
  ImagePlus,
  LoaderCircle,
  FileText,
  Route,
  ArrowUpRight,
  SquareCheckBig,
  Gem,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import { Locations } from "./Locations";
import { Weapons } from "./Weapons";
import { Loot } from "./Loot";
import { clean, match, prep } from "./prep";
const icons = {
  shoot: Crosshair,
  mark: Flag,
  extract: Route,
  findQuestItem: Package,
  visit: MapPin,
  plantItem: Package,
  findItem: Search,
};
const priority = (name) => {
  const n = starters.indexOf(name);
  return n < 0 ? Infinity : n;
};
const starters = [
  "Shooting Cans",
  "First in Line",
  "Burning Rubber",
  "Saving the Mole",
  "Background Check",
  "The Extortionist",
  "Setup",
];
function Header({ mode, switchMode, page, setPage }) {
  const dialog = useRef();
  useEffect(() => {
    document.title = page;
  }, [page]);
  return (
    <header>
      <div className="wrap bar">
        <div className="brand">
          <img width="33" src="/logo.svg" alt="" />
          Raidkit
        </div>
        <nav className="tabs">
          <button
            aria-pressed={page === "Raid prep"}
            onClick={() => setPage("Raid prep")}
          >
            <Backpack size={17} /> Raid prep
          </button>
          <button
            aria-pressed={page === "Loot helper"}
            onClick={() => setPage("Loot helper")}
          >
            <Gem size={17} /> Loot helper
          </button>
          <button
            aria-pressed={page === "Weapon builds"}
            onClick={() => setPage("Weapon builds")}
          >
            <Crosshair size={17} /> Weapon builds
          </button>
        </nav>
        <div className="switch">
          {["regular", "pve"].map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => switchMode(m)}
            >
              {m === "regular" ? "PvP" : "PvE"}
            </button>
          ))}
        </div>
        <button
          className="help"
          aria-label="How to use Raidkit"
          onClick={() => dialog.current.showModal()}
        >
          <HelpCircle size={20} />
        </button>
        <dialog ref={dialog}>
          <button
            className="close"
            aria-label="Close"
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
          <h2>Raid prep</h2>
          <p>
            Filter the in-game task list by map. Paste one or more screenshots
            with English task names, then review the matches. Crop to the task
            names for best results.
          </p>
          <p>
            Search to add missed tasks. Select a map to focus the checklist.
            Check off completed objectives to remove their gear from the plan.
          </p>
          <p>
            Screenshots are processed locally. This browser saves your
            selections and checks separately for each mode. Start a fresh plan
            with Clear.
          </p>
          <h2>Weapon builds</h2>
          <p>
            Compare the lowest recoil builds for carbines, assault rifles,
            marksman rifles and SMGs. The search checks required slots, stocks
            where available, part conflicts and magazine compatibility. Sights
            and magazines are excluded from the parts list.
          </p>
          <p>
            Recoil estimates apply the sum of attachment modifiers to the base
            stats. Ammunition and character skills can change the result in
            raid.
          </p>
          <h2>Loot helper</h2>
          <p>
            Choose a category to rank items by flea price divided by width ×
            height. Prices are per item before fees. Min offers filters by
            listings at the last scan. The market feed omits completed sales
            volume.
          </p>
          <p>
            Task and market data come from{" "}
            <a href="https://tarkov.dev/api/" target="_blank">
              Tarkov.dev
            </a>
            . Some objectives lack gear or locations. Check the linked guides
            for details.
          </p>
        </dialog>
      </div>
    </header>
  );
}
function Importer({ tasks, add, collapse, selected }) {
  const input = useRef(),
    busy = useRef(false);
  const [drag, setDrag] = useState(false),
    [status, setStatus] = useState(""),
    [review, setReview] = useState(null);
  useEffect(() => {
    if (!selected) setReview(null);
  }, [selected]);
  async function read(files) {
    setDrag(false);
    if (busy.current) return;
    busy.current = true;
    try {
      setStatus("Reading screenshot…");
      let raw = "";
      for (const file of files) {
        if (file.type.startsWith("image/")) {
          const { scan } = await import("./ocr");
          raw +=
            "\n" +
            (await scan(file, (p) =>
              setStatus("Reading screenshot · " + p + "%"),
            ));
        } else if (file.type === "text/plain")
          raw += "\n" + (await file.text());
      }
      const hits = match(raw, tasks);
      const ids = hits.filter((h) => h.score === 1).map((h) => h.task.id);
      if (ids.length) {
        add(ids);
        collapse(true);
      }
      setReview({ hits, raw: raw.trim() });
      setStatus("");
    } catch (e) {
      console.error(e);
      setStatus("Could not read the image. Try a PNG or search below.");
    } finally {
      busy.current = false;
    }
  }
  useEffect(() => {
    function paste(e) {
      if (e.clipboardData.files.length) {
        e.preventDefault();
        read([...e.clipboardData.files]);
      } else if (
        e.target.tagName !== "INPUT" &&
        e.clipboardData.getData("text")
      )
        read([
          new Blob([e.clipboardData.getData("text")], { type: "text/plain" }),
        ]);
    }
    function over(e) {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setDrag(true);
    }
    function leave(e) {
      if (!e.relatedTarget) setDrag(false);
    }
    function drop(e) {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      read([...e.dataTransfer.files]);
    }
    const listeners = { paste, dragover: over, dragleave: leave, drop };
    for (const [event, fn] of Object.entries(listeners))
      window.addEventListener(event, fn);
    return () => {
      for (const [event, fn] of Object.entries(listeners))
        window.removeEventListener(event, fn);
    };
  });

  return (
    <>
      <input
        type="file"
        hidden
        multiple
        accept="image/*"
        ref={input}
        onChange={(e) => {
          if (e.target.files.length) read([...e.target.files]);
          e.target.value = "";
        }}
      />
      <button
        className="import"
        aria-label="Import screenshot"
        title="Choose an image, paste with Ctrl+V or drop a screenshot anywhere"
        onClick={() => input.current.click()}
      >
        <ImagePlus size={17} />
        <span>
          Import<span className="long"> screenshot</span>
        </span>
        <kbd>{navigator.platform.includes("Mac") ? "⌘" : "Ctrl + "}V</kbd>
      </button>
      {drag && <div className="dragTarget">Drop task screenshot</div>}
      {status && (
        <div role="status" className="notice">
          {busy.current && <LoaderCircle className="spin" />}
          {status}
        </div>
      )}
      {review && !status && (
        <div className="notice result">
          <div>
            <b>
              {review.hits.length
                ? review.hits.filter((h) => h.score === 1).length +
                  " exact matches"
                : "No matching tasks"}
            </b>
            {!review.hits.length &&
              " · Crop to English task names or use search."}
            {review.hits
              .filter((h) => h.score < 1)
              .map((h) => (
                <div key={h.task.id}>
                  Possible match for “{h.raw}”{" "}
                  <button
                    className="link"
                    onClick={() => {
                      add([h.task.id]);
                      setReview({
                        ...review,
                        hits: review.hits.filter((v) => v !== h),
                      });
                    }}
                  >
                    + {h.task.name} · {h.task.trader}
                  </button>
                </div>
              ))}
            {review.raw && (
              <details>
                <summary>Recognized text</summary>
                <pre>{review.raw}</pre>
              </details>
            )}
          </div>
          <button aria-label="Dismiss" onClick={() => setReview(null)}>
            <X />
          </button>
        </div>
      )}
    </>
  );
}
function TaskList({
  tasks,
  selected,
  add,
  remove,
  map,
  locations,
  clear,
  compact,
  collapse,
}) {
  const [q, search] = useState("");
  const scroll = useRef();
  useEffect(() => {
    scroll.current.scrollTop = 0;
  }, [selected.length, map, q]);
  const query = clean(q);
  const list = tasks.filter(
    (t) =>
      !selected.includes(t) &&
      (!map || t.maps.includes(map) || !t.maps.length) &&
      clean(t.name + " " + t.trader).includes(query),
  );
  function row(t, active) {
    const Icon = t.keys?.length
      ? KeyRound
      : icons[t.objectives[0]?.type] || FileText;
    return (
      <button
        className={"row " + (active ? "selected" : "")}
        key={t.id}
        onClick={() => (active ? remove(t.id) : add([t.id]))}
      >
        <span className={"symbol " + Icon.displayName}>
          <Icon size={18} />
        </span>
        <span className="title">
          {t.name}
          <small>
            {t.trader} <i>·</i>{" "}
            {t.maps.length === 0
              ? "Any location"
              : t.maps.length > 1
                ? t.maps.length + " maps"
                : locations[t.maps[0]].name}
          </small>
        </span>
        {active ? <X size={16} /> : <Plus size={17} />}
      </button>
    );
  }
  return (
    <section
      className={"tasks" + (compact && selected.length ? " compact" : "")}
    >
      <div className="heading">
        <ClipboardList />
        <h2>Tasks</h2>
        <span className="badge">{selected.length}</span>
        {selected.length > 0 && (
          <button
            className="manage"
            aria-expanded={!compact}
            onClick={() => collapse(!compact)}
          >
            {compact ? "Edit tasks" : "Collapse"} <ChevronDown size={15} />
          </button>
        )}
        {!!selected.length && (
          <button className="clear" onClick={clear}>
            Clear
          </button>
        )}
      </div>
      <div className="search">
        <Search size={17} />
        <input
          aria-label="Search tasks"
          placeholder="Search tasks or traders…"
          value={q}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && list.length) add([list[0].id]);
          }}
        />
        {q && (
          <button aria-label="Clear search" onClick={() => search("")}>
            <X size={15} />
          </button>
        )}
      </div>
      <div className="scroll" ref={scroll}>
        {selected.map((t) => row(t, true))}
        <div className="caption">
          {query
            ? "Results"
            : map
              ? locations[map].name + " tasks"
              : "Available tasks"}{" "}
          <span>{list.length}</span>
        </div>
        {list.map((t) => row(t, false))}
        {!list.length && <p>No matches. Try another name or map.</p>}
      </div>
    </section>
  );
}
function Empty() {
  return (
    <div className="empty">
      <div className="pack">
        <Backpack size={51} strokeWidth={1.3} />
      </div>
      <h3>No tasks selected</h3>
      <p>
        Paste a screenshot or select tasks to see
        <br />
        your gear, keys and quest items.
      </p>
    </div>
  );
}
function Line({ line, checks, toggle }) {
  const [open, expand] = useState(false);
  const choices = line.choices;
  const simple =
    line.group === "Keys" && line.label === "Access" && !line.optional;
  const condition = line.group === "Kill conditions";
  return (
    <div className={"checkrow item" + (simple ? " simple" : "")}>
      <input
        type="checkbox"
        aria-label={line.label + " " + choices[0]}
        checked={checks.includes(line.key)}
        onChange={() => toggle(line.key)}
      />
      <div>
        {!simple && (
          <small>
            {line.label} {line.optional ? " · Optional" : ""}
          </small>
        )}
        <div>
          {line.count > 1 && <b>{line.count} × </b>}
          {choices.slice(0, open ? undefined : 2).map((c, i) => (
            <React.Fragment key={i}>
              {i > 0 && <em> or </em>}
              {c}
            </React.Fragment>
          ))}
          {choices.length > 2 && (
            <button className="link" onClick={() => expand(!open)}>
              {open
                ? "Show less"
                : "+" + (choices.length - 2) + " alternatives"}
            </button>
          )}
        </div>
      </div>
      {!condition && (
        <small className="source">{[...line.sources].join(" · ")}</small>
      )}
    </div>
  );
}
function makeList(selected, map, catalog, checks) {
  const rows = prep(
    selected.map((t) => ({
      ...t,
      objectives: t.objectives.filter((o) => !checks.includes(o.id)),
    })),
    map,
    catalog,
  );
  return rows;
}
function Checklist({ rows, checks, toggle }) {
  return (
    <div className="details">
      {!rows.length && (
        <p>
          No specific items listed for these objectives. Check the objective
          conditions before deploying.
        </p>
      )}
      {[
        "Keys",
        "Gear",
        "Bring",
        "Kill conditions",
        "Find in raid",
        "After pickup",
        "Hand over",
      ].map((group) => {
        const entries = rows.filter((r) => r.group === group);
        if (!entries.length) return null;
        return (
          <React.Fragment key={group}>
            <div className="caption">
              {group}{" "}
              <span>
                {entries.filter((r) => checks.includes(r.key)).length} /{" "}
                {entries.length}
              </span>
            </div>
            {entries.map((r) => (
              <Line key={r.key} line={r} checks={checks} toggle={toggle} />
            ))}
          </React.Fragment>
        );
      })}
    </div>
  );
}
function Objectives({ selected, checks, toggle, map, locations }) {
  return (
    <div className="details">
      {selected.map((t) => (
        <article key={t.id}>
          <h3>
            {t.name}{" "}
            <a
              href={t.wiki || "https://tarkov.dev/task/" + t.id}
              target="_blank"
              title="Task guide"
            >
              <ArrowUpRight size={16} />
            </a>
          </h3>
          {t.objectives.map((o) => (
            <label className="checkrow" key={o.id}>
              <input
                type="checkbox"
                checked={checks.includes(o.id)}
                onChange={() => toggle(o.id)}
              />
              <span>
                {o.text} {o.count > 1 && <b>×{o.count}</b>}
                <small>
                  {[
                    o.optional && "Optional",
                    o.fir && "Found in raid",
                    ...o.maps.map((m) => locations[m].name),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
            </label>
          ))}
        </article>
      ))}
    </div>
  );
}
function Plan({ mode, data }) {
  const { tasks, catalog, locations } = data;
  const key = "raidkit-" + mode;
  const [state, save] = useState(
    () =>
      JSON.parse(localStorage.getItem(key) || "null") || {
        ids: [],
        checks: [],
        map: "",
      },
  );
  const { ids, checks, map } = state;
  const [compact, collapse] = useState(ids.length > 0);
  const [tab, change] = useState(ids.length ? 0 : 2);
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(state));
  }, [state]);
  const selected = ids
    .map((id) => tasks.find((t) => t.id === id))
    .filter(Boolean);
  function add(newIds) {
    if (!newIds.length) return;
    if (!selected.length) change(0);
    save((old) => ({ ...old, ids: [...new Set([...old.ids, ...newIds])] }));
  }
  function remove(id) {
    if (selected.length === 1) {
      change(2);
      collapse(false);
    }
    const remaining = selected.filter((t) => t.id !== id);
    const keep = new Set([
      ...remaining.flatMap((t) => t.objectives.map((o) => o.id)),
      ...prep(remaining, map, catalog).map((l) => l.key),
    ]);
    save({
      ...state,
      ids: remaining.map((t) => t.id),
      checks: checks.filter((k) => keep.has(k)),
    });
  }
  function toggle(k) {
    save({
      ...state,
      checks: checks.includes(k)
        ? checks.filter((i) => i !== k)
        : [...checks, k],
    });
  }
  const off = selected.filter(
    (t) => map && t.maps.length && !t.maps.includes(map),
  );
  const visible = selected.filter((t) => !off.includes(t));
  const rows = makeList(visible, map, catalog, checks);
  const objectives = selected.flatMap((t) => t.objectives);
  const mapViews = useRef(new Map());
  const props = { selected, locations, checks, map, toggle };
  const progress = [rows.map((r) => r.key), objectives.map((o) => o.id)];
  const Screen = [Checklist, Objectives, Locations][tab];
  return (
    <main className="wrap">
      <div className="toolbar">
        <h1>Raid prep</h1>
        <label className="map">
          <MapPin size={17} />
          <select
            aria-label="Raid map"
            value={map}
            onChange={(e) => save({ ...state, map: e.target.value })}
          >
            <option value="">All maps</option>
            {Object.keys(locations)
              .sort()
              .map((k) => (
                <option key={k} value={k}>
                  {locations[k].name}
                </option>
              ))}
          </select>
          <ChevronDown size={16} />
        </label>
        <Importer
          tasks={tasks}
          add={add}
          collapse={collapse}
          selected={selected.length}
        />
      </div>
      <div className="columns">
        <TaskList
          compact={compact}
          collapse={collapse}
          {...props}
          tasks={[...tasks].sort((a, b) => priority(a.name) - priority(b.name))}
          add={add}
          remove={remove}
          clear={() => {
            collapse(false);
            save({ ids: [], checks: [], map });
            change(2);
          }}
        />
        <section className="plan">
          <div className="tabs">
            {[Backpack, SquareCheckBig, MapIcon].map((Icon, i) => (
              <button
                key={i}
                aria-pressed={tab === i}
                onClick={() => change(i)}
              >
                <Icon size={17} />
                {["Prep list", "Objectives", "Locations"][i]}
                {progress[i]?.length > 0 && (
                  <span className="total">
                    {progress[i].filter((k) => checks.includes(k)).length}/
                    {progress[i].length}
                  </span>
                )}
              </button>
            ))}
          </div>
          {selected.length || tab === 2 ? (
            <div key={tab} className="scroll">
              {off.length > 0 && (
                <p className="warn">
                  Outside {locations[map].name} ·{" "}
                  {off.map((t) => t.name).join(", ")}{" "}
                  <button
                    className="link"
                    onClick={() => save({ ...state, map: "" })}
                  >
                    Show all maps
                  </button>
                </p>
              )}
              <Screen
                mapViews={mapViews}
                {...props}
                rows={rows}
                selected={tab === 1 ? selected : visible}
              />
            </div>
          ) : (
            <Empty />
          )}
        </section>
      </div>
      <footer>
        <a href="https://tarkov.dev/api/" target="_blank">
          Data by Tarkov.dev <ArrowUpRight size={13} />
        </a>
        <span>
          {tasks.length} tasks ·{" "}
          {new Date(data.updated).toLocaleDateString("en", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </span>
      </footer>
    </main>
  );
}
function App() {
  const [page, setPage] = useState("Raid prep");
  const [mode, switchMode] = useState(localStorage.mode || "regular");
  const [db, store] = useState({});
  useEffect(() => {
    localStorage.mode = mode;
    fetch("/" + mode + ".json")
      .then((r) => r.json())
      .then((data) => store((prev) => ({ ...prev, [mode]: data })))
      .catch(() => store((prev) => ({ ...prev, [mode]: false })));
  }, [mode]);
  return (
    <>
      <Header {...{ mode, switchMode, page, setPage }} />
      {page === "Weapon builds" ? (
        <Weapons mode={mode} />
      ) : page === "Loot helper" ? (
        <Loot mode={mode} />
      ) : db[mode] ? (
        <Plan key={mode} mode={mode} data={db[mode]} />
      ) : (
        <p>
          {db[mode] === false
            ? "Task data unavailable. Reload to retry."
            : "Loading tasks…"}
        </p>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
