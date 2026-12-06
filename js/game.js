// Game maths for the character sheet: modifiers, skills, spell slots, AC, attacks.
import { num } from "./util.js";

export const ABILITIES = [
  ["str", "Strength"], ["dex", "Dexterity"], ["con", "Constitution"],
  ["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"],
];
export const ABBR = { str: "STR", dex: "DEX", con: "CON", int: "INT", wis: "WIS", cha: "CHA" };

export const SKILLS = [
  ["acrobatics", "Acrobatics", "dex"], ["animal-handling", "Animal Handling", "wis"], ["arcana", "Arcana", "int"],
  ["athletics", "Athletics", "str"], ["deception", "Deception", "cha"], ["history", "History", "int"],
  ["insight", "Insight", "wis"], ["intimidation", "Intimidation", "cha"], ["investigation", "Investigation", "int"],
  ["medicine", "Medicine", "wis"], ["nature", "Nature", "int"], ["perception", "Perception", "wis"],
  ["performance", "Performance", "cha"], ["persuasion", "Persuasion", "cha"], ["religion", "Religion", "int"],
  ["sleight-of-hand", "Sleight of Hand", "dex"], ["stealth", "Stealth", "dex"], ["survival", "Survival", "wis"],
];

export const CONDITIONS = [
  "Blinded", "Charmed", "Deafened", "Frightened", "Grappled", "Incapacitated", "Invisible",
  "Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious",
];

// Hit die, saving throws, spellcasting ability and caster type for the 13 classes.
export const CLASS_INFO = {
  artificer: { hd: 8, saves: ["con", "int"], spell: "int", caster: "artificer" },
  barbarian: { hd: 12, saves: ["str", "con"] },
  bard: { hd: 8, saves: ["dex", "cha"], spell: "cha", caster: "full" },
  cleric: { hd: 8, saves: ["wis", "cha"], spell: "wis", caster: "full" },
  druid: { hd: 8, saves: ["int", "wis"], spell: "wis", caster: "full" },
  fighter: { hd: 10, saves: ["str", "con"] },
  monk: { hd: 8, saves: ["str", "dex"] },
  paladin: { hd: 10, saves: ["wis", "cha"], spell: "cha", caster: "half" },
  ranger: { hd: 10, saves: ["str", "dex"], spell: "wis", caster: "half" },
  rogue: { hd: 8, saves: ["dex", "int"] },
  sorcerer: { hd: 6, saves: ["con", "cha"], spell: "cha", caster: "full" },
  warlock: { hd: 8, saves: ["wis", "cha"], spell: "cha", caster: "pact" },
  wizard: { hd: 6, saves: ["int", "wis"], spell: "int", caster: "full" },
};
export const CLASS_NAMES = Object.keys(CLASS_INFO).map((k) => k[0].toUpperCase() + k.slice(1));

export const classInfo = (name) => CLASS_INFO[String(name || "").trim().toLowerCase()] || null;

export const XP_LEVELS = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000,
  120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];

