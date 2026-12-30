import { weaponBuilds } from "./weapon-builds.mjs";
import fs from "node:fs";
const all = Object.values;
fs.mkdirSync("public/ocr", { recursive: true });
fs.copyFileSync(
  "node_modules/tesseract.js/dist/worker.min.js",
  "public/ocr/worker.min.js",
);
fs.copyFileSync(
  "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "public/ocr/eng.traineddata.gz",
);
for (const file of fs.readdirSync("node_modules/tesseract.js-core")) {
  if (file.endsWith("lstm.wasm.js"))
    fs.copyFileSync(
      "node_modules/tesseract.js-core/" + file,
      "public/ocr/" + file,
    );
}
async function dataset(mode, name) {
  const path =
    ".cache/" + (mode === "regular" ? "" : mode + "-") + name + ".json";
  if (
    !fs.existsSync(path) ||
    Date.now() - fs.statSync(path).mtimeMs > 3600000
  ) {
    const r = await fetch("https://json.tarkov.dev/" + mode + "/" + name);
    if (!r.ok) throw Error(name + " " + r.status);
    const body = await r.text();
    JSON.parse(body);
    fs.writeFileSync(path, body);
  }
  return JSON.parse(fs.readFileSync(path)).data;
}
fs.mkdirSync(".cache", { recursive: true });
// Tarkov.dev supplies calibration and landmark names for the hosted community maps.
const configURL =
  "https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json";
const response = await fetch(configURL);
if (!response.ok)
  throw new Error("Map calibration unavailable: " + response.status);
