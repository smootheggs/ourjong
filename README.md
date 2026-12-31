# SlothLynx

A game hall for one tablet or phone, fully offline: mahjong (Hong Kong Old Style, Taiwanese 16-tile
and Japanese Riichi), Rummy Tiles, dominoes (Mexican Train, All Fives) and Tien Gow; chess, go, xiangqi, shogi,
backgammon, Othello, checkers and Yacht; Big 2, Dou Dizhu, Spades, Euchre, Bridge, Skat (and Offiziersskat for two),
Doppelkopf, Gin Rummy, Texas hold'em, Blackjack and Baccarat; and Game Night (helpers for the board games on your
table, and party games to pass around). No account, no ads, no network. Three themes: the green
felt, OLED black and White (or follow the phone), set in Settings.

SlothLynx was called Ourjong until 2.1. The package id (`app.ourjong`), the release tags
(`ourjong-v<version>`), the `@ourjong/*` workspaces and the `ourjong.*` storage keys keep the old
name on purpose: changing them would break updates through Obtainium and saved settings.

## The repository

| Folder | What it is |
| --- | --- |
| `packages/engine` | Mahjong rules (Hong Kong fan, Taiwanese tai and Japanese Riichi han and fu): deal, flowers, claims, riichi and furiten, dora, scoring, payments, bots and the coach. Pure TypeScript, no UI. |
| `packages/night` | Game Night: players, dice, score pad, timer, word packs, Imposter, Who Am I?, Mind Meld (the dial), Fishbowl (three rounds of slips), Crossword Tiles scoring and the Property Tycoon bank. Pure TypeScript. |
| `packages/rummy` | Rummy Tiles: tiles, runs and groups, turns checked as a whole, scoring and three bot levels. Pure TypeScript. |
| `packages/chess` | Chess: every rule (castling, en passant, promotion, repetition, fifty moves), SAN and PGN, opening names, and its own bot at three strengths with a coach. Checked by perft. Pure TypeScript. |
| `packages/xiangqi` | Xiangqi (Chinese chess): every move rule (palace, river, horse legs, elephant eyes, cannon screens, flying general), no-move-loses, perpetual check and repetition, FEN, ICCS, WXF and Chinese notation, and its own bot at three strengths with a coach. Checked by perft. Pure TypeScript. |
| `packages/shogi` | Shogi: drops, promotion (optional and forced), nifu, no mating pawn drop, sennichite and perpetual check, SFEN, USI, Western and Japanese notation, and its own bot at three strengths with a coach. Checked by perft. Pure TypeScript. |
| `packages/backgammon` | Backgammon: legal plays (use both dice, the larger if only one), the bar, bearing off, gammons and backgammons, the doubling cube and matches with the Crawford rule, and its own bot (two-ply at Expert) with a coach. Pure TypeScript. |
| `packages/cardgames` | The card games: Blackjack (shoe, splits, doubles, insurance, basic strategy), Big 2, Spades (partners, nil, bags), Texas hold'em (no limit, side pots, a sit-and-go), Skat (auction, skat, suit/grand/null, matadors) and Offiziersskat, Gin Rummy (best melds, lay-offs, undercuts), Euchre (bowers, going alone, stick the dealer), Bridge (auction, duplicate scoring, Chicago; natural bidding and a sampling declarer), Dou Dizhu (every combination, bombs, springs), Baccarat (punto banco, third-card rules) and Doppelkopf (Re and Kontra, extras). Rules, scoring and bots. Pure TypeScript. |
| `packages/boardgames` | Othello (flips, passes, an iterative-deepening bot that solves the endgame), American checkers (forced and multiple jumps, kings, draws), Chinese Checkers (2, 3, 4 or 6 players, hop chains, long hops, bots at three strengths) and Yacht (scoring and a Monte Carlo bot). Checked by perft. Pure TypeScript. |
| `packages/dominoes` | Dominoes: double-six and double-twelve sets, Mexican Train (trains, markers, doubles to cover), All Fives (the spinner, scoring the ends) and Tien Gow, the Chinese dominoes trick game. Rules, scoring and bots. Pure TypeScript. |
| `packages/cards` | Playing cards for the card games: decks (jokers, doubles, short decks), seeded shuffles, dealing round the table, sorting and names. The faces and backs are drawn in `apps/client/src/ui/cards` (`?preview=cards` shows the deck). |
| `packages/go` | Go: 9×9, 13×13 and 19×19, captures, ko, area scoring with komi, dead-stone estimates, SGF, and its own Monte Carlo tree search bot at three strengths with a coach. Pure TypeScript. |
| `apps/client` | The game itself: React + Vite. Ships as a PWA and inside the Android app. |
| `packages/rooms` | Mahjong rooms for play over a network: seats, bots in empty seats, the rules the host picks, the authoritative game, what each player may see, the message protocol and the plain-WebSocket wire (one JSON frame per event). Runs in Cloudflare, in Node and in a browser (a tablet hosting on the Wi-Fi). |
| `packages/duels` | The two-player board games over a network: one adapter per game (chess, go, xiangqi, shogi, othello, checkers) that the room host and both players run, so every device replays the same moves the same way. |
| `packages/seats` | The tables with hidden hands over a network (every card, tile and dice table): one adapter per game that only the room host runs, the moves as text, bots for empty seats, and each seat's own view (its hand, the others face down, turned so it sits at the bottom). |
| `apps/worker` | SlothLynx on Cloudflare: one Worker serves the website and runs every online table in a Durable Object, at `/room`. Free plan. |
| `apps/server` | The same online game server for Node (WebSockets at `/room`), for hosting it yourself. |
| `android` | A small WebView shell that carries the built game in its APK. Two permissions: INTERNET, for Play Together (the online room socket, the Wi-Fi table's small server `LanServer.kt` and joining another tablet's table `LanClient.kt`), and POST_NOTIFICATIONS, asked for only when a game is put in a bubble (`Bubbles.kt`). One game page (`Table.kt`) serves the full screen and the bubble. |
| `e2e` | Browser smoke tests: the built game driven in Chromium at tablet and phone sizes. |

