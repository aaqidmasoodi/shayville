# Vision (working draft)

## The pitch

A cozy, social life sim in Abbasid Baghdad (~800 AD, reign of Harun al-Rashid).
Players aren't heroes. They're people living in the city: trading, crafting,
competing, playing games with strangers, building a reputation. The tone is warm,
colourful and a bit funny, with some _One Thousand and One Nights_ atmosphere on
top of a historically grounded setting. Fictional characters and plots are fine,
but they shouldn't be presented as historical fact.

## Pillars

1. **A city, not a menu.** Activities happen in physical places. You walk into the
   shatranj house, sit at a table and challenge someone.
2. **Fun alone, better together.** NPCs and ambient life keep it alive with few
   players online; other players make it richer.
3. **Social over grind.** Progress comes from reputation, recognition and
   relationships, not from repeating tasks.
4. **Runs on modest hardware.** 30–60 FPS on integrated graphics. One
   detailed, stylised art kit built in Blender with scanned CC0 materials, instanced aggressively.
5. **Grounded in its period.** Shatranj (firzan/alfil), nard, riddles, poetry and
   races are in. Playing cards are out: they reached the Islamic world centuries later.

## Key characters

- **Shay, Lady of the Bazaar.** Witty, chaotic, authoritative. Runs disputes,
  competitions and announcements, and picks the Merchant of the Week. She is not a
  romance reward.

## The player's body (core identity)

- **A whole body under the clothes.** She is modelled complete, with a loose linen shift
  and drawers beneath everything. Each garment is a separate piece, so a wardrobe can
  change outfits (a camouflage suit, work clothes, armour). New outfits are added in
  `src/game/wardrobe.ts`, their pieces in `art/character.py`.
- **She never snaps round.** In every stance a turn has weight: a limited rate, feet or
  elbows stepping round, the head leading. Anything new that moves her must keep to this.

## Known hard problems (deliberately deferred)

- **The empty world.** A persistent MMO with few players feels dead. Plan on
  rooms/instances of roughly 20–50 players.
- **Player economy.** Start with NPC-set prices plus player-to-player trading.
  Player businesses come later.
- **Rank scarcity.** If everyone can become Vizier the title means nothing.
  Needs a design answer (seasonal, elected, or cosmetic).
- **World streaming / LOD.** Not needed until there are several districts.
- **Monetisation.** Two coins (below). Get legal advice before taking real money.

## Direction (agreed December 2026)

The core loop: walk up to someone, challenge them, win coins, spend them on something
everyone can see. Every feature should feed it.

- **Minutes:** a match, a contest or a delivery earns coins and reputation.
- **Days:** open a business, collect its income in person, and use it to grow or to
  open the next one. Upgrade your house; unlock clothes, knives, boards and mounts.
- **Weeks:** city quarters compete with each other.

**Two coins.** Silver _dirhams_ are earned, staked, traded and paid out by businesses.
Gold _dinars_ can be bought and only buy cosmetics. Dinars can't be staked, traded or
turned into dirhams, and neither coin can be cashed out. No loot boxes, no pay-to-win.

**Combat.** Friendly contests (archery, sparring, wrestling) and real combat. Real
combat happens in arenas and out in the desert; the city itself is safe. Weapons: bows,
knives, straight swords, spears, maces, a rare crossbow, catapults and naphtha fire
pots. No gunpowder or cannon: those are centuries later.

**Getting around.** On foot, then donkeys, horses and camels, then reed boats and
ferries on the Tigris. Desert beyond the walls, with other places to travel to.

**Worlds.** Players create worlds and invite friends in, as visitors or as builders.
Each world grows from a seed, has no edge, and keeps its own buildings, coins and
progress; skins belong to the player. Only what players change is saved, so worlds stay
small. A public world for tournaments can come later.

- Random, with promises: every world starts beside a river, and every story place exists
  somewhere in reach. The generator is `apps/client/src/worldgen`; see it from above at
  `/map.html` and walk or fly through it at `/world.html?world=any-name`.
- Places claim their ground, so nothing overlaps, and are named for what they are
  ("Fishing village"), since real names make no sense in an invented land.
- Rules must be deterministic across browsers and server: no `Math.sin` and friends.
- The land is smooth ground, not cubes. It can be gathered from but not tunnelled
  through; ruins and caves have their own underground.

