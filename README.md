# Task Manager

A personal task manager that turns voice and typed notes into tasks. You check the
suggested tasks before they are added.

## How it works

1. **Capture.** Record, upload audio or type a note. You can also type a single task, such as
   `Send budget tomorrow !high @Asha every week`.
2. **Review.** The AI summarises the note and suggests tasks with a priority, urgency, due date and
   owner, along with the words each one came from. Nothing is added until you accept it.
3. **Do.** Tasks move through To do, In progress and Done. Completing a repeating task creates the next one.
4. **Look back.** Finished tasks stay in the history and can be reopened. Deleted tasks can be restored for 30 days.

The screens are Engagement (the schedule sheet, where the app opens), Notes, Enhance and Settings.

**Urgency** is worked out each time a task is shown, so it rises as the due date gets closer.
Time pressure you mention ("ASAP") also counts, and you can set urgency yourself.

## Stack

- Next.js (App Router) on Vercel
- [Groq](https://console.groq.com) free API: `whisper-large-v3-turbo` for speech, `openai/gpt-oss-120b` for finding tasks
- Upstash Redis for storage, or memory only if it isn't set up
- Web Push with a daily Vercel Cron job for reminders
- Vitest, with GitHub Actions running lint, tests and build

## Install it as an app

- **Android, Chrome, Edge:** Settings > Install the app, or the browser's own install option.
- **iPhone, iPad:** in Safari, Share > Add to Home Screen. Reminders there only work from the installed app.

Long-pressing the icon on Android offers "New note". With no connection the app shows an offline page. It
doesn't work offline: tasks and notes are never cached on the device. When `public/offline.html` changes,
change the cache name in `public/sw.js` too.

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

| Variable | Needed | What it does |
|---|---|---|
| `GROQ_API_KEY` | Yes | Free key from [console.groq.com/keys](https://console.groq.com/keys) |
| `UPSTASH_REDIS_REST_URL` and `_TOKEN`, or `KV_REST_API_URL` and `_TOKEN` | To keep data | Without one pair, data is lost on restart |
| `APP_PASSWORD` | Once deployed | Puts the app behind a login page. It is the only access control |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | For reminders | Generate with `node -e "console.log(require('web-push').generateVAPIDKeys())"` |
| `CRON_SECRET` | For reminders | Any random secret. Vercel sends it with the daily job |
| `NEXT_PUBLIC_APP_TIMEZONE` | No | Decides what "today" is. Default `Asia/Kolkata` |
| `DATA_NAMESPACE` | No | Overrides the Redis key prefix |

Only the live site uses the `taskmanager` keys. Local runs use `taskmanager-development`, so local
testing doesn't touch live data even when both use the same database.

`vercel env pull` wraps values in quotes. Remove them before passing a value to `vercel env add`.

## Checks

```bash
npm run lint
npm test
npm run build
```

## Limits

- **Recording** stops at 30 minutes. Uploads can be up to 90 minutes or 150MB. Anything over 4MB is
  converted and sent in parts, because Vercel limits request size.
- **Audio isn't stored on the server.** A recording in progress is kept on the device and removed once the
  note is saved or discarded. Audio and note text are sent to Groq for processing.
- **Reminders** are one message a day, around 08:30 IST (`0 3 * * *` in `vercel.json`). Vercel's Hobby
  plan allows one cron run a day, and the time isn't exact.
- **Groq's free plan** has rate limits. If one is reached, the note is kept and you can try again.
- The microphone and push reminders need HTTPS or `localhost`.
