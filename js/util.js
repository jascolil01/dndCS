// Small shared helpers: escaping, ids, dates, dice and a tiny Markdown renderer.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const sign = (n) => (n >= 0 ? "+" : "−") + Math.abs(n);
export const num = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fmtDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

/* ---------------------------------------------------------------- dice */
const rnd = (sides) => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] % sides) + 1;
};

/** Parse and roll an expression like "2d6+3", "1d20 - 1", "d8+1d4+2". */
export function rollExpr(expr) {
  const src = String(expr).replace(/\s+/g, "").replace(/−/g, "-").toLowerCase();
  if (!src || !/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(src)) return null;
  let total = 0;
  const parts = [];
  for (const m of src.matchAll(/([+-]?)(\d*d\d+|\d+)/g)) {
    const neg = m[1] === "-";
    if (m[2].includes("d")) {
      let [n, s] = m[2].split("d").map(Number);
      n = n || 1;
      if (n > 100 || s < 1 || s > 1000) return null;
      const rolls = Array.from({ length: n }, () => rnd(s));
      const sum = rolls.reduce((a, b) => a + b, 0);
      total += neg ? -sum : sum;
      parts.push({ dice: `${n}d${s}`, rolls, neg, sides: s });
    } else {
      const v = Number(m[2]);
      total += neg ? -v : v;
      parts.push({ flat: v, neg });
    }
  }
  return { total, parts };
}

/** d20 roll with advantage / disadvantage. */
export function rollD20(mod, mode = "normal") {
  const a = rnd(20);
  const b = mode === "normal" ? null : rnd(20);
  const kept = b == null ? a : mode === "adv" ? Math.max(a, b) : Math.min(a, b);
  return { a, b, kept, total: kept + mod, mod, mode };
}

/* ---------------------------------------------------------------- markdown */
function inline(s) {
  return s
    .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,;:]|$)/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])_(?!\s)(.+?)_(?=[\s).,;:]|$)/g, "$1<em>$2</em>");
}

/** Render the small Markdown subset used by the rules data (escaped first). */
export function md(text) {
  const lines = esc(text || "").split("\n");
  const out = [];
  let para = [];
  let list = null;
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    const t = line.trim();
    if (!t) {
      flushPara();
      // a list continues across blank lines when the next item follows
      const next = (lines[i + 1] || "").trim();
      if (list && !(list.tag === "ul" ? /^[-*•] /.test(next) : /^\d+\. /.test(next))) flushList();
      continue;
    }
    let m;
    if ((m = t.match(/^(#{1,6}) (.*)$/))) {
      flushPara(); flushList();
      const lvl = Math.min(6, m[1].length + 2);
      out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`);
    } else if (t.startsWith("|")) {
      flushPara(); flushList();
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++].trim());
      i--;
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const body = rows.filter((r) => !/^\|[\s:|-]+\|?$/.test(r));
      const [head, ...rest] = body;
      out.push(`<div class="scroll"><table><thead><tr>${cells(head).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rest
        .map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
    } else if ((m = t.match(/^[-*•] (.*)$/))) {
      flushPara();
      if (!list || list.tag !== "ul") { flushList(); list = { tag: "ul", items: [] }; }
      list.items.push(m[1]);
    } else if ((m = t.match(/^\d+\. +(.*)$/))) {
      flushPara();
      if (!list || list.tag !== "ol") { flushList(); list = { tag: "ol", items: [] }; }
      list.items.push(m[1]);
    } else {
      flushList();
      para.push(t);
    }
  }
  flushPara();
  flushList();
  return out.join("");
}

/** Plain text excerpt from Markdown-ish text. */
export function excerpt(text, n = 220) {
  const t = String(text || "").replace(/[#*_|>]/g, "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n).replace(/\s\S*$/, "") + "…" : t;
}