// Spell slots by caster level (multiclass table == full caster table).
const FULL = [[], [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
// Warlock Pact Magic: [slots, slot level] by warlock level.
const PACT = [[0, 0], [1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5],
  [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5]];

export const mod = (score) => Math.floor((num(score, 10) - 10) / 2);
export const totalLevel = (c) => Math.max(1, (c.classes || []).reduce((a, k) => a + num(k.level, 0), 0));
export const profBonus = (c) => 2 + Math.floor((totalLevel(c) - 1) / 4);
export const abilityMod = (c, a) => mod(c.abil?.[a]);

export function saveBonus(c, a) {
  return abilityMod(c, a) + (c.saves?.[a] ? profBonus(c) : 0) + num(c.saveBonus, 0);
}

export function skillBonus(c, key) {
  const sk = SKILLS.find((s) => s[0] === key);
  const p = num(c.skills?.[key], 0);
  const pb = profBonus(c);
  const extra = p === 2 ? pb * 2 : p === 1 ? pb : c.jack ? Math.floor(pb / 2) : 0;
  return abilityMod(c, sk[2]) + extra;
}

export const passive = (c, key) => 10 + skillBonus(c, key);
export const initiative = (c) => abilityMod(c, "dex") + num(c.initBonus, 0) + (c.alert && c.edition === "2024" ? profBonus(c) : 0);

export function casterType(cls) {
  const info = classInfo(cls.name);
  if (info?.caster) return info.caster;
  if (/eldritch knight|arcane trickster/i.test(cls.sub || "")) return "third";
  return null;
}

/** Spell slot maxima for a character's classes (multiclass rules), plus pact magic. */
export function slotTable(c, srdClasses) {
  const casters = (c.classes || []).filter((k) => casterType(k) && casterType(k) !== "pact");
  let slots = [];
  if (casters.length === 1 && (c.classes || []).filter((k) => casterType(k) !== "pact").length === 1) {
    // Single-class caster: use the class's own table when the rules data has it.
    const k = casters[0];
    const rec = srdClasses?.find((r) => r.n.toLowerCase() === k.name.trim().toLowerCase());
    const lvl = num(k.level, 1);
    if (rec?.x?.slots && rec.x.slots[lvl]) slots = rec.x.slots[lvl];
    else {
      const t = casterType(k);
      const cl = t === "full" ? lvl : t === "artificer" ? Math.ceil(lvl / 2)
        : t === "half" ? (c.edition === "2014" && lvl < 2 ? 0 : Math.ceil(lvl / 2)) : Math.floor(lvl / 3);
      slots = FULL[Math.min(20, cl)] || [];
    }
  } else if (casters.length) {
    let cl = 0;
    for (const k of casters) {
      const lvl = num(k.level, 0);
      const t = casterType(k);
      // Artificers always round up; other half casters round down on the 2014 rules.
      cl += t === "full" ? lvl : t === "artificer" ? Math.ceil(lvl / 2)
        : t === "half" ? (c.edition === "2024" ? Math.ceil(lvl / 2) : Math.floor(lvl / 2)) : Math.floor(lvl / 3);
    }
    slots = FULL[Math.min(20, cl)] || [];
  }
  const wl = (c.classes || []).filter((k) => casterType(k) === "pact").reduce((a, k) => a + num(k.level, 0), 0);
  const pact = PACT[Math.min(20, wl)];
  return { slots, pact: { max: pact[0], lvl: pact[1] } };
}

export function spellAbility(c) {
  if (c.spellAbility) return c.spellAbility;
  for (const k of c.classes || []) {
    const i = classInfo(k.name);
    if (i?.spell) return i.spell;
    if (casterType(k) === "third") return "int";
  }
  return "";
}

export const spellDC = (c) => 8 + profBonus(c) + abilityMod(c, spellAbility(c) || "int") + num(c.spellBonus, 0);
export const spellAttack = (c) => profBonus(c) + abilityMod(c, spellAbility(c) || "int") + num(c.spellBonus, 0);

/** Hit dice pools: {8: {max, used}} */
export function hitDice(c) {
  const pools = {};
  for (const k of c.classes || []) {
    const hd = num(k.hd, classInfo(k.name)?.hd || 8);
    pools[hd] = pools[hd] || { max: 0, used: 0 };
    pools[hd].max += num(k.level, 0);
  }
  for (const [d, p] of Object.entries(pools)) p.used = Math.min(p.max, num(c.hdUsed?.[d], 0));
  return pools;
}

export function suggestedMaxHP(c) {
  const con = abilityMod(c, "con");
  let hp = 0;
  (c.classes || []).forEach((k, i) => {
    const hd = num(k.hd, classInfo(k.name)?.hd || 8);
    for (let l = 0; l < num(k.level, 0); l++) hp += (i === 0 && l === 0 ? hd : hd / 2 + 1) + con;
  });
  return Math.max(1, hp);
}

/* ------------------------------------------------------------- items */
/** Stats for an inventory entry, using the linked homebrew record when present. */
export function itemStats(entry, homebrew) {
  if (entry.src === "hb") {
    const h = homebrew.find((x) => x.id === entry.ref);
    if (h) return hbStats(h);
  }
  return entry.x || {};
}

export function hbStats(h) {
  const t = (h.type || "").toLowerCase();
  return {
    kind: t === "weapon" ? "weapon" : t === "armor" || t === "shield" ? "armor" : "magic",
    dmg: h.dmg, dtype: h.dtype, props: String(h.props || "").split(",").map((s) => s.trim()).filter(Boolean),
    bonus: num(h.bonus, 0), ranged: /ranged/i.test(h.props || "") || /bow|sling|dart/i.test(h.name || ""),
    acat: t === "shield" ? "Shield" : h.acat || "", ac: num(h.ac, 0) || null, dexb: h.acat !== "Heavy",
    dexmax: h.acat === "Medium" ? 2 : undefined, acBonus: num(h.acBonus, 0),
    attune: !!h.attune, rarity: h.rarity, wt: num(h.wt, 0), cost: h.value,
  };
}

/** Armor class from equipped armor/shield (or 10 + Dex), plus bonuses. */
export function armorClass(c, homebrew) {
  if (c.acOverride !== "" && c.acOverride != null && Number.isFinite(Number(c.acOverride))) return Number(c.acOverride);
  const dex = abilityMod(c, "dex");
  let armor = null;
  let shield = 0;
  let bonus = 0;
  for (const it of c.inventory || []) {
    if (!it.equipped) continue;
    const s = itemStats(it, homebrew);
    if (s.kind === "armor" || (s.kind === "magic" && s.ac)) {
      if (s.acat === "Shield") shield = Math.max(shield, num(s.ac, 2) || 2);
      else if (s.ac) {
        let d = s.dexb === false || s.acat === "Heavy" ? 0 : dex;
        if (s.dexmax != null) d = Math.min(d, s.dexmax);
        armor = Math.max(armor ?? 0, s.ac + d);
      }
    }
    bonus += num(s.acBonus, 0) + num(it.acBonus, 0);
  }
  let base = armor ?? 10 + dex;
  if (armor == null) {
    // Unarmored Defense
    const names = (c.classes || []).map((k) => String(k.name).toLowerCase());
    if (names.includes("barbarian")) base = Math.max(base, 10 + dex + abilityMod(c, "con"));
    if (names.includes("monk") && !shield) base = Math.max(base, 10 + dex + abilityMod(c, "wis"));
  }
  return base + shield + bonus + num(c.acBonus, 0);
}

/** Weapon attacks derived from the inventory. */
export function weaponAttacks(c, homebrew) {
  const list = (c.inventory || []).filter((it) => itemStats(it, homebrew).kind === "weapon");
  const shown = list.some((i) => i.equipped) ? list.filter((i) => i.equipped) : list;
  const pb = profBonus(c);
  return shown.map((it) => {
    const s = itemStats(it, homebrew);
    const props = (s.props || []).map((p) => p.toLowerCase());
    const str = abilityMod(c, "str");
    const dex = abilityMod(c, "dex");
    const ab = props.includes("finesse") ? Math.max(str, dex) : s.ranged && !props.includes("thrown") ? dex : str;
    const bonus = num(s.bonus, 0) + num(it.bonus, 0);
    const hit = ab + (it.prof === false ? 0 : pb) + bonus;
    const dmgMod = ab + bonus;
    const dice = s.dmg || "1";
    return {
      uid: it.uid, name: it.name, hit,
      dmg: `${dice}${dmgMod ? (dmgMod > 0 ? "+" : "") + dmgMod : ""}`,
      dmg2: s.dmg2 ? `${s.dmg2}${dmgMod ? (dmgMod > 0 ? "+" : "") + dmgMod : ""}` : "",
      dtype: (s.dtype || "").toLowerCase(), range: s.range || "", mastery: s.mastery || "",
      props: s.props || [],
    };
  });
}

export function carried(c, homebrew) {
  let wt = 0;
  for (const it of c.inventory || []) {
    const w = it.src === "hb" ? num(itemStats(it, homebrew).wt, num(it.wt, 0)) : num(it.wt, 0);
    wt += w * num(it.qty, 1);
  }
  const coins = ["cp", "sp", "ep", "gp", "pp"].reduce((a, k) => a + num(c.money?.[k], 0), 0);
  wt += coins / 50;
  return { wt: Math.round(wt * 10) / 10, cap: num(c.abil?.str, 10) * 15 };
}

export function wealthGp(c) {
  const m = c.money || {};
  return num(m.cp) / 100 + num(m.sp) / 10 + num(m.ep) / 2 + num(m.gp) + num(m.pp) * 10;
}
