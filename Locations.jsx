import { floorAt, loadGuide } from "./floors";
import React, { useLayoutEffect, useState, useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  LocateFixed,
  LogOut,
} from "lucide-react";
import "./locations.css";

// The published bounds are world-space corners. Leaflet Simple uses northing first.
function project(chart, x, z) {
  if (chart.rotation === 90) return [x, -z];
  return [-z, -x];
}
function pointIn(chart, x, z) {
  const [[a, b], [c, d]] = chart.bounds;
  return (
    x >= Math.min(a, c) &&
    x <= Math.max(a, c) &&
    z >= Math.min(b, d) &&
    z <= Math.max(b, d)
  );
}
function titleNode(value) {
  const el = document.createElement("span");
  el.textContent = value;
  return el;
}
function Chart({
  chart,
  points,
  exits,
  focus,
  select,
  showExits,
  guide,
  level,
  jump,
  view,
}) {
  const element = useRef();
  const instance = useRef();
  const overlay = useRef();
  const [failed, fail] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [[a, b], [c, d]] = chart.bounds;
  const bounds = L.latLngBounds(project(chart, a, b), project(chart, c, d));
  function reset() {
    instance.current?.fitBounds(bounds, { padding: [12, 12], animate: false });
  }

  useLayoutEffect(() => {
    const map = L.map(element.current, {
      crs: L.CRS.Simple,
      minZoom: -6,
      maxZoom: 5,
      zoomSnap: 0.1,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 110,
      wheelDebounceTime: 30,
      zoomAnimation: false,
      attributionControl: false,
      maxBounds: bounds.pad(0.35),
      maxBoundsViscosity: 0.85,
      zoomControl: false,
      trackResize: false,
    });
    instance.current = map;
    L.control.zoom().addTo(map);
    function save() {
      const offset = map.getZoom() - map.getMinZoom();
      view.center = map.getCenter();
      view.offset = offset;
      setZoom(offset);
    }
    // A resize changes the fitted scale. Preserve the position and zoom relative to it.
    function resize() {
      if (!element.current?.clientWidth || !element.current.clientHeight)
        return;
      const { center, offset } = view;
      map.invalidateSize({ animate: false });
      // Leaflet clamps getBoundsZoom to the previous minZoom, even after shrinking.
      map.setMinZoom(-6);
      const min = map.getBoundsZoom(bounds, false, [24, 24]);
      map.setMinZoom(min);
      if (center && offset > 0.05)
        map.setView(center, Math.min(5, min + offset), { animate: false });
      else reset();
      save();
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element.current);
    map.on("moveend", save);
    return () => {
      observer.disconnect();
      map.off("moveend", save);
      map.remove();
      instance.current = null;
      overlay.current = null;
    };
  }, [chart, view]);

  useEffect(() => {
    if (!guide) return;
    const url = guide.image
      ? URL.createObjectURL(guide.image(level))
      : chart.url;
    fail(false);
    if (!overlay.current) {
      overlay.current = L.imageOverlay(url, bounds, {
        alt: "Community map by " + chart.author,
      })
        .on("error", () => fail(true))
        .addTo(instance.current);
    } else overlay.current.setUrl(url);
    return () => {
      if (guide.image) URL.revokeObjectURL(url);
    };
  }, [guide, level, chart]);

  useEffect(() => {
    const map = instance.current;
    if (!jump || jump.chart !== chart) return;
    map.setView(
      project(chart, jump.x, jump.z),
      Math.min(5, Math.max(map.getZoom(), map.getMinZoom() + 1.8)),
      { animate: false },
    );
  }, [jump, chart]);
  function marker(x, z, text, cls, label, onclick) {
    if (!guide || zoom === null || !pointIn(chart, x, z)) return null;
    return (
      <Pin
        key={cls + label + text + x + "," + z}
        map={instance}
        pos={project(chart, x, z)}
        text={text}
        cls={cls}
        label={label}
        onclick={onclick}
      />
    );
  }
  return (
    <div className="canvas">
      <div className="basemap" ref={element} />
      {!guide && <div className="loadingGuide">Loading map…</div>}
      {failed && (
        <p className="mapError">
          Map image unavailable. Open Tarkov.dev above.
        </p>
      )}
      <button
        className="fit"
        aria-label="Fit map"
        title="Fit map"
        onClick={() => {
          select(null);
          reset();
        }}
      >
        <LocateFixed size={17} />
      </button>
      {zoom !== null &&
        chart.landmarks
          .filter(([, x, z, low, high]) => {
            if (low == null || high == null || high - low > 1000) return true;
            return (
              (floorAt(guide?.floors || [], x, z, (low + high) / 2)?.id ||
                chart.base) === level
            );
          })
          .slice(0, Math.max(5, Math.round(6 * 2 ** zoom)))
          .map(([label, x, z]) => marker(x, z, label, "landmark", label))}
      {showExits &&
        exits.map(([label, x, z, y]) =>
          (floorAt(guide?.floors || [], x, z, y)?.id || chart.base) !== level
            ? null
            : marker(x, z, label, "exit", "↗", () =>
                select({ x, z, text: label, id: "exit" + label }),
              ),
        )}
      {points.map((p, i) =>
        p.floor.id !== level
          ? null
          : marker(
              p.x,
              p.z,
              p.o.text,
              "quest" + (focus?.id === p.id ? " focused" : ""),
              String(i + 1),
              () => select(p),
            ),
      )}
    </div>
  );
}
function Pin({ map, pos, text, cls, label, onclick }) {
  const handler = useRef();
  handler.current = onclick;
  useEffect(() => {
    const layer = L.marker(pos, {
      autoPanOnFocus: false,
      title: text,
      alt: text,
      interactive: !!onclick,
      keyboard: !!onclick,
      zIndexOffset: cls.includes("focused")
        ? 3000
        : cls.includes("quest")
          ? 1500
          : 0,
      icon: L.divIcon({
        className: "raidPin " + cls,
        html: titleNode(label),
        iconSize:
          cls === "landmark" ? [0, 0] : cls === "exit" ? [18, 18] : [26, 26],
      }),
    });
    if (onclick)
      layer
        .on("click", () => handler.current())
        .bindTooltip(titleNode(text), { direction: "top", offset: [0, -14] });
    layer.addTo(map.current);
    if (onclick) layer.getElement().setAttribute("aria-label", text);
    return () => layer.remove();
  }, [cls, text, label, pos[0], pos[1]]);
  return null;
}
export function Locations({ selected, locations, map, checks, mapViews }) {
  const [choice, choose] = useState(mapViews.current.choice || ""),
    [focus, select] = useState(null),
    [full, expand] = useState(false),
    [showExits, show] = useState(true);
  useEffect(() => {
    if (!full) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = (e) => {
      if (e.key === "Escape") expand(false);
    };
    window.addEventListener("keydown", close);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener("keydown", close);
    };
  }, [full]);
  const preferred = new Set(selected.flatMap((t) => t.maps));
  const maps = Object.keys(locations).sort(
    (a, b) =>
      Number(preferred.has(b)) - Number(preferred.has(a)) ||
      locations[a].name.localeCompare(locations[b].name),
  );
  const current = map || choice || maps[0];
  const { chart, exits, path, name } = locations[current];
  const [guide, setGuide] = useState(null);
  const [jump, move] = useState(null);
  const geography = useRef(null);
  const [levels, setLevels] = useState(() => mapViews.current.levels || {});
  const view = React.useMemo(() => {
    if (!mapViews.current.has(current)) mapViews.current.set(current, {});
    return mapViews.current.get(current);
  }, [mapViews, current]);
  useEffect(() => {
    if (!chart) return;
    const abort = new AbortController();
    if (!chart.floors?.length) setGuide({ chart, floors: [] });
    else
      loadGuide(chart, abort.signal)
        .then((data) => {
          if (!abort.signal.aborted) setGuide(data);
        })
        .catch(() => {
          if (!abort.signal.aborted)
            setGuide({ chart, floors: [], error: true });
        });
    return () => abort.abort();
  }, [chart]);
  const loaded = guide?.chart === chart ? guide : null;
  const floors = loaded?.floors || [];
  const base = {
    name: current === "interchange" ? "Garage" : "Ground",
    id: chart?.base,
  };
  const level = floors.find((f) => f.id === levels[current])?.id || base.id;
  function switchLevel(id) {
    const next = { ...levels, [current]: id };
    mapViews.current.levels = next;
    setLevels(next);
    select(null);
  }
  const points = [],
    unmarked = [];
  for (const t of selected)
    for (const o of t.objectives) {
      if (checks.includes(o.id) || (o.maps.length && !o.maps.includes(current)))
        continue;
      const start = points.length;
      for (const [m, x, z, y] of o.points) {
        if (m !== current || !chart || !pointIn(chart, x, z)) continue;
        const floor = floorAt(floors, x, z, y) || base;
        if (
          points.some(
            (p) =>
              p.o === o &&
              p.floor.id === floor.id &&
              Math.hypot(x - p.x, z - p.z) < 2,
          )
        )
          continue;
        points.push({
          floor,
          x,
          z,
          y,
          t,
          o,
          text: o.text,
          id: o.id + "-" + x + "-" + z + "-" + y,
        });
      }
      if (chart && points.length === start && o.maps.includes(current))
        unmarked.push(o);
    }
  const active =
    points.find((p) => p.id === focus?.id && p.floor.id === level) ||
    (focus?.id.startsWith("exit") && showExits ? focus : null);
  return (
    <div className={"viewer" + (full ? " expanded" : "")}>
      <div className="mapbar">
        {map ? (
          <b>{name}</b>
        ) : (
          <select
            aria-label="View map"
            value={current}
            onChange={(e) => {
              move(null);
              mapViews.current.choice = e.target.value;
              choose(e.target.value);
              select(null);
            }}
          >
            {maps.map((k) => (
              <option key={k} value={k}>
                {locations[k].name}
              </option>
            ))}
          </select>
        )}
        <a href={"https://tarkov.dev" + path} target="_blank" rel="noreferrer">
          Tarkov.dev <ExternalLink size={13} />
        </a>
        {chart && (
          <button
            aria-label={full ? "Collapse map" : "Expand map"}
            onClick={() => expand(!full)}
          >
            {full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        )}
      </div>
      {chart ? (
        <div className="atlas">
          <div className="geography" ref={geography}>
            {floors.length > 0 && (
              <div className="levels" role="group" aria-label="Map floor">
                {[base, ...floors].map((f) => (
                  <button
                    type="button"
                    aria-pressed={level === f.id}
                    key={f.id}
                    onClick={() => switchLevel(f.id)}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            )}
            {loaded?.error && (
              <div className="levelWarning">
                Couldn’t load floors. Showing the map overview.
              </div>
            )}
            <Chart
              key={current}
              chart={chart}
              points={points}
              exits={exits}
              focus={active}
              select={select}
              showExits={showExits}
              view={view}
              level={level}
              guide={loaded}
              jump={jump}
            />
            <div className="legend">
              <label>
                <input
                  type="checkbox"
                  checked={showExits}
                  onChange={(e) => show(e.target.checked)}
                />
                <LogOut size={14} /> Exits
              </label>
              <span>
                {floors.length > 0 ? "Floor view · " : "Map by "}
                <a
                  target="_blank"
                  href="https://github.com/the-hideout/tarkov-dev-svg-maps"
                >
                  {chart.author}
                </a>{" "}
                ·{" "}
                <a
                  href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
                  target="_blank"
                >
                  CC BY-NC-SA 4.0
                </a>
              </span>
            </div>
          </div>
          <div className="stops">
            {active && (
              <div className="reading" role="status">
                {active.t?.name || "Exit"} · {active.text}
              </div>
            )}
            {points.map((p, i) => (
              <button
                className={"row " + (active === p ? "selected" : "")}
                key={p.id}
                disabled={!loaded}
                onClick={() => {
                  switchLevel(p.floor.id);
                  select(p);
                  move({ chart, x: p.x, z: p.z });
                  if (!full)
                    geography.current?.scrollIntoView({
                      block: "nearest",
                      behavior: "instant",
                    });
                }}
              >
                <b>{i + 1}</b>
                <span>
                  {p.o.text}
                  <small>
                    {p.t.name}
                    {floors.length > 0 && " · " + p.floor.name}
                  </small>
                </span>
              </button>
            ))}
            {!points.length && (
              <p>
                {selected.length
                  ? "No fixed objective pins on this map."
                  : "Select tasks to show their objectives."}
              </p>
            )}
            {unmarked.length > 0 && (
              <details>
                <summary>{unmarked.length} objectives without pins</summary>
                {unmarked.map((o) => (
                  <p key={o.id}>{o.text}</p>
                ))}
              </details>
            )}
          </div>
        </div>
      ) : (
        <p>
          Open{" "}
          <a href={"https://tarkov.dev" + path} target="_blank">
            the {name} map on Tarkov.dev
          </a>{" "}
          for this location.
        </p>
      )}
    </div>
  );
}
