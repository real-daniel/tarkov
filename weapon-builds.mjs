const classes = new Set([
  "smg",
  "assault-carbine",
  "assault-rifle",
  "marksman-rifle",
]);

function fits(slot, part) {
  const f = slot.filters;
  return (
    (f.allowedItems.includes(part.id) ||
      part.categories.some((id) => f.allowedCategories.includes(id))) &&
    !f.excludedItems.includes(part.id) &&
    !part.categories.some((id) => f.excludedCategories.includes(id))
  );
}

function blocks(a, b, slot) {
  return (
    a.conflictingItems.includes(b.id) ||
    a.conflictingSlotIds.includes(slot) ||
    b.categories.some((id) => a.conflictingCategories.includes(id))
  );
}

function compatible(parts, item, slot) {
  return parts.every(
    (p) => !blocks(p.item, item, slot.id) && !blocks(item, p.item, p.slot?.id),
  );
}

// Resolve stocks early because many combination grips rule out the best stocks.
const slotOrder = [
  "mod_stock",
  "mod_reciever",
  "mod_barrel",
  "mod_handguard",
  "mod_gas_block",
  "mod_muzzle",
];
function priority({ slot }) {
  const index = slotOrder.indexOf(slot.nameId.replace(/_\d+$/, ""));
  return index < 0 ? slotOrder.length : index;
}
function order(a, b) {
  return priority(a) - priority(b) || a.choices.length - b.choices.length;
}
function useful(s) {
  return s.choices.length !== 1 || s.choices[0].item;
}
function optimize(gun, items, type, suppressed) {
  const magazine = gun.properties.slots.find(
    (s) => s.nameId === "mod_magazine",
  );
  if (!magazine) return;
  const magazines = magazine.filters.allowedItems
    .map((id) => items[id])
    .filter(
      (i) =>
        i &&
        fits(magazine, i) &&
        i.properties?.capacity > 0 &&
        i.properties.allowedAmmo?.some((id) =>
          gun.properties.allowedAmmo.includes(id),
        ),
    );
  const cache = new Map();
  // Each slot's minimum ignores conflicts. It gives a lower bound for pruning
  // branches even when several parts compete for the same space.
  function options(slot) {
    if (cache.has(slot)) return cache.get(slot);
    const choices = [];
    const required =
      slot.required ||
      (gun.properties.slots.includes(slot) &&
        slot.nameId.startsWith("mod_stock"));
    if (!required) choices.push({ min: 0, extra: Infinity });
    if (
      !/^mod_(magazine|sight|scope|tactical|launcher|flashlight)/.test(
        slot.nameId,
      )
    ) {
      for (const id of slot.filters.allowedItems) {
        const item = items[id];
        if (!item || /scope|sight|vision/.test(type(item)) || !fits(slot, item))
          continue;
        const silent = type(item) === "silencer";
        if (silent && !suppressed) continue;
        const recoil = Math.round(
          (item.properties?.recoilModifier || 0) * 10000,
        );
        const children = (item.properties?.slots || [])
          .map(options)
          .filter(useful);
        const min = children.reduce((sum, s) => sum + s.min, recoil);
        // Additional cost of requiring a suppressor somewhere under this part.
        const extra = silent ? 0 : Math.min(...children.map((s) => s.extra));
        if (
          !Number.isFinite(min) ||
          (!required && min >= 0 && extra === Infinity)
        )
          continue;
        choices.push({ item, children, recoil, min, extra, silent });
      }
    }
    choices.sort(
      (a, b) =>
        a.min - b.min ||
        (b.item?.properties?.ergonomics || 0) -
          (a.item?.properties?.ergonomics || 0),
    );
    const result = {
      slot,
      choices,
      min: choices[0]?.min ?? Infinity,
      extra:
        Math.min(...choices.map((c) => c.min + c.extra)) -
        (choices[0]?.min || 0),
    };
    cache.set(slot, result);
    return result;
  }
  const parts = [{ item: gun }];
  let best = Infinity,
    build;
  function search(pending, score, silent) {
    const extra =
      silent || !suppressed ? 0 : Math.min(...pending.map((s) => s.extra));
    if (pending.reduce((total, s) => total + s.min, score + extra) >= best)
      return;
    if (!pending.length) {
      if (silent !== suppressed) return;
      if (
        score >= best ||
        !magazines.some((m) => compatible(parts, m, magazine))
      )
        return;
      best = score;
      build = parts.slice();
      return;
    }
    const [next, ...rest] = pending;
    const bound = rest.reduce((sum, s) => sum + s.min, score);
    for (const choice of next.choices) {
      if (bound + choice.min >= best) break;
      if (!choice.item) search(rest, score, silent);
      else if (compatible(parts, choice.item, next.slot)) {
        parts.push({ item: choice.item, slot: next.slot, parent: next.parent });
        const children = choice.children.map((s) => ({
          ...s,
          parent: parts.length - 1,
        }));
        // Recompute the bound for siblings after removing incompatible options.
        const remaining = rest.map((s) => {
          const choices = s.choices.filter(
            (c) =>
              !c.item ||
              (!blocks(choice.item, c.item, s.slot.id) &&
                !blocks(c.item, choice.item, next.slot.id)),
          );
          return { ...s, choices, min: choices[0]?.min ?? Infinity };
        });
        search(
          [...children, ...remaining].sort(order),
          score + choice.recoil,
          silent || choice.silent,
        );
        parts.pop();
      }
    }
  }
  search(
    gun.properties.slots
      .map(options)
      .filter(useful)
      .map((s) => ({ ...s, parent: 0 }))
      .sort(order),
    0,
    false,
  );
  if (build)
    return {
      modifier: best / 100,
      parts: build
        .slice(1)
        .map((p) => ({ id: p.item.id, parent: p.parent, slot: p.slot.nameId })),
    };
}

