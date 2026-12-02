# Task Manager

A personal task manager that auto-generates tasks from notes. Record a voice memo
(live or upload a file) or just type a note, and it gets transcribed, summarized,
and turned into tasks with priority and urgency set automatically. Overdue /
due-today tasks surface as an in-app banner, plus an optional once-daily push
notification.

## Features

- **Task management** — add, edit, complete, and delete tasks; each has a status,
  priority, and urgency, shown as color-coded badges and auto-sorted by urgency.
  Deleting asks for confirmation first.
- **Recording** — three ways to capture a note:
  - 🎙️ **Live** mic recording in the browser (`MediaRecorder`, capped at 10 minutes)
  - 📁 **Upload** a previously-recorded audio file (up to 24MB)
  - ⌨️ **Type** a note directly, no audio needed
- **Transcription + summarization** — audio is transcribed and the resulting text
  (or typed note) is summarized into a few sentences, with concrete action items
  pulled out as tasks. Each extracted task gets a `priority` (how important) and
  `urgency` (how time-sensitive) automatically assigned by the model, plus a due
  date when one is mentioned or implied ("by Friday", "ASAP", etc).
- **Reminders** — an in-app banner lists anything overdue or due today whenever
  the dashboard is open. Optionally, enable **Web Push** for a once-daily browser
  notification with the same digest, even when the tab isn't open.
- **Login gate** — set `APP_PASSWORD` to put the whole app behind a login page
  with a 30-day session cookie (see [Setup](#setup)).

## How it works / stack

- **Next.js (App Router)**, deployable to Vercel.
- **Groq** (free API) powers both AI steps — no Claude/OpenAI key needed:
  - `whisper-large-v3-turbo` for speech-to-text
  - `openai/gpt-oss-120b` for summarization + task/priority/urgency extraction
- **Upstash Redis** (free tier) for storing tasks/notes/push subscriptions, one
  key per item (atomic per-item writes — concurrent requests touching different
  items can't clobber each other). If not configured, the app falls back to an
  in-memory store automatically, so you can try it locally with zero setup —
  you'll just lose data on restart.
- **Vercel Blob** (optional) to keep the actual audio recording for playback in
  the note history. Without it, audio is still transcribed, just not retained.
- **Web Push** (optional, `web-push` + a service worker) for the daily reminder
  digest, triggered by a Vercel Cron job.
- **Vitest** unit tests (`src/**/*.test.ts`) and a GitHub Actions CI workflow
  running lint + tests + build on every push/PR.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill in `GROQ_API_KEY` at minimum:

   ```bash
   cp .env.example .env.local
   ```

   | Variable | Required? | Where to get it |
   |---|---|---|
   | `GROQ_API_KEY` | **Yes** | Free key at [console.groq.com/keys](https://console.groq.com/keys) |
   | `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` **or** `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Recommended | Either a standalone database at [console.upstash.com](https://console.upstash.com) (REST API tab), or run `vercel integration add upstash/upstash-kv` from this project to provision one through Vercel's marketplace and auto-connect it (injects the `KV_REST_API_*` names instead — both are supported) |
   | `BLOB_READ_WRITE_TOKEN` | Optional | Vercel project → Storage tab → create a Blob store |
   | `APP_PASSWORD` | Strongly recommended once deployed | Any password you choose. Gates every page and API route behind a login page (`/login`) with a 30-day session cookie. Unset by default so local dev needs no setup — set it before sharing a deployed URL, since there's no other access control. |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Optional | For the daily push-reminder digest. Generate a pair with `node -e "console.log(require('web-push').generateVAPIDKeys())"`. |
   | `CRON_SECRET` | Required alongside the VAPID keys | A random secret only Vercel's own cron invocation should know. Generate one with `node -e "console.log(require('crypto').randomUUID())"`. |

   > If you use `vercel env add` to set these by hand, double-check the value doesn't end up wrapped in literal quote characters — `vercel env pull` quotes every value it writes to `.env.local`, and piping that straight back into `env add` stores the quotes as part of the secret, breaking auth with a confusing 401.

3. Run the dev server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

4. Run the unit test suite:

   ```bash
   npm test
   ```

   CI (`.github/workflows/ci.yml`) runs lint, tests, and a production build on every push/PR.

## Deploying to Vercel

1. Push this project to a GitHub repo, then [import it on Vercel](https://vercel.com/new),
   **or** deploy directly from this folder with the Vercel CLI:

   ```bash
   npm i -g vercel
   vercel
   ```

2. In the Vercel project's **Settings → Environment Variables**, add `GROQ_API_KEY`
   and the `UPSTASH_REDIS_REST_*` variables (same values as your `.env.local`).
   Without Redis configured in production, every serverless invocation gets its
   own empty in-memory store, so tasks won't persist — set it up before relying
   on this for real use.
3. Optional: add a Blob store from the project's **Storage** tab to keep audio
   recordings; Vercel injects `BLOB_READ_WRITE_TOKEN` automatically once linked.
4. Optional: add `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and
   `CRON_SECRET` for the daily push-reminder digest. The schedule lives in
   `vercel.json` (`crons`) — **Vercel's Hobby plan only allows cron jobs to run
   once per day**, and timing within that day isn't exact, so this is a daily
   digest, not a real-time reminder. Sub-daily schedules need a Pro plan.
5. Redeploy after adding env vars.

## Notes on free-tier limits

Groq's free tier is rate-limited rather than billed, which is fine for personal
use but can throttle under heavy use — check current limits at
[console.groq.com/docs/rate-limits](https://console.groq.com/docs/rate-limits).
Live mic recording requires the browser tab to be served over HTTPS (or
`localhost`), per browser security rules for microphone access. Same for Web
Push subscriptions.
