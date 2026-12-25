# Changelog

## 4.3.0

> Discover is now a game library, like on a console, and it works with your controller

- **Discover as a game library:** your games stand in a line as big cases on a shiny floor, the one you picked in front.
  Left and right (or the mouse wheel) move along the line, up and down change the row: your games, popular games, hidden
  gems, live matches, friends, rivals, events, and every genre and system. The picked game shows who's online, your rank
  and record, and buttons to open it, find a match or watch.
- **Search, favorites, genres and systems use it too.** The Line and Grid buttons at the top switch between the cases
  and the cards. Press a letter to jump to the next game that starts with it.
- **Controllers and arcade sticks:** move with the stick or d-pad, A opens or joins, B goes back, LB and RB skip ten.
  Only in Discover, only while Fightcade is in front, and never during a match.
- **Ready before you see it:** the first time you open Discover, a short loading screen fetches every row and its pictures,
  so moving along the cases is smooth right away. Lists fetch their next games well ahead of you.
- **All games and genres always load:** when Fightcade's answer gets lost, Discover asks again by itself. If it still
  doesn't come you get a Try again button, not an empty page.
- **Fixed: the win screen of another channel.** If you looked at a different channel while playing, the VS and result
  screens could show that channel's game and ranks, and an old "You won" line there could even count as your result. A set
  now sticks to the channel it's played in, on the screens and in your history.
- **Country filter you can click:** Settings → Challenge filters has a country picker with flags and search instead of
  typing codes. Block the countries you pick, allow only those, or keep it to your own region.
- **Longer rows:** Popular games and Hidden gems hold up to 30 games instead of Fightcade's four.
- **Soft menu sounds and the game's art behind the page** (your own background stays if you have one). Both can be
  switched off in Settings → Search tab, and Look there brings the cards back. The 3.0 and Classic layouts keep the cards.
- **Also new if you're coming from 4.1:** everything in 4.2.0, which wasn't released on its own. Voice chat works again (both
  players need this version), and there are lobby tournaments, polls, saved replays and automatic daily backups.

## 4.2.0

> Voice chat works again, plus lobby tournaments, polls, saved replays and automatic backups

- **Voice chat fixed:** your mic closed right after a call started and never opened again, so nobody heard you, with
  opponents, in lobbies and in DM calls. Both players need 4.2 for a two-way talk. It also keeps working while
  Fightcade is minimized or behind the game, and a call that drops comes back by itself.
- **More for voice:** switch your mic or headset during a call, listen in without a mic, and right-click someone in a
  call to change their volume. Not now counts for the whole set, and the mic always turns off when you leave.
- **Lobby tournaments:** the owner or a moderator starts one in a private lobby, members join, and Fightcord draws the
  bracket: 3 to 16 players, single elimination, seeded by lobby rating or shuffled. Winners move up by themselves
  when their set in the lobby's game reaches the first-to. Your next match is on the lobby's Home with a Challenge
  button. Moderators can set or undo a result, give a walkover, or cancel.
- **Polls:** ask a question with 2 to 6 answers in a lobby or group DM. One vote each, and you can change it.
- **Saved replays:** save a set from the game hub, a match result or Your stats, with a note if you like. They're all
  in the game hub under Replays → Saved, for one game or all of them.
- **Automatic backups:** once a day, never during a match, Fightcord backs up your settings and your match, rank and
  feed history on your PC and keeps the last 7. Settings → Backup & restore lists them, each with a Restore button.
  The manual backup now includes your history too. Pictures, sounds and music aren't in either.
- **Safer match history:** if Fightcade closes while your history is being saved, the file no longer gets damaged. A
  file that can't be read is set aside instead of overwritten.
- **Keyboard:** Fightcord's buttons, tabs, left bar and settings can be reached with Tab and used with Enter or Space.
- **Tidier DMs and lobbies:** one header instead of two, so there's more room for the chat, and only the DM or lobby
  you're in is marked in the left bar.
- **Easier to read and click:** small headings use a clearer font, small buttons have bigger click areas, and
  pop-ups stay clear of the message box.
- **Fixed:** a very busy lobby could drop its own name, members or keys from the copy on your PC; Active now in DMs
  missed friends in a match elsewhere; lobby rows got squashed in short windows; chart dots in Your stats were oval;
  and some text, numbers and dates stayed in English in Spanish and Portuguese.
- **Less writing to disk:** the game hub's file was saved every 30 seconds even when little had changed.

## 4.1.1

> Updates keep working after Fightcord's GitHub address changed

- **New GitHub address:** Fightcord now lives at github.com/XavierJoe03/fightcord. Same project, same person, new
  account name.
- **Updates no longer depend on that name:** Fightcord finds its updates by the project's permanent number on
  GitHub, so another name change can't break them.

## 4.1.0

> A picture for each game, and your own sounds for messages, challenges and more

- **A picture for each game:** Settings → Appearance → Background now has a row for the game you're in. Pick a
  picture or GIF there and that game's channel shows it instead of your main picture; everywhere else keeps the
  main one. Use main picture (or Remove) takes it away again. Going from game to game swaps the picture at once.
- **Your own sounds:** Settings → Music → Your own sounds lets you pick a WAV, MP3 or OGG clip (up to 2 MB) for
  direct messages, mentions, challenges, voice calls, friends and lobby events, with a play button to try it.
  Use built-in puts the old sound back. A clip plays for up to 8 seconds.
- The match screens' sounds (VS, win, lose, draw and goals) can be picked there too, so you no longer have to copy
  files into the folder yourself. Your clips stay when you uninstall or update.

## 4.0.3

> Put your own picture or GIF behind the whole Fightcade window

- **Your own background:** Settings → Appearance → Background puts a picture (PNG, JPG, WebP up to 10 MB) or a GIF
  (up to 20 MB) behind the whole window: the rail, the member list, the chat and the match panel, and also Discover, your DMs
  and private lobbies. The panels turn see-through in your theme's colours, so the picture shows while names, messages and numbers stay on their plates.
  Pop-ups, menus, profile cards, the message box and full pages like Your stats stay solid.
- **Text stays readable on any picture:** Keep text readable (on by default) looks at the picture's brightest parts
  and darkens it just enough for messages to read clearly; Darken can go darker, never lighter than that. Blur,
  Size (fill the window or show it whole) and Position are there too.
- **GIFs hold still while you play:** a GIF stops on its first frame while Fightcade is behind another window, like
  the emulator in a match, and moves again when you come back.
- The chat background picture from the theme editor moved here and now covers the whole window. If you had one set,
  it carries over. The animated background is off while you have a picture.

## 4.0.2

> Fightcord now runs on Linux too (beta), and setup can get Fightcade for you

- **Linux (beta):** a `fightcord-4.0.2-linux.tar.gz` download with `install.sh` for the official Fightcade
  Linux tarball: it finds Fightcade, backs up what was there, installs, updates and uninstalls like the
  Windows setup. Fightcord spots a running emulator and shows your Discord status on Linux too. 3rd Strike
  goals and the names in the game picture still need Windows, and Settings says so. The Flatpak can't take
  mods yet. Contributed by @lordra9-svg, thank you! See docs/LINUX.md.
- **No Fightcade yet? Get Fightcade:** when the setup can't find Fightcade, its main button becomes Get Fightcade.
  It downloads Fightcade's own setup from fightcade.com (with a progress bar and Cancel), opens it, and finds
  Fightcade by itself when that setup closes, so Install is one click away. Already have Fightcade somewhere else?
  Browse still works.
- The setup also finds Fightcade where Windows says it was installed (Apps & features), and in Program Files.
- **Uninstall keeps all your settings:** it now saves every Fightcord settings file to `fightcord-backup`, not just
  the older ones, so your Fightcord ID, friends and DMs, lobbies, trials and the other newer settings are no
  longer lost when you uninstall.

## 4.0.1

> New versions of Fightcord now show up in your chat

- **New versions in your chat:** when a new Fightcord is out, installed, or waiting for a restart, a line in the chat
  of the channel you're looking at says so, with what's new in one line, a What's new button and, when it's waiting,
  Restart Fightcade. Only you see it, once per version, and never during a match. Settings → Updates → Tell me in
  the chat turns it off.

## 4.0.0

