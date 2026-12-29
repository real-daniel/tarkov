export function prep(tasks, map, names) {
  const lines = new Map();
  for (const task of tasks) {
    const access = new Set();
    const collect = new Set(
      task.objectives
        .filter((o) => o.type === "findQuestItem")
        .map((o) => o.questItem),
    );
    for (const o of task.objectives) {
      if (map && o.maps.length && !o.maps.includes(map)) continue;
      function add(
        group,
        label,
        options,
        count = 1,
        combine = false,
        optional = o.optional,
      ) {
        if (!options?.length) return;
        const choices = options.map((bundle) =>
          bundle.map((id) => names[id] || id).join(" + "),
        );
        const key = JSON.stringify([
          group,
          label,
          choices,
          !!optional,
          combine && task.name,
        ]);
        if (!lines.has(key))
          lines.set(key, {
            key,
            group,
            label,
            choices,
            count: 0,
            sources: new Set(),
            optional,
          });
        const line = lines.get(key);
        line.sources.add(task.name);
        line.count = combine ? line.count + count : Math.max(line.count, count);
      }
      for (const ids of o.requiredKeys || []) {
        add("Keys", "Access", [...ids.map((i) => [i])], 1, false, false);
        ids.forEach((i) => access.add(i));
      }
      if (o.type === "shoot") {
        // Preserve text-only constraints such as time, distance and sight restrictions.
        add("Kill conditions", task.name, [[o.text]], o.count);

        add(
          "Gear",
          "Weapon",
          o.usingWeapon?.map((i) => [i]),
        );
        add("Gear", "Attachments", o.usingWeaponMods);
        add("Gear", "Wear", o.wearing);
        add(
          "Gear",
          "Avoid",
          o.notWearing?.map((i) => [i]),
        );
      }
      if (o.type === "mark" || o.type === "plantItem" || o.type === "useItem") {
        const ids = o.markerItem ? [o.markerItem] : o.useAny || o.items;
        add(
          "Bring",
          o.type === "mark" ? "Mark" : o.type === "useItem" ? "Use" : "Stash",
          ids?.map((i) => [i]),
          o.count,
          true,
        );
      }
      if (o.type === "plantQuestItem" && o.questItem)
        add(
          collect.has(o.questItem) ? "After pickup" : "Bring",
          "Quest inventory · " + o.maps.join(", ").replaceAll("-", " "),
          [[o.questItem]],
          o.count,
          true,
        );
      if (o.type === "findQuestItem" && o.questItem)
        add("Find in raid", "Quest item", [[o.questItem]], o.count);
      if (o.type === "findItem")
        add(
          "Find in raid",
          o.fir ? "Found in raid" : "Collect",
          o.items?.map((i) => [i]),
          o.count,
        );
      if (o.type === "giveItem" || o.type === "giveQuestItem")
        add(
          "Hand over",
          o.fir ? "Found in raid" : "Turn in",
          o.questItem ? [[o.questItem]] : o.items?.map((i) => [i]),
          o.count,
        );
    }
    for (const k of task.keys || []) {
      if (map && map !== k.map) continue;
      for (const id of k.ids)
        if (
          !access.has(id) &&
          !task.objectives.some((o) => o.requiredKeys?.flat().includes(id))
        ) {
          const key = "key-" + id;
          if (!lines.has(key))
            lines.set(key, {
              key,
              group: "Keys",
              choices: [names[id]],
              label: "Access · " + k.map,
              count: 1,
              sources: new Set(),
            });
          lines.get(key).sources.add(task.name);
        }
    }
  }
  return [...lines.values()];
}
export const clean = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row.push(
        Math.min(
          row[j - 1] + 1,
          prev[j] + 1,
          prev[j - 1] + Number(a[i - 1] !== b[j - 1]),
        ),
      );
    prev = row;
  }
  return prev[b.length];
}
// Match a window within each line so trader names and progress columns can survive OCR.
export function match(text, tasks) {
  const results = new Map();
  const titles = tasks.map((t) => [t, clean(t.name)]);
  const byTitle = Map.groupBy(titles, ([, title]) => title);
  for (const raw of text.split(/\n/)) {
    const line = clean(raw);
    if (!line) continue;
    const words = line.split(" ");
    let best = 0,
      hit;
    for (const [task, title] of titles) {
      const count = title.split(" ").length;
      if (words.length < count - 1) continue;
      const part = title.match(/\bpart (\d+)\b/);
      if (part && !line.match(new RegExp("\\b" + part[1] + "\\b"))) continue;
      let score = 0;
      if ((" " + line + " ").includes(" " + title + " ")) score = 1;
      else if (title.length >= 6) {
        for (let i = 0; i < words.length; i++) {
          const phrase = words.slice(i, i + count).join(" ");
          if (Math.abs(title.length - phrase.length) > title.length * 0.22)
            continue;
          score = Math.max(score, 1 - distance(title, phrase) / title.length);
        }
      }
      if (
        score >= 0.8 &&
        (score > best || (score === best && title.length > hit.title.length))
      ) {
        hit = { task, title, raw, score };
        best = score;
      }
    }
    if (
      hit &&
      (!results.has(hit.task.id) || results.get(hit.task.id).score < best)
    ) {
      const same = byTitle.get(hit.title);
      if (same.length === 1) results.set(hit.task.id, hit);
      else
        for (const [task] of same)
          results.set(task.id, { ...hit, task, score: 0.99 });
    }
  }
  return [...results.values()];
}
