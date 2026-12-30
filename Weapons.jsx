import React, { useState, useEffect } from "react";
import {
  Copy,
  Check,
  ShieldCheck,
  ArrowDown,
  ArrowRightLeft,
} from "lucide-react";
import "./weapons.css";

function recoil(base, build) {
  return base * (1 + build.modifier / 100);
}

const amount = new Intl.NumberFormat("en-US");
const rubles = (value) =>
  value == null ? "Unpriced" : amount.format(value) + " ₽";

function Build({ gun, parts, index, differences, mode }) {
  const [copied, setCopied] = useState("");
  const title = index ? "Suppressed" : "Unsuppressed";
  const build = gun.builds[index];
  if (!build)
    return (
      <section>
        <h2>{title}</h2>
        <p>
          {gun.integral
            ? "The base weapon has an integrated suppressor."
            : "No compatible build found for this configuration."}
        </p>
      </section>
    );
  const ids = [gun.id, ...build.parts.map((p) => p.id)];
  const other = gun.builds[1 - index];
  const otherIds = [gun.id, ...(other?.parts.map((p) => p.id) || [])];
  const included = [...gun.included];
  const rows = build.parts.map(({ id, parent }, i) => {
    const match = included.indexOf(id);
    if (match !== -1) included.splice(match, 1);
    return {
      included: match !== -1,
      ...parts[id],
      key: i,
      parent: parts[ids[parent]],
      shared: other?.parts.some(
        (p) => p.id === id && otherIds[p.parent] === ids[parent],
      ),
    };
  });
  const base = parts[gun.id];
  const purchases = [base, ...rows.filter((r) => !r.included)];
  const missing = purchases.filter((p) => p.price == null).length;
  const total = purchases.reduce((sum, p) => sum + (p.price ?? 0), 0);
  const ergonomics = Math.max(
    0,
    base.ergonomics + rows.reduce((sum, r) => sum + r.ergonomics, 0),
  );
  const costLabel = missing
    ? "Subtotal · " + missing + " unpriced"
    : "Total cost";
  const priceOf = (r) => (r.included ? "Included" : rubles(r.price));
  const gameMode = mode === "regular" ? "PvP" : "PvE";
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        [
          base.name +
            " — " +
            title +
            " · " +
            gameMode +
            " · " +
            rubles(base.price),
          "Ergonomics " +
            ergonomics.toFixed(1) +
            " · " +
            costLabel +
            " " +
            rubles(total),
          ...rows.map(
            (r) => r.name + " → " + r.parent.short + " · " + priceOf(r),
          ),
        ].join("\n"),
      );
      setCopied("Copied");
    } catch {
      setCopied("Copy failed");
    }
    setTimeout(() => setCopied(""), 1800);
  }
  return (
    <section>
      <div className="build-title">
        <h2>{title}</h2>
        <button onClick={copy}>
          {copied === "Copied" ? <Check size={15} /> : <Copy size={15} />}
          {copied || "Copy list"}
        </button>
      </div>
      <div className="build-stats">
        <div>
          <span>
            <ArrowDown size={14} />
            Vertical
          </span>
          <b>{recoil(gun.vertical, build).toFixed(1)}</b>
        </div>
        <div>
          <span>
            <ArrowRightLeft size={14} />
            Horizontal
          </span>
          <b>{recoil(gun.horizontal, build).toFixed(1)}</b>
        </div>
        <div>
          <span>Recoil</span>
          <b>{build.modifier}%</b>
        </div>
        <div>
          <span>Ergonomics</span>
          <b>{ergonomics.toFixed(1)}</b>
        </div>
      </div>
      <div className="build-cost">
        <span>
          {gameMode} · {costLabel}
        </span>
        <strong>{rubles(total)}</strong>
      </div>
      <div className="build-check">
        <ShieldCheck size={16} />
        Compatibility checked · {rows.length} parts
      </div>
      {gun.integral && <p>Integrated suppressor</p>}
      {!differences && (
        <div className="build-row">
          <img src={base.image} alt="" />
          <div>
            <a href={base.link} target="_blank" rel="noreferrer">
              {base.name}
            </a>
            <small>Base weapon · {base.ergonomics} ergo</small>
          </div>
          <div className="part-price">
            {rubles(base.price)}
            <small>{base.price && base.source}</small>
          </div>
        </div>
      )}
      {rows
        .filter((r) => !differences || !r.shared)
        .map((r) => (
          <div className="build-row" key={r.key}>
            <img
              src={r.image}
              alt=""
              loading="lazy"
              onError={(e) => (e.target.style.visibility = "hidden")}
            />
            <div>
              <a href={r.link} target="_blank" rel="noreferrer">
                {r.name}
              </a>
              <small>
                Fits {r.parent.short} · {r.ergonomics > 0 ? "+" : ""}
                {r.ergonomics} ergo
                {r.recoil ? " · " + r.recoil + "% recoil" : ""}
              </small>
            </div>
            <div className="part-price">
              {priceOf(r)}
              <small>{!r.included && r.price && r.source}</small>
            </div>
          </div>
        ))}
    </section>
  );
}

