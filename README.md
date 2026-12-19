# ⚡ Chore Quest

**Grind chores. Earn XP. Unlock loot.**

A family chore tracker, styled like a video game, that runs as an installable Android web app (PWA).
Parents log chores from their phones; the player (the kid) gets an instant push notification,
taps it, and watches an XP bar fill up, with confetti and fanfare when a reward unlocks.

| Player | XP drop | Reward unlocked | Parent | Loot ladder |
|---|---|---|---|---|
| ![Player home](docs/screenshots/player-home.jpg) | ![XP drop](docs/screenshots/xp-drop.jpg) | ![Reward unlocked](docs/screenshots/reward-unlocked.jpg) | ![Parent award](docs/screenshots/parent-award.jpg) | ![Loot ladder](docs/screenshots/loot-ladder.jpg) |

## How it plays

- **Parents** tap a chore (or "Something else"), adjust the XP, add an optional shout-out, and hit **Award**.
- **The player** gets an [ntfy](https://ntfy.sh) push: `+10 XP! Dishes`, or `🏆 REWARD UNLOCKED` when a reward is reached.
  Tapping it opens Chore Quest, which plays the **XP drop**: tap to collect, the bar fills, and reward checkpoints
  burst as it passes them. If the app is already open, the drop plays live.
- **Rewards (the loot ladder)** each have an XP cost, for example 50 XP for dessert, 100 for screen time, 200 for pizza night.
  - When the player has enough XP, they can **claim** a reward. Its cost is subtracted and any leftover XP carries over
    toward the next one. (Rewards are repeatable: after cashing in dessert at 50, dessert is the next goal again.)
  - Or they can **keep grinding** to reach a bigger reward. The claim screen shows what saving up would get them.
  - Claiming pings the parents (optional) and shows up under **Loot → To deliver** until a parent taps **Delivered**.
- Parents can **undo** a mis-logged chore or cancel an undelivered claim (XP is refunded) from the **Log** tab.
- Rewards get game-style rarities by rank: Common, Rare, Epic, Legendary, Mythic.

## How it works

```
Parent phone ──(SpacetimeDB procedure: award_points)──► SpacetimeDB (Maincloud)
                                                          │ 1. saves XP in a transaction
                                                          │ 2. HTTP POST to ntfy.sh
                                                          ▼
Player phone ◄──── realtime subscription (app open) ──────┘
     ▲
     └──── ntfy Android app push ──► tap ──► https://…/chore-quest/?celebrate=<id> ──► XP drop
```

- **Front end:** React + Vite PWA in `src/`, hosted on GitHub Pages by `.github/workflows/deploy.yml`.
- **Back end:** a SpacetimeDB TypeScript module in `spacetimedb/src/index.ts`.
  - Every table is **private**. Phones read data through per-device **views** that return nothing unless the device
    has joined the family with the parent PIN.
  - Actions that notify (`award_points`, `claim_reward`, `send_test_notification`) are **procedures**, so they can make
    the ntfy HTTP call after the database transaction commits.
  - Wrong PINs are rate-limited: 8 misses in 15 minutes locks joining for 15 minutes.
- **Notifications:** the module posts JSON to ntfy. Each family gets two random, unguessable topic names
  (one for the player, one for parents), created during setup.

## Setup

### 1. Publish the database to SpacetimeDB Maincloud

You need the [SpacetimeDB CLI](https://spacetimedb.com/install) **2.19 or newer** (`spacetime version upgrade`)
and [Node.js](https://nodejs.org) 22+.

```bash
spacetime login                       # opens a browser to sign in to spacetimedb.com
cd spacetimedb && npm install && cd ..
spacetime publish                     # uses spacetime.json: database chore-quest-ckeoox on maincloud
```

The database name lives in `spacetime.json` and `.env.production`. If you change it, change both.

### 2. Host the app (GitHub Pages)

1. In the GitHub repo, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main` (or run the **Deploy to GitHub Pages** workflow). The app appears at
   `https://<your-user>.github.io/chore-quest/`.

GitHub Pages on a free account requires a public repo. Nothing secret is in the code: the PIN, topics and data
live in the database, which only linked devices can read.

### 3. First run (a parent's phone)

Open the app link in Chrome. You'll see **Start a new quest**: enter the player's gamertag, your name, and a parent PIN.
Whoever does this first becomes the first parent, so do it right after publishing.

Then tap Chrome's menu → **Install app** (or **Add to Home screen**).

### 4. The player's phone

1. Open the app link in Chrome, choose **PLAYER**, and enter the parent PIN once to link the phone.
2. **Install app** from Chrome's menu. This matters: with the app installed, tapping a notification opens it
   straight into the XP drop instead of a browser tab.
3. Follow the **Get pinged when you earn XP** card: install **ntfy** from Google Play, tap **Open in ntfy**,
   tap **Subscribe**, then **Send test alert**.

### 5. Other parent(s)

Open the link, choose **PARENT**, enter your name and the PIN. To hear about claimed rewards, subscribe to the
parent channel under **Settings → Parent alerts**.

## Tips & troubleshooting

- **Notification opens Chrome instead of the app:** make sure the app is installed (from Chrome's menu, not just a
  bookmark). On some phones: Android Settings → Apps → Chore Quest → **Open by default** → allow supported links.
- **Notifications arrive late:** in ntfy, open the subscription → settings → enable **Instant delivery**, and exclude
  ntfy from battery optimization.
- **"Open in ntfy" does nothing:** in ntfy tap **+** and paste the topic shown under the button.
- **New phone / cleared browser data:** the device's sign-in lives in browser storage. Just join again with the PIN,
  and remove the old device under **Settings → Linked devices**.
- **More private notifications:** anyone who knows a topic name can read its messages (they're random 20-character
  names, so nobody will guess them). For extra privacy, reserve the topics with an ntfy account and publish with
  an access token: `NTFY_TOKEN=tk_... spacetime publish`. Or run your own ntfy server and set it under
  **Settings → Advanced**.

## Development

```bash
npm install
(cd spacetimedb && npm install)
spacetime start                                            # local SpacetimeDB on :3000
spacetime publish --server local --module-path spacetimedb chore-quest-dev
cp .env.example .env.development.local                     # then set:
#   VITE_SPACETIMEDB_HOST=ws://localhost:3000
#   VITE_SPACETIMEDB_DB_NAME=chore-quest-dev
npm run dev
```

After changing `spacetimedb/src/index.ts`, regenerate the client bindings and republish:

```bash
npm run spacetime:generate
spacetime publish
```

Project layout:

```
spacetimedb/src/index.ts   tables, reducers, procedures (ntfy), views
src/data.tsx               subscriptions + typed actions
src/screens/               Setup, Join, Player, Parent
src/components/            XP bar, celebration overlay, ntfy setup, UI bits
src/lib/                   sounds (Web Audio), confetti, launch links, storage
src/module_bindings/       generated by `spacetime generate` (don't edit)
```

Fonts: Lilita One and Nunito (SIL Open Font License), bundled via Fontsource. Sounds are synthesized in the browser.
