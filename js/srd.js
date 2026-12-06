// Rules reference data (SRD 5.1 for the 2014 rules, SRD 5.2 for the 2024 rules).
// data/<edition>/index.json holds names for searching; each category file
// holds full records and is fetched the first time it's needed.

export const EDITIONS = {
  2014: { label: "2014 rules", long: "2014 rules (SRD 5.1)" },
  2024: { label: "2024 rules", long: "2024 rules (SRD 5.2)" },
};

const indexCache = new Map();
const catCache = new Map();

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load ${url} (${res.status})`);
  return res.json();
}

export function loadIndex(ed) {
  if (!indexCache.has(ed)) {
    const p = getJSON(`data/${ed}/index.json`).catch((e) => {
      indexCache.delete(ed);
      throw e;
    });
    indexCache.set(ed, p);
  }
  return indexCache.get(ed);
}

export function loadCat(ed, cat) {
  const key = ed + "/" + cat;
  if (!catCache.has(key)) {
    const p = getJSON(`data/${ed}/${cat}.json`)
      .then((list) => ({ list, byId: new Map(list.map((r) => [r.id, r])) }))
      .catch((e) => {
        catCache.delete(key);
        throw e;
      });
    catCache.set(key, p);
  }
  return catCache.get(key);
}

export const isLoaded = (ed, cat) => catCache.has(ed + "/" + cat);

export async function getRecord(ed, cat, id) {
  const c = await loadCat(ed, cat);
  return c.byId.get(id) || null;
}

/** Score a name against a query: lower is better, -1 = no match. */
export function score(name, q) {
  const n = name.toLowerCase();
  if (!q) return 0;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.split(/[\s,(/-]+/).some((w) => w.startsWith(q))) return 2;
  if (n.includes(q)) return 3;
  return -1;
}

/** Search the name index across categories. Returns [{cat, id, n, s, sc}] */
export async function searchNames(ed, q, cats) {
  const idx = await loadIndex(ed);
  const query = q.trim().toLowerCase();
  const out = [];
  for (const c of cats || idx.categories.map((c) => c.id)) {
    for (const [id, n, s] of idx[c] || []) {
      const sc = score(n, query);
      if (sc >= 0) out.push({ cat: c, id, n, s, sc });
    }
  }
  out.sort((a, b) => a.sc - b.sc || a.n.localeCompare(b.n));
  return out;
}

/** Full-text search (loads every category of the edition). */
export async function searchText(ed, q, onProgress) {
  const idx = await loadIndex(ed);
  const query = q.trim().toLowerCase();
  const out = [];
  let done = 0;
  for (const c of idx.categories) {
    const { list } = await loadCat(ed, c.id);
    onProgress && onProgress(++done, idx.categories.length);
    for (const r of list) {
      const sc = score(r.n, query);
      if (sc >= 0) out.push({ cat: c.id, id: r.id, n: r.n, s: r.s, sc });
      else if (r.b.toLowerCase().includes(query)) out.push({ cat: c.id, id: r.id, n: r.n, s: r.s, sc: 5 });
    }
  }
  out.sort((a, b) => a.sc - b.sc || a.n.localeCompare(b.n));
  return out;
}
