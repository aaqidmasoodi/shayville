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
4. **Runs on modest hardware.** 30–60 FPS on integrated graphics. One stylised,
   low-poly art kit, instanced aggressively.
5. **Grounded in its period.** Shatranj (firzan/alfil), nard, riddles, poetry and
   races are in. Playing cards are out: they reached the Islamic world centuries later.

## Key characters

- **Shay, Lady of the Bazaar.** Witty, chaotic, authoritative. Runs disputes,
  competitions and announcements, and picks the Merchant of the Week. She is not a
  romance reward.

## Known hard problems (deliberately deferred)

- **The empty world.** A persistent MMO with few players feels dead. Plan on
  rooms/instances of roughly 20–50 players.
- **Player economy.** Start with NPC-set prices plus player-to-player trading.
  Player businesses come later.
- **Rank scarcity.** If everyone can become Vizier the title means nothing.
  Needs a design answer (seasonal, elected, or cosmetic).
- **World streaming / LOD.** Not needed until there are several districts.
- **Monetisation.** Undecided; it affects economy design.

## Vertical slice (current goal)

1. **Feel:** one bazaar courtyard and a shatranj house in the final art style, plus
   a good third-person controller. Is it nice just to walk around?
2. **Presence:** see other players, chat and emote in one shared room.
   Server-authoritative per room.
3. **One table game:** nard or shatranj between two players.
4. **Shay:** announcements and one small competition.

**Out of scope for the slice:** streaming, economy, property, guilds, mounts,
boats, the main story (_Circle of Seals_).
