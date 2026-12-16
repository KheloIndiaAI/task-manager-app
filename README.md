# Engage

Keeps an engagement schedule: meetings, calls and travel, laid out as a one-page sheet in the office
format, ready to print or download as PDF, Word or a 4K image.

## How it works

The sheet has three tabs, and the app reopens on the one last used:

- **View** shows the sheet on its own. Select a meeting to see its date, time, venue, contact and
  attendees, with buttons to call, email or copy.
- **Edit** has the sheet and a panel to add from beside it (above it on a phone).
- **History** shows the sheet of any earlier day, to read or print, and searches past meetings by
  subject, venue, date or person.
- **Contacts** lists everyone saved from notes and meetings, searchable by name, number, email,
  designation or meeting. Each number has a call link and a WhatsApp button, with a message about the
  next meeting with that person already typed in, ready to change and send.

**On a phone** the tabs are at the bottom of the screen. Meetings show as a list, with a button to call
the contact in View and one to add people in Edit; tapping a meeting in Edit opens its form. A **Sheet**
switch shows the page as it prints, where text and formatting can be edited in place. Share holds the
downloads and Print, and a panel can be closed by pulling it down.

In the Edit tab:

1. **Add.** Type or paste a note, record one, or drop in an audio file. What is heard fills the text box
   so it can be checked first.
2. **Add to sheet.** The AI picks out each meeting, call or trip with its date, time and venue, and adds
   it to the sheet straight away. Undo takes it off again. The people the note names, with their phone
   numbers, email addresses and designation ("+91 98765 43210 Anil Mehta, Joint Secretary. Will meet
   tomorrow at 1030"), are noted as the meeting's contact and saved to Contacts. Only numbers and
   addresses really in the note are kept, and one without a country code is taken to be Indian (+91).
   The same number or email address is always the same contact: adding it again only adds what is new.
   Nothing else from the note is kept.
3. **Edit.** Select any text on the sheet to change or format it, including a date. **Add meeting** (above the
   sheet or list) types one in by hand instead. In the meeting form, Today and Tomorrow fill in the date,
   a time such as "5 pm" is written as 05:00 PM, Enter saves, and closing it with changes asks first.
4. **People and link.** Point at a meeting and press the person button, or select it and use the same
   button in the toolbar, to add a meeting link (Zoom, Meet, Teams, any web address), a contact (phone,
   email, designation) and attendees. The link becomes a Join button wherever the meeting opens. Several
   names can be typed at once with commas, and someone noted before brings their details along. All of
   this stays in the app: the printed sheet and the downloads never include it.

What the sheet does on its own:

- **Several days.** "26 to 30 Dec" is one entry, shown as 26.12.2026 (Sat) to 30.12.2026 (Wed). It stays
  on the sheet until its last day is over. Typing a second date into a day's label does the same.
- **Footer.** A line that starts with the word *Footer* goes into the box at the bottom, worded as
  typed and without a date. Lines that start with a date, such as "22 Jan - Conclave", are set smaller
  in navy, two to a row; other lines run across the box in dark ink. "Footer" on a line of its own does
  the same for the lines under it, up to an empty line.
- **Look.** Calm and easy to read, and still clear printed in black and white: each day starts with a
  pale band carrying its date (warm for weekends), every meeting has its own line with its time, subject
  and venue level, and thin lines keep meetings apart. Meetings without a time come after the timed ones.
- **Updated.** The top right shows when an entry was last added or changed, with the date and time.
- **Cancelling.** Select a meeting and press Cancel meeting in the toolbar (or in the meeting panel). It
  stays on the sheet, greyed and struck through, so everyone knows. Press it again to take it back.
- **Completing.** Tick a meeting off (the tick that shows beside a row, the round tick on a phone's list,
  or Mark complete in the toolbar or the meeting panel) and it leaves the sheet, the PDF, Word and image.
  Undo brings it back, and so does Put back on the sheet under Completed or past entries.
- **Weekly meetings** listed in `src/lib/standing-meetings.ts` put themselves on the sheet, one for each
  week to their end date (League Committee, Wednesdays at 07:00 PM on VC, to 31 January 2027). Each can be
  edited, ticked off or deleted like any other, and won't be added again.
- **Ending.** A meeting leaves the sheet an hour after it ends: at the end of its time range, or when it
  starts if only a start is given ("07:00 PM onwards"). One with no time stays all day, and so does one
  added after it was already over. Everything stays in History, which keeps the whole day's sheet.
- **Venues** sit beside their own meeting, level with it.
- **Deleting.** Select text in a row, or several rows, and use the bin in the toolbar. Footer lines also
  have their own delete button.
- **One page, then two.** The text is never made smaller than its normal size. When everything doesn't
  fit, the space between days and meetings gets a little tighter; on a week too busy even for that, the
  sheet goes on to a second page with the title and headings again, numbered "Page 1 of 2".
- **Printing.** The Print button (or Ctrl+P) prints an A4 page without the browser's date, title, link
  and page number, and with room to spare the sheet is enlarged to fill the page: larger text, the date
  column widening with it, then taller days. The PDF, Word and image downloads aren't enlarged.
- **No repeats.** The same meeting (same days, time, subject and venue, whatever the capitals or
  spacing) is added only once. Copies saved before this check are deleted, keeping the first, or the
  one with people noted on it.
- **History.** A copy of the day's sheet is kept as it changes, and by the daily job. Days from before
  this show only that day's own meetings. Contacts and attendees shown there are the latest ones.

## Stack

- Next.js (App Router) on Vercel
- [Groq](https://console.groq.com) free API: `whisper-large-v3-turbo` for speech, `openai/gpt-oss-120b` for picking out engagements
- Upstash Redis for storage, or memory only if it isn't set up
- Web Push with a daily Vercel Cron job for reminders
- Vitest, with GitHub Actions running lint, tests and build

## Install it as an app

On a phone or tablet, a pop-up offers to install the app. It isn't shown on a computer, where the browser's
own install option is in the address bar.

- **Android, Chrome, Edge:** the pop-up's Install button.
- **iPhone, iPad:** the pop-up explains Share > Add to Home Screen, since Safari has no install button.

Once the app is installed the pop-up isn't shown again on that device. "Not now" hides it until the tab is
closed. Long-pressing the icon on Android offers "Add to the sheet". With no connection the app shows an
offline page. It doesn't work offline: the schedule is never cached on the device. When `public/offline.html` changes,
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
  text is on the sheet or the recording is discarded. Audio and note text are sent to Groq for processing.
- **Reminders** of tasks that are due come once a day, around 08:30 IST (`0 3 * * *` in `vercel.json`),
  only on devices where they were turned on before Settings was removed. Vercel's Hobby plan allows one
  cron run a day, and the time isn't exact.
- **Groq's free plan** has rate limits. If one is reached, the text stays in the box and you can try again.
- The microphone and push reminders need HTTPS or `localhost`.
