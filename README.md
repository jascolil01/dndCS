# Adventurer's Ledger

A D&D 5e character tracker that runs in the browser. It keeps your character
sheet, a log of what happened each session, homebrew items your DM hands out,
and the full open rules reference for both the 2014 and 2024 rules.

## What it does

- **Character sheet.** Ability scores, saving throws, skills (proficiency and
  expertise), hit points with damage, healing and temp HP, death saves, hit dice,
  short and long rests, conditions, exhaustion, concentration, armor class worked
  out from the armor you have equipped, and attacks worked out from your weapons.
  Click any bonus to roll it, with advantage or disadvantage.
- **Spells.** Save DC and spell attack, spell slots (filled in from your class
  levels, multiclassing and Pact Magic included), prepared spells, and a Cast
  button that spends the right slot and tracks concentration.
- **Inventory.** Coins, carrying weight, attunement (3 max), charges, and items
  added straight from the rules or written in yourself.
- **Session recaps.** After each game, log what happened, loot, people you met
  and open threads. The latest one shows up as "Last session" on your sheet.
  XP from a session can be added to your total.
- **Homebrew items.** Make items your DM invented: weapon damage and bonuses,
  armor class, charges, attunement, where you got it. They appear in the Rules
  search and can go in any character's inventory, and their bonuses feed into
  your attacks and AC.
- **Rules reference.** Search spells, equipment, magic items, monsters, classes,
  class features, species, backgrounds, feats, conditions and the core rules.
  Switch between the 2014 and 2024 rules. Add spells and items to your character
  from the page you're reading.
- **My books.** Type in spells, class and subclass features, feats, species,
  backgrounds, items and rules from books you own. They show up in the Rules
  search, spells and items can go on your character, and features appear on your
  sheet once your class and subclass reach that level. Private to you, and
  included in backups.
- **Class and subclass rules.** Each class only offers its own subclasses (from
  the Player's Handbooks and the other official books), and the subclass unlocks
  at the right level for your rules edition. A subclass from another class is
  refused, or flagged on the sheet if it was typed in by hand. Artificer is
  included, with its spell slots.
- **Several characters**, each on the 2014 or 2024 rules.
- **Backups.** Export everything to a JSON file and import it on another device.

## Running it

It's a static site with no build step. Serve the folder with any web server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` straight from disk won't
work, because browsers block loading the rules data from `file://` pages.

To host it for free, turn on GitHub Pages for this repository (Settings → Pages,
deploy from the branch root).

### Where your data is saved

- Hosted on Claude as an artifact: in your account, so it follows you between devices.
- Anywhere else (GitHub Pages, a local server): in that browser's local storage.
  Use **Characters → Export backup** now and then, and **Import backup** to move
  to another browser or device.

## Rules data

`data/2014` holds the System Reference Document 5.1 and `data/2024` holds the
System Reference Document 5.2, converted from the open
[5e-database](https://github.com/5e-bits/5e-database) project. The open 2024 data
doesn't include the rules chapters (combat, adventuring and so on) yet, so the
2024 Rules tab falls back to the 2014 text for those and says so.

The SRD is the part of the rules Wizards of the Coast releases for free. Most
subclasses, backgrounds, feats, spells and monsters from the paid books are not
in it, and this project doesn't copy them in: that text is copyrighted. Add what
you need from your own books under **Rules → My books**, which stays in your own
storage and is never part of the site.

`js/subclasses.js` lists subclass names and the books they appear in (names
only, no rules text) so the app can tell which class each one belongs to.

To rebuild the data after the upstream project updates:

```bash
git clone --depth 1 https://github.com/5e-bits/5e-database.git /tmp/5e-database
```

```bash
python3 scripts/build_srd.py /tmp/5e-database
```

## Licence

Rules text is from the System Reference Documents 5.1 and 5.2 by Wizards of the
Coast LLC, licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode).
See `data/LICENSE.md`. This project is not affiliated with or endorsed by Wizards
of the Coast.