**Building.** Snap-together pieces (walls, arches, doors, roofs, stairs, stalls), so
anything players make still looks like it belongs. The grid is fine: 25 cm steps sideways
and up, and 15° turns. Generated buildings stand on the same grid.

**Progress (proposal).** A world starts as a riverside camp in 762, the year Baghdad was
founded, and grows through village and market town to the Round City and a great capital.
`docs/world-map.html` holds the historical reference: the real places and the real shape
and landmarks of Baghdad around 800. Landmarks built later don't appear. Mosques and
tombs are peaceful places, never quest sites.

**Story (proposal, _Circle of Seals_).** The builders of the Round City hid the plan of a
second city beneath it in seven seals, one in each region. Players pick a life (merchant,
scholar, archer, sailor, craftsman, desert guide) with its own opening chapter. Story
progress belongs to each player; the world is shared, friends can join any chapter, and
some doors need two people or two different crafts. Unlocks are knowledge: recipes,
crafts, mounts and ways to travel.

**What keeps people playing** (researched December 2026). Not one trick but four, working
together:

1. _Loops that feed each other._ Doing a thing gives you what you need for the next thing:
   water, crops, food, coins, better tools, more land.
2. _Goals that overlap._ Something always finishes in a minute, something this evening,
   something this week, and never all at once. There is always a "just one more".
3. _Getting better, choosing, belonging._ Studies of players (Ryan, Rigby and Przybylski,
   2006) found that feeling capable, free to choose and connected to others predicts both
   enjoyment and wanting to come back.
4. _Certain work, uncertain extras._ A field always yields; now and then a melon is huge or
   the net brings up something old. The surprise sits on top of a fair reward, and nobody
   pays for a chance at it.

We don't use the harmful half of the same toolbox: no streaks that punish a missed day, no
paid chance, no near-misses, no timers sold back to the player. Crops wait for you. Every
evening has a natural place to stop.

**One day by the river** is the loop every system must plug into: drink and fill a jar,
water the field, fish while it grows, cook and eat, sell what's left, buy seed or a better
tool, sleep. Hunger and thirst reward being looked after; they never kill.

**Time.** The day follows Fajr, Dhuhr, Asr, Maghrib and Isha, set by the sun's position.
Light, crowds, shops and activities change with each. Prayer is never a chore, a score or
a penalty.

**Islamic setting.** Treated with respect and checked with the owner. Prophets,
companions and angels never appear as characters.

**Build order**

- [x] Courtyard, character, day and night
- [x] World generator and map
- [x] Walk and fly through the generated land in 3D, loading as you go
- [ ] **Get the world right first** (owner's wishes, December 2026):
  - [ ] Photographed skies for each prayer time, plus night
  - [ ] Weather: rain, snow, dust, desert heat haze and mirages
  - [ ] Villages composed with care: lanes, yards, signs of daily life; nothing that looks
        merely dropped on the ground
  - [ ] Five to ten times the detail in trees, rocks, ground and buildings
  - [ ] A detailed underground you can go down into: caves, mines, qanats, buried halls
  - [ ] Creative mode: place, move, turn and delete things by dragging, and save the result
- [x] Carry, drag and keep what you move
- [x] Living water: swim, dive, float, sink, splash, fill a jar
- [ ] **One day by the river** (next):
  - [ ] Belt and bag, with weight
  - [ ] Plough, sow, water, harvest; dig channels from the river
  - [ ] First villagers, with a day of their own
  - [ ] Eat, drink, cook, sleep
  - [ ] Fishing, rowing, and a market that buys
- [ ] Then: animals, transport, combat, weapons, the underground
- [ ] First test: create a world, a friend joins, build a small house together, come back
      tomorrow and it's still there
- [ ] Chat and emotes
- [ ] Shatranj with dirham stakes
- [ ] Archery contest
- [ ] First business, outfits and knives
- [ ] Upgradeable house or shop
- [ ] Donkey, horse and camel, with racing
- [ ] Desert, arena and real combat
- [ ] River, boats and a second place to visit
- [ ] Quarter against quarter

## Vertical slice (current goal)

1. **Feel:** one bazaar courtyard and a shatranj house in the final art style, plus
   a good third-person controller. Is it nice just to walk around?
2. **Presence:** see other players, chat and emote in one shared room.
   Server-authoritative per room.
3. **One table game:** nard or shatranj between two players.
4. **Shay:** announcements and one small competition.

**Out of scope for the slice:** streaming, economy, property, guilds, mounts,
boats, the main story (_Circle of Seals_).
