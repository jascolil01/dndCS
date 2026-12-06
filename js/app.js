// Adventurer's Ledger: a D&D character tracker with session recaps, homebrew
// items and the open 5e rules (2014 + 2024 SRD) built in.
import * as store from "./store.js";
import * as srd from "./srd.js";
import * as G from "./game.js";
import * as SC from "./subclasses.js";
import { SAMPLE } from "./sample.js";
import { $, $$, esc, uid, sign, num, clamp, todayLocal, fmtDate, debounce, rollExpr, rollD20, md, excerpt } from "./util.js";

{
const TABS = ["sheet", "spells", "inventory", "journal", "homebrew", "rules"];
const ORD = ["Cantrips", "1st level", "2nd level", "3rd level", "4th level", "5th level", "6th level", "7th level", "8th level", "9th level"];
const ordinal = (n) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : n + "th");

const S = {
  ready: false,
  tab: "sheet",
  adv: "normal",
  rolls: [],
  dlg: null,
  sample: null, // in-memory sample bundle until the person edits it
  invFilter: "all",
  journalQ: "",
  hbQ: "",
  openSess: new Set(),
  rules: { ed: null, cat: "rules", q: "", sel: null, full: false, fLvl: "", fCls: "", fRar: "", fKind: "", results: null, busy: "" },
};

/* ================================================================ data */
const meta = () => store.get("meta") || { activeId: null };
const storedChars = () => store.all("char-").sort((a, b) => (a.name || "").localeCompare(b.name || ""));
function chars() {
  const list = storedChars();
  return S.sample ? [S.sample.char, ...list] : list;
}
function active() {
  const list = chars();
  const c = list.find((c) => c.id === meta().activeId) || list[0] || null;
  return c && normalize(c);
}

/** Fill in anything missing (older or hand-edited backups), in place. */
function normalize(c) {
  if (c._ok) return c;
  const d = newCharacter({ edition: c.edition === "2014" ? "2014" : "2024" });
  for (const k of ["player", "species", "background", "alignment", "acOverride", "concentration", "spellAbility"]) if (typeof c[k] !== "string") c[k] = c[k] == null ? "" : String(c[k]);
  for (const k of ["xp", "acBonus", "initBonus", "spellBonus", "exhaustion"]) c[k] = num(c[k], 0);
  if (c.speed == null) c.speed = 30;
  c.name = c.name || "Unnamed adventurer";
  c.edition = d.edition;
  if (!Array.isArray(c.classes) || !c.classes.length) c.classes = [{ name: "Fighter", sub: "", level: 1, hd: 10 }];
  for (const k of c.classes) { k.name = String(k.name ?? ""); k.sub = String(k.sub ?? ""); k.level = clamp(num(k.level, 1), 0, 20); k.hd = num(k.hd, G.classInfo(k.name)?.hd || 8); }
  for (const k of ["abil", "hp", "death", "money", "text"]) c[k] = { ...d[k], ...(c[k] && typeof c[k] === "object" ? c[k] : {}) };
  for (const k of ["saves", "skills", "hdUsed"]) if (!c[k] || typeof c[k] !== "object") c[k] = {};
  for (const k of ["inventory", "spells", "attacks", "conditions"]) if (!Array.isArray(c[k])) c[k] = [];
  c.slots = Array.from({ length: 9 }, (_, i) => ({ max: num(c.slots?.[i]?.max, 0), used: num(c.slots?.[i]?.used, 0) }));
  c.pact = { max: num(c.pact?.max, 0), lvl: num(c.pact?.lvl, 0), used: num(c.pact?.used, 0) };
  c.inventory.forEach((it) => { it.uid = it.uid || uid(); it.name = String(it.name ?? "Item"); if (it.qty == null) it.qty = 1; });
  c.spells.forEach((sp) => { sp.uid = sp.uid || uid(); sp.name = String(sp.name ?? "Spell"); });
  c.attacks.forEach((a) => { a.uid = a.uid || uid(); });
  Object.defineProperty(c, "_ok", { value: true, enumerable: false });
  return c;
}
const isSampleUnsaved = (c) => S.sample && c && S.sample.char.id === c.id;

function homebrew() {
  const list = store.all("hb-");
  if (S.sample) list.push(...S.sample.hb);
  return list.sort((a, b) => (b.created || 0) - (a.created || 0));
}
function sessionsOf(id) {
  const list = store.all("sess-").filter((s) => s.charId === id);
  if (S.sample && S.sample.char.id === id) list.push(...S.sample.sessions);
  return list.sort((a, b) => num(b.num) - num(a.num) || String(b.date).localeCompare(String(a.date)));
}

/** Turn the in-memory sample into stored records (called on its first edit). */
function persistSample() {
  if (!S.sample) return;
  const { char, sessions, hb } = S.sample;
  S.sample = null;
  store.put("char-" + char.id, char);
  sessions.forEach((s) => store.put("sess-" + s.id, s));
  hb.forEach((h) => store.put("hb-" + h.id, h));
  setMeta({ activeId: char.id });
}

function saveChar(c) {
  if (!c) return;
  c.updated = Date.now();
  if (isSampleUnsaved(c)) persistSample();
  else store.put("char-" + c.id, c);
}
function saveSession(s) {
  if (S.sample && S.sample.sessions.includes(s)) return persistSample();
  if (S.sample && s.charId === S.sample.char.id) persistSample();
  store.put("sess-" + s.id, s);
}
/* "My books": things the person copies in from books they own. Stored with
   their characters, never shipped with the app. */
const library = () => store.all("lib-").sort((a, b) => String(a.name).localeCompare(String(b.name)));
const libEntry = (id) => store.get("lib-" + id);
function saveLib(e) { store.put("lib-" + e.id, e); }

const LIB_KINDS = [
  ["spell", "Spell"], ["feature", "Class or subclass feature"], ["feat", "Feat"], ["species", "Species or race"],
  ["background", "Background"], ["item", "Magic item or gear"], ["monster", "Monster or creature"], ["rule", "Rule or optional rule"], ["other", "Other"],
];
const LIB_BOOKS = [...new Set([...Object.values(SC.BOOKS), "Dungeon Master's Guide (2024)", "Monster Manual (2014)", "Monster Manual (2025)",
  "Volo's Guide to Monsters", "Mordenkainen's Tome of Foes", "Mordenkainen Presents: Monsters of the Multiverse", "The Book of Many Things",
  "Spelljammer: Adventures in Space", "Planescape: Adventures in the Multiverse", "Strixhaven: A Curriculum of Chaos", "Acquisitions Incorporated"])];
const SCHOOLS = ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"];

function libSubtitle(e) {
  const kind = (LIB_KINDS.find(([k]) => k === e.kind) || LIB_KINDS[LIB_KINDS.length - 1])[1];
  let what = kind;
  if (e.kind === "spell") what = num(e.lvl) ? `Level ${num(e.lvl)} ${(e.school || "spell").toLowerCase()}` : `${e.school || ""} cantrip`.trim();
  if (e.kind === "feature" && e.cls) what = `${e.cls}${e.sub ? ` (${e.sub})` : ""}${num(e.lvl) ? ` level ${num(e.lvl)}` : ""} feature`;
  const src = [e.source, e.page ? `p. ${e.page}` : ""].filter(Boolean).join(", ");
  return src ? `${what} · ${src}` : what;
}
function libBody(e) {
  const rows = [];
  if (e.kind === "spell") {
    if (e.ct) rows.push(`**Casting time:** ${e.ct}${e.rit ? " or ritual" : ""}`);
    if (e.range) rows.push(`**Range:** ${e.range}`);
    if (e.comps) rows.push(`**Components:** ${e.comps}`);
    if (e.dur) rows.push(`**Duration:** ${e.conc ? "Concentration, " : ""}${e.dur}`);
    if (e.classes) rows.push(`**Classes:** ${e.classes}`);
  }
  return (rows.length ? rows.join("\n") + "\n\n" : "") + (e.text || "");
}
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
/** Entries from My books that apply to this character: its class and subclass features, species, background and feats. */
function libForChar(c) {
  const out = [];
  for (const e of library()) {
    if (e.kind === "feature") {
      const k = c.classes.find((k) => sameName(k.name, e.cls));
      if (!k || num(e.lvl) > num(k.level)) continue;
      if (e.sub && !(sameName(e.sub, k.sub) || (SC.findSubclass(k.name, e.sub) && SC.findSubclass(k.name, e.sub) === SC.findSubclass(k.name, k.sub)))) continue;
      out.push(e);
    } else if ((e.kind === "species" && sameName(e.name, c.species)) || (e.kind === "background" && sameName(e.name, c.background))) out.push(e);
    else if (e.kind === "feat" && (c.feats || []).includes(e.id)) out.push(e);
  }
  return out.sort((a, b) => num(a.lvl) - num(b.lvl) || a.name.localeCompare(b.name));
}

function saveHb(h) {
  if (S.sample && S.sample.hb.includes(h)) return persistSample();
  store.put("hb-" + h.id, h);
}
function setMeta(patch) {
  store.put("meta", { ...meta(), ...patch });
}

