// Which subclasses belong to which class, and when a class gets one.
// Names and the books they're printed in only (no rules text): enough to stop
// a Wizard taking "Eldritch Knight" and to offer the right list per class.

export const BOOKS = {
  PHB14: "Player's Handbook (2014)",
  PHB24: "Player's Handbook (2024)",
  DMG: "Dungeon Master's Guide (2014)",
  SCAG: "Sword Coast Adventurer's Guide",
  XGE: "Xanathar's Guide to Everything",
  TCE: "Tasha's Cauldron of Everything",
  GGR: "Guildmasters' Guide to Ravnica",
  MOT: "Mythic Odysseys of Theros",
  EGW: "Explorer's Guide to Wildemount",
  ERLW: "Eberron: Rising from the Last War",
  FTD: "Fizban's Treasury of Dragons",
  VRGR: "Van Richten's Guide to Ravenloft",
  DSDQ: "Dragonlance: Shadow of the Dragon Queen",
  BGG: "Bigby Presents: Glory of the Giants",
};

// [name, sources, aliases]
const L = (name, src, aka = []) => ({ name, src: src.split(" "), aka });

export const SUBCLASSES = {
  artificer: [
    L("Alchemist", "ERLW TCE"), L("Armorer", "TCE"), L("Artillerist", "ERLW TCE"), L("Battle Smith", "ERLW TCE"),
  ],
  barbarian: [
    L("Path of the Berserker", "PHB14 PHB24", ["Berserker"]), L("Path of the Totem Warrior", "PHB14", ["Totem Warrior"]),
    L("Path of the Wild Heart", "PHB24"), L("Path of the World Tree", "PHB24"), L("Path of the Zealot", "XGE PHB24", ["Zealot"]),
    L("Path of the Ancestral Guardian", "XGE"), L("Path of the Storm Herald", "XGE"), L("Path of the Battlerager", "SCAG"),
    L("Path of the Beast", "TCE"), L("Path of Wild Magic", "TCE", ["Wild Magic"]), L("Path of the Giant", "BGG"),
  ],
  bard: [
    L("College of Lore", "PHB14 PHB24", ["Lore"]), L("College of Valor", "PHB14 PHB24", ["Valor"]), L("College of Dance", "PHB24"),
    L("College of Glamour", "XGE PHB24", ["Glamour"]), L("College of Swords", "XGE"), L("College of Whispers", "XGE"),
    L("College of Creation", "TCE"), L("College of Eloquence", "MOT TCE"), L("College of Spirits", "VRGR"),
  ],
  cleric: [
    L("Life Domain", "PHB14 PHB24", ["Life"]), L("Light Domain", "PHB14 PHB24", ["Light"]), L("Trickery Domain", "PHB14 PHB24", ["Trickery"]),
    L("War Domain", "PHB14 PHB24", ["War"]), L("Knowledge Domain", "PHB14", ["Knowledge"]), L("Nature Domain", "PHB14", ["Nature"]),
    L("Tempest Domain", "PHB14", ["Tempest"]), L("Death Domain", "DMG", ["Death"]), L("Arcana Domain", "SCAG", ["Arcana"]),
    L("Forge Domain", "XGE", ["Forge"]), L("Grave Domain", "XGE", ["Grave"]), L("Order Domain", "GGR TCE", ["Order"]),
    L("Peace Domain", "TCE", ["Peace"]), L("Twilight Domain", "TCE", ["Twilight"]),
  ],
  druid: [
    L("Circle of the Land", "PHB14 PHB24", ["Land"]), L("Circle of the Moon", "PHB14 PHB24", ["Moon"]), L("Circle of the Sea", "PHB24"),
    L("Circle of the Stars", "TCE PHB24", ["Circle of Stars", "Stars"]), L("Circle of Dreams", "XGE"),
    L("Circle of the Shepherd", "XGE"), L("Circle of Spores", "GGR TCE", ["Spores"]), L("Circle of Wildfire", "TCE", ["Wildfire"]),
  ],
  fighter: [
    L("Champion", "PHB14 PHB24"), L("Battle Master", "PHB14 PHB24"), L("Eldritch Knight", "PHB14 PHB24"), L("Psi Warrior", "TCE PHB24"),
    L("Purple Dragon Knight", "SCAG", ["Banneret"]), L("Arcane Archer", "XGE"), L("Cavalier", "XGE"), L("Samurai", "XGE"),
    L("Rune Knight", "TCE"), L("Echo Knight", "EGW"),
  ],
  monk: [
    L("Warrior of Mercy", "PHB24"), L("Warrior of Shadow", "PHB24"), L("Warrior of the Elements", "PHB24"),
    L("Warrior of the Open Hand", "PHB24"), L("Way of the Open Hand", "PHB14", ["Open Hand"]), L("Way of Shadow", "PHB14", ["Shadow"]),
    L("Way of the Four Elements", "PHB14"), L("Way of the Long Death", "SCAG"), L("Way of the Sun Soul", "SCAG XGE"),
    L("Way of the Drunken Master", "XGE"), L("Way of the Kensei", "XGE"), L("Way of Mercy", "TCE"),
    L("Way of the Astral Self", "TCE"), L("Way of the Ascendant Dragon", "FTD"),
  ],
  paladin: [
    L("Oath of Devotion", "PHB14 PHB24", ["Devotion"]), L("Oath of the Ancients", "PHB14 PHB24"), L("Oath of Vengeance", "PHB14 PHB24"),
    L("Oath of Glory", "MOT TCE PHB24"), L("Oathbreaker", "DMG"), L("Oath of the Crown", "SCAG"), L("Oath of Conquest", "XGE"),
    L("Oath of Redemption", "XGE"), L("Oath of the Watchers", "TCE"),
  ],
  ranger: [
    L("Hunter", "PHB14 PHB24"), L("Beast Master", "PHB14 PHB24"), L("Fey Wanderer", "TCE PHB24"), L("Gloom Stalker", "XGE PHB24"),
    L("Horizon Walker", "XGE"), L("Monster Slayer", "XGE"), L("Swarmkeeper", "TCE"), L("Drakewarden", "FTD"),
  ],
  rogue: [
    L("Thief", "PHB14 PHB24"), L("Assassin", "PHB14 PHB24"), L("Arcane Trickster", "PHB14 PHB24"), L("Soulknife", "TCE PHB24"),
    L("Mastermind", "SCAG XGE"), L("Swashbuckler", "SCAG XGE"), L("Inquisitive", "XGE"), L("Scout", "XGE"), L("Phantom", "TCE"),
  ],
  sorcerer: [
    L("Aberrant Sorcery", "PHB24"), L("Clockwork Sorcery", "PHB24"), L("Draconic Sorcery", "PHB24"), L("Wild Magic Sorcery", "PHB24"),
    L("Draconic Bloodline", "PHB14", ["Draconic"]), L("Wild Magic", "PHB14"), L("Storm Sorcery", "SCAG XGE"), L("Divine Soul", "XGE"),
    L("Shadow Magic", "XGE"), L("Aberrant Mind", "TCE"), L("Clockwork Soul", "TCE"), L("Lunar Sorcery", "DSDQ"),
  ],
  warlock: [
    L("Archfey Patron", "PHB24"), L("Celestial Patron", "PHB24"), L("Fiend Patron", "PHB24"), L("Great Old One Patron", "PHB24"),
    L("The Archfey", "PHB14", ["Archfey"]), L("The Fiend", "PHB14", ["Fiend"]), L("The Great Old One", "PHB14", ["Great Old One"]),
    L("The Undying", "SCAG"), L("The Celestial", "XGE", ["Celestial"]), L("The Hexblade", "XGE", ["Hexblade"]),
    L("The Fathomless", "TCE", ["Fathomless"]), L("The Genie", "TCE", ["Genie"]), L("The Undead", "VRGR"),
  ],
  wizard: [
    L("Abjurer", "PHB24"), L("Diviner", "PHB24"), L("Evoker", "PHB24"), L("Illusionist", "PHB24"),
    L("School of Abjuration", "PHB14", ["Abjuration"]), L("School of Conjuration", "PHB14", ["Conjuration"]),
    L("School of Divination", "PHB14", ["Divination"]), L("School of Enchantment", "PHB14", ["Enchantment"]),
    L("School of Evocation", "PHB14", ["Evocation"]), L("School of Illusion", "PHB14", ["Illusion"]),
    L("School of Necromancy", "PHB14", ["Necromancy"]), L("School of Transmutation", "PHB14", ["Transmutation"]),
    L("Bladesinging", "SCAG TCE", ["Bladesinger"]), L("War Magic", "XGE"), L("Order of Scribes", "TCE"),
    L("Chronurgy Magic", "EGW", ["Chronurgy"]), L("Graviturgy Magic", "EGW", ["Graviturgy"]),
  ],
};

