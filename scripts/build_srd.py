#!/usr/bin/env python3
"""Build the app's rules reference data from the open 5e SRD database.

Usage:
    git clone --depth 1 https://github.com/5e-bits/5e-database.git /tmp/5e-database
    python3 scripts/build_srd.py /tmp/5e-database

Writes data/<edition>/<category>.json (one JSON array, one record per line)
and data/<edition>/index.json (names only, for fast search) for both the
2014 rules (SRD 5.1) and the 2024 rules (SRD 5.2). Both SRDs are released by
Wizards of the Coast under CC-BY-4.0; see data/LICENSE.md.

Every record has:
    id  stable id            n  name
    s   one-line subtitle    b  body text (a small Markdown subset)
    x   optional structured fields the app uses (item stats, spell level...)
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data")

ABIL = {"str": "STR", "dex": "DEX", "con": "CON", "int": "INT", "wis": "WIS", "cha": "CHA"}


def load(src, edition, name):
    path = os.path.join(src, "src", edition, "en", f"5e-SRD-{name}.json")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def text(v):
    """desc fields are a string or a list of paragraphs."""
    if v is None:
        return ""
    if isinstance(v, list):
        return "\n\n".join(str(p).strip() for p in v if str(p).strip())
    return clean(str(v))


def clean(t):
    # 2024 text uses "  \n" and "\n  " for paragraph breaks; normalise.
    t = t.replace("\r", "")
    t = re.sub(r"[ \t]+\n", "\n", t)
    t = re.sub(r"\n[ \t]+", "\n", t)
    t = re.sub(r"(?<!\n)\n(?!\n|[-*|#]|\d+\.)", "\n\n", t)
    t = re.sub(r"(\w)- (\w)", lambda m: m.group(1) + m.group(2) if m.group(2).islower() else m.group(0), t)
    return t.strip()


def desc(r):
    return text(r.get("desc") if r.get("desc") is not None else r.get("description"))


def names(lst, key="name"):
    return ", ".join(x[key] for x in (lst or []) if isinstance(x, dict) and key in x)


def cost_str(c):
    if c is None:
        return ""
    if isinstance(c, (int, float)):
        return f"{c:g} gp"
    return f"{c.get('quantity', 0):g} {c.get('unit', 'gp')}"


def sign(n):
    return f"+{n}" if n >= 0 else str(n)


def mod(score):
    return (score - 10) // 2


def fmt_cr(cr):
    return {0.125: "1/8", 0.25: "1/4", 0.5: "1/2"}.get(cr, f"{cr:g}")


def rec(id_, n, s, b, x=None):
    r = {"id": id_, "n": n, "s": s, "b": b.strip()}
    if x:
        r["x"] = {k: v for k, v in x.items() if v not in (None, "", [], False)}
    return r


# ---------------------------------------------------------------- spells
def build_spells(src, ed):
    out = []
    for r in load(src, ed, "Spells"):
        lvl = r.get("level", 0)
        school = r["school"]["name"]
        sub = f"{school} cantrip" if lvl == 0 else f"Level {lvl} {school}"
        if r.get("ritual"):
            sub += " (ritual)"
        comps = ", ".join(r.get("components", []))
        if r.get("material"):
            comps += f" ({r['material'].rstrip('.')})"
        dur = r.get("duration", "")
        if r.get("concentration") and "oncentration" not in dur:
            dur = "Concentration, " + dur[0].lower() + dur[1:]
        classes = [c["name"] for c in r.get("classes", [])]
        b = [
            f"**Casting time:** {r.get('casting_time', '')}",
            f"**Range:** {r.get('range', '')}",
            f"**Components:** {comps}",
            f"**Duration:** {dur}",
            f"**Classes:** {', '.join(classes)}",
            "",
            desc(r),
        ]
        hl = text(r.get("higher_level"))
        if hl:
            b += ["", ("**Using a higher-level spell slot.** " if ed == "2024" else "**At higher levels.** ") + hl]
        out.append(rec(r["index"], r["name"], sub, "\n".join(b), {
            "lvl": lvl, "school": school, "classes": classes,
            "conc": bool(r.get("concentration")), "rit": bool(r.get("ritual")),
            "ct": r.get("casting_time", ""), "range": r.get("range", ""), "dur": dur,
        }))
    return out


# ---------------------------------------------------------------- equipment
def eq_categories(r):
    if "equipment_categories" in r:
        return [c["name"] for c in r["equipment_categories"]]
    cats = [r["equipment_category"]["name"]]
    for k in ("gear_category", "tool_category", "vehicle_category"):
        v = r.get(k)
        if isinstance(v, dict):
            cats.append(v["name"])
        elif isinstance(v, str):
            cats.append(v)
    if r.get("category_range"):
        cats.append(r["category_range"] + " Weapons")
    if r.get("armor_category"):
        cats.append(r["armor_category"] + " Armor")
    return cats


def build_equipment(src, ed):
    out = []
    for r in load(src, ed, "Equipment"):
        cats = eq_categories(r)
        joined = " ".join(cats)
        x = {"cost": cost_str(r.get("cost")), "wt": r.get("weight")}
        rows = []
        if "Weapon" in joined:
            x["kind"] = "weapon"
            dmg = r.get("damage") or {}
            x["dmg"] = dmg.get("damage_dice", "")
            x["dtype"] = (dmg.get("damage_type") or {}).get("name", "")
            props = [p["name"] for p in r.get("properties", [])]
            x["props"] = props
            x["ranged"] = "Ranged" in joined
            x["martial"] = "Martial" in joined
            two = (r.get("two_handed_damage") or {}).get("damage_dice")
            rng = r.get("range") or {}
            thr = r.get("throw_range") or {}
            group = next((c for c in cats if c.startswith(("Simple", "Martial")) and ("Melee" in c or "Ranged" in c)), "Weapon")
            sub = f"{group.rstrip('s')} · {x['dmg']} {x['dtype'].lower()}".strip()
            rows.append(f"**Damage:** {x['dmg']} {x['dtype'].lower()}" + (f" (versatile {two})" if two else ""))
            if two:
                x["dmg2"] = two
            if props:
                rows.append(f"**Properties:** {', '.join(props)}")
            if x["ranged"] and rng.get("long"):
                x["range"] = f"{rng['normal']}/{rng['long']} ft."
                rows.append(f"**Range:** {x['range']}")
            elif thr.get("normal"):
                x["range"] = f"{thr['normal']}/{thr['long']} ft."
                rows.append(f"**Thrown range:** {x['range']}")
            if r.get("mastery"):
                x["mastery"] = r["mastery"]["name"]
                rows.append(f"**Mastery:** {x['mastery']}")
        elif "Armor" in joined or "Shield" in joined:
            x["kind"] = "armor"
            ac = r.get("armor_class") or {}
            acat = r.get("armor_category") or next((c.replace(" Armor", "") for c in cats if c.endswith(" Armor") or c == "Shields"), "")
            acat = "Shield" if acat.startswith("Shield") else acat
            x["acat"] = acat
            x["ac"] = ac.get("base")
            x["dexb"] = bool(ac.get("dex_bonus"))
            if ac.get("max_bonus") is not None:
                x["dexmax"] = ac["max_bonus"]
            acs = f"+{ac.get('base')}" if acat == "Shield" else str(ac.get("base"))
            if x["dexb"] and acat != "Shield":
                acs += " + Dex modifier" + (f" (max {ac['max_bonus']})" if ac.get("max_bonus") is not None else "")
            sub = f"{acat} armor · AC {acs}" if acat != "Shield" else f"Shield · AC {acs}"
            rows.append(f"**Armor class:** {acs}")
            if r.get("str_minimum"):
                rows.append(f"**Strength required:** {r['str_minimum']}")
                x["strmin"] = r["str_minimum"]
            if r.get("stealth_disadvantage"):
                rows.append("**Stealth:** Disadvantage")
                x["stealth"] = True
            if r.get("don_time"):
                rows.append(f"**Don / doff:** {r['don_time']} / {r.get('doff_time', '')}")
        else:
            x["kind"] = "tool" if "Tool" in joined or "Instrument" in joined or "Gaming" in joined else (
                "mount" if "Mount" in joined or "Vehicle" in joined else "gear")
            sub = " · ".join(dict.fromkeys(c for c in cats if c not in ("Adventuring Gear",))) or "Adventuring gear"
            if r.get("speed"):
                sp = r["speed"]
                rows.append(f"**Speed:** {sp.get('quantity')} {sp.get('unit')}")
            if r.get("capacity"):
                rows.append(f"**Carrying capacity:** {r['capacity']}")
            if r.get("ability"):
                rows.append(f"**Ability:** {r['ability'].get('name', '')}")
            if r.get("utilize"):
                rows.append("**Utilize:** " + "; ".join(u.get("name", "") + (f" (DC {u['dc']['dc_value']})" if u.get("dc") else "") for u in r["utilize"]))
            if r.get("craft"):
                rows.append("**Craft:** " + names(r["craft"]))
            if r.get("contents"):
                rows.append("**Contents:** " + ", ".join(f"{c.get('quantity', 1)} × {c['item']['name']}" for c in r["contents"] if c.get("item")))
        if x["cost"]:
            sub += f" · {x['cost']}"
            rows.append(f"**Cost:** {x['cost']}")
        if r.get("weight"):
            rows.append(f"**Weight:** {r['weight']:g} lb.")
        body = "\n".join(rows)
        extra = desc(r)
        notes = text(r.get("notes")) if r.get("notes") else ""
        if r.get("special"):
            extra = (extra + "\n\n" + text(r["special"])).strip()
        if extra or notes:
            body += "\n\n" + "\n\n".join(t for t in (extra, notes) if t)
        out.append(rec(r["index"], r["name"], sub, body, x))
    for r in load(src, ed, "Poisons"):
        c = cost_str(r.get("cost"))
        out.append(rec("poison-" + r["index"], r["name"], f"Poison ({r.get('type', '')}) · {c}",
                       f"**Type:** {r.get('type', '').title()}\n**Cost:** {c}\n\n{desc(r)}",
                       {"kind": "gear", "cost": c}))
    return out


# ---------------------------------------------------------------- magic items
def build_magic_items(src, ed):
    out = []
    for r in load(src, ed, "Magic-Items"):
        body = desc(r)
        rarity = (r.get("rarity") or {}).get("name", "")
        first = body.split("\n", 1)[0].strip()
        attune = r.get("attunement")
        if attune is None:
            attune = "requires attunement" in first.lower()
        cat = (r.get("equipment_category") or {}).get("name", "")
        if len(first) < 120 and not first.endswith("."):
            sub = first
            body = body[len(first):].strip()
        else:
            sub = cat or "Magic item"
        if rarity and rarity.split(" ")[0].lower() not in sub.lower():
            sub += f", {rarity.lower()}"
        if attune and "attunement" not in sub.lower():
            sub += " (requires attunement)"
        body = re.sub(r"([a-z.]):([A-Z])", r"\1:\n\n\2", body)
        x = {"kind": "magic", "rarity": rarity, "attune": bool(attune), "cat": cat}
        if r.get("limited-to"):
            body += f"\n\n*Limited to: {r['limited-to']}*"
        out.append(rec(r["index"], r["name"], sub, body, x))
    return out


# ---------------------------------------------------------------- monsters
def build_monsters(src, ed):
    out = []
    for r in load(src, ed, "Monsters"):
        typ = r.get("type", "")
        if r.get("subtype"):
            typ += f" ({r['subtype']})"
        sub = f"{r.get('size', '')} {typ}, {r.get('alignment', '')} · CR {fmt_cr(r.get('challenge_rating', 0))}"
        acs = ", ".join(f"{a['value']}" + (f" ({a['type']})" if a.get("type") and a["type"] != "dex" else "") for a in r.get("armor_class", []))
        speed = ", ".join(f"{k} {v}" if k != "walk" else str(v) for k, v in (r.get("speed") or {}).items() if k != "hover")
        b = [f"**Armor class:** {acs}",
             f"**Hit points:** {r.get('hit_points')} ({r.get('hit_points_roll') or r.get('hit_dice', '')})",
             f"**Speed:** {speed}", "",
             "| STR | DEX | CON | INT | WIS | CHA |", "|---|---|---|---|---|---|",
             "| " + " | ".join(f"{r.get(a, 10)} ({sign(mod(r.get(a, 10)))})" for a in
                              ("strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma")) + " |", ""]
        saves = [p for p in r.get("proficiencies", []) if p["proficiency"]["index"].startswith("saving-throw")]
        skills = [p for p in r.get("proficiencies", []) if p["proficiency"]["index"].startswith("skill")]
        if saves:
            b.append("**Saving throws:** " + ", ".join(f"{p['proficiency']['name'].split(': ')[1].title()} {sign(p['value'])}" for p in saves))
        if skills:
            b.append("**Skills:** " + ", ".join(f"{p['proficiency']['name'].split(': ')[1]} {sign(p['value'])}" for p in skills))
        for k, lbl in (("damage_vulnerabilities", "Vulnerabilities"), ("damage_resistances", "Resistances"), ("damage_immunities", "Damage immunities")):
            if r.get(k):
                b.append(f"**{lbl}:** {', '.join(r[k])}")
        if r.get("condition_immunities"):
            b.append(f"**Condition immunities:** {names(r['condition_immunities'])}")
        senses = ", ".join(f"{k.replace('_', ' ')} {v}" for k, v in (r.get("senses") or {}).items())
        b.append(f"**Senses:** {senses}")
        b.append(f"**Languages:** {r.get('languages') or '—'}")
        b.append(f"**Challenge:** {fmt_cr(r.get('challenge_rating', 0))} ({r.get('xp', 0):,} XP) · **Proficiency bonus:** {sign(r.get('proficiency_bonus', 2))}")

        def block(title, items):
            if not items:
                return
            b.extend(["", f"### {title}"])
            for a in items:
                use = a.get("usage") or {}
                u = ""
                if use.get("type") == "per day":
                    u = f" ({use.get('times')}/Day)"
                elif use.get("type") == "recharge on roll":
                    u = f" (Recharge {use.get('min_value')}–6)"
                elif use.get("type") == "recharge after rest":
                    u = " (Recharges after a Short or Long Rest)"
                b.append(f"**{a['name']}{u}.** {text(a.get('desc'))}")
                b.append("")
        block("Traits", r.get("special_abilities"))
        block("Actions", r.get("actions"))
        block("Bonus actions", r.get("bonus_actions"))
        block("Reactions", r.get("reactions"))
        block("Legendary actions", r.get("legendary_actions"))
        if desc(r):
            b.extend(["", desc(r)])
        out.append(rec(r["index"], r["name"], sub, "\n".join(b), {"cr": r.get("challenge_rating", 0), "type": r.get("type", "")}))
    return out


# ---------------------------------------------------------------- rules / glossary
def build_rules(src, ed):
    out = []
    parents = {}
    for r in load(src, ed, "Rules"):
        for s in r.get("subsections", []):
            parents[s["index"]] = r["name"]
    for r in load(src, ed, "Rule-Sections"):
        body = desc(r)
        body = re.sub(r"^#+ " + re.escape(r["name"]) + r"\s*\n", "", body.strip())
        out.append(rec(r["index"], r["name"], parents.get(r["index"], "Rules"), body))
    return out


def build_conditions(src, ed):
    return [rec(r["index"], r["name"], "Condition", desc(r)) for r in load(src, ed, "Conditions")]


def build_glossary(src, ed):
    out = []
    groups = [("Damage-Types", "Damage type"), ("Magic-Schools", "School of magic"),
              ("Weapon-Properties", "Weapon property"), ("Weapon-Mastery-Properties", "Weapon mastery property"),
              ("Skills", "Skill"), ("Ability-Scores", "Ability score"), ("Alignments", "Alignment"),
              ("Languages", "Language")]
    for f, label in groups:
        for r in load(src, ed, f):
            b = desc(r)
            sub = label
            if f == "Skills":
                sub = f"Skill ({r['ability_score']['name']})"
            if f == "Ability-Scores":
                sub = f"Ability score ({r.get('full_name', r['name'])})"
                if r.get("skills"):
                    b += f"\n\n**Skills:** {names(r['skills'])}"
            if f == "Languages":
                bits = []
                if r.get("type"):
                    bits.append(f"**Type:** {r['type']}")
                if r.get("is_rare") is not None:
                    bits.append(f"**Rarity:** {'Rare' if r['is_rare'] else 'Standard'}")
                if r.get("typical_speakers"):
                    bits.append(f"**Typical speakers:** {', '.join(r['typical_speakers'])}")
                if r.get("script"):
                    bits.append(f"**Script:** {r['script']}")
                if r.get("note"):
                    bits.append(r["note"])
                b = "\n".join(bits + ([b] if b else []))
            out.append(rec(f"{f.lower()}-{r['index']}", r.get("full_name") if f == "Alignments" and r.get("full_name") else r["name"], sub, b))
    return out


# ---------------------------------------------------------------- feats / backgrounds
def build_feats(src, ed):
    out = []
    for r in load(src, ed, "Feats"):
        pre = r.get("prerequisites")
        pres = ""
        if isinstance(pre, list) and pre:
            pres = ", ".join(f"{p['ability_score']['name']} {p['minimum_score']}+" for p in pre if p.get("ability_score"))
        elif isinstance(pre, dict) and pre.get("minimum_level"):
            pres = f"Level {pre['minimum_level']}+"
        typ = (r.get("type") or "general").replace("-", " ").title()
        sub = f"{typ} feat" + (f" · Prerequisite: {pres}" if pres else "")
        b = (f"**Prerequisite:** {pres}\n\n" if pres else "") + desc(r)
        if r.get("repeatable"):
            b += "\n\n**Repeatable.** You can take this feat more than once."
        out.append(rec(r["index"], r["name"], sub, b))
    return out


def build_backgrounds(src, ed):
    out = []
    for r in load(src, ed, "Backgrounds"):
        b = []
        if r.get("ability_scores"):
            b.append(f"**Ability scores:** {names(r['ability_scores'])}")
        if r.get("feat"):
            b.append(f"**Feat:** {r['feat']['name']}" + (f" ({r['feat']['note']})" if r["feat"].get("note") else ""))
        profs = r.get("starting_proficiencies") or r.get("proficiencies")
        if profs:
            b.append(f"**Proficiencies:** {names(profs)}")
        if r.get("starting_equipment"):
            b.append("**Equipment:** " + ", ".join(f"{e['equipment']['name']}" for e in r["starting_equipment"]) +
                     (f", {cost_str(r['starting_gold'])}" if r.get("starting_gold") else ""))
        for o in r.get("equipment_options", []) or []:
            if o.get("desc"):
                b.append(f"**Equipment:** {o['desc']}")
        if r.get("feature"):
            b += ["", f"### {r['feature']['name']}", text(r["feature"].get("desc"))]
        for k, lbl in (("personality_traits", "Personality traits"), ("ideals", "Ideals"), ("bonds", "Bonds"), ("flaws", "Flaws")):
            v = r.get(k)
            if v and v.get("from", {}).get("options"):
                b += ["", f"### {lbl}"]
                for o in v["from"]["options"]:
                    if o.get("string"):
                        b.append(f"- {o['string']}")
                    elif o.get("desc"):
                        b.append(f"- {o['desc']}")
        out.append(rec(r["index"], r["name"], "Background", "\n".join(b)))
    return out


# ---------------------------------------------------------------- species / races
def build_species(src, ed):
    out = []
    traits = {t["index"]: t for t in load(src, ed, "Traits")}
    subs = {s["index"]: s for s in load(src, ed, "Subraces") + load(src, ed, "Subspecies")}
    for r in load(src, ed, "Races") + load(src, ed, "Species"):
        b = [f"**Size:** {r.get('size', '')}" + (f" ({', '.join(r['size_options'])})" if r.get("size_options") else ""),
             f"**Speed:** {r.get('speed')} ft."]
        if r.get("type"):
            b.insert(0, f"**Creature type:** {r['type']}")
        if r.get("ability_bonuses"):
            b.append("**Ability score increase:** " + ", ".join(f"{a['ability_score']['name']} +{a['bonus']}" for a in r["ability_bonuses"]))
        if r.get("languages"):
            b.append(f"**Languages:** {names(r['languages'])}")
        for k in ("age", "alignment", "size_description", "language_desc"):
            if r.get(k):
                b += ["", r[k]]
        b += ["", "### Traits"]
        for t in r.get("traits", []):
            td = traits.get(t["index"])
            b += [f"**{t['name']}.** {desc(td) if td else ''}", ""]
        for s in r.get("subraces", []) + r.get("subspecies", []):
            sd = subs.get(s["index"])
            if not sd:
                continue
            b += [f"### {sd['name']}"]
            if desc(sd):
                b.append(desc(sd))
            if sd.get("ability_bonuses"):
                b.append("**Ability score increase:** " + ", ".join(f"{a['ability_score']['name']} +{a['bonus']}" for a in sd["ability_bonuses"]))
            for t in sd.get("racial_traits", []) + sd.get("traits", []):
                td = traits.get(t["index"])
                b += ["", f"**{t['name']}.** {desc(td) if td else ''}"]
            b.append("")
        out.append(rec(r["index"], r["name"], "Species" if ed == "2024" else "Race", "\n".join(b),
                       {"speed": r.get("speed")}))
    return out


# ---------------------------------------------------------------- classes / features
def build_classes(src, ed):
    feats = load(src, ed, "Features")
    levels = load(src, ed, "Levels")
    subclasses = load(src, ed, "Subclasses")
    out_classes, out_features = [], []
    feat_by_index = {f["index"]: f for f in feats}

    def flevel(f):
        lv = f.get("level")
        return lv if isinstance(lv, int) else int(re.sub(r"\D", "", lv.get("name", "0")) or 0) if isinstance(lv, dict) else 0

    for f in feats:
        cls = f["class"]["name"]
        sc = (f.get("subclass") or {}).get("name")
        lv = flevel(f)
        out_features.append(rec("feature-" + f["index"], f["name"], f"{cls}{' (' + sc + ')' if sc else ''} level {lv}", desc(f),
                                {"cls": cls, "lvl": lv}))
    for sc in subclasses:
        for f in sc.get("features", []) or []:
            out_features.append(rec(f"feature-{sc['index']}-{re.sub(r'[^a-z0-9]+', '-', f['name'].lower())}", f["name"],
                                    f"{sc['class']['name']} ({sc['name']}) level {f.get('level')}", text(f.get("description")),
                                    {"cls": sc["class"]["name"], "lvl": f.get("level")}))

    for c in load(src, ed, "Classes"):
        ci = c["index"]
        lv = sorted([l for l in levels if l["class"]["index"] == ci and not l.get("subclass")], key=lambda l: l["level"])
        saves = [s["name"] for s in c.get("saving_throws", [])]
        sc_ability = ((c.get("spellcasting") or {}).get("spellcasting_ability") or {}).get("index")
        if not sc_ability:
            sc_ability = {"bard": "cha", "cleric": "wis", "druid": "wis", "paladin": "cha", "ranger": "wis",
                          "sorcerer": "cha", "warlock": "cha", "wizard": "int"}.get(ci)
        slots = {}
        for l in lv:
            sp = l.get("spellcasting")
            if sp:
                arr = [sp.get(f"spell_slots_level_{i}", 0) for i in range(1, 10)]
                while arr and arr[-1] == 0:
                    arr.pop()
                slots[str(l["level"])] = arr
        b = [f"**Hit die:** d{c['hit_die']}"]
        if c.get("primary_ability"):
            b.append(f"**Primary ability:** {c['primary_ability'].get('desc', '')}")
        b.append(f"**Saving throws:** {', '.join(saves)}")
        profs = [p["name"] for p in c.get("proficiencies", []) if not p["index"].startswith("saving-throw")]
        if profs:
            b.append(f"**Proficiencies:** {', '.join(profs)}")
        for pc in c.get("proficiency_choices", []):
            if pc.get("desc"):
                b.append(f"**Choose:** {pc['desc']}")
        if sc_ability and slots:
            b.append(f"**Spellcasting ability:** {ABIL[sc_ability]}")
        for o in c.get("starting_equipment_options", []) or []:
            if o.get("desc"):
                b.append(f"**Starting equipment:** {o['desc']}")
        # level table
        has_slots = bool(slots)
        maxslot = max((len(v) for v in slots.values()), default=0)
        head = ["Level", "Prof.", "Features"] + [f"{i}st" if i == 1 else f"{i}nd" if i == 2 else f"{i}rd" if i == 3 else f"{i}th" for i in range(1, maxslot + 1)]
        b += ["", "### Class table", "| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
        for l in lv:
            fn = ", ".join(f["name"] for f in l.get("features", [])) or "—"
            row = [str(l["level"]), sign(l.get("prof_bonus", 2)), fn]
            if has_slots:
                arr = slots.get(str(l["level"]), [])
                row += [str(arr[i]) if i < len(arr) and arr[i] else "—" for i in range(maxslot)]
            b.append("| " + " | ".join(row) + " |")
        b += ["", "### Class features"]
        seen = set()
        for l in lv:
            for fr in l.get("features", []):
                f = feat_by_index.get(fr["index"])
                if not f or f["index"] in seen or f.get("subclass"):
                    continue
                seen.add(f["index"])
                b += [f"#### {f['name']} (level {l['level']})", desc(f), ""]
        for sc in [s for s in subclasses if s["class"]["index"] == ci]:
            b += [f"### Subclass: {sc['name']}" + (f" ({sc['subclass_flavor']})" if sc.get("subclass_flavor") else "")]
            if sc.get("summary"):
                b.append(f"*{sc['summary']}*")
            b.append(desc(sc))
            sfeats = sc.get("features") or [
                {"name": f["name"], "level": flevel(f), "description": desc(f)}
                for f in sorted((f for f in feats if (f.get("subclass") or {}).get("index") == sc["index"]), key=flevel)]
            for f in sfeats:
                b += ["", f"#### {f['name']} (level {f.get('level')})", text(f.get("description") or f.get("desc"))]
            b.append("")
        out_classes.append(rec(ci, c["name"], f"Class · d{c['hit_die']} hit die · Saves {', '.join(saves)}", "\n".join(b), {
            "hd": c["hit_die"], "saves": [s.lower() for s in saves], "spell": sc_ability if slots else None,
            "slots": slots, "subs": [s["name"] for s in subclasses if s["class"]["index"] == ci]}))
    return out_classes, out_features


CATEGORIES = [
    ("rules", "Rules"), ("conditions", "Conditions"), ("spells", "Spells"), ("equipment", "Equipment"),
    ("magic-items", "Magic items"), ("monsters", "Monsters"), ("classes", "Classes"), ("features", "Class features"),
    ("species", "Species & races"), ("backgrounds", "Backgrounds"), ("feats", "Feats"), ("glossary", "Glossary"),
]


def write_cat(ed, cat, records):
    os.makedirs(os.path.join(OUT, ed), exist_ok=True)
    records.sort(key=lambda r: r["n"].lower())
    with open(os.path.join(OUT, ed, f"{cat}.json"), "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in records) + "\n]\n")
    return records


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = sys.argv[1]
    for ed in ("2014", "2024"):
        rules_ed = ed
        cats = {
            "spells": build_spells(src, ed), "equipment": build_equipment(src, ed),
            "magic-items": build_magic_items(src, ed), "monsters": build_monsters(src, ed),
            "conditions": build_conditions(src, ed), "glossary": build_glossary(src, ed),
            "feats": build_feats(src, ed), "backgrounds": build_backgrounds(src, ed),
            "species": build_species(src, ed),
        }
        cats["classes"], cats["features"] = build_classes(src, ed)
        rules = build_rules(src, ed)
        if not rules:  # the open 2024 data has no rules chapters yet; fall back to SRD 5.1's
            rules, rules_ed = build_rules(src, "2014"), "2014"
        cats["rules"] = rules
        index = {"edition": ed, "rulesEdition": rules_ed, "categories": []}
        for cat, label in CATEGORIES:
            recs = write_cat(ed, cat, cats[cat])
            index["categories"].append({"id": cat, "label": label, "count": len(recs)})
            index[cat] = [[r["id"], r["n"], r["s"]] for r in recs]
        with open(os.path.join(OUT, ed, "index.json"), "w", encoding="utf-8") as f:
            json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
        print(ed, {c["id"]: c["count"] for c in index["categories"]})


if __name__ == "__main__":
    main()
