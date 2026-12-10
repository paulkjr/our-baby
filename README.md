<p align="center"><img src="docs/screenshots/showcase/hero.jpg" alt="Our Baby: a calm, private baby log for the whole family, on your own server" width="100%"></p>

# Our Baby

**A calm, private baby log for the whole family, on your own server.** One tap for a feed, a nap or a diaper, and everyone you invite sees it straight away: both parents, Abuela, the nanny.

It runs on your own machine with Docker and keeps everything in one small database you own. It signs in with Face ID or a fingerprint and opens like an app from the Home Screen. If you have Home Assistant and an Owlet Smart Sock, it can show the sock's live readings next to your log too.

<table>
<tr>
<td width="44%"><img src="docs/screenshots/01-home.png" alt="Our Baby home screen: next nap and feed estimates, time since the last feed and diaper, quick log buttons"></td>
<td valign="top">

### The whole family, one calm log.

- **One tap** for a bottle, a breastfeed (it remembers the next side), a nap or a diaper
- **Next up**: when the next nap and feed are likely, and how it worked that out
- **Everyone in sync**: parents, grandparents and caregivers, each entry shows who logged it
- **Sleep analytics**: day, week and month, naps and nights
- **Journal and calendar**: everything in order, plus your own plans
- **Face ID and fingerprint sign-in**, nightly backups, a demo mode for before the baby arrives
- **Owlet Smart Sock via Home Assistant**, optional: live heart rate and oxygen on the Sleep screen

</td>
</tr>
</table>

## See it

<table>
<tr>
<td width="33%"><img src="docs/screenshots/03-feeding.png" alt="Feeding screen"></td>
<td width="33%"><img src="docs/screenshots/04-sleep.png" alt="Sleep screen"></td>
<td width="33%"><img src="docs/screenshots/07-journal.png" alt="Journal"></td>
</tr>
<tr>
<td align="center"><b>Feeding.</b> Start the suggested side with one tap, or log a bottle.</td>
<td align="center"><b>Sleep.</b> How long the baby has been awake, and a nap or night timer.</td>
<td align="center"><b>Journal.</b> Every entry in order, and who logged it.</td>
</tr>
</table>

The pictures use the built-in demo mode: a made-up baby, Mila, with a week of sample entries from her parents Alex and Sam.

## Screenshots

Tap a section to open or close it.

<details open>
<summary><b>Logging</b> &nbsp;·&nbsp; <sub>Home, feeding and diapers</sub></summary>

<table>
<tr>
<td width="33%"><img src="docs/screenshots/02-home-today.png" alt="Today and Recent on the home screen"><br><b>Today at a glance.</b> Feeds, sleep and diapers so far, and the latest entries.</td>
<td width="33%"><img src="docs/screenshots/03-feeding.png" alt="Feeding"><br><b>Feeding.</b> The suggested side, bottle amounts, today's totals and the average gap.</td>
<td width="33%"><img src="docs/screenshots/06-diaper.png" alt="Diapers"><br><b>Diapers.</b> One tap for wet, dirty or both; add colour and texture when it matters.</td>
</tr>
</table>

</details>

<details>
<summary><b>Sleep</b> &nbsp;·&nbsp; <sub>Timer and analytics</sub></summary>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/04-sleep.png" alt="Sleep timer"><br><b>Awake for.</b> The ring fills towards the next likely nap. Start a nap or a night with one tap, or add one from earlier.</td>
<td width="50%"><img src="docs/screenshots/05-sleep-analytics.png" alt="Sleep analytics"><br><b>Analytics.</b> Average sleep a day, the longest stretch, nights and naps, compared with the week before.</td>
</tr>
</table>

</details>

<details>
<summary><b>Journal and calendar</b> &nbsp;·&nbsp; <sub>Everything in order</sub></summary>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/07-journal.png" alt="Journal"><br><b>Journal.</b> Day by day, filtered by feeding, sleep or diapers. Tap any entry to fix it.</td>
<td width="50%"><img src="docs/screenshots/08-calendar.png" alt="Calendar"><br><b>Calendar.</b> Day, week, month and year, with the log and your own plans together.</td>
</tr>
</table>

</details>

<details>
<summary><b>Family and sign-in</b> &nbsp;·&nbsp; <sub>Invites, Face ID, settings</sub></summary>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/00-sign-in.png" alt="Sign in with Face ID"><br><b>Sign in.</b> With a password, or with Face ID or a fingerprint once it's turned on for that phone. The little dragon is watching.</td>
<td width="50%"><img src="docs/screenshots/09-more.png" alt="Settings"><br><b>Settings.</b> The baby's profile and birth measurements, family and sharing, invites, backups.</td>
</tr>
</table>

</details>

<details>
<summary><b>Owlet Smart Sock</b> &nbsp;·&nbsp; <sub>Optional, through Home Assistant</sub></summary>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/10-owlet-sleep.png" alt="The Owlet card on the Sleep screen"><br><b>On the Sleep screen.</b> The sock's status next to your own log. Until it's connected, <i>Try the demo</i> shows clearly labelled made-up readings.</td>
<td width="50%"><img src="docs/screenshots/11-owlet-live.png" alt="Live Owlet readings"><br><b>Live.</b> Heart rate, oxygen and the sock's other sensors, every 15 seconds while the page is open.</td>
</tr>
</table>

</details>

## What is in this repository