## Working on it

```
npm ci                                   # exactly what package-lock.json lists
npm test                                 # every workspace's unit tests (CI won't build the APK if one fails)
npm run dev -w client                    # the game at http://localhost:5173
OURJONG_APK=1 npm run build -w client    # the build the APK carries
npm run e2e -w e2e                       # smoke tests against that build
```

The version lives in `apps/client/package.json`; the About screen, the PWA and the APK
(`versionCode` 1.2.3 → 10203) all read it. Bump it for each release.

## Play Together

Mahjong at one table from several devices (the mahjong menu's "Play Together"), and two players
at one board in chess, go, xiangqi, shogi, othello, checkers and backgammon (the host rolls the dice) ("Play Together" in each game's
menu: the host picks the sides, the clock and Go's board size; draw offers, resigning, rematches,
and Go's counting marked and agreed by both), and every table with hidden hands: Rummy Tiles, Dominoes (Mexican Train, All Fives), Tien Gow,
Yacht, Big 2, Spades, Dou Dizhu, Euchre, Bridge, Skat and Offiziersskat, Doppelkopf, Gin Rummy,
Texas hold'em, Blackjack and Baccarat (each device sees only its own cards or tiles; whoever isn't
there when the host starts is a bot; Blackjack and Baccarat players share one shoe and the cards
come out once everyone has bet; dice are rolled by the host; a player who drops out mid-game keeps
their seat for 20 seconds, then a bot plays it until they come back on the same device). Every host speaks the same wire (plain WebSockets
at `/room`), so phones, tablets and browsers mix freely. Each connection has one message budget
(pings included) whichever tables it talks to, a host closes a connection silent for a minute
(every client pings every 15 s), and a room nobody is connected to waits instead of playing on.

- **Online**: through the Cloudflare Worker (`apps/worker`), which is also the website. To set it
  up once:
  1. On Cloudflare (free account): note the Account ID, and make an API token from the
     "Edit Cloudflare Workers" template.
  2. On GitHub, Settings → Secrets and variables → Actions: add the secrets
     `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
  3. Push to `main`: the `site` job deploys and prints the address
     (`https://slothlynx.<subdomain>.workers.dev`). Add it as the repository *variable*
     `SLOTHLYNX_ONLINE_URL` so the APK plays through it, and push again (or rerun the workflow).

  Rooms are four-letter codes; the host can start with bots in any empty seat and picks the rules
  (HK, TW, Riichi) and the turn clock. Settings → Game server can point a device at another
  server, such as `apps/server` on your own machine (`npm ci && PORT=3001 npm start -w
  @ourjong/server`, or the `Dockerfile.server` image, behind HTTPS).
- **On this Wi-Fi**: a tablet with the app hosts (`LanServer.kt`, port 8765) and nothing goes over
  the internet. Phones without the app scan its QR code with the camera and play in the browser,
  served by the tablet. Devices with the app find the table under "Tables nearby" (the host
  announces it with DNS-SD, `_slothlynx._tcp`) or type the address shown under the code, and join
  from the app (`LanClient.kt`, through the `SlothLynxLink` bridge, private addresses only). The
  table only seats pages that reached it by one of the tablet's own addresses (a web page that
  points its own name at the tablet is refused), and it handles 32 connections at most at once. The browser side is tested end to end with
  `e2e/tools/lan-relay.mjs` standing in for the app.

## The bubble

Inside the app (Android 11 and later), every table's links have "Bubble" (mahjong: in its menu): the
game floats in a bubble over other apps, the same game as on the full screen. Android needs the
notification permission (asked the first time) and bubbles switched on for SlothLynx; the app
offers the settings page when they are off. Rummy Tiles also has a bubble button on the table,
beside quick chat.

## Releases

Every push to `main` builds the APK on GitHub Actions (`.github/workflows/android.yml`). With
the `SLOTH_KEYSTORE_B64` and `SLOTH_KEYSTORE_PASSWORD` secrets set (and `SLOTH_KEY_ALIAS` if your
key's alias isn't `slothllama`), the APK is built unsigned, so Gradle and the libraries it fetches
never see the key, then the `sign` job (in the `release` environment, running no build tools)
signs it, and it is published as a release (`ourjong-v<version>`) for Obtainium. Without them CI
makes the debug build (SlothLynx Dev) and publishes nothing. The website deploy uses wrangler
from `apps/worker/deploy`'s own lock file, and only its deploy step sees the Cloudflare token.

## Getting the app and updates

Anyone can install the newest signed APK from
`https://github.com/smootheggs/ourjong/releases/latest/download/SlothLynx.apk` (the repo must be
public). Settings › About shows a QR code to that link, so someone at the table can scan it from
your screen. The app asks GitHub's releases once a day (and on "Check now" in About) whether a
newer version is out; if so, the hall shows "Update to …" and About a download link, which opens
in the browser, so Obtainium is optional. The web version is always the newest and doesn't check.

## Foldables

The Galaxy Z Fold screens are tested: the cover screen (about 360×840 CSS px) and the inner screen
both ways (984×1092 and 1092×984), in `e2e/tests/fold.spec.ts`. On the cover, your mahjong hand
takes two rows of bigger tiles. The app ignores the phone's font-size setting, since the tables
size their text to the screen themselves.