function newCharacter({ name, edition, cls, sub, level, species, background, abil }) {
  const info = G.classInfo(cls);
  const c = {
    id: uid(), name: name || "Unnamed adventurer", player: "", edition: edition || "2024",
    classes: [{ name: cls || "Fighter", sub: sub || "", level: clamp(num(level, 1), 1, 20), hd: info?.hd || 8 }],
    species: species || "", background: background || "", alignment: "", xp: 0,
    abil: abil || { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    saves: Object.fromEntries((info?.saves || []).map((a) => [a, true])),
    skills: {}, jack: false,
    hp: { max: 1, cur: 1, temp: 0 }, hdUsed: {}, death: { s: 0, f: 0 },
    acOverride: "", acBonus: 0, initBonus: 0, speed: 30, inspiration: false,
    conditions: [], exhaustion: 0, concentration: "",
    spellAbility: "", spellBonus: 0, slots: Array.from({ length: 9 }, () => ({ max: 0, used: 0 })), pact: { max: 0, lvl: 0, used: 0 },
    spells: [], inventory: [], attacks: [], money: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    text: { features: "", profs: "", personality: "", ideals: "", bonds: "", flaws: "", appearance: "", backstory: "", notes: "" },
    created: Date.now(), updated: Date.now(),
  };
  c.hp.max = c.hp.cur = G.suggestedMaxHP(c);
  const t = G.slotTable(c);
  c.slots = Array.from({ length: 9 }, (_, i) => ({ max: t.slots[i] || 0, used: 0 }));
  c.pact = { max: t.pact.max, lvl: t.pact.lvl, used: 0 };
  return c;
}

/* ================================================================ rendering core */
const view = $("#view");
let renderQueued = false;

function render() {
  renderHeader();
  renderTabs();
  renderView();
  renderNotice();
}

function renderView() {
  const ae = document.activeElement;
  const id = ae && ae.id && view.contains(ae) ? ae.id : null;
  let sel = null;
  try { sel = id ? [ae.selectionStart, ae.selectionEnd] : null; } catch { sel = null; }
  const c = active();
  if (!S.ready) view.innerHTML = `<p class="loading pad">Opening your ledger…</p>`;
  else if (!c && S.tab !== "rules" && S.tab !== "homebrew") view.innerHTML = emptyState();
  else view.innerHTML = VIEWS[S.tab](c);
  if (id) {
    const el = document.getElementById(id);
    if (el) {
      el.focus({ preventScroll: true });
      try { if (sel && sel[0] != null) el.setSelectionRange(sel[0], sel[1]); } catch { /* number inputs */ }
    }
  }
  afterRender();
}

let pointerDown = false;
let renderWaiting = false;
const scheduleView = debounce(() => {
  if (pointerDown) renderWaiting = true;
  else renderView();
}, 450);
document.addEventListener("pointerdown", () => { pointerDown = true; }, true);
document.addEventListener("pointerup", () => setTimeout(() => {
  pointerDown = false;
  if (renderWaiting) { renderWaiting = false; renderView(); }
}, 0), true);

function afterRender() {
  // label table cells so narrow screens can stack them
  for (const td of $$(".stack td:not([data-l])")) {
    let i = 0;
    let p = td;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    td.dataset.l = td.closest("table").rows[0].cells[i]?.textContent || "";
  }
  if (S.tab === "rules") loadRulesAsync();
}

function renderTabs() {
  $$("#tabs a").forEach((a) => a.setAttribute("aria-current", a.dataset.tab === S.tab ? "page" : "false"));
}

function classLine(c, withLevels = (c.classes || []).length > 1) {
  return (c.classes || []).map((k) => `${esc(k.name)}${withLevels ? " " + num(k.level) : ""}${k.sub ? ` (${esc(k.sub)})` : ""}`).join(" / ");
}

function renderHeader() {
  const who = $("#who");
  const stats = $("#stats");
  if (!S.ready) return;
  const c = active();
  if (!c) {
    who.innerHTML = `<div class="who-text"><h1>Adventurer's Ledger</h1><p class="line">Your characters, session recaps, homebrew loot and the rules in one place.</p></div>`;
    stats.innerHTML = "";
    return;
  }
  const lvl = G.totalLevel(c);
  const next = G.XP_LEVELS[lvl];
  const xpLine = lvl >= 20 ? `${num(c.xp).toLocaleString()} XP` : `${num(c.xp).toLocaleString()} XP · ${Math.max(0, next - num(c.xp)).toLocaleString()} to level ${lvl + 1}`;
  who.innerHTML = `
    <div class="emblem" title="Character level ${lvl}"><svg viewBox="0 0 40 40" aria-hidden="true"><use href="#d20"/></svg><span>${lvl}</span></div>
    <div class="who-text">
      <h1>${esc(c.name)}</h1>
      <p class="line">Level ${lvl} ${esc(c.species)} ${classLine(c)}${c.background ? ` · ${esc(c.background)}` : ""}</p>
      <p class="sub">${xpLine} · ${srd.EDITIONS[c.edition]?.label || ""} <button class="link on-band" data-act="dlg" data-k="details">Edit details</button></p>
    </div>`;
  const hb = homebrew();
  const hpPct = clamp((num(c.hp.cur) / Math.max(1, num(c.hp.max))) * 100, 0, 100);
  const caster = G.spellAbility(c) && (c.spells || []).length + c.slots.reduce((a, s) => a + num(s.max), 0) + num(c.pact.max) > 0;
  stats.innerHTML = `<div class="stats-in">
    <div class="stat ac"><span class="lbl">Armor class</span><b>${G.armorClass(c, hb)}</b></div>
    <div class="stat hp ${hpPct <= 25 ? "low" : ""}"><span class="lbl">Hit points</span><b>${num(c.hp.cur)}<small>/${num(c.hp.max)}</small>${num(c.hp.temp) ? `<em>+${num(c.hp.temp)}</em>` : ""}</b><i class="bar"><i style="width:${hpPct}%"></i></i></div>
    <button class="stat" data-act="roll" data-label="Initiative" data-mod="${G.initiative(c)}"><span class="lbl">Initiative</span><b>${sign(G.initiative(c))}</b></button>
    <div class="stat"><span class="lbl">Speed</span><b>${num(c.speed)}<small> ft.</small></b></div>
    <div class="stat"><span class="lbl">Proficiency</span><b>${sign(G.profBonus(c))}</b></div>
    <div class="stat"><span class="lbl">Passive Perception</span><b>${G.passive(c, "perception")}</b></div>
    ${caster ? `<div class="stat"><span class="lbl">Spell save DC</span><b>${G.spellDC(c)}</b></div>` : ""}
    <button class="stat insp" data-act="toggle" data-f="inspiration" aria-pressed="${!!c.inspiration}"><span class="lbl">Heroic Inspiration</span><b>${c.inspiration ? "Yes" : "No"}</b></button>
  </div>`;
}

function renderNotice() {
  const st = store.status();
  const el = $("#notice");
  const msgs = [];
  if (st.error) msgs.push(`<div class="notice warn">${esc(st.error)}</div>`);
  const c = S.ready && S.tab === "sheet" ? active() : null;
  for (const k of c?.classes || []) {
    const r = SC.checkSubclass(k.name, k.sub, k.level, c.edition);
    if (!r.ok) msgs.push(`<div class="notice rule ${r.kind === "class" ? "warn" : ""}"><span>${esc(r.msg)}</span>
      <button class="btn ghost small" data-act="dlg" data-k="details">Fix it</button></div>`);
  }
  el.innerHTML = msgs.join("");
  const ss = $("#saveState");
  ss.textContent = !S.ready ? "" : st.busy ? "Saving…" :
    st.mode === "cloud" ? "Saved to your account" : st.mode === "local" ? "Saved in this browser" : "Not saved";
  ss.dataset.state = st.busy ? "busy" : st.error ? "err" : "ok";
}

function emptyState() {
  return `<section class="welcome">
    <h2>Start your adventurer</h2>
    <p>Create a character to track your sheet, spells and gear, write up what happened each session, and keep homebrew items your DM hands out.</p>
    <button class="btn primary big" data-act="dlg" data-k="newchar">Create a character</button>
    <p class="muted">Or bring one back from a backup: <button class="link" data-act="import">Import a backup</button></p>
  </section>`;
}

function sampleBanner(c) {
  if (!c.sample) return "";
  return `<div class="notice sample">
    <p><strong>This is a sample character</strong> so you can see how everything works. Edits here save it as a real character.</p>
    <div class="row"><button class="btn primary" data-act="dlg" data-k="newchar">Create my own character</button>
    ${isSampleUnsaved(c) ? "" : `<button class="btn ghost" data-act="delete-char" data-id="${esc(c.id)}">Delete sample</button>`}</div>
  </div>`;
}

/* ---------------------------------------------------------------- form bits */
const attr = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== false)
  .map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`)).join(" ");

function inp(id, f, val, o = {}) {
  return `<input ${attr({ id, "data-f": f, "data-t": o.t, "data-s": o.s, "data-live": o.live, type: o.type || "text",
    inputmode: o.num ? "numeric" : o.im, class: o.cls, placeholder: o.ph, "aria-label": o.label, value: val ?? "", list: o.list, min: o.min, max: o.max })}>`;
}
function area(id, f, val, o = {}) {
  return `<textarea ${attr({ id, "data-f": f, "data-s": o.s, rows: o.rows || 3, placeholder: o.ph, "aria-label": o.label, class: o.cls })}>${esc(val)}</textarea>`;
}
function chk(id, f, on, o = {}) {
  return `<input type="checkbox" ${attr({ id, "data-f": f, "data-t": "bool", "data-s": o.s, "aria-label": o.label, checked: !!on })}>`;
}

/* ---------------------------------------------------------------- class and subclass pickers */
const OTHER = "__other";
const CUSTOM = "__custom";
const officialClass = (name) => G.CLASS_NAMES.find((n) => n.toLowerCase() === String(name || "").trim().toLowerCase()) || "";

function classSelect(id, attrs, name, other) {
  const known = other ? "" : officialClass(name);
  const isOther = !!other || (!!String(name || "").trim() && !known);
  return `<select id="${id}" ${attrs} required>
    <option value="" disabled ${!known && !isOther ? "selected" : ""}>Choose a class</option>
    ${G.CLASS_NAMES.map((n) => `<option ${known === n ? "selected" : ""}>${n}</option>`).join("")}
    <option value="${OTHER}" ${isOther ? "selected" : ""}>Other (homebrew class)…</option>
  </select>`;
}

/**
 * The subclass control for one class. It only offers that class's own
 * subclasses (its edition's Player's Handbook first), stays locked until the
 * level the class picks one, and takes a typed name for homebrew ones.
 * p: { id, cls, sub, level, ed, custom, homebrew, sel, txt }
 */
function subPicker(p) {
  const sub = String(p.sub || "");
  const check = SC.checkSubclass(p.cls, sub, p.level, p.ed);
  const msgOut = (text, cls) => `<span class="field-msg ${cls}" id="${p.id}-msg" role="status">${esc(text)}</span>`;
  const msg = check.ok ? msgOut("", "") : msgOut(check.msg, check.kind === "class" ? "bad" : "warn");
  if (p.homebrew) return `<input id="${p.id}-t" ${p.txt} value="${esc(sub)}" placeholder="Optional" autocomplete="off" aria-label="Subclass">${msg}`;
  const list = SC.subclassesFor(p.cls, p.ed);
  if (!list.length) return `<select id="${p.id}" disabled><option>Choose a class first</option></select>`;
  const need = SC.subclassLevel(p.cls, p.ed);
  const found = SC.findSubclass(p.cls, sub);
  const custom = !!p.custom || (!!sub && !found);
  const locked = num(p.level, 0) < need && !sub && !custom;
  const phb = p.ed === "2014" ? "PHB14" : "PHB24";
  const cur = !custom && found ? found.name : "";
  const opt = (e, src) => `<option value="${esc(e.name)}" ${cur === e.name ? "selected" : ""}>${esc(e.name)}${src ? ` · ${esc(SC.shortSource(e))}` : ""}</option>`;
  const own = list.filter((e) => e.src.includes(phb));
  const more = list.filter((e) => !e.src.includes(phb));
  return `<select id="${p.id}" ${p.sel} ${locked ? "disabled" : ""} aria-label="Subclass">
      <option value="" ${!cur && !custom ? "selected" : ""}>${locked ? `Chosen at level ${need}` : "None yet"}</option>
      ${own.length ? `<optgroup label="${esc(SC.BOOKS[phb])}">${own.map((e) => opt(e, false)).join("")}</optgroup>` : ""}
      ${more.length ? `<optgroup label="${own.length ? "Other books" : "Books"}">${more.map((e) => opt(e, true)).join("")}</optgroup>` : ""}
      <option value="${CUSTOM}" ${custom ? "selected" : ""}>Homebrew or not listed…</option>
    </select>
    ${custom ? `<input id="${p.id}-t" ${p.txt} value="${esc(sub)}" placeholder="Subclass name" autocomplete="off" aria-label="Subclass name">` : ""}
    ${locked ? msgOut(SC.levelHint(p.cls, p.ed), "") : msg}`;
}

/** Re-check a typed subclass name without re-rendering the box being typed in. */
function showSubCheck(id, cls, sub, level, ed) {
  const m = document.getElementById(id + "-msg");
  if (!m) return;
  const r = SC.checkSubclass(cls, sub, level, ed);
  m.textContent = r.ok ? "" : r.msg;
  m.className = "field-msg " + (r.ok ? "" : r.kind === "class" ? "bad" : "warn");
}

function detailsSub(c, i) {
  const k = c.classes[i];
  const homebrew = !!k.other || (!!k.name.trim() && !officialClass(k.name));
  return "Subclass" + subPicker({
    id: "dc-s" + i, cls: k.name, sub: k.sub, level: k.level, ed: c.edition, custom: k.subCustom, homebrew,
    sel: `data-act-change="dc-sub" data-i="${i}"`, txt: `data-f="sub" data-s="cls:${i}"`,
  });
}

function newCharSub(d) {
  const f = d.f || {};
  const homebrew = f.cls === OTHER;
  return "Subclass" + subPicker({
    id: "nc-sub", cls: homebrew ? f.clsOther || "" : f.cls || "", sub: f.sub === CUSTOM ? f.subOther || "" : f.sub || "",
    custom: f.sub === CUSTOM, level: f.level ?? 1, ed: d.ed || "2024", homebrew,
    sel: `name="sub" data-act-change="nc"`, txt: `name="subOther" data-nc`,
  });
}

/* ================================================================ SHEET */
function viewSheet(c) {
  const hb = homebrew();
  const pb = G.profBonus(c);
  const abil = G.ABILITIES.map(([k, n]) => {
    const m = G.abilityMod(c, k);
    return `<div class="abil">
      <span class="abil-name">${n}</span>
      <button class="abil-mod" data-act="roll" data-label="${n} check" data-mod="${m}" aria-label="Roll ${n} check, ${sign(m)}">${sign(m)}</button>
      ${inp("ab-" + k, "abil." + k, c.abil[k], { t: "num", num: true, live: true, cls: "abil-score", label: n + " score" })}
    </div>`;
  }).join("");
  const saves = G.ABILITIES.map(([k, n]) => {
    const b = G.saveBonus(c, k);
    return `<li><label class="tick">${chk("sv-" + k, "saves." + k, c.saves?.[k], { label: n + " save proficiency" })}<span class="sr">Proficient</span></label>
      <button class="rollrow" data-act="roll" data-label="${n} save" data-mod="${b}"><span>${n}</span><b>${sign(b)}</b></button></li>`;
  }).join("");
  const skills = G.SKILLS.map(([k, n, a]) => {
    const p = num(c.skills?.[k]);
    const b = G.skillBonus(c, k);
    return `<li><button class="prof p${p}" data-act="cycle-skill" data-k="${k}" aria-label="${n}: ${["not proficient", "proficient", "expertise"][p]}" title="${["Not proficient", "Proficient", "Expertise"][p]}"><i></i></button>
      <button class="rollrow" data-act="roll" data-label="${n}" data-mod="${b}"><span>${n} <small>${G.ABBR[a]}</small></span><b>${sign(b)}</b></button></li>`;
  }).join("");

  const pools = G.hitDice(c);
  const hd = Object.entries(pools).map(([d, p]) => `<span class="chip">${p.max - p.used} of ${p.max} d${d}</span>`).join(" ");
  const deathPips = (k, n) => Array.from({ length: 3 }, (_, i) =>
    `<button class="pip ${k} ${i < n ? "on" : ""}" data-act="death" data-k="${k}" data-i="${i}" aria-label="${k === "s" ? "Success" : "Failure"} ${i + 1}"></button>`).join("");
  const conds = G.CONDITIONS.map((n) => `<button class="cond" data-act="cond" data-k="${n}" aria-pressed="${(c.conditions || []).includes(n)}">${n}</button>`).join("");

  const atks = G.weaponAttacks(c, hb);
  const sa = G.spellAbility(c);
  const atkRows = atks.map((a) => `<tr>
      <td><b>${esc(a.name)}</b><small>${esc([a.dtype, a.range, a.props.filter((p) => !/ammunition/i.test(p)).join(", "), a.mastery && "Mastery: " + a.mastery].filter(Boolean).join(" · "))}</small></td>
      <td class="n"><button class="pill" data-act="roll" data-label="${esc(a.name)} attack" data-mod="${a.hit}">${sign(a.hit)}</button></td>
      <td class="n"><button class="pill dmg" data-act="dmg" data-label="${esc(a.name)} damage" data-expr="${esc(a.dmg)}">${esc(a.dmg)}</button>${a.dmg2 ? ` <button class="pill dmg" data-act="dmg" data-label="${esc(a.name)} (two hands)" data-expr="${esc(a.dmg2)}" title="Two-handed">${esc(a.dmg2)}</button>` : ""}</td>
    </tr>`).join("") + (c.attacks || []).map((a) => `<tr>
      <td>${inp("atn-" + a.uid, "name", a.name, { s: "atk:" + a.uid, label: "Attack name", cls: "bare" })}</td>
      <td class="n">${inp("ath-" + a.uid, "hit", a.hit, { s: "atk:" + a.uid, label: "To hit", cls: "bare tiny", t: "num", type: "number" })}
        <button class="pill" data-act="roll" data-label="${esc(a.name)}" data-mod="${num(a.hit)}" aria-label="Roll ${esc(a.name)}">Roll</button></td>
      <td class="n">${inp("atd-" + a.uid, "dmg", a.dmg, { s: "atk:" + a.uid, label: "Damage", cls: "bare small", ph: "1d8+3" })}
        <button class="pill dmg" data-act="dmg" data-label="${esc(a.name)} damage" data-expr="${esc(a.dmg)}" aria-label="Roll damage">Roll</button>
        <button class="x" data-act="del-attack" data-id="${esc(a.uid)}" aria-label="Remove ${esc(a.name)}">×</button></td>
    </tr>`).join("");
  const spellRow = sa ? `<tr><td><b>Spell attack</b><small>${G.ABBR[sa]} · save DC ${G.spellDC(c)}</small></td>
      <td class="n"><button class="pill" data-act="roll" data-label="Spell attack" data-mod="${G.spellAttack(c)}">${sign(G.spellAttack(c))}</button></td><td></td></tr>` : "";

  const last = sessionsOf(c.id)[0];
  const recap = last ? `
      <p class="eyebrow">Session ${esc(last.num)} · ${esc(fmtDate(last.date))}</p>
      <h3>${esc(last.title || "Untitled session")}</h3>
      <div class="prose clamp">${md(last.recap)}</div>
      ${last.threads ? `<p class="threads"><strong>Open threads:</strong> ${esc(last.threads)}</p>` : ""}
      <a class="btn ghost" href="#journal">All session recaps</a>` : `
      <p>Nothing logged yet. Jot down what happened last game so you're ready next time.</p>
      <button class="btn primary" data-act="dlg" data-k="session">Write a recap</button>`;

  const t = c.text || {};
  return `${sampleBanner(c)}
  <div class="sheet">
    <section class="card a-abil">
      <h2>Abilities</h2>
      <div class="abils">${abil}</div>
      <h3 class="mini">Saving throws</h3>
      <ul class="rows">${saves}</ul>
    </section>

    <section class="card a-skills">
      <h2>Skills</h2>
      <ul class="rows skills">${skills}</ul>
      <label class="inline">${chk("jack", "jack", c.jack)} Jack of All Trades (half proficiency on other checks)</label>
      <p class="muted small">Passive Insight ${G.passive(c, "insight")} · Passive Investigation ${G.passive(c, "investigation")} · Proficiency ${sign(pb)}</p>
    </section>

    <section class="card a-combat">
      <h2>Hit points</h2>
      <div class="hpbox">
        <div class="hpbig"><b>${num(c.hp.cur)}</b><span>of ${num(c.hp.max)}</span>${num(c.hp.temp) ? `<em>+${num(c.hp.temp)} temp</em>` : ""}</div>
        <form class="hpform" data-form="hp">
          <label class="sr" for="hpAmt">Amount</label>
          <input id="hpAmt" name="amt" inputmode="numeric" placeholder="0" autocomplete="off">
          <button class="btn danger" name="op" value="dmg">Damage</button>
          <button class="btn heal" name="op" value="heal">Heal</button>
          <button class="btn ghost" name="op" value="temp">Temp HP</button>
        </form>
      </div>
      <div class="grid3">
        <label>Max HP ${inp("hpMax", "hp.max", c.hp.max, { t: "num", num: true, live: true })}</label>
        <label>Current ${inp("hpCur", "hp.cur", c.hp.cur, { t: "num", num: true, live: true })}</label>
        <label>Temp ${inp("hpTemp", "hp.temp", c.hp.temp, { t: "num", num: true, live: true })}</label>
      </div>
      <p class="muted small">Average for your level: ${G.suggestedMaxHP(c)} <button class="link" data-act="use-avg-hp">Use it</button></p>
      <div class="death ${num(c.hp.cur) <= 0 ? "live" : ""}">
        <span>Death saves</span>
        <span class="pips" aria-label="Successes">${deathPips("s", c.death?.s || 0)}</span>
        <span class="pips" aria-label="Failures">${deathPips("f", c.death?.f || 0)}</span>
        <button class="btn ghost small" data-act="death-roll">Roll</button>
      </div>
      <div class="rest">
        <span>Hit dice ${hd}</span>
        <span class="row"><button class="btn ghost" data-act="dlg" data-k="shortrest">Short rest</button>
        <button class="btn ghost" data-act="long-rest">Long rest</button></span>
      </div>
      <h3 class="mini">Defense and movement</h3>
      <div class="grid3">
        <label>AC override ${inp("acOv", "acOverride", c.acOverride, { type: "number", ph: String(G.armorClass({ ...c, acOverride: "" }, hb)), t: "numOrEmpty" })}</label>
        <label>AC bonus ${inp("acB", "acBonus", c.acBonus, { type: "number", t: "num" })}</label>
        <label>Speed (ft.) ${inp("spd", "speed", c.speed, { t: "num", num: true })}</label>
        <label>Initiative bonus ${inp("initB", "initBonus", c.initBonus, { type: "number", t: "num" })}</label>
        <label>Exhaustion <select id="exh" data-f="exhaustion" data-t="num">${[0, 1, 2, 3, 4, 5, 6].map((n) => `<option ${num(c.exhaustion) === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>Concentrating on ${inp("conc", "concentration", c.concentration, { ph: "Nothing" })}</label>
      </div>
      <p class="muted small">AC is worked out from equipped armor and shields in your inventory. Leave the override blank to keep it automatic.</p>
      <h3 class="mini">Conditions <button class="link" data-act="rules-cat" data-cat="conditions">What do they do?</button></h3>
      <div class="conds">${conds}</div>
    </section>

    <section class="card a-attacks">
      <h2>Attacks</h2>
      ${atkRows || spellRow ? `<table class="atk"><thead><tr><th>Attack</th><th class="n">To hit</th><th class="n">Damage</th></tr></thead><tbody>${atkRows}${spellRow}</tbody></table>` :
        `<p class="muted">Weapons in your inventory show up here with their bonuses worked out.</p>`}
      <div class="row"><button class="btn ghost" data-act="add-attack">Add a custom attack</button><a class="btn ghost" href="#inventory">Manage weapons</a></div>
    </section>

    <section class="card a-recap recap-card">
      <h2>Last session</h2>
      ${recap}
    </section>

    <section class="card a-feat">
      <h2>Features and traits</h2>
      ${libFeatures(c)}
      ${area("tFeat", "text.features", t.features, { rows: 8, ph: "Class features, species traits, feats…" })}
      <h3 class="mini">Proficiencies and languages</h3>
      ${area("tProf", "text.profs", t.profs, { rows: 4, ph: "Armor, weapons, tools, languages" })}
    </section>

    <section class="card a-persona">
      <h2>Personality and story</h2>
      <div class="grid2">
        <label>Personality traits ${area("tPer", "text.personality", t.personality, { rows: 3 })}</label>
        <label>Ideals ${area("tIde", "text.ideals", t.ideals, { rows: 3 })}</label>
        <label>Bonds ${area("tBon", "text.bonds", t.bonds, { rows: 3 })}</label>
        <label>Flaws ${area("tFla", "text.flaws", t.flaws, { rows: 3 })}</label>
      </div>
      <label>Appearance ${area("tApp", "text.appearance", t.appearance, { rows: 2 })}</label>
      <label>Backstory ${area("tBack", "text.backstory", t.backstory, { rows: 5 })}</label>
      <label>Other notes ${area("tNotes", "text.notes", t.notes, { rows: 4 })}</label>
    </section>
  </div>`;
}

function libFeatures(c) {
  const list = libForChar(c);
  const feats = library().filter((e) => e.kind === "feat");
  const k0 = c.classes[0] || {};
  return `<div class="libfeat">
    ${list.length ? `<ul class="libfeat-list">${list.map((e) => `<li><button class="link-row" data-act="dlg" data-k="libview" data-id="${esc(e.id)}">
        <b>${esc(e.name)}</b><small>${esc(libSubtitle(e))}</small></button>
        ${e.kind === "feat" ? `<button class="x" data-act="feat-off" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.name)} from ${esc(c.name)}">×</button>` : ""}</li>`).join("")}</ul>` : ""}
    <div class="row">
      <button class="btn ghost small" data-act="dlg" data-k="lib" data-kind="feature" data-cls="${esc(k0.name || "")}" data-sub="${esc(k0.sub || "")}">Add a feature from your book</button>
      ${feats.some((e) => !(c.feats || []).includes(e.id)) ? `<select class="small-sel" data-act-change="feat-on" aria-label="Give ${esc(c.name)} a feat from My books"><option value="">Give a feat…</option>
        ${feats.filter((e) => !(c.feats || []).includes(e.id)).map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join("")}</select>` : ""}
    </div>
  </div>`;
}

/* ================================================================ SPELLS */
function viewSpells(c) {
  const sa = G.spellAbility(c);
  const slotRows = c.slots.map((s, i) => ({ ...s, lvl: i + 1 })).filter((s) => num(s.max) > 0);
  const pips = (n, used, act, extra) => Array.from({ length: n }, (_, i) =>
    `<button class="pip slot ${i < n - used ? "on" : ""}" data-act="${act}" ${extra} data-i="${i}" aria-label="Slot ${i + 1} ${i < n - used ? "available" : "spent"}"></button>`).join("");
  const slots = slotRows.map((s) => `<div class="slotrow"><span class="slotlvl">${ordinal(s.lvl)}</span>
      <span class="pips">${pips(num(s.max), clamp(num(s.used), 0, num(s.max)), "slot", `data-l="${s.lvl - 1}"`)}</span>
      <span class="muted small">${num(s.max) - clamp(num(s.used), 0, num(s.max))} left</span></div>`).join("") +
    (num(c.pact?.max) > 0 ? `<div class="slotrow"><span class="slotlvl">Pact ${ordinal(num(c.pact.lvl) || 1)}</span>
      <span class="pips">${pips(num(c.pact.max), clamp(num(c.pact.used), 0, num(c.pact.max)), "pact", "")}</span>
      <span class="muted small">recharge on a short rest</span></div>` : "");
  const slotEdit = c.slots.map((s, i) => `<label>${ordinal(i + 1)} ${inp("sl-" + i, `slots.${i}.max`, s.max, { t: "num", num: true, live: true, label: ordinal(i + 1) + " level slots" })}</label>`).join("") +
    `<label>Pact slots ${inp("plM", "pact.max", c.pact.max, { t: "num", num: true, live: true })}</label>
     <label>Pact level ${inp("plL", "pact.lvl", c.pact.lvl, { t: "num", num: true, live: true })}</label>`;

  const groups = {};
  for (const sp of c.spells || []) (groups[num(sp.lvl)] = groups[num(sp.lvl)] || []).push(sp);
  const list = Object.keys(groups).sort((a, b) => a - b).map((l) => {
    const rows = groups[l].sort((a, b) => a.name.localeCompare(b.name)).map((sp) => `<li class="spell">
        ${num(sp.lvl) > 0 ? `<label class="tick" title="Prepared">${chk("pr-" + sp.uid, "prepared", sp.prepared, { s: "spell:" + sp.uid, label: "Prepared" })}</label>` : `<span class="tick dot" aria-hidden="true"></span>`}
        <button class="spell-name" data-act="dlg" data-k="spell" data-id="${esc(sp.uid)}"><b>${esc(sp.name)}</b>
          <small>${esc([sp.ct, sp.range, sp.dur].filter(Boolean).join(" · "))}</small></button>
        <span class="tags">${sp.conc ? `<span class="tag" title="Concentration">C</span>` : ""}${sp.rit ? `<span class="tag" title="Ritual">R</span>` : ""}${sp.custom ? `<span class="tag hb">Custom</span>` : ""}${sp.src === "lib" ? `<span class="tag book">My books</span>` : ""}</span>
        ${num(sp.lvl) > 0 ? `<button class="btn ghost small" data-act="dlg" data-k="cast" data-id="${esc(sp.uid)}">Cast</button>` : ""}
      </li>`).join("");
    return `<h3 class="mini">${ORD[l] || `Level ${l}`}</h3><ul class="spells">${rows}</ul>`;
  }).join("");
  const prepared = (c.spells || []).filter((s) => num(s.lvl) > 0 && s.prepared).length;

  return `${sampleBanner(c)}
  <div class="two">
    <section class="card">
      <h2>Spellcasting</h2>
      <div class="castbar">
        <label>Ability <select id="spAb" data-f="spellAbility">
          <option value="">Auto (${sa ? G.ABBR[sa] : "none"})</option>
          ${G.ABILITIES.map(([k, n]) => `<option value="${k}" ${c.spellAbility === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <div class="big-stat"><span>Save DC</span><b>${G.spellDC(c)}</b></div>
        <button class="big-stat" data-act="roll" data-label="Spell attack" data-mod="${G.spellAttack(c)}"><span>Spell attack</span><b>${sign(G.spellAttack(c))}</b></button>
        <label>Bonus ${inp("spB", "spellBonus", c.spellBonus, { type: "number", t: "num", live: true, label: "Spell bonus from items" })}</label>
      </div>
      <h3 class="mini">Spell slots</h3>
      ${slots || `<p class="muted">No spell slots yet. Fill them from your class levels or enter them below.</p>`}
      <div class="row"><button class="btn ghost" data-act="auto-slots">Fill slots from class levels</button>
        <button class="btn ghost" data-act="reset-slots">Restore all slots</button></div>
      <details class="edit-slots"><summary>Edit slot numbers</summary><div class="grid4">${slotEdit}</div></details>
    </section>
    <section class="card">
      <div class="card-head"><h2>Spells</h2><span class="muted small">${(c.spells || []).length} known · ${prepared} prepared</span></div>
      <div class="row"><button class="btn primary" data-act="dlg" data-k="pick" data-mode="spells">Add from the rules</button>
        <button class="btn ghost" data-act="dlg" data-k="customspell">Add a custom spell</button></div>
      ${list || `<p class="muted">No spells yet. Add them from the ${srd.EDITIONS[c.edition]?.long} spell list, or write in your own.</p>`}
    </section>
  </div>`;
}

/* ================================================================ INVENTORY */
function invSub(it, hbList) {
  if (it.src === "hb") {
    const h = hbList.find((x) => x.id === it.ref);
    return h ? hbSubtitle(h) : "Homebrew item (deleted from library)";
  }
  if (it.src === "lib") { const e = libEntry(it.ref); return e ? libSubtitle(e) : "Deleted from My books"; }
  return it.sub || "";
}
function viewInventory(c) {
  const hb = homebrew();
  const { wt, cap } = G.carried(c, hb);
  const attuned = (c.inventory || []).filter((i) => i.attuned).length;
  const f = S.invFilter;
  const items = (c.inventory || []).filter((it) => {
    const s = G.itemStats(it, hb);
    return f === "all" || (f === "equipped" && it.equipped) || (f === "magic" && (s.kind === "magic" || it.src === "hb" || s.rarity)) || (f === "homebrew" && it.src === "hb");
  });
  const coins = ["cp", "sp", "ep", "gp", "pp"].map((k) => `<label class="coin c-${k}"><span>${k.toUpperCase()}</span>${inp("m-" + k, "money." + k, c.money?.[k], { t: "num", num: true, live: true })}</label>`).join("");
  const rows = items.map((it) => {
    const s = G.itemStats(it, hb);
    const canAttune = s.attune || it.attune;
    const badge = it.src === "hb" ? `<span class="tag hb">Homebrew</span>` : it.src === "lib" ? `<span class="tag book">My books</span>` : s.kind === "magic" ? `<span class="tag magic">Magic</span>` : it.src === "custom" ? `<span class="tag">Custom</span>` : "";
    const ch = it.charges && num(it.charges.max) > 0 ? `<span class="pips">${Array.from({ length: num(it.charges.max) }, (_, i) =>
      `<button class="pip slot ${i < num(it.charges.max) - num(it.charges.used) ? "on" : ""}" data-act="charge" data-id="${esc(it.uid)}" data-i="${i}" aria-label="Charge ${i + 1}"></button>`).join("")}</span>` : "";
    const w = it.src === "hb" ? num(s.wt, num(it.wt)) : num(it.wt);
    return `<tr>
      <td><button class="item-name" data-act="dlg" data-k="item" data-id="${esc(it.uid)}"><b>${esc(it.name)}</b> ${badge}</button><small>${esc(invSub(it, hb))}</small>${ch}${it.notes ? `<small class="note">${esc(excerpt(it.notes, 90))}</small>` : ""}</td>
      <td class="n">${inp("q-" + it.uid, "qty", it.qty, { s: "inv:" + it.uid, t: "num", num: true, cls: "bare tiny", label: "Quantity", live: true })}</td>
      <td class="n nowrap">${w ? `${Math.round(w * num(it.qty, 1) * 10) / 10} lb.` : "—"}</td>
      <td class="c">${chk("eq-" + it.uid, "equipped", it.equipped, { s: "inv:" + it.uid, label: "Equipped" })}</td>
      <td class="c">${canAttune ? chk("at-" + it.uid, "attuned", it.attuned, { s: "inv:" + it.uid, label: "Attuned" }) : ""}</td>
    </tr>`;
  }).join("");
  const filters = [["all", "All"], ["equipped", "Equipped"], ["magic", "Magic"], ["homebrew", "Homebrew"]]
    .map(([k, n]) => `<button data-act="inv-filter" data-k="${k}" aria-pressed="${f === k}">${n}</button>`).join("");
  const pct = clamp((wt / Math.max(1, cap)) * 100, 0, 100);
  return `${sampleBanner(c)}
  <section class="card">
    <div class="purse">
      <div class="coins">${coins}</div>
      <div class="purse-meta">
        <p><b>${G.wealthGp(c).toLocaleString(undefined, { maximumFractionDigits: 2 })} gp</b> total value</p>
        <div class="load"><span>Carrying ${wt} of ${cap} lb.</span><i class="bar ${pct > 100 ? "over" : ""}"><i style="width:${pct}%"></i></i></div>
        <p class="${attuned > 3 ? "warn-text" : ""}">Attuned to ${attuned} of 3 items</p>
      </div>
    </div>
  </section>
  <section class="card">
    <div class="card-head"><h2>Inventory</h2><div class="seg">${filters}</div></div>
    <div class="row">
      <button class="btn primary" data-act="dlg" data-k="pick" data-mode="items">Add from the rules</button>
      <button class="btn ghost" data-act="dlg" data-k="hb">Add a homebrew item</button>
      <button class="btn ghost" data-act="dlg" data-k="customitem">Add something else</button>
    </div>
    ${rows ? `<table class="inv stack"><thead><tr><th>Item</th><th class="n">Qty</th><th class="n">Weight</th><th class="c">Equipped</th><th class="c">Attuned</th></tr></thead><tbody>${rows}</tbody></table>` :
      `<p class="muted">${f === "all" ? "Your pack is empty. Add gear from the rules, or a homebrew item your DM gave you." : "Nothing here with this filter."}</p>`}
  </section>`;
}

/* ================================================================ JOURNAL */
function sessCard(s, open) {
  const full = open ? `
    <div class="prose">${md(s.recap)}</div>
    <dl class="facts">
      ${s.loot ? `<div><dt>Loot and rewards</dt><dd>${esc(s.loot)}</dd></div>` : ""}
      ${s.npcs ? `<div><dt>People met</dt><dd>${esc(s.npcs)}</dd></div>` : ""}
      ${s.threads ? `<div><dt>Open threads</dt><dd>${esc(s.threads)}</dd></div>` : ""}
      ${num(s.xp) ? `<div><dt>XP</dt><dd>${num(s.xp).toLocaleString()}</dd></div>` : ""}
    </dl>
    <div class="row"><button class="btn ghost small" data-act="dlg" data-k="session" data-id="${esc(s.id)}">Edit</button>
    <button class="btn ghost small danger-text" data-act="del-session" data-id="${esc(s.id)}">Delete</button></div>` :
    `<p class="muted">${esc(excerpt(s.recap, 200))}</p>`;
  return `<li class="sess ${open ? "open" : ""}">
    <button class="sess-head" data-act="toggle-sess" data-id="${esc(s.id)}" aria-expanded="${open}">
      <span class="sess-num">${esc(s.num)}</span>
      <span><b>${esc(s.title || "Untitled session")}</b><small>${esc(fmtDate(s.date))}</small></span>
    </button>${full}</li>`;
}
function journalList(c) {
  const q = S.journalQ.trim().toLowerCase();
  const all = sessionsOf(c.id).slice(1);
  const list = q ? sessionsOf(c.id).filter((s) => [s.title, s.recap, s.loot, s.npcs, s.threads].join(" ").toLowerCase().includes(q)) : all;
  if (!list.length) return q ? `<p class="muted">No recaps mention “${esc(S.journalQ)}”.</p>` : "";
  return `<ol class="sessions">${list.map((s) => sessCard(s, S.openSess.has(s.id) || !!q)).join("")}</ol>`;
}
function viewJournal(c) {
  const list = sessionsOf(c.id);
  const last = list[0];
  const hero = last ? `<section class="prev">
      <p class="eyebrow">Previously, in session ${esc(last.num)} · ${esc(fmtDate(last.date))}</p>
      <h2>${esc(last.title || "Untitled session")}</h2>
      <div class="prose lead">${md(last.recap)}</div>
      <dl class="facts">
        ${last.loot ? `<div><dt>Loot and rewards</dt><dd>${esc(last.loot)}</dd></div>` : ""}
        ${last.npcs ? `<div><dt>People met</dt><dd>${esc(last.npcs)}</dd></div>` : ""}
        ${last.threads ? `<div><dt>Open threads</dt><dd>${esc(last.threads)}</dd></div>` : ""}
        ${num(last.xp) ? `<div><dt>XP</dt><dd>${num(last.xp).toLocaleString()}</dd></div>` : ""}
      </dl>
      <div class="row"><button class="btn ghost" data-act="dlg" data-k="session" data-id="${esc(last.id)}">Edit this recap</button>
      <button class="btn ghost danger-text" data-act="del-session" data-id="${esc(last.id)}">Delete</button></div>
    </section>` : `<section class="prev empty"><h2>No sessions logged yet</h2><p>After each game, write down what happened, who you met, what you found and what's still unresolved. It'll be waiting here next time.</p></section>`;
  return `${sampleBanner(c)}
  <div class="journal">
    <div class="row between">
      <button class="btn primary" data-act="dlg" data-k="session">Write a recap for session ${list.length ? num(list[0].num) + 1 : 1}</button>
      ${list.length > 1 ? `<label class="search"><span class="sr">Search recaps</span><input id="jq" data-q="journal" placeholder="Search recaps" value="${esc(S.journalQ)}" type="search"></label>` : ""}
    </div>
    ${hero}
    ${list.length > 1 ? `<h2 class="section-title">Earlier sessions</h2>` : ""}
    <div id="sessList">${journalList(c)}</div>
  </div>`;
}

/* ================================================================ HOMEBREW */
function hbSubtitle(h) {
  return [h.type || "Item", (h.rarity || "").toLowerCase()].filter(Boolean).join(", ") + (h.attune ? ` (requires attunement${h.attuneNote ? " by " + h.attuneNote : ""})` : "");
}
function hbBody(h) {
  const rows = [];
  if (h.dmg) rows.push(`**Damage:** ${h.dmg} ${h.dtype || ""}`.trim());
  if (h.props) rows.push(`**Properties:** ${h.props}`);
  if (num(h.bonus)) rows.push(`**Bonus:** ${sign(num(h.bonus))} to attack and damage rolls`);
  if (h.ac) rows.push(`**Armor class:** ${h.type === "Shield" ? "+" : ""}${h.ac}${h.acat && h.type !== "Shield" ? ` (${h.acat.toLowerCase()} armor)` : ""}`);
  if (num(h.acBonus)) rows.push(`**AC bonus:** ${sign(num(h.acBonus))}`);
  if (num(h.charges)) rows.push(`**Charges:** ${num(h.charges)}${h.recharge ? ` (regains ${h.recharge})` : ""}`);
  if (num(h.wt)) rows.push(`**Weight:** ${num(h.wt)} lb.`);
  if (h.value) rows.push(`**Value:** ${h.value}`);
  if (h.origin) rows.push(`**Acquired:** ${h.origin}`);
  if (h.source) rows.push(`**Book:** ${h.source}`);
  return rows.join("\n") + (h.desc ? "\n\n" + h.desc : "");
}
function hbGrid() {
  const q = S.hbQ.trim().toLowerCase();
  const all = homebrew();
  const list = q ? all.filter((h) => [h.name, h.type, h.desc, h.origin].join(" ").toLowerCase().includes(q)) : all;
  const c = active();
  const holders = (h) => chars().filter((ch) => (ch.inventory || []).some((i) => i.src === "hb" && i.ref === h.id)).map((ch) => ch.name);
  if (!list.length) return `<p class="muted">${q ? "No homebrew items match." : "No homebrew items yet."}</p>`;
  return `<div class="hb-grid">${list.map((h) => {
    const held = holders(h);
    const chips = [h.dmg && `${h.dmg} ${h.dtype || ""}`, num(h.bonus) && sign(num(h.bonus)) + " weapon", h.ac && `AC ${h.type === "Shield" ? "+" : ""}${h.ac}`, num(h.acBonus) && `${sign(num(h.acBonus))} AC`, num(h.charges) && `${num(h.charges)} charges`]
      .filter(Boolean).map((t) => `<span class="chip">${esc(t)}</span>`).join("");
    return `<article class="hb-card r-${esc((h.rarity || "unknown").toLowerCase().replace(/\s+/g, "-"))}">
      <p class="eyebrow">${esc(hbSubtitle(h))}</p>
      <h3>${esc(h.name)}</h3>
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      <p>${esc(excerpt(h.desc, 240))}</p>
      ${h.origin ? `<p class="muted small">Acquired: ${esc(h.origin)}</p>` : ""}
      ${held.length ? `<p class="muted small">Carried by ${esc(held.join(", "))}</p>` : ""}
      <div class="row">
        ${c ? `<button class="btn primary small" data-act="give-hb" data-id="${esc(h.id)}">Add to ${esc(c.name.split(" ")[0])}'s pack</button>` : ""}
        <button class="btn ghost small" data-act="dlg" data-k="hb" data-id="${esc(h.id)}">Edit</button>
        <button class="btn ghost small danger-text" data-act="del-hb" data-id="${esc(h.id)}">Delete</button>
      </div>
    </article>`;
  }).join("")}</div>`;
}
function viewHomebrew() {
  return `<div class="hbview">
    <div class="row between">
      <div><h2 class="section-title">Homebrew items</h2><p class="muted">Items your DM made up. They appear in the Rules search and can go into any character's inventory.</p></div>
      <button class="btn primary" data-act="dlg" data-k="hb">New homebrew item</button>
    </div>
    ${homebrew().length > 3 ? `<label class="search"><span class="sr">Search homebrew</span><input id="hq" type="search" data-q="hb" placeholder="Search homebrew" value="${esc(S.hbQ)}"></label>` : ""}
    <div id="hbGrid">${hbGrid()}</div>
  </div>`;
}

/* ================================================================ RULES */
const R = S.rules;
let rulesIndex = null;

function rulesEd() {
  return R.ed || active()?.edition || "2024";
}

function viewRules() {
  const ed = rulesEd();
  return `<div class="rules ${R.sel ? "has-sel" : ""}">
    <div class="rules-top">
      <label class="search grow"><span class="sr">Search the rules</span>
        <input id="rq" type="search" data-q="rules" placeholder="Search spells, items, monsters, rules…" value="${esc(R.q)}" autocomplete="off"></label>
      <div class="seg" role="group" aria-label="Rules edition">
        ${Object.entries(srd.EDITIONS).map(([k, v]) => `<button data-act="rules-ed" data-k="${k}" aria-pressed="${ed === k}">${v.label}</button>`).join("")}
      </div>
      <label class="inline">${`<input type="checkbox" id="rfull" data-act-change="rules-full" ${R.full ? "checked" : ""}>`} Search inside descriptions</label>
    </div>
    <div class="cats scroll" id="rcats">${rulesCats()}</div>
    <div class="rules-body">
      <div class="rlist" id="rlist"><p class="muted pad">Loading the ${esc(srd.EDITIONS[ed].long)}…</p></div>
      <article class="rdetail" id="rdetail">${R.sel ? `<p class="muted pad">Loading…</p>` : rulesWelcome(ed)}</article>
    </div>
  </div>`;
}

function rulesWelcome(ed) {
  return `<div class="rwelcome">
    <h2>The rules, at the table</h2>
    <p>Everything in the ${esc(srd.EDITIONS[ed].long)}: spells, equipment, magic items, monsters, classes, conditions and the core rules, plus your homebrew. Pick a category or search by name.</p>
    <p class="muted small">The SRD is the free, openly licensed part of the rules, so most subclasses, spells and feats from the other books aren't in it.</p>
    <h3>Rules from your other books</h3>
    <p>Add anything from books you own under <b>My books</b>: a spell, a subclass feature, a feat, a species, an item. It shows up in this search, can go on your spell list or in your pack, and features appear on your sheet once your class reaches that level. My books is private to you and saved with your characters.</p>
    <div class="row"><button class="btn primary" data-act="dlg" data-k="lib">Add from my books</button>
      <button class="btn ghost" data-act="rules-cat" data-cat="mybooks">Open My books</button></div>
  </div>`;
}

function rulesCats() {
  const counts = rulesIndex ? Object.fromEntries(rulesIndex.categories.map((c) => [c.id, c.count])) : {};
  const cats = (rulesIndex?.categories || []).map((c) => [c.id, c.label]);
  // Rules first, then the person's own books and homebrew, then the rest of the SRD.
  cats.splice(1, 0, ["mybooks", "My books"], ["homebrew", "Homebrew"]);
  counts.homebrew = homebrew().length;
  counts.mybooks = library().length;
  return cats.map(([id, label]) => `<button class="cat" data-act="rules-cat" data-cat="${id}" aria-pressed="${!R.q && R.cat === id}">${esc(label)} <small>${counts[id] ?? ""}</small></button>`).join("");
}

async function loadRulesAsync() {
  const ed = rulesEd();
  try {
    rulesIndex = await srd.loadIndex(ed);
  } catch (e) {
    const l = $("#rlist");
    if (l) l.innerHTML = `<p class="warn-text pad">Couldn't load the rules data (${esc(e.message)}). Check your connection and reopen this tab.</p>`;
    return;
  }
  if (S.tab !== "rules" || rulesEd() !== ed) return;
  const cats = $("#rcats");
  if (cats) cats.innerHTML = rulesCats();
  await renderRulesList();
  if (R.sel) renderRulesDetail();
}

async function rulesEntries() {
  const ed = rulesEd();
  const q = R.q.trim().toLowerCase();
  const hbEntries = homebrew().map((h) => ({ cat: "homebrew", id: h.id, n: h.name, s: hbSubtitle(h), sc: srd.score(h.name, q) }));
  const libEntries = library().map((e) => ({ cat: "mybooks", id: e.id, n: e.name, s: libSubtitle(e), sc: srd.score(e.name, q) }));
  if (q) {
    let list;
    if (R.full) {
      list = await srd.searchText(ed, q, (d, n) => { R.busy = `Searching ${d} of ${n} sections…`; const l = $("#rlist"); if (l) l.innerHTML = `<p class="muted pad">${R.busy}</p>`; });
      hbEntries.forEach((h) => { if (h.sc < 0) { const rec = homebrew().find((x) => x.id === h.id); if (hbBody(rec).toLowerCase().includes(q)) h.sc = 5; } });
      libEntries.forEach((h) => { if (h.sc < 0 && libBody(libEntry(h.id) || {}).toLowerCase().includes(q)) h.sc = 5; });
    } else list = await srd.searchNames(ed, q);
    return [...libEntries.filter((h) => h.sc >= 0), ...hbEntries.filter((h) => h.sc >= 0), ...list].sort((a, b) => a.sc - b.sc || a.n.localeCompare(b.n));
  }
  if (R.cat === "homebrew") return hbEntries;
  if (R.cat === "mybooks") return libEntries;
  let list = (rulesIndex[R.cat] || []).map(([id, n, s]) => ({ cat: R.cat, id, n, s }));
  const needX = (R.cat === "spells" && (R.fLvl !== "" || R.fCls)) || (R.cat === "magic-items" && R.fRar) || (R.cat === "equipment" && R.fKind);
  if (needX) {
    const { byId } = await srd.loadCat(ed, R.cat);
    list = list.filter((e) => {
      const x = byId.get(e.id)?.x || {};
      if (R.cat === "spells") return (R.fLvl === "" || String(x.lvl) === R.fLvl) && (!R.fCls || (x.classes || []).includes(R.fCls));
      if (R.cat === "magic-items") return (x.rarity || "").toLowerCase().startsWith(R.fRar);
      if (R.cat === "equipment") return x.kind === R.fKind;
      return true;
    });
  }
  return list;
}

function rulesFilters() {
  if (R.q) return "";
  if (R.cat === "spells") {
    return `<div class="filters"><label>Level <select data-rf="fLvl"><option value="">Any</option>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `<option value="${l}" ${R.fLvl === String(l) ? "selected" : ""}>${l === 0 ? "Cantrip" : l}</option>`).join("")}</select></label>
      <label>Class <select data-rf="fCls"><option value="">Any</option>${G.CLASS_NAMES.filter((n) => G.classInfo(n).spell && n !== "Artificer").map((n) => `<option ${R.fCls === n ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>`;
  }
  if (R.cat === "magic-items") {
    return `<div class="filters"><label>Rarity <select data-rf="fRar"><option value="">Any</option>${["common", "uncommon", "rare", "very rare", "legendary", "artifact", "varies"].map((r) => `<option value="${r === "varies" ? "rarity varies" : r}" ${R.fRar === (r === "varies" ? "rarity varies" : r) ? "selected" : ""}>${r[0].toUpperCase() + r.slice(1)}</option>`).join("")}</select></label></div>`;
  }
  if (R.cat === "equipment") {
    return `<div class="filters"><label>Type <select data-rf="fKind"><option value="">Any</option>${[["weapon", "Weapons"], ["armor", "Armor and shields"], ["gear", "Adventuring gear"], ["tool", "Tools"], ["mount", "Mounts and vehicles"]].map(([k, n]) => `<option value="${k}" ${R.fKind === k ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>`;
  }
  return "";
}

let rulesSeq = 0;
async function renderRulesList() {
  const seq = ++rulesSeq;
  const l = $("#rlist");
  if (!l || !rulesIndex) return;
  let list;
  try {
    list = await rulesEntries();
  } catch (e) {
    if (seq === rulesSeq && $("#rlist")) $("#rlist").innerHTML = `<p class="warn-text pad">Couldn't load that section (${esc(e.message)}).</p>`;
    return;
  }
  if (seq !== rulesSeq || !$("#rlist")) return;
  const labels = Object.fromEntries([...rulesIndex.categories.map((c) => [c.id, c.label]), ["homebrew", "Homebrew"], ["mybooks", "My books"]]);
  const shown = list.slice(0, 400);
  const note = R.cat === "rules" && !R.q && rulesIndex.rulesEdition !== rulesEd() ? `<p class="muted small pad">The open 2024 data doesn't include the rules chapters yet, so these are from the 2014 SRD.</p>` : "";
  const libTop = R.cat === "mybooks" && !R.q ? `<div class="pad lib-top"><button class="btn primary small" data-act="dlg" data-k="lib">Add from my books</button>
    ${list.length ? "" : `<p class="muted small">Type in spells, subclass features, feats and more from books you own. Only you can see them.</p>`}</div>` : "";
  $("#rlist").innerHTML = `${rulesFilters()}${note}${libTop}
    <p class="muted small pad">${list.length ? `${list.length.toLocaleString()} ${list.length === 1 ? "entry" : "entries"}${list.length > shown.length ? ", showing the first 400" : ""}` : R.cat === "mybooks" && !R.q ? "Nothing in My books yet." : R.q ? `Nothing named “${esc(R.q)}”.${R.full ? "" : " Try “Search inside descriptions”."}` : "Nothing here yet."}</p>
    <ul class="rl">${shown.map((e) => `<li><button data-act="rules-sel" data-cat="${esc(e.cat)}" data-id="${esc(e.id)}" aria-current="${R.sel && R.sel.cat === e.cat && R.sel.id === e.id}">
      <b>${esc(e.n)}</b><small>${R.q ? `<span class="tag">${esc(labels[e.cat] || e.cat)}</span> ` : ""}${esc(e.s)}</small></button></li>`).join("")}</ul>`;
}

async function renderRulesDetail() {
  const d = $("#rdetail");
  if (!d) return;
  if (!R.sel) { d.innerHTML = rulesWelcome(rulesEd()); return; }
  const { cat, id } = R.sel;
  let rec;
  if (cat === "homebrew") {
    const h = homebrew().find((x) => x.id === id);
    rec = h && { id: h.id, n: h.name, s: hbSubtitle(h), b: hbBody(h), x: { kind: "hb" } };
  } else if (cat === "mybooks") {
    const e = libEntry(id);
    rec = e && { id: e.id, n: e.name, s: libSubtitle(e), b: libBody(e), x: { kind: e.kind } };
  } else {
    try { rec = await srd.getRecord(rulesEd(), cat, id); } catch (e) { d.innerHTML = `<p class="warn-text pad">${esc(e.message)}</p>`; return; }
  }
  if (!R.sel || R.sel.id !== id || !$("#rdetail")) return;
  if (!rec) { d.innerHTML = `<p class="muted pad">That entry isn't in the ${esc(srd.EDITIONS[rulesEd()].long)}.</p>`; return; }
  const c = active();
  let actions = "";
  if (c) {
    const first = esc(c.name.split(" ")[0]);
    if (cat === "spells") {
      const has = (c.spells || []).some((s) => s.ref === rec.id);
      actions = has ? `<span class="muted small">Already in ${first}'s spells</span>` : `<button class="btn primary small" data-act="add-spell" data-id="${esc(rec.id)}">Add to ${first}'s spells</button>`;
    } else if (cat === "equipment" || cat === "magic-items") {
      actions = `<button class="btn primary small" data-act="add-item" data-cat="${cat}" data-id="${esc(rec.id)}">Add to ${first}'s inventory</button>`;
    } else if (cat === "homebrew") {
      actions = `<button class="btn primary small" data-act="give-hb" data-id="${esc(rec.id)}">Add to ${first}'s inventory</button>`;
    } else if (cat === "mybooks") {
      actions = libActions(c, libEntry(id));
    } else if (cat === "conditions" && G.CONDITIONS.includes(rec.n)) {
      const on = (c.conditions || []).includes(rec.n);
      actions = `<button class="btn ${on ? "ghost" : "primary"} small" data-act="cond" data-k="${esc(rec.n)}">${on ? `Clear ${esc(rec.n)} from ${first}` : `Mark ${first} as ${esc(rec.n)}`}</button>`;
    }
  }
  d.innerHTML = `<button class="btn ghost small back" data-act="rules-back">Back to the list</button>
    <p class="eyebrow">${esc(rec.s)}</p><h2>${esc(rec.n)}</h2>
    ${actions || cat === "mybooks" ? `<div class="row">${actions}${cat === "mybooks" ? `<button class="btn ghost small" data-act="dlg" data-k="lib" data-id="${esc(rec.id)}">Edit</button>` : ""}</div>` : ""}
    <div class="prose">${md(rec.b)}</div>
    <p class="muted small src">${cat === "mybooks" ? "From your own book, in My books. Only you can see this." : cat === "homebrew" ? "Homebrew" : esc(srd.EDITIONS[cat === "rules" ? rulesIndex?.rulesEdition || rulesEd() : rulesEd()].long)}</p>`;
}

/** Buttons for a My books entry: put it on the character where that makes sense. */
function libActions(c, e) {
  if (!c || !e) return "";
  const first = esc(c.name.split(" ")[0]);
  if (e.kind === "spell") {
    return (c.spells || []).some((s) => s.src === "lib" && s.ref === e.id) ? `<span class="muted small">In ${first}'s spells</span>`
      : `<button class="btn primary small" data-act="add-lib-spell" data-id="${esc(e.id)}">Add to ${first}'s spells</button>`;
  }
  if (e.kind === "item") return `<button class="btn primary small" data-act="add-lib-item" data-id="${esc(e.id)}">Add to ${first}'s inventory</button>`;
  if (e.kind === "feat") {
    return (c.feats || []).includes(e.id) ? `<button class="btn ghost small" data-act="feat-off" data-id="${esc(e.id)}">Take it off ${first}'s sheet</button>`
      : `<button class="btn primary small" data-act="feat-on" data-id="${esc(e.id)}">${first} has this feat</button>`;
  }
  if (e.kind === "feature" || e.kind === "species" || e.kind === "background") {
    return libForChar(c).includes(e) ? `<span class="muted small">Shown on ${first}'s sheet</span>` : "";
  }
  return "";
}

const VIEWS = { sheet: viewSheet, spells: viewSpells, inventory: viewInventory, journal: viewJournal, homebrew: viewHomebrew, rules: viewRules };

/* ================================================================ dialogs */
const dlg = $("#dlg");
const dlgBody = $("#dlgBody");

function openDlg(state) {
  S.dlg = state;
  renderDlg();
  if (!dlg.open) {
    try { dlg.showModal(); } catch { dlg.setAttribute("open", ""); }
  }
  const f = dlg.querySelector("[autofocus]");
  if (f) f.focus();
}
function closeDlg() {
  S.dlg = null;
  if (dlg.open) dlg.close();
  dlgBody.innerHTML = "";
  render();
}
dlg.addEventListener("close", () => {
  if (!S.dlg) return;
  S.dlg = null;
  dlgBody.innerHTML = "";
  render();
});
dlg.addEventListener("click", (e) => { if (e.target === dlg) closeDlg(); });

function renderDlg() {
  if (!S.dlg) return;
  const ae = document.activeElement;
  const id = ae && dlg.contains(ae) ? ae.id : null;
  dlgBody.innerHTML = `<button class="dlg-x" data-act="close-dlg" aria-label="Close">×</button>` + DIALOGS[S.dlg.kind](S.dlg);
  if (id && document.getElementById(id)) document.getElementById(id).focus();
  if (S.dlg.after) S.dlg.after();
}

const field = (label, html, cls = "") => `<label class="${cls}">${label}${html}</label>`;
const today = todayLocal;

const DIALOGS = {
  confirm: (d) => `<h2>${esc(d.title)}</h2><p>${esc(d.text)}</p>
    <div class="row end"><button class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn danger" data-act="confirm-yes" autofocus>${esc(d.yes || "Delete")}</button></div>`,

  chars: () => {
    const list = chars();
    const cur = active();
    return `<h2>Characters</h2>
      <ul class="char-list">${list.map((c) => `<li class="${cur && cur.id === c.id ? "cur" : ""}">
        <button class="char-pick" data-act="switch-char" data-id="${esc(c.id)}"><b>${esc(c.name)}</b>
          <small>Level ${G.totalLevel(c)} ${esc(c.species)} ${classLine(c)} · ${esc(srd.EDITIONS[c.edition]?.label || "")}${c.sample ? " · sample" : ""}</small></button>
        <button class="x" data-act="delete-char" data-id="${esc(c.id)}" aria-label="Delete ${esc(c.name)}">×</button></li>`).join("")}</ul>
      <div class="row"><button class="btn primary" data-act="dlg" data-k="newchar">New character</button></div>
      <h3 class="mini">Backups</h3>
      <p class="muted small">${store.status().mode === "cloud" ? "Your characters are saved to your account and follow you between devices." : store.status().mode === "local" ? "Your characters are saved in this browser only. Export a backup now and then so you don't lose them." : "Saving isn't available here, so export a backup before you leave."}</p>
      <div class="row"><button class="btn ghost" data-act="export">Export backup</button><button class="btn ghost" data-act="copy-backup">Copy backup text</button><button class="btn ghost" data-act="import">Import backup</button></div>
      <p class="muted small" id="backupMsg"></p>`;
  },

  newchar: (d) => {
    const ed = d.ed || "2024";
    const f = d.f || {};
    return `<h2>New character</h2>
    <form data-form="newchar" class="form">
      ${field("Name", `<input name="name" required autofocus placeholder="Wren Ashdown" autocomplete="off">`)}
      <fieldset class="seg-field"><legend>Rules edition</legend>
        ${Object.entries(srd.EDITIONS).map(([k, v]) => `<label class="radio"><input type="radio" name="edition" value="${k}" ${ed === k ? "checked" : ""} data-act-change="nc"> ${v.long}</label>`).join("")}
      </fieldset>
      <div class="cls-pick">
        ${field("Class", classSelect("nc-cls", `name="cls" data-act-change="nc"`, f.cls === OTHER ? "" : f.cls, f.cls === OTHER)
          + (f.cls === OTHER ? `<input id="nc-cls-t" name="clsOther" required placeholder="Class name" aria-label="Class name" autocomplete="off" data-nc value="${esc(f.clsOther || "")}">` : ""))}
        ${field("Level", `<input id="nc-level" name="level" inputmode="numeric" value="${esc(f.level ?? 1)}" data-nc>`)}
        <label class="span" id="nc-sw">${newCharSub(d)}</label>
      </div>
      <div class="grid2">
        ${field(ed === "2024" ? "Species" : "Race", `<input name="species" list="dlSpecies" placeholder="Halfling" autocomplete="off">`)}
        ${field("Background", `<input name="background" list="dlBackgrounds" placeholder="Criminal" autocomplete="off">`)}
      </div>
      <fieldset><legend>Ability scores</legend><div class="grid6">
        ${G.ABILITIES.map(([k, n]) => field(G.ABBR[k], `<input name="${k}" inputmode="numeric" value="10" aria-label="${n}">`)).join("")}
      </div><p class="muted small">Standard array: 15, 14, 13, 12, 10, 8. Include bonuses from your species or background.</p></fieldset>
      <datalist id="dlSpecies"></datalist><datalist id="dlBackgrounds"></datalist>
      <div class="row end"><button type="button" class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn primary">Create character</button></div>
    </form>`;
  },

  details: () => {
    const c = active();
    const classes = c.classes.map((k, i) => `<div class="cls-row">
        ${field("Class", classSelect("dc-c" + i, `data-act-change="dc-cls" data-i="${i}"`, k.name, k.other)
          + (k.other || (k.name.trim() && !officialClass(k.name)) ? inp("dc-n" + i, "name", k.name, { s: "cls:" + i, ph: "Class name", label: "Class name" }) : ""))}
        ${field("Level", inp("dc-l" + i, "level", k.level, { s: "cls:" + i, t: "num", num: true }))}
        ${field("Hit die", `<select id="dc-h${i}" data-f="hd" data-t="num" data-s="cls:${i}">${[6, 8, 10, 12].map((h) => `<option value="${h}" ${num(k.hd) === h ? "selected" : ""}>d${h}</option>`).join("")}</select>`)}
        ${c.classes.length > 1 ? `<button class="x" data-act="del-class" data-i="${i}" aria-label="Remove class">×</button>` : `<span></span>`}
        <label class="span" id="dc-sw${i}">${detailsSub(c, i)}</label>
      </div>`).join("");
    return `<h2>Character details</h2>
      <div class="form">
        <div class="grid2">${field("Name", inp("dName", "name", c.name))}${field("Player", inp("dPlayer", "player", c.player))}</div>
        <fieldset><legend>Class and level</legend>${classes}
          <button class="btn ghost small" data-act="add-class">Add a class (multiclass)</button></fieldset>
        <div class="grid2">
          ${field(c.edition === "2024" ? "Species" : "Race", inp("dSp", "species", c.species))}
          ${field("Background", inp("dBg", "background", c.background))}
          ${field("Alignment", inp("dAl", "alignment", c.alignment, { ph: "Chaotic good" }))}
          ${field("Experience points", inp("dXp", "xp", c.xp, { t: "num", num: true }))}
        </div>
        <fieldset class="seg-field"><legend>Rules edition</legend>
          ${Object.entries(srd.EDITIONS).map(([k, v]) => `<label class="radio"><input type="radio" name="ded" data-f="edition" value="${k}" ${c.edition === k ? "checked" : ""}> ${v.long}</label>`).join("")}
        </fieldset>
        <p class="muted small">Changes save as you type. Changing a class's level doesn't change your max HP or spell slots by itself: use “Use it” under Hit points and “Fill slots from class levels” on the Spells tab.</p>
        <div class="row end"><button class="btn primary" data-act="close-dlg">Done</button></div>
      </div>`;
  },

  session: (d) => {
    const c = active();
    const s = d.id ? sessionsOf(c.id).find((x) => x.id === d.id) : null;
    const nextNum = (sessionsOf(c.id)[0]?.num | 0) + 1;
    return `<h2>${s ? "Edit recap" : "What happened last game?"}</h2>
    <form data-form="session" class="form">
      <div class="grid3">
        ${field("Session", `<input name="num" inputmode="numeric" value="${esc(s ? s.num : nextNum)}">`)}
        ${field("Date played", `<input name="date" type="date" value="${esc(s ? s.date : today())}">`)}
        ${field("XP earned", `<input name="xp" inputmode="numeric" value="${esc(s ? s.xp || "" : "")}" placeholder="0">`)}
      </div>
      ${field("Title", `<input name="title" value="${esc(s ? s.title : "")}" placeholder="The Bell Under Saltmere" ${s ? "" : "autofocus"}>`)}
      ${field("Recap", `<textarea name="recap" rows="8" class="tall" placeholder="Where you went, what you fought, what you found out…">${esc(s ? s.recap : "")}</textarea>`)}
      ${field("Loot and rewards", `<textarea name="loot" rows="2" placeholder="Gold, items, favours owed">${esc(s ? s.loot : "")}</textarea>`)}
      ${field("People met", `<textarea name="npcs" rows="2" placeholder="Names and who they are">${esc(s ? s.npcs : "")}</textarea>`)}
      ${field("Open threads", `<textarea name="threads" rows="2" placeholder="Unfinished business, plans for next time">${esc(s ? s.threads : "")}</textarea>`)}
      ${s ? "" : `<label class="inline"><input type="checkbox" name="addxp" checked> Add the XP to ${esc(c.name)}'s total</label>`}
      <p class="muted small">Got a homebrew item? Add it under Homebrew and mention it in the loot.</p>
      <div class="row end"><button type="button" class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn primary">${s ? "Save recap" : "Add recap"}</button></div>
    </form>`;
  },

  hb: (d) => {
    const h = d.id ? homebrew().find((x) => x.id === d.id) : {};
    const c = active();
    const type = d.type || h.type || "Wondrous item";
    const opt = (list, v) => list.map((o) => `<option ${o === v ? "selected" : ""}>${o}</option>`).join("");
    const sessions = c ? sessionsOf(c.id) : [];
    return `<h2>${d.id ? "Edit homebrew item" : "New homebrew item"}</h2>
    <form data-form="hb" class="form" data-type="${esc(type.toLowerCase())}">
      ${field("Name", `<input name="name" required value="${esc(h.name)}" ${d.id ? "" : "autofocus"} autocomplete="off" placeholder="Lantern of the Quiet Moth">`)}
      <div class="grid3">
        ${field("Type", `<select name="type" data-act-change="hb-type">${opt(["Weapon", "Armor", "Shield", "Wondrous item", "Potion", "Ring", "Rod", "Scroll", "Staff", "Wand", "Ammunition", "Gear", "Other"], type)}</select>`)}
        ${field("Rarity", `<select name="rarity">${opt(["Common", "Uncommon", "Rare", "Very rare", "Legendary", "Artifact", "Unknown"], h.rarity || "Uncommon")}</select>`)}
        <label class="inline tight"><input type="checkbox" name="attune" ${h.attune ? "checked" : ""}> Requires attunement</label>
      </div>
      ${field("Attunement restriction (optional)", `<input name="attuneNote" value="${esc(h.attuneNote)}" placeholder="a wizard">`)}
      ${field("What it does", `<textarea name="desc" rows="6" class="tall" placeholder="Describe the item and its powers in your DM's words.">${esc(h.desc)}</textarea>`)}
      <fieldset class="only-weapon"><legend>Weapon</legend><div class="grid4">
        ${field("Damage dice", `<input name="dmg" value="${esc(h.dmg)}" placeholder="1d8">`)}
        ${field("Damage type", `<input name="dtype" list="dlDmg" value="${esc(h.dtype)}" placeholder="Slashing">`)}
        ${field("Attack and damage bonus", `<input name="bonus" type="number" value="${esc(h.bonus ?? "")}" placeholder="0">`)}
        ${field("Properties", `<input name="props" value="${esc(h.props)}" placeholder="Finesse, Light">`)}
      </div><p class="muted small">Add “Ranged” to the properties for bows and slings so the attack uses Dexterity.</p></fieldset>
      <fieldset class="only-armor"><legend>Armor</legend><div class="grid3">
        ${field("Base AC", `<input name="ac" type="number" value="${esc(h.ac ?? "")}" placeholder="${type === "Shield" ? "2" : "14"}">`)}
        ${type === "Shield" ? "" : field("Armor type", `<select name="acat">${opt(["Light", "Medium", "Heavy"], h.acat || "Medium")}</select>`)}
      </div></fieldset>
      <div class="grid4">
        ${field("Bonus to AC", `<input name="acBonus" type="number" value="${esc(h.acBonus ?? "")}" placeholder="0">`)}
        ${field("Charges", `<input name="charges" inputmode="numeric" value="${esc(h.charges ?? "")}" placeholder="0">`)}
        ${field("Recharge", `<input name="recharge" value="${esc(h.recharge)}" placeholder="1d6 at dawn">`)}
        ${field("Weight (lb.)", `<input name="wt" inputmode="decimal" value="${esc(h.wt ?? "")}" placeholder="0">`)}
      </div>
      <div class="grid2">
        ${field("Value", `<input name="value" value="${esc(h.value)}" placeholder="Priceless, 500 gp…">`)}
        ${field("Where it came from", `<input name="origin" list="dlSess" value="${esc(h.origin)}" placeholder="Reward from the Abbot, session 4">`)}
      </div>
      ${field("Book (if it's from one)", `<input name="source" list="dlBooks2" value="${esc(h.source)}" placeholder="Leave empty for homebrew" autocomplete="off">`)}
      <datalist id="dlBooks2">${LIB_BOOKS.map((b) => `<option value="${esc(b)}">`).join("")}</datalist>
      <datalist id="dlSess">${sessions.map((s) => `<option value="Session ${esc(s.num)}: ${esc(s.title)}">`).join("")}</datalist>
      <datalist id="dlDmg">${["Acid", "Bludgeoning", "Cold", "Fire", "Force", "Lightning", "Necrotic", "Piercing", "Poison", "Psychic", "Radiant", "Slashing", "Thunder"].map((n) => `<option value="${n}">`).join("")}</datalist>
      ${!d.id && c ? `<label class="inline"><input type="checkbox" name="give" checked> Put it in ${esc(c.name)}'s inventory</label>` : ""}
      <div class="row end"><button type="button" class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn primary">${d.id ? "Save item" : "Create item"}</button></div>
    </form>`;
  },

  lib: (d) => {
    const e = d.id ? libEntry(d.id) || {} : { kind: d.kindPre || "spell", cls: d.cls || "", sub: d.sub || "" };
    const kind = d.kind2 || e.kind || "spell";
    const opt = (list, v) => list.map(([k, n]) => `<option value="${esc(k)}" ${String(k) === String(v) ? "selected" : ""}>${esc(n)}</option>`).join("");
    const pair = (l) => l.map((x) => [x, x]);
    const cls = d.cls2 ?? e.cls ?? "";
    return `<h2>${d.id ? "Edit" : "Add from my books"}</h2>
    <p class="muted small">Type it in from a book you own. It's private to you, saved with your characters and included in backups.</p>
    <form data-form="lib" class="form" data-kind="${esc(kind)}">
      <div class="grid2">
        ${field("What is it?", `<select name="kind" data-act-change="lib-kind">${opt(LIB_KINDS, kind)}</select>`)}
        ${field("Name", `<input name="name" required value="${esc(e.name)}" autocomplete="off" ${d.id ? "" : "autofocus"}>`)}
      </div>
      <div class="grid-src">
        ${field("Book", `<input name="source" list="dlBooks" value="${esc(e.source)}" placeholder="Xanathar's Guide to Everything" autocomplete="off">`)}
        ${field("Page", `<input name="page" inputmode="numeric" value="${esc(e.page)}">`)}
      </div>
      <fieldset class="only-spell"><legend>Spell</legend>
        <div class="grid4">
          ${field("Level", `<select name="lvl">${opt([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => [l, l ? l : "Cantrip"]), num(e.lvl))}</select>`)}
          ${field("School", `<select name="school">${opt([["", "—"], ...pair(SCHOOLS)], e.school || "")}</select>`)}
          ${field("Casting time", `<input name="ct" value="${esc(e.ct ?? "1 action")}">`)}
          ${field("Range", `<input name="range" value="${esc(e.range)}" placeholder="60 feet">`)}
          ${field("Components", `<input name="comps" value="${esc(e.comps)}" placeholder="V, S, M">`)}
          ${field("Duration", `<input name="dur" value="${esc(e.dur ?? "Instantaneous")}">`)}
          ${field("Classes", `<input name="classes" value="${esc(e.classes)}" placeholder="Sorcerer, Wizard">`, "span2")}
        </div>
        <div class="row"><label class="inline"><input type="checkbox" name="conc" ${e.conc ? "checked" : ""}> Concentration</label><label class="inline"><input type="checkbox" name="rit" ${e.rit ? "checked" : ""}> Ritual</label></div>
      </fieldset>
      <fieldset class="only-feature"><legend>Who gets it</legend>
        <div class="grid3">
          ${field("Class", `<select name="cls" data-act-change="lib-cls"><option value="">Choose a class</option>${opt(pair(G.CLASS_NAMES), cls)}</select>`)}
          ${field("Subclass (if any)", `<input name="sub" list="dlLibSub" value="${esc(e.sub)}" autocomplete="off" placeholder="Leave empty for the base class">`)}
          ${field("Class level", `<input name="lvl2" inputmode="numeric" value="${esc(e.kind === "feature" ? e.lvl ?? "" : "")}" placeholder="3">`)}
        </div>
        <span class="field-msg" id="lib-sub-msg"></span>
        <datalist id="dlLibSub">${SC.subclassesFor(cls, active()?.edition || "2024").map((x) => `<option value="${esc(x.name)}">`).join("")}</datalist>
      </fieldset>
      <p class="only-item muted small">Need a weapon or armor with its bonuses worked out on your sheet? Make it under Homebrew instead and put the book in “Book”.</p>
      ${field("Text", `<textarea name="text" rows="8" class="tall" placeholder="What it says, in the book's words or your own. **Bold**, *italic* and - lists work.">${esc(e.text)}</textarea>`)}
      <datalist id="dlBooks">${LIB_BOOKS.map((b) => `<option value="${esc(b)}">`).join("")}</datalist>
      <div class="row between">
        ${d.id ? `<button type="button" class="btn ghost danger-text" data-act="del-lib" data-id="${esc(d.id)}">Delete</button>` : "<span></span>"}
        <span class="row"><button type="button" class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn primary">${d.id ? "Save" : "Add to My books"}</button></span>
      </div>
    </form>`;
  },

  libview: (d) => {
    const e = libEntry(d.id);
    if (!e) return `<p>That entry was deleted from My books.</p>`;
    const c = active();
    return `<p class="eyebrow">${esc(libSubtitle(e))}</p><h2>${esc(e.name)}</h2>
      <div class="prose">${md(libBody(e)) || `<p class="muted">No text yet.</p>`}</div>
      <div class="row between"><span class="row">${libActions(c, e)}</span>
        <span class="row"><button class="btn ghost" data-act="dlg" data-k="lib" data-id="${esc(e.id)}">Edit</button><button class="btn primary" data-act="close-dlg">Done</button></span></div>`;
  },

  customitem: () => `<h2>Add an item</h2>
    <form data-form="customitem" class="form">
      ${field("Name", `<input name="name" required autofocus autocomplete="off" placeholder="Letter from Brother Aldous">`)}
      <div class="grid3">${field("Quantity", `<input name="qty" inputmode="numeric" value="1">`)}${field("Weight each (lb.)", `<input name="wt" inputmode="decimal" placeholder="0">`)}${field("Value", `<input name="value" placeholder="—">`)}</div>
      ${field("Notes", `<textarea name="notes" rows="3"></textarea>`)}
      <div class="row end"><button type="button" class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn primary">Add item</button></div>
    </form>`,

  customspell: () => `<h2>Add a custom spell</h2>
    <form data-form="customspell" class="form">
      ${field("Name", `<input name="name" required autofocus autocomplete="off">`)}
      <div class="grid4">${field("Level", `<select name="lvl">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `<option value="${l}">${l ? l : "Cantrip"}</option>`).join("")}</select>`)}
        ${field("Casting time", `<input name="ct" value="1 action">`)}${field("Range", `<input name="range" placeholder="60 feet">`)}${field("Duration", `<input name="dur" value="Instantaneous">`)}</div>
      <div class="row"><label class="inline"><input type="checkbox" name="conc"> Concentration</label><label class="inline"><input type="checkbox" name="rit"> Ritual</label></div>
      ${field("Description", `<textarea name="desc" rows="6"></textarea>`)}
      <div class="row end"><button type="button" class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn primary">Add spell</button></div>
    </form>`,

  addattack: () => `<h2>Add a custom attack</h2>
    <form data-form="attack" class="form">
      ${field("Name", `<input name="name" required autofocus autocomplete="off" placeholder="Unarmed strike, Fire Bolt…">`)}
      <div class="grid2">${field("To-hit bonus", `<input name="hit" type="number" value="${active() ? G.profBonus(active()) + G.abilityMod(active(), "str") : 0}">`)}${field("Damage", `<input name="dmg" placeholder="1d10">`)}</div>
      <div class="row end"><button type="button" class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn primary">Add attack</button></div>
    </form>`,

  item: (d) => {
    const c = active();
    const it = c.inventory.find((i) => i.uid === d.id);
    if (!it) return `<p>That item is gone.</p>`;
    const s = G.itemStats(it, homebrew());
    const scope = "inv:" + it.uid;
    return `<p class="eyebrow">${esc(invSub(it, homebrew()))}</p><h2>${esc(it.name)}</h2>
      <div class="form">
        <div class="grid3">
          ${field("Quantity", inp("di-q", "qty", it.qty, { s: scope, t: "num", num: true }))}
          ${it.src === "custom" ? field("Weight each (lb.)", inp("di-w", "wt", it.wt, { s: scope, t: "num", im: "decimal" })) : ""}
          ${s.kind === "weapon" ? field("Extra attack and damage bonus", inp("di-b", "bonus", it.bonus, { s: scope, t: "num", type: "number" })) : ""}
          ${field("Charges (max)", inp("di-c", "charges.max", it.charges?.max ?? "", { s: scope, t: "num", num: true }))}
        </div>
        ${s.kind === "weapon" ? `<label class="inline">${chk("di-p", "prof", it.prof !== false, { s: scope })} Proficient with this weapon</label>` : ""}
        ${s.kind !== "weapon" && s.kind !== "armor" ? `<label class="inline">${chk("di-a", "attune", it.attune || s.attune, { s: scope })} Requires attunement</label>` : ""}
        ${field("Notes", area("di-n", "notes", it.notes, { s: scope, rows: 3, ph: "Engravings, who gave it to you, how many charges are left…" }))}
      </div>
      <div class="prose" id="dlgRec"><p class="muted">Loading…</p></div>
      <div class="row between"><button class="btn ghost danger-text" data-act="del-item" data-id="${esc(it.uid)}">Remove from inventory</button><button class="btn primary" data-act="close-dlg">Done</button></div>`;
  },

  spell: (d) => {
    const c = active();
    const sp = c.spells.find((x) => x.uid === d.id);
    if (!sp) return `<p>That spell is gone.</p>`;
    const meta = `${num(sp.lvl) ? `Level ${sp.lvl}` : "Cantrip"}${sp.school ? " " + sp.school : ""}${sp.rit ? " (ritual)" : ""}`;
    return `<p class="eyebrow">${esc(meta)}</p><h2>${esc(sp.name)}</h2>
      <div class="prose" id="dlgRec"><p class="muted">Loading…</p></div>
      ${field("Your notes", area("ds-n", "notes", sp.notes, { s: "spell:" + sp.uid, rows: 2 }))}
      <div class="row between"><button class="btn ghost danger-text" data-act="del-spell" data-id="${esc(sp.uid)}">Remove spell</button>
      <span class="row">${num(sp.lvl) ? `<button class="btn ghost" data-act="dlg" data-k="cast" data-id="${esc(sp.uid)}">Cast</button>` : ""}<button class="btn primary" data-act="close-dlg">Done</button></span></div>`;
  },

  cast: (d) => {
    const c = active();
    const sp = c.spells.find((x) => x.uid === d.id);
    const lvl = num(sp?.lvl);
    const opts = c.slots.map((s, i) => ({ i, lvl: i + 1, left: num(s.max) - num(s.used) })).filter((o) => o.lvl >= lvl && o.left > 0);
    const pactOk = num(c.pact.max) - num(c.pact.used) > 0 && num(c.pact.lvl) >= lvl;
    return `<h2>Cast ${esc(sp.name)}</h2>
      <p class="muted">${sp.conc ? "Needs concentration: casting it will replace anything you're concentrating on. " : ""}Pick the slot to spend.</p>
      <div class="cast-opts">
        ${opts.map((o) => `<button class="btn ${o.lvl === lvl ? "primary" : "ghost"}" data-act="cast" data-id="${esc(sp.uid)}" data-slot="${o.i}">${ordinal(o.lvl)}-level slot <small>${o.left} left</small></button>`).join("")}
        ${pactOk ? `<button class="btn primary" data-act="cast" data-id="${esc(sp.uid)}" data-slot="pact">Pact slot (${ordinal(num(c.pact.lvl))}) <small>${num(c.pact.max) - num(c.pact.used)} left</small></button>` : ""}
        ${sp.rit ? `<button class="btn ghost" data-act="cast" data-id="${esc(sp.uid)}" data-slot="ritual">As a ritual (no slot, +10 minutes)</button>` : ""}
        <button class="btn ghost" data-act="cast" data-id="${esc(sp.uid)}" data-slot="free">Without a slot (item, feature…)</button>
      </div>
      ${!opts.length && !pactOk ? `<p class="warn-text">No ${ordinal(lvl)}-level or higher slots left.</p>` : ""}`;
  },

  shortrest: () => {
    const c = active();
    const pools = G.hitDice(c);
    const con = G.abilityMod(c, "con");
    return `<h2>Short rest</h2>
      <p>Spend hit dice to heal. Each one heals the roll ${con >= 0 ? "plus" : "minus"} your Constitution modifier (${sign(con)}).</p>
      <p class="hpline">Hit points: <b>${num(c.hp.cur)}</b> of ${num(c.hp.max)}</p>
      <div class="row">${Object.entries(pools).map(([d, p]) => `<button class="btn primary" data-act="spend-hd" data-d="${d}" ${p.max - p.used <= 0 ? "disabled" : ""}>Spend a d${d} <small>${p.max - p.used} left</small></button>`).join("")}</div>
      ${num(c.pact.max) ? `<p class="muted small">Finishing the rest restores your Pact Magic slots.</p>` : ""}
      <div class="row end"><button class="btn primary" data-act="finish-short">Finish short rest</button></div>`;
  },

  pick: (d) => {
    const c = active();
    const mode = d.mode;
    return `<h2>${mode === "spells" ? "Add spells" : "Add items"}</h2>
      <p class="muted small">From the ${esc(srd.EDITIONS[c.edition].long)}${mode === "items" ? " and your homebrew" : ""}.</p>
      <div class="pick-top">
        <label class="search grow"><span class="sr">Search</span><input id="pq" type="search" data-q="pick" value="${esc(d.q || "")}" placeholder="${mode === "spells" ? "Search spells" : "Search equipment and magic items"}" autofocus autocomplete="off"></label>
        ${mode === "spells" ? `<select id="pLvl" data-pf="lvl" aria-label="Spell level"><option value="">Any level</option>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `<option value="${l}" ${d.lvl === String(l) ? "selected" : ""}>${l ? "Level " + l : "Cantrip"}</option>`).join("")}</select>
        <select id="pCls" data-pf="cls" aria-label="Class list"><option value="">Any class</option>${G.CLASS_NAMES.filter((n) => G.classInfo(n).spell).map((n) => `<option ${d.cls === n ? "selected" : ""}>${n}</option>`).join("")}</select>` : ""}
      </div>
      <ul class="pick-list" id="pickList"><li class="muted">Loading…</li></ul>`;
  },

  importconfirm: (d) => `<h2>Import this backup?</h2>
    <p>It has ${d.counts.chars} character${d.counts.chars === 1 ? "" : "s"}, ${d.counts.sess} session recap${d.counts.sess === 1 ? "" : "s"}, ${d.counts.hb} homebrew item${d.counts.hb === 1 ? "" : "s"} and ${d.counts.lib} ${d.counts.lib === 1 ? "entry" : "entries"} from My books.</p>
    <p class="muted small">Anything with the same id is replaced by the backup's version. Everything else you have stays.</p>
    <div class="row end"><button class="btn ghost" data-act="close-dlg">Cancel</button><button class="btn primary" data-act="import-yes" autofocus>Import</button></div>`,
};

/* async parts of dialogs */
async function fillRecord(it) {
  const box = $("#dlgRec");
  if (!box) return;
  let html = "";
  if (it.src === "hb") {
    const h = homebrew().find((x) => x.id === it.ref);
    html = h ? md(hbBody(h)) : `<p class="muted">This homebrew item was deleted from the library.</p>`;
  } else if (it.src === "lib") {
    const e = libEntry(it.ref);
    html = e ? md(libBody(e)) + `<p class="muted small">${esc(libSubtitle(e))}</p>` : `<p class="muted">This was deleted from My books.</p>`;
  } else if (it.custom) {
    html = md(it.custom.desc || "") || `<p class="muted">No description.</p>`;
  } else if (it.ref) {
    try {
      const rec = await srd.getRecord(it.ed || active().edition, it.cat || (it.lvl != null ? "spells" : "equipment"), it.ref);
      html = rec ? md(rec.b) : `<p class="muted">Not found in the rules data.</p>`;
    } catch (e) { html = `<p class="warn-text">${esc(e.message)}</p>`; }
  } else html = `<p class="muted">${esc(it.value ? "Value: " + it.value : "")}</p>`;
  if ($("#dlgRec")) $("#dlgRec").innerHTML = html;
}

async function fillPick() {
  const d = S.dlg;
  if (!d || d.kind !== "pick") return;
  const c = active();
  const ed = c.edition;
  const list = $("#pickList");
  const seq = (d.seq = (d.seq || 0) + 1);
  const q = (d.q || "").trim().toLowerCase();
  let entries = [];
  try {
    if (d.mode === "spells") {
      const { list: all } = await srd.loadCat(ed, "spells");
      entries = all.filter((r) => (d.lvl == null || d.lvl === "" || String(r.x.lvl) === d.lvl) && (!d.cls || r.x.classes.includes(d.cls)) && srd.score(r.n, q) >= 0)
        .map((r) => ({ cat: "spells", r, sc: srd.score(r.n, q) }));
      const mine = library().filter((e) => e.kind === "spell" && (d.lvl == null || d.lvl === "" || String(num(e.lvl)) === d.lvl)
        && (!d.cls || String(e.classes || "").toLowerCase().includes(d.cls.toLowerCase())) && srd.score(e.name, q) >= 0);
      entries.push(...mine.map((e) => ({ cat: "mybooks", r: { id: e.id, n: e.name, s: libSubtitle(e), b: libBody(e) }, sc: srd.score(e.name, q) })));
    } else {
      const [eq, mi] = await Promise.all([srd.loadCat(ed, "equipment"), srd.loadCat(ed, "magic-items")]);
      const hb = homebrew().map((h) => ({ cat: "homebrew", r: { id: h.id, n: h.name, s: hbSubtitle(h), b: hbBody(h) }, sc: srd.score(h.name, q) }));
      const mine = library().filter((e) => e.kind === "item").map((e) => ({ cat: "mybooks", r: { id: e.id, n: e.name, s: libSubtitle(e), b: libBody(e) }, sc: srd.score(e.name, q) }));
      entries = [...mine, ...hb, ...eq.list.map((r) => ({ cat: "equipment", r, sc: srd.score(r.n, q) })), ...mi.list.map((r) => ({ cat: "magic-items", r, sc: srd.score(r.n, q) }))]
        .filter((e) => e.sc >= 0);
    }
  } catch (e) {
    if (list) list.innerHTML = `<li class="warn-text">${esc(e.message)}</li>`;
    return;
  }
  if (!S.dlg || S.dlg.seq !== seq || !$("#pickList")) return;
  entries.sort((a, b) => a.sc - b.sc || a.r.n.localeCompare(b.r.n));
  const have = new Set((c.spells || []).map((s) => s.ref).filter(Boolean));
  $("#pickList").innerHTML = entries.slice(0, 150).map(({ cat, r }) => {
    const open = d.open === cat + ":" + r.id;
    const added = (cat === "spells" || (cat === "mybooks" && d.mode === "spells")) && have.has(r.id);
    const act = cat === "spells" ? "add-spell" : cat === "homebrew" ? "give-hb" : cat === "mybooks" ? (d.mode === "spells" ? "add-lib-spell" : "add-lib-item") : "add-item";
    return `<li class="${open ? "open" : ""}">
      <div class="pick-row"><button class="pick-name" data-act="pick-open" data-key="${esc(cat + ":" + r.id)}" aria-expanded="${open}"><b>${esc(r.n)}</b>
        <small>${cat === "homebrew" ? `<span class="tag hb">Homebrew</span> ` : cat === "mybooks" ? `<span class="tag book">My books</span> ` : ""}${esc(r.s)}</small></button>
      ${added ? `<span class="muted small">Added</span>` : `<button class="btn primary small" data-act="${act}" data-cat="${cat}" data-id="${esc(r.id)}">Add</button>`}</div>
      ${open ? `<div class="prose">${md(r.b)}</div>` : ""}
    </li>`;
  }).join("") || `<li class="muted">Nothing matches.</li>`;
}

async function fillNewChar() {
  const d = S.dlg;
  if (!d || d.kind !== "newchar") return;
  const ed = d.ed || "2024";
  try {
    const idx = await srd.loadIndex(ed);
    const opts = (cat) => (idx[cat] || []).map(([, n]) => `<option value="${esc(n)}">`).join("");
    if ($("#dlSpecies")) $("#dlSpecies").innerHTML = opts("species");
    if ($("#dlBackgrounds")) $("#dlBackgrounds").innerHTML = opts("backgrounds");
  } catch { /* lists are only suggestions */ }
}

/* ================================================================ actions */
function toast(msg) {
  let t = $("#toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    t.className = "toast";
    t.setAttribute("role", "status");
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), 2600);
}

function confirmDlg(title, text, yes, fn) {
  openDlg({ kind: "confirm", title, text, yes, fn });
}

function addRoll(entry) {
  S.rolls.unshift({ ...entry, at: new Date() });
  S.rolls = S.rolls.slice(0, 30);
  const last = $("#trayLast");
  last.hidden = false;
  last.className = "tray-last" + (entry.crit ? " crit" : entry.fumble ? " fumble" : "");
  last.innerHTML = `<span class="rl-label">${esc(entry.label)}</span><b class="rl-total">${entry.total}</b><span class="rl-detail">${esc(entry.detail)}</span>`;
  last.classList.remove("pop");
  void last.offsetWidth;
  last.classList.add("pop");
  renderLog();
  // on phones the tray is folded away: show the result for a few seconds
  clearTimeout(addRoll.t);
  if (matchMedia("(max-width: 700px)").matches && !$("#tray").classList.contains("open")) {
    addRoll.t = setTimeout(() => { if (!$("#tray").classList.contains("open")) last.hidden = true; }, 6000);
  }
}
function renderLog() {
  $("#rollLog").innerHTML = S.rolls.map((r) => `<li><span>${esc(r.label)}</span><b>${r.total}</b><small>${esc(r.detail)}</small></li>`).join("");
}
function rollCheck(label, mod) {
  const r = rollD20(num(mod), S.adv);
  const dice = r.b == null ? `d20 ${r.a}` : `d20 ${r.a} and ${r.b}, ${r.mode === "adv" ? "higher" : "lower"} kept`;
  addRoll({ label: label + (r.mode === "adv" ? " (advantage)" : r.mode === "dis" ? " (disadvantage)" : ""), total: r.total, detail: `${dice} ${sign(r.mod)}`, crit: r.kept === 20, fumble: r.kept === 1 });
}
function rollDamage(label, expr) {
  const r = rollExpr(expr);
  if (!r) return toast(`Can't roll “${expr}”. Try something like 2d6+3.`);
  const detail = r.parts.map((p) => (p.dice ? `${p.neg ? "−" : ""}${p.dice} (${p.rolls.join(", ")})` : `${p.neg ? "−" : "+"}${p.flat}`)).join(" ").replace(/^\+/, "");
  addRoll({ label, total: r.total, detail });
}

function getScope(el, c) {
  const s = el.dataset.s;
  if (!s) return c;
  const [k, id] = s.split(/:(.*)/s);
  if (k === "inv") return c.inventory.find((i) => i.uid === id);
  if (k === "cls") return c.classes[Number(id)];
  if (k === "spell") return c.spells.find((i) => i.uid === id);
  if (k === "atk") return c.attacks.find((i) => i.uid === id);
  return null;
}
function setPath(obj, path, val) {
  const ks = path.split(".");
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) {
    if (o[ks[i]] == null || typeof o[ks[i]] !== "object") o[ks[i]] = {};
    o = o[ks[i]];
  }
  o[ks[ks.length - 1]] = val;
}
function readVal(el) {
  const t = el.dataset.t;
  if (el.type === "checkbox") return el.checked;
  if (t === "num") return el.value.trim() === "" ? 0 : num(el.value.replace(/[^\d.-]/g, ""), 0);
  if (t === "numOrEmpty") return el.value.trim() === "" ? "" : num(el.value, "");
  return el.value;
}

function bindField(el) {
  const c = active();
  if (!c) return;
  const target = getScope(el, c);
  if (!target) return;
  const f = el.dataset.f;
  const v = readVal(el);
  setPath(target, f, v);
  if (el.dataset.s?.startsWith("cls:") && f === "name") {
    const info = G.classInfo(v);
    if (info) target.hd = info.hd;
  }
  saveChar(c);
  renderHeader();
  renderNotice();
}

function ensureArrays(c) {
  c.inventory = c.inventory || [];
  c.spells = c.spells || [];
  c.attacks = c.attacks || [];
  c.conditions = c.conditions || [];
  c.slots = c.slots || Array.from({ length: 9 }, () => ({ max: 0, used: 0 }));
  c.pact = c.pact || { max: 0, lvl: 0, used: 0 };
  c.death = c.death || { s: 0, f: 0 };
  c.hdUsed = c.hdUsed || {};
  c.money = c.money || {};
  c.text = c.text || {};
  return c;
}

function itemFromRecord(rec, cat, ed) {
  return { uid: uid(), name: rec.n, qty: 1, wt: num(rec.x?.wt, 0), equipped: false, attuned: false, src: "srd", ref: rec.id, cat, ed, sub: rec.s, x: rec.x || {},
    charges: /has (\d+) charges/.test(rec.b) ? { max: Number(rec.b.match(/has (\d+) charges/)[1]), used: 0 } : undefined };
}
function spellFromRecord(rec, ed) {
  const x = rec.x || {};
  return { uid: uid(), ref: rec.id, ed, name: rec.n, lvl: x.lvl ?? 0, school: x.school, ct: x.ct, range: x.range, dur: x.dur, conc: !!x.conc, rit: !!x.rit, prepared: false, notes: "" };
}
function giveHb(c, h) {
  ensureArrays(c).inventory.push({ uid: uid(), name: h.name, qty: 1, wt: num(h.wt, 0), equipped: false, attuned: false, src: "hb", ref: h.id,
    charges: num(h.charges) ? { max: num(h.charges), used: 0 } : undefined });
}

const ACT = {
  "open-chars": () => openDlg({ kind: "chars" }),
  "close-dlg": () => closeDlg(),
  "confirm-yes": () => { const fn = S.dlg?.fn; closeDlg(); fn && fn(); },
  dlg: (el) => {
    const k = el.dataset.k;
    if (k === "newchar") return openDlg({ kind: "newchar", ed: "2024", after: fillNewChar });
    if (k === "lib") return openDlg({ kind: "lib", id: el.dataset.id, kindPre: el.dataset.kind, cls: el.dataset.cls, sub: el.dataset.sub });
    if (k === "libview") return openDlg({ kind: "libview", id: el.dataset.id });
    if (k === "item") return openDlg({ kind: "item", id: el.dataset.id, after: () => { const it = active().inventory.find((i) => i.uid === el.dataset.id); it && fillRecord(it); } });
    if (k === "spell") return openDlg({ kind: "spell", id: el.dataset.id, after: () => { const sp = active().spells.find((i) => i.uid === el.dataset.id); sp && fillRecord({ ...sp, cat: "spells" }); } });
    if (k === "pick") return openDlg({ kind: "pick", mode: el.dataset.mode, q: "", after: fillPick });
    openDlg({ kind: k, id: el.dataset.id });
  },
  "switch-char": (el) => { setMeta({ activeId: el.dataset.id }); R.ed = null; closeDlg(); render(); },
  "delete-char": (el) => {
    const c = chars().find((x) => x.id === el.dataset.id);
    if (!c) return;
    confirmDlg(`Delete ${c.name}?`, "Their sheet, spells, inventory and session recaps will be removed. Homebrew items stay in your library. This can't be undone.", "Delete character", () => {
      if (isSampleUnsaved(c)) S.sample = null;
      else {
        store.del("char-" + c.id);
        store.all("sess-").filter((s) => s.charId === c.id).forEach((s) => store.del("sess-" + s.id));
      }
      setMeta({ activeId: meta().activeId === c.id || !meta().activeId ? storedChars()[0]?.id || null : meta().activeId });
      render();
    });
  },
  toggle: (el) => { const c = active(); c[el.dataset.f] = !c[el.dataset.f]; saveChar(c); render(); },
  roll: (el) => rollCheck(el.dataset.label, el.dataset.mod),
  dmg: (el) => rollDamage(el.dataset.label, el.dataset.expr),
  adv: (el) => { S.adv = el.dataset.v; $$("[data-act=adv]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === S.adv)); },
  tray: (el) => {
    const t = $("#tray");
    const open = t.classList.toggle("open");
    el.setAttribute("aria-expanded", open);
    if (open && S.rolls.length) $("#trayLast").hidden = false;
    if (open) $("#diceExpr").focus();
  },
  "toggle-log": () => { const l = $("#rollLog"); l.hidden = !l.hidden; $("#logBtn").setAttribute("aria-expanded", !l.hidden); },
  "cycle-skill": (el) => { const c = active(); c.skills = c.skills || {}; c.skills[el.dataset.k] = (num(c.skills[el.dataset.k]) + 1) % 3; saveChar(c); render(); },
  death: (el) => {
    const c = ensureArrays(active());
    const k = el.dataset.k;
    const i = Number(el.dataset.i);
    c.death[k] = c.death[k] === i + 1 ? i : i + 1;
    saveChar(c); renderView();
  },
  "death-roll": () => {
    const c = ensureArrays(active());
    const r = rollD20(0, "normal");
    let msg;
    if (r.kept === 20) { c.hp.cur = 1; c.death = { s: 0, f: 0 }; msg = "Natural 20: you're back up with 1 hit point."; }
    else if (r.kept === 1) { c.death.f = Math.min(3, c.death.f + 2); msg = "Natural 1: two failures."; }
    else if (r.kept >= 10) { c.death.s = Math.min(3, c.death.s + 1); msg = "Success."; }
    else { c.death.f = Math.min(3, c.death.f + 1); msg = "Failure."; }
    if (c.death.s >= 3) msg += " Three successes: you're stable.";
    if (c.death.f >= 3) msg += " Three failures.";
    addRoll({ label: "Death save", total: r.kept, detail: msg, crit: r.kept === 20, fumble: r.kept === 1 });
    saveChar(c); render();
  },
  "use-avg-hp": () => { const c = active(); c.hp.max = G.suggestedMaxHP(c); c.hp.cur = Math.min(num(c.hp.cur), c.hp.max) || c.hp.max; saveChar(c); render(); },
  "long-rest": () => {
    const c = ensureArrays(active());
    c.hp.cur = num(c.hp.max); c.hp.temp = 0; c.death = { s: 0, f: 0 };
    c.slots.forEach((s) => (s.used = 0)); c.pact.used = 0;
    const pools = G.hitDice(c);
    for (const [d, p] of Object.entries(pools)) {
      const regain = c.edition === "2014" ? Math.max(1, Math.floor(G.totalLevel(c) / 2)) : p.max;
      c.hdUsed[d] = Math.max(0, num(c.hdUsed[d]) - regain);
    }
    if (num(c.exhaustion) > 0) c.exhaustion = num(c.exhaustion) - 1;
    saveChar(c); render(); toast("Long rest finished: hit points, spell slots and hit dice restored.");
  },
  "spend-hd": (el) => {
    const c = ensureArrays(active());
    const d = el.dataset.d;
    const pools = G.hitDice(c);
    if (!pools[d] || pools[d].max - pools[d].used <= 0) return;
    const con = G.abilityMod(c, "con");
    const r = rollExpr(`1d${d}`);
    const heal = Math.max(0, r.total + con);
    c.hdUsed[d] = num(c.hdUsed[d]) + 1;
    c.hp.cur = Math.min(num(c.hp.max), num(c.hp.cur) + heal);
    addRoll({ label: `Hit die (d${d})`, total: heal, detail: `d${d} ${r.total} ${sign(con)} CON` });
    saveChar(c); renderDlg(); renderHeader(); renderView();
  },
  "finish-short": () => { const c = ensureArrays(active()); c.pact.used = 0; saveChar(c); closeDlg(); render(); toast("Short rest finished."); },
  cond: (el) => {
    const c = ensureArrays(active());
    const k = el.dataset.k;
    c.conditions = c.conditions.includes(k) ? c.conditions.filter((x) => x !== k) : [...c.conditions, k];
    saveChar(c); renderView();
    if (S.tab === "rules") toast(c.conditions.includes(k) ? `${c.name} is ${k}.` : `${k} cleared.`);
  },
  "add-attack": () => openDlg({ kind: "addattack" }),
  "del-attack": (el) => { const c = active(); c.attacks = c.attacks.filter((a) => a.uid !== el.dataset.id); saveChar(c); renderView(); },
  slot: (el) => {
    const c = ensureArrays(active());
    const s = c.slots[Number(el.dataset.l)];
    const i = Number(el.dataset.i);
    const avail = num(s.max) - num(s.used);
    s.used = i < avail ? num(s.max) - i : num(s.max) - i - 1;
    s.used = clamp(s.used, 0, num(s.max));
    saveChar(c); renderView();
  },
  pact: (el) => {
    const c = ensureArrays(active());
    const p = c.pact;
    const i = Number(el.dataset.i);
    const avail = num(p.max) - num(p.used);
    p.used = clamp(i < avail ? num(p.max) - i : num(p.max) - i - 1, 0, num(p.max));
    saveChar(c); renderView();
  },
  charge: (el) => {
    const c = active();
    const it = c.inventory.find((x) => x.uid === el.dataset.id);
    const i = Number(el.dataset.i);
    const avail = num(it.charges.max) - num(it.charges.used);
    it.charges.used = clamp(i < avail ? num(it.charges.max) - i : num(it.charges.max) - i - 1, 0, num(it.charges.max));
    saveChar(c); renderView();
  },
  "auto-slots": async () => {
    const c = ensureArrays(active());
    let classes = null;
    try { classes = (await srd.loadCat(c.edition, "classes")).list; } catch { /* use the built-in tables */ }
    const t = G.slotTable(c, classes);
    c.slots = Array.from({ length: 9 }, (_, i) => ({ max: t.slots[i] || 0, used: Math.min(num(c.slots[i]?.used), t.slots[i] || 0) }));
    c.pact = { max: t.pact.max, lvl: t.pact.lvl, used: Math.min(num(c.pact.used), t.pact.max) };
    saveChar(c); render();
    toast(t.slots.length || t.pact.max ? "Spell slots filled from your class levels." : "Your classes don't have spell slots at this level.");
  },
  "reset-slots": () => { const c = ensureArrays(active()); c.slots.forEach((s) => (s.used = 0)); c.pact.used = 0; saveChar(c); renderView(); },
  cast: (el) => {
    const c = ensureArrays(active());
    const sp = c.spells.find((x) => x.uid === el.dataset.id);
    const slot = el.dataset.slot;
    let how = "";
    if (slot === "pact") { c.pact.used = num(c.pact.used) + 1; how = `a ${ordinal(num(c.pact.lvl))}-level pact slot`; }
    else if (slot === "ritual") how = "as a ritual";
    else if (slot === "free") how = "without a slot";
    else { const s = c.slots[Number(slot)]; s.used = num(s.used) + 1; how = `a ${ordinal(Number(slot) + 1)}-level slot`; }
    if (sp.conc) c.concentration = sp.name;
    saveChar(c); closeDlg(); render();
    toast(`Cast ${sp.name} ${how.startsWith("a ") ? "using " + how : how}.${sp.conc ? " Concentrating." : ""}`);
  },
  "del-spell": (el) => { const c = active(); c.spells = c.spells.filter((s) => s.uid !== el.dataset.id); saveChar(c); closeDlg(); renderView(); },
  "add-spell": async (el) => {
    const c = ensureArrays(active());
    let ed = c.edition;
    let rec = await srd.getRecord(ed, "spells", el.dataset.id);
    if (!rec && S.tab === "rules") { ed = rulesEd(); rec = await srd.getRecord(ed, "spells", el.dataset.id); }
    if (!rec) return toast("That spell isn't in this character's rules edition.");
    if (c.spells.some((s) => s.ref === rec.id)) return toast(`${rec.n} is already in your spells.`);
    c.spells.push(spellFromRecord(rec, ed));
    saveChar(c);
    toast(`Added ${rec.n} to ${c.name}'s spells.`);
    if (S.dlg?.kind === "pick") fillPick();
    else if (S.tab === "rules") renderRulesDetail();
    else renderView();
  },
  "add-lib-spell": (el) => {
    const c = ensureArrays(active());
    const e = libEntry(el.dataset.id);
    if (!c || !e) return;
    if (c.spells.some((s) => s.src === "lib" && s.ref === e.id)) return toast(`${e.name} is already in your spells.`);
    c.spells.push({ uid: uid(), src: "lib", ref: e.id, name: e.name, lvl: num(e.lvl), school: e.school, ct: e.ct, range: e.range, dur: e.dur, conc: !!e.conc, rit: !!e.rit, prepared: false, notes: "" });
    saveChar(c);
    toast(`Added ${e.name} to ${c.name}'s spells.`);
    afterLibChange();
  },
  "add-lib-item": (el) => {
    const c = ensureArrays(active());
    const e = libEntry(el.dataset.id);
    if (!c || !e) return;
    const same = c.inventory.find((i) => i.src === "lib" && i.ref === e.id);
    if (same) same.qty = num(same.qty, 1) + 1;
    else c.inventory.push({ uid: uid(), name: e.name, qty: 1, wt: 0, equipped: false, attuned: false, src: "lib", ref: e.id });
    saveChar(c);
    toast(same ? `${c.name} now has ${same.qty} × ${e.name}.` : `Added ${e.name} to ${c.name}'s inventory.`);
    afterLibChange();
  },
  "feat-on": (el) => setFeat(el.dataset.id || el.value, true),
  "feat-off": (el) => setFeat(el.dataset.id, false),
  "del-lib": (el) => {
    const e = libEntry(el.dataset.id);
    if (!e) return;
    confirmDlg(`Delete ${e.name}?`, "It will be removed from My books. Spells and items that came from it keep their names but lose the text.", "Delete", () => {
      store.del("lib-" + e.id);
      if (R.sel?.cat === "mybooks" && R.sel.id === e.id) R.sel = null;
      render();
    });
  },
  "add-item": async (el) => {
    const c = ensureArrays(active());
    const ed = S.dlg?.kind === "pick" ? c.edition : S.tab === "rules" ? rulesEd() : c.edition;
    const rec = await srd.getRecord(ed, el.dataset.cat, el.dataset.id);
    if (!rec) return;
    const same = c.inventory.find((i) => i.src === "srd" && i.ref === rec.id && i.ed === ed);
    if (same) same.qty = num(same.qty, 1) + 1;
    else c.inventory.push(itemFromRecord(rec, el.dataset.cat, ed));
    saveChar(c);
    toast(same ? `${c.name} now has ${same.qty} × ${rec.n}.` : `Added ${rec.n} to ${c.name}'s inventory.`);
    if (S.tab === "inventory" && !S.dlg) renderView();
    renderHeader();
  },
  "give-hb": (el) => {
    const c = active();
    const h = homebrew().find((x) => x.id === el.dataset.id);
    if (!c || !h) return;
    giveHb(c, h);
    saveChar(c);
    toast(`Added ${h.name} to ${c.name}'s inventory.`);
    if (S.tab === "homebrew") renderView();
  },
  "del-item": (el) => {
    const c = active();
    const it = c.inventory.find((i) => i.uid === el.dataset.id);
    confirmDlg(`Remove ${it.name}?`, "It will be taken out of this character's inventory.", "Remove", () => {
      c.inventory = c.inventory.filter((i) => i.uid !== el.dataset.id);
      saveChar(c); render();
    });
  },
  "inv-filter": (el) => { S.invFilter = el.dataset.k; renderView(); },
  "toggle-sess": (el) => { const id = el.dataset.id; S.openSess.has(id) ? S.openSess.delete(id) : S.openSess.add(id); renderView(); },
  "del-session": (el) => {
    const c = active();
    const s = sessionsOf(c.id).find((x) => x.id === el.dataset.id);
    confirmDlg(`Delete the recap for session ${s.num}?`, "This can't be undone.", "Delete recap", () => {
      if (S.sample && S.sample.sessions.includes(s)) { persistSample(); }
      store.del("sess-" + s.id);
      render();
    });
  },
  "del-hb": (el) => {
    const h = homebrew().find((x) => x.id === el.dataset.id);
    confirmDlg(`Delete ${h.name}?`, "It will be removed from your homebrew library. Characters carrying it keep the item name, but lose its description.", "Delete item", () => {
      if (S.sample && S.sample.hb.includes(h)) persistSample();
      store.del("hb-" + h.id);
      render();
    });
  },
  "add-class": () => { const c = active(); c.classes.push({ name: "", sub: "", level: 1, hd: 8 }); saveChar(c); renderDlg(); renderHeader(); $("#dc-c" + (c.classes.length - 1))?.focus(); },
  "del-class": (el) => { const c = active(); c.classes.splice(Number(el.dataset.i), 1); saveChar(c); renderDlg(); render(); },
  "rules-cat": (el) => {
    R.cat = el.dataset.cat; R.q = ""; R.sel = null; R.fLvl = R.fCls = R.fRar = R.fKind = "";
    if (S.tab !== "rules") { location.hash = "rules"; return; }
    renderView();
  },
  "rules-ed": (el) => { R.ed = el.dataset.k; R.sel = null; rulesIndex = null; renderView(); },
  "rules-sel": (el) => {
    R.sel = { cat: el.dataset.cat, id: el.dataset.id };
    $$("#rlist [aria-current=true]").forEach((b) => b.setAttribute("aria-current", "false"));
    el.setAttribute("aria-current", "true");
    $(".rules")?.classList.add("has-sel");
    renderRulesDetail();
    if (matchMedia("(max-width: 860px)").matches) $("#rdetail")?.scrollIntoView({ block: "start" });
  },
  "rules-back": () => { R.sel = null; $(".rules")?.classList.remove("has-sel"); renderRulesDetail(); },
  "pick-open": (el) => { S.dlg.open = S.dlg.open === el.dataset.key ? null : el.dataset.key; fillPick(); },
  export: () => doExport(),
  "copy-backup": async () => {
    await store.flushAll();
    try {
      await navigator.clipboard.writeText(backupText());
      $("#backupMsg").textContent = "Backup copied. Paste it into a note or file to keep it safe.";
    } catch {
      $("#backupMsg").textContent = "Your browser blocked copying. Use Export backup instead.";
    }
  },
  import: () => {
    const f = document.createElement("input");
    f.type = "file";
    f.accept = ".json,application/json";
    f.onchange = async () => {
      const file = f.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const recs = data.records || data;
        const ks = Object.keys(recs);
        const counts = { chars: ks.filter((k) => k.startsWith("char-")).length, sess: ks.filter((k) => k.startsWith("sess-")).length, hb: ks.filter((k) => k.startsWith("hb-")).length, lib: ks.filter((k) => k.startsWith("lib-")).length };
        if (!counts.chars && !counts.sess && !counts.hb && !counts.lib) throw new Error("no characters");
        openDlg({ kind: "importconfirm", counts, recs });
      } catch {
        toast("That file isn't an Adventurer's Ledger backup.");
      }
    };
    f.click();
  },
  "import-yes": () => {
    const recs = S.dlg.recs;
    S.sample = null;
    store.importRecords(recs);
    const firstChar = Object.keys(recs).find((k) => k.startsWith("char-"));
    if (firstChar && !storedChars().some((c) => c.id === meta().activeId)) setMeta({ activeId: recs[firstChar].id });
    closeDlg(); render(); toast("Backup imported.");
  },
};

function backupText() {
  return JSON.stringify({ app: "adventurers-ledger", version: 1, exported: new Date().toISOString(), records: store.snapshot() }, null, 1);
}

async function doExport() {
  await store.flushAll();
  const text = backupText();
  const filename = `adventurers-ledger-backup-${todayLocal()}.json`;
  const msg = (t) => { const m = $("#backupMsg"); if (m) m.textContent = t; };
  if (window.claude && typeof window.claude.use === "function") {
    try {
      const dl = await window.claude.use("downloads");
      if (dl) {
        await dl.save({ filename, data: text });
        return msg("Backup saved.");
      }
    } catch (e) {
      if (e && e.code === "declined") return msg("Export cancelled.");
    }
  }
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    msg("Backup downloaded.");
  } catch {
    msg("Downloads are blocked here. Use Copy backup text instead.");
  }
}

/* ================================================================ forms */
const FORMS = {
  hp: (form, data, submitter) => {
    const c = ensureArrays(active());
    const amt = Math.abs(num(data.get("amt"), 0));
    if (!amt) return;
    const op = submitter?.value || "dmg";
    if (op === "dmg") {
      let left = amt;
      const fromTemp = Math.min(num(c.hp.temp), left);
      c.hp.temp = num(c.hp.temp) - fromTemp;
      left -= fromTemp;
      c.hp.cur = Math.max(0, num(c.hp.cur) - left);
      if (c.hp.cur === 0) toast(`${c.name} is down. Roll death saves on your turns.`);
    } else if (op === "heal") {
      if (num(c.hp.cur) <= 0) c.death = { s: 0, f: 0 };
      c.hp.cur = Math.min(num(c.hp.max), num(c.hp.cur) + amt);
    } else c.hp.temp = Math.max(num(c.hp.temp), amt);
    saveChar(c); render();
    $("#hpAmt")?.focus();
  },
  newchar: (form, data) => {
    const abil = Object.fromEntries(G.ABILITIES.map(([k]) => [k, clamp(num(data.get(k), 10), 1, 30)]));
    const cls = String((data.get("cls") === OTHER ? data.get("clsOther") : data.get("cls")) || "").trim();
    const sv = data.get("sub");
    const sub = String((sv === CUSTOM || sv == null ? data.get("subOther") : sv) || "").trim();
    const level = clamp(num(data.get("level"), 1), 1, 20);
    const check = SC.checkSubclass(cls, sub, level, data.get("edition"));
    if (!check.ok) {
      const m = $("#nc-sub-msg");
      if (m) { m.textContent = check.msg + (check.kind === "level" ? " Raise the level or leave the subclass empty." : " Pick one from the list."); m.className = "field-msg bad"; }
      ($("#nc-sub-t") || $("#nc-sub"))?.focus();
      return;
    }
    const c = newCharacter({
      name: data.get("name").trim(), edition: data.get("edition"), cls, sub,
      level, species: data.get("species").trim(), background: data.get("background").trim(), abil,
    });
    if (S.sample) S.sample = null; // a real character replaces the untouched sample
    store.put("char-" + c.id, c);
    setMeta({ activeId: c.id });
    R.ed = null;
    closeDlg();
    location.hash = "sheet";
    render();
    toast(`${c.name} is ready. Fill in skills and gear as you go.`);
    // Look up species speed in the background.
    srd.loadCat(c.edition, "species").then(({ list }) => {
      const sp = list.find((r) => r.n.toLowerCase() === c.species.toLowerCase());
      if (sp?.x?.speed && c.speed === 30 && sp.x.speed !== 30) { c.speed = sp.x.speed; saveChar(c); renderHeader(); }
    }).catch(() => {});
  },
  session: (form, data) => {
    const c = ensureArrays(active());
    const d = S.dlg;
    const existing = d.id ? sessionsOf(c.id).find((x) => x.id === d.id) : null;
    const s = existing || { id: uid(), charId: c.id, created: Date.now() };
    Object.assign(s, {
      num: num(data.get("num"), 1), date: data.get("date") || todayLocal(), title: data.get("title").trim(), recap: data.get("recap").trim(),
      loot: data.get("loot").trim(), npcs: data.get("npcs").trim(), threads: data.get("threads").trim(), xp: num(data.get("xp"), 0), updated: Date.now(),
    });
    if (!existing && data.get("addxp") && s.xp) { c.xp = num(c.xp) + s.xp; saveChar(c); }
    saveSession(s);
    closeDlg();
    if (S.tab !== "journal") location.hash = "journal";
    render();
    toast(existing ? "Recap saved." : `Session ${s.num} logged.`);
  },
  hb: (form, data) => {
    const d = S.dlg;
    const existing = d.id ? homebrew().find((x) => x.id === d.id) : null;
    const h = existing || { id: uid(), created: Date.now() };
    const type = data.get("type");
    Object.assign(h, {
      name: data.get("name").trim(), type, rarity: data.get("rarity"), attune: !!data.get("attune"), attuneNote: data.get("attuneNote").trim(),
      desc: data.get("desc").trim(),
      dmg: type === "Weapon" || type === "Ammunition" ? data.get("dmg").trim() : "", dtype: type === "Weapon" || type === "Ammunition" ? data.get("dtype").trim() : "",
      bonus: type === "Weapon" || type === "Ammunition" ? num(data.get("bonus"), 0) : 0, props: type === "Weapon" ? data.get("props").trim() : "",
      ac: type === "Armor" || type === "Shield" ? num(data.get("ac"), 0) || (type === "Shield" ? 2 : 0) : 0,
      acat: type === "Armor" ? data.get("acat") : type === "Shield" ? "Shield" : "",
      acBonus: num(data.get("acBonus"), 0), charges: num(data.get("charges"), 0), recharge: data.get("recharge").trim(),
      wt: num(data.get("wt"), 0), value: data.get("value").trim(), origin: data.get("origin").trim(), source: String(data.get("source") || "").trim(), updated: Date.now(),
    });
    saveHb(h);
    const c = active();
    if (!existing && data.get("give") && c) { giveHb(c, h); saveChar(c); }
    // keep charge counts on carried copies in step with the item
    if (existing) for (const ch of storedChars()) {
      let changed = false;
      for (const it of ch.inventory || []) if (it.src === "hb" && it.ref === h.id) {
        it.name = h.name;
        if (num(h.charges)) { it.charges = { max: num(h.charges), used: Math.min(num(it.charges?.used), num(h.charges)) }; }
        changed = true;
      }
      if (changed) saveChar(ch);
    }
    closeDlg(); render();
    toast(existing ? "Homebrew item saved." : `${h.name} created${!existing && data.get("give") && c ? ` and added to ${c.name}'s inventory` : ""}.`);
  },
  lib: (form, data) => {
    const d = S.dlg;
    const kind = data.get("kind");
    if (kind === "feature" && !libSubCheck(form)) { form.elements.sub.focus(); return; }
    const existing = d.id ? libEntry(d.id) : null;
    const e = existing ? { ...existing } : { id: uid(), created: Date.now() };
    const str = (k) => String(data.get(k) || "").trim();
    Object.assign(e, { kind, name: str("name"), source: str("source"), page: str("page"), text: str("text"), updated: Date.now() });
    for (const k of ["lvl", "school", "ct", "range", "comps", "dur", "classes", "conc", "rit", "cls", "sub"]) delete e[k];
    if (kind === "spell") Object.assign(e, { lvl: num(data.get("lvl"), 0), school: str("school"), ct: str("ct"), range: str("range"), comps: str("comps"),
      dur: str("dur"), classes: str("classes"), conc: !!data.get("conc"), rit: !!data.get("rit") });
    if (kind === "feature") Object.assign(e, { cls: str("cls"), sub: str("sub"), lvl: num(data.get("lvl2"), 1) });
    saveLib(e);
    // spells already on characters pick up the new details
    if (existing && kind === "spell") for (const ch of storedChars()) {
      let changed = false;
      for (const sp of ch.spells || []) if (sp.src === "lib" && sp.ref === e.id) {
        Object.assign(sp, { name: e.name, lvl: e.lvl, school: e.school, ct: e.ct, range: e.range, dur: e.dur, conc: e.conc, rit: e.rit });
        changed = true;
      }
      if (changed) saveChar(ch);
    }
    closeDlg();
    if (S.tab === "rules") { R.sel = { cat: "mybooks", id: e.id }; if (!R.q) R.cat = "mybooks"; }
    render();
    toast(existing ? "Saved." : `${e.name} added to My books.`);
  },
  customitem: (form, data) => {
    const c = ensureArrays(active());
    c.inventory.push({ uid: uid(), name: data.get("name").trim(), qty: Math.max(1, num(data.get("qty"), 1)), wt: num(data.get("wt"), 0), value: data.get("value").trim(),
      notes: data.get("notes").trim(), equipped: false, attuned: false, src: "custom", sub: data.get("value").trim() ? `Value ${data.get("value").trim()}` : "" });
    saveChar(c); closeDlg(); render();
  },
  customspell: (form, data) => {
    const c = ensureArrays(active());
    c.spells.push({ uid: uid(), ref: null, name: data.get("name").trim(), lvl: num(data.get("lvl"), 0), ct: data.get("ct").trim(), range: data.get("range").trim(),
      dur: data.get("dur").trim(), conc: !!data.get("conc"), rit: !!data.get("rit"), prepared: true, custom: { desc: data.get("desc").trim() }, notes: "" });
    saveChar(c); closeDlg(); render();
  },
  attack: (form, data) => {
    const c = ensureArrays(active());
    c.attacks.push({ uid: uid(), name: data.get("name").trim(), hit: num(data.get("hit"), 0), dmg: data.get("dmg").trim() });
    saveChar(c); closeDlg(); render();
  },
};

/* ================================================================ events */
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.tagName === "INPUT" && el.type === "checkbox") return;
  const fn = ACT[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  Promise.resolve(fn(el, e)).catch((err) => { console.error(err); toast("Something went wrong. Please try again."); });
});

const rulesSearch = debounce(() => { if (S.tab === "rules") { renderRulesList(); const cats = $("#rcats"); if (cats) cats.innerHTML = rulesCats(); } }, 160);

document.addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.q) {
    const v = el.value;
    if (el.dataset.q === "rules") { R.q = v; rulesSearch(); }
    if (el.dataset.q === "journal") { S.journalQ = v; $("#sessList").innerHTML = journalList(active()); }
    if (el.dataset.q === "hb") { S.hbQ = v; $("#hbGrid").innerHTML = hbGrid(); }
    if (el.dataset.q === "pick") { S.dlg.q = v; S.dlg.open = null; fillPick(); }
    return;
  }
  if (el.name === "sub" && el.form?.dataset.form === "lib") { libSubCheck(el.form); return; }
  if ("nc" in el.dataset && S.dlg?.kind === "newchar") {
    // New character: keep the subclass list in step with the class and level.
    const d = S.dlg;
    d.f = Object.fromEntries(new FormData(el.form));
    if (el.name === "subOther") showSubCheck("nc-sub", d.f.cls === OTHER ? d.f.clsOther : d.f.cls, el.value, d.f.level, d.ed);
    else $("#nc-sw").innerHTML = newCharSub(d);
    return;
  }
  if (el.dataset.f && el.type !== "checkbox" && el.type !== "radio" && el.tagName !== "SELECT") {
    bindField(el);
    if ("live" in el.dataset) scheduleView();
    const m = /^cls:(\d+)$/.exec(el.dataset.s || "");
    if (m && S.dlg?.kind === "details") {
      const c = active();
      const k = c.classes[+m[1]];
      if (el.dataset.f === "sub") showSubCheck("dc-s" + m[1], k.name, k.sub, k.level, c.edition);
      else $("#dc-sw" + m[1]).innerHTML = detailsSub(c, +m[1]);
    }
  }
});

document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.dataset.rf) { R[el.dataset.rf] = el.value; renderRulesList(); return; }
  if (el.dataset.pf) { S.dlg[el.dataset.pf] = el.value; fillPick(); return; }
  if (el.dataset.actChange === "rules-full") { R.full = el.checked; if (R.q) renderRulesList(); return; }
  if (el.dataset.actChange === "nc") { newCharChanged(el); return; }
  if (el.dataset.actChange === "lib-kind") { el.form.dataset.kind = el.value; return; }
  if (el.dataset.actChange === "lib-cls") {
    const dl = $("#dlLibSub");
    if (dl) dl.innerHTML = SC.subclassesFor(el.value, active()?.edition || "2024").map((x) => `<option value="${esc(x.name)}">`).join("");
    libSubCheck(el.form);
    return;
  }
  if (el.dataset.actChange === "feat-on") { setFeat(el.value, true); return; }
  if (el.dataset.actChange === "dc-cls") { setClass(+el.dataset.i, el.value); return; }
  if (el.dataset.actChange === "dc-sub") { setSubclass(+el.dataset.i, el.value); return; }
  if (el.dataset.actChange === "hb-type") { el.form.dataset.type = el.value.toLowerCase(); return; }
  if (!el.dataset.f) return;
  if (el.type === "checkbox" || el.type === "radio" || el.tagName === "SELECT") {
    if (el.type === "radio" && !el.checked) return;
    bindField(el);
    if (S.dlg) renderDlg();
    if (el.dataset.f === "edition") R.ed = null;
    requestAnimationFrame(() => renderView());
  }
});

