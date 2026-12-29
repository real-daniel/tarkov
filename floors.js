// Height bands can be local to a single building, even within one map.
export function floorAt(floors, x, z, y) {
  if (!Number.isFinite(y)) return null;
  let globalMatch = null;
  for (const floor of floors) {
    for (const { height, bounds } of floor.extents) {
      if (!height || y < height[0] || y >= height[1]) continue;
      if (!bounds?.length) {
        globalMatch ??= floor;
        continue;
      }
      if (
        bounds.some(
          ([[a, b], [c, d]]) =>
            x >= Math.min(a, c) &&
            x <= Math.max(a, c) &&
            z >= Math.min(b, d) &&
            z <= Math.max(b, d),
        )
      )
        return floor;
    }
  }
  return globalMatch;
}

// The community guide stays in an isolated image, outside the application's DOM.
export async function loadGuide(chart, signal) {
  const response = await fetch(chart.url, { signal });
  if (!response.ok) throw Error("Map unavailable");
  const doc = new DOMParser().parseFromString(
    await response.text(),
    "image/svg+xml",
  );
  if (
    doc.documentElement.localName !== "svg" ||
    !doc.getElementById(chart.base)
  )
    throw Error("Unknown map format");
  const floors = chart.floors.filter((f) => doc.getElementById(f.id));
  const groups = [
    ...new Set([
      ...doc.querySelectorAll("g[data-layer]"),
      ...floors.map((f) => doc.getElementById(f.id)),
      doc.getElementById(chart.base),
    ]),
  ];
  return {
    chart,
    floors,
    image(id) {
      // Keep terrain visible as context even on upper levels.
      for (const group of groups) {
        const base = group.id === chart.base;
        const visible =
          base || group.id === id || group.dataset.keepWithGroup === id;
        group.style.display = visible ? "inline" : "none";
        group.style.opacity = base && id !== chart.base ? "0.36" : "1";
      }
      const xml = new XMLSerializer().serializeToString(doc);
      return new Blob([xml], { type: "image/svg+xml" });
    },
  };
}