- **A new layout: a match panel beside the chat.** Every game channel now has a panel on the right with what you
  came for: you (your rank in big, your ELO, and tonight's sets as a bar that fills in gold with each win), Find a
  match as one big button (with the queue timer and Cancel while matchmaking searches), three good opponents who are
  free right now, your goals, the live matches in the channel with Watch, and a scout card. The scout card shows
  your last opponent, switches to whoever challenges you, and to anyone you rest the mouse on in the member list.
  In a window narrower than 1280 px the panel folds to a strip of icons and opens over the chat; its arrow folds it
  by hand too. The member list sits on the left in this layout.
- **After a set, the result on top of the panel:** win or loss, the score, both characters, how much your ELO moved,
  and what to do next: Rematch (same FT, same channel), a note on their character or on them, your goals. It stays
  until your next set starts, you dismiss it, or 10 minutes pass, and the newest segment of tonight's bar lights up.
- **Ctrl+K finds anything:** one box for your games, players (this channel first, then friends), direct messages,
  lobbies, every setting and things to do (Find a match, Tonight's sets, your goals, stats). A player has Message
  and Challenge right there (Tab). An empty box shows what you picked last.
- **Keyboard shortcuts:** Alt+↑ / Alt+↓ for the previous / next game, Ctrl+Shift+M for Find a match, Ctrl+Shift+P to
  fold the match panel. Ctrl+/ (or ? when you're not typing) lists every shortcut, the older ones too.
- **The game in the member list:** a card at the top of the member list with the game's art and name, who's online,
  the live matches, your rank and record there, and your friends in the channel. The banner over the chat is a slim
  bar now.
- **Fightcord's own look instead of a Discord copy:** sharper panels with cut corners, the broadcast font from the
  match screens for the channel name, headings and big numbers. The member list (rank plates, each player's main,
  clearer group headings), player cards (the rank as a big letter, ELO and your record), the chat (result cards,
  challenges, mentions), the incoming challenge card, Discover, the game hub, your stats and Settings (a line on what's
  in each section, the features in groups, ↑ / ↓ in the search) all got the same look. A new **Arena** look (dark steel and meter gold) is made for it: new installs start with it, and the 4.0
  "What's new" card has a button to switch to it. Your own look stays until you pick Arena.
- **Combo trials for 3rd Strike:** the game hub has a Trials tab. Build a combo by picking your character's moves
  (normals, command normals, specials, EX, Super Arts and system moves, shown as motion icons) and how each one joins
  the next (link, cancel, chain, super cancel, target combo), or press Record and do it once in training mode. Practice
  opens Fightcade's training mode with both characters and your Super Art picked for you, the steps on screen and full
  meter if the trial wants it. Nothing resets: you walk back and go again. When an attempt drops, it says why in
  words: which step was early (and by how many frames), late, missed or a different move. **Show me** plays the
  combo once before your turn: exactly as recorded for a recorded trial, roughly for one made by picking moves.
  Share yours in the **Community** list, which shows the newest and most cleared; hide a trial, or everything by one author, if
  you don't want to see them. Your name is shown on what you share. The Chun-Li parry trial is in the same tab.
- **The old layouts are still there:** Settings → Appearance → Layout has Fightcord 4.0, Fightcord 3.0 and Classic.
  If you had Classic, you keep Classic. Settings → Appearance → Match panel turns the panel off or keeps it folded.
- **A sound when you reach a goal:** with your 3rd Strike Online Edition files read in (Settings → Match screens →
  Your 3rd Strike art), finishing a goal plays the game's own sound for it. Like the art and jingles, it's read from
  your copy of the game on your PC; Fightcord ships none of it. Your own `goal.wav` / `goal.mp3` in the match-screens
  folder plays instead, if you have one, and without either you hear Fightcord's usual sound.

## 3.16.0

- **Matchup trials (first one: parry Chun-Li's cr.MK):** practise a matchup offline. In the Matchups tab, Chun-Li's
  guide has a Practice button that opens Fightcade's own 3rd Strike training mode with a dummy that picks Chun-Li by
  itself and pokes with cr.MK at random moments. Parry 5 in a row to clear it. The count shows on screen, and
  Fightcord keeps your best. Normal training mode isn't changed: the trial only runs when you start it from Fightcord.
- **Matchup notes in their own window (asked for by Mushn1k):** Pop out in a matchup's notes keeps the guide and
  your note in a small window of its own, to put next to the emulator during matches. It switches to your
  opponent's character when they pick one, stays on top of the game (both can be turned off), lets you write your
  note mid-set, and comes back where you left it after Fightcade restarts.

## 3.15.0

- **Names in the game picture:** in your FBNeo matches, each player's name, flag and rank can sit right under the life
  bars, like training scripts draw them (Settings → Appearance → Names in the game picture, off until you turn it on).
  Fightcord shows them in a see-through layer over the emulator's picture that follows its window; clicks go through to
  the game and the game itself is never touched. 3rd Strike has an exact position; for every other game you set the
  height, side margin and size once (with a preview over the open emulator) and Fightcord remembers it per game. Works
  with the emulator in a window or in borderless fullscreen, not in its default exclusive fullscreen.
- **Ignore works as a block:** players on your Fightcade ignore list no longer show up in Find a match, are never
  matched with you by matchmaking, and their challenges are declined like the ones from your block list (the block rule
  in Challenge filters, which is on by default).
- **Matchups any time:** the game hub has a new Matchups tab (also in the channel header's ⋯ menu): every character of
  the game with your record against them and your note. Click one for the matchup guide and to write or edit your note,
  without waiting to face them. Pick who you play for that character's own tips. Notes now match the character whatever
  the emulator calls them ("Remya" is Remy) and on every 3rd Strike version.
- **Your own matchup tips for every 3rd Strike character:** the guide's "As …" tips used to exist only for Akuma (and a
  few for Ken and Ryu). Every character except Gill now has its own tips for most matchups, in the guide, the Matchups
  tab and under your side of the VS screen. Matchups without their own tips still show the general ones.

## 3.14.3

- **3rd Strike goals count for everyone.** Parries, red parries, supers and perfect rounds were read fine, but Fightcord
  tells which player you are from the emulator's match files, and FBNeo ships with those turned off. So for most players
  every parry was thrown away ("couldn't tell which player you were"). Fightcord now turns on the emulator's "Save
  Fightcade overlay data to files" setting once, while the emulator is closed. Only that line of its settings changes.
  This also fixes the characters on the result screens and casual scores for players who had it off.
- **Clearer goal status:** Settings → Goals now always says why a match counted nothing, including when Fightcord was
  still looking for 3rd Strike when the set ended, and no longer says "Counting works" when it saw none of your parries.
  Settings → Diagnostics → Copy debug info includes the goal reader's details.

## 3.14.2

- **Matchmaking works again.** One of the three free relays it talks over stopped passing messages on, and another
  turns some connections away, so most searches never heard each other. Fightcord now also uses four more relays (for
  matchmaking, voice chat and "who has Fightcord"), and a match-up survives a lost message: the offer, the answer and
  Accept are sent again until they arrive, and a new search is announced every few seconds at first instead of every 15.
  Both players need 3.14.2 for the new relays.

## 3.14.1

- **Member list hover fix:** pointing at a player with several badges after their name (Fightcord, voice chat, the scout
  magnifier) no longer pushes their country and ping out of the row. The name shortens to make room instead.
- **Online Edition Look:** pointing at a Playing now row shows the yellow bar like every other row, so the name, the
  opponent and Watch stay readable.

## 3.14.0

- **Discover opens on your main game.** A big panel up top for the game you played last:
  - who's on, the live sets with Watch, your rank, ELO and record;
  - your friends there (Watch when they're in a set) and your rivals who are free (Challenge);
  - **Find a match** opens the channel and Find a match in one click, next to Open channel and the game's details.

  The rows under it (Your other games, Live now, Friends playing now, Rivals online) leave out what the panel already shows. Off in Settings → Search tab → Discover → Your main game first; without a joined game you get the spotlight as before.
- **Private lobbies get a Home.** A new first channel that shows the lobby at a glance:
  - the next event, with Going and Can't make it;
  - who's free to play (Challenge) and who's in a set (Watch);
  - the voice room (Join them);
  - the top 3 of the leaderboard and the latest sets.

  A lobby opens where you left it: Home, or the chat.
- **Lobby polish:**
  - a run of joins is one line ("Sensei and 5 others joined the lobby");
  - an event's Going, Can't make it and Cancel sit in one row;
  - a lobby whose banner picture can't load shows its colour instead of an empty box;
  - the invite window says plainly where to paste the code.
- **A calmer, more consistent look** (first pass of the UI polish):
  - **Chat:** the online dot sits on the avatar, as in the member list, instead of in front of the name.
  - **Channel header:** online, live matches, your rank and your record are grouped with icons instead of a
    line of dots.
  - **Member list:** the Playing now rows lost their shaded boxes, and Watch stays quiet until you point at the row.
  - **Find a match:** "New" (never played them) is quiet text now, and odds near 50% show in neutral white
    instead of red or green. Notices sit in their own boxes.
  - **Settings:** section headings in normal case with their explanation under them, plain words on My Fightcord
    ("56 features on", "Features" instead of module file names), and the player count tiles no longer touch.
  - **Profiles and cards:** labels in normal case (About me, Tonight, Goals, Recent sets), a two-line status no
    longer runs into your name, and Quick settings names the Look you're on.
  - **Scout card:** the ragequit warning shows once, not twice.
- **Second pass:**
  - **Your stats:** card titles in normal case, with their note on a line under them ("By rank gap", then
    "Them minus you").
  - **Discover:** the name, status and game lines on friend and rival cards no longer squeeze together, and
    Challenge turns green only on the card you point at.
  - **VS screen:** the game name at the bottom is easier to read (less spread out).
  - **Lobbies, DMs, Friends and Edit profile:** form labels and headings in normal case.

## 3.13.3

- **The share cards match the Online Edition Look:** with that Look on, Share your session and the Wrapped card are drawn in the
  game's menu style: the concrete wall, its dark panels and olive bars, the game's lettering and the FightCord logo in
  the menus' yellow. It's made from your own copy of the game, like the Look itself.

## 3.13.2

- **Smaller chat text:** Settings → Appearance → Chat text size now goes down to 12 px (and 13 px).

## 3.13.1

- **Matchmaking says why it isn't matching you.** It used to show "1 other in the queue" and then do
  nothing when that player was outside your Find a match filters (ping limit, rank range), or you were
  outside theirs. Now the queue lists who's waiting and why ("180 ms, over your limit of 120 ms",
  "outside your rank range", "you're outside their filters"), with a **Match anyway** button that ignores
  your rank range and ping limit for that search.
- **Parry goals count with the match screens off.** Turning off Settings → Match screens also stopped
  Fightcord from noticing matches, so parries, supers and perfect rounds were never counted (nor sets, ELO
  and goals). The switch now only hides the screens.
- **Goals say why nothing was counted:** Settings → Goals now tells you if Fightcord couldn't tell which
  player you were, never saw a round, was blocked by your antivirus or by Windows, or couldn't find
  3rd Strike, instead of one general warning. When it works, it says how many it counted in that match.

## 3.13.0

- **How many people have Fightcord:** My Fightcord now shows how many people have Fightcord in total,
  how many used it this month and how many are online right now (also `/players` in the chat). Every few
  days each Fightcord leaves an anonymous mark on public relays (a random key and the time, no name), and
  Fightcord counts the different marks; linked PCs count once. Settings → Voice chat → Fightcord player
  count → Count me turns it off.
- **New VS and result screens**, styled like a tournament broadcast:
  - **VS:** the two players' colours meet at a lit seam. Each character's name stands huge behind its
    side. VS slams in, in chrome, and the tale of the tape sits in a lower third.
  - **A banner on top:** RANKED · FT3 or CASUAL, with MATCHMAKING in front when the queue found them.
  - **READY... FIGHT!** as the VS screen closes.
  - **After the set:** the games flip in one by one while the score counts up (1–0, 1–1, 2–1...), then
    the final score lands with a hit.
- **Stamps on the result screen** when they apply: PERFECT SET (you didn't drop a game), COMEBACK (you
  were behind), CLUTCH (you won the deciding game), UPSET (you beat a higher rank), RANK UP! and SO
  CLOSE (you lost in the deciding game).
- **A fighting-game font:** names, VS and WIN / LOSE use Anton, a free font that's now part of Fightcord
  (SIL Open Font License, see licenses/OFL-Anton.txt). The Online Edition Look keeps the game's own
  lettering.
- **The bar in the emulator matches** (Settings → Appearance → Emulator overlay, new Broadcast style): your
  colour on the left, a second colour on the right, and a dark plate in the middle for the score with
  lit slanted edges, like the VS screen. The names and score are in Anton, unless you picked another
  font there. The neon bar from 2.7 is still one click away.
- **More depth everywhere:**
  - pop-ups, menus, toasts, the profile card and the Settings window now float on one consistent scale of
    shadows, with a faint light along their top edge, so they lift off the page instead of blending into it;
  - the channel header casts a soft line onto the chat.
  - the right-click menu, hover cards, the challenge card, the :emoji: and font pickers, the message
    toolbar and Discover's menus use the same scale.
- **Fixed:** in lobbies and DMs, the message toolbar covered the red NEW tag on the first new message. It
  now sits just below it.
- **Rankings podium:** the top three sit in taller rows tinted gold, silver and bronze, and the rank badges
  are bigger.
- **Lighter:** the rays behind the result no longer spin forever, and nothing on these screens keeps
  moving once they've settled. Reduce motion shows them without the movement.

## 3.12.1

- **Fixed: Find a match rows ran into each other** when a player had the CASUAL ONLY tag: the tag
  covered the ping under their name and the New badge sat on top of it. That line now wraps onto a second
  line when it doesn’t fit, and the tag shortens itself if it still can’t.

## 3.12.0

- **Matchmaking, only in Fightcord** (Find a match → Matchmaking): pick Ranked and the FT (FT2, 3, 5 or 10)
  or Casual and press Search. Fightcord looks for another Fightcord player queued in the same game who
  fits you (Find a match's rank range and ping, your challenge filters). When it finds one, you both get
  a Match found pop-up with 15 seconds to accept. Once you both accept, the match starts by itself.
  Whoever doesn't accept leaves the queue, and the other goes back in. The header button shows how long
  you've been searching, so you can keep chatting. Ranked needs Fightcade's ranked setting on for both of
  you. Matchmaking needs your Fightcord ID (Friends & DMs) and "Show that I use Fightcord" on. Every
  message is signed with it, so nobody can queue or accept as someone else.
- **The Online Edition Look is much lighter:**
  - the concrete wall is painted once, not on every scroll;
  - the scanlines no longer sit in a blended layer over the whole window;
  - nothing animates forever any more: pointers nudge a few times, the shine and glint play twice, and
    your main's art slides in and then stays still;
  - text shadows are cheaper.
- **Fixed: parry goals said "Couldn't read 3rd Strike" after every set,** even when they had counted. The
  counter tripped over the emulator closing at the end of the set. It now just waits for the next set. If
  it really can't read the game, Settings → Goals shows why, so you can send a screenshot.

## 3.11.0

More of your own 3rd Strike art (only if you have 3rd Strike Online Edition, and only on your screen).

- **A VS screen like the game's:** character select's HD portraits face each other, with the names in the
  game's own lettering, over the concrete backdrop of the game's menus. The result screen keeps the full-body art.
- **Character select ovals as faces:** on cards, mains, the matchup guide and result cards.
- **Trial banners on cards:** scout and hover cards show the trial banner of someone's main when they have
  no banner of their own (switch: Trial banners on cards).
- **The Vault:** the game's concept art, about 300 pictures, from the ⋯ menu in 3rd Strike channels or
  Settings → Match screens. Any of it can be your chat background.
- **The Online Edition Look** (Settings → Appearance → Looks): the game's own menus as your Fightcade theme.
  You get the concrete behind the panels, yellow select bars, the menus' dark panels and faint scanlines.
  Titles, names and buttons use the game's District lettering; messages keep a plain font. The card only
  shows up once Fightcord has read your copy. It covers Fightcord's own pages too: DMs and friends,
  lobbies, the game hub and profile cards.
- **Challenges from Discord:** in a Discord server that runs the Fightcord bot, type /challenge @someone
  and, once they accept in Discord, both Fightcades start the match. Link yours once in Settings → Scout &
  challenges → Discord: Get a code, then type /link with it in the server. The bot can only ask your Fightcord
  who you are and to send or accept that one challenge, nothing else.
- **Fixed:** with the chat background off, the message box's GIF and Aa buttons showed through DMs and lobbies.
- **Fixed:** the flag and ping next to a name in chat could belong to someone else once the chat had
  scrolled (Fightcade reuses message rows). They now always match the name, the same as the profile card.
- **Readable buttons on a light accent:** with a yellow or amber accent, buttons and badges now use dark
  text instead of white.
- **Goals inside 3rd Strike matches** (Settings → Goals): parry N times, red parry N times, land N super
  arts, win N perfect rounds, per day, session or week. FBNeo runs no scripts online, so Fightcord reads the
  game from outside while you play, like a stream overlay. It only reads: it can't change the game or cause
  a desync, and it only runs during your own 3rd Strike sets when you have one of these goals. Idea by Mushn1k.

Already set it up in 3.10? Nothing to do: Fightcord reads your copy again by itself when Fightcade starts,
and tells you when the new art is there. As before, Fightcord reads your own copy and ships none of it.

## 3.10.1

- **One flag and ping per name:** with the scout's search badges on, names in the chat could get the country
  and ping twice (or more). Now it's always one.

## 3.10.0

- **Your own 3rd Strike art:** if you have Street Fighter III: 3rd Strike Online Edition (the PS3 game, for
  example in RPCS3), point Fightcord at its folder (Settings → Match screens → Your 3rd Strike art). Fightcord
  reads the HD character art and the jingles from your copy once and uses them on your screen: both
  characters on the VS and result screens, the character faces on cards, the matchup guide and mains, and
  the VS / win / lose / draw jingles. Each one has its own switch. Nothing is uploaded or shared, and
  Fightcord ships none of it: without the game nothing changes.
- **Win streaks say what they are:** while you're on 3 or more wins in a row, your burning name gets "🔥 5 in a
  row" next to it in chat (and "🔥5" in the member list). Other Fightcord players now see your streak too, and
  you see theirs. Settings → Match screens → Celebrations has a switch for each.
- **Country and ping in the chat:** every name in the chat has their flag and their ping right now next to it
  (green, yellow or red). Settings → Chat → Chat extras turns it off.
- **Hover cards in the chat:** rest the mouse on a name in the chat for the same profile card the member list
  shows. Pressing the name still opens Fightcade's own menu.
- **Wi-Fi and VPN in red:** on Find a match, the member list, scout, hover and challenge cards, so a wireless
  connection stands out instead of hiding in grey text.
- **Mains first:** on cards, a player's mains now come before your tags on them.

## 3.9.2

- **Casual scores on result cards:** the card in the chat after a casual set said 0-0 (that's what Fightcade
  sends for casual sets) even when the result screen had the real score. It now shows the score Fightcord
  counted from the emulator, the same one the result screen and your history use.

## 3.9.1

- **Players' mains:** the characters someone plays, as little faces next to their tags on the scout card,
  the challenge card and their hover card, for the game you're in. Tag up to 3 yourself in Notes & tags (a
  4th pushes out the oldest); until you do, Fightcord shows the characters they picked in your sets with them,
  with an outline so you can tell them apart. Settings → Member list & friends → Players' mains turns either off.
- **Your own mains:** pick up to 3 per game in Edit profile (or leave them empty and Fightcord uses the
  characters you play most). They show on your own card, and Fightcord players see them on theirs, even if
  you've never played them. Players on 3.9.0 just don't see them. Settings → Voice chat → Share my mains turns
  sharing off.

## 3.9.0

Fightcord gets more fun to look at.

- **Name styles:** give your name a style: Gradient, Neon, Shimmer, Toon, Fire or Rainbow, in two colours you
  pick (too-dark colours are refused, so names stay readable). Other Fightcord players see it in chat, the
  member list and on your card. It moves when someone hovers your message or opens your card.
- **Avatar decorations:** a crown, halo, horns, cat ears, headphones, sparkles, snow, flames, hearts or
  lightning on your avatar, next to the frames from 3.7. Both are in Edit profile, and like your pictures they're
  signed with your Fightcord ID, so nobody can put them on your name. Players on 3.8 still see your pictures and
  frame; they just don't see the new bits.
- **Super reactions** in lobbies and DMs: the sparkle button on a message (or right-click → Add Super Reaction).
  A super reaction gets its own glowing pill, and when one lands the emoji pops up big over the message with a
  burst of sparks (it plays again when you hover it). The big emoji is Google's animated Noto emoji when there
  is one (Settings → Private lobbies → Animated emoji turns that off and loads nothing). Players on 3.8 see it as
  a normal reaction.
- **Big emoji:** a message of only emoji (up to 10) is drawn big, like Discord, and each one plays its animated
  version when you hover it.
- **Celebrations** (only on your screen): a small moment, top right, for a 3 / 5 / 10 win streak in a session
  (and your name burns in chat and the member list while it lasts), a new best ELO, a goal done, and your first
  set win against someone who had beaten you 3 times or more. A new badge (100 / 500 / 1,000 sets, long win
  streaks) gets the full-screen one. Never during a match, one per set at most, each one has its own switch
  (Settings → Match screens → Celebrations).
- **Fightcord Wrapped:** your month (or year) on Fightcade as a story: sets, record, hours, your main, your
  rival, your nemesis, your best night, your longest streak, your ELO climb, your comebacks and your prime time,
  then a card to share (Save PNG or Copy image). Stats → Wrapped for any month with 5 sets or more, and a
  pop-up in the first week of the month when last month's is ready.
- **Everything matches better:** Fightcord's 47 parts now share one set of sizes and colours: one text-size
  scale (it was 61 different sizes), the same corner rounding, overlays and selection rings everywhere, and the
  theme's own colours where colours used to be typed in by hand, so more of Fightcord follows your theme preset.
  Hover and fade timings now all follow Settings → Animations (Subtle used to miss most of them). Buttons show
  an outline when you move to them with Tab.
- **In-game chat off:** if you mute chat in the emulator (FBNeo games), opponents with Fightcord see "In-game chat
  off, GGs in the lobby after" on their VS screen, so nobody thinks you're ignoring them. For opponents without
  Fightcord there's an optional line in the lobby chat, off by default (Settings → Voice chat → Fightcord players).
- **Cleaner screens:** charts now fit their card, with labels you can actually read at any window size (they
  used to come out huge on Progress and tiny on Analytics). The best ever tile on Progress shows your peak ELO.
  Playing now rows are calmer, with a Watch button that lights up when you point at it. Find a match shows one
  green Challenge button at a time, on the row you're pointing at. Rankings has gold, silver and bronze medals
  for the top three.

## 3.8.2

- **Casual sets count again:** when Fightcade's end-of-set message wasn't in the chat you had open, Fightcord
  asked Fightcade's site for the score, and for casual sets the site can say 0-0. The set was then dropped
  (or saved as a 0-0 draw), so your wins and losses didn't go up. It now uses the emulator's own count of
  the games instead, and a 0-0 is never a draw.

## 3.8.1

- **Ragequitter tag:** a new tag in your player notes, and Fightcord puts it on by itself when someone
  often leaves ranked sets unfinished: in their recent sets (2 or more, 1 in 5 or more), or 2 ranked sets
  with you that they left while behind. It's a heads-up, not a block: it shows as a dot next to their
  name, on their cards (with why), and on the VS screen when your match starts. It comes off again when
  they stop. Take it off someone and it stays off; Settings → Ragequitters turns the auto-tag off.
  (Could also be disconnects, so it says what it saw.)
- **Reactions on the second line are clickable again:** in lobbies and DMs the toolbar sits above the message
  you're on, over the line before it; on the way up the mouse crossed that line and the toolbar jumped to
  it (or vanished over the name line). It still follows the mouse straight away, but when you head up
  toward its buttons it waits a moment, so it's still there to click. (Thanks Mushn1k.)

## 3.8.0

DMs get most of what Discord's DMs do. Everyone in a chat needs Fightcord 3.8 for edits, deletes, pins in
DMs, group DMs, video and screen share; on 3.7 they still see the messages.

- **Group DMs:** you and up to 9 friends in one chat. The + next to Direct messages (or Add friends to DM
  in a DM's top bar) opens Select Friends: one friend opens your DM with them, two or more make a group.
  Anyone in it can add their friends, name it and give it an icon; whoever made it can remove people
  (everyone left gets a new key, so they read nothing new). Group calls ring everyone.
- **Video calls and screen share:** in a DM, a group DM or a lobby's voice room, turn your camera on or
  share a screen or a window (Applications / Screens, smoother video or sharper text). A call shows
  everyone's camera or picture; click a tile to watch it big, or full screen. Your camera and screen
  pause by themselves while you're in a match, so your netplay keeps all of your upload (Settings →
  Private lobbies to change that).
- **Edit and delete your messages:** hover your message → the pencil, or ↑ in an empty box to edit your
  last one (Esc cancels, Enter saves, "(edited)" shows). Delete Message asks first; the relays are asked
  to drop it too. In lobbies the owner and moderators can delete members' messages.
- **"is typing…"** under the box (and in the DM list), in DMs, group DMs and lobbies.
- **The message menu:** the ⋯ on a message, or right-click it: Add Reaction, Edit, Reply, Forward, Copy
  Text, Pin, Mark Unread, Copy Message Link, Delete.
- **Pins in DMs:** either of you can pin a message; the pin in the top bar lists them.
- **Forward** a message to up to 5 chats at once (DMs, group DMs, lobbies), with a note if you like; it
  shows as Forwarded, with who wrote it and when.
- **Message links:** Copy Message Link, paste it in any chat: it shows as a chip that jumps to the message
  (for anyone in that chat).
- **Search** a DM, group DM or lobby from the box in its top bar: words, from:name, has:link / image /
  video / file / sticker. Results on the right; click one to jump to it.
- **Friend nicknames:** your own name for a friend (right-click them → Add Friend Nickname, or the DM's
  profile). Only you see it; your other PCs get it too.
- **The DM list:** right-click a DM (or its ⋯): Mark As Read, Pin to the top, Mute for 15 minutes up to
  until you turn it back on (no pop-ups, sounds or badge), Call, Close. A "New" line in the chat shows
  where you stopped reading.
- **Ranked or casual, before you challenge:** Find a match marks every player RANKED or CASUAL ONLY.
  Fightcade only lets you pick an FT when both of you have its ranked setting on, so a casual-only player
  just gets a casual set. A switch at the top (also in Settings → Find a match) lists only players who
  take ranked sets. (Thanks Mushn1k.)
- **Stickers:** the sticker button next to GIF (and a Stickers tab in the GIF picker) searches KLIPY's
  stickers; they show big and without a box, like Discord's.

## 3.7.3

- **Ranks in Tonight:** every set in the Tonight card (the trophy W–L in the top bar) shows your opponent's
  rank badge next to their name; hover it for the rank and their ELO. Sets from before this show the rank
  Fightcade gives them now. (Thanks Mushn1k.)

## 3.7.2

- **Select an Image, like Discord:** Change avatar / Change banner in Edit profile now opens a picker first:
  Upload Image, Choose GIF (search KLIPY or pick one of your favorite GIFs; it stays animated) and your
  6 most recent avatars or banners, which you can put back with one click, without uploading again.

## 3.7.1

- **Fixed: profile pictures wouldn't upload.** Edit profile → Change avatar / Change banner said "Uploads
  aren't available". They upload now, also with Pictures in chat switched off.
- **Fixed:** on result cards with character art, your avatar covered the character's name.

## 3.7.0

- **Edit your profile, like Discord:** click your avatar (bottom-left) → Edit profile. Pick your own
  avatar and banner (still pictures get a crop with zoom; GIFs work too), two theme colours for your
  card, an avatar frame (Flame, Neon, Gold, Sakura, Frost, Lightning, Pixel, Hearts, Shadow, Rainbow) and
  your pronouns. A live preview shows your card as others will see it.
- **Seen everywhere Fightcord players see you:** your avatar and frame show in Fightcade's chat, the
  member list, Find match, DMs and lobbies; your banner, colours and pronouns on your cards. GIFs stay
  still until someone hovers them, so a busy lobby doesn't lag. Players without Fightcord see plain
  Fightcade.
- **Profiles stay while you're offline:** Fightcord remembers the profiles it has seen, so your card
  still looks right when you're away (and right after it starts).
- **Nobody can wear your look:** your profile's pictures are signed with your Fightcord ID, and a name's
  pictures only count from the ID that's known for it (your friend's, or the first one seen), so
  someone else using your name can't put their avatar on it.
- **Match result cards:** Fightcade's end-of-set line ("Ranked match result - … FT2 …" and its long replay
  link) is now a scoreboard: both players with the characters you played (their art from the wiki, when
  Fightcord saw the picks), the score big in the middle, WIN / LOSS, Ranked · FT pill, the game's art behind,
  and Watch replay, Rematch and Copy link buttons. Unfinished ranked sets keep Fightcade's warning.
  Settings → Chat → Match result cards turns it back to Fightcade's line.
- **Your notes in Find match:** hover a player in Find match and your notes and tags on them show beside
  the row; coloured dots by their name show who you have notes on. (Thanks Mushn1k.)
- **Results no longer go missing (issue #2):** leaving the game right after a set (or not getting Fightcade's
  ELO line) could leave the set as "?" in your streak, tonight's record and Stats. Fightcord now reads the
  score from Fightcade's own end-of-set message, and a set it still can't settle is looked up again for
  5 minutes and filled in. (Thanks Mushn1k.)
- **Fixed:** the VS screen showed a letter over the character art (Akuma's "A", Ryu's "R").
- Settings → Voice chat → "Show other players' pictures" turns everyone else's avatars and banners off
  (Hide their profile still works per player). Pictures go on the same public file hosts as pictures in
  chat: anyone with the link can see them.

## 3.6.2

- **Notes & tags opens on screen:** from a player's card (Find match → a player → ⋯ → Notes & tags, or
  the note button on a hover card), the notes box opened in the bottom-left corner, half off the screen.
  It now opens over the card. (Thanks Mushn1k, issue #1.)

## 3.6.1

- **DMs reach you when Fightcade is in the background:** a DM, a friend request or a call used to show
  only inside Fightcade, so you missed it while you were in a match or another app. Now Windows shows a
  notification (click it to open the DM), the Fightcade taskbar button flashes, and its icon gets a red
  count of unread DMs and requests, like Discord. Settings → Friends & DMs → Windows notifications turns
  it off; Do not disturb and streamer mode keep it quiet.
- **Mentions look right:** a message that @mentions you is one gold band again. With a chat background,
  the hovered line had its own rounded box inside the band.

## 3.6.0

- **Friends, for real:** send a friend request to any Fightcord player with their Fightcade name (or star
  them, or press Add friend on their card). Once they accept, you're friends on both sides, like Discord.
  Pending requests, blocked players and the friends you starred before 3.6 are all on the Friends view.
- **DMs:** message your friends from the new chat bubble at the top of the server list. DMs keep their
  history (messages sent while you were away are there when you come back), with replies, reactions,
  pictures, GIFs and files. Players who aren't your friends can still write: that's a message request
  you accept, ignore or block (Settings → Friends & DMs can limit DMs to friends).
- **Calls and Challenge in DMs:** call a friend (voice, straight between your two PCs) and challenge
  them to a set in any game you share; Fightcord gets them into the channel first.
- **Who's who:** Fightcade can't prove who is behind a name, so accepting a request locks in that
  player's Fightcord: nobody can pose as them afterwards, and you get a warning if another Fightcord
  shows up under a friend's name.
- **Your Fightcord on more than one PC:** Settings → Friends & DMs → Link a PC shows a code; type it on
  the other PC (and say yes on the first) and it gets your Fightcord ID, friends, DMs and lobbies, so
  nobody has to add you again. Both PCs keep working: messages you send from one show on the other, and
  friends you accept or remove on one change on both. Lost a PC without linking? Your friends get a
  "new PC" request from you; accepting it moves you over (your old DMs stay readable on their side).
- **Pictures in private lobbies:** lobby chats now show pictures, GIFs and link previews too, and their
  message box has the + (files) and GIF buttons.
- **GIFs look right:** GIFs from KLIPY, Tenor and Giphy played as small videos, which Fightcade showed with
  far too much contrast. They now show as animated pictures (about the same size), in the chat, the GIF
  picker and your favorites (your saved favorites switch over by themselves).
- **Pictures under the message:** a picture link with words around it ("look at this <link>") showed the
  picture squeezed in beside the link. Now the words stay, the link is hidden, and the picture sits
  underneath, like Discord.

## 3.5.1

- **The matchup guide, for real this time:** 3.5.0's update left out the guide itself, so nothing new showed up.
  This one has it: matchup tips on the VS screen, a guide above your own matchup notes, and character
  pictures from the SuperCombo Wiki, for 3rd Strike, Vampire Savior, Street Fighter Alpha 3, Super Street
  Fighter II Turbo and Garou. Details under 3.5.0.

## 3.5.0

- **Matchup guide:** for 3rd Strike, Vampire Savior, Street Fighter Alpha 3, Super Street Fighter II
  Turbo and Garou, Fightcord now knows each character: their strengths and weaknesses, how to fight them,
  and who they do well or badly against. Written for Fightcord from the SuperCombo Wiki's character and
  matchup pages; each character links to its wiki page.
- **Tips on the VS screen:** "How to beat <character>" beside the tale of the tape: three short tips
  against the character your opponent plays (the one they picked last time, or usually). Your own
  matchup note comes first. For 3rd Strike there are tips for your own matchup too (Akuma, Ken, Ryu).
  The VS screen stays up two seconds longer when it shows tips. Settings → Match screens → Matchup tips
  on the VS screen.
- **Character icons:** the VS screen's character plates, the matchup notes and Analytics' Matchups list
  show each character's picture, loaded from the SuperCombo Wiki (none of it ships with Fightcord).
  For 3rd Strike it's the wiki's character art, zoomed in on the face. Without a connection, a coloured
  initial shows instead.
- **Matchup notes:** the notes pop-up shows the guide above your own note. Analytics' Matchups list shows
  the guide's first tip until you write a note of your own.

## 3.4.1

- **Your panel no longer covers a page's message box:** with the member list on the right, your panel
  (avatar, name, mute, settings) sat on top of a private lobby's message box. In a lobby it now sits at
  the foot of the lobby's left column, like on Discord. On other full pages (Stats, the game hub) it
  shrinks to your avatar at the foot of the left rail.

## 3.4.0

- **Pictures that upload reliably:**
  - Pictures, clips and audio now go to free Nostr picture servers (Blossom): blossom.primal.net,
    nostr.download, cdn.nostrcheck.me, blossom.yakihonne.com, blossom.band, the first that takes them.
  - Fightcord checks that the server really kept the file before it sends the link, and puts a copy on
    a second server. The link carries the file's fingerprint, so when one server is down, other players'
    Fightcord shows the picture from the copy.
  - Each upload is signed with a brand-new throwaway key, so uploads can't be linked to each other or to
    you.
  - catbox.moe (and uguu.se) are only used when none of the servers takes the file, or for files over
    50 MB.
- **Uploads in the message box, like Discord:**
  - Pasted, dropped or picked files wait as tiles in the message box, with their name (up to 5 at once).
  - Point at a tile: mark it as a spoiler, change its name, or remove it.
  - Enter uploads them and sends them with what you typed; nothing goes up before that. A file that fails
    stays in the box with a red frame, and your text stays too.
- **Spoilers:** pictures marked as a spoiler show blurred with a SPOILER label until you click them.
- Fightcord 3.3 and older show the new picture links as plain links, until they update.

## 3.3.0

- **Settings in a floating window:**
  - Settings open as a big rounded window over the dimmed Fightcade (the title bar stays in view)
    instead of covering everything.
  - Each group of settings sits in its own card, and sections fade in when you switch.
  - Click the dimmed area around it to close it (or the X, or Esc).
- **Refreshed buttons, inputs and menus:** rounder and a little roomier, like today's Discord. Menus
  highlight in grey.
- **Pop-ups** (Find a match, Tonight, Goals, Events, Notes, GIFs, Quick settings) spring open, with a new
  header.
- **Pages:**
  - Stats, the game hub and the other pages slide in, and so does a tab you switch to.
  - Numbers in stat boxes count up (Progress, Overview, Analytics, the game hub profile, the scout card).
  - Loading shows a shimmer instead of a spinner.
  - Settings → General → Animations still controls all of it (Off = no motion, no count-ups).

## 3.2.0

- **A new member list, closer to today's Discord:**
  - Roomier rows with bigger avatars and a rounded highlight.
  - Group headings in small capitals ("RANK A — 5").
  - The Fightcord status of each player right under their name (when they've set one).
  - Rows fade in gently. Compact and Spacious density still apply.
- **New profile cards** (hover cards, scout cards and your own card):
  - A taller banner with the game's art, and a bigger avatar over its edge.
  - Their status in a speech bubble next to the avatar.
  - About me, badges, your record against them and the numbers together in one panel.
  - A **Message @name** box at the bottom that puts @name in the chat box.
  - They spring open and fade out (following Settings → General → Animations).
- **Fixes:**
  - Your own profile card no longer runs off the top of the screen.
  - The scout card showed 0% odds against much stronger players; the odds now show between 1% and 99%.

## 3.1.0

- **New VS screen, arcade style:**
  - Both players slide in on slanted name plates, and the VS slams in with sparks.
  - **Character plates:** the characters picked, or what's usual (or last time) while the emulator hasn't
    shown them yet.
  - **Most-used characters:** your picks in this game, and theirs against you.
  - **A stats face-off:** rank, ELO and head-to-head side by side, plus a bar with your chance to win
    the set.
- **New YOU WON / YOU LOST screens:**
  - A metallic title, the score on big plates, and both characters.
  - **Game by game:** a W or L for each game, with the characters (games that report their score, like
    FBNeo ones).
  - **Your ELO and rank:** with Fightcade's exact ELO (its supporters), the number counts up or down,
    the rank bar slides, and RANK UP! shows when you cross into the next rank. Everyone else sees their
    rank with an estimated position in it.
- **New rank icons** for E, D, C, B, A, S and unknown, everywhere ranks show.

## 3.0.0

- **On Fightcord 2.18 or older?** Those versions can't update themselves any more (a change on GitHub's
  side): run FightcordSetup.exe once. From 2.19 on, updates arrive by themselves.
- **A new look, closer to today's Discord:**
  - A title bar that shows where you are, with your inbox and help.
  - Your own panel at the bottom left: avatar, status, voice chat, music and settings.
  - A roomier chat with a bigger, rounder message box.
  - New **Ash** and **Onyx** themes.
  - **Density** (Compact / Default / Spacious).
  - Settings → Appearance → Layout brings back **Classic** (the 2.x look).
- **More animations:** pop-ups, pages and toasts open and close smoothly; buttons and switches respond.
  Settings → General → Animations: **Full**, **Subtle** (fades, no movement) or **Off**.
- **Private lobbies, upgraded:**
  - **Look:** a picture (or an emoji), a banner and a colour, shown in the server list, the lobby and the
    invite preview. Pictures stay inside the lobby's encryption.
  - **Words:** a description, and a welcome message new members see once.
  - **Moderators:** they can remove, mute and rename members, pin messages and plan events. They can't
    act on the owner or other moderators, or change the lobby's settings.
  - **Messages:** reactions and replies (point at a message for the toolbar), and pinned messages.
  - **Events:** with Going / Can't make it, and reminders 15 minutes before and when they start.
  - **Leaderboard:** sets between lobby members in the lobby's game count once both players report the
    same result. It has a lobby rating, and the top player with 5+ sets is King of the lobby.
  - Older Fightcords in the same lobby still chat normally; they just don't see the new things.
- **Fixed:** in a lobby with lots of messages, new invite codes said "Couldn't find that lobby".
- Fixed: the title bar on Fightcade's start page, and your panel there.

## 2.19.0

- **Stuck on an older Fightcord? Download the installer once.** Since late October, GitHub answers
  Fightcade's built-in downloader with more header data than it accepts, so automatic updates stopped
  working (the update check fails quietly). 2.19 asks GitHub's API instead, which works. Fightcord 2.18
  and older can't get this fix by themselves: run FightcordSetup.exe once and updates work again.
- **A welcome for new Fightcord players:** when someone installs Fightcord, Fightcord players in their
  channel get a line in their own chat ("… just got Fightcord! Say hi 👋"), once per person and only
  on their own screen; nothing is sent to Fightcade. Their cards show a **New to Fightcord** badge for
  their first week. Settings → Voice chat → Fightcord players: "Tell Fightcord players I'm new" and
  "Welcome new Fightcord players in the chat". `/newcomer` shows what it looks like.
- **A thank-you** after the first-time setup of a new install.

## 2.18.0

- **Messages with several lines:** Shift+Enter in the message box (or pasting text with line breaks) opens a
  taller box, like Discord's. Enter sends it as ONE message with the lines kept, for everyone, Fightcord or
  not (Fightcade shows a typed `\n` as a new line; Fightcord fills those in for you). Esc goes back to the
  one-line box. Settings → Chat → Chat extras → "Messages with several lines".
- **Smoother:** the line under the channel name was being rewritten about 8 times a second, and every
  rewrite made all of Fightcord look over the page again (the whole member list included). Fixed, along with
  the background measuring the page on every frame. In our test channel Fightcord's own work dropped from
  about a quarter of the main thread to about 6%, with the music visualizer on.
- Your rank badge in the channel header is bigger.
- Fixed: with Fightcade's settings (or notifications) open, clicking next to the panel didn't close it.
- Fixed: chat font styles turned a typed `\n` into a styled letter.

## 2.17.0

- **Audio files in the chat** for Fightcord players: paste, drop or click + with an mp3, ogg, wav, m4a, flac,
  aac or opus file. It shows as a player with the file's name, play / pause and a bar to jump around; one
  plays at a time.
- **Videos are videos, not GIFs:** mp4, webm and mov files now play like a video (sound on, no endless loop)
  and can't be starred as a favorite GIF. Videos starred before are taken out of your GIF favorites.
  imgur's .gifv links really are GIFs, so they loop and can be starred.
- **Uploads when catbox.moe has trouble:** Fightcord tries again by itself, checks that catbox really kept
  the file (it was handing out links to empty files), and if catbox stays down it sends the file through
  **uguu.se** instead. Files sent that way disappear after 3 hours, and a note tells you so.
- Fixed: folding "Playing now" in the member list left an empty red box.

## 2.16.0

- **Profiles other Fightcord players can see.** Click your avatar → **Edit profile**: a status line, an
  About me and a banner game. Your **badges** come from your own history (100/500/1,000 sets, 5/10/20 wins
  in a row, a top 100 or top 10 spot). Fightcord players see them on your hover and scout cards, and you
  see theirs. Settings → Voice chat has **Share my profile**, **Show my badges** and **Show other players’
  profiles**; any scout card's ⋯ has **Hide their profile**.
- **Member list:**
  - **Search** at the top: type a name, Esc clears it.
  - **Fold a group** by clicking its heading (Rank B — 11); remembered.
  - **A ⚔ on the player you point at** challenges them (Fightcade asks the FT); **Shift+click** sends the
    FT you played them at last.
  - **From your lobbies:** members of your private lobbies who are in the channel get their own group.
- **Settings:**
  - **Changed settings** (under App): every setting you changed from the defaults, each with its own Reset.
  - **New** badges on settings that arrive in an update, until you've seen them.
  - **Share your setup** (Backup & restore): a code with your look and layout for a friend to paste. Never
    your notes, friends, history, lobbies or account.
- Fixed: the VS screen sometimes showed up after the match had started (accepting from the challenge card,
  or the other player accepting yours). It now shows the moment the set is agreed.

## 2.15.0

- **Pictures, GIFs and clips in the chat** (Fightcord players see them).
  - **Sending:** paste a picture into the message box, drop one on the chat, or click the new **+**.
    You see it first; **Upload** sends it. It goes to catbox.moe (free, no account) and its link is the
    message, so Fightcord players see the picture and everyone else sees the link. Photos are redrawn
    first, which removes hidden details like location. Up to 200 MB, GIFs stay animated.
  - **Seeing:** pictures, GIFs and clips from trusted sites (catbox, imgur, KLIPY, Tenor, Giphy, Discord)
    show in the chat; a message that's only the link shows only the picture. KLIPY, Tenor and Giphy
    links play as small looping videos, like on Discord. Click one to see it full size. Settings → Chat can
    blur them until clicked.
  - **The GIF button** in the message box: search GIFs (KLIPY, the GIF service Discord uses, with Tenor
    as a fallback), or pick one of your favorites (hover a GIF or picture in the chat and click its ★
    to keep it). One click sends it.
- **The profile popout** (your avatar, bottom-left) is rebuilt on the same card parts as the scout card,
  with an Online / Away switch, and closes with Esc.
- **Quick settings**, in the profile popout and the ⋯ menu: the Looks, voice chat, streamer mode,
  music (with volume) and a new **Do not disturb** (only challenges and @mentions pop up).
- **Tonight** (your record in the header): a chart of the night, your best win and your toughest
  opponent.
- **One look for every pop-up:** Find a match, goals, Tonight, notes and the events list share the same
  title row with a close button, and the same footer.
- Fixed: with a chat font style on, links you sent turned into fancy letters and stopped working. Links
  now always go out exactly as typed.

## 2.14.0

- **Private lobbies, like a Discord server** (Fightcord players only). The **+** under your game
  channels creates a lobby or joins one with an invite code (FC-XXXXXX-XXXXXX-XXXXXX-XXXXXX).
  - **A chat that keeps its history:** you see what was said while you were away. @mentions,
    links, and a notification when someone mentions you (or for every message, or never).
  - **A member list:** who's online, away, in a match or in voice. Click someone to challenge
    them, open their scout card or mention them.
  - **Challenge from the lobby:** each lobby plays one game. Fightcord gets you both into that
    game's Fightcade channel and sends Fightcade's own challenge.
  - **A voice room** for up to 8 people, straight between players like voice chat, with the same
    mic settings and **Ctrl+Shift+M** to mute.
  - **Only people with the code (and Fightcord) can get in.** Everything is encrypted with a key that
    only exists in the invite code. The owner can remove someone (everyone else gets a new key, so
    they can't read anything new), make a new invite code, rename the lobby or change its game.

## 2.13.0

- **A calmer Fightcord.**
  - **The channel header is one row:** tonight's record with your goals, a **Find a match** button,
    then small icons for the Feed (with a dot for what's new), the Game hub and your Stats. A **⋯** menu
    holds Test Game, Training, Replays, Events, Profile and "Slim banner". The banner's second row of
    buttons is gone.
  - **The channel notice folds to one line** ("Channel info · Rules · 13 links · 4 events"); click it to
    open. Remembered per channel, and it can be switched off in Settings → Chat.
  - **Cards are simpler and match:** the scout card is one 2×2 grid (ELO, your odds, vs you, form), one
    warning line, recent sets folded away and one row of buttons. The hover card is smaller, with one
    line and one button row. The challenge card shows its warnings on one line.
  - **Fewer pop-ups:** at most 2 at once. "Friend is online", the matchup note during a match and the
    "Last session" summary are off by default; each can be switched back on in Settings.
- **New rank icons** for S, A, B, C, D, E and unknown, everywhere ranks show (the in-match bar too), with
  names in the icons' colours. Settings → Appearance → Rank icons switches back to Fightcade's own.
- **System logos** in Discover: the real logos of each system (Dreamcast, PlayStation, Super NES, …).
- Fightcade's "New messages" bar above the message box now matches the theme.
- Fixed: some spacing (the new-messages bar, the "F" marks) didn't apply in Fightcade's browser engine.

## 2.12.0

- **Voice chat with your opponent** (Fightcord players only, off until you turn it on in Settings →
  Voice chat). When a set starts and your opponent has voice on too, you're asked "Join / Not now"
  (or join straight away with friends or everyone, your choice), and once you both join you can talk
  for the set. It ends with the match.
  - Voice-activated, with a mic sensitivity slider that keeps stick clicks out, and **Ctrl+Shift+M**
    to mute / unmute that works even with the emulator in front.
  - Pick your microphone and speakers, test your mic, set the opponent's volume; the background music
    dips while someone talks. Right-click a player → "Never voice with" to never be asked.
  - Voice goes straight between the two PCs (like the match itself), encrypted. The "let's connect"
    handshake passes through free public relays, encrypted too. Nothing is stored or recorded.
- **See who has Fightcord.** An **F** next to a name in the member list, the hover and scout cards and
  incoming challenges means that player has Fightcord; a green F with a mic means voice chat is on,
  and challenges say "Voice chat available". Voice only starts with players who have it, so nobody
  waits for nothing. You're visible by default: Settings → Voice chat → "Show that I use Fightcord"
  turns it off (names travel hashed, but anyone listening who knows your name could tell).

## 2.11.0

- **Looks.** Settings → Appearance starts with a gallery of whole looks, each a click:
  - **Arcade CRT:** black glass, amber accent, a terminal font (Share Tech Mono), faint scanlines
    and a soft phosphor glow; the Bars visualizer and VT323 in the emulator.
  - **3rd Strike:** charcoal and fight-poster orange, Chakra Petch, the game's art drifting behind
    the chat, Teko in the emulator.
  - **Neon Tokyo:** midnight indigo, hot pink and cyan, Exo 2, neon waves, Orbitron in the emulator.
  - plus **Discord** and **FightCord Neon** as before.
  A Look sets the theme's colours, accent and font, and the animated background and emulator font to
  go with it (untick "Also set the background and emulator font" to keep yours). The fonts come free
  from Google Fonts and load only when picked; they're in the theme's Font list too. Theme codes and
  the welcome screen know the new looks.

## 2.10.0

- **Rankings, Replays, Events and Profile inside Fightcade.** The channel banner's buttons open one page
  with four tabs instead of fightcade.com:
  - **Rankings:** the game's leaderboard (100 at a time), you highlighted, search and "Jump to me";
    a row opens that player's profile, a name the scout card;
  - **Replays:** recent matches (All / Mine / Friends / Top 100) with **Watch**, which plays them in
    Fightcade;
  - **Events:** this game's tournaments first, with countdowns, the reminder bell and Info;
  - **Profile:** Fightcade's rank, matches and hours, your leaderboard spot, your record and
    characters, your ELO trend; for others Challenge / Head-to-head / Notes. Fightcade's own
    right-click **Profile** opens it too (in game channels).
  Each tab keeps a link to fightcade.com.
- **A new VS screen:** the game's art behind it, both halves in the players' rank colours, the
  character they played against you last time, and your record vs them and tonight. The result
  screen shows both characters ("Akuma vs Chun-Li").
- **Characters on Discord:** your status reads "You (B · Akuma) 3 - 1 Rival (D · Yang)", with the score
  straight from the emulator (instant). Settings → Discord status → **Show characters**.
- **Matchup notes:** Stats → Analytics → **Matchups** lists every character you've faced with your record;
  click one to write a note. When the emulator shows your opponent picked them, a card with your record
  and note waits in the lobby. The challenge card links to it.
- **Gentler on Fightcade's servers:** one request at a time (at most ~3 a second), Fightcade's own
  "retry after" respected, and what you click on waits out a slow-down instead of failing.

## 2.9.0

- **A calmer lobby.** The member list moves to the left of the chat (Settings → Member list → **Side**
  puts it back on the right), one line per player:
  - country, ping and Wi-Fi moved to the hover card (**Details under names** brings the second line back);
  - the filter chips are one **Filter** button (ranks, < 100 ms, My region) with a count, next to the sort;
  - Fightcade's **Playing** list folds away; click "Playing" to open it (remembered);
  - the leaderboard `#12` next to names is off by default (your ⚔ record with people stays).
- **Icon buttons in the channel banner:** Stats, Rankings, Replays, Events and Profile are small icons
  with their names in the tooltip.
- **Goals at a glance.** Tonight's record and your goals are one strip in the top bar: the record, your
  win streak (from 2 in a row), and a thin bar per goal that pulses when it moves and flashes green
  when it's done.
- The hover card opens on whichever side of the list has room.

## 2.8.0

- **A music visualizer.** Settings → Appearance → Animated background → **Music visualizer**. It moves with
  your background music, behind the chat, in your theme colours. Three looks:
  - **Bars:** frequency bars rising from above the message box, bass in the middle.
  - **Wave:** a glowing neon curve of the music.
  - **Pulse:** a ring that swells with the bass, with particles that rush on the beat.
  It finds the kick drum: the bars jump and the floor lights up, the wave swells, the ring sends out
  a shockwave. It evens out quiet and loud tracks and any music volume, rests when no music plays,
  and pauses in matches and when Fightcade isn't in front. The Music settings link to it.
- **Frame rate:** the visualizer runs at your screen's refresh rate (up to 144 Hz), or at 60 / 30 fps
  if you'd rather it used less of your computer.
- With an animated background on, hovering a chat message gives it a soft see-through tint instead of
  a dark box.
- With Animations off, the neon particles stand still too.

## 2.7.0

- **Your style in the emulator.** Settings → Appearance → Emulator overlay (off until you turn it on).
  The bar with the names and score at the top of your matches, and the spectators panel, are drawn in
  Fightcord's style, in your theme colour. Fightcade's rank badges and flags stay.
- **Pick the emulator's font.** Twelve fonts for the names, the score and the chat in your matches:
  your theme font, Fightcade's own, and pixel, arcade, terminal, esports and sci-fi fonts (Press Start 2P,
  Pixelify Sans, Silkscreen, VT323, Teko, Russo One, Chakra Petch, Orbitron, Audiowide, Exo 2). Each card
  shows a preview, and the big one shows exactly what the emulator will draw. The fonts come free from
  Google Fonts (open licence); Fightcord turns the one you pick into the emulator's bitmap font.
- How: Fightcade's emulator draws that bar from image and font files in `emulator\fbneo\ui`. Fightcord
  keeps Fightcade's originals and puts them back when you turn it off or uninstall. It never writes while
  a match is running, and the emulator itself isn't changed. Only you see it.

## 2.6.0

- **Live from the emulator.** Fightcade's emulator writes the running match to small files for stream
  overlays (`emulator\fbneo\fightcade`). Fightcord now reads them:
  - The **OBS overlay** score updates the moment a game ends (it used to be every 15 seconds), and
    shows both characters under the names.
  - **Characters in your stats.** Every set remembers which character you and your opponent played
    the most. They show in your sets list, as "your record against each of their characters" on a
    head-to-head, as By your character / By their character in Analytics, and on the challenge card
    ("3–2 · Chun-Li", what they played against you last time).
  - Sets whose result Fightcade didn't report get their score from those files too.
  Sets from before 2.6 have no characters. This works for FBNeo games (most of Fightcade).

## 2.5.0

- **A new login screen.** Fightcade's log-in screen gets an "attract mode" makeover. Game art slowly
  pans and cross-fades behind it (your own games first) under a neon tint, and the FightCord mascot
  floats above a sleek card. The card is Fightcade's own form, restyled, so logging in works exactly as
  before. If you've logged in before, it says **Welcome back** with your rank badge and last session.
  It remembers only that account's name and avatar, nothing else. Settings → Appearance → Login screen
  (Background art: your games / popular / off).
- **Discover, made for you.** New rows on the Discover home:
  - **Friends playing now**, with Watch.
  - **Rivals online:** people you've played in the last 30 days who are free now, with your record
    and a Challenge button.
  - **Events this week:** Fightcade's tournaments with Today / Tomorrow labels, countdowns and
    reminder bells. Your games come first.
  Each row has its own switch. Your games tiles now also show your rank badge, ELO and how far you are
  to the next rank.
- Goal pop-ups now wait until you've logged in.

## 2.4.0

- **Updates from inside Fightcade.** When you open Fightcade, Fightcord checks for a new version and
  installs it before it loads, so you're on the newest Fightcord in that same start. The splash shows
  "Updating Fightcord…". It gives up quietly when you're offline or the connection is slow.
- **No more installer for updates.** Updates now also carry the Discord-status library and remove
  modules Fightcord no longer has. After the first install, nobody needs to download anything from
  GitHub again.
- **Restart when it suits you.** If Fightcade stays open and an update arrives, a green button
  appears at the bottom of the left rail, and the pop-up has a **Restart now** button. It never
  restarts during a match.
- **What's new, in the app.** Settings → Updates shows these release notes, instead of pointing to
  the GitHub release page.
- Updating from 2.3.x: this one arrives the usual way (restart once); from then on updates install
  as Fightcade starts.

## 2.3.1

- **Fightcade's own rank badges.** Everywhere Fightcord shows a rank now uses Fightcade's badges
  (?, E, D, C, B, A, S) instead of coloured letters. That includes the scout and challenge cards,
  Find a match, the member list's group headers, the VS and rank-up screens, Discover, Stats and the
  OBS overlay. Name colours and charts now use the same colours as the badges.
- **Icons instead of emoji.** The trophy, swords, fire, eye, stars, warning, Wi-Fi / VPN and other
  emoji used as icons are now clean line icons that follow your theme colours. This covers the
  right-click menu and the emoji button by the chat box too. Emoji you type in chat are untouched.
- Discover's results title no longer shows a genre icon's name ("sword Fighter").

## 2.3.0

- **Find a match.** A new button in the channel header (or `/find`) lists who's free in the channel
  right now, near your rank and on a good ping. People new to you and close rivalries come first.
  Each row has your odds and a **Challenge** button, which uses Fightcade's own challenge, so it asks
  for the FT as usual. Anyone your challenge filters would decline is left out. Settings → Scout &
  challenges → Find a match (highest ping, rank range).
- **Streamer mode.** Ctrl+Shift+H (or `/streamer`) blurs other players' names, avatars and chat
  messages. Your own name and messages stay readable, and your e-mail is hidden. A red LIVE pill
  shows while it's on. Feed and friend pop-ups stay quiet. Fightcade's own text is never changed;
  it's all CSS.
- **Challenge queue.** In streamer mode, or with Settings → Scout & challenges → Challenge card →
  Queue challenges, incoming challenges show one card at a time in the order they came in, with
  "2 more waiting". Nothing pops up mid-match; the first one waiting appears when it ends. Fightcord
  still never accepts or declines anything by itself.
- **OBS overlay.** Settings → Streamer mode → OBS overlay starts a small scoreboard page at
  `http://127.0.0.1:7979/` to add in OBS as a Browser Source. It shows you vs your opponent, ranks,
  the score (updated every 15 s) and tonight's record. It only answers this PC.

## 2.2.0

- **Português (Brasil) e Español.** All of Fightcord (every screen, setting, toast and the welcome tour)
  plus the installer window now come in Brazilian Portuguese and Spanish. **Automatic** follows
  your Windows language; change it in Settings → My Fightcord → Language (applies after a restart).
- **The chat translator follows your language.** New installs translate other players' messages
  into the language Fightcord is in. If you already picked a target language, it's kept.
- Translations are new: if something reads wrong, please open an issue or a pull request
  (`src/i18n-pt.js`, `src/i18n-es.js`).

## 2.1.0

- **Unfinished sets.** The scout card counts how often a player left ranked sets before anyone
  reached the FT ("Left 3 of 12 ranked sets unfinished (2 while behind)"), and the challenge card
  warns when it's 1 in 5 or more, before you accept. It comes from the same recent sets the scout
  card already loads; it can also be disconnects. Settings → Scout & challenges → Unfinished sets.
- **Event reminders.** Fightcade's tournaments (on the home page and in game channels) now remind
  you 30 minutes before they start (15 / 30 / 60) and when they begin, with Open channel and Info.
  Automatic for games you've joined or played lately; ring the bell on any event card to add or
  remove one. `/events` lists what's coming. Settings → Search tab → Event reminders.

## 2.0.1

- **Exact ELO for Fightcade supporters.** Fightcade sends your real ELO to Patreon supporters
  ("Ranked Warrior" and up) when a ranked match starts and ends. Fightcord now uses it: the scout
  card shows the real number (no "~ est."), the Progress chart plots real points, and the result
  screen shows "ELO 1,654 (+12)". Everyone else still gets the estimate from rank + leaderboard spot.
- The harness has `__sim.elo()` and a demo mode for screenshots.

## 2.0.0

A rebuild of the whole thing, plus the biggest batch of new features so far.

**New**
- **Rank & ELO history:** Stats → Progress charts your rank, ELO and leaderboard spot per game
  over time, with a RANK UP screen when you climb.
- **Training goals:** wins, sets, beating higher ranks, minutes played, win rate, streaks; per
  day, session or week. Shown in a progress ring next to tonight's record, in your profile popout
  and in a session summary.
- **Match analytics:** Stats → Analytics breaks your results down by opponent rank, rank gap,
  ping, hour of day, weekday, set length and game, with a tilt check (and an optional "take a
  break?" nudge).
- **Lobby feed:** the Feed button in every channel: joins, matches you can watch, upsets, win
  streaks, top-100 players arriving, and your friends.
- **Welcome screen & tour** on first start, and "What's new" after an update.
- **Settings 2.0:** search across all settings, Lite / Full / Competitive profiles, per-section
  reset, backup & restore to a file, and a Diagnostics page with "Copy debug info".
- **Safe mode:** hold Shift while Fightcade starts to skip Fightcord.

**Better**
- One shared core instead of 24 separate plugins: one timer, one page watcher and one Fightcade
  API client with shared caching and back-off. Much lighter while you sit in the lobby, and
  nothing runs while Fightcade is minimised.
- One design system: the same buttons, cards, toasts and icons everywhere, matching your theme.
- A module that crashes is switched off on its own and tells you, instead of breaking the rest.
- Settings save in the background (no more stutter when changing the theme).
- Smaller installer: the Discord-status plugin no longer ships an unused native helper.

**Fixed**
- The chat box being pushed down as chat scrolled with a chat background on.
- Settings blocks being rebuilt several times per change.

## 1.x (private builds)

The versions before 2.0 were shared privately; they're folded together here.

- The Discord theme, Discover search tab, member list, chat extras, translator, `:emoji:`
  shortcodes, font styles, scout card, match screens and Discord status, in one installer.
- Challenge filters, the stats page (with Fightcade history import), friends, player notes & tags,
  the challenge card, channel banner, hover cards, profile popout, right-click menu, notification
  inbox, animated backgrounds, lobby music and the splash screen.
- The Fightcord settings screen (Ctrl+,) and in-app updates from GitHub Releases.
- 1.1.1: challenge hooks no longer stack up over time; the music volume no longer sticks at 0;
  the installer refuses to run while Fightcade is open.