function setFeat(id, on) {
  const c = active();
  if (!c || !id) return;
  c.feats = (c.feats || []).filter((x) => x !== id);
  if (on) c.feats.push(id);
  saveChar(c);
  afterLibChange();
}

function afterLibChange() {
  if (S.dlg?.kind === "pick") return fillPick();
  if (S.dlg) renderDlg();
  if (S.tab === "rules") { const cats = $("#rcats"); if (cats) cats.innerHTML = rulesCats(); renderRulesList(); renderRulesDetail(); }
  else renderView();
  renderHeader();
}

function restoreForm(fd) {
  const form = dlgBody.querySelector("form");
  if (!form) return;
  for (const [k, v] of fd.entries()) {
    const el = form.elements[k];
    // Selects are drawn from the dialog state, so only typed values come back.
    if (el && el.type !== "radio" && el.tagName !== "SELECT" && !(el instanceof RadioNodeList)) el.value = v;
  }
}

/** My books feature: say so if the subclass belongs to another class. */
function libSubCheck(form) {
  const m = $("#lib-sub-msg");
  if (!m) return true;
  const cls = form.elements.cls.value;
  const sub = form.elements.sub.value.trim();
  const owners = sub ? SC.subclassOwners(sub) : [];
  const bad = cls && sub && !SC.findSubclass(cls, sub) && owners.length;
  m.textContent = bad ? `${sub} is a ${owners.join(" or ")} subclass, not a ${cls} one.` : "";
  m.className = "field-msg " + (bad ? "bad" : "");
  return !bad;
}

