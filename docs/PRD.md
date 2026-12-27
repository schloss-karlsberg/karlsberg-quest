# Karlsberg Quest — PRD / Game Design Document (living)

> Version 0.8.0 · 2026-11-23 · Owner: schloss-karlsberg maintainers · First idea paper (archived): [`archive/IDEA.md`](archive/IDEA.md)
> Status: **in production — action RPG with a guided-tour opening.** The full campaign is playable (D-006) as an
> action RPG with quests and fights (D-008). Since v0.7.0 a new game opens with the **guided tour** of the Karlsberg
> (D-010): the time travel starts at the Karlsbergquelle, and every ending closes with a party. The tour's design and
> the owner's decisions are in [`design/tour/README.md`](design/tour/README.md); the action-RPG spec is
> [`ACTION-RPG.md`](ACTION-RPG.md). Where they and this file disagree, the newer decision wins.
>
> **Concept change (D-010, 2026-11-20).** The game started as "a LiDAR surveyor with a field book, a Feldstation /
> Bauwagen and a lantern". That framing is retired: the player is an ordinary visitor on a guided tour. Passages
> below that still describe the earlier concept are marked as history or as legacy code that TASK-007 removes.

## 0. How this document works

This is the single, living source of truth for the game. It lives in the repo, next to the code.