const norm = (s) => String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const classKey = (name) => norm(name);

/** Level at which a class picks its subclass. */
export function subclassLevel(cls, edition) {
  const k = classKey(cls);
  if (edition === "2014") {
    if (["cleric", "sorcerer", "warlock"].includes(k)) return 1;
    if (["druid", "wizard"].includes(k)) return 2;
  }
  return 3;
}

/** Subclasses a class can take, the edition's Player's Handbook first. */
export function subclassesFor(cls, edition) {
  const list = SUBCLASSES[classKey(cls)] || [];
  const phb = edition === "2014" ? "PHB14" : "PHB24";
  return [...list].sort((a, b) => (b.src.includes(phb) - a.src.includes(phb)) || a.name.localeCompare(b.name));
}

function matches(entry, s) {
  return norm(entry.name) === s || entry.aka.some((a) => norm(a) === s);
}

/** The official entry for this class's subclass, or null. */
export function findSubclass(cls, sub) {
  const s = norm(sub);
  return (SUBCLASSES[classKey(cls)] || []).find((e) => matches(e, s)) || null;
}

/** Classes whose official subclass list has this name. */
export function subclassOwners(sub) {
  const s = norm(sub);
  return Object.entries(SUBCLASSES).filter(([, list]) => list.some((e) => matches(e, s))).map(([k]) => cap(k));
}