/** New character: edition, class or subclass picked. Redraw with the right subclass list. */
function newCharChanged(el) {
  const d = S.dlg;
  const keep = new FormData(el.form);
  const prev = d.f || {};
  d.f = Object.fromEntries(keep);
  d.ed = d.f.edition || d.ed;
  if (el.name === "cls" && el.value !== prev.cls) { d.f.sub = ""; d.f.subOther = ""; keep.delete("subOther"); }
  renderDlg();
  restoreForm(keep);
  if (el.name === "cls" && el.value === OTHER) $("#nc-cls-t")?.focus();
  if (el.name === "sub" && el.value === CUSTOM) $("#nc-sub-t")?.focus();
  if (el.name === "edition") fillNewChar();
}

/** Character details: a class picked from the list. */
function setClass(i, v) {
  const c = active();
  const k = c?.classes[i];
  if (!k) return;
  if (v === OTHER) { k.other = true; if (officialClass(k.name)) k.name = ""; }
  else { delete k.other; k.name = v; k.hd = G.classInfo(v)?.hd || k.hd; }
  // A subclass printed for a different class doesn't come along.
  if (k.sub && !SC.findSubclass(k.name, k.sub) && SC.subclassOwners(k.sub).length) { k.sub = ""; delete k.subCustom; }
  saveChar(c);
  renderDlg();
  if (v === OTHER) $("#dc-n" + i)?.focus();
  renderHeader();
  renderNotice();
  requestAnimationFrame(() => renderView());
}