| Folder | What it is |
|---|---|
| [`apps/web/`](apps/web) | The app: Next.js, React, Tailwind CSS and Node's built-in SQLite. |
| [`apps/web/scripts/`](apps/web/scripts) | `invite-parent.mjs` makes the first parent account (and password reset links); `ha-check.mjs` checks your Home Assistant connection. |
| [`deploy/`](deploy) | `docker-compose.yml`, `env.example` and an example HTTPS `nginx.conf`. |
| [`docs/screenshots/`](docs/screenshots) | The pictures on this page. |

## Quick start

You need a machine that runs Docker: a home server, a NAS, a Raspberry Pi 4 or newer, or a Mac.

```bash
git clone https://github.com/paulkjr/our-baby.git
cd our-baby/deploy
cp env.example .env        # set PUBLIC_ORIGIN, the baby's name, your time zone
mkdir -p data              # the database and nightly backups live here
docker compose up -d --build
```

There is no public sign-up. Make the first parent account with a one-time link:

```bash
docker compose exec app node scripts/invite-parent.mjs
```

Open the link it prints, choose your password, and you're in. From then on, invite everyone else from **Settings → Family & sharing**. If someone forgets their password, a parent can send them a reset link, or you can run the same script with `--reset their@email.com`.

**HTTPS, Face ID and opening it away from home.** Browsers only allow Face ID / fingerprint sign-in on HTTPS with a real host name. Put Our Baby behind the reverse proxy you already use (Nginx Proxy Manager, Caddy, Traefik) or the example in [`deploy/nginx.conf`](deploy/nginx.conf). Then, in `.env`, set `PUBLIC_ORIGIN` to that address and set `TRUST_PROXY=1` and `COOKIE_SECURE=1`.

## Owlet Smart Sock, through Home Assistant

Our Baby never asks for your Owlet password and never talks to Owlet's servers. Home Assistant does that with its community Owlet integration, and Our Baby reads the sock's sensors from your Home Assistant.

1. Set up the Owlet integration in Home Assistant, so the sock's heart rate and oxygen sensors show up there.
2. In Home Assistant, open your profile, then **Security → Long-lived access tokens**, and make one for Our Baby.
3. Add both to `.env`, then run `docker compose up -d`:
   ```
   HA_URL=http://192.168.1.10:8123
   HA_TOKEN=your-token
   ```
   Use an address the Our Baby server can reach; `homeassistant.local` often doesn't work inside Docker.

> **Not a medical device.** The readings are information only, not a diagnosis, and Our Baby raises no alarms. Alarms come from the Owlet app and base station. Our Baby is not affiliated with Owlet.

## What it does

* **Home**: a greeting, the baby's age, estimates for the next nap and feed (with how they're worked out), time since the last feed and diaper, the next breast side, and four quick-log buttons.
* **Feeding**: breastfeeds with a side timer, bottles in ml or oz, formula or breast milk, today's totals and the average gap.
* **Sleep**: an awake-for ring, nap and night timers, past sleeps, and analytics by day, week and month.
* **Diapers**: wet, dirty or both with one tap; colour and texture when you want them; seven days at a glance.
* **Journal and calendar**: every entry in order with filters, and a calendar (day / week / month / year) for the log and your own plans.
* **Family**: invite parents, caregivers and viewers with one-time links. Each entry shows who logged it, and edits from two phones at once don't overwrite each other.
* **Sign-in**: password with "keep me signed in" (60 days), Face ID / fingerprint passkeys, password reset links, sign-in limits against guessing.
* **Demo mode**: try every screen with a sample week before the baby arrives, then tap **Start for real**.
* **Backups**: a copy of the database every night (the newest 30 are kept), plus export and import in Settings.
* **Night theme** for 3 AM feeds, and a Home Screen app on iPhone and Android.

## Requirements

* Docker with Compose on any 64-bit Linux, macOS or Windows machine (or Node 26 and pnpm to run it without Docker).
* For Face ID / fingerprint sign-in: HTTPS with a host name. Plain `http://192.168.x.x` works for everything else.
* For the Owlet readings: Home Assistant with the Owlet integration set up.

## Status

The author's family uses it every day, on iPhones and in the browser, with an Owlet Smart Sock through Home Assistant. It is one person's project: expect rough edges, and please open an issue with what you saw and which phone or browser you used.

## Privacy: what leaves your install

**Nothing.** Our Baby has no accounts with us, no analytics and no outside services. Everything stays in `deploy/data/our-baby.db` on your machine.

| What | Where it goes |
|---|---|
| Your log, photos and accounts | Only your server's `data` folder |
| Passwords | Stored only as hashes; never in logs |
| The Home Assistant token | Stays on the server, never sent to phones |
| Owlet readings | Read from your Home Assistant when the page asks; not stored |

## Develop

```bash
cd apps/web
pnpm install
pnpm dev             # http://127.0.0.1:3000
pnpm test            # 163 unit tests (vitest)
pnpm typecheck
pnpm lint
```

## License and credits

The code is GPL-3.0-or-later, see [LICENSE](LICENSE). **The artwork is not**: the 3D dragon, the app icon, the avatars and the pictures are © paulkjr (paulkmusic), all rights reserved, and may not be reused. Details in [NOTICE.md](NOTICE.md). Not affiliated with Owlet, Home Assistant or Apple.

## 🏆 Credits

* Design, artwork, the dragon and everything else: [paulkjr](https://github.com/paulkjr).
* Our Baby is the sister project of [**Okie Motor**](https://github.com/paulkjr/okie-motor), a search-and-control dashboard for Home Assistant. Its calendar is a port of the Okie calendar.

Enjoying Our Baby? Buy me a coffee, I wanna be a full time DJ/designer ✌️😃 it's paulkmusic bby

👉 **https://ko-fi.com/paulkmusic**
