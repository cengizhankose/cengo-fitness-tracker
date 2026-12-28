<p align="center">
  <img src="docs/assets/cover.webp" alt="Cengo Cut: today's session, the rest timer during a superset, and weekly progress on three phones" width="100%">
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-1c1f26?logo=react">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-1c1f26?logo=typescript">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind-4-1c1f26?logo=tailwindcss">
  <img alt="Installable PWA" src="https://img.shields.io/badge/PWA-offline-c6f135">
  <img alt="Convex sync, optional" src="https://img.shields.io/badge/Convex-optional-1c1f26">
</p>

# Cengo Cut

A personal training app for your phone. It tells you what to lift next, logs a set in a tap or two and works offline.

It follows one plan for losing fat while keeping muscle: gym sessions, easy runs and Friday football. You make it yours by editing one JSON file.
It installs from the browser. The interface is in Turkish; exercise names stay in English.

<sub>Every number in the screenshots is made-up demo data.</sub>

## In the gym

<table>
  <tr>
    <td width="33%"><img src="docs/assets/session.webp" alt="Workout screen with one exercise, its target, weight, reps and effort"></td>
    <td width="33%"><img src="docs/assets/list.webp" alt="Exercise list of the running session, grouped into supersets"></td>
    <td width="33%"><img src="docs/assets/summary.webp" alt="Session summary with duration, sets, volume and new records"></td>
  </tr>
  <tr>
    <td valign="top"><b>One exercise at a time.</b> Target, last time and the next set. Saving is always at the bottom.</td>
    <td valign="top"><b>Supersets that flow.</b> Members follow each other without rest; the timer starts when the round is done.</td>
    <td valign="top"><b>A clear ending.</b> Duration, volume, records and the change since last time.</td>
  </tr>
</table>

- The rest timer survives a reload, and the last set can be corrected while it runs.
- A new heaviest weight or best estimated 1RM is marked as a record straight away. For bodyweight and timed exercises, it is the most reps or the longest hold.
- You can leave mid-workout and come back. Every set is saved as you log it, and the session clock keeps running.

## Knows when to push and when to back off

<table>
  <tr>
    <td width="33%"><img src="docs/assets/recovery.webp" alt="Today screen suggesting 10 percent lighter weights, with sleep, HRV and resting pulse as reasons"></td>
    <td width="33%"><img src="docs/assets/exercise.webp" alt="Deadlift detail with the next target, last and best set, and a weight chart"></td>
    <td width="33%"><img src="docs/assets/coach.webp" alt="A run in the history with a coach comment, splits and pulse"></td>
  </tr>
  <tr>
    <td valign="top"><b>Reads your recovery.</b> It shows the reasons, and one tap brings the normal plan back.</td>
    <td valign="top"><b>Picks the next weight.</b> It goes up when the last one was easy.</td>
    <td valign="top"><b>Shows a coach's note.</b> Garmin runs appear with their splits; an outside script can add a written comment.</td>
  </tr>
</table>

| What happened | What it suggests |
|---|---|
| Target reps reached at an effort (RPE) of 7 or below | One step up in weight, or in reps or seconds without weight |
| Anything else, or no effort logged | The same again |
| Three hard sessions in a row (missed reps, or RPE 9 and up) without a new best | About 10% lighter, with the reason |
| One poor signal this morning: sleep, HRV or resting pulse | No increases today |
| Two or more poor signals | About 10% lighter today |

Signals are compared with your own last 28 days. Without data for today, the plan stays as it is.

## The rest of the week

<table>
  <tr>
    <td width="33%"><img src="docs/assets/plan.webp" alt="The training week as one list, with finished days marked"></td>
    <td width="33%"><img src="docs/assets/history.webp" alt="History with one line per day, grouped by week"></td>
    <td width="33%"><img src="docs/assets/nutrition.webp" alt="Calories and protein left today, meals and the last seven days"></td>
  </tr>
  <tr>
    <td valign="top"><b>Plan.</b> Seven days in one list.</td>
    <td valign="top"><b>History.</b> One line per day; tap to see the sets.</td>
    <td valign="top"><b>Food.</b> What is left today, from <a href="https://github.com/cengizhankose/kaloli-bot">kaloli-bot</a>.</td>
  </tr>
</table>

Progress shows weekly sets per muscle group against the plan, body weight, recovery, waist and photos.
Maintenance calories appear only once there are enough weigh-ins and complete food days to support a number.

## Quick start

You need [Bun](https://bun.sh).

```bash
git clone https://github.com/cengizhankose/cengo-fitness-tracker.git
cd cengo-fitness-tracker
bun install
bun run dev        # http://localhost:5175
```

That is the whole app: no account and no server. Garmin and food data need the optional sync below.

To install it on a phone, serve the build over HTTPS, open it and choose **Add to Home Screen**.

### Make it yours

The plan lives in one file, [`src/data/plan.json`](src/data/plan.json): the week, sessions, starting weights, run rules, food targets and supplements.
Its shape is typed in [`src/types/plan.ts`](src/types/plan.ts). `src/lib/plan.test.ts` checks the current plan, so update it together with the file.

## How the data flows

```mermaid
flowchart LR
    U([You]) -->|sets, weight, checks| A[Cengo Cut<br/>on the phone]
    A <-->|optional sync| C[(Self-hosted<br/>Convex)]
    G[Garmin Connect] -->|bridge script| C
    K[kaloli-bot] -->|bridge script| C
    C -->|activities, sleep, meals<br/>read-only| A
```

- **The phone comes first.** The app reads and writes locally; sync catches up when there is a connection.
- **Photos never leave the device** through sync. A backup file you export does include them.
- **Backups** are plain JSON. Settings can export one, preview it before restoring and undo a restore.

### Optional sync

1. Run a [self-hosted Convex](https://docs.convex.dev/self-hosting) backend and copy `.env.example` to `.env.local`.
2. Fill in both URLs, the admin key, and one long random value for both `SYNC_SECRET` and `VITE_SYNC_SECRET`. The phone calls `VITE_CONVEX_URL`, so `127.0.0.1` only works on the same computer.
3. Set the secret on the backend, then deploy the functions:

```bash
npx convex env set SYNC_SECRET <the same value>
npx convex deploy
```

> [!WARNING]
> `VITE_SYNC_SECRET` ends up in the browser bundle, so anyone who can open the app can read it.
> Keep the app and the backend on a private network such as Tailscale.

The Garmin and kaloli-bot bridge scripts are not part of this repo. They write through `activities:upsertBatch`, `garminDaily:upsertBatch` and `nutritionDaily:replaceRange` in [`convex/`](convex).

## Development

| Command | What it does |
|---|---|
| `bun run dev` | Dev server, also reachable on your local network |
| `bun run build` | Type-check and production build |
| `bun run preview` | Serve the build with the service worker active |
| `bun run test` | Unit and screen tests (Vitest) |
| `bun run lint` | ESLint |
| `bun run type-check` | TypeScript only |

| Folder | What is inside |
|---|---|
| `src/lib` | Training rules as pure functions: targets, recovery, records, energy, backup, sync |
| `src/screens` | One file per route |
| `src/components` | Feature components; the shared kit is in `ui/` |
| `src/store` | Local state (zustand), saved on the device |
| `convex` | Tables and functions for the optional backend |

Built with React 19, Vite 7, Tailwind CSS 4, zustand, React Router 7, Recharts, Lucide and Convex.
