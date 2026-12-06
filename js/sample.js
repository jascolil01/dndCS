// A sample character shown on first visit so every feature has something in it.
// It stays in memory until the person edits it (then it's saved like any other).

const W = "sample-wren";
const LANTERN = "sample-lantern";

export const SAMPLE = {
  char: {
    id: W, sample: true, name: "Wren Ashdown", player: "", edition: "2024",
    classes: [{ name: "Rogue", sub: "Thief", level: 3, hd: 8 }],
    species: "Halfling", background: "Criminal", alignment: "Chaotic good", xp: 1250,
    abil: { str: 8, dex: 17, con: 14, int: 12, wis: 13, cha: 10 },
    saves: { dex: true, int: true },
    skills: { acrobatics: 1, deception: 1, investigation: 1, perception: 2, "sleight-of-hand": 1, stealth: 2 },
    jack: false,
    hp: { max: 24, cur: 17, temp: 0 }, hdUsed: { 8: 1 }, death: { s: 0, f: 0 },
    acOverride: "", acBonus: 0, initBonus: 0, speed: 30, inspiration: true,
    conditions: [], exhaustion: 0, concentration: "",
    spellAbility: "", spellBonus: 0,
    slots: Array.from({ length: 9 }, () => ({ max: 0, used: 0 })), pact: { max: 0, lvl: 0, used: 0 },
    spells: [],
    inventory: [
      { uid: "s1", name: "Shortsword", qty: 1, wt: 2, equipped: true, attuned: false, src: "srd", ref: "shortsword", cat: "equipment", ed: "2024",
        sub: "Martial Melee Weapon · 1d6 piercing · 10 gp", x: { cost: "10 gp", wt: 2, kind: "weapon", dmg: "1d6", dtype: "Piercing", props: ["Finesse", "Light"], martial: true, mastery: "Vex" } },
      { uid: "s2", name: "Shortbow", qty: 1, wt: 2, equipped: true, attuned: false, src: "srd", ref: "shortbow", cat: "equipment", ed: "2024",
        sub: "Simple Ranged Weapon · 1d6 piercing · 25 gp", x: { cost: "25 gp", wt: 2, kind: "weapon", dmg: "1d6", dtype: "Piercing", props: ["Ammunition", "Two-Handed"], ranged: true, range: "80/320 ft.", mastery: "Vex" } },
      { uid: "s3", name: "Arrows", qty: 17, wt: 0.05, equipped: false, attuned: false, src: "srd", ref: "arrows", cat: "equipment", ed: "2024",
        sub: "Ammunition · 1 gp for 20", x: { cost: "1 gp", kind: "gear" }, notes: "Started with 20. Lost three in the flooded nave." },
      { uid: "s4", name: "Leather Armor", qty: 1, wt: 10, equipped: true, attuned: false, src: "srd", ref: "leather-armor", cat: "equipment", ed: "2024",
        sub: "Light armor · AC 11 + Dex modifier · 10 gp", x: { cost: "10 gp", wt: 10, kind: "armor", acat: "Light", ac: 11, dexb: true } },
      { uid: "s5", name: "Thieves' Tools", qty: 1, wt: 1, equipped: false, attuned: false, src: "srd", ref: "thieves-tools", cat: "equipment", ed: "2024",
        sub: "Tools · 25 gp", x: { cost: "25 gp", wt: 1, kind: "tool" } },
      { uid: "s6", name: "Burglar's Pack", qty: 1, wt: 20, equipped: false, attuned: false, src: "srd", ref: "burglars-pack", cat: "equipment", ed: "2024",
        sub: "Equipment pack · 16 gp", x: { cost: "16 gp", wt: 20, kind: "gear" } },
      { uid: "s7", name: "Potions of Healing", qty: 2, wt: 0.5, equipped: false, attuned: false, src: "srd", ref: "potions-of-healing", cat: "magic-items", ed: "2024",
        sub: "Potion, common", x: { kind: "magic", rarity: "Common", cat: "Potions" }, notes: "Heals 2d4 + 2." },
      { uid: "s8", name: "Lantern of the Quiet Moth", qty: 1, wt: 2, equipped: true, attuned: false, src: "hb", ref: LANTERN, charges: { max: 3, used: 1 } },
      { uid: "s9", name: "Waterlogged ledger", qty: 1, wt: 1, equipped: false, attuned: false, src: "custom", sub: "Evidence",
        notes: "Payments to Ssek'reth, signed with the harbourmaster's seal. Pages 12 to 19 are still legible." },
    ],
    attacks: [],
    money: { cp: 8, sp: 14, ep: 0, gp: 77, pp: 0 },
    text: {
      features: "Sneak Attack (2d6), once per turn\nThieves' Cant\nWeapon Mastery: Shortsword (Vex), Shortbow (Vex)\nCunning Action: Dash, Disengage or Hide as a Bonus Action\nSteady Aim\nThief: Fast Hands, Second-Story Work\nHalfling: Brave, Halfling Nimbleness, Luck, Naturally Stealthy\nAlert (origin feat from Criminal)",
      profs: "Armor: Light\nWeapons: Simple, and Martial weapons with the Finesse or Light property\nTools: Thieves' Tools\nLanguages: Common, Halfling, Thieves' Cant",
      personality: "Counts the exits in every room. Laughs too loudly when nervous.",
      ideals: "Nobody should be owned, by a guild or a debt.",
      bonds: "Owes Brother Aldous for hiding her the winter she ran from the Docklight crew.",
      flaws: "Can't leave a locked box alone.",
      appearance: "Three foot two, freckled, ink-stained fingers, a grey cloak two sizes too big.",
      backstory: "Grew up running messages for the Docklight smugglers in Saltmere. Left when they started moving people instead of brandy.",
      notes: "",
    },
    created: 0, updated: 0,
  },
  sessions: [
    {
      id: "sample-s3", charId: W, num: 3, date: "2026-11-22", title: "Smugglers under the Fishmarket",
      recap: "Doran and I tailed two Docklight runners from the Fishmarket to a cellar full of salt barrels. Half the barrels held brandy. The other half held chains.\n\nWe got out with a manifest that mentions \"the bell\" and a delivery due at low tide. Mira paid us 40 gp each and asked us to keep the chapel in mind.",
      loot: "40 gp from Mira, the cellar manifest", npcs: "Mira Thorne (fence, our contact), Gull (Docklight runner, ran off)",
      threads: "What is \"the bell\"? Who is buying the people in the chains?", xp: 300, created: 0,
    },
    {
      id: "sample-s4", charId: W, num: 4, date: "2026-11-29", title: "The Bell Under Saltmere",
      recap: "We followed the tide tunnels beneath Saltmere chapel to find the missing bell-ringer. **Brother Aldous** was alive, chained beside a drowned bell that rings on its own at low tide.\n\nA sahuagin priestess, **Ssek'reth**, has been using its toll to call something up from the deep. We fought two of her guards in the flooded nave. Wren picked the chain lock while Doran held the stairs.\n\nSsek'reth escaped through a sea gate before we could reach her, but left behind a ledger of payments signed with the harbourmaster's seal. Wren pocketed a strange brass lantern from the altar.",
      loot: "Lantern of the Quiet Moth (homebrew), 40 gp in old crowns, waterlogged ledger",
      npcs: "Brother Aldous (rescued bell-ringer), Ssek'reth (sahuagin priestess, escaped), Harbourmaster Vell (named in the ledger)",
      threads: "Next low tide is in three days and the bell will ring again. Confront Harbourmaster Vell? Aldous wants the bell destroyed; the temple wants it kept.",
      xp: 350, created: 0,
    },
  ],
  hb: [
    {
      id: LANTERN, name: "Lantern of the Quiet Moth", type: "Wondrous item", rarity: "Uncommon", attune: false, attuneNote: "",
      desc: "A tarnished brass lantern with a moth etched on each pane. While lit, it sheds Dim Light in a 20-foot radius that only you and creatures you choose can see.\n\nAs a Magic action, you can expend 1 charge to make the light invisible to everyone for 10 minutes. While it is, you have Advantage on Dexterity (Stealth) checks made in darkness.",
      dmg: "", dtype: "", bonus: 0, props: "", ac: 0, acat: "", acBonus: 0, charges: 3, recharge: "1d3 at dusk", wt: 2, value: "Unknown",
      origin: "Session 4: taken from the altar under Saltmere chapel", created: 1,
    },
  ],
};
