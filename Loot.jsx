import React, { useEffect, useState } from "react";
import { RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import "./loot.css";

const defaults = {
  category: "",
  detail: "",
  query: "",
  rank: "best",
  price: "avg24hPrice",
  offers: "",
  minimum: "",
  size: "",
};
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const pageSize = 100;
const rubles = (price) => (price > 0 ? format.format(price) + " ₽" : "—");

export function Loot({ mode }) {
  const [filters, setFilters] = useState(defaults);
  const [limit, setLimit] = useState(pageSize);
  const [refresh, setRefresh] = useState(0);
  const [market, setMarket] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setMarket((prev) => ({
        mode,
        loading: true,
        items: prev.mode === mode ? prev.items : null,
      }));
      try {
        const response = await fetch("/loot-" + mode + ".json", { signal });
        if (!response.ok) throw Error();
        const catalog = await response.json();
        if (signal.aborted) return;
        setMarket((prev) => ({ ...prev, items: prev.items ?? catalog }));
        const live = await fetch(
          "https://json.tarkov.dev/" + mode + "/prices",
          {
            signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
          },
        );
        if (!live.ok) throw Error();
        const {
          data: { prices },
        } = await live.json();
        const items = catalog.map((item) => {
          const quote = prices[item.id]?.RUB;
          return {
            ...item,
            avg24hPrice: quote?.avg24hPrice,
            lastLowPrice: quote?.lastLowPrice,
            lastOfferCount: quote?.lastOfferCount,
            lastScan: quote?.lastScan,
          };
        });
        if (!items.some((item) => item.avg24hPrice > 0)) throw Error();
        if (!signal.aborted) setMarket({ mode, items });
      } catch {
        if (!signal.aborted)
          setMarket((prev) => ({ ...prev, loading: false, failed: true }));
      }
    }
    load();
    return () => controller.abort();
  }, [mode, refresh]);

  const { category, detail, query, rank, price, offers, minimum, size } =
    filters;
  const items = market.mode === mode ? market.items : null;
  const search = query.trim().toLowerCase();
  const groups = new Map();
  const details = new Set();
  const rows = [];
  for (const item of items || []) {
    const flea = item.noFlea ? 0 : item[price] || 0;
    const trader = item.traderPrice || 0;
    if (!trader && !flea) continue;
    const [group, section, ...subcategories] = item.categories;
    if (!groups.has(group)) groups.set(group, new Set());
    if (section) groups.get(group).add(section);
    if (category && category !== group && category !== section) continue;
    if (category) {
      for (const name of subcategories) details.add(name);
      if (detail && !subcategories.includes(detail)) continue;
    }
    const squares = item.width * item.height;
    const payout =
      rank === "best"
        ? Math.max(flea, trader)
        : rank === "trader"
          ? trader
          : flea;
    const value = payout / squares;
    if (payout <= 0) continue;
    if (
      search &&
      !(item.name + " " + item.short).toLowerCase().includes(search)
    )
      continue;
    if (
      (rank !== "trader" &&
        (item.noFlea ? 0 : (item.lastOfferCount ?? 0)) < offers) ||
      value < minimum ||
      (size && squares > size)
    )
      continue;
    rows.push({ ...item, value, flea, payout });
  }
  rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

  function update(changes) {
    setFilters({ ...filters, ...changes });
    setLimit(pageSize);
  }
  function field(key) {
    return {
      value: filters[key],
      onChange: (e) => update({ [key]: e.target.value }),
    };
  }
  return (
    <main className="wrap loot">
      <div className="toolbar">
        <h1>Loot helper</h1>
        <button
          className="import"
          disabled={market.loading}
          onClick={() => setRefresh(refresh + 1)}
        >
          <RefreshCw size={15} />{" "}
          {market.loading ? "Updating…" : "Refresh flea"}
        </button>
      </div>
      {items ? (
        <div className="columns">
          <section className="filters">
            <div className="heading">
              <SlidersHorizontal size={18} />
              <h2>Filters</h2>
              <button className="clear" onClick={() => update(defaults)}>
                Reset
              </button>
            </div>
            <div className="fields">
              <label>
                Category
                <select
                  value={category}
                  onChange={(e) =>
                    update({ category: e.target.value, detail: "" })
                  }
                >
                  <option value="">All loot</option>
                  {[...groups.keys()].sort().map((group) => {
                    const sections = groups.get(group);
                    if (!sections.size)
                      return <option key={group}>{group}</option>;
                    return (
                      <optgroup key={group} label={group}>
                        <option value={group}>{group}</option>
                        {[...sections].sort().map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </label>
              {details.size > 0 && (
                <label>
                  Subcategory
                  <select {...field("detail")}>
                    <option value="">All subcategories</option>
                    {[...details].sort().map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="rankField">
                Rank by
                <select {...field("rank")}>
                  <option value="best">Higher of flea or trader</option>
                  <option value="flea">Flea only</option>
                  <option value="trader">Trader only</option>
                </select>
              </label>
              <label className="priceField">
                Flea price
                <select {...field("price")}>
                  <option value="avg24hPrice">24h avg</option>
                  <option value="lastLowPrice">Last low</option>
                </select>
              </label>
              <label>
                Min offers
                <input
                  type="number"
                  disabled={rank === "trader"}
                  min="0"
                  placeholder="Any"
                  {...field("offers")}
                />
              </label>
              <label>
                Max squares
                <input
                  type="number"
                  min="1"
                  placeholder="Any"
                  {...field("size")}
                />
              </label>
              <label>
                Min ₽ per square
                <input
                  type="number"
                  min="0"
                  placeholder="Any"
                  {...field("minimum")}
                />
              </label>
            </div>
            <p>
              Trader bids use their ruble equivalent. Flea prices are before
              fees. Min offers counts flea listings at the last scan.
            </p>
          </section>
          <section className="rankings">
            <div className="heading">
              <h2>{detail || category || "All loot"}</h2>
              <span className="badge">{rows.length}</span>
              <label className="search">
                <Search size={16} />
                <input
                  type="search"
                  placeholder="Search loot"
                  aria-label="Search loot"
                  {...field("query")}
                />
              </label>
            </div>
            <div className="scroll" key={JSON.stringify(filters) + mode}>
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Item</th>
                    <th>Size</th>
                    <th>Offers</th>
                    <th>
                      {price === "avg24hPrice" ? "Flea · 24h" : "Flea · low"}
                    </th>
                    <th>Best trader</th>
                    <th>₽ / square ↓</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((item, index) => (
                    <tr key={item.id}>
                      <td>{index + 1}</td>
                      <td>
                        <div className="lootItem">
                          <img
                            loading="lazy"
                            src={item.icon}
                            alt=""
                            width="40"
                            height="40"
                          />
                          <div>
                            {item.name}
                            <small>
                              {item.categories.at(-1)} · {item.width}×
                              {item.height}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>
                        {item.width}×{item.height}
                      </td>
                      <td
                        title={
                          item.lastScan &&
                          "Scanned " + new Date(item.lastScan).toLocaleString()
                        }
                      >
                        {item.noFlea ? "—" : (item.lastOfferCount ?? "—")}
                      </td>
                      <td className={item.payout === item.flea ? "winner" : ""}>
                        {rubles(item.flea)}
                        <small className="offerCount">
                          {item.noFlea
                            ? "Restricted"
                            : (item.lastOfferCount ?? "—") + " offers"}
                        </small>
                      </td>
                      <td
                        className={
                          item.payout === item.traderPrice ? "winner" : ""
                        }
                      >
                        {rubles(item.traderPrice)}
                        {item.traderPrice > 0 && (
                          <small>{item.bestTraders.join(" / ")}</small>
                        )}
                      </td>
                      <td>{rubles(item.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <p>
                  No matching loot.{" "}
                  <button className="link" onClick={() => update(defaults)}>
                    Reset filters
                  </button>
                </p>
              )}
              {rows.length > limit && (
                <button
                  className="more"
                  onClick={() => setLimit(limit + pageSize)}
                >
                  Show more
                </button>
              )}
            </div>
          </section>
        </div>
      ) : (
        <p>
          {market.failed
            ? "Loot data unavailable. Retry with Refresh prices."
            : "Loading loot…"}
        </p>
      )}
      <footer>
        <a href="https://tarkov.dev/api/" target="_blank">
          Data by Tarkov.dev
        </a>
        {items && (
          <span role="status">
            {market.failed
              ? "Market unavailable · Saved prices"
              : market.loading
                ? "Updating prices…"
                : "Live flea · Saved trader bids · RUB"}
          </span>
        )}
      </footer>
    </main>
  );
}