export function weaponBuilds(items, names, itemCategories) {
  const type = (i) => itemCategories[i.categories[0]]?.normalizedName;
  const guns = [],
    parts = {};
  for (const gun of Object.values(items)) {
    const p = gun.properties;
    if (
      !classes.has(type(gun)) ||
      !p?.recoilVertical ||
      !names[gun.name] ||
      !gun.types.includes("gun")
    )
      continue;
    // The Velociraptor's suppressor is part of the base item, with no muzzle slot.
    const integral =
      gun.normalizedName ===
      "aklys-defense-velociraptor-300-blackout-assault-rifle";
    const builds = [false, true].map((s) =>
      integral && !s ? null : optimize(gun, items, type, s && !integral),
    );
    if (!builds.some(Boolean)) continue;
    for (const [index, build] of builds.entries()) {
      if (!build) continue;
      const silencers = build.parts.filter(
        (part) => type(items[part.id]) === "silencer",
      );
      if (silencers.length + Number(integral) !== index)
        throw Error("Invalid suppressor count for " + names[gun.name]);
      build.suppressor = silencers[0]?.id ?? null;
    }
    guns.push({
      category: type(gun),
      id: gun.id,
      integral,
      included: gun.containsItems.flatMap(({ item, count }) =>
        Array(count).fill(item),
      ),
      vertical: p.recoilVertical,
      horizontal: p.recoilHorizontal,
      builds,
    });
    for (const id of [
      gun.id,
      ...builds.flatMap((b) => b?.parts.map((p) => p.id) || []),
    ]) {
      const i = items[id];
      // A stock weapon can be sold under its preset ID instead of its base ID.
      const preset = items[i.properties.defaultPreset];
      const offers = [...i.buyFromTrader, ...(preset?.buyFromTrader || [])]
        .map((offer) => offer.priceRUB)
        .filter((price) => price > 0);
      const trader = Math.min(...offers);
      const flea =
        !i.types.includes("noFlea") && i.avg24hPrice > 0
          ? i.avg24hPrice
          : Infinity;
      const price = Math.min(trader, flea);
      parts[id] = {
        ergonomics: i.properties.ergonomics,
        price: Number.isFinite(price) ? Math.round(price) : null,
        source: trader <= flea ? "Trader" : "Flea",
        name: names[i.name],
        short: names[i.shortName],
        image: i.gridImageLink,
        link: i.link,
        recoil: Math.round((i.properties.recoilModifier || 0) * 10000) / 100,
      };
    }
  }
  return { guns, parts };
}
