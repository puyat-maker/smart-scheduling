# Smart Scheduling prototype

**Live demo:** https://smart-scheduling-mg50.netlify.app

A small, responsive booking flow. The user views available times, picks a slot, enters their name and email, and gets a confirmation. **The booked slot then shows as unavailable.**

## Run it

No build step and no dependencies. Either:

- open `index.html` in a browser, or
- serve the folder (recommended):

```bash
npx serve .
```

The live demo is deployed on Netlify from the `main` branch; every push redeploys it. Email sending needs Netlify (see below); everything else works from a plain browser.

## User flow

1. **Choose a time.** A date strip shows the next 3 weeks of weekdays with an "X open" count. Pick a day, then a 30-minute slot. A "Soonest opening" shortcut books the earliest free time in one click.
2. **Your details.** Name, email (validated) and optional notes. A summary of the chosen time stays visible, with a "Change time" link.
3. **Confirmed.** Booking reference, time and time zone, plus **Add to calendar**: on iPhone it opens Apple Calendar's "Add event" screen, on Android it opens Google Calendar, and on a computer it offers Google, Outlook or Apple/other. Back on step 1, the slot shows as "· yours" and can't be booked again.

Use **Reset demo** (top right) to cancel the bookings you made from this browser (on the server too), so the slots open up again for everyone.

## Confirmation email (real)

After booking, the page calls a **Netlify Function** (`netlify/functions/send-confirmation.mjs`), which sends the confirmation email through **Brevo**, with the calendar invite attached. The API key lives only in Netlify's environment variables, never in the browser or the repo. If sending fails, the booking still succeeds and the page says so.

Setup (once):

1. Create a free Brevo account and verify a sender email address.
2. Create an API key (Restricted, **Transactional email: All**).
3. In Netlify, go to **Keys and secrets** (environment variables) and add `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` (see `.env.example`).
4. In Brevo, turn off **Authorised IPs** blocking (Netlify Functions run on changing cloud IPs).
5. Redeploy.

Opening `index.html` directly (without Netlify) still works in **offline mode**: bookings stay in that browser and the email step shows that it couldn't send.

## Key decisions

- **Plain HTML/CSS/JS.** Zero setup, instant load, and the code is easy to read in a review. The whole app is about 3 small files.
- **Shared bookings on the server.** `netlify/functions/bookings.mjs` stores bookings in **Netlify Blobs** (built in, free, no setup). Once anyone books a slot, it's unavailable for every visitor. The page refreshes availability every 20 seconds and when you return to the tab.
- **Double booking is impossible.** Each slot is saved with `onlyIfNew`, so if two people confirm the same time at once, exactly one wins; the other sees "someone just booked that time" and the grid updates.
- **Privacy.** The public list of taken slots contains times only, never names or emails.
- **Mock availability.** `data.js` generates weekday slots (9:00–17:00, lunch blocked, 1-hour notice) and marks about 30% as busy with a deterministic hash so the calendar looks realistic. The server uses the same hash.
- **People-first UI.** Navy, warm orange and white; large tap targets; clear step indicator; visible focus states; ARIA labels on slots; respects reduced motion; mobile layout from 360px up.
- **Local time zone.** Detected automatically and shown everywhere.
- **Real email, key kept on the server.** The browser never sees the Brevo key; a Netlify Function validates the request and sends the email. If sending fails, the booking still stands and the user sees why.
- **Add to calendar that fits the device.** iPhone gets Apple Calendar's add-event sheet, Android gets Google Calendar, and computers get a Google / Outlook / Apple menu.

## Files

| File | Purpose |
|---|---|
| `index.html` | Layout and the three step panels |
| `styles.css` | Brand theme and responsive styles |
| `data.js` | Availability, shared-booking sync, "my bookings" |
| `app.js` | UI state, rendering, validation, add-to-calendar, email request |
| `netlify/functions/bookings.mjs` | Server function: shared booking store (Netlify Blobs) |
| `netlify/functions/send-confirmation.mjs` | Server function that sends the email through Brevo |
| `package.json` | Server dependency (`@netlify/blobs`) |
| `.env.example` | Names of the environment variables to set in Netlify |

## AI tools used

- **Claude Code (Anthropic):** helped choose the project, scaffold the structure, styles and mock data, write the Netlify Function, and run automated browser checks (Playwright) on desktop, iPhone and Android viewports.
- **Me:** chose the scope and priorities, set up Netlify and Brevo, tested the flow on my own phone, and reviewed the code.

## Known limits

- Opening hours follow each visitor's local time zone (a real app would use the host's working hours).
- Emails come from a free Gmail sender, so the first one may land in spam.

## What I'd improve next

1. A host dashboard to see and manage bookings, with reschedule and cancel links in the email.
2. Rate limiting and a verified company domain for email, so confirmations don't land in spam.
3. Calendar sync (Google or Outlook free/busy) instead of mock availability.
4. Host working hours and time zone, instead of the visitor's.
5. AI-assisted suggestions: rank slots by the invitee's past preferences or time zone ("You usually book mornings").
6. Automated tests (Playwright) for the booking flow.
