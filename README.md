# Smart Scheduling prototype

A small, responsive booking flow. The user views available times, picks a slot, enters their name and email, and gets a confirmation. **The booked slot then shows as unavailable.**

## Run it

No build step and no dependencies. Either:

- open `index.html` in a browser, or
- serve the folder (recommended):

```bash
npx serve .
```

To deploy, drag the folder into Netlify Drop, or push it to GitHub and enable GitHub Pages or Vercel.

## User flow

1. **Choose a time.** A date strip shows the next 3 weeks of weekdays with an "X open" count. Pick a day, then a 30-minute slot. A "Soonest opening" shortcut books the earliest free time in one click.
2. **Your details.** Name, email (validated) and optional notes. A summary of the chosen time stays visible, with a "Change time" link.
3. **Confirmed.** Booking reference, time and time zone, plus **Add to calendar**: on iPhone it opens Apple Calendar's "Add event" screen, on Android it opens Google Calendar, and on a computer it offers Google, Outlook or Apple/other. Back on step 1, the slot shows as "· yours" and can't be booked again.

Use **Reset demo** (top right) to clear your bookings.

## Key decisions

- **Plain HTML/CSS/JS.** Zero setup, instant load, and the code is easy to read in a review. The whole app is about 3 small files.
- **Mock backend in `data.js`.** Generates availability (weekdays 9:00–17:00, lunch blocked, 1-hour minimum notice), marks about 30% of slots as busy using a deterministic hash so the calendar looks realistic and stable, and saves bookings to `localStorage`. You could swap it for a real API without touching the UI.
- **Double-booking guard.** `book()` re-checks availability at submit time, as a real server would.
- **People-first UI.** Navy, warm orange and white; large tap targets; clear step indicator; visible focus states; ARIA labels on slots; respects reduced motion; mobile layout from 360px up.
- **Local time zone.** Detected automatically and shown everywhere.

## Files

| File | Purpose |
|---|---|
| `index.html` | Layout and the three step panels |
| `styles.css` | Brand theme and responsive styles |
| `data.js` | Mock availability and booking store |
| `app.js` | UI state, rendering, validation, add-to-calendar |

## AI tools used

Built with Claude Code (Anthropic) to scaffold the structure, styles and mock data, then reviewed and tested manually in desktop and mobile viewports.

## What I'd improve next

1. A real backend (bookings table plus a unique constraint on the slot) and confirmation emails.
2. Calendar sync (Google or Outlook free/busy) instead of mock availability.
3. Reschedule and cancel links in the confirmation.
4. AI-assisted suggestions: rank slots by the invitee's past preferences or time zone ("You usually book mornings").
5. Automated tests (Playwright) for the booking flow.