const guides = await response.json();
// Some variants lack a named handbook entry. Use their item class to
// locate the corresponding branch in the same handbook.
const handbookFallback = {
  "ammo-container": "ammo-packs",
  ammo: "rounds",
  "mechanical-key": "mechanical-keys",
  magazine: "magazines",
  mask: "facecovers",
  "vis-observ-device": "eyewear",
  "chest-rig": "tactical-rigs",
  "helmet-armor": "helmet-components",
  "throwable-weapon": "throwables",
};
for (const mode of ["regular", "pve"]) {
  const [
    { tasks, questItems },
    en,
    { items, handbookCategories, itemCategories },
    names,
    { maps },
    labels,
    traders,
    tr,
  ] = await Promise.all(
    [
      "tasks",
      "tasks_en",
      "items",
      "items_en",
      "maps",
      "maps_en",
      "traders",
      "traders_en",
    ].map((n) => dataset(mode, n)),
  );
  const bySlug = new Map(
    all(handbookCategories).map((c) => [c.normalizedName, c]),
  );
  function lootCategories(item) {
    let entry = handbookCategories[item.handbookCategories[0]];
    if (!names[entry?.name]) {
      const type = item.categories
        .map((id) => itemCategories[id]?.normalizedName)
        .find((type) => Object.hasOwn(handbookFallback, type));
      entry = bySlug.get(handbookFallback[type]) || entry;
    }
    const path = [];
    while (entry) {
      const name = names[entry.name];
      if (name) path.unshift(name === "Ammo" ? "Ammunition" : name);
      entry = handbookCategories[entry.parent];
    }
    if (
      path[0] === "Gear" &&
      ["Tactical rigs", "Armored rigs"].includes(path[1])
    )
      path.splice(1, 0, "Rigs");
    return path.length ? path : ["Other"];
  }
  const loot = all(items)
    .filter(
      (i) =>
        i.width > 0 &&
        i.height > 0 &&
        (i.sellToTrader?.length ||
          (!i.types.includes("noFlea") && i.handbookCategories.length)) &&
        names[i.name],
    )
    .map((i) => {
      const bids = i.sellToTrader || [];
      const traderPrice = Math.max(0, ...bids.map((bid) => bid.priceRUB));
      const bestTraders = bids
        .filter((bid) => bid.priceRUB === traderPrice)
        .map(
          (bid) =>
            tr[traders[bid.trader]?.name] ||
            traders[bid.trader]?.normalizedName,
        );
      return {
        id: i.id,
        name: names[i.name],
        short: names[i.shortName],
        categories: lootCategories(i),
        width: i.width,
        height: i.height,
        icon: i.iconLink,
        traderPrice,
        bestTraders,
        noFlea: i.types.includes("noFlea"),
        avg24hPrice: i.avg24hPrice,
        lastLowPrice: i.lastLowPrice,
        lastOfferCount: i.lastOfferCount,
        lastScan: i.lastScan,
      };
    });
  fs.writeFileSync("public/loot-" + mode + ".json", JSON.stringify(loot));
  fs.writeFileSync(
    "public/weapons-" + mode + ".json",
    JSON.stringify(weaponBuilds(items, names, itemCategories)),
  );
  const catalog = {};
  function item(value) {
    const id = value.id || value;
    const i = items[id] || questItems[id];
    catalog[id] =
      names[i?.name] || en[i?.name] || value.name || i?.normalizedName || id;
    return id;
  }
  const mapNames = {};
  for (const m of all(maps)) {
    let slug = m.normalizedName
      .replace(/-21$|-tutorial$|-dark$/, "")
      .replace("night-factory", "factory");
    mapNames[m.id] = slug;
  }
  const locations = {};
  for (let m of all(maps)) {
    const slug = mapNames[m.id];
    if (locations[slug]) continue;
    const exits = m.extracts
      .filter((e) => e.faction !== "scav" && e.position)
      .map((e) => [
        labels[e.name] || e.name,
        e.position.x,
        e.position.z,
        e.position.y,
      ]);
    const guide = guides.find((g) => g.normalizedName === slug);
    const source = guide?.maps.find((v) =>
      v.svgPath?.startsWith("https://assets.tarkov.dev/maps/svg/"),
    );
    const chart = source && {
      url: source.svgPath,
      author: source.author,
      base: source.svgLayer,
      floors: (source.layers || [])
        .filter((l) => l.svgLayer)
        .map((l) => ({
          id: l.svgLayer,
          name: l.name,
          extents: l.extents || [],
        })),
      bounds: source.svgBounds || source.bounds,
      rotation: source.coordinateRotation,
      landmarks:
        source.labels
          ?.filter((l) => l.position && l.text)
          .map((l) => [l.text, ...l.position, l.bottom, l.top]) || [],
    };
    locations[slug] = {
      name: labels[m.name] || m.normalizedName,
      exits,
      chart,
      path: guide?.primaryPath || "/map/" + slug,
    };
  }
  const list = all(tasks)
    .map((t) => {
      const objectives = t.objectives.map((o) => {
        const points = [];
        function add(map, p) {
          if (p && mapNames[map]) points.push([mapNames[map], p.x, p.z, p.y]);
        }
        for (const z of o.zones || []) add(z.map, z.position);
        for (const p of o.possibleLocations || [])
          for (const pos of p.positions || []) add(p.map, pos);
        const groups = (g) =>
          g?.filter((a) => a.length).map((a) => a.map(item));
        const parts = {};
        for (const key of [
          "items",
          "usingWeapon",
          "notWearing",
          "useAny",
          "containsAll",
        ])
          if (o[key]?.length) parts[key] = o[key].map(item);
        for (const key of ["requiredKeys", "wearing", "usingWeaponMods"])
          if (o[key]?.flat().length) parts[key] = groups(o[key]);
        for (const key of ["questItem", "markerItem", "item"])
          if (o[key]) parts[key] = item(o[key]);
        return {
          id: o.id,
          text: en[o.description] || o.type,
          type: o.type,
          count: o.count || 1,
          optional: o.optional || undefined,
          fir: o.foundInRaid || undefined,
          maps: [
            ...new Set(
              [
                ...(o.maps || []).map((id) => mapNames[id]),
                ...points.map((p) => p[0]),
              ].filter(Boolean),
            ),
          ],
          points,
          ...parts,
        };
      });
      const trader = traders[t.trader];
      return {
        id: t.id,
        name: en[t.name] || t.normalizedName,
        trader: tr[trader?.name] || trader?.normalizedName || "Other",
        wiki: t.wikiLink,
        maps: [
          ...new Set(
            [
              mapNames[t.map],
              ...objectives.flatMap((o) => o.maps),
              ...(t.neededKeys || []).map((k) => mapNames[k.map]),
            ].filter(Boolean),
          ),
        ],
        objectives,
        keys: t.neededKeys?.map((k) => ({
          map: mapNames[k.map],
          ids: k.keys.map(item),
        })),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  console.log(
    mode,
    list.length,
    Object.keys(catalog).length,
    list.filter((t) => !t.name).length,
  );
  fs.writeFileSync(
    "public/" + mode + ".json",
    JSON.stringify({
      tasks: list,
      locations,
      catalog,
      updated: new Date().toISOString(),
    }),
  );
}