- **Decisions** go into the [decision log](#12-decision-log) with a date and a reason. History is never rewritten.
- **Open questions** stay in [§11](#11-risks--open-questions) until answered, then move to the decision log.
- **Milestones** ([§10](#10-milestones)) are updated when one exits. Scope cuts are written down, not quietly dropped.
- Facts in the game need a source; fiction is labelled as fiction. The same rule applies to this document.

| Version | Date | Change |
| --- | --- | --- |
| unreleased | 2026-12-27 | **„Etwas sagen“ (J, desktop only).** A fun extra for demos: the player character repeats one of seven recorded tour lines, shuffled, each once before any repeats. It never talks over dialogue or a scene, story speech cuts it off, and it changes no story state or save. |
| unreleased | 2026-12-27 | **Team in the credits.** The credits add Fabian Kittel to the development team, name Pascal Kittel and Saskia Reis for play testing and feedback, and say that the three developers built the game with AI agents. |
| unreleased | 2026-12-23 | **A tell at the Zwinger gate.** One hound waits at the bars in July: as the player comes near, the barking stops and it sniffs, and at the latch it growls. It raises no alert, and the latch and the release stay available throughout. The hunt's hounds now bark, howl, growl and sniff with generated clips (MOSS-SoundEffect-v2.0, CC0 output) in place of the synthesised voices, which remain the fallback. So do Diane and Bijou on the tour, the distant howls of the story, the hunting horn and the roar of the palace fire. |
| unreleased | 2026-12-23 | **Title screen (TASK-248).** A short (about 1.25 s), skippable Henhouse Games credit plays during startup. The compass and gold lettering frame the live forest. Desktop key hints expand under „Steuerung“. |
| unreleased | 2026-12-15 | **1.0 stays German-only (D-013).** English localisation moves from M9 to 1.1 ([TASK-247](../.mc/tasks/todo/TASK-247-english-localisation-1-1.md)); the rating self-check draft is [`release/rating.md`](release/rating.md) and the press kit is [`press/README.md`](press/README.md). |
| unreleased | 2026-12-14 | **Mist right after Laub's introduction.** The guided first fight starts with no pause after Laub's introduction in 1789 (0.4 s earlier); his „Achtung“ comes with the mist. The rest of the wait after the time shift is the spoken introduction itself. |
| unreleased | 2026-12-09 | **Group photo pose.** While the phone is up at the car park photo, the tour group looks into the lens and waves now and then, each visitor on their own rhythm, so about a third wave at a time and never all at once. Reduced motion keeps the look without waves. The pose ends when the phone goes down or the group walks on. |
| unreleased | 2026-12-09 | **Short-screen HUD.** Palace room labels stay on one line, and the shortest phone hides compass distances during the radio. Indoor lead bends advance with a clear next leg within 1.6 m. The staff tutorial waits during fire and fights. Room announcements expire on leaving, and a pickup notice covered by the radio for its entire lifetime is dropped. |
| unreleased | 2026-12-09 | **At the Zwinger.** The payout can show once Jost’s conversation closes. Each of the three horn tones takes a fresh hold. Laub’s comment about the Zwingerhaus expires on leaving the site. |
| unreleased | 2026-12-09 | **Boss openings.** The Strohmann’s first phase takes two attack cycles: when the first opening has dealt half the phase, the knot shows closed for the rest of that recovery and further blows bounce. A roll in the last four tenths of the Garbe tell clears the sweep. The Steinbrecher commits his throw before the late dodge cue, and a light click after a Wuchthieb waits for recovery (a press still held starts the next charge). Laub's Steinbrecher briefing drops „Hinter Ihnen“ and keeps the rest at every angle. |
| unreleased | 2026-12-09 | **Side quests across eras.** A side quest whose only open step lies in another era names that step in the tracker instead of showing a bare title („Matthes’ Zeichen“ in 1796 after stone 3). |
| unreleased | 2026-12-09 | **The Prunktreppe.** A caption explains when Glutlinge burst. Laub’s warning expires with the encounter, and his praise follows an actual clear by the player. |
| unreleased | 2026-12-09 | **Festsaal instructions.** The tracker asks the visitor to listen until the explanation unlocks the three props. Their prompts say what the item represents. Stair loot drops downstairs. |
| unreleased | 2026-12-09 | **July fire.** The palace fire starts on entry to the marked climb and restores on a direct jump or retry. The Festsaal shows the Rauch gauge while the choice holds the fire. Crouching clears breath during the escape. A catch returns the player to the present Ehrenhof, and Q retries at the foot of the south servants’ stair. |
| unreleased | 2026-12-09 | **Gruslinge im Graben.** Laub pays out after the third trench is clear. The view of the ditch in the present is an independent Relief discovery. |
| unreleased | 2026-12-09 | **Kisten für Mannheim.** Two pairs of hounds approach with a pause between them. The current step leads while the player is in the yard. The tracker counts the hounds before the crates and keeps the Diener’s job visible until hand-in or expiry. |
| unreleased | 2026-12-09 | **The endings' pictures and the last frame (round 26).** Verbrennen opens on the last page and a match that flares up, lights the paper and sets it alight; the flame is the only light in the picture. Behalten turns round and comes down to five prints in the hoarfrost that end where the player stands, then lifts along them to the eyes in the dark. Ins Museum keeps all five hounds before the lens on the terrace by the spring house. The epilogue's button reads „Zum Fest“. The player arrives at the party a few steps from the host, who faces them, and every speaker before the credits stands in the group and in view. The credits camera takes the game like every cinematic, so a held movement key no longer cancels it. After the credits the group stands for a last picture and a closing card („Ende“, the title, 1777–1793 · heute, the dedication and the thanks) opens below their faces, then „Frei erkunden“ and „Zum Titel“. |
| unreleased | 2026-12-09 | **Round 25 dialogue and HUD.** Situational instructions expire with their task, phase, place or horn call. The Festsaal props are visible from the entrance and become interactive when the three explaining lines finish. The 90-second limit starts then. Echoes keep exclusive use of speech through their final caption. The July arrival starts in daylight without fire ambience. The Zwinger tracks all three horn notes and reports progress while held. Pause → Aufgaben lists available side quests with their givers and locations. Quest banners expire after ten game seconds and drop if their first step is complete. The Karlslust pays at the Tosbecken. Short touch radio pages give their first two rows to the spoken line. |
| unreleased | 2026-12-09 | **Round 25 wayfinding.** The July vestibule lead takes the outdoor approach before pointing through the door. The winter gallery quest keeps its next objective beside the return. The first Küchenhof ambush comes from farther inside the yard. |
| unreleased | 2026-12-09 | **Court visit and return.** The first Küchenhof wave starts deeper in the open yard. Active past-era side quests keep a muted, dated tracker row during a visit to the present („(1789)“, „(Februar 1793)“, „(Juli 1793)“). A browser-reported Escape unlock opens Pause during ordinary play. |
| unreleased | 2026-12-09 | **Chestnuts at the deer stop.** A direct throw lands short of the deer and draws a look. Imhoff’s stillness advice follows a flight caused by the visitor moving. The phone retains the 2× opening zoom for a shot from the marker. |
| unreleased | 2026-12-09 | **The Kasuar errand.** The charge cue gives the visitor time to dodge across a committed line. After a knockdown the bird tries again within eight seconds and keeps the errand’s dodges. Leaving the encounter can fail the errand. |
| unreleased | 2026-12-09 | **Supply and charm receipts.** A payout names supplies that did not fit. New charms fill an open slot, or stay in the bag with a shortcut reminder. The rescued Türgriff counts for the story from the moment it is taken. |
| unreleased | 2026-12-09 | **First smoke warning.** The Rauch gauge and the crouch prompt appear on entering smoke upright. On touch the crouch control pulses or keeps a static highlight with reduced motion. During the Festsaal escape on a short screen, standing in smoke temporarily replaces the escape text with the crouch instruction while retaining the marker; taller screens show both. While a threat gauge is up on a short desktop screen, the tick feed under the map steps aside so the gauge and the receipt beside it stay clear. The first smoke catch in a session gives at least eight seconds of exposure. |
| unreleased | 2026-12-09 | **Level and talent notices.** Every level earns a short receipt with its talent point; levels earned in one grant share one receipt that names the last level and the points together („Stufe 3 · 2 Talentpunkte“). A waiting level takes the next free slot after an on-screen receipt, and waits through a climax, a screen that covers play, or a full caption lane on short phones. Unspent points show beside the XP bar, with a shortcut directly to Talente. On short screens the compact shortcut yields to prompts, captions, receipts and boss readouts without moving the vitals. On touch the shortcut stacks above the look and stick surface, so a tap on it opens Talente; the rest of the screen keeps steering. A receipt keeps the waymark's distance label off its box, and on short phones it starts below a lit Aktion pill. |
| unreleased | 2026-12-09 | **Nearby interactions.** The player can examine or listen from any facing. A close choice between nearby clues follows the view direction. Pressing the action while a tool or lantern condition blocks it repeats the instruction once. A full pickup stack leaves the interaction prompt available for other actions; the first time per item and session the player stands at one, a feed line says „Kräuterbalsam: Beutel voll (9)“. |
| unreleased | 2026-12-09 | **Quest approaches.** The Orangerie servants meet the player outdoors. The February gallery encounter stays outside at the windows, followed by an explicit candle inspection and its Chronik page. The Quader at Hanne’s feet leads before the visit to Soll, and Sultan’s mark is on the open terrace. The Rund count leads to the dry west bank. The Baumagazin location entry and the 1796 page and Grusling approach sit on clear ground. |
| unreleased | 2026-12-09 | **The Musterung and first-hour cues.** Laub explains the letter at the writing table before the gate marker opens. The inspection instruction starts on approach. Taking the coat and passing the inspection leave short receipts. Late attack warnings yield to the HUD caption. The Schuldbuch tracker names the opening after its strike. The photo tip respects the current zoom, completed quests skip their pending introductory banner, and keyboard layout detection preserves an armed binding capture. |
| unreleased | 2026-12-09 | **Round 24 campaign.** Sentries warn and turn away before closing on a still, dark visitor. The final Q return in the court, February and July shows the expiring side-quest count and asks for a second hold. Hanne’s waiting chip appears with her explanation and the 90-second limit starts after it. The kennel return and February handoffs give their directions at once. The Festsaal escape leads around the burning vestibule, and the wake names the fire. At the Zwinger, standing up follows the lie-down before the approach to Jost. Radio yields avoid replaying a largely heard line and expire instructions whose destination or action is already reached. |
| unreleased | 2026-12-08 | **Turn-in dialogue.** Same-tick lines from one speaker keep their order and routine remarks yield to required speech. |
| unreleased | 2026-12-08 | **Return guidance.** Tschifflik-Terrasse leads immediately on returning to the present. Optional travel advice waits for seven quiet seconds without progress toward the lead, or twelve quiet seconds of walking towards it, so it is deferred, never lost. |
| unreleased | 2026-12-08 | **Current objectives.** Delayed quest banners shorten to the title after progress, and completed tour arrival and photo objectives retire as they happen. |
| unreleased | 2026-12-08 | **Schuldbuch lesson.** Laub tells the player to open the seal with Bannlicht and then strike. |
| unreleased | 2026-12-08 | **Deer guidance.** The crouch cue starts at the deer objective in view. Approach and photo cues follow in order. The optional chestnut cue waits for a photo attempt, and the marker sits beside the animals. |
| unreleased | 2026-12-08 | **Weiher walk.** Looking back after Gerold’s remark unlocks the Codex entry on the spring and its stream while the group walks on. |
| unreleased | 2026-12-08 | **First station XP.** The group photo or its lapse pays 10 XP and the tour’s completion grant is 539 XP. |
| unreleased | 2026-12-08 | **Tour camera.** The viewfinder appears as the phone comes up and names the shutter. E, click and the touch shutter (Auslöser) take the picture. |
| unreleased | 2026-12-08 | **First Foliant.** A hold-and-release lesson and a slower attack teach Wuchthieb; the Foliant waits, with gentle blows, until a Wuchthieb or a flank hit lands. Quest escorts dissolve with their defeated group. Two caches near the Zwinger route field at most three enemies. |
| unreleased | 2026-12-08 | **Die Enge.** An amber boundary and Laub’s opening line explain where to fight. The pack warns on the first outward crossing before it can bite. |
| unreleased | 2026-12-08 | **Sniffing hounds.** On the four sneak patrols, a hound lifts its head and „Schnüffelt · still“ tells a crouched, dark player when to stop. Moving nearby during the sniff draws the ordinary growl, and walking on through that growl brings the chase: crouching does not answer the nose, keeping still does. |
| unreleased | 2026-12-08 | **Round 22 follow-ups.** The tour’s first station gives an early Codex receipt on both photo paths. Long listening holds can credit the transcript after 12 seconds and continue as captions within earshot. The Wachbuch prompt waits for credit from the Wache memory. The Steinplatz payout gets three readable seconds or until the player walks over four metres away. Laub warns before the trench pack arrives. The February frost tracks and the route that times Laub’s remarks go around the Torhaus and its sentry box. Quest ticks clear the key and Aktion prompts, and compact hunt sound markers stay visible when the HUD fills their preferred slots. Quest Steinfresser retain wounds when they leave and rematerialise in the same session. |
| unreleased | 2026-12-08 | **Round 22 fights inside the palace.** Inside a building, walls hold enemies as they hold the player: nothing walks, is knocked, blinks or spawns through a wall, enemies stay on their own storey, and a health bar is hidden while a wall stands between the view and its enemy. The four Glutlinge of the Prunktreppe stand on the lower flight in sight of the vestibule door, without escorts or a second wave. Laub's remarks after the Prunktreppe, the Zwinger strays and the Wachhäuser wait until nothing is attacking any more. |
| unreleased | 2026-12-08 | **Round 22 Steinfresser.** Steinfresser strike one after another, the stomp has a smaller ring and a longer wind-up, and after each blow a Steinfresser needs 2.2 s to recover. Its crust shows on the body: pale slabs while it holds (bar tag „Kruste“), lit seams and a stooped pose while it cannot strike („Riss – Wuchthieb!“), no slabs and a bare glowing heart for six seconds after a Wuchthieb („Kruste gebrochen“). A pack that knocked the player out keeps its wounds for the rest of the session. The three 1796 caches that stood on the marker's line now stand 27–36 m beside it, cache and Pächter Steinfresser are tier 2, and Soll's table holds one Kräuterbalsam before the Baumagazin fight. Falling stones appear after the player strikes the pack and keep falling for it after the struck member is down. They can hurt that pack and only hit the player after a full second of visible ground warning. Measurements: docs/BALANCE.md, "Round 22". |
| unreleased | 2026-12-08 | **Notes instead of pages (round 22).** A field-book page, which pauses the game, now opens only for what you read: letters, books, notices, plans, relief sheets and things with writing on them. The first thing you examine and the first memory you hear still open a page once, to show what the Chronik keeps. Everything else leaves the receipt „Notiert · Chronik · ‹Titel› (Esc → Codex)“ and can be read under Pause → Codex → Chronik, memories with their transcript. A memory nobody speaks in opens no page, and a page that had to wait more than twelve seconds becomes a receipt instead of opening late. Pages on the main route: „Der Hof“ 9 → 6, „Die Flucht“ 8 → 1, „Der Nachmittag“ 9 → 1, „Der Steinbruch“ 8 → 3. |
| unreleased | 2026-12-08 | **Cards wait for the big moments (round 22).** Level, payout and skill cards no longer come up during a climax: the page on the Rondell steps and the first par force hunt, the choice at the gate, the hunt to the dam and the Pikeur, the Festsaal and the way out (not the way up the burning stair: the Strohmann's payout and level card show there, within seconds of the fight), Jost at the kennel in 1793, the Steinbrecher, the drive, „Sich stellen“, Jost at the end, and the endings. They show right after, each for its full time. At those moments a finished quest is handed over in the person's own words: Jost says „Ich bin’s. Jost.“ before any card. |
| unreleased | 2026-12-08 | **The horn at the Zwinger (round 22).** After Jost hands over the horn, the player blows the hunt off: hold E (touch: Aktion) for three long notes. Three rings count them and each has a caption. A note let go early breaks off and is blown again. The resting hounds prop themselves up and settle one after another with the notes; with reduced motion only their eyes go out. After 25 s without a press Jost says how, and 12 s after he finishes the line, the horn sounds by itself. Jost's last line follows the third note, then the dawn at the spring. The Museum choice now reads „Die Jagd bleibt abgeblasen“. |
| unreleased | 2026-12-08 | **Back from the Westblick (round 22).** After the view from the Kuppe, Laub offers the map for the way back to Soll, the travel point „Taleingang“ is known from then on, and a tip names the map key. The trip leaves 53 m of the 333 m walk. The order of the two beats stays. |
| unreleased | 2026-12-08 | **Bleiche wayfinding.** Both outdoor waypoints around the lines advance within 2.5 metres. The lead enters behind the second rope. |
| unreleased | 2026-12-08 | **Compact combat objectives.** The Irrlichter and Schuldbuch tracker rows name the target and put the bound Bannlicht control on its own line on narrow screens. Rows of one quest that differ only by place (the three Irrlicht lights on the chapter 2 slope) keep their own words, and a story label that already names the Bannlicht stays as written. |
| unreleased | 2026-12-08 | **Touch control wording.** Story objectives, the patrol lesson and other hints name the actual touch button and the gesture, without quotes around the button name („Ducken antippen“, „Ausweichen antippen“). Keyboard and gamepad instructions retain their bindings and wording. The era button („„Epoche“ antippen“) keeps its older quoted form for now. |
| unreleased | 2026-12-08 | **Caption timing.** Sound captions, speech and the first patrol growl lesson keep their reading time in Pause and other states that stop game time. Recorded dialogue pauses with its current page. |
| unreleased | 2026-12-08 | **Campaign quest payouts.** After an open page or card and the giver’s hand-in line, the payout takes the first free slot and stays for five visible game seconds. Queued and interrupted radio lines follow it (an interrupted line starts again from its beginning, recording included); urgent calls in a fight (the dodge lesson, the boss opening) do not wait. At Steinplatz, the Brunnen directions follow the payout with the existing range and timeout. |
| unreleased | 2026-12-08 | **Short windows.** Keep the active objective readable at 640 × 360, the patrol chip clear of the resting stick ring at 667 × 375, and threat sound markers clear of the short keyboard HUD. The map keeps „Hinreisen“ within the destination list on narrow windows. When the quest tracker runs out of room, it folds every quest except the one holding the active objective, and the objective row itself stays, also when that quest is not the first; in a fight the short keyboard tracker keeps the usual fight rows. |
| unreleased | 2026-12-08 | **Deer close-up.** The shot starts at the deer stop or when the visitor reaches 34 m from the glade, before the doe can react to an upright approach. Sneaking and holding still still earns a clear photo opportunity. |
| unreleased | 2026-12-08 | **Patrol instructions.** „Warten“ and „Weiter“ give direct instructions in the same HUD slot. New routine tips wait through the growl, settle and go signal. Required notices and payouts keep their normal schedule. |
| unreleased | 2026-12-08 | **Patrol alert meter.** While a sneak patrol has noticed the player or is still settling, a chip at the top centre (on phones above the bottom edge, where the court meter sits) shows an eye, a bar and a word: „Knurren · 3“ with the bar running out over the three-second warning, „Warten“ with the eye closing over the six-second settle, „Weiter“ with the eye shut for a moment, then nothing; „Wittert“, „Sucht“ and „Hetzt!“ for the other states. The first growl of a session tells how to answer it, with the controls in use (with the lantern lit: put it out first). The small threat eye stays shut while the chip shows; the edge glow and the „Hund“ arrow stay. No rule or number changed. |
| unreleased | 2026-12-08 | **Round 21 tour and Der Hof follow-ups.** The coat marker advances from behind line B. Soll offers the Matthes question after Hanne’s quest is accepted. A wake with an era return stays quiet about shortcuts and clears queued wading advice. The lantern and return instruction finishes its reading time before a routine receipt takes its place. The jaguar growl names its source. At the February spring Marlene greets the player before Laub recalls the gate choice. Routine tips wait during Imhoff’s Weiher talk; the crouch prompt starts on the deer approach. |
| unreleased | 2026-12-08 | **Round 21 completion notices.** In Der Hof, a completion takes the first free notice slot before queued radio lines. An active line and required pages finish first. Routine tips already visible finish their allotted time, and their queue does not delay a story handoff. A completion stays readable for five game seconds while walking, before the next task banner. |
| unreleased | 2026-12-08 | **Round 21 Küchenhof fight.** Three Mahnbriefe close in first. The last three and the Foliant follow once the first wave is cleared. Attack windups start after a short approach and hits are spaced out. The first telegraph repeats the tour's dodge instruction with the active control. |
| unreleased | 2026-12-08 | **Round 21 combat guidance.** The active kill objectives keep the combat instruction in the tracker. Use the bound Bannlicht key or touch button on the Schuldbuch and Irrlichter, flank or use Bannlicht on the Pikeur, and aim for the Strohmann’s back or the Steinbrecher’s joints. The first blocked staff hit at a sealed Schuldbuch or an unpinned Irrlicht gives a brief combat hint, once per encounter; a knockout starts a new one. |
| unreleased | 2026-12-08 | **July patrols.** The garden and Zwinger hounds walk three sentry beats each beside the marked route, like the Karlslust and February patrols; the Zwinger pack no longer stands pinned against a wall. A patrol whose growl is walked on chases. A patrol that is still settling gives no second warning, and its eye drains over the settle: walk on once it has closed. |
| unreleased | 2026-12-08 | **Steinplatz payout.** The Brunnen directions wait until the payout has been shown. With the Steinfraß lines still running, the payout takes the first gap in them. Optional radio comments give way at the payout. |
| unreleased | 2026-12-08 | **February and July handoffs.** At the spring, the three closing lines start after shorter pauses; the chapter completion card keeps its full duration. The July table and the cold smoke end once their lines are heard (the smoke plays out in full) instead of after fixed 16 s and 14 s. |
| unreleased | 2026-12-08 | **Karlslust guidance.** The active story step keeps its marker when earlier Karlslust checks remain open. The Rondell hides the lantern control once the lantern is out, and the chase names the current dodge control. Quest banners start at least five game seconds apart. |
| unreleased | 2026-12-04 | **Patrol and retry instructions.** The Karlslust shows stealth controls after the last Irrlicht. July fire wakes name the Ehrenhof and combat takes precedence once Lebenskraft reaches zero. The trench retry keeps the map hint quiet at the era anchor, and the Taleingang listen hint clears when its memory starts. |
| unreleased | 2026-12-04 | **Discovery receipts.** The Rund count can show during the Mahnbrief fight. On short touch screens a receipt waits in the notice dock while subtitles fill its band and shows in the next gap. The Westblick receipt waits through its transcript and the rewind, then takes the first free notice slot. |
| unreleased | 2026-12-04 | **Karlslust patrol.** The hounds patrol the dry shore east of the marked approach to the Rondell. The approach is clear at crouch speed with the lantern out, including after stopping to read; walking upright without the lantern is risky, and a lit, upright walker is caught. The shore Wegstein now stands on the meadow west of the Schwanenweiher. |
| unreleased | 2026-12-04 | **Burning Ehrenhof wayfinding.** The Glutlinge marker uses the stairwell. Quest markers share a per-frame and rolling game-second search budget, with door or objective guidance when a ground search cannot finish. |
| unreleased | 2026-12-03 | **Stowed Messstab.** The staff rests along the avatar’s spine when stowed. |
| unreleased | 2026-12-03 | **Walk remarks through brief interruptions.** A remark put back during a flight, travel or a freeze resumes on its leg. Endings, cinematics and the party retire it. |
| unreleased | 2026-12-03 | **Credits hold feedback.** The Enter hint fills while the skip key is held and clears on release. |
| unreleased | 2026-12-03 | **Clue pages and turn-ins.** Speech triggered by a clue or echo waits for its queued page to close before it starts. |
| unreleased | 2026-12-03 | **Compact captions and map labels.** Smoke and subtitles have separate space. With a boss telegraph and notice up, the radio viewport shortens. The minimap shows a whole place name when it fits. |
| unreleased | 2026-12-03 | **Shoulder camera against walls.** The short boom keeps the walking view aimed ahead and uses the avatar fade at close range; with the lens inside the head the avatar is hidden completely. |
| unreleased | 2026-12-03 | **Movement after crossings.** A completed crossing checks which scenes still hold the player. The transition and ending tableau stop advancing in Pause. A failed cinematic system returns the camera and its movement lock. |
| unreleased | 2026-12-03 | **Debug title.** Either `nosave` or `fresh` hides the saved-game actions on the title screen. Normal Continue still offers the existing save. |
| unreleased | 2026-12-03 | **Departure approach.** The player listens again at the same Kabinett door, with a viewpoint hint on both memories. The departure starts inside the Ehrenhof, and the next step names Jost. |
| unreleased | 2026-12-03 | **February handoff.** The Ehrenhof warns once about accepted February side quests before the hunt. Unfinished era-bound quests close with one count at the chapter change. A completion card separates the end of „Die Flucht“ from July. |
| unreleased | 2026-12-03 | **Radio backlog.** Optional remarks give way to a queue of two or to ten seconds of waiting. At the Quelle, the gate callback and Marlene precede Laub’s cliffhanger. July waits for the closing lines with a bounded delay. |
| unreleased | 2026-12-03 | **Pikeur at the dam.** At most two Streuner are alive at once or called per phase. Calls cease at a quarter of the rider’s health. The dam approach gives one balm per run, and the rider’s phase checkpoint and departure threshold carry forward. |
| unreleased | 2026-12-03 | **Parforcejagd.** The terrace lead opens immediately, followed by the hunt after four game seconds. Distinct horn calls mark the start, acquisition, loss and escape. Three warned flanks and regular chase captions sustain the run to the water. |
| unreleased | 2026-12-03 | **Memories in danger.** Landremont’s memory holds the hunt for the entire scene. Memories started during a chase or fight must finish to count, and a player who leaves early can return to listen again. |
| unreleased | 2026-12-03 | **Departure gate.** After the departure memory, the player explicitly chooses whether to light the wagons’ way or stay unnoticed. The gate announces the result and defaults to darkness after 60 game seconds. |
| unreleased | 2026-12-03 | **Tour dogs at the camera.** Diane and Bijou dither away when they pass through the third-person sight line and become opaque again when they clear it. They stay solid in the viewfinder and for cinematic cameras. |
| unreleased | 2026-12-03 | **Clean cinematic views.** The waymark and trail hide as soon as a shot takes the camera, including the tour’s deer shot. Guidance returns after the camera blend. |
| unreleased | 2026-12-03 | **Roe deer coat.** The white rump patch blends into the coat around its edge and keeps a bright centre visible from the side. |
| unreleased | 2026-12-03 | **A bearing on arrival in 1789.** The player can follow the Bleiche marker while Laub speaks. The coat interaction and quest offers open after the briefing. |
| unreleased | 2026-12-03 | **Clean deer shot and compact boss HUD.** The gold objective beacon stays out of cinematic shots through camera hand-back. On compact landscape screens the one-line mouse hint fits above the boss band, and the telegraph, notice and sound caption have separate slots. |
| unreleased | 2026-12-03 | **Clear view at the Bleiche.** Linen close to the camera fades. The hanging sheets still provide stealth cover. |
| unreleased | 2026-12-03 | **Clear viewfinder.** The photo finder hides the player’s body from its first visible frame. It applies the same near-lens tree clearance as the shoulder camera. |
| unreleased | 2026-12-03 | **Topic-menu address.** Topic questions use the voice bible’s „du“, „Sie“ or „Er“ for each speaker, including Liese and the Hofgärtner. |
| unreleased | 2026-12-03 | **Wandernde Steine.** The notices count the clues found in the order the player discovers them. A queued notice is skipped if a higher count is already on record for this session. |
| unreleased | 2026-12-03 | **Uncut radio lines.** A visible line keeps its reading time with other speakers or hints waiting. A scripted interruption resumes the remaining reading time even when the recording already ended. Opening map hints use the same one-time announcement path after the briefing. |
| unreleased | 2026-12-03 | **Repeated remarks.** The same speaker’s line waits three minutes of game time before it can come up again. An authored retry prompt remains available. The Westblick and Taleingang lines refer to what the player has heard. |
| unreleased | 2026-12-03 | **Dodge instructions.** The first eligible attack teaches the response to its own telegraph, with the current key or touch button. A ground circle tells the player to leave it. |
| unreleased | 2026-12-03 | **Stable objective text.** The HUD and tracker read the same quest lead. Generic route labels appear on the waypoint, and the approach to Soll keeps the same wording as his quest offer loads. |
| unreleased | 2026-12-03 | **Wachhaus briefing.** Laub gives one explanation on the approach. The enemies take position while he speaks and can start their attacks three seconds after the reading time. |
| unreleased | 2026-12-03 | **Taleingang supply.** The approach to the Wachhäuser gives one Kräuterbalsam per game. The Der Steinbruch chapter shortcut starts with the four balms awarded by the late July quests. |
| unreleased | 2026-12-03 | **Encounter hand-offs.** The Baumagazin warns of a second wave, gives six seconds to recover, and sends the Gruslinge in pairs before Soll’s hand-in. At the Bleiche, the Foliant folds away with the final Mahnbrief before Liese calls the player back. |
| unreleased | 2026-12-03 | **Frost patrol.** The sentry beats leave room to follow the marked route to the hedge at crouch speed with the lantern out. The short warning is available again on a retry. During the February return hold, the tracker still lists open local side quests and the map shows their destinations. The first February crossing extinguishes the lantern for the patrol lesson. Later crossings and chase retries refill oil as needed and preserve whether the lantern is lit. |
| unreleased | 2026-12-03 | **Campaign walk shortcuts.** Laub’s walking remarks follow progress on the drawn path and on shortcuts to the marker. They yield to story dialogue, expire at arrival, and stay heard through checkpoint retries in the same session. |
| unreleased | 2026-12-03 | **Campaign walk remarks.** A remark held by story dialogue can take a later quiet walking slot. The distance between slots stays the same, and travel jumps clear the deferred remark. |
| unreleased | 2026-12-03 | **Minimap names and opening dialogue (TASK-235).** The minimap shows a measured nearby place name beside north. A name that is too wide ends in an ellipsis. Story and quest briefings keep their slot until their reading time and recording are finished, with explicit interruptions still available for immediate warnings. |
| unreleased | 2026-12-03 | **Compact keyboard HUD.** At 640×360 and 800×450, the tracker and vitals share a left column. The compass and boss band clear the minimap, and dialogue, prompts and captions have separate space. The travel map and Pause fit the short landscape window. Active instructions and controls get first claim on space, then captions, then whole notices. The Bussole and projected labels yield where they conflict. |
| unreleased | 2026-12-03 | **Ricke und Kitz look like roe deer (TASK-080).** The doe and her fawn at the tour's photo stop were a horse model scaled down. They now wear a deer model: slender legs, a long neck carried upright, large ears, a short face and a white rump patch that shows from behind and from the side. The fawn is clearly smaller, with a larger head and a shorter muzzle. They graze on straight legs with the neck down. The glade, the lookout, the sneak, the chestnut reaction, the flight and the photo rules are unchanged. |
| unreleased | 2026-12-03 | **Round-fifteen HUD polish.** Queued dodge advice drops when combat ends. A missed tour remark can take the next walking slot instead of piling up. The objective renders the resolved route label in one place. Lantern toggles use action feedback rather than a queued toast, and the chase warning darkens only the edges without adding red. The keyboard tracker fits the space above its vitals even when there is less than 80 px. |
| unreleased | 2026-12-01 | **Playtest fixes, round 14.** The chapter 1 and 2 patrols give the instruction its reading time plus 3 s before the hounds look; walking on more than 6 m lit or upright ends that window early. The open map travels past a line it paused. An ambush that opens during a story line holds its ordinary attacks until 3 s after the line (20 s at most, or until the player attacks in any way: a swing, the Bannlicht, an ability or a chestnut that hits). A knockout in the first chapter 3 fight wakes at the Ehrenhof with progress kept; that fight lost its reinforcement and the Küchenhof hands over one Kräuterbalsam, once per game (not again after a knockout or Continue). The deer stop moves on after about a minute with a second photo hint. Wakes step off tree trunks (never into a wall or building) and stay at the way-back anchor. Hanne, Laub and Soll keep „Sie“, the talk panel says „Fiktion“, stall tips read naturally, the staff hint names its key, the Quelle's safety toast stays out of the tour, a read line is not replayed after a fight, damage numbers keep off the caption, standing people are solid, and chasing sight cones no longer stack into a pink ground. |
| unreleased | 2026-12-02 | **Campaign walks and opening fights.** Laub marks a shortcut near the Torhaus, Ehrenhof and Taleingang on the corresponding opening walks. He names the current map key or touch button once per game, after the chapter's opening lines have played. Optional route remarks fill the longer walks without talking over the story. The first Küchenhof fight and the two Steinfresser fights at the Wachhäuser and Baumagazin stage their heavy enemies in two groups. The Wachhäuser fight uses weaker Steinfresser without a reinforcement wave. At the Wachhaus the enemy truce ends three seconds after the briefing's reading time, even if the subtitle is still visible. Opening the map clears the map instruction, and arriving clears lines about a place left behind. |
| unreleased | 2026-12-02 | **Dialogue sequence order.** Marlene introduces Nikel Pfeiffer before mentioning his street; a plain follow-up no longer jumps the queue ahead of a sourced line from the same sequence. |
| unreleased | 2026-12-02 | **Guardhouse camera clearance.** At the Wachhaus and Taleingang fights, the boom stops before the roof overhangs as well as the walls. The player's walking and wake collision still use the original footprints. |
| unreleased | 2026-12-01 | **Hidden-tab travel (TASK-213).** A pending fast trip holds its remaining curtain time while the tab is hidden. The destination and its autosave complete after play is visible again. |
| unreleased | 2026-12-03 | **Tour view on the real GPU (TASK-230, TASK-022).** Visitors at the third-person lens, or between it and the player's character, are not drawn; the person walked up to stays whole. The camera passes over low fittings (the Quelle's trough, wall and boulders, benches) instead of rising over the head. The two tour dogs heel on the outer side of their walker's file and turn to where they go when someone walks into them. |
| unreleased | 2026-12-01 | **Tour camera (TASK-230).** Walkers dither at the third-person lens and leave a centre lane along the trail. The two stop sets use a local scenery fade, and the outdoor boom tries a clear side when a ridge uses up the crane. |
| unreleased | 2026-12-01 | **Guided tour walks (TASK-231).** Optional dialogue punctuates all six walks. Two of the 24 chestnuts make a short detour between the Weiher and the Quelle. The leash measures to the nearest member of the following group. Gerold stops and calls once the visitors have stepped aside. |
| unreleased | 2026-12-08 | **Festsaal choice (round 22).** The three things stand at the far end of the hall, in view through the door of the Prunktreppe: Hanne with the handle to the right of the door it came from, the clock on its console to the left of that door, the ducat on the ledge of the far left window. The canapé stands by the north wall, and the seats' silk is pale so that it does not draw as black in the firelight. Each carries a glint, a column of light and a ring on the floor, drawn after the smoke. A thing is offered within 1.5 m from any side; the way out is the stair door, offered to a player who has been into the room and has turned to leave. Hanne and Laub explain the choice first, and Hanne's line keeps its turn however long Laub talks about the hall before it. Then „Hanne wartet“ runs for 90 s in the hall (135 s in gentle mode), as a chip with an hourglass, a draining bar and the seconds left, at the top centre under the compass (on a phone in the court chip's slot); its last quarter is hatched and bold. When it is empty, Hanne takes the player by the arm. The note „Eines retten“ is handed over with the choice and is no longer a find at the door. Hanne's thanks and Laub's line about the show-case in Saarbrücken have a variant for a player who took nothing. On short screens the lead gives the three options and the stair exit in fewer words, the date shares its line with the short room name, and Hanne’s quest glyph clears the timer; on a phone the resting joystick hint steps aside while the timer shows. The camera centres in the hall’s double doorway and shortens the boom so the jambs stay at the edges. The boom returns to its indoor distance as the player walks in. Chandeliers at the low tier hang clear of the lens. |
| unreleased | 2026-12-01 | **Conversation and quest checkpoints.** Continue keeps unread NPC dialogue lines available. Quest turn-ins checkpoint their completion and rewards together. An active Festsaal objective credits the player already inside the room in July 1793. |
| unreleased | 2026-12-01 | **Westblick Continue (TASK-191).** A checkpoint before the first crossing runs the Westblick view on Continue. A checkpoint in 1789 returns to 1796 at the saved position. A checkpoint after the return continues toward the Baumagazin. |
| unreleased | 2026-12-01 | **Round-thirteen combat fixes.** Bolts and charges register contact between simulation steps. Hunt lunges use the combat dodge window. Denied abilities preserve the staff combo, blocked input clears queued strikes, and Continue clears combat actions from the outgoing session. Quick-use presses require active play, with explicit use still available from Ausrüstung during Pause. |
| unreleased | 2026-12-01 | **Travel and chase recovery.** Travel hints wait during the Karlslust chase, the frost patrol and the February Parforcejagd, including when a capture sends the player back to the present; fast travel waits in their past era, while the present keeps the way back to the anchor. |
| unreleased | 2026-12-01 | **World transition recovery.** An era shift, cinematic or knockout can interrupt a pending fast trip. Loading a slot during an era shift keeps the loaded world. The phone lowers at the start of a shift or capture, frozen players keep the Festsaal choice, and queued barks stay in their own era. |
| unreleased | 2026-12-01 | **Kennel timing on Continue (TASK-212).** The July gate keeps the seconds already spent near it. At the kennel today, earning the lie-down objective lets Continue pick up with the pack already gathered and finish the scene before speaking to Jost. |
| unreleased | 2026-11-30 | **Round-ten playtest.** Laub states the boss rule once at the first opening of the first boss, and the supply notice also shows under bullet-time stepping. Pause > Speichern always answers: saved, saved after the running scene, or the German storage warning. The hunt's catch at the Brunnen says that the pack blocks the shortcut, a travel point's name stands in quotes after „Reisepunkt“, and the empty Strohmann cart rolls out of the fight. On a phone the boss bar keeps clear of the minimap and the radio carries the goal in a fight. Chapter jumps carry the Bussole's anchor. |
| unreleased | 2026-11-30 | **July kennel pacing (TASK-191).** Jost gives the player 75 seconds near the kennel in July 1793 to pull the gate latch. Time elsewhere does not count toward the automatic release. |
| unreleased | 2026-11-30 | **Runtime design decisions (TASK-204).** Returning to title checkpoints cinematics and retires unfinished echoes. Context loss pauses threats and play. Defeating a caster removes its airborne attacks, and cinematics suspend court escorts. The remaining decisions cover room cues, input, journal details, survey views, dialogue, graphics and Wegsteine. |
| unreleased | 2026-11-30 | **Round-nine playtest (TASK-205, TASK-108).** The Zwinger lead advances with the pack's waypoints during the present-day drive and Continue restores the active leg from the saved position. The old shortcut draws a warning before a lossless retry beside the Brunnen. The frost marker leads around the sentries, and the chases give a player following the marked route room to walk or stop for 20 seconds. A refused era change answers immediately beside the radio. The boss supply notice has its full reading time after the reveal. Background clue pages yield to the visible world prompt. An explicitly requested page can open at its source, hide the prompt and show its dismissal control. |
| unreleased | 2026-11-30 | **Continue checkpoints (TASK-207).** The game saves the live pose after a completed crossing or wake, objective completions, photographs, clues and finished memories. Continue at the first arrival skips the chapter card and still gives the coat briefing. Closing the tab during a crossing or knockout keeps the preceding safe checkpoint. Continue completes an interrupted cinematic as skipped and resumes an active boss from its approach at the reached phase. The Pikeur's committed departure survives a reload. A failed new-game write preserves both saved slots, and unavailable browser storage shows a German message. |
| unreleased | 2026-11-30 | **German campaign text (TASK-208).** Objectives have a 72-character budget with the default controls resolved. Important documents use the same names in prompts and the tracker. The deer reaction and frost patrol avoid repeated instructions, with the latter dropping advice after the player acts. The gallery candle and the staged endings have sound captions. The German glossary and tests cover spelling, quotes, placeholder substitution, repeated lines and recording hashes. |
| unreleased | 2026-11-30 | **Phone campaign (TASK-209).** Compact landscape HUD regions account for a notch on either side. Erkunden includes the quest journal, equipment and camera controls. The Aktion button shows hold progress for listening and letter inspection. Skippable cinematics offer a touch button. Portrait play pauses with a rotate hint, and returning to the tab or recovering the graphics context discards interrupted input and elapsed time. First paint shows loading while the game bundle downloads. |
| unreleased | 2026-11-30 | **Campaign verification (TASK-094, TASK-098).** The merge suite plays the Tour, every chapter and the earned ending, using the preceding chapter’s autosave through Continue. A quick browser check reports the core player flow while regular shards continue. The uninterrupted title-to-credits run follows pushes to `main` and opens an issue on failure. Early Continue in chapters 3 and 4 restores Marlene’s pending clue and unheard opening lines. |
| unreleased | 2026-11-30 | **Round-eight playtest (TASK-201).** Clue prompts show the usable lantern or relief control. At the Brunnen, the return lead and Q action point to the same place. The garden tracker advances from escape to turn-in. Outdoor quest leads stay out of enclosed rooms and the chair marker points to Peter in the Ehrenhof. Stance controls accept a tap on keyboard and touch. The four main-path boss approaches supply a once-per-boss minimum of four, three, two and four Kräuterbalsam, respectively. Continue opens at the saved boss phase and skips a reveal already played. |
| unreleased | 2026-11-30 | **Round-seven playtest (TASK-199).** Echoes advance in game time and file their transcripts on departure, silencing the scene and freeing dialogue, cards and the next clue. At a return anchor, the tracker uses the return step and the HUD gives its control priority over talk prompts. Oil waits through dialogue, cinematics, boss reveals and the whole boss fight, with a minimum three-second opening pause after a reveal. Kill leads follow the living boss or the closest remaining objective enemy. Ground waypoint labels stay on the committed route leg while a new leg is pending. Authored lines reserve their place ahead of ambient barks, and the first blocked phone attempt has a combat caption. |
| unreleased | 2026-11-30 | **Interior leads and tour handoff (TASK-198).** Indoor objectives guide the player to a reachable entrance, keep the lead through its doorway and use the next walkable room or stair. The tour plays the player's question, Laub's answer and the Bussole page line before „Der Hof“. Read-only playtests load saved settings and apply changes for the session. Trying to raise the phone in combat shows a brief caption on keyboard and touch. |
| unreleased | 2026-11-30 | **Round-seven escort and boss recovery (TASK-200).** Active interaction prompts take precedence over nearby NPCs. Conversations require facing the speaker and a fresh press to reopen. Peter stays outside in July 1793 and his quest marker leads back to him until the chapter’s final return. Examining the chair or asking Peter about it completes the chair objective. Soll keeps the Registratur doorway clear. The Strohmann approach has twelve minutes of oil and the active fight holds the oil. Bosses restart at their recorded phase and a knockout replenishes the Balsam spent below the attempt's starting count. The Strohmann retry starts next to the return anchor. |
| unreleased | 2026-11-29 | **Round-six playtest (TASK-197).** The Rondell objective and lantern prompt say to extinguish the lantern before listening, and Laub reminds players who stay in the light. Dark documents prompt for the lantern at the page. The court approach names the Ehrenhofgitter. Voice quests can start silently when the campaign already introduced their objective, including Liese’s favour. Advice and local notices expire when their conditions stop applying. The frost patrol’s wake line ends on the return shift. Outdoor audio and captions follow the active light and season. Short touch layouts reserve room for the minimap, compass, debug chip and vitals. |
| unreleased | 2026-11-29 | **Campaign interaction markers.** The Quelle and close document markers remain visible into interaction range. Route shortcuts remain stable when the approach starts by a wall. The frost patrol marker leads through the hedge or the escape. The Karlslust chase points into Die Enge before turning down to the water. |
| unreleased | 2026-11-29 | **Ehrenhof admission.** The Chapter 2 marker leads around the west side to the letter prompt outside the closed gate. A guard sends unadmitted visitors who reach the courtyard by another route back to the forecourt. The inspection opens the gate echo and the wings objective in order. Continue restores the gate objective for older saves that skipped the inspection. |
| unreleased | 2026-11-29 | **Walking stick of Duke Karl II. August (TASK-004).** The first surviving Karlsberg treasure as an own-work model: the walking stick in the Munich Schatzkammer (no. 1130, about 1730; a baleen shaft and a tortoiseshell knob with gold piqué and busts of gold and mother-of-pearl; a gift of Maria Amalia), sourced in `art/treasures/README.md`. No free photo of the original is known, so the knob's shape and ornament are FIKTION after the catalogue text. Built in Blender by a script in `art/treasures/`, packed to `public/assets/models/treasures/spazierstock.glb` (1,880 triangles, one material, 185 KB); `tests/treasures.test.ts` checks the treasures budget. Nothing places it in the game yet. |
| unreleased | 2026-11-29 | **Campaign recovery and required fights (TASK-190).** Continue finishes an interrupted transfer on the tour and returns an interrupted Westblick rewind to 1796. Players can hear a missed chase memory at the Orangerie and finish the Pikeur quest. In the July and 1796 chapters, guidance points back to the correct shift anchor. The kennel can be opened after returning to July, and an open gate keeps its quest credit on Continue. The present-day route to the Zwinger stays marked. The Schuldbuch has a longer open-seal window, and several required fights have less reinforcement pressure. |
| unreleased | 2026-11-29 | **Round-five marker playtest (TASK-192, TASK-194).** The tracker, Bussole, compass strip, world marker, maps and phone dialogue footer use the active lead. The main marker stays visible at the edge of a wide compass. In the present the return direction uses the active Q anchor. The frost patrol leads to the hedge until escape. The catch curtain names the dogs and Laub gives the Parkzaun direction on waking. The Parforce route advances at the terrace and the north end of the Orangerie. Continue keeps the active chase leg, and backtracking after the Orangerie memory keeps the onward direction. The inspection approach stays outside the Ehrenhof, and expired inspection and coat tips leave the radio queue. |
| unreleased | 2026-11-29 | **Round-three campaign polish (TASK-192).** Ready quest givers open on „Übergeben“. In rooms, a clear approach gives quest conversations more reach while nearby unread documents keep their prompt. The Küchenhof letters arrive in two groups, and the Raureif bonus dogs stay off the trail, with the Leithund last. Laub drops the coat directions after Liese gives the favour. The Laufschritt tip appears at the start of a sprint and expires if held too long. The Ehrenhof guard warns once. Chapter 4 opens as „Der Nachmittag“, with the fire still coming after dusk. |
| unreleased | 2026-11-29 | **Round-five combat and interaction playtest (TASK-196).** Returning after a knockout, era shift or Continue keeps recorded primary kills and fixed escort and second-wave defeats. Glutlinge that burst on the Prunktreppe count toward that fight's bonus objective. Releasing the listen hold at the Taleingang immediately offers another attempt. The Bleiche fight takes priority over the gate briefing, the new-task banner and background captions. The radio clears the compass strip and Bullet-Time chip on compact touch layouts. The first play autosave for a fresh chapter shortcut includes the chapter's starting pose. |
| unreleased | 2026-11-29 | **Round-four campaign playtest (TASK-194).** The frost trail is clear of the optional combat packs. Continue and era shifts preserve a cleared patrol, and an interrupted patrol keeps its hedge marker. Uncollected cache supplies move with their chests. The bonus fight opens with two hounds and ends with the Leithund, with each kill carried through a knockout. The Schwanenweiher and Wachhaus lights arrive in smaller groups, and each trench pack waits for the previous trench to be cleared. An available main quest giver in the current era leads before acceptance. Open quest questions such as Soll’s „Nach Matthes fragen“ carry „!“. The radio and chapter title clear the vitals and ambient captions on compact landscape touch screens. |
| unreleased | 2026-11-29 | **Round-three wayfinding (TASK-192).** The 1.6 m waypoint rings advance as the player approaches or passes a bend. Outdoor guidance stays continuous through the Nordflügel passage, and the third-person view stays behind the player through its open archways. An active objective keeps its direct marker when route search cannot provide a waypoint. |
| unreleased | 2026-11-29 | **Campaign wayfinding and opening playtest (TASK-107).** Quest diamonds, beams, the compass, minimap and stall hints lead to the next walkable corner, passage or staircase. A corner stays visible until the next leg is clear, and the Pfeilersaal steps use the same slope for walking and wayfinding. The west inspection approach, the north-wing passage and the Festsaal stairs have collision regressions. The deer stop has a clear approach and a chestnut prompt. Liese's favour tracks the fight and then her handover, her warning takes priority during the caught moment, and the Hofgärtner recognises Kaspar's coat. The Relief-Blick III card precedes the VAT explanation. |
| unreleased | 2026-11-29 | **Tour and court onboarding.** Approaching the glint hands over the Bussole and Laub then prompts the visitor to touch the water. The camera prompt follows Gerold’s briefing, including after Continue and on touch with custom keyboard bindings. The car-park dogs settle clear of the visitor gaps. Hidden animals cannot score as visible in a photo. Laub skips coat directions for Continue saves that already own the coat. The Musterung instructions remain in the objective. Watchers begin detecting and taking chestnut hits with their drawable body, including Liese’s scripted catch. The inspection uses the same body and can be restarted if it disappears. The Ehrenhof travel redirect uses the post assignment at any distance. A chestnut leaving a wall continues. A clue page waits for the talk prompt and conversation to clear. Continue at the end of Chapter 5 restores Laub’s last clue line if it was still waiting to appear. The ending choice waits for that line to finish. A long idle pause can finish the spacing between queued notices. Holding Q or the touch era control returns to the Quelle in the present when travel permits. |
| unreleased | 2026-11-29 | **Short landscape HUD and phone camera (TASK-080, TASK-104, TASK-103, TASK-005, TASK-020, TASK-022).** At the deer stop the tour group gathers east of the guide, leaving the downhill approach to the animals clear. The deer flight caption stays visible with the phone up, and the result card clears the touch shutter and zoom bar. Combat engagement puts the phone away immediately. The camera checks walls, floors and lintels along the lens path and hides the avatar before the lens reaches the body. Loading a save dismisses the outgoing cinematic and keeps the loaded view, including across eras. Touch era instructions name the Epoche control and say that holding it returns to the present. Stalled quest hints use the current input mode. Raised radio and the attention meter have separate space. On short touch screens the dialogue clears the compass and vitals, its footer shows the full retreat warning, and quest banners stack above the captions. Shutter-only pixel scoring falls back to sight rays when its time budget is exceeded. Deer sight rays can score up to two stars. |
| unreleased | 2026-11-28 | **Night playtest, chestnuts and the Bleiche (TASK-105).** A body hit alerts Liese and triggers the caught state. Amber diamonds mark aim at drawn watcher bodies, which also block thrown chestnuts. A one-time toast explains nearby landings. Watchers keep their eyes on a thrower they saw and ignore that chestnut’s landing. An unseen throw can still lure them during the hold if the player stays out of sight at impact. Liese’s shout takes priority over Laub’s coat briefing, including when the phone comes down. Only a cut-short line restarts. The queue advances after the shout if the recording ended or the fully shown text met the minimum reading time. The throw hint follows touch input, and watcher fans disappear while the phone owns the lens. Continue replays the arrival brief only in 1789 before the coat. |
| unreleased | 2026-11-28 | **Night playtest rendering and HUD (TASK-104).** Shadow draws restore scene visibility even if a draw throws or requests another shadow update. Arrival cards and toasts wait for gaps in dialogue. The Bussole notice has priority at pickup and clears on the jump once shown. A queued Bussole waits through the entire shift and appears once the slot clears in 1789. Continue and in-game loads show one reminder for unspent talent points. Short landscape layouts keep dialogue out of the centre and separate the era, vitals and attention readouts from nearby labels. Touch glyphs clear the HUD and the Laterne button follows lantern availability. The phone reverses in either direction. Ambient fiction labels have a space and the sprint tip stays quiet during the deer sneak and after a catch or court alert. |
| unreleased | 2026-11-28 | **The deer stop works (TASK-080).** Ricke and Kitz graze in a small glade without ferns, and the doe lifts her head every few seconds, so the pair reads as deer from the sneak path. She reacts in steps a player can see, with captions for the head lift and flight: head up and a look at you („[Die Ricke hebt den Kopf]“, from about 27 m when you walk upright), one step aside, then the flight („[Die Rehe springen ab]“, „Und weg.“ / „Zu schnell.“). Outside 20 m she only watches; crouched you get to about 10 m; after a flight the pair stops on open ground and you have a minute to try again. Continuing a save made during that retry gives you a fresh minute. The photo counts what is in the picture: deer behind ferns, a rise or each other are „Verdeckt“ and never „Perfekt!“, three stars need both animals in the open, close and big in the frame (the 2× zoom from the sneak path), and a weak shot's card says what to change („Etwas steht davor. Such dir eine freie Sicht.“). A chestnut thrown next to the deer makes them look up toward it for eight seconds, the photo the guide praises; one that hits them sends both running. |
| unreleased | 2026-11-28 | **Hirschfänger model (TASK-003).** The first own-work model: a gilt Hirschfänger with an antler grip (about 1760 to 1780, FIKTION, sourced in `art/weapons/README.md`), built in Blender by a script in `art/weapons/`, packed to `public/assets/models/weapons/hirschfaenger.glb` (2,114 triangles, one material, 100 KB). Own work is an allowed licence source (the file on GitHub); the pack step keeps Blender's WebP textures; `tests/weapons.test.ts` checks the weapons budget. Nothing places it in the game yet. |
| unreleased | 2026-11-28 | **Phone and HUD polish (TASK-103).** The camera toggle reverses a raise or finishes lowering. The open phone follows the third-person avatar after a view switch. Live toasts spend up to 250 ms per visible, unpaused frame after a chance to paint. |
| unreleased | 2026-11-28 | **Arrival and the Bleiche (TASK-102).** Laub explains the coat before the directions while the player can walk, and the coat step opens after the brief. Holding Q can return the player to the present once Der Hof begins. Continuing from either arrival beat in 1789 before getting the coat restarts the brief. In the same circumstances, continuing from the opening beat of Der Hof shows its chapter card again. The Hofgärtner gives out paper only after the player gets the coat. Liese's catch shows an eye and retreat instructions until the player leaves the green. The warning takes priority in the dialogue footer on short touch layouts. Chestnuts can distract her. Watcher captions follow actual movement and an aimed throw can hit a watcher's body. The daytime lantern stays off before the gate. The Chapter 2 shortcut starts in 1789 with tour gear and three chestnuts, and the deer sneak clears the sprint tip. |
| unreleased | 2026-11-28 | **Merge queue (TASK-098).** A pull request that is reviewed and green is queued; GitHub's merge queue runs the full end-to-end suite on the merge result and only then moves `main`, so the live game is always built from a tested commit. CONTRIBUTING has "How a pull request merges" for outside contributors. No change for players. |
| unreleased | 2026-11-28 | **First 15 minutes (TASK-100).** The car-park gathering leaves gaps for the player. The tracker and marker measure to the same moving group waypoint. The Bussole points to the navigable approach when an objective leads through a door. Arrival in 1789 shows „Laub zuhören“ while Laub gives the Bleiche brief and explains the way into court. When the coat step opens, the marker and Bussole bearing point behind the second line, and „Rock nehmen“ and Liese’s watch become active. At least 30 seconds pass between spring clink captions. The first chestnut shows the throw hint, and the coat dialogue matches the red jacket. |
| unreleased | 2026-11-28 | **Subtitle and toast clearance (TASK-097).** A third sound caption waits for room among the two sound-caption slots, preserving the spoken line in a full subtitle box. On short touch layouts, a toast interrupted by a card resumes once the subtitles clear. |
| unreleased | 2026-11-28 | **Dialogue after a completing clue (TASK-099).** Laub's „Nur Steine“ line keeps its place when the clue advances the story to „Lücken“. Pack reactions to completing events survive beat retirement and natural chapter handoffs. |
| unreleased | 2026-11-28 | **Tour and Chapter 2 review fixes (TASK-089).** Continue finishes the first jump facing the palace and clears obsolete daytime oil meters before the lantern can run dry. The night lantern tutorial waits until it can be shown and names the current return control. The first map tutorial survives a dismissal or era change before its banner paints and names the active map control. Continuing at night keeps the saved oil meter. The Chapter 2 shortcut equips Marlene’s Messstab and puts Laub’s page in Ausrüstung. |
| unreleased | 2026-11-28 | **Faster merge signal (TASK-094).** Every pull request runs the four gates in about a minute. The hosted Playwright run picks its specs from the changed paths: none for docs, task files and unit tests, the covering specs plus smoke for a feature system, the full suite for shared code. The full suite still runs after every merge and in the merge queue, and a red run on `main` opens an issue. No change for players. |
| unreleased | 2026-11-28 | **Calmer ambience captions (TASK-079).** „Vögel zwitschern.“ and the 1789 hoof and court captions appear when the sound starts and then at most every 30 s instead of on every chirp, so they no longer crowd out story captions. |
| unreleased | 2026-11-28 | **The first stay is not cut short, and the coat is a small sneak (TASK-089).** The day at the court in „Der Hof“ has no lantern timer any more: before, the oil ran out six minutes after the gate and sent the visitor back to the present. The first return is now the story's own, after the Zwinger („Gehen wir erst nach Hause“); the lantern rule and „Halte Q“ are explained when night falls in the Karlslust, where the timer still runs. A save that carries the old day timer loses it on load. At the Bleiche the marker leads behind Kaspar’s coat and the prompt reads „Rock nehmen“. Whoever walks upright between the washing lines is seen by Liese („He! Finger von der Wäsche!“) and cannot take the coat until they have left the green; crouched, or round behind the second line, she sees nothing. Asking her still works. **The arrival looks at the palace:** while the shift covers the screen the visitor takes a few steps from the water and turns to the hill, so the Corps de logis stands on the horizon in the first frame of 1789 (the spring now lies on the flank that faces away from it). The chapter card of „Der Hof“ never shares the screen with a quest banner, also when the chapter is started from Pause → Kapitel. |
| unreleased | 2026-11-28 | **Five numbered chapters (TASK-089).** The guided tour is chapter 1, not a prologue: the cards and Pause → Kapitel read „Kapitel 1 · Die Führung“, „Kapitel 2 · Der Hof“, „Kapitel 3 · Die Flucht“, „Kapitel 4 · Die Nacht“ and „Kapitel 5 · Der Steinbruch“. The ids in files, saves and code stay `tour`, `k1` to `k4`. The key overview says measuring comes with chapter 3, and the `?kapitel=2…5` test links follow the displayed numbers. |
| unreleased | 2026-11-28 | **Survey tripods belong to the present (TASK-089).** Laub’s eleven tripods, light beams and walk-up discoveries appear only in the present. Known locations remain available through the travel map. |
| unreleased | 2026-11-28 | **Each line once (TASK-093).** The same caption no longer stands twice in the subtitle box; a repeat keeps the line up longer. The quest tracker no longer lists the story's wording of a step under the quest goal when both name the same step („An der Quelle: E – das Wasser berühren“). No key prompt shows under an open conversation. Laub explains „VAT“ (Visualisierung für archäologische Topografie) when the third relief view unlocks. |
| unreleased | 2026-11-28 | **Chestnut distraction review (TASK-095).** Chestnuts hit the first obstacle or body they reach. Watchers follow their court heading, stay wary for 20 seconds after returning and ignore landing noises at Misstrauen. Input mutes cancel held or buffered throws. Throw animations expire while the avatar is hidden and clear on teleport. |
| unreleased | 2026-11-28 | **Kastanien lenken Wachen ab (TASK-095).** A chestnut that lands within about 12 m of a court watcher makes it turn, walk over, look around for a few seconds and walk back; its fan goes with it, so the player can pass behind. Afterwards it is wary for 20 s and only turns its head. The gate's inspector keeps the gate. A chestnut that strikes a watcher, or a throw a watcher sees, raises suspicion instead. A thrown chestnut also shakes down the hanging Fläschchen, and the avatar throws with its arm. `docs/ACTION-RPG.md` §7.1. |
| unreleased | 2026-11-28 | **Kastanien werfen, Farn abschlagen (TASK-090).** F throws a chestnut where the view points (hold to see the arc; on touch the „Kastanie“ button, shown while there are chestnuts). It stings and briefly staggers small enemies, wakes one out of a pack, makes the tour's deer look up and draws one hound of a calm patrol to the spot. The staff now cuts ferns, flower clumps, low bushes and grass, which grow back after 75 s; about one fresh plant in five or six hides a chestnut. In the guided tour the borrowed Messstab swings at plants although fighting stays off. `docs/ACTION-RPG.md` §7.1. |
| unreleased | 2026-11-28 | **The Karlsbergquelle is back in view, on the right of the gorge (TASK-087, TASK-081).** The spring had not been removed, but „Weiter“ opened the title on its bare ground (sets and water were not built under the title), and on the tour it stood on the left of the path with the group on the slope behind its wall. It now stands at the foot of the south-west flank, on the right for people walking up from the Karlsbergweiher (local 1058.5/−831.0 facing 24°, before 1061.0/−834.5 facing 234°; evidence: the OSM node lies right of the footpath inside its hairpin, the 1 m LiDAR shows the hollow and the brook's channel there). The trough stand, wake spot and Q-return keep their place (1059.3/−833.1) and now face the other way. The brook runs visibly beside the trail, the trough overflows in a small fall, ferns and mossy boulders fill the shaded hollow, the guide stops before the spring and the group leaves the trough free. At the break, „Nachsehen, was im Trog glänzt“ offers E „Untersuchen“ anywhere before the trough. The title backdrop of a save shows the spring. |
| unreleased | 2026-11-28 | **Crouching no longer folds the character (TASK-091).** Crouched and standing still, the character's torso swung round the waist until the head hung upside down at knee height. The lean of the crouch was added again on every drawn frame, because the animation system only writes a bone when its value changes and the waist bone holds still in the player's clips. The crouch is now a real pose: knees bent, a lean at the waist, the head up and the feet on the ground, standing still and sneaking, in both outfits. The same flaw could twist the neck of a person looking at you; it is fixed with it. |
| unreleased | 2026-11-28 | **Travel in time once and stay (TASK-089, D-012).** Touching the water at the Karlsbergquelle is the journey. Before, the tour showed 1789 for a moment, faded to black and took the visitor back to the present, and „Der Hof“ opened the next morning with a second touch. Now the tour ends at the touch: the visitor keeps control in 1789, Laub's lines play while they look around, and „Der Hof“ begins where they stand, with the coat at the Bleiche as the first objective. Nobody stands on the arriving player any more (the servant waits in the Orangerie). Saves from the old opening continue without a touch: one waiting for the second touch loads in 1789 at the spring. Chosen from Pause → Kapitel, „Der Hof“ starts at the spring in the present, where Q leads back into the summer. Laub's arrival line lost its last sentence („Für heute genügt ein Blick.“); its recording was cut from the same take. |
| unreleased | 2026-11-28 | **People are solid (TASK-092).** Marlene at the pond and the people of the 1790s (the Hofgärtner, Liese, Hanne, Soll, Jost, the Gardisten and the others) were drawn as translucent smoke figures with mist at their feet, a look left from the time when they were memories. They are now living people: opaque, lit by the world, with shadows, on every graphics tier, and Marlene wears her own clothes instead of a tricorn. A person fades in over a third of a second and is then fully opaque. The old Pikeur at the kennel in the present stays a ghost. |
| unreleased | 2026-11-27 | **The mouse reaches „Überspringen“ and „Weiter“ (TASK-070).** On desktop, choosing an ending closed the chooser, which asked for pointer lock, and the lock arrived after the staged ending had appeared. The cursor stayed captured, so a mouse click could not reach „Überspringen“; only Esc, Space or Enter skipped. „Zum Titelbild“ in the pause menu had the same race over the title. The game now frees the mouse when the staged ending starts, and it releases any lock that lands after it let go of the mouse. Touch play has no pointer lock and was not affected. |
| unreleased | 2026-11-27 | **Hosted end-to-end tests (TASK-070).** Pull requests and pushes to `main` run the Playwright suite across up to 16 single-worker shards that share one build. Hosted tests default to 640×360 with SwiftShader. Manual runs can select spec files. Failed shards retain browser diagnostics, and machine-dependent timing and real-GPU checks run locally. |
| unreleased | 2026-11-27 | **No empty guide dialogue (TASK-076).** A person offers „E Mit … sprechen“ only while there is something to say. At the later tour stops, where the guide talks through the radio box, pressing E no longer opens a dialogue with only „Auf Wiedersehen“. His car-park talk stays at the car park: a player who skipped it does not hear it at the Felsenpfad. |
| unreleased | 2026-11-27 | **Markers for „dort: Q“ goals (TASK-083).** An objective that asks you to walk somewhere and shift time there (the chapter 1 to 4 openers, e.g. „Im Ehrenhof: Q – in den Juli 1793“) shows its marker, distance and beam in the present too; before, the place was tagged with the destination era and hidden until after the shift. The stall hint says „Zur Markierung gehen …, dort Q halten“. |
| unreleased | 2026-11-27 | **„Mit dem Hofgärtner sprechen“ (TASK-078).** The talk prompt names the person in the dative: „E Mit dem Hofgärtner sprechen“, „Mit einem Gardisten“, „Mit einem Lakaien“, „Mit dem zweiten Gärtner“, „Mit dem Diener“ and, at the party, „Mit Herrn Soll“, instead of „Mit Der Hofgärtner sprechen“. Names without an article („Mit Hanne sprechen“) are unchanged. |
| unreleased | 2026-11-27 | **Paced test draws (TASK-075).** The `kq.step` / `kq.press` debug hooks draw on the GPU only once it has finished their previous draw. Otherwise they prepare the frame, and the next animation frame paints it (`kq.step(n, { draw: true })` forces a draw). Unpaced synchronous draws let software WebGL on hosted e2e runners fall minutes behind, and headless-shell Chromium grew by about 30 MB/s per process until the runner ran out of memory. Players are not affected: game code never calls these hooks. |
| unreleased | 2026-11-28 | **Phone pull-out review fixes (TASK-005).** Shots wait for the phone camera to be in place. A blocked glide holds the shoulder view until the cut to the phone. Open door reveals accept the lens when the walls, floor and lintel leave enough room. If the lens cannot be placed safely, the phone goes away and a German hint appears. Combat, scenes and chestnut throws free the phone arm during lowering. A chestnut throw and N on the same lowering tick leave the phone closed. Zoom and gallery controls follow the viewfinder, and live camera or reduced-motion changes finish the glide with a cut. |
| unreleased | 2026-11-27 | **The phone comes out of the pocket (TASK-005).** N or the touch camera button no longer cuts straight to the viewfinder: the character reaches into the pocket, holds the phone up, the camera glides from the shoulder into it in under a second, with the viewfinder already visible; putting it away plays the move backwards. N or the shutter during the move skip to its end. A fight, a cut scene, death or an era change still put the phone away at once. With reduced motion and in first person it cuts as before. |
| unreleased | 2026-11-28 | **Ricke und Kitz in view (TASK-080).** After the deer shot on the tour you look at the doe instead of back along the path. The pair graze in a small glade without the grey boulder and the ferns beside them, lift their heads now and then, and show their white winter rump patch. The „36 m“ waymark floats above them instead of on them. |
| unreleased | 2026-11-27 | **Captions clear of the cards on phones (TASK-074).** On a landscape phone the level card and the standalone skill card step aside while a sound caption is shown under the dialogue (spoken subtitles do not hold them), so the line is never covered; the card's reading time pauses and it returns when the line has gone. Desktop, tablets and reduced motion are unchanged. |
| unreleased | 2026-11-27 | **Captions stay readable (TASK-073).** Each subtitle line, sound captions included, stays on screen for at least 1.5 s before a newer line may push it out of the three-line box; lines that arrive while the box is full wait in order and are not lost. The tour's „[Diane und Bijou bellen]“ no longer vanishes as the dialogue starts. |
| unreleased | 2026-11-27 | **Wegweiser on the frozen lake (TASK-071).** In February 1793 the trail and the „Weg“ marker lead across the walkable ice instead of hiding there; open water still blocks them. |
| unreleased | 2026-11-27 | **Ending card after a reload (TASK-068).** A save taken during an ending scene or while its closing card is up shows the closing card again after title Continue (the pause menu has no load of its own), then the epilogue as before. Once the card is dismissed (the game checkpoints then), a reload opens the epilogue directly. Older saves from that stretch cannot tell the two apart and show the card once more. |
| unreleased | 2026-11-27 | **v0.5.0 ending saves (TASK-069).** A v0.5.0 save made right after its credits (story finished, still on beat e2, combat off) now loads into free play with combat back on, the free-play hint and the post-game party, without replaying the ending. |
| unreleased | 2026-11-27 | **Party reload position (TASK-067).** An old e3 save written while the credits rolled but still at the spring (its arrival teleport was lost) now loads at the party on the plateau, on boot and on an in-session load. |
| unreleased | 2026-11-27 | **Chapter 2 progress and resume (TASK-042).** The Orangerie and Wachhaus no longer advance past unpaid main quests; older saves can still unlock the Wachfeuer after clearing the lights. Shifting during Jost's horn lead-in no longer sets the pack loose in the present, and a save or title Continue made before the pack appeared lets the hunt restart. |
| unreleased | 2026-11-26 | **Legacy ending recovery (TASK-045).** Continue restores the epilogue's party button when needed, preserves identifiable plateau positions and recovers the missing free-play hint. Older chapter replays regain the ending choice and can earn the Keep return route again. Fresh replays play the finale dialogue again. |
| unreleased | 2026-11-26 | **Ending saves and chapter replay (TASK-045).** Continue remembers a confirmed choice and completes a pending trip to the party. Credits checkpoint free play, including the Keep return route. Loading another slot does not complete its credits, and replaying the endings starts a fresh choice. |
| unreleased | 2026-11-26 | **Galerie auf dem Handy (TASK-006).** Every photo with signal is now kept on the device and survives a reload. The gallery (G on the phone, the „Galerie“ button on touch, or Pause → Album) shows the photos newest first, opens one full-size with swiping, and can delete, download or share it through the system's share sheet (WhatsApp, Signal, AirDrop …; a download where sharing files is not supported). Up to 100 photos; the gallery explains that they live only on this device. |
| unreleased | 2026-11-26 | **Encounter hazard cleanup (TASK-028).** Removing the pack that triggered a falling stone or ember rain cancels the warning and pending damage. Other encounters keep their attacks. |
| unreleased | 2026-11-26 | **Combat, hunt and skills coverage (TASK-028).** Removing an encounter clears its airborne attacks. Ordinary snow prints expire alongside the Warner’s longer-lived trail. Standalone skill unlocks wait for the shared card slot. Added unit coverage for these transitions, saved combat groups, RPG stats and rewards, and paused and reloaded unlock cards. |
| unreleased | 2026-11-26 | **Chapter 3 garden turn-in and dialogue (TASK-037).** Continue makes „Der Festsaal“ ready for Hanne when the repaired save has every required objective. Laub's transition line precedes his quest offer at „Hinauf“ and „Zum Zwinger“, and both quests start in time for the autosave. |
| unreleased | 2026-11-26 | **Chapter 3 autosaves (TASK-037).** The first saves at „Hinauf“ and „Zum Zwinger“ include their mandatory quests. Continue repairs missing quest state in the Festsaal, garden and kennel while preserving earned objective counts and completed rewards. |
| unreleased | 2026-11-26 | **Corrupt save fields (TASK-053).** A save with a damaged field in the animal, combat, bottle, photo, progression, quest or walker data still loads with defaults for that field instead of breaking the system. Missing stamina, Bannlicht or deer flight radii start at their defaults, and duplicate or retired bottle IDs no longer count towards the collection. Seeded tests cover all 19 saved system slices. |
| unreleased | 2026-11-26 | **Motion and accessibility review fixes (TASK-032).** The camera checks its extended shoulder path before cutting outward. Torch-lit windows, reflected Bannlicht, the fireworks finale, survey markers, loot and party lights retain steady cues. The OS preference can select static credits, „Neuigkeiten“ opens at the newest entry, and the playtest pilot applies inline choices. |
| unreleased | 2026-11-26 | **Motion and keyboard accessibility (TASK-032).** „Weniger Bewegung“ keeps the title view and map markers still, cuts the spring camera, shortens story fades and suppresses full-screen flashes and selected particle effects. The title, Pause, Einstellungen and journal pages show keyboard focus and return it to the opener or refreshed control. Icon-only controls use German accessible names. |
| unreleased | 2026-11-26 | **Autosave backoff (TASK-031).** The first failed autosave can retry immediately. After consecutive failures, autosave requests wait one second between attempts so a burst of progress updates cannot repeatedly hit unavailable storage. |
| unreleased | 2026-11-26 | **Saving and input between updates (TASK-031).** A failed autosave keeps the last saved time and can retry immediately. Opening or closing a menu and losing focus clear queued actions, turns and zoom. Disabling touch cancels pending taps. Two fingers on Hieb sustain one charge until the last finger lifts. |
| unreleased | 2026-11-26 | **Photo mode review fixes (TASK-017).** The lantern choice and Gerold's good-photo reaction lower the phone. The viewfinder hides measuring controls and quest giver glyphs. Continue points the deer objective at the doe's saved position. At 2× zoom the timed fallback works beyond 27 m even at 95° field of view. |
| unreleased | 2026-11-26 | **Tour photo mode (TASK-017).** The phone clears gameplay overlays on desktop and touch. A crouched player can frame the doe and fawn from 20–25 m at 2× zoom. The pair graze in a clearer spot, react sooner to an upright player, and Gerold's reaction reflects the doe's state when the shutter fires. |
| unreleased | 2026-11-26 | **Urgent dialogue and pack validation (TASK-029 review).** The dodge tutorial can interrupt dialogue with every waiting slot filled. Pack discovery accepts regular files and links to regular files. |
| unreleased | 2026-11-26 | **Quest and story reliability (TASK-029).** Interrupted memories release their scene without advancing quests or the story. Chapter replay starts with fresh reaction timers, and crowded dialogue retains story lines ahead of barks. Content validation skips directories named like pack files. |
| unreleased | 2026-11-26 | **Heavy-job slots follow-ups (TASK-064, dev tooling, no player-visible change).** `heavy.sh` tells its job the mode (`KQ_HEAVY_MODE`). The mobile UI tour, the storyboard and `look.mjs` refuse a normal slot and take their port from the slot. In slot k ≥ 1 the Playwright output and screenshot dirs get a `-slot<k>` suffix, so two jobs from one checkout no longer clobber each other. The walk, framerate, perf and real-GPU runs warn when they share the machine. |
| unreleased | 2026-11-26 | **Chapter 2 sneak with working sentries (TASK-065).** The three hounds in „Augen im Nebel“ walk their beats instead of running off along the Warner's trail. While they keep to their beats they notice you only by sight and hearing, as their cones show, and ignore your prints in the frost. Once they have noticed you, they follow your prints from where they lost you. |
| unreleased | 2026-11-26 | **Autosave protection (TASK-024 review).** Malformed system slices make a save unavailable to „Weiter“. If another tab writes a different autosave during „Neues Spiel“, the title asks before replacing those bytes. A cancelled or failed setup preserves the slot. |
| unreleased | 2026-11-26 | **Unreadable autosaves (TASK-024).** The title explains when the autosave cannot be loaded and offers „Weiter“ for readable saves, including saves that need migration. Cancelling „Neues Spiel“ preserves the occupied slot byte for byte. |
| unreleased | 2026-11-26 | **Read-only playtests and campaign pacing (TASK-019 review).** „Weiter“ loads the autosave, including after returning to the title from a `?nosave` session. Read-only new games open the content warning directly. A deferred paint reuses the prepared presentation, and the campaign skips the K3 station's cosmetic wait when chapter screenshots are off. |
| unreleased | 2026-11-26 | **Campaign testing and save protection (TASK-019).** Manual campaign tests can use subtitle timing and draw once after a batch of steps. The travel and group-walk tests bound work independently of machine speed. Starting „Neues Spiel“ with `?nosave` preserves the stored game. |
| unreleased | 2026-11-26 | **Minimap review fixes (TASK-015).** The Registratur marker leads through the doorway, and historical paths follow the in-game terrain over the survey. On landscape phones, notices clear long action labels. The minimap steps aside for staged scenes and the touch survey menu. |
| unreleased | 2026-11-26 | **Minimap (TASK-015).** A north-up corner map shows nearby paths, the current objective, the player's heading and the guide and group during the tour. It switches with the era, fits beside the landscape touch controls and can be switched off under Spiel → „Minikarte“. |
| unreleased | 2026-11-26 | **Heavy-job slots (TASK-063, dev tooling, no player-visible change).** `scripts/dev/heavy.sh` runs up to three normal heavy jobs at once (`KQ_HEAVY_SLOTS`, default 3; 1 restores one at a time). `--exclusive` takes every slot, for the walk, framerate and perf specs, real-GPU runs and local model runs, and jobs queued behind an exclusive ticket wait for it. Waiters running an older heavy.sh keep slot 0 and their place in the queue. |
| unreleased | 2026-11-26 | **Heavy-job slots (TASK-063, dev tooling, no player-visible change).** `scripts/dev/heavy.sh` runs up to three normal heavy jobs at once (`KQ_HEAVY_SLOTS`, default 3; 1 restores one at a time). `--exclusive` takes every slot, for the walk, framerate and perf specs, real-GPU runs and local model runs, and jobs queued behind an exclusive ticket wait for it. Waiters running an older heavy.sh keep slot 0 and their place in the queue. Inside slot k the e2e preview server defaults to port 5281 + k (CONTRIBUTING.md). |
| unreleased | 2026-11-26 | **Court return and cinematic recovery (TASK-055 review).** Holding Q during a court escort returns the player to the present with movement restored, including with reduced motion. An autosave flushed during cinematic disposal keeps the interrupted shot ID so loading it completes the shot as skipped. Tests cover both active gate inspection timers on reload. |
| unreleased | 2026-11-26 | **Cinematics and court escorts (TASK-055).** Consecutive shots restore the player's gameplay field of view. Loading a save or changing eras cancels the court escort and returns movement control. Coverage includes keyboard and touch skip, pause, reduced motion, gate inspection and the Bleiche layout. |
| unreleased | 2026-11-26 | **Palace and scenery continuity (TASK-059).** An indoor save restores the occupied storey, also while the palace still loads and from a doorway. Shifting reports the room left, sets an open Festsaal choice aside until the player returns and releases departed scenery obstacles. Loaded slots restore their coat, gate and window lighting. |
| unreleased | 2026-11-26 | **Hunt and exploration persistence (TASK-058).** Loading restores the configured pack and cancels a pending capture. Bottles follow the loaded encounter and memorials, and partial pickup stacks retain their visible remainder. Survey skills are rechecked, unfinished measurements close, and the notes clock resumes from its latest flush. |
| unreleased | 2026-11-26 | **Shared-link look input (TASK-060).** A shared starting heading wraps within one turn, keeping horizontal look responsive even for very large finite `yaw` values. |
| unreleased | 2026-11-26 | **Core regression sweep (TASK-060).** Shared links preserve the current pose when coordinates are invalid. A failing event observer no longer interrupts gameplay listeners, and a rejected system dependency cycle can be corrected and retried. Translation lookup handles missing keys and placeholders consistently. Terrain loading rejects incomplete height samples and ground or canopy layers of the wrong size. |
| unreleased | 2026-11-26 | **Progression review fixes (TASK-052).** Validation checks arrival destinations, pickup consumption, inline choice prerequisites, reaction timing and actual quest turn-ins and chapter resets. Laub's basket cue also checks that Hanne's basket is still uncollected when an older save resumes. |
| unreleased | 2026-11-26 | **Static progression checks (TASK-052).** Content validation follows beat and quest prerequisites, checks item and event timing, and flags conflicting dialogue ids. In chapter 3 Laub's basket cue now fires when the fourth required Raffschatten falls. |
| unreleased | 2026-11-26 | **Card timing (TASK-062).** Skill unlocks and level-ups count visible game time through their stamp and dismissal. Manual e2e checks advance the card and its shared UI slot with a fixed step budget. |
| unreleased | 2026-11-26 | **Shift warm-up and title fade (TASK-056 review).** Shift teardown releases buffers uploaded during shader warm-up, including sessions that end before the first shift. Returning to the title during its fade keeps the menu visible. Regression tests check phone key listener reuse and verify that echo whispers schedule a stop before releasing ambience ducking. |
| unreleased | 2026-11-26 | **Transition resource cleanup (TASK-056).** Replaying staged effects and Festsaal choices releases retired buffers and materials. Era changes clear old interior records. Stage and shift teardown releases their listeners and reusable render resources. Deterministic tests check that resource counts stay bounded across repeated transitions. |
| unreleased | 2026-11-26 | **E2E regression coverage (TASK-050 review).** The tour-walk spec pairs hidden and visible work at matching poses and ticks and checks main-view geometry for all 16 bodies. Render-pacing checks observe held frames and verify that paced drawing resumes after the forced redraw. The voice spec reports any active dialogue that outlasts its tick budget. |
| unreleased | 2026-11-26 | **Load-robust e2e checks (TASK-050).** The ending C regression test advances the story on game ticks. The tour-walk spec compares fixed-frame draw-call and triangle counts. Render-pacing checks use the active cap and synthetic frame timestamps. |
| unreleased | 2026-11-26 | **Rendering and FX recovery (TASK-061).** Moving between displays respects the resolution slider and active tier. Restoring WebGL refreshes the held view and its lighting. Bloom retains detail across blur levels. Low-tier scans and active Steinfraß effects follow their particle budgets. Pausing interrupts an automatic downgrade. |
| unreleased | 2026-11-26 | **Player transition fixes (TASK-057 review).** Losing a held mouse attack in Pause cancels the charge. The shoulder camera stays on the player’s side of thin walls. Spirit flight resumes without drift and continues its automatic climb. The avatar faces the arrival direction as soon as fast travel places it. |
| unreleased | 2026-11-26 | **Player controls and camera transitions (TASK-057).** Losing pointer lock clears queued mouse input. The shoulder camera clears a side wall on contact. Placement after a reload or teleport starts a fresh footstep and head-bob cycle, frozen spirit flight holds in place, and the avatar faces the current view when it reappears. |
| unreleased | 2026-11-26 | **Audio and capture review fixes (TASK-054).** Loading or starting a game during capture dismisses its curtain, restores movement and discards its deferred dialogue and wake teleport. Idle barks wait for 60 seconds of inactivity in the new session. The latest playback request keeps fetch priority while the voice manifest loads, and a full queue evicts its oldest background preload first. Tests verify timed water and score fades. |
| unreleased | 2026-11-26 | **Audio playback and save transitions (TASK-054).** Loading clears the previous session's dialogue, speech ducking and pending bark requests. The loaded save keeps its bark cooldowns. The current line's recording takes the next available download slot when a full queue forced a murmur. Regression tests cover volume persistence, audio activation, pause and era changes, water and score fades, and footsteps. |
| unreleased | 2026-11-26 | **Tour crowd and dog saves (TASK-022 review).** Skinned visitors have sort bounds ready before they enter view. Dogs saved mid-reversal stay planted until they face their destination. Tour regressions check delivered wait dialogue and the touch rotation flow. |
| unreleased | 2026-11-26 | **Tour review fixes (TASK-016).** Both dogs can round occupied waypoints during the Wind sequence. The camera eases back out after clearing a ridge. Loading an unfinished departure replays Gerold's line, while saves made on the walk retain the group's progress. Muted subtitles type silently. |
| unreleased | 2026-11-26 | **Tour dogs and visitors (TASK-022).** Diane and Bijou move with the group through fades and pause to turn on sharp reversals. Visitors draw opaque when they appear, and the group continues uphill while the player examines the Bussole. A regression check covers Gerold's wait bark. |
| unreleased | 2026-11-26 | **Tour staging (TASK-016).** The Wind shot follows both dogs from above the hillside. Visitors face Gerold at stops and give the player and dogs room. Gerold finishes the departure line before walking. The Felsenpfad group gathers on the trail, the camera pulls in around the rock face, and dialogue sits above the player. |
| unreleased | 2026-11-26 | **Guided-tour audio cues (TASK-010, slice 4).** Synthesized barks follow the dogs' runs, and leaves rustle at the start of the deer shot. Footsteps crunch on gravel and are uncaptioned like other footsteps. German sound captions include the Bussole at the Quelle and the outdoor ambience. The existing SFX and ambience controls and speech ducking apply. Checks cover Gerold's narration and the walk's beds, including the ascent to the plateau. The voice directory ships at 12.97 MB of the 80 MB limit. |
| unreleased | 2026-11-26 | **Wegweiser routes (TASK-026).** The trail no longer draws its first or last leg through a wall. It tries other approaches when the last leg to a free destination is blocked, and stops at the reachable approach when a wall or blocked goal prevents arrival. It still appears for a player pressed against a wall or wading in the shallows. An enclosed player sees no trail if there is no reachable leg. Clear straight routes still appear without a search. |
| unreleased | 2026-11-26 | **Desktop epilogue controls (TASK-039).** Weiter keeps the mouse free while the restored epilogue is open, so Abspann can be clicked. |
| unreleased | 2026-11-26 | **Epilogue resume (TASK-039).** Weiter restores the saved epilogue for all three endings. Abspann starts the matching celebration and credits. Ende noch einmal wählen loads the pre-choice save. |
| unreleased | 2026-11-26 | **Palace performance review (TASK-021).** The benchmark checks room tracking after exterior teleports and pairs fixed and advancing fire samples. Its stills hold a fixed visual clock. Fire lights reuse four slots, and the interior builder writes spark data directly into instance buffers. Hardware acceptance remains open. |
| unreleased | 2026-11-26 | **Palace and Festsaal performance (TASK-021).** The palace sun-depth pass skips surface shading, shell clipping rejects fragments outside the cut bounds, and Festsaal embers use small spark quads. Hardware timing and matched look checks are pending. |
| unreleased | 2026-11-26 | **Cache level-up saves (TASK-025).** Clearing a guarded cache saves the player's new HP together with the level when the XP reward triggers a level-up. |
| unreleased | 2026-11-26 | **Consumable and cache checkpoints (TASK-025).** Using a supply saves its inventory change and effects together (Kalkstaub on the regular autosave interval). Defeating a guarded cache's last guard saves the cleared guards, the opening, every seeded pickup and its XP in a single checkpoint. Lampenöl lights the lantern, adds half a tank up to capacity and restores up to two Bannlicht charges. |
| unreleased | 2026-11-26 | **Consumable and cache checkpoints (TASK-025).** Using a supply saves its inventory change and effects together. Clearing a guarded cache saves the opening, every seeded pickup and its XP in a single checkpoint. Lampenöl lights the lantern, adds half a tank up to capacity and restores up to two Bannlicht charges. |
| unreleased | 2026-11-26 | **Fast travel saves and curtains (TASK-030).** Fast travel autosaves at the destination, and the tour group responds on the first tick after loading that save. Returning to the title before arrival cancels the trip and saves the departure position. Returning to the title, loading a save or starting a game immediately clears a fading travel curtain. |
| unreleased | 2026-11-26 | **Travel and world logic (TASK-030).** Loading during fast travel preserves the loaded position. Long sprints lose their boost on release and combat resumes its own movement speed immediately. Capture returns preserve the shift count. Shared palace doors stay blocked while either room is collapsed. Wading uses the occupied pond, and circular bodies can clear the corners of scenery props. |
| unreleased | 2026-11-26 | **Chapter 2 Pikeur regression coverage (TASK-036 review).** The browser scenario starts at the dam in February 1793 and marks the earlier echoes as heard so E starts Landremont after the fight. Unit tests guard both setup steps. |
| unreleased | 2026-11-26 | **Chapter 2 Pikeur quest credit (TASK-036).** Players can repel the Pikeur before hearing the Orangerie echo and still finish „Die Parforcejagd“. Stalled saves recover on load from the recorded encounter clear, with the boss payout awarded only by the original fight. |
| unreleased | 2026-11-26 | **Chapter 4 kennel cues and touch save reloads (TASK-035).** During „Sich stellen“, the reminder points to Landen in flight, Hinlegen while standing or crouching, and Laterne once prone if the lantern is still needed. Choosing „Ende noch einmal wählen“ from Pause refreshes the touch controls after the save puts the player back on foot. |
| unreleased | 2026-11-26 | **Chapter 4 kennel on touch (TASK-035).** Tap Hinlegen and Laterne to settle the pack in „Sich stellen“. One-key mode settles it with Hinlegen alone. A save made while the pack was waiting can continue with the new controls. |
| unreleased | 2026-11-26 | **Die Enge combat autosaves and warning (TASK-038).** Autosaves preserve every kill's earned XP and loot from the same combat tick. At the present-day wake point, Laub's reinforcement warning waits until the player returns to 1789. |
| unreleased | 2026-11-26 | **Die Enge save recovery (TASK-038).** Loading between waves restores all four reinforcements, including in previously stranded saves. Loading during the second wave restores its survivors and preserves earned XP and loot. |
| unreleased | 2026-11-26 | **Jaguar reward timing (TASK-040).** Accepting „Der Jaguar“ after an early calm saves the reward while Hanne’s conversation is still open. When a save recovers the quest at the title screen, „Weiter“ presents the reward dialogue and notice. No „Nebenaufgabe“ banner follows the payout. |
| unreleased | 2026-11-26 | **Saved jaguar quest credit (TASK-040).** Driving the jaguar away before accepting „Der Jaguar“ counts when Hanne’s quest is accepted. Loading an active save stuck at 0/1 also credits the saved calm and pays the quest reward once. |
| unreleased | 2026-11-26 | **Survival objectives in Aufgaben (TASK-047).** Progress counts and checkmarks use the same objective targets as the quest engine. A survival bonus requires at least one second of saved progress to be checked after turn-in. |
| unreleased | 2026-11-26 | **Pause pages (TASK-047).** Aufgaben clears the displayed quest’s unread mark immediately and no longer checks skipped bonus objectives after turn-in. On the map, Enter respects the same 25 m minimum travel distance as the button. |
| unreleased | 2026-11-26 | **Campaign encounter review fixes (TASK-048).** Saves restore cassowary dodges and jaguar flares, including an earned lead-home action. Menagerie animals separate on walkable ground. Deer reload during a departure when their follow chain reaches a leader with a destination. Scripted snow trails limit sampling even with tiny strides. |
| unreleased | 2026-11-26 | **Campaign encounter regressions (TASK-048).** Hounds ignore the Warner's prints; held tracks no longer keep faded prints readable, and invalid strides use ordinary spacing. Loading no longer transfers cassowary misses or jaguar flares from discarded play, or hides a departing fawn. Overlapping menagerie animals separate without jumping across the path. Switching to gentle mode stops a jaguar's pending pounce. |
| unreleased | 2026-11-26 | **Tour controls and revision labels (TASK-034 review).** The touch deer tutorial highlights Fotomodus and then the shutter. The sprint hint calls for full stick travel. The Zeitsprung button announces regrouping while it is available. The controls help and loading tip describe holding Q, and the public news footer uses „Stand“. |
| unreleased | 2026-11-26 | **German player-facing text (TASK-034).** Aligned settings, prompts, accessible labels and content with the [player-facing glossary](design/glossary.md). The map uses „Reisepunkt“, time travel is a „Zeitsprung“, and missing translations show a German fallback. Recorded dialogue text stays as published. |
| unreleased | 2026-11-26 | **Accurate shortcuts in Steuerung (TASK-027 review).** The reference shows Escape for Pause and marks a bound Shift key as a standalone reverse Relief-Blick shortcut. The settings editor and reference use the layout's printable key labels. The phone toggle is described for every era. |
| unreleased | 2026-11-26 | **Current keys in Steuerung (TASK-027).** The pause reference shows the player's saved bindings, including alternate keys, unbound actions and survey tools. It uses the settings editor's keyboard-layout labels and reflects a reset to the current defaults. |
| unreleased | 2026-11-26 | **Phone HUD clearance (TASK-020).** The credits use the safe width and hide gameplay touch controls until dismissal. Standalone skill unlocks fit below dialogue on short screens and can be dismissed with a touch on the play surface. Long HUD hints and combat callouts wrap clear of the thumb arc and the vitals. |
| unreleased | 2026-11-26 | **Phone credit gestures and skill notice timing (TASK-020 review).** A drag on the play surface takes back the camera while the credits continue. Short-screen unlock notices defer or pause while the movement stick is held. Early dismissal still queues Laub's eligible remarks. |
| unreleased | 2026-11-26 | **Touch surface during the credits orbit (TASK-020).** The cinematic leaves the play surface active during the orbit so phone players can drag to take back the camera while the credits keep moving. |
| unreleased | 2026-11-26 | **Chapter 4 Continue fixes (TASK-044).** The saved 1840 echo credits the well visit, including in saves already at the drive or kennel. The Pacht cutoff pays a ready quest and reports failure once. Continue finishes an interrupted dawn arrival and preserves the player's position and heading after reaching the spring. |
| unreleased | 2026-11-26 | **Chapter 4 progress recovery (TASK-044).** Continue restores missing quest starts at the note, Steinbrecher, well and kennel, completes the shift into today, and marks the kennel on the drive. The finale keeps earned progress toward the horn, and dawn at the spring records both final clues before the endings. |
| unreleased | 2026-11-26 | **Fixed-step and render performance (TASK-033).** Input polling and flight reuse temporary values, wading samples each position once per step, and steady views reuse terrain batches. The hunt overlay skips redundant style updates and keeps sound directions responsive to viewport changes. See [the performance guide](PERFORMANCE.md#38-fixed-step-and-render-hot-paths-task-033-2026-11-26). |
| unreleased | 2026-11-26 | **Chapter 1 save recovery review (TASK-041).** Older replays clear leftover Die Enge packs before the encounter and keep clears after it. Continue recovers missing Schuldbuch kill rewards from first-drop autosaves. New kill autosaves capture vitals after level-ups. |
| unreleased | 2026-11-26 | **Chapter 1 progress recovery (TASK-041).** Continue repairs older arrival saves, partial combat saves and an already calmed Kasuar. Combat autosaves keep kill credit and drops together; a Chapter 1 replay starts Die Enge with fresh packs and keeps earned quest rewards. |
| unreleased | 2026-11-26 | **Chapter 3 recovery (TASK-043).** Continuing brings back an undecided Festsaal choice; retries keep a choice already made without another charm payout, and Hanne accepts the turn-in after a retry. The choice timer waits while the player is away. The fire-night jaguar returns in the right era after loading, partial Bannlicht flares survive chapter selection, and the stall hint explains how to drive it home. |
| unreleased | 2026-11-26 | **Review fixes for optional progress (TASK-046).** K3 replay keeps Peter available through the opening quests and preserves earned quest rewards. Pacht retries recover collected slips and the deadline follows the shift to today. The completion autosave records free-roam guidance, and older saves recover the ending replay hint when that slot exists. |
| unreleased | 2026-11-26 | **Optional progress and post-story guidance (TASK-046).** Already-homed cassowaries and previously collected quest pickups count. Missed side quests respect their original story deadlines but can be retried through Kapitel. Shaken-down and collected bottles save immediately; old complete collections recover their final reward. The post-credits Pause hint is saved and restored. |
| unreleased | 2026-11-26 | **Immediate tour waypoint handoff (TASK-018).** When the Weiher dialogue ends, the compass and world marker point to the Karlsbergquelle on the next frame instead of waiting for the next routine marker refresh. |
| unreleased | 2026-11-26 | **Tour resume and HUD fixes (TASK-018).** Continue plays the remaining parts of Laub's introduction and preserves the unlocked trough action once he is done. The guide label has its own row across the compass, the chapter card waits while the tab is hidden, and eligible ending replay actions keep the title menu stable through loading. |
| unreleased | 2026-11-26 | **Tour wayfinding and spring handoff (TASK-018).** The trough is reachable from the forecourt. Picking up the Bussole immediately points the player to Laub, then his instruction unlocks the water action. The guide uses a gold compass diamond on a separate edge row and can call out during an ordinary bark cooldown. Cinematics and shifts hide interaction prompts, and the chapter card keeps its usual duration on slow frames. |
| unreleased | 2026-11-26 | **LiDAR terrain geometry (TASK-008, slice 7).** Mittel and Hoch stream 1 m terrain detail for dry banks and terrace edges near the present-day tour and palace. Walking, shores, the spring and the ground under existing fittings use the base surface. |
| unreleased | 2026-11-26 | **Combined Pause pages (TASK-007, slice 10).** Sammlungen includes Funde alongside sets, the bestiary and bottles. I and Pause open one „Ausrüstung & Talente“ screen with both sections and the unspent talent-point badge on the Pause entry. Codex stays dedicated to sourced history and its fiction disclosures. |
| unreleased | 2026-11-26 | **Castle understory (TASK-008, slice 6).** Low shrubs and dry flower seed heads (FIKTION) follow canopy edges and gaps at the present-day Weiher, Quelle and palace plateau. Trails, the spring and the fittings stay clear. Niedrig shows fewer plants with simpler silhouettes. |
| unreleased | 2026-11-26 | **Spring interaction and Pause chapters (TASK-007, slice 9).** At the Karlsbergquelle, „Wasser berühren“ appears when the story calls for it and the player can reach the water. Pause provides saving and a „Kapitel“ page for replaying unlocked chapters. Sammlungen shows the bottles collected so far. The spring remains the home and wake point. |
| unreleased | 2026-11-25 | **Palace plateau dressing (TASK-008, slice 5).** Present-day benches, low broken sandstone courses and verge stones follow dry ground beside the track through the former Ehrenhof. The fittings and layout are FIKTION. Niedrig keeps the benches and uses fewer stones. |
| unreleased | 2026-11-25 | **Collect chestnuts on the guided tour (TASK-002).** 24 chestnuts lie in small clusters along the route, a few just off the path. Pick them up with E, by walking over them, or with the touch interact button. The feed and Ausrüstung → Fundstücke show the saved count. Gerold remarks on the first, Herr Soll counts the twelfth, and finding all 24 earns a last word. The activity is optional and awards no XP. |
| unreleased | 2026-11-25 | **Kastanien sammeln in der Führung (TASK-002).** 24 Esskastanien lie along the paths the group walks, in small clusters, a few just off the path. Pick them up with E, by walking over them, or with the touch interact button; the feed counts them and the count is saved. Gerold remarks on the first (the old „Herzogskastanien“), Herr Soll counts the twelfth, and finding all 24 earns a last word. Optional, no XP, and the group waits as before. |
| unreleased | 2026-11-25 | **Hidden Bauwagen (TASK-007, slice 8).** The old trailer returns beside the forest track below the dam. Examining the door note unlocks „Die letzte Messung“, a FIKTION Codex card. The discovery is off the tour, maps, objectives, Bussole guidance and main story. The owner confirmed „Wissen“ as the talent heading. |
| unreleased | 2026-11-25 | **Ricke und Kitz in view (TASK-001).** When the group stops above the deer, a short skippable shot zooms in on the fawn, then the doe, while Gerold whispers. The camera stands a step ahead of the stop, so the shot works wherever the player waits. The sneak prompt follows the shot. |
| unreleased | 2026-11-25 | **Retired station and interface wording (TASK-007).** Continue updates old station return objectives and discards retired survey points while keeping chapter progress and POI discoveries. The visitor name defaults to „Alex“, and „Wissen“ is the talent branch heading. |
| unreleased | 2026-11-25 | **Guided-tour story bible (TASK-007).** Merged the opening, endings, Codex and voice drafts into [the story bible](../content/bible/00-overview.md). The bible records the shipped tour and handover, pending designs and historical chapter material. |
| unreleased | 2026-11-25 | **Staff handoff and survey controls (TASK-007).** Marlene lends the Messstab at the Weiher, with a pickup notice and the staff visible after equipping. Survey tools use 1–5 and M on desktop and the „Erkunden“ submenu on touch. Older tour saves and custom bindings are supported. |
| unreleased | 2026-11-25 | **LiDAR trail shading (TASK-008, slice 3).** Mittel and Hoch use the 1 m DGM to shade fine banks and hollows along the present-day tour and palace terraces. The shading fades toward the Weiher and at distance. The crop streams after play starts, and the walking surface uses the 2 m heightfield. |
| unreleased | 2026-11-25 | **Tour startup payload (TASK-008, slice 4).** The present-day title keeps the assets for Karlsberger Hof at the selected preset. The historic palace mesh and six architecture surface pairs stream after play starts. |
| unreleased | 2026-11-25 | **Trail dressing (TASK-008, slice 2).** The present-day tour has German wayfinding at Karlsberger Hof, Felsenpfad and the Weiher, with benches at the Hof and Weiher and low sandstone at Felsenpfad. The group path stays clear on every graphics preset. The exact fittings and placements are FIKTION. |
| unreleased | 2026-11-25 | **Surveyor content retirement (TASK-007).** Removed the former opening’s story, quest, clue and voice data from the active catalogs. Older saves still resume in „Der Hof“ with their history and earned rewards. The Bussole page remains part of the tour handover. |
| unreleased | 2026-11-25 | **Present-day ground cover on Niedrig (TASK-008).** The tour's open November verges have sparse dry grass and occasional flowers. Reeds follow the Weiher's shallow bank, and the gravel tread and Quelle steps and trough stay clear. |
| unreleased | 2026-11-25 | **Tour title and route map (TASK-007).** The title screen uses the working title „Schloss Karlsberg Tour“, with plain save actions and controls for the tour. A new visitor reads the content note, enters a name and sees the route from Karlsberger Hof via Felsenpfad and the Weiher to Karlsbergquelle. „Tour starten“ begins play and unlocks sound. |
| unreleased | 2026-11-25 | **Guide narration integration (TASK-010, slice 2).** The four tour stops use the reviewed German lines. Players can skip each subtitle, and the group waits before leaving. Gerold Imhoff’s speech batch is queued with the owner’s selection, the synthetic deep documentary voice D. [Tour script and sources](design/tour/sources.md) |
| unreleased | 2026-11-25 | **Guide narration and casting (TASK-010).** The [tour script](design/tour/sources.md) documents four German station sequences, their historical sources and the handoff to Laub. A local listening page compares three synthetic voices before recording. |
| unreleased | 2026-11-25 | **Tour ambience and mix (TASK-010, slice 3).** Procedural wind, birds and water blend along the forest trail, Weiher, Quelle and palace plateau. The 1789 plateau adds distant hoofbeats and court murmurs, with German captions marked Fiktion. Gerold's voice follows him, and speech briefly lowers ambience and score while respecting the player's volume settings. |
| unreleased | 2026-11-24 | **Surveyor opening retired (TASK-007).** Old `?classic` bookmarks open the guided tour. Saves in „Vermessung“ continue at the Karlsbergquelle at the start of „Der Hof“ with the tour's level 3 handover and their earned progress. |
| unreleased | 2026-11-24 | **Pause navigation and saving (TASK-007).** Pause opens Aufgaben, Codex, Sammlungen, Funde, Ausrüstung, Talente, Karte and Album on desktop and touch. I and M retain their shortcuts. The clue card and the Pinnwand open Codex directly. The title and saving use „Neues Spiel“, „Weiter“, „Speichern“ and „Spielstand gespeichert.“ |
| unreleased | 2026-11-24 | **Party credits (TASK-013).** All three endings credit contributors, asset authors, tools and sources. The credits page uses the same list. Enter, Escape and the touch-friendly skip button return the player to the party. Reduced motion shows a scrollable list with no camera orbit. |
| unreleased | 2026-11-24 | **Quest payouts and HUD toasts (TASK-009).** Payouts move to the HUD edge and share one slot with routine toasts. A payout reports the gains that fit and points to the field book for details. Escape and outside touch taps dismiss the notice while gameplay controls remain available. |
| unreleased | 2026-11-24 | **Bussole loading indicator (TASK-011):** the compass appears on first paint and stays in place on the title screen. Its brass ring tracks terrain progress. During play, it appears for longer scenery, era and Röntgenblick waits. Reduced motion keeps the needle still. |
| unreleased | 2026-11-23 | **Docs aligned with the guided-tour concept (D-010):** this file moved from the repo root to `docs/PRD.md`; the pitch, pillars, setting, story premise, characters and §6.3 describe the tour opening, the Karlsbergquelle as home base and the party endings; surveyor / Feldstation passages are marked as history or as legacy code (TASK-007). `IDEA.md` moved to `docs/archive/`. |
| unreleased | 2026-11-21 | **Triangle budget, phase A (performance, no visible change):** on Hoch the planar water reflection is drawn only for a lake on screen within 150 m (fading into the tree-line band from 105 m) and on the frames that re-use the shadow map; grass and flowers are drawn only in the view (everything within 3 m always) with a sparser tuft beyond 12 m; looking steeply down keeps the whole forest ring only from the air; the 1789 chandelier glass no longer uses transmission (which redrew the whole scene) and palace furniture is drawn only within 25 m of its building or inside. Peaks on the real GPU: palace plateau 3.95 → 2.60 M triangles, Weiher 2.26 → 1.59 M, 1789 front 3.74 → 1.46 M (docs/PERFORMANCE.md §3.4). |
| unreleased | 2026-11-21 | **The party after the ending (system, WP-18):** after every ending the credits can play over a party on today's palace plateau at dusk: Gerold, Marlene, the seven doubles, seven tour members and Jost's dogs around a trestle table with cake, a mulled-wine pot, a fire bowl, fairy lights and lanterns; per ending the group leans in round the archive box (museum), stands round the high fire with sparks rising (burn) or the dogs lie at your feet with their eyes catching the light (keep). The credits crawl along the bottom edge while the camera circles the party and lingers on each double, on Mats and last on Gerold; walking or looking about gives you the camera back while the credits run on, Enter or a button skips them, and afterwards the party stays and its people stay talkable. Placeholder props; the story wiring follows (docs/ARCHITECTURE.md party, ACTION-RPG §14) |
| unreleased | 2026-11-21 | **Tour animals (system, C5):** the roe doe and her fawn graze in a clearing and notice a standing or running player, lift their heads for 1.5 s and bound 25 m away, then stop and graze again (no fail state); a crouched, slow approach reaches photo range unnoticed. Jost's dogs Diane and Bijou follow him (or whoever the story names), sniff, sit when he stops, bolt barking along a path and come back, and lie down at the party. Present day only; saved and restored with the game (docs/ARCHITECTURE.md animals, ACTION-RPG §14) |
| unreleased | 2026-11-20 | **In-game cinematics (WP-15, contract C1)**: short skippable camera moves on game time (keys or an orbit, `content/cinematics/`), a production camera takeover (`ctx.cinematic.takeCamera`, the character stays in the picture, a 0.4 s hand-back), skip after 0.5 s, no autosave while one plays, reduced motion = two stills or a skip. No story uses it yet (the deer close-up `reh` is the example). |
| unreleased | 2026-11-20 | **"Unauffällig" in chapter 1 (content):** in summer 1789 the orange vest no longer gets you into the court. At Liese's Bleiche below the spring you take a servant's coat off the line while she looks at the path, or you ask her and chase three Mahnbriefe out of her linen. On the Orangerie lawn the Hofgärtner, who keeps an eye on everyone, gives you paper, and at his table you and Laub write a letter in the name of an invented Hofrat Amsel. At the gitter a Gardist inspects it (new beat „Die Musterung“): coat and letter, stand still, and the gate opens. New people (Liese, the Hofgärtner, two Gardisten with pikes, a Lakai), German lines for the inspection and for being escorted out (eight per zone), codex cx.43–cx.46 (Knigge's travel letters, contested; who was allowed up; the false Prince of Albania; what is invented), cx.07 corrected; 130 XP moved from later chapter-1 quests, the chapter still ends at level 5–6; the epilogue remembers how you got the coat (ACTION-RPG §11.1, bible 02 / 07 / 08) |
| unreleased | 2026-11-20 | **"Unauffällig" (court disguise, system)**: in 1789 the court's watchers (guards and lackeys with visible sight fans on the ground) grow suspicious when a stranger shows a tell — the hi-vis vest, running, the staff, taking something in view. An eye meter shows the highest suspicion, a caption names what gave you away, and at full you are escorted out losing nothing (the first time a card explains why). At the gate a Gardist inspects your letter: no letter, no entry; no coat, out; stand still through the ring and the gate opens. The quests and people that use it follow (docs/IDEAS-ROUND11.md §2, ACTION-RPG §4.6) |
| unreleased | 2026-11-20 | **Tour group walk (system, WP-16):** the guide (placeholder Gerold Imhoff) walks a route stop by stop and the tour group follows him in a loose cluster, gathers in a half circle at a stop, waits when the player falls more than 25 m behind (with a come-along bark), stands while the player talks to him, snaps ahead when the player travels far and jumps to a stop on a story fade; present day only, saved and restored. Figures come from the people API. Not yet used by the story (docs/ARCHITECTURE.md walk, ACTION-RPG §14) |
| unreleased | 2026-11-20 | **The Karlsbergquelle is home** (tour bridge, WP-01 + WP-03): the Feldstation trailer is gone; the hub, the safe place and the wake spot are at the spring (Chronik, Handy, Mauerkante, Mauernische, Karte, Bank: „An der Quelle“); being caught wakes you at the Quelle in every chapter, K2–K4 and the endings start there, and at the trough the spring's „Wasser berühren“ wins over the hub; holding Q in the past brings you home to the spring. The current prologue still starts by the forest road and goes home to the spring at dusk, until the guided tour replaces it (ACTION-RPG §14, bible 01-prolog) |
| unreleased | 2026-11-20 | **Echoes ready for the historical twins**: the Chronik memories ask the twin hook for Mannlich's and the Duke's figure (seated at the Kabinett desk where marked). No visible change yet: until the authored twin models land, every memory keeps its smoke silhouette |
| 0.5.0 | 2026-11-20 | **Prologue pacing (playtest round 10):** the first Nebelinge rise in view (809/−890, F-04); the point-cloud file arrives before Marlene's radio lines (no 840 m marker west, F-25); the Geisterblick is taught after the wall's Nebelling and stays in the p3 objective, Marlene speaks halfway up the Waldweg (F-10, no extra XP); p10 offers the map and counts the journey home (F-30). ACTION-RPG §11.0 and §14, bible 01-prolog |
| 0.5.0 | 2026-11-20 | **Fläschchen** (owner idea, docs/IDEAS-ROUND11.md §4): 24 hidden small bottles at named places in all five eras (the spring holds one in every year), no glow, no map mark, found by a clink, a glint and sometimes a verb (Wuchthieb, lantern on / off); E picks one up: toast „Fläschchen n/24“, a Sammlungen row in the Journal (era counts only), the bottles on the field station's Regal, Marlene at 8, Laub at 16, all 24 the lantern glass „Flaschengrün“ and codex cx.47 „Treibgut“ (FIKTION). No XP per bottle (the prologue band has no room). The bottle shows the real beer label as the owner's swappable placeholder, text only, from one file (`content/collectibles/flaschen.json`), checked by a unit test; every spot checked on the terrain and screenshotted in its era (ACTION-RPG §7, §14) |
| 0.5.0 | 2026-11-20 | **Recorded voices (playback)**: a line with a recording in `voice/manifest.json` plays the clip through its speaker's character (Laub's brass ring, Marlene's radio with crackle, the memories' hall) instead of the murmur, its subtitle typing to the clip's length; stale texts, missing clips and no manifest murmur as before. Clips of a beat are fetched and decoded ahead (never waiting), pause with the game and the hidden-tab audio suspend, stop on skip. No audio is committed yet (`public/voice/` gitignored, licensing pending; docs/ARCHITECTURE.md story) |
| 0.4.8 | 2026-11-20 | **Round 10 look fixes** (docs/PLAYTEST-ROUND10.md): the first Nebelinge no longer read as dark blobs on the forest floor; they have a pale rim and halo in their own colour and a brighter heart in every era and light, and ferns and bushes lie down round creatures so a fight in the undergrowth stays readable. The mossy foundations of the vanished buildings in 2025 now sit in the slope below the Orangerie instead of floating (docs/ART-DIRECTION.md §20, ACTION-RPG §14) |
| 0.4.7 | 2026-11-20 | **Kapitel 1 opens at the Karlsbergquelle** (owner: "start at the Karlsbergquelle, for a nice time-travel transition"): the chapter starts at the spring at dawn; the Bussole's drop dried overnight, so E at the trough takes you into summer 1789; you walk up on foot to the Ehrenhof gate (the lantern waits for the court). Waking on the way puts you at the spring, and Q never lands you inside the court before it has let you in. Old chapter-1 saves resume at the spring. Spec: `docs/ACTION-RPG.md` §11.1, design `docs/IDEAS-ROUND11.md` §1 |
| 0.4.6 | 2026-11-20 | **Open-source / release tooling round:** `scripts/release/publish.sh` publishes local main to the public repo (fresh mirror clone → deterministic history rewrite → checks → fast-forward push, never force); Conventional Commits for commits, PR titles (`pr-lint.yml`) and `--no-ff` merge summaries (CONTRIBUTING); release-please (`release.yml`, first release pinned to 0.5.0 from the first public commit) writes CHANGELOG.md and GitHub Releases, topped with German player notes from `content/release-notes/vX.Y.Z.md`; the title screen shows version + build and „Neuigkeiten“ (badge until read), the site gets `neu.html` generated at build time (docs/RELEASE.md §0a–0c, ACTION-RPG §14) |
| 0.4.5 | 2026-11-20 | **Touch phase 1** (phones and tablets in landscape): a floating move stick, drag to look, touch buttons for Hieb / Wuchthieb, Ausweichen, Bannlicht, Ziel, Balsam, Interagieren / Lauschen, Epochenwechsel (hold to return), Relief, Feldbuch, Karte and Pause. No pointer lock on touch, prompts as touch icons, safe areas and a smaller HUD on phones, the new-game lantern screen fits a phone. Setting "Touch-Steuerung" (Auto / An / Aus). Phones start on Niedrig, big tablets on Mittel (docs/ARCHITECTURE.md "Input", ACTION-RPG §14) |
| 0.4.4 | 2026-11-20 | **Fan round** (owner: loud laptop fans on a 120 Hz MacBook Pro): new setting „Bildrate“ 30 / 60 / unbegrenzt (default 60, steady pacing, the 60 Hz simulation untouched); the title draws ≤ 30 fps, the pause menu, journal and map hold their last frame, dialogues 15 fps, bullet time only on request, a hidden tab nothing and its sound suspended; pixel-ratio caps Hoch 1.25, Mittel 1; the sun shadow map re-used every 2nd frame while exact; „Energiesparen“ (30 fps, pixel ratio 1, no AO, no water reflection) with a one-time battery hint. Real GPU: forest at Hoch 60 renders/s instead of 66 GPU-bound (≈ 69 % load), menus and bullet time 0 instead of 65 (docs/PERFORMANCE.md §5.1, ARCHITECTURE §3, ACTION-RPG §14) |
| 0.4.3 | 2026-11-20 | **The Karlsbergquelle starts the time travel** (owner idea, docs/NEXT-SESSION.md §3.6): the real spring (OSM node 368031320, local 1061 / −834.5) as a set in all five eras (today's log trough, dry wall, pipe and arched spring house; an invented baroque Brunnenstube in 1789; icicles in Feb 1793; plundered in 1796) with living water and a guiding light; prologue beats p3q / p3r and the quest „Wasser, das sich erinnert“: E „Wasser berühren“ stops the moment, the brook runs back, the land shifts to 1789; the Ehrenhof shift becomes the second, self-made one („Der eigene Wechsel“); codex cx.41 (fact) and cx.42 (FIKTION); prologue XP rebalanced so it still ends at level 3. Also since 0.4.2: the bullet-time pilot API, fight metrics and a human-like combat bot, F8 notes, arrow-key turning and the balance round (docs/BALANCE.md; docs/ART-DIRECTION.md §19, ACTION-RPG §14) |
| 0.4.2 | 2026-11-20 | **Real-GPU playtest round 9** (new player, tour): no more stuck Irrlichter fight (hittable-first targeting, wider Bann, burst damage cap, bigger sparks); the prolog bed beat cannot dead-end; quest marks in the doorway and clear of the HUD; no oil burn while talking; a clamped, self-levelling camera pitch, a solid Bauwagen, a higher fight shoulder, an avatar that fades for the lens and the target; new creature bodies (Irrlicht wisp, Rufer, Foliant book golem, Nebelweber, Mahnbrief); softer glare and loot glows; a stone rosette; the palace drawn in culled cells (docs/ART-DIRECTION.md §18, ACTION-RPG §14) |
| 0.4.1 | 2026-11-19 | **Real-GPU playtest round 7** ("stuck at the lake", "looks like 1990"): the Messstab by the wagon door; deep water holds the player at a wading line and keeps every enemy within reach of the shore (the Irrlichter at the Karlsbergweiher); compass marks for every tracked quest; the Relief-Blick switches back after a find; door-first markers for goals in buildings; the spirit view climbs over the canopy; conversations frame the speaker; forgiving opening fights (novice grace, one attacker, stand-off, two starter Balsam, FOV 80); a readable moonlit night, no stars in a day sky, palace shells with interiors behind the windows, a shaded lantern, darker distant trunks, the fire night always burning, a quieter HUD; forest 47 → 60 fps at high (docs/ART-DIRECTION.md §13, ACTION-RPG §14) |
| 0.4.0 | 2026-11-19 | **Art direction foundation** (D-009): owner feedback "looks like a 1990 game"; a stylized modern look (docs/ART-DIRECTION.md: palette per era, light, materials, vegetation, characters, UI, do / don't, CC0 shopping list); render baseline (soft sun / moon shadows on everything lit by the world, SSAO, bloom, ACES, white balance and split toning per era, stylized sky with era IBL); quality tiers with `?q=` and SwiftShader → low; a CC0 asset pipeline (manifest per track, loader with meshopt / Draco / KTX2, `LICENSES.json` shown in „Lizenzen & Quellen“) |
| 0.3.6 | 2026-11-18 | **Playtest fixes, round 5** (fun first): stage directions are shown, not captioned (a validator keeps it so; „…“ pauses instead of „(Pause.)“; the Kommissär's crowbar, the 1840 eyes over bodies in a cold grade, the burn memory's hounds); a quicker start (Marlene first, the Relief key after the walk); fights tuned per content encounter (escorts, waves, ambushes and veils set by the quest; one kind per prologue fight; boss phase kept after a death; armoured hits show „Abgeprallt“); slide-in cards wait out speech, packs and echoes; the K2 sneak with sentry hounds across a shorter way |
| 0.3.5 | 2026-11-17 | **Playtest fixes, round 4** (fun first): route caches only in their own chapter, guards keep clear of survey points and quest fights; the Irrlicht teaches the Bannlicht after three swings through it (and lends a charge); paper and mist re-form once; elites shrug off the opening flare; era-varied escorts (1789 Mahnbriefe, never a robed caster among the hounds); a fight's wake at the nearest surveyed point; era-bound and stale lantern / oil lines and Q objectives dropped on a shift; the pause menu's ending choice resumes; the NPC panel never shows the previous speaker; bosses that read (book, straw, stone, the black horse) with a reveal camera that frames them; K2 par force with a lunging flanker and Atem cost while hunted (down to a floor, never exhausting); the K1 Pikeur rides past close once; the 1840 eyes staged in the echo; Balsam drops shifted to K4 |
| 0.3.3 | 2026-11-16 | **Playtest fixes, round 2** (fun first): the Schuldbuch and the Strohmann fight away from NPC safe zones (validator rule, an engaged fight ignores NPC bubbles); the content warning describes an action RPG; Laub and Marlene drop lines whose moment has passed and cut in for urgent ones; the lantern stands still while a modal is open; the Karlslust Rund with nineteen houses that light up as you count; a fireworks echo that turns your view and reads at 160 m; a calm HUD in fights (cards wait, damage merges, numbers beside the vitals); big bosses keep a readable stand-off and draw their reach, darker Steinbrecher and Gruslinge; credits keep rolling and read cleanly; ending vignettes over the live world; the combat curtain names the family |
| 0.3.2 | 2026-11-16 | **Playtest fixes, round 1** (fun first): fights now take time and cost Lebenskraft (chapter tiers for quest spawns, steeper tier HP, gentler tier damage, cleave hits the nearest fully and the next at half, bosses cannot skip phases, a headless balance test with a non-dodging bot); kill objectives count only at their place; K2 lantern refills per trip and only burns in the past, caught players wake at the anchor; K4 pacing (Steinfresser after the carts echo, the breach opened, Steinfraß explained); one HUD centre card at a time, a subtitle strip in fights; stances as two or three spoken replies; missed side quests explained; German wording (Sie/du, no codes on clue cards, clean credits) |
| 0.3.1 | 2026-11-16 | **Action-RPG rework integrated end to end.** The three system tracks (quests, combat, progression) and both content tracks are merged: the prologue and Kapitel 1–4 run as quest chains (41 quests, 25 main and 16 side, 150 objectives), with one boss per chapter (Schuldbuch, Pikeur struck back but never killed, Strohmann, Steinbrecher), stances instead of readings, and no Chronik confirmation, fill-in or noun gate anywhere on the critical path. Side-quest givers (gardener, servant, villager) got their own ghost figures; clues found before a quest opens now count at once; the quest log follows a new game started from the title (it was lost on the next load); past-era side quests end with their chapter; HUD: the tracker stops above the vitals, level and reward cards clear the tracker, boss bar and chapter card. The campaign e2e (new game → credits, with a reload) checks the quest log, level and XP and passes; the full suite is green |
| 0.3 | 2026-11-15 | **Action-RPG rework** (D-008, supersedes D-003 and the "no XP" rule): quest givers, quests with kill / collect / reach / escort objectives, real-time combat against invented spectral enemies, XP, levels, talents, loot, a journal instead of the Chronik board; history is told at turn-in and lands in the codex. Spec and quest catalogue: `docs/ACTION-RPG.md`. Contracts for the three new systems (quests, combat, progression) are in place |
| 0.2.2 | 2026-11-02 | Polish rounds 3–4: period ghost costumes, procedural forest with LOD rings, a threatening palace fire, hounds readable in fog; scenery (1796 quarry, Hohenburg, dawn, fireworks echo, lit windows, Tempelzimmer passage); story flow (wake places, fair k1 chase, k2 retry, beat-scoped delays, dialogue queue, ending replay); HUD overlap fixes; performance presets, loading, accessibility (reduced flashing reaches ghosts, hounds and fireworks) and settings with key remapping |
| 0.2.1 | 2026-11-02 | The full campaign is built and chained: prologue, chapters 1–4 and three endings, walkable interiors, NPCs, barks, skills and survey tools, hunt extensions, menagerie |
| 0.2 | 2026-11-02 | Build started: self-contained app with a data-prep step (D-005, answers Q-3); full campaign in one compressed pass (D-006); procedural art and audio (D-007) |
| 0.1 | 2026-11-02 | First full draft: vision, research summary, gameplay, story, threats, progression, art, tech, MVP slice, milestones M0–M9, risks and open questions. Research notes in `research/` |

## 1. Vision & pitch

> **On 28 July 1793 the Karlsberg burned. You join a guided tour through the forest that grew over it, and at the Karlsbergquelle the land starts to remember: the court, the fire, and the duke's hounds, which never stopped hunting.**

Karlsberg Quest is a grim first-person **action RPG** for adults, set in the real landscape around Homburg, Kirrberg and the Karlsberg (D-008). You play an ordinary visitor on a guided tour of the Karlsberg one November afternoon. The tour teaches walking, looking, talking, the map, the codex, the smartphone camera and sneaking; at the Karlsbergquelle the group walks on, a talking brass compass lies in the water, and touching the spring starts the time travel. The whole journey happens during that break. The ghosts of the court give you quests: you go into the land and its eras, fight the spectral things that have grown out of debt, greed, fire and stone, collect what was lost, escort and protect — and when you come back, they tell you what really happened. The history is real and sourced and becomes your codex. The ghosts and every enemy are fiction, and the game always says which is which.

### 1.1 Pillars

1. **The land remembers.** The real 1 m LiDAR terrain is the world. Every era is the same place seen again: calm in 1789, burning in 1793, overgrown today.
2. **People ask, you act.** Every task comes from a person with a reason. Objectives are verbs you do — fight, collect, reach, calm, escort, survive. No quizzes, no word games, no blanks to fill (D-008).

3. **Short, readable, juicy fights.** Telegraphed attacks, a dodge roll, the lantern's Bannlicht, hit-stop and knockback against invented spectral enemies that dissolve into mist, ash or grit. The hound pack stays a threat you escape, not a fight (D-008 replaces D-003).
4. **History is the reward.** Turning in a quest earns XP and loot *and* the true story, told by the giver with sources and stored as a codex card. Grim truth, labelled fiction: no gore, no real person is ever an enemy, and the player never commits atrocities.
5. **Dark world, warm home.** The first journey is one-way: the touch at the Karlsbergquelle takes the visitor to 1789, „Der Hof“ begins there, and nothing sends them back before the story itself goes home after the day at the court (D-012). After that each descent into the past ends back at the Karlsbergquelle in the present, the home base and wake spot, where people react and a dry voice finds the joke in power and vanity. Every ending closes with a party with the guide and the tour group (D-010).

The first hour uses contextual instructions. The deer stop opens the phone at 2×, and the trough
approach is shown before the compass handover. Laub gives the Musterung directions on the
approach and late acknowledgements expire. The Schuldbuch explains both openings before the
fight. Die Enge gives a visitor shoved over the boundary one second to regain control before
it can count their next outward step.

### 1.2 Audience & rating

- **Primary:** adults 16+ who like narrative mystery games and folk horror, history fans, people from the Saarpfalz (D-001).
- **Rating target:** USK 16 / PEGI 16. Content descriptors: dark atmosphere, scary moments, distressing themes, implied violence. Sustained dread is allowed. Gore is not (see Q-2).
- **Session:** 20–40 minutes, built from 5–15 minute beats that alternate tension and calm.
- **Platform:** browser, desktop first; mobile follows in a later milestone (§8.4).

### 1.3 Goals and non-goals

| Goals | Non-goals (v1.0) |
| --- | --- |
| A short, finishable campaign (v1.0 target: 5–7 hours, 4 chapters) | Fights against real (historical) people, animals of the menagerie or victims; gore |
| Every chapter is a chain of main quests plus 2–4 side quests with givers, objectives and rewards (D-008) | Quizzes of any kind: fill-in-the-blank, word or noun selection, multiple choice |
| Combat that feels good (hit-stop, knockback, particles, sound) and honours reduced motion / flashing | Grind: no currency, no shop, no crafting, no respawning farms |
| Players can explain what LiDAR shows and why you look, not dig (kept from IDEA.md) | Multiplayer, accounts, servers |
| Every fact in the game has a source and a confidence label | Real-world location mode (safety; IDEA.md §4 hard rules still apply later) |
| Runs as a static site on GitHub Pages | Digging, metal detecting or "treasure" gameplay |
| | Extremist symbols or real occult symbols; gore |

## 2. Research summary

Three research passes on 2026-11-02 shaped this draft. The full notes, each with the sources that were opened, are in [`research/`](../research/):

- [`research/01-regional-history.md`](../research/01-regional-history.md): dark, sourced history and legends of the region; fact/legend/fiction labels; conflicting sources; 15 story hooks.
- [`research/02-sister-projects.md`](../research/02-sister-projects.md): stack, data and gaps in `saar-lidar-explorer` and `schloss-karlsberg`.
- [`research/03-game-design.md`](../research/03-game-design.md): how dark-but-fun games, deduction games and history games work; rating rules.

### 2.1 What the history gives us

The real story is darker than most invented ones. Duke Karl II. August was described by a contemporary as "finster, wollüstig, zur Härte geneigt". A 1782 satire called his land "ein einziges JagdRevier", and his subjects had to feed his hound packs. He left more than 9 million Gulden of debt. A fireworks explosion at the palace killed several people on 19 December 1785. He fled on the night of 9 February 1793 after a farmer from Rohrbach warned him. On 28 July 1793 French troops plundered the palace and burned it, reportedly with up to 100 wagonloads of straw. The ruin then became a quarry for Homburg's houses, just as the razed Hohenburg had been a quarry for the palace. Sources: [de.wikipedia: Karl II. August](https://de.wikipedia.org/wiki/Karl_II._August), [ADB](https://de.wikisource.org/wiki/ADB:Karl_II._(Herzog_von_Pfalz-Zweibr%C3%BCcken)), [de.wikipedia: Schloss Karlsberg](https://de.wikipedia.org/wiki/Schloss_Karlsberg), [rosalux.de](https://www.rosalux.de/news/id/692/der-karlsberg-von-barocker-pracht-zur-baustoffhandlung).

The region adds the Schlossberghöhlen (sandstone caves used from the fortress era to a 1950s government bunker), the Rabenhorst barrow with 12 Iron Age graves and a broken stele, the Roman town of Schwarzenacker destroyed around 275/276, and the 1939 evacuation of the "Rote Zone".

**Gap:** no sourced ghost or treasure legend exists for Homburg, Karlsberg or Kirrberg themselves. All supernatural content in this game is therefore our own fiction, inspired by real facts (the Saarland Wild Hunt legend, the hound packs) and labelled as such.

### 2.2 What the design research teaches

| # | Lesson | Where it lands |
| --- | --- | --- |
| L1 | Dark world, warm loop: a safe hub where knowledge is sorted | The Karlsbergquelle as home base (§6.3); originally the field station (§3.1) |
| L2 | One original guide voice with gallows humour, aimed at power, never at victims | The compass voice (§5) |
| L3 | Deduction as the core verb, confirmed in batches of three so guessing doesn't pay | The Chronik (§3.3) |
| L4 | Confirm settled facts, keep interpretations open | Facts vs. readings (§3.3) |
| L5 | Knowledge is the only key; no explicit signposts | Skills and routes (§6) |
| L6 | Time travel as the "second visit": same place, different era | Era shift (§3.2) |
| L7 | Folk-horror landscape over monsters | Threats (§5.2) |
| L8 | Respectful darkness through ordinary people and real sources | Tone rules (§4.4) |
| L9 | No streaks or FOMO; offer a gentle mode | §6.4 |
| L10 | Short beats, short campaign; grind and length wear players out | §1.2, §9 |
| L11 | Browser-first: playable in ~10 s, small first download, dread from fog and sound rather than near-black screens | §7, §8.4 |
| L12 | Build one vertical slice first and cut rather than extend; playtest early | §9, §10 |

The research suggested USK 12 for reach. This draft follows the owner's decision for 16+ (D-001), and Q-2 keeps the trade-off visible.

## 3. Core gameplay

The opening is a guided tour of the present-day Karlsberg. The campaign uses the RPG loop in
[`ACTION-RPG.md`](ACTION-RPG.md).

### 3.1 Core loop

**Die Führung.** Meet the guide, follow the group and photograph the deer. At the Weiher, Marlene
lends the player a Messstab. At the Karlsbergquelle, approach the glint to receive the Bussole and touch the water to
reach 1789. The touch is the journey: the tour ends there at level 3, and „Der Hof“ begins in 1789
where the visitor stands, outside the palace.

```mermaid
flowchart LR
    H[Karlsbergquelle / anchor] --> G[Talk to a quest giver]
    G --> X[Explore the land and shift eras]
    X --> F[Fight · collect · find · escort]
    F --> T[Turn in for XP, items and sourced history]
    T --> L[Level up · learn talents · unlock survey skills]
    L --> G
    F -->|Caught| H
```

The player keeps earned progress when caught. „Weiter“ resumes the current autosave, including
older saves that can be migrated. If the autosave is unreadable or comes from a newer version,
the title explains why „Weiter“ is unavailable. „Neues Spiel“ can replace an occupied slot after
the player completes the new-game flow and confirms replacement of the current autosave. If the
slot changes during setup, the title asks before replacing the current save.
A cancelled setup or failed first write preserves the autosave. The pre-choice ending slot remains
available for „Ende noch einmal wählen“ when the title has an ending selection or no autosave.
Tab hide, page exit and returning to the title request a checkpoint. Closing during a crossing
or knockout keeps the previous safe pose. Returning to the title settles an active crossing
before the checkpoint. Continue completes an interrupted cinematic as skipped.
Both slots display their saved chapter and time on the title. A save captures the floor, era and
earned progress. Open presentation returns to play, and an interrupted memory
can be listened to again. See [checkpoint behavior](ARCHITECTURE.md#checkpoint-behavior).

The tracker, compass, minimap and world marker share the same lead. It can point to a door,
stair, trail turn, living target or era anchor on the way to the objective. Close to the goal,
the objective action takes priority over nearby talk. A follower such as Peter waits outdoors
when the player enters a building or changes era.

### 3.2 Verbs and controls

The guided tour teaches movement, conversation, sneaking and the phone camera. Combat begins in
the campaign. See [`ACTION-RPG.md`](ACTION-RPG.md) §3 for the combat controls. Geisterblick and the
survey tools help the player navigate and inspect the ground as the campaign unlocks each skill.

| Verb | What it does | Desktop control |
| --- | --- | --- |
| Walk / sneak / lie flat | Move on the real terrain; lying flat hides you from the hunt | WASD (or ↑ / ↓ forward / back), Shift, C / X |
| Look | Turn and tilt the view (over the shoulder or first person) | Mouse; without a mouse ← / → turn (120°/s), Bild↑ / Bild↓ tilt |
| Spirit view | Free flight for overview (present day only) | 1 |
| Scan | Cycle unlocked relief modes and the normal view | 2 · Shift+2 backwards · ^ off |
| Compare | Overlay the 1840 or 1935 map on the land | M |
| Measure | Height profile and distance | 3 |
| X-ray view | Ground points below the canopy | 4 |
| Plan view | Palace footprints and reconstruction confidence | 5 |
| Listen | Hear echoes: voices and sounds that happened here | Hold E |
| Examine | Pick up and turn over a clue when its prompt appears | E |
| Shift | Enter the era at a marked anchor, or hold to return from the past to the present. At the late Brunnen crossing, tap to return in place. | Tap or hold Q (touch: „Epoche“) |
| Lantern | Light helps you read clues but draws the hunt; oil is the soft timer of a shift (not during the first day at the court) | L |

At the end of the court, February and July chapters, a return that would expire active
side quests requires a second hold within ten seconds. Release the first hold and let
the confirmation show for at least 0.4 seconds before starting again. Wide prompts
name up to two quests. Compact touch prompts show their count and wait for the
Pikeur's departure caption before offering the return.


**F8** writes a note to the developers (with a picture of the view, the place and the last 30 s of events), kept in the browser's IndexedDB; the pause menu exports all notes and the local play telemetry as one JSON. Nothing is ever sent over the network.

On touch, open „Erkunden“ for Geisterblick, Relief, Messen, Röntgenblick, Planblatt and Karte.

Echoes follow game time. Leaving a staged memory files it in the field book and gives the
controls and notice slot back. Lamp oil pauses through conversations, cinematics and boss fights.
Ambient remarks leave the oil running.

The Baumagazin gives a sound caption as its second-wave break starts. The Wachhaus briefing releases its reading hold after the caption, while the voice recording can finish. Laub's hound warning to douse the lantern expires when the light goes out, and the crouched route around the winter patrol has a midpoint remark.

At 640×360 the Festsaal choice fits above the player's full vitals dock. On compact
touch screens the patrol chip clears the chestnut button. Projected wayfinding labels
yield to patrol, court and story timer chips.

### 3.3 The Chronik (deduction)

An early-credited memory keeps playing its captions without offering the same listen
prompt. A visible Chronik receipt keeps its reading time when captions or a payout arrive.

> Historical design from 0.2. The campaign awards sourced Codex entries through quests, discoveries and conversations.

The Chronik is the lost chronicle of the palace's last years, rebuilt page by page. Each **case** is a page with 6–10 **entries**. An entry is a sentence with blanks: _who_ did _what_, _where_ and _when_, and _what became of them_ or _of the object_. The player fills the blanks from nouns they have discovered: names, places, objects, causes.

- **Facts** (dates, places, LiDAR features, sourced events) are **confirmed in batches of three**: only when three entries are correct does the game confirm them, so guessing doesn't pay. A confirmed fact unlocks its codex card with the source and confidence (D documented / I inferred / N period norm / U unknown, the palace catalogue's labels).
- **Readings** (motives, guilt, what a legend means) are never confirmed. The player commits to an interpretation, and the epilogue shows its consequences. There is no official culprit.
- **Hints:** the compass voice gives graded nudges after a set time, never solutions. A gentle mode shows which entries are already correct.
- **Tooling:** a clue-structure checker (in development) proves that every case can be solved from the clues placed in the world, before any content ships.

What the player examines, reads or hears is kept in the Codex under „Chronik“. A field-book page opens for reading matter and once each for the first find and the first memory; other finds leave a receipt that names the way there (docs/ACTION-RPG.md §8.5).

In Chronik echoes, documented quotations retain quotation marks and carry their source in the subtitle and transcript. The fireworks and burning of the palace are staged scenes. Esebeck's words appear in Mannlich's memoir. [Mannlich, p. 390](https://archive.org/details/eindeutschermale00mann/page/390/mode/1up) Mannlich's account of the fire is based on reports he received. [Mannlich, p. 461](https://archive.org/details/eindeutschermale00mann/page/461/mode/1up)

### 3.4 Tension beyond combat (threats you escape, not fight)

| Pressure | Feeling | Counterplay |
| --- | --- | --- |
| **The hunt** (spectral hound pack, night eras) | Being stalked | Lie flat, stay in hollow ways and sandstone cover, douse the lantern, cross water, read the horn signals |
| **The fire** (28 July 1793 only) | Racing a collapse | Learn the palace's real room layout; choose what to save and what to leave |
| **Oblivion** (the "stone eating") | Time running out | The longer you stay, the more stones the past loses, as they did to the quarry. The lantern oil shows how long you have left |
| **Aufmerksamkeit** (the court, 1789) | Being a stranger in plain sight | Dress the part, walk calmly, keep the staff away, stay out of the watchers' fans; caught means escorted out, never hurt |

Each pressure has a clear telegraph (a horn, a smell of smoke, stones fading) and a caption for players who can't rely on sound.

The Bleiche coat lead goes around the ends of the drying lines and behind the second rope. The Karlslust patrol now crosses the marked approach to the Rondell and gives the same 12-second opening calm as the winter patrol. In a fixed-step traversal with a 10-second reading stop, the patrol caught the upright, lit player after 20 seconds near (1841, 278). Crouched, unlit players from four positions around the fight reached the Rondell in 62–69 seconds without an alert.

## 4. World, setting & story

### 4.1 Setting

The MVP plays in the real `karlsberg` area (3 × 3 km). v1.0 extends to the `overall` area (6 × 8 km) with Homburg and Kirrberg. Each era is a layer over the same terrain:

| Era | Places | Dark theme (fact) | In |
| --- | --- | --- | --- |
| Today (2025) | Forest over the ruin; the tour route (Wanderparkplatz → Felsenpfad → Karlsbergweiher → Karlsbergquelle) and the palace plateau (the party) | What the forest hides; looking, not digging | MVP |
| 1785–1789 | Palace and court, Karlslust menagerie, building site | Debt, unpaid wages, the 1785 fireworks deaths, a land that is "one single hunting ground" | v1.0 Ch. 1 |
| 9 Feb 1793 | Roads from Rohrbach to the palace, winter forest | The duke's flight by night | v1.0 Ch. 2 |
| 28 Jul 1793 | The burning palace | Plunder and fire; villagers join the looting | **MVP** + Ch. 3 |
| 1796–1840 | The ruin as a quarry; the 1840 Bavarian survey | Stones carted off to Homburg | v1.0 Ch. 4 |
| Later eras | Schlossberghöhlen, Rabenhorst barrow, Schwarzenacker, 1939 empty villages | See §4.3 | Expansions |

### 4.2 Story (fiction)

_Everything in this section is fiction unless it cites a fact from §2.1._

**Premise (D-010, the guided tour).** The player (player-named, any gender) is an ordinary visitor on a guided tour of the Karlsberg on a mid-November afternoon. The guide (placeholder name **Gerold Imhoff**, modelled on a real guide whose consent is pending) leads a group of 15 from the Wanderparkplatz at the forest edge along the Felsenpfad and the Karlsbergweiher to the Karlsbergquelle. The group includes modern doubles of the historical cast; modern Jost has two dogs. On the way the wind picks up and the dogs run barking into the forest (a foreshadowing of the Meute), a roe doe and her fawn are the first wow moment and the sneak tutorial, and Marlene, a forester, lends the visitor her Messstab at the Weiher. Tour design: [Prolog „Die Führung“](../content/bible/01-prolog.md).

Walking remarks pause during flight and map travel. They follow the route again when the player
continues on foot.

Laub gives the gate directions on approach and the Knigge comment after the gate echo. The
Taleingang gives the date once, and the Westblick speaks the Hohenburg fact at discovery.

Pickup and counter notices use the side HUD dock. They start during a long dialogue line after
three game seconds if the dock is clear. A notice still blocked after 20 seconds is dropped.

The quest tracker and world lead retire clues already recorded in the Chronik. An optional
objective tied to an era appears in the tracker when the player is in that era.

The Gräben still have five Gruslinge per trench. They emerge as two, two and one, with four
seconds to recover after each pair. A knockout keeps the unfinished Gräben objective and its
Ehrenhof return. The Brunnen takes over as return anchor as the player approaches it.

Laub's Karlslust flight directions name the current Geisterblick key. On touch they name the
Geisterblick button under „Erkunden“.

After the Zettel fight, Liese hands over the coat anywhere her talk prompt can open. Talking to
her also hands over the coat if she has moved away from her post.

An era crossing completes and returns movement control if its animation stops advancing for four seconds of game time.

The July Festsaal approach follows the vestibule entrance and the Prunktreppe to the upper floor.
Scenery fire keeps interior doors open for that approach. A disconnected indoor route keeps its instruction visible.
The first smoke exposure teaches crouching and fresh air beside the Rauch meter (on touch and on
screens up to 500 px high as a caption line; on touch the meter stands left of the thumb arc). Above two thirds,
the meter tells the player to get out. In a burning room, the first attempt lasts about 15 seconds
standing or 30 crouched (an upright player who follows the marker up the Prunktreppe reaches the
Festsaal at about three quarters). After one smoke knockout in that building, later attempts last 18 or 36
seconds respectively. The player wakes outside the smoke at the Ehrenhof in the present.

**The first shift.** The first time travel is not a keybind. At the **Karlsbergquelle**, a real spring in the ravine below the Orangerie where the Karlsbergbach begins (fact, codex cx.41), the player takes a break while the group walks on. A brass surveyor's compass from the 1840 Bavarian survey lies in the water, and it talks (Laub). Touching the water stops the moment, the brook runs backwards, and the land shifts to 1789, where an invented baroque Brunnenstube stands (fiction, cx.42). The visitor stays there: „Der Hof“ begins at the spring in 1789, outside the palace gate, and introduces combat (D-012; until 2026-11-28 the first visit lasted a moment and the chapter opened the next morning with a second touch). A drop of that water now sits in the Bussole, which is why Q works later at places that remember. The whole time journey happens during that break; the Quelle is the home base and wake spot.

> **History:** in the earlier concept (0.1–0.6) the player was a surveyor hired by the forest office, the compass lay in the drawer of a Feldstation (Bauwagen), and the prologue "Vermessung" taught reading the relief. Releases v0.7–v0.8 kept that opening available through `?classic`. Old bookmarks now open „Die Führung“. Continue moves a save in „Vermessung“ to the start of „Der Hof“ at the Karlsbergquelle with its quest history, gear and earned progress (TASK-007).

**The central mystery: what did the fire not eat?** In 1793 the court painter and building director Mannlich rescued the collections. A legend tells of a hidden trapdoor in the picture gallery (source: [`research/02-sister-projects.md`](../research/02-sister-projects.md), schloss-karlsberg.de). Our fiction: a chronicle of the palace's last years was hidden there, and its pages were scattered when the palace burned and its stones were carted away. Whoever carries its memory is hunted by the duke's hounds, which the fiction says were left behind when he fled and still hunt for a master who never returned.

**February memories.** Dialogue waits while a memory or its card is open. Optional remarks about the current clue have ten game seconds to start and expire at the next memory or clue; one already fully shown ends there instead of waiting under the next card. Directions and plot dialogue still queue.

**Ending.** The player decides what to do with the completed chronicle: **give it to the museum** (truth, with sources), **let it burn** (rest for the hounds), or **keep it** (the land keeps remembering, a hook for expansions). On keyboard, the museum starts focused, arrows or A/D move between choices, and Enter or the interact key opens a confirmation that names the ending. The first half second is guarded against carry-over presses. „Zurück“ is focused in confirmation. No ending is "correct". After each ending comes a credits party on today's palace plateau at dusk with the guide and the tour group (the historical characters as their modern doubles): museum → the guide shows the chronicle, burn → a fire bowl, keep → two dogs at your feet ([the ending design](../content/bible/06-enden.md)). Gameplay barks are dropped during cinematics and from the ending choice through the credits; staged controls such as an era shift only hold them, so a shift's arrival and return remarks still follow. In free roam Laub stays silent after Museum and Verbrennen and remains on duty after Behalten. The party welcomes the visitor within earshot, with a timed fallback. The credits begin after the last welcome caption and hold each spotlight for its own caption. The credits camera stays with the party through the ticker unless the player takes it back. The credits can be skipped, and both free roam and the return to title preserve the completed ending for Continue.

**Chapter structure (v1.0):**

The player sees five numbered chapters since 2026-11-28; the ids in content and code are `tour`, `k1` … `k4`.

1. **Ch. 1 "Die Führung"** (`tour`; today, one November afternoon): the guided tour as tutorial, no combat; Marlene’s loan at the Weiher and the time travel at the Karlsbergquelle, where the chapter ends.
2. **Ch. 2 "Der Hof"** (`k1`; 1789): the court at its height; the unpaid builders, the menagerie, a quiet memorial to the 1785 fireworks victims.
3. **Ch. 3 "Die Flucht"** (`k2`; 9 Feb 1793): the night race of the warner from Rohrbach, with the hunt at your heels. Warn the duke, or let the French come?
4. **Ch. 4 "Der Nachmittag"** (`k3`; 28 Jul 1793): the fire. Save one object and find it again in a museum "today". _The MVP slice is a cut of this chapter._
5. **Ch. 5 "Der Steinbruch"** (`k4`; 1796 → today): follow the wandering stones into Homburg and back to the Hohenburg; the ending.

### 4.3 Expansion hooks

All fiction, each grown from a sourced fact in [`research/01-regional-history.md`](../research/01-regional-history.md) §10:

- **"Verliese des Elends"**: the Schlossberghöhlen, each level sealed by a later era (1708 spoiled stores → 1872 backfill → 1945 shelter → 1950s bunker → 2003 collapse).
- **"Die Stele vom Rabenhorst"**: why grave 6 has no grave goods and lies under the broken stele. The answer stays open.
- **"Der letzte Tag des Vicus"**: Schwarzenacker, AD 275/276, and the twelve-sided bronze object nobody can explain.
- **"Die leeren Dörfer"**: 1939, an evacuated village, a child's suitcase. Quiet, no threat, no extremist symbols.
- **"Die Menagerie bricht aus"**: the escaped jaguar, dromedaries and cassowary after the fire (the comic-dark side quest line, possibly already in Ch. 3/4).

### 4.4 Tone rules

1. **Real victims are never monsters, jump scares or puzzles to win:** the 1785 fireworks dead, the unpaid workers, the 1945 raid victims, the evacuees.
2. **Historical people say and do only what sources support.** Their echoes are labelled fiction. Contested facts appear as contested (for example, the flight date: 9 Feb or 3 Feb 1793; the place of death: Mannheim or Rohrbach).
3. **Gallows humour targets power, vanity and bureaucracy:** the duke's decrees, the clerk who counts debts forever, the cassowary. Never the victims.
4. **Death is implied, heard or found afterwards.** No gore.
5. **The supernatural uses invented symbols.** No real occult or extremist symbols.
6. **"Schauen, nicht graben"** (look, don't dig). No digging or detector gameplay. Unexploded ordnance (UXO) appears only as a warning: don't touch, report it.

## 5. Characters & threats

### 5.1 Characters

| Character | Real or fiction | Era | Role |
| --- | --- | --- | --- |
| The player | Fiction | Today | An ordinary visitor on the guided tour, player-named (the earlier concept made them a surveyor) |
| Gerold Imhoff (placeholder name), the guide | Modelled on a real living guide (consent pending; no real name or personal details) | Today | Leads the guided tour and hosts the party after each ending |
| **Geometer Quirin Laub**, the compass voice | Fiction | 1840 → today | The guide (L2): a dry Bavarian survey official bound into his compass. Gallows humour, footnotes, contempt for dukes who don't pay their surveyors |
| Marlene, district forester | Fiction | Today | A forester (Forstamt) along the tour route; gives optional side quests during the tour and later in the present, sends messages to the phone; warmth, and the present day's practical questions |
| Johann Christian von Mannlich | **Historical** (court painter, building director) | 1789–1793 | Echo guide in the palace; his words come from his memoirs only |
| Karl II. August | **Historical** | 1789–1793 | Never seen directly. Present through decrees, portraits, the hunting horn. Sourced quotes only |
| Nikel Pfeiffer | **Historical** (farmer from Rohrbach who warned the duke) | 9 Feb 1793 | Playable in the Ch. 2 flashback |
| Hanne | Fiction | 1789 | A stonemason's widow waiting for her husband's wages; heart of Ch. 1 |
| The kennel boy | Fiction | 1789–1793 | Knows the hounds' habits and teaches the player how to hide from them |
| The ledger clerk | Fiction | 1793 → today | A ghost who counts the duke's debts forever; comic relief |

### 5.2 Threats

| Threat | Fiction inspired by | Behaviour | Set piece |
| --- | --- | --- | --- |
| **Die Meute** (the pack) | The duke's "regiments of hunting dogs"; the Saarland Wild Hunt legend | Patrols along the OSM path graph in night eras; sight cone + hearing (running, lantern, splashing); the horn signals what it is doing | "Die Parforcejagd" (the hunt to hounds), finale of Ch. 2 |
| **Der Pikeur** (the huntsman) | The ducal par-force hunt | Leads the pack, searches where it lost you, can't cross running water | Ch. 2 and Ch. 4 |
| **Das Feuer** (the fire) | 28 July 1793 | Spreads through the real room graph of the palace catalogue; rooms collapse on a schedule | "Der brennende Festsaal" (the burning ballroom), MVP and Ch. 3 |
| **Steinfraß** (stone eating) | The ruin used as a quarry | The past loses stones while you stay; paths close and the map dissolves | Ch. 4 "Der Steinbruch" |
| **Escaped animals** | The real Karlslust menagerie | A jaguar stalks, a cassowary charges, dromedaries block a bridge. Dangerous but funny | Side quest line |

## 6. Progression, meta & replayability

The campaign has 12 XP levels, three talent branches, a staff upgraded by quests, charms and
consumables. The tour leads to level 3. Tour milestones and later quests grant survey skills.
See [`ACTION-RPG.md`](ACTION-RPG.md) §6–7 for XP and gear.

### 6.1 Survey skills

The tour grants Relief-Blick 3 and Kartograf 1. The campaign unlocks the remaining tiers through quest rewards.

| Skill | Tiers | Opens |
| --- | --- | --- |
| Relief-Blick (relief sight) | Hillshade → local relief → VAT | Hidden paths, cellar entrances, the menagerie ring |
| Kartograf (cartographer) | 1840 map → 1935 map → measuring | Where buildings and roads stood; the wandering stones |
| Baumeister (master builder) | Palace plans → confidence view → room layout | Routes through the burning palace |
| Röntgenblick (x-ray sight) | Point cloud under the canopy | Ground features hidden by trees; hound tracks |
| Spurenleser (tracker) | Horn signals → pack routes | Predicting the hunt |

### 6.2 Collections

- **Codex cards:** one per confirmed fact, with source, confidence label and licence.
- **Relief patterns:** what a mound, pit, ditch, charcoal-kiln platform or cellar looks like in LiDAR.
- **Plan sheets:** the palace's 30 plan sheets, collected as found.
- **The wandering stones:** marked blocks traced across eras.
- **Menagerie animals:** found, not captured.
- **Sammlungen in Pause:** item sets, bestiary, Fläschchen and a Funde section for fictional route finds.

### 6.3 Home base: the Karlsbergquelle

The Karlsbergquelle is the home base in every chapter (tour decision 11), where a held Q normally
returns you and where you heal. Encounters can wake you at a closer checkpoint or return anchor.
The smartphone album is its own collection. Good photos from the present unlock Codex cards.
There is no currency.

The spring offers „Wasser berühren“ when the story calls for it and the player is in reach. During the tour the forecourt works in any facing direction. Later visits require facing the water. Pause provides saving, the feature pages and „Kapitel“ for replaying unlocked chapters.

The present-day Bauwagen is a fictional optional discovery beside the forest track. Its door note adds a Codex card and has no campaign role.

### 6.4 Replayability and fairness

- Three endings, plus readings that change the epilogue.
- Boss retries start at the reached phase. The four main-route encounters top up Kräuterbalsam once
  per boss to four, three, two and four respectively. A knockout restores Balsam spent below the
  count recorded at the start of that attempt.
- Each boss rests after a damaging attack. A diamond, a sound and a caption mark the moment to
  hit its weak point from any side. Dodging its telegraph buys more time. Two reduced hits teach
  the window once. The cue works with reduced motion and the existing touch controls.
- Hidden echoes and a "Chronik complete" percentage.
- **Gentle mode:** slower hunt, no loss of clues, correct entries shown. **Rauhnacht mode** (Twelve Nights, a hard mode): faster hunt, less lantern oil.
- No streaks, daily rewards or FOMO mechanics (L9).

## 7. Art & audio direction

**The real terrain is the star.** Art stylises on top of it and stays readable. Dread comes from fog, light and sound, never from near-black screens (L11).

| Era | Look | Sound |
| --- | --- | --- |
| Today | Mid-November afternoon: golden leaves, slightly dusky light; relief shading and UI overlays as tools | Wind, birds, distant traffic, the tour group's voices |
| 1789 | Warm candlelight and painted skies; copperplate-like textures | Court music, building-site noise, the menagerie |
| 28 Jul 1793 | Desaturated blue night cut by fire orange; smoke | Crackle, collapse, distant shouting; the horn under it all |
| 1796 onward | Grey ash, moss taking over | Picks and carts; then silence |

- **Characters:** 2D portrait cards in an etching style. Ghosts are silhouettes and particles. The hounds are smoke and eyes. No full humanoid models in the MVP.
- **UI:** ruled paper, plan sheets and handwritten annotations. Desktop and touch players reach the quest log, Codex, map and other feature pages from Pause.
- **Audio:** browsers need a click before audio can play. The code still makes that click "light the lantern" on a screen from the earlier concept (legacy, to be replaced by a tour intro, TASK-007). The hunting horn is the main threat telegraph, and the hounds are placed in 3D space.
- **Accessibility:** subtitles; visual indicators for threat sounds; colour-blind-safe era palettes; reduced motion; remappable keys; gentle mode.
- **Asset sourcing:** CC0 assets from the listed sites (D-009, docs/ART-DIRECTION.md §8).

The third-person lens checks indoor walls at the height of each probe, can look over the Prunktreppe balustrade, and keeps an open Festsaal doorway clear below its lintel. The balustrade still blocks the player's movement between flights. Through the Festsaal's double door the lens may stay up to 2.8 m behind the opening, so the camera follows the player through that door; at every other door it stays in the player's room.

## 8. Technical approach

**Decided (D-005):** a separate, self-contained static web app on the same stack as the sister projects. A data-prep script reads their data read-only and writes compact game assets; no sister source code is imported. §8.2 lists what we derive from them.

### 8.1 Stack (matches the sister projects)

| Part | Choice | Note |
| --- | --- | --- |
| Language / build | TypeScript 7.0.2, Vite 8.3.5, pnpm | Same as explorer and castle viewer |
| 3D | three.js 0.187.0 (r187), three-mesh-bvh 0.9.16 | BVH already used for walk collisions in the castle viewer |
| Tests | vitest 5.0.5 | Quest/clue logic is pure TS and unit-tested |
| UI | No framework; plain TS + DOM overlay | Same as explorer; add an i18n layer from day one (DE first, EN later) |
| Hosting | GitHub Pages under Open-Kirrberg | Data from `saar-lidar-data` / `saar-lidar-data-2` (Pages 1 GB cap per repo) via `VITE_DATA_URL` |
| Save | `localStorage` with prefix `kq.*` | Shares the `open-kirrberg.github.io` origin with the explorer, so the prefix is required |

### 8.2 What we reuse

| Module (source project) | Use in the game | Coupling |
| --- | --- | --- |
| `Terrain.ts` quadtree streaming 1–16 m, GPU budget (explorer) | The outdoor world | Constructor `(manifest, baseUrl, DecodePool)`, depends only on `src/data/`, so it is the best extraction candidate |
| `HeightQuery` (explorer) | Ground height, raycasts for clue pickup and player placement | Small, pure |
| `DroneController` + touch controllers (explorer) | "Spirit view" free-flight / overview mode | Map-style gestures + long press |
| `controls.ts` walk mode, eye 1.65 m, step 0.35 m, BVH (castle viewer) | On-foot exploration, palace interiors | Keyboard + mouse only, **no touch walking yet** |
| Palace catalogue: 101 buildings, 114 named rooms in 7 interiors, evidence tags D/I/N/U/HMS | Palace levels, room-based clues, codex confidence labels | Pin to one catalogue version; IDs can change between versions |
| Layers: relief views, `hist_1840`, `hist_1935`, ortho, canopy | Era switching and the "seeing" skills | Read via data contract |
| 44 POIs with source URLs | Clue anchors and codex sources | — |
| 3 point clouds (~4 M points each) | "Bone sight" skill (see ground under the canopy) | Heavy; desktop first |

Integration path the sister projects recommend: **the data contract (`docs/data-contract.md`, additive changes only) and URL handover** (`?src=…&E&N&h&heading&pitch&mode=fliegen|gehen&back=`), not shared code. The game cannot rely on URL handover for gameplay, because a handover loses game state. So the game loads the palace assets itself.

### 8.3 What the game must build (gaps)

- Game state and event bus: quest/clue triggers ("entered room X", "within 30 m of E/N", "layer Y active", "era Z"), inventory, codex, save.
- Outdoor walking: no navmesh exists. Use terrain height + OSM ways (4,803) as a path graph for the threat AI.
- Touch walking: new, needed for mobile.
- **Burned/ruined palace variant** (1793 night and after): does not exist. Built procedurally from the light model (91 buildings, per-vertex confidence) using charring, collapse and fire shaders.
- NPCs, dialogue, audio engine, threat AI, era post-processing.
- 1789 terrain covers only 2.15 × 2.65 km around the palace; other eras use the 2025 terrain + historic map layers.

### 8.4 Performance budget

The castle viewer runs at 4.36 M triangles and a 445 MB JS heap, and neither app has been tested on a real phone. The game therefore targets **desktop first** (M0–M3). Mobile gets its own milestone with an LOD/streaming pass (see §10). Starting data area: the `karlsberg` 3 × 3 km area (305 MB), not the full `overall` 6 × 8 km (1.4 GB).

### 8.5 Requests to sister projects (do not edit them from here)

| # | Request | To |
| --- | --- | --- |
| R-1 | Extract `Terrain`, `HeightQuery`, `DecodePool` into an importable package (or confirm a stable import path) | saar-lidar-explorer |
| R-2 | Emit room enter/leave events, or publish room volumes in the catalogue | schloss-karlsberg |
| R-3 | Touch walk controls (shared need) | schloss-karlsberg |
| R-4 | Fix the data-contract note that says the palace dataset is local-only (RELEASING.md publishes it) | saar-lidar-explorer |

## 9. Scope: MVP / vertical slice

> **History (0.1 plan).** D-006 replaced the slice-first plan with a full campaign; this section and §10 describe the original surveyor-era plan and stay for the record.

**"Die Nacht vom Karlsberg":** one case, two eras (today and 28 July 1793), in the 3 × 3 km `karlsberg` area. Target play time: 30–45 minutes.

| In | Out (later or never) |
| --- | --- |
| Prologue: relief tutorial, find the palace footprint, first shift | Chapters 1, 2 and 4 |
| One Chronik case with 8 entries (6 facts, 2 readings) | Other eras and expansion areas |
| The hunt in one night echo of the forest; hide, lie flat, lantern | Mobile and touch controls |
| Fire set piece in 3–4 real rooms (Festsaal, gallery, one wing) | Voice acting (text only; Q-6) |
| Skills: Relief-Blick (3 tiers), Kartograf (1840 map) | English UI (i18n ready, German only) |
| 15 codex cards with sources, 5 relief-pattern cards | Full ruined-palace variant (only the slice area) |
| Compass voice (text), Marlene (text) | Endings 2 and 3 (the slice ends on a cliffhanger) |
| Field station hub, autosave, gentle mode | Multiplayer, accounts, real-world mode (non-goals) |
| Desktop Chrome, Firefox, Safari; German UI; licence and attribution screen | |

**Exit criteria for the slice:**

- [ ] 5 external playtesters aged 16+ finish in 30–45 minutes; at least 4 of 5 want to play the next chapter.
- [ ] No tester is stuck for more than 5 minutes without a hint.
- [ ] The content validator passes: every fact has a source and a confidence label.
- [ ] First input possible within 10 s, under 20 MiB before the first input, and at least 45 fps on a 2020 laptop with integrated graphics.
- [ ] A historian has reviewed the slice's scripts (Q-8).

## 10. Milestones

Estimate for one developer with AI help at **about 20 hours a week (assumption, Q-4)**, starting 2026-11-09. The dates move when Q-4 is answered; the order and the exit criteria don't.

```mermaid
gantt
    title Karlsberg Quest milestones (estimate, ~20 h/week)
    dateFormat YYYY-MM-DD
    axisFormat %b %y
    section Vertical slice
    M0 Foundations           :m0, 2026-11-09, 2w
    M1 Paper prototype       :m1, 2026-11-09, 2w
    M2 Core loop greybox     :m2, after m0, 3w
    M3 The hunt              :m3, after m2, 3w
    M4 Slice content         :m4, after m3, 4w
    M5 Slice polish + release:m5, after m4, 2w
    Slice public             :milestone, after m5, 0d
    section v1.0
    M6 Ch. 1 "Der Hof" + mobile      :m6, after m5, 6w
    M7 Ch. 2 "Die Flucht"            :m7, after m6, 5w
    M8 Ch. 3 + Ch. 4 + endings       :m8, after m7, 5w
    M9 1.0 release                   :m9, after m8, 3w
```

| M | Name | Content | Done when |
| --- | --- | --- | --- |
| M0 | Foundations | Repo, Vite + TS + three r187; terrain import spike (R-1); walk on the `karlsberg` terrain; save (`kq.*`); i18n skeleton; content schema (YAML) with a validator that requires sources; clue-structure checker stub | You can walk the real Karlsberg in the browser, and the validator fails on a fact without a source |
| M1 | Paper prototype | The slice case as cards and a printed relief map; deduction rules; hint ladder | 3 testers solve the case on paper; confusing entries are rewritten |
| M2 | Core loop greybox | Field station, Relief-Blick, era shift (post-processing + palace light model), clue pickup, Chronik board with batch-of-3 confirmation | The full loop runs in greybox: start → shift → clue → one confirmed batch |
| M3 | The hunt | Pack AI on the OSM path graph, sight and hearing, hide / lie flat / lantern, caught → return, gentle mode, horn telegraph and captions | 5 testers rate the hunt as tense, not unfair; no one is stuck for more than 5 minutes |
| M4 | Slice content | The full 8-entry case; fire set piece in 3–4 rooms; burned variant of the slice area; 15 codex cards; compass and Marlene texts; art and audio pass | All slice content is in; the clue checker proves the case solvable |
| M5 | Slice polish and release | Performance budget, accessibility pass, historian review, licence and attribution screen, GitHub Pages deployment | The §9 exit criteria are met and the public URL works |
| M6 | Chapter 1 "Der Hof" + mobile | The 1789 court, Hanne's wages, the menagerie; touch walking (R-3); mobile LOD pass | Ch. 1 is playable on desktop and on one mid-range phone |
| M7 | Chapter 2 "Die Flucht" | The winter night race, Nikel Pfeiffer, the Parforcejagd set piece | Ch. 2 is playable; the hunt is tuned for a long chase |
| M8 | Chapter 3 + Chapter 4 + endings | The slice grown into Ch. 3; wandering stones, Steinfraß, three endings | Full campaign of 5–7 hours playable end to end |
| M9 | 1.0 release | ~~English localisation~~ (moved to 1.1, D-013, [TASK-247](../.mc/tasks/todo/TASK-247-english-localisation-1-1.md)), rating self-check (IARC / USK; draft in [`release/rating.md`](release/rating.md)), full playtest, press kit ([`press/README.md`](press/README.md)) | 1.0 is public (German only); no open blocker bugs |
| M-RPG | Action-RPG rework (D-008) | Quest givers and quest chains for all chapters, real-time combat against spectral enemies, XP / levels / talents / loot, the Journal replacing the Chronik board | **Done 2026-11-16 (v0.3.1):** all chapters play as quest chains from new game to credits in the campaign e2e; no quiz remains. Open: §14 of `docs/ACTION-RPG.md` |

**Cut order if time runs short** (cut first at the top): voice acting → English localisation (cut on 2026-12-15, D-013) → Röntgenblick skill → menagerie side quests → Ch. 4 shrinks to the epilogue → mobile moves after 1.0.

## 11. Risks & open questions

### 11.1 Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Scope creep (four chapters, many eras, a real 3D world) | High | High | Slice first (§9); cut order (§10); expansions stay out of v1.0 |
| Deduction too hard or too guessable | Medium | High | Paper prototype (M1); batch-of-3; clue-structure checker; hint ladder; gentle mode |
| Sister engines can't be imported cleanly | Medium | Medium | M0 spike; request R-1; fallback: pin a git submodule at a tagged commit and import from it read-only |
| Browser performance (the palace interiors alone are 4.36 M triangles) | High | Medium | Light model + slice area only; budget in M5; mobile later |
| Dark tone becomes tiring or tasteless | Medium | High | Tone rules (§4.4), warm hub, humour aimed at power, historian review, playtests with 16+ |
| Fact errors or contested facts presented as certain | Medium | Medium | Validator with mandatory sources; contested facts labelled; fact-check list in `research/01-regional-history.md` §8 |
| Image and plan-scan licences | Medium | Medium | Licence field in the content schema; attribution screen; the castle project already flags local-only material |
| German youth-protection rules for an online 16+ game | Low | Medium | Check JMStV duties for a free browser game before M5 (Q-2) |
| Hosting size (Pages 1 GB per repo) | Low | Medium | Reuse the existing data repos; the game ships only its own small assets |

### 11.2 Open questions

- **Q-1 Name:** "Karlsberg Quest", "Die Asche vom Karlsberg", "Hundskarl", or "Saarpfalz-Chroniken"? **Lean:** keep "Karlsberg Quest" as the working title and decide at M4.
- **Q-2 Rating:** 16+ (D-001) gives room for real dread but loses schools and families, which IDEA.md wanted. A 12+ version would reach them. **Lean:** design for 16+, keep gentle mode, and recheck before M5 what a free browser game needs under German youth-protection law. Draft answers for the IARC questionnaire and the USK self-check: [`release/rating.md`](release/rating.md) (2026-12-15).
- ~~**Q-3 Engine path**~~ → answered by D-005.
- **Q-4 Capacity:** how many hours a week go into this? The milestone dates assume about 20.
- **Q-5 Art:** own work, open-licence assets, or AI-generated with a licence check? **Lean:** AI-assisted concepts, final portraits by hand or with a clear licence trail.
- ~~**Q-6 Voice**~~ → the compass and other speakers use locally generated dialogue clips. The
  procedural audio policy in D-007 and D-009 still applies to sound effects and ambience.
- ~~**Q-7 Languages**~~ → **decided 2026-12-15 (D-013): 1.0 is German-only; English follows in 1.1** ([TASK-247](../.mc/tasks/todo/TASK-247-english-localisation-1-1.md)). The i18n layer (`src/i18n/`) is ready; the story, quest and codex text is not translated. Reasons: the cut order puts English right after voice acting; all voice acting is German and was only just finished; a rushed translation of all story, quest and codex text in the last two weeks is a quality risk; the setting and first audience are regional.
- **Q-8 Review partner:** who checks history before release: the Historisches Museum, the city of Homburg, or the Landesdenkmalamt? **Lean:** ask at M4.
- **Q-9 Learning goals:** keep IDEA.md's goals (explain LiDAR, "look, don't dig") as secondary goals? **Lean:** yes (written for the earlier surveyor concept; recheck for the tour).
- **Q-10 Mannlich quotes:** most echo quotes come from the 1910 German edition of Mannlich's memoirs, translated by Eugen Stollreither (d. 31 Mar 1956, [Deutsche Biographie](https://www.deutsche-biographie.de/sfz127799.html)). The translation is protected until 31 Dec 2026 and public domain from 1 Jan 2027. **Lean:** keep the quotes short (quotation right) and publish after 1 Jan 2027, or shorten `echo.k2.warnung`, `echo.k3.koenig` and `echo.k3.galerie` before any earlier release.

## 12. Decision log

### Decided 2026-11-30

- **Cinematic on Continue.** Checkpoint the interrupted shot using its existing ID and complete it as skipped on Continue. Persist its end events, rewards and quest progress together after all completion handlers run.
- **Defeated caster.** Cancel the lob and landing ring together so standing still after the defeat is safe.
- **Court escort and cinematic.** Pause the court escort until the current shot gives back the view. If the player returns to the title mid-escort, Continue puts them outside with control restored.
- **Tutorial strings.** Remove the retired controls and puzzle instructions. The pause menu and touch help explain the current controls.
- **Room across intact eras.** Keep the same occupied room without replaying entry. The player still sees the same room and receives a cue on the next physical entry.
- **Codex filter.** Close a detail outside the new filter. Opening an unread card keeps its detail visible while the card is marked read.
- **Touch look.** Apply only the drag's actual movement. Reduced motion also holds the player's chosen pitch while walking.
- **Survival on reload.** Keep every completed second. The partial second remains local to the attempt, preserving the existing whole-second counts.
- **WebGL context loss.** Pause gameplay, threat clocks and presentation while the graphics recover. If recovery takes more than five seconds, show a reload message until the view returns. Recovery clears held controls and resets the frame clock. Hidden-tab, portrait and menu pauses stay independent.
- **Post-processing switch.** Keep the HDR composite for tone mapping and core era effects. Disable optional bloom, ambient occlusion and extra grading.
- **Held autosave.** Write a pending scene checkpoint when the final hold ends, even inside the ordinary throttle. For partial combat progress batched within a single step, keep the ordinary throttle.
- **Chronik echo on Continue.** Retire unfinished staging and audio on return to title. An unfinished echo starts at the first line when listened to again.
- **Oversized dialogue sequence.** Keep all continuations of a playing sequence and discard unstarted competitors so an explanation remains intact.
- **Era-bound recorded warning.** Stop the recording and subtitle together when its era is left, so instructions for the old danger do not play in the new era.
- **Reduced-motion murmur.** Show the full line at once with a still portrait and keep the ordinary syllable rhythm. Long subtitles scroll inside their card on short screens.
- **Survey views on load.** Start with plain terrain and keep the slot's unlocked skills. Scan and map selections stay transient to avoid an unexpected obscured view and new save fields.
- **Wegstein with full health.** Refill a partly empty lantern and spend the usual cooldown. A traveller with both resources full leaves the charge available. Continue keeps the refill and its cooldown together.

| # | Date | Decision | Why | Replaces |
| --- | --- | --- | --- | --- |
| D-013 | 2026-12-15 | **1.0 is German-only; English localisation moves to 1.1.** M9 keeps the rating self-check, the full playtest and the press kit. The i18n layer stays; no English strings ship in 1.0. | The cut order puts English right after voice acting; the voice acting is German and was only just finished; a hurried translation of all story, quest and codex text in the last two weeks risks quality; the setting and first audience are regional. Owner delegated the decision to the agents. | Q-7 lean ("English at 1.0") |
| D-012 | 2026-11-28 | **Travel in time once and stay.** The first touch of the Karlsbergquelle is the journey: no look at 1789 that fades back to the present, no second touch. The tour (the tutorials) ends at the jump and „Der Hof“ begins in 1789 at the spring, outside the palace. The day at the court has no oil timer, so the first return to the present is the story's own. The Q loop, the Quelle as home and wake spot and the chapter openers of the later chapters stay as they are; removing the present from a whole chapter or from the game would be a new design (notes in TASK-089). | Owner: "it does not make sense that we travel in time, then just 'look' and travel back. i just want to travel once and stay there." Scope set by the coordinator while the owner's answer is pending. | The glimpse at the end of the tour and the dawn opening of „Der Hof“ (round 11, idea 1) |
| D-011 | 2026-11-25 | **Bauwagen as a hidden easter egg.** Restore the old spot beside the track for optional exploration in the present. Keep it off the tour, maps, objectives, Bussole guidance and main story. | Owner decision for TASK-007 | The proposed move of hub functions to the trailer |
| D-010 | 2026-11-20 | **Guided-tour opening and party endings.** The prologue is a guided tour of the Karlsberg (a tutorial, no combat) with a real-person guide (placeholder name in the repo); the player is an ordinary visitor; the first time travel happens at the Karlsbergquelle during a break, which becomes the home base; the three endings stay and each closes with a party on today's palace plateau. No surveyor, Feldstation or Bauwagen. The tour is the default start since v0.7.0. Decisions: [`design/tour/README.md`](design/tour/README.md) | Owner redesign of the opening | The surveyor prologue "Vermessung", the field station hub (§6.3) |
| D-009 | 2026-11-19 | **Stylized modern game look with free CC0 assets.** Rich colour, soft warm light, bloom, painterly textures, lush vegetation (not photoreal); CC0 1.0 assets from Poly Haven, ambientCG, Kenney, Quaternius and Poly Pizza (CC0 filter) are allowed, each recorded in `public/assets/LICENSES.json` and shown in-game; never assets from or imitating commercial games. Spec: `docs/ART-DIRECTION.md` | Owner, after playing on a real GPU (2026-11-19): "the whole game looks like a 1990 game … objects, world, everything looks ugly and buggy"; chose the stylized look and allowed free CC0 assets | D-007 (procedural only) for art; audio stays procedural |
| D-008 | 2026-11-15 | **Action RPG.** Quests from givers (kill / collect / reach / talk / calm / escort / survive objectives), real-time first-person combat against invented spectral enemies with one boss per chapter, XP, levels 1–12, talents, a quest-upgraded weapon, charms and consumable loot; the Chronik board (blanks, nouns, batches of three) leaves the critical path for a journal; history is taught by the giver at turn-in, codex cards, echoes and collectibles; the old readings become stances asked at turn-in. Never: real people, menagerie animals or victims as enemies, gore, quizzes. The hunt, the fire, memorials and the finale stay non-combat. Spec: `docs/ACTION-RPG.md` | Owner request (2026-11-15): "not that much quiz … more like people give you a quest and you need to go and collect some things or kill some things — like in WoW or Witcher … a fun, action learn role play game" | D-003, §6.1 "no XP", §3.3 as the core loop |
| D-007 | 2026-11-02 | **(Art part superseded by D-009, 2026-11-19)** Art and audio are procedural in v1.0: real terrain, shaders, particles, Web Audio synthesis; no third-party art packs | No licence risk, small payload, no asset pipeline needed; partly answers Q-5 | — |
| D-006 | 2026-11-02 | Build the complete campaign (prologue, Ch. 1–4, three endings) in one compressed production pass, about 2–3 h of play, instead of slice-first over M0–M9 | Owner request: "build the complete game … loop until it's finished and playable" | §10 schedule (order kept, dates dropped) |
| D-005 | 2026-11-02 | The game is a self-contained static Vite app. `scripts/prepare-data` reads sister data **read-only** and writes compact assets into `public/data/`; no sister source code is imported | Sister projects are under active development by other agents; importing their modules would couple us to moving code. R-1 becomes optional | Q-3, §8.2 "reuse by import" |
| D-004 | 2026-11-02 | The living document is `PRD.md` in this repo (since 2026-11-23 at `docs/PRD.md`); no external doc | Agents and humans work from the same file, versioned with the code | — |
| D-003 | 2026-11-02 | **(Superseded by D-008, 2026-11-15)** No combat; tension comes from stealth, chases, time pressure and a corrupting threat | Keeps focus on exploration and deduction; no fights against historical people | IDEA.md (no rule) |
| D-002 | 2026-11-02 | Core genre: mystery-exploration RPG (clues, deduction, eras), keeping quests, skills and codex | Deduction makes learning real facts feel like play | IDEA.md §4 (MMORPG-style quest focus) |
| D-001 | 2026-11-02 | Audience: adults 16+, grim tone | Owner wants a darker game; drops the school/family audience as primary target | IDEA.md §9 Q1 (families, schools) |

### Round 20 guided tour

The guided tour uses current keyboard bindings and stick instructions for walking
and sprinting. Completed movement and camera actions stop prompting the visitor.

At the Steinplatz turn-in, the quest notice comes before Laub’s Brunnen handoff.
Historical context stays available in the quest journal.

Patrols growl and investigate in place for three game seconds before they can
chase. Breaking contact in that window sheds suspicion quickly: crouching,
putting out the lantern, or freezing. During the warning a patrol overlooks a still,
crouched player with the lantern out at any range (a still, upright one beyond four
metres), and for six seconds after it calms down any still player with the lantern
out. A crouched or prone player who calmed a growl and stays on that spot (within
1.5 m, still, dark) is then left alone: no hound growls at them again, and a sentry
whose beat would bring it within four metres turns back at that distance. A sentry
that meets a still, low, dark player it has not growled at stops four metres short
and growls instead of finding them. The chip adds „ducken“ („Knurren · ducken · 3“)
when stillness no longer answers: a growling hound sees an upright player within four
metres, or growls again at an upright player who stood still through the last growl.
A lit lantern remains visible. Scripted chase set pieces keep their authored timings.

Round 21 review: a growl is answered by stopping, crouching or putting out a lit lantern. A
player who walks on upright when the three seconds run out is chased, even out of earshot.
The eye drains over the six seconds of settling; moving in the open before it has closed
draws a chase without a second warning, so stopping answers a growl but stop-and-go does not
cross a patrol. All four sneak patrols (Karlslust, February, the July garden and the Zwinger)
use authored sentry beats.

The patrol alert meter (`src/systems/hunt/alertMeter.ts`) makes this readable: an eye that
opens and closes, a bar and a word, shown while a patrol sniffs, has noticed the player or is
settling. A growl reads „Knurren · 3 … 1“ with the bar running out with the warning window;
after a calm answer, „Warten“ with the eye closing and the bar draining over the settle, then
„Weiter“ with the eye shut (lashes) for 3 s before the chip goes. „Wittert“ is a notice
without a warning, „Sucht“ and „Hetzt!“ the search and the chase (hatched bar). The first growl
of a session shows, once, „[Knurren] Stehen bleiben oder ducken (C). Dann warten, bis das Auge
zu ist.“ with the keys in use; with the lantern lit it reads „[Knurren] Laterne
löschen (L), dann stehen bleiben oder ducken (C). Warten, bis das Auge zu ist.“, because a still
or crouching figure beside a lit lantern is still seen. On touch the buttons are named once
(„Laterne antippen, dann stehen bleiben oder Ducken antippen“), not „ducken (Ducken)“. It shows also with captions off, takes the
place of that growl's „[Knurren]“ caption, is not counted as a sound caption (later sounds do not
push it out early) and waits while a boss reveal or staged climax holds the screen. On short
keyboard screens a key prompt and the chip stack: the chip above the prompt, captions and the
radio line above the chip. The chip has no pulse with reduced motion or reduced
flash, and states never rest on colour alone.

The Karlslust, February, July garden and Zwinger patrols each have one nose. On the sneak
route it walks a short side beat and lifts its head before it sniffs. „Schnüffelt · still“,
a nose icon and the directional „[Schnüffeln]“ caption mark the window. The hound announces
it at least 1.25 game seconds early (2.5 seconds and a stillness hint on the first sniff of
the session). The active sniff lasts 2.5 seconds, then the pack waits at least 7 seconds
plus a seeded delay before another. Gentle mode uses a 1.5-second sniff and a minimum
14-second gap. Karlslust and February sniff once per crossing. The July patrols can sniff twice.

A crouched, dark player who keeps moving (faster than 0.2 m/s for 0.8 s of the sniff) within
14 m draws the same three-second growl as before; a stop about 0.6 s late is forgiven. House
and interior walls block the nose, fences do not, and a prone player can keep crawling. A
nose's growl is answered only by keeping still, lying down or leaving its 14 m: crouching was
never hidden from it. Walking on through it brings the chase, with the hunt's usual catch and
retry. Staff swings within 20 m of a hound draw one growl per fight; its
window starts once the fight has been quiet for 4 s. The required Zwinger Streuner encounter
has a quiet area around its authored ground. Paired runs over 15 seeds per patrol: stopping on
the announcement 0 catches and 0 growls; walking through the sniff and the growl caught in
15, 1, 11 and 15 of 15 (Karlslust, February, July garden, Zwinger; February's sniff comes just
before the safe hedge); stopping at the growl or 0.6 s into the sniff 0 catches. The attentive
routes took about 7–8% longer. The upright and lit routes kept their prior outcomes.

Retrying the Karlslust from the Tschifflik terrace leads back to the
Schwanenweiher before restarting the same patrol and route to the Rondell; the
marker and the quest tracker both name the Schwanenweiher until the pack is armed.

Ground routes toward a moving kill target keep their search while it stays near
the planned destination. The navigator updates its aim when the target moves
farther or comes into direct reach, within the existing route budget.

The first fifteen minutes were reworked after the round-twenty playtest (tour 6/10):
no fast travel during the tour; a look at station 1 that shows the palace's outline for
a moment (FIKTION); a group photo at the car park as the first, easy picture; shorter
holds and shorter tails on spoken lines; a doe that looks up once on a sneak approach;
the water offered after three lines at the trough; an arrival shot of the palace in 1789;
a guided first fight against three Nebellinge that cannot be lost, about half a minute
after the arrival; and a hand-over that shows one thing at a time (the tour's completion
with its levels, the new skills, then Laub's first task alone). Touch players get each
button when the tour teaches it. The prompts that teach attack and dodge stay on screen
during that fight (other prompts hide while fighting). Details: `docs/design/tour/README.md`, "The first
fifteen minutes, round twenty".

Round twenty-one turned that fight into a short lesson: strike, then one clearly
telegraphed lunge to roll out of (the game notices the roll), then free fighting, with a
do-nothing player carried on well before 90 s; training enemies drop no loot. The station-1
look now shows the palace's own silhouette from its footprint data (FIKTION), the group faces
the visitor for the photo and three stars need it seen from the front, the deer stop moves on
soon after a flight, and at 842 × 596 the photo result card no longer sits under the dialogue
card or the touch controls. Details: `docs/design/tour/README.md`, "The first fifteen minutes,
round twenty-one".

On short touch screens the resting stick hint yields to captions. The gate
choice names the current Laterne control, including when input changes while the
card is open. Laub dates the scene once the visitor reaches 1796 at the
Taleingang. The VAT objective follows all three Gräben groups in the present.

After a February parforce catch, Q takes the player from the Ehrenhof to the Orangerie parterre
with the hunt re-armed. Optional
encounters yield the active parforce corridor and can be completed when the hunt ends.

The tracker and lead marker use the same active step and omit controls the player has
already used. Unmarked bonus objectives stay in the quest log. They no longer look
like the next required action in the tracker.

February fills the lantern without lighting it. At the patrol the player stops and gets
dark and low before the tracker points around the sentries to the hedge. July's firelight
brief tells the player to leave the lantern off.

The carriage choice stays quiet of idle remarks. Quest turn-in cards name the receiver,
and travelling to an announced point counts as a quiet first visit. The Hohenburg clue
asks for an examination. The February debug jump starts at level V without an award card
and includes two balms and three chestnuts.

### Round 26b

The marked Festsaal escape descends the south servants’ stair into the south
wing and through its Durchfahrt. On the way up the Prunktreppe, the Rauch
gauge teaches Ducken and gives an upright visitor at least twenty seconds
from an empty gauge. Chapter returns and the last horn note retain a written
instruction until the next beat takes over.

### July palace fire and retries

During the climb, choice and escape, the marked routes keep their doors and
stairs walkable. The fire still spreads on its original clock, and rooms off
those routes can collapse on schedule. Once the escape ends, any overdue
collapses on the routes can happen. The Festsaal remains a shelter while the
choice is open. Once the visitor is outside, the overdue collapses on the
routes follow one by one behind them.

During the escape, a visitor who stays still indoors for about a minute is
caught by smoke, even while crouched. The minute runs on game time only: not
in the Pause menu, a card, a document or a conversation, and not during a
fight. In the last eight seconds the Rauch gauge rises and shows „Rauch: Raus
an die Luft!“, also as a caption. If a collapse cuts off a detour, the fire catch returns the visitor
to the Ehrenhof. After the choice, Q starts a fresh fire at the foot of the
south servants’ stair and keeps the choice. Continue restores the saved fire clock and applies
the same route protection to the saved story beat.
