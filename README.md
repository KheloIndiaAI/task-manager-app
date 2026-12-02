# Task Manager

A personal task manager that auto-generates tasks from notes. Record a voice memo
(live or upload a file) or just type a note, and it gets transcribed, summarized,
and turned into tasks with priority and urgency set automatically. Overdue /
due-today tasks surface as in-app reminders on the dashboard.

## Features

- **Task management** — add, edit, complete, and delete tasks; each has a status,
  priority, and urgency, shown as color-coded badges and auto-sorted by urgency.
- **Recording** — three ways to capture a note:
  - 🎙️ **Live** mic recording in the browser (`MediaRecorder`)
  - 📁 **Upload** a previously-recorded audio file
  - ⌨️ **Type** a note directly, no audio needed
- **Transcription + summarization** — audio is transcribed and the resulting text
  (or typed note) is summarized into a few sentences, with concrete action items
  pulled out as tasks. Each extracted task gets a `priority` (how important) and
  `urgency` (how time-sensitive) automatically assigned by the model, plus a due
  date when one is mentioned or implied ("by Friday", "ASAP", etc).
- **In-app reminders** — a banner at the top of the dashboard lists anything
  overdue or due today. No push notifications — this is computed live from your
  task list whenever the page is open.

## How it works / stack

- **Next.js (App Router)**, deployable to Vercel.
- **Groq** (free API) powers both AI steps — no Claude/OpenAI key needed:
  - `whisper-large-v3-turbo` for speech-to-text
  - `llama-3.3-70b-versatile` for summarization + task/priority/urgency extraction
- **Upstash Redis** (free tier) for storing tasks/notes. If not configured, the
  app falls back to an in-memory store automatically, so you can try it locally
  with zero setup — you'll just lose data on restart.
- **Vercel Blob** (optional) to keep the actual audio recording for playback in
  the note history. Without it, audio is still transcribed, just not retained.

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
4. Redeploy after adding env vars.

## Notes on free-tier limits

Groq's free tier is rate-limited rather than billed, which is fine for personal
use but can throttle under heavy use — check current limits at
[console.groq.com/docs/rate-limits](https://console.groq.com/docs/rate-limits).
Live mic recording requires the browser tab to be served over HTTPS (or
`localhost`), per browser security rules for microphone access.
