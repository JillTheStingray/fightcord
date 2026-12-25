# Fightcord

[Website](https://fightcord.pages.dev/) · **English** · [Português (Brasil)](README.pt-BR.md) · [Español](README.es.md)

**Fightcade, but it looks and works like Discord**, plus a stack of tools for competitive players.
One installer, no other downloads, everything runs inside the Fightcade app on your PC.

![A Fightcade channel with Fightcord: Discord-style channel rail, chat and member list](docs/screenshots/channel.png)

> Fightcord is a fan-made, client-side mod. It is **not** made by, affiliated with or endorsed by
> Fightcade or Discord.

> **🤖 Vibe-coded.** Everything here (the mod, the installer, the website, this README) is built by
> describing what it should do to an AI coding assistant (Claude Code), which writes the code. It's
> checked with automated tests and played with in Fightcade before each release, and it's all open
> source, so you can read every line.

## Download

Get **`FightcordSetup.exe`** from the [latest release](https://github.com/XavierJoe03/fightcord/releases/latest),
close Fightcade, run it and press **Install**. That's it: start Fightcade and a short welcome screen
walks you through the rest.

<img src="docs/screenshots/welcome.png" alt="The welcome screen: pick a theme and accent colour" width="720">

- Windows 10 / 11, the regular Fightcade 2 desktop app. No admin rights needed.
- The installer finds Fightcade by itself (Documents, OneDrive, `C:\Fightcade`, or a running
  Fightcade); otherwise press Browse.
- No Fightcade yet? Press **Get Fightcade**: the installer downloads Fightcade's own setup from
  fightcade.com and opens it, then finds Fightcade when that setup closes.
- **"Windows protected your PC"?** The installer isn't code-signed (certificates cost money), so
  SmartScreen warns about it the first time: **More info → Run anyway**. Some antivirus programs
  are wary of new unsigned installers too: Malwarebytes, for one, may quarantine it as
  "MachineLearning/Anomalous", which is an AI guess rather than a known threat. Restore it from
  quarantine if you trust it, or build it yourself from this repo (see below).
- **Updates** happen inside Fightcade: when you open it, Fightcord checks this repo's releases and
  installs a new version before it loads (verified by checksum). You never need to come back here or
  run the installer again. If Fightcade stays open for days, a green button in the left rail offers a
  restart once an update is ready, and Settings → Updates shows what's new.
- **Backups:** once a day Fightcord backs up your settings and match history on your PC (Settings →
  Backup & restore), and keeps the last 7.
- **Uninstall:** run the installer again → Uninstall. Your settings are kept in a backup folder.

### Linux (beta)

Fightcade for Linux (the official tarball) runs the same Electron app, so Fightcord works there
too. Linux support was contributed by [lordra9-svg](https://github.com/lordra9-svg) and is new: if something
doesn't work, please [open an issue](https://github.com/XavierJoe03/fightcord/issues). Download **`fightcord-<version>-linux.tar.gz`** from the [latest release](https://github.com/XavierJoe03/fightcord/releases/latest), then:

```sh
tar xzf fightcord-<version>-linux.tar.gz
cd fightcord-<version>-linux
./install.sh --install
```

The script finds Fightcade (or takes `--root=<folder>`), closes nothing behind your back, keeps the
previous setup in `fightcord-backup/`, and uninstalls with `./install.sh --uninstall`
(`--restore` puts the previous setup back). Updates still arrive inside Fightcade.

The **Flatpak** build is read-only and cannot take mods yet: `install.sh` explains this instead of
failing halfway. See [docs/LINUX.md](docs/LINUX.md) for the Flatpak status, what differs on Linux
(emulator detection and Discord status are ported; the 3rd Strike fight-stats reader and the names in
the game picture are Windows-only for now) and how to build the Linux release.

## What you get

**The look**
- **New in 4.0: a match panel beside the chat.** You and tonight's sets, Find a match, your goals, the live
  matches and a scout card on the right of every game channel; after a set, the result with Rematch on top.
  Ctrl+K finds any game, player, message, lobby or setting, and Ctrl+/ lists the shortcuts. A sharper look of
  its own with the new Arena look. Settings → Appearance → Layout still has 3.0 and Classic.
- **New in 4.0: combo trials for 3rd Strike.** In the game hub's Trials tab: build a combo from your character's
  moves or record it, practise it in Fightcade's training mode with the steps on screen (both characters are
  picked for you), and see why an attempt dropped (early, late, missed, a different move). Show me plays it once
  first. Share yours in the Community list.
- **New in 3.0: a layout like today's Discord.** A title bar that shows where you are, your own panel
  at the bottom left (voice chat, music, settings), a roomier chat, three densities and smoother
  animations (Full / Subtle / Off). Settings → Appearance → Layout brings back Classic.
  3.3 adds settings in a floating window, rounder buttons, springier pop-ups, pages that slide in and
  stats that count up.
- A Discord-style theme: Dark, Ash, Onyx, Classic grey or FightCord Neon, any accent colour, your own
  picture or GIF behind the whole window (it keeps the text readable), or your own colours in the theme editor.
- A Discord-style channel rail, member list (grouped by rank, with ping, Wi-Fi/VPN warnings and
  leaderboard spots), hover cards, a profile popout and a right-click menu.
- The search tab as a game library, like on a console: your games, popular games, live matches, friends, rivals
  who are free, this week's events and every genre as big cases in a line. Works with your controller or arcade
  stick. Prefer rows of cards? One setting brings them back.
- A new login screen: game art behind a sleek card, the FightCord mascot, and a welcome back with your
  rank and last session.
- Your style in the emulator: the bar with the names and score in your matches in your theme colour, and
  a choice of twelve fonts for it (pixel, arcade, esports, ...), each with a preview.
- A music visualizer behind the chat: bars, a wave or a pulsing ring that move with your background
  music and punch on every kick.
- A calm lobby: the member list on the left, one line per player, one Filter button, and tonight's
  record with your goals as one strip in the top bar.
- The game's rankings, replays to watch, events and player profiles inside Fightcade, plus a VS
  screen with the game's art, characters on your Discord status and matchup notes per character.
- A matchup guide (3rd Strike, Vampire Savior, Alpha 3, Super Turbo, Garou): how to beat the character
  your opponent plays on the VS screen, and each character's strengths, weaknesses and hard matchups in
  your matchup notes, with their icon. Based on the SuperCombo Wiki.
- Friends and DMs (3.6): friend requests between Fightcord players, then DMs that keep their history
  (pictures and GIFs too), voice calls and Challenge from the DM. Message requests from everyone else.
  Use the same Fightcord on several PCs with a link code (friends don't have to add you again).
- Looks in one click: Arcade CRT, 3rd Strike and Neon Tokyo set the colours, font, background and
  emulator font together.
- A calm, one-row channel header, our own rank icons everywhere ranks show, and real system logos
  in Discover.
- Private lobbies, like a Discord server: invite-only, with a chat that keeps its history, a member
  list with Challenge, a voice room for up to 8 and, since 3.0, a picture and banner, moderators,
  reactions, replies, pins, events and a leaderboard.
- Pictures, GIFs, clips and audio files in the chat for Fightcord players: paste, drop or click +, and
  they wait as tiles in the message box like on Discord (mark as spoiler, rename, remove; Enter sends).
  Favorite GIFs and send them again from the GIF button.
- Messages with several lines: Shift+Enter opens a taller message box, sent as one message everyone sees.
- A welcome for new Fightcord players: a line in your chat when someone in your channel just got it.

> **On Fightcord 2.18 or older?** Automatic updates stopped working in late October 2026 (a change on
> GitHub's side). Download and run [FightcordSetup.exe](https://github.com/XavierJoe03/fightcord/releases/latest/download/FightcordSetup.exe)
> once; from 2.19 on, updates arrive by themselves again.
- Profiles for Fightcord players (status, About me, banner, badges) on Discord-style profile cards
  (3.2: game-art banner, status bubble, a Message @name box), a member list with each player's status
  under their name, search, folding groups and a one-click challenge, and setup codes to share your look.
- Edit your profile like Discord (3.7): your own avatar and banner (GIFs too), two theme colours, an avatar
  frame and pronouns, seen by other Fightcord players everywhere they see you, signed with your Fightcord ID.
- Match result cards (3.7): the end-of-set line becomes a scoreboard with both characters, the score,
  Watch replay, Rematch and Copy link.
- Chat: mentions, timestamps, link previews, jump to present, `:emoji:` shortcodes, font styles, and
  automatic translation of incoming chat.

| | |
|---|---|
| ![The Discover page: your games and live matches to watch](docs/screenshots/discover.png) | ![Settings: profiles and every module on one screen](docs/screenshots/settings.png) |
| ![Discover made for you: friends playing now, rivals online, live matches](docs/screenshots/discover-foryou.png) | ![The login screen: the mascot and a welcome back](docs/screenshots/login.png) |

**For competitive players**
- **Scout card:** your opponent's rank, ELO, win odds and your head-to-head, the moment they
  challenge you. ELO is exact for Fightcade Patreon supporters (Fightcade only sends it to them),
  estimated from rank and leaderboard spot for everyone else. It also warns when someone often
  leaves ranked sets unfinished.
- **Challenge filters:** warn about or auto-decline challenges by ping, Wi-Fi / VPN, country,
  set length, rank, players you haven't met, or a block list.
- **Find a match:** one button lists who's free right now near your rank, on a good ping, new to
  you or close in your head-to-head, with your odds and a Challenge button.
- **Match screens, arcade style (3.1):** a VS screen with both characters, your most-used picks and a face-off of rank, ELO, head-to-head and your odds; YOU WON! / YOU LOST! with the set game by game and your ELO and rank bar moving; tonight's record in the channel header.
- **Stats:** your history, head-to-heads, streaks, and a share card.
- **Rank & ELO history:** a chart of your rank over time per game, and a celebration when you rank
  up.
- **Training goals:** "win 5 sets", "beat 3 A-ranks", "play an hour"… tracked live, with a
  session summary.
- **Match analytics:** win rate by opponent rank, ping, hour of day and set length, plus a tilt
  check.

| | |
|---|---|
| ![An incoming challenge with the scout card: ELO, win odds, head-to-head](docs/screenshots/scout.png) | ![Training goals next to tonight's record](docs/screenshots/goals.png) |
| ![Rank & ELO history](docs/screenshots/progress.png) | ![Match analytics](docs/screenshots/analytics.png) |

**Private lobbies** (new in 2.14, upgraded in 3.0)
- Your own **invite-only lobby, like a Discord server**: the **+** under your game channels creates one
  or joins one with an invite code. Only people with the code, and Fightcord, can get in.
- A **chat that keeps its history**, a **member list** (online, away, in a match, in voice) with
  **Challenge** (Fightcord gets you both into the lobby's game channel), and a **voice room** for up to 8.
- The owner can rename the lobby, change its game, make a new invite code or remove someone (everyone
  else gets a new key, so they can't read anything new).
- **New in 3.0:**
  - **Your lobby's look:** a picture or emoji, a banner and a colour, a description, and a welcome
    message that new members see once.
  - **Moderators** who can remove, mute and rename members, pin messages and plan events.
  - **Reactions, replies and pinned messages**: point at a message for the toolbar.
  - **Events** with Going / Can't make it and a reminder before they start.
  - **A leaderboard:** sets between members in the lobby's game count by themselves, and the top
    player is King of the lobby.
- **New in 4.2:**
  - **Tournaments:** 3 to 16 players, single elimination. The bracket fills itself from the sets you play,
    and your next match waits on the lobby's Home with a Challenge button.
  - **Polls:** a question with 2 to 6 answers, in lobbies and group DMs.

![A private lobby: channels and the voice room on the left, the chat, and the member list](docs/screenshots/lobby.png)

**Social**
- **Voice chat with your opponent** during a set, for Fightcord players: off until you turn it on,
  both players have to join, voice-activated with **Ctrl+Shift+M** to mute even inside the emulator.
- **See who has Fightcord:** an F next to their name (green with a mic when their voice chat is on).
- **Friends list** with online / match alerts and a Watch button, plus **player notes & tags**.
- **Lobby feed:** joins, matches you can watch, upsets and win streaks in each channel.
- **Event reminders:** a heads-up before Fightcade tournaments for your games start (or any
  event you ring the bell on), with a button to open the channel.
- **Discord status:** shows your game, opponent and match timer on your Discord profile.
- Lobby **music** (bring your own track; none is included).

**Streaming**
- **Streamer mode:** Ctrl+Shift+H blurs other players' names, avatars and chat on screen, keeps
  incoming challenges in a queue (one at a time, none mid-match) and quiets pop-ups that name people.
- **OBS overlay:** a scoreboard (you vs your opponent, ranks, the score, tonight's record) to add
  in OBS as a Browser Source.

| | |
|---|---|
| ![Find a match: free players near your rank, with odds and a Challenge button](docs/screenshots/findmatch.png) | ![Streamer mode: other players blurred, challenges in a queue](docs/screenshots/streamer.png) |

<img src="docs/screenshots/feed.png" alt="The lobby feed: upsets, streaks and matches to watch" width="720">

<sub>Screenshots use made-up players and chat.</sub>

Fightcord (and its installer) speaks **English, Português (Brasil) and Español**. It follows your
Windows language, or pick one in Settings → My Fightcord → Language.

Everything can be switched on or off: **Ctrl+,** opens the settings window (or type `/fightcord`, and
`/help` lists every chat command). The **Lite / Full / Competitive** profiles switch whole groups at once.

## Privacy

Fightcord has no server and no analytics. It only talks to:

| What | Where | When |
|---|---|---|
| Player info, match results, leaderboards | Fightcade's own API (`web.fightcade.com`) | scout cards, stats, the feed, rank history; the same requests Fightcade itself makes |
| Chat translation | Google Translate (`translate.googleapis.com`) | incoming chat lines that aren't in your language, while the translator is on (Settings → Chat) |
| Link previews | YouTube / X / Streamable / Twitch | when a link to them appears in chat |
| Avatars, a font | Gravatar, Google Fonts | like Fightcade does |
| Updates | this GitHub repo | once a day |
| Discord status | the Discord app on your PC | while Discord status is on |
| OBS overlay | a page at `127.0.0.1` that only this PC can open | while the overlay is on (Settings → Streamer mode) |
| "Who has Fightcord" | free public Nostr relays (`relay.damus.io`, `nos.lol`, `relay.primal.net`) | while Fightcade runs, unless you turn off "Show that I use Fightcord": your Fightcade name, hashed, and whether voice chat is on, every few minutes; relays forward it live and don't store it; with "Share my profile" on (the default), also your status, About me, banner game, badges and (3.7) your profile's pronouns, colours, frame and the links to your avatar and banner pictures, signed with your Fightcord ID, when another Fightcord player asks for them; for your first week after installing, also that you're new to Fightcord ("Tell Fightcord players I'm new" turns that off) |
| Player count | free public Nostr relays (`relay.primal.net`, `nostr.mom`, `offchain.pub`, `nos.lol`, `relay.damus.io`) | every few days while Fightcade runs, unless you turn off "Count me" or "Show that I use Fightcord": one anonymous mark that relays keep (a key made only for this, which can't be tied to your name or Fightcord ID, and the time); a new one replaces the old one. Reading the count downloads everyone's marks |
| Community combo trials | free public Nostr relays (`relay.primal.net`, `nostr.mom`, `offchain.pub`, `nos.lol`, `relay.damus.io`) | when you open the Trials tab: the list is downloaded. When you share a trial: the trial and your Fightcade name, signed with a key made from your Fightcord ID secret (not your ID itself), kept by the relays until you take it out. When you clear someone's trial while "Show that I use Fightcord" is on: one anonymous mark, with the same kind of key as the player count |
| Private lobbies | free public Nostr relays (`nos.lol`, `relay.primal.net`, `nostr.mom`, `offchain.pub`, `relay.damus.io`) | for the lobbies you're in, while Fightcade runs: messages, joins, "online" signals, the lobby's pictures and settings, and results of sets between members (for its leaderboard), all encrypted with a key that only exists in the invite code. The relays keep the encrypted messages so you see what you missed; they can't read them. The voice room goes directly between players' PCs, like voice chat |
| Pictures in chat | sending: free Nostr picture servers (Blossom: `blossom.primal.net`, `nostr.download`, `cdn.nostrcheck.me`, `blossom.yakihonne.com`, `blossom.band`), each upload signed with a new throwaway key and copied to a second server; `catbox.moe`, or `uguu.se` (files there are deleted after 3 hours), only when none of them takes it; showing: those servers, catbox, uguu, imgur, KLIPY, Tenor, Giphy, Discord; GIF search: `api.klipy.com` (`tenor.com` if KLIPY can't answer) | what you type in the GIF button's search box goes to KLIPY (or Tenor) after you stop typing, with a random per-install id KLIPY asks for; a picture or audio file is uploaded only when you press Enter to send it (public to anyone with its link); a profile avatar or banner is uploaded the same way when you save it in Edit profile (Blossom or catbox, never uguu, so it does not expire); pictures from those sites load when they show up in the chat (or when you click them, with "Blur them until clicked") |
| Character icons | the SuperCombo Wiki (`wiki.supercombo.gg`) | when the VS screen, a matchup note or Analytics shows a character (the pictures are loaded, nothing is sent) |
| Friends and DMs | the same free public Nostr relays as private lobbies | while Fightcade runs: friend requests, DMs and call signals with the friends and players you write to, encrypted so only the two of you can read them (the relays keep the encrypted DMs so you see what you missed). Your Fightcord ID (a key made on your PC) goes out with "Show that I use Fightcord", so others can send you a request. Calls go directly between the two PCs |
| Voice chat | the same relays for the encrypted handshake, then directly your opponent's PC (STUN: Google / Cloudflare to find a route) | only during a set, only when you both joined |

Settings, notes, friends and match history stay in Fightcord's folder on your PC
(`<Fightcade>\fc2-electron\resources\app\inject\fightcord\`). Settings → Backup & restore saves them
to a file.

## Fair play

Fightcord only changes what you see and click in the Fightcade app. It never touches the
emulator, game memory, inputs or netcode, and it never plays matches or sends, accepts or declines
challenges on its own: challenge filters only decline challenges you told them to.

## FAQ

**Something looks broken after a Fightcade update.** Hold **Shift** while Fightcade starts to open
it without Fightcord (safe mode), then check Settings → Diagnostics, or open an issue with the
"Copy debug info" text.

**Can I use only some of it?** Yes: Settings → My Fightcord switches single modules, or pick the
Lite profile.

## Building it yourself

You need Windows, [Node.js](https://nodejs.org) 18+ and PowerShell (built in). The C# compiler
comes with Windows (.NET Framework 4).

```
powershell -ExecutionPolicy Bypass -File build.ps1
```

This installs the Discord-status library (`rpc/`, npm), syntax-checks everything, runs the tests
and writes `dist\FightcordSetup.exe`. `-Release` also writes the update zip and `latest.json`.

On Linux, `./build.sh` does the same job (no C# compiler needed) and writes
`dist/fightcord-<version>-linux.tar.gz` with `installer/linux/install.sh`; `--release` also writes
the update zip and `latest.json`. See [docs/LINUX.md](docs/LINUX.md).

| Folder | What's in it |
|---|---|
| `src/` | `fightcord-core.js` (the shared core) and every module; `src/tests/` (`node --test src/tests/*.test.js`) |
| `src/dev-harness/` | a fake Fightcade for working on the UI in a browser; see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| `rpc/` | the Discord status plugin |
| `loader/` | the `inject.js` Fightcade runs at startup |
| `installer/` | `FightcordSetup.cs` (WinForms, C# 5), its icon / logo, and its translations (`i18n.json`) |
| `src/i18n-pt.js`, `src/i18n-es.js` | the translations; `node src/tools/i18n-check.js` shows anything missing |
| `docs/` | how it hooks into Fightcade, the installer, every module |

## License

[MIT](LICENSE). Fightcade, Discord and the games shown in Fightcade belong to their owners.

The match screens use the Anton font (SIL Open Font License 1.1, [licenses/OFL-Anton.txt](licenses/OFL-Anton.txt)).