/** Character details: a subclass picked from the list. */
function setSubclass(i, v) {
  const c = active();
  const k = c?.classes[i];
  if (!k) return;
  if (v === CUSTOM) { k.subCustom = true; if (SC.findSubclass(k.name, k.sub)) k.sub = ""; }
  else { delete k.subCustom; k.sub = v; }
  saveChar(c);
  renderDlg();
  if (v === CUSTOM) $("#dc-s" + i + "-t")?.focus();
  renderHeader();
  renderNotice();
}

document.addEventListener("submit", (e) => {
  const form = e.target;
  e.preventDefault();
  if (form.id === "diceForm") {
    const expr = $("#diceExpr").value.trim();
    if (expr) rollDamage(expr, expr);
    return;
  }
  const fn = FORMS[form.dataset.form];
  if (fn) fn(form, new FormData(form), e.submitter);
});

window.addEventListener("hashchange", () => {
  const h = location.hash.slice(1);
  S.tab = TABS.includes(h) ? h : "sheet";
  render();
  window.scrollTo({ top: 0 });
});

store.onStatus(() => { if (S.ready) renderNotice(); });

/* ================================================================ boot */
async function boot() {
  const h = location.hash.slice(1);
  S.tab = TABS.includes(h) ? h : "sheet";
  render();
  await store.init();
  if (!store.get("meta") && !storedChars().length && !store.all("hb-").length && !store.all("sess-").length) {
    S.sample = structuredClone(SAMPLE);
  }
  S.ready = true;
  render();
}
boot();
}