/**
 * Can this class take this subclass at this level?
 * { ok, kind: "class" | "level", msg }
 */
export function checkSubclass(cls, sub, level, edition) {
  if (!String(sub || "").trim()) return { ok: true };
  const key = classKey(cls);
  const name = cap(key || "this class");
  if (SUBCLASSES[key] && !findSubclass(cls, sub)) {
    const owners = subclassOwners(sub);
    if (owners.length) {
      return { ok: false, kind: "class", msg: `${String(sub).trim()} is a ${owners.join(" or ")} subclass, so a ${name} can't take it.` };
    }
  }
  if (SUBCLASSES[key]) {
    const need = subclassLevel(cls, edition);
    if (Number(level) < need) return { ok: false, kind: "level", msg: `${name}s choose a subclass at ${name} level ${need}, so a level ${Number(level) || 0} ${name} can't have one yet.` };
  }
  return { ok: true };
}

const SHORT = {
  PHB14: "PHB 2014", PHB24: "PHB 2024", DMG: "DMG", SCAG: "Sword Coast", XGE: "Xanathar's", TCE: "Tasha's",
  GGR: "Ravnica", MOT: "Theros", EGW: "Wildemount", ERLW: "Eberron", FTD: "Fizban's", VRGR: "Van Richten's",
  DSDQ: "Dragonlance", BGG: "Bigby's",
};
export const sourceLabel = (entry) => entry.src.map((s) => BOOKS[s] || s).join(", ");
export const shortSource = (entry) => entry.src.map((s) => SHORT[s] || s).join(", ");
export const levelHint = (cls, edition) => {
  const name = cap(classKey(cls));
  return `${name}s choose a subclass at ${name} level ${subclassLevel(cls, edition)}.`;
};