export function Weapons({ mode }) {
  const [data, setData] = useState({});
  const [selected, select] = useState("");
  const [differences, toggle] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/weapons-" + mode + ".json", { signal: controller.signal })
      .then((r) => r.json())
      .then((db) => setData((prev) => ({ ...prev, [mode]: db })))
      .catch((e) => {
        if (!controller.signal.aborted)
          setData((prev) => ({ ...prev, [mode]: false }));
      });
    return () => controller.abort();
  }, [mode]);
  const db = data[mode];
  if (!db?.guns?.length)
    return (
      <p className="wrap">
        {db === undefined
          ? "Loading builds…"
          : "Weapon data unavailable. Reload to retry."}
      </p>
    );
  const { guns, parts } = db;
  const lowest = (g) =>
    Math.min(...g.builds.map((b) => (b ? recoil(g.vertical, b) : Infinity)));
  const ranked = [...guns].sort((a, b) => lowest(a) - lowest(b));
  const gun = guns.find((g) => g.id === selected) || ranked[0];
  const weapon = parts[gun.id];
  return (
    <main className="wrap weapons">
      <div className="weapon-toolbar">
        <h1>Weapon builds</h1>
        <label>
          Weapon
          <select value={gun.id} onChange={(e) => select(e.target.value)}>
            {ranked.map((g) => (
              <option value={g.id} key={g.id}>
                {parts[g.id].short} · {lowest(g).toFixed(1)} vertical —{" "}
                {parts[g.id].name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="build-base">
        <img
          src={weapon.image}
          alt=""
          onError={(e) => (e.target.style.display = "none")}
          key={gun.id}
        />
        <div>
          <a href={weapon.link} target="_blank" rel="noreferrer">
            {weapon.name}
          </a>
          <p>
            Base recoil · {gun.vertical} vertical / {gun.horizontal} horizontal
          </p>
        </div>
        <label>
          <input
            type="checkbox"
            checked={differences}
            onChange={(e) => toggle(e.target.checked)}
          />{" "}
          Differences only
        </label>
      </div>
      <p>
        Weapons ranked by lowest estimated vertical recoil. Builds exclude
        sights and magazines.
      </p>
      <div className="build-grid">
        {[0, 1].map((index) => (
          <Build
            key={gun.id + index}
            {...{ gun, index, parts, differences, mode }}
          />
        ))}
      </div>
      <p>
        Prices use the lower of the saved 24-hour flea average and trader
        purchase price in {mode === "regular" ? "PvP" : "PvE"}. Trader unlocks
        may apply. Stock parts marked “Included” count once in the weapon price.
        Totals include shared parts even when hidden.
      </p>
      <p>
        Estimates use base recoil and attachment modifiers from{" "}
        <a href="https://tarkov.dev/api/">Tarkov.dev</a>. Each build checks
        required slots, part conflicts and magazine fit.
      </p>
    </main>
  );
}
