/**
 * Netlify Function: /.netlify/functions/bookings
 * Shared booking store, so a slot booked by one person is unavailable for everyone.
 *
 *   GET     → { taken: ["2026-12-21T09:00:00.000Z", ...] }   (times only, no personal data)
 *   POST    { start, name, email, notes } → 201 { id, slot, cancelToken } | 409 if already taken
 *   DELETE  { slot, cancelToken }         → 200 if the token matches (used by "Reset demo")
 *
 * Storage: Netlify Blobs (built in, no setup). One entry per slot, keyed by its start time.
 * Writes use `onlyIfNew`, so two people clicking the same slot at once can't both win.
 */
import { getStore } from "@netlify/blobs";

const SLOT_MINUTES = 30;
const MAX_DAYS_AHEAD = 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/** Same ~30% "already busy" mock slots as the page (data.js), so the server agrees with the UI. */
export function isPreBooked(iso) {
  let h = 0;
  for (const c of iso) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 100 < 30;
}

const keyFor = (date) => String(date.getTime());
const newId = () => "SS-" + crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();

async function readBody(req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

/** Exported for tests: pass in any object with list / get / setJSON / delete. */
export function createHandler(openStore) {
  return async (req) => {
    const store = openStore();

    if (req.method === "GET") {
      const { blobs } = await store.list();
      const now = Date.now();
      const taken = blobs
        .map((b) => Number(b.key))
        .filter((ms) => Number.isFinite(ms) && ms > now)
        .sort((a, b) => a - b)
        .map((ms) => new Date(ms).toISOString());
      return json(200, { taken });
    }

    if (req.method === "POST") {
      const data = await readBody(req);
      if (!data) return json(400, { error: "Invalid request." });

      const name = String(data.name || "").trim().slice(0, 80);
      const email = String(data.email || "").trim().slice(0, 254);
      const notes = String(data.notes || "").trim().slice(0, 300);
      const start = new Date(data.start);
      const now = Date.now();

      if (name.length < 2 || !EMAIL_RE.test(email)) return json(400, { error: "Please check your name and email." });
      if (isNaN(start) || start.getUTCSeconds() || start.getUTCMilliseconds() || start.getUTCMinutes() % SLOT_MINUTES) {
        return json(400, { error: "That isn't a valid time slot." });
      }
      if (start.getTime() <= now || start.getTime() > now + MAX_DAYS_AHEAD * 86400000) {
        return json(400, { error: "That time is no longer available." });
      }

      const slot = start.toISOString();
      if (isPreBooked(slot)) return json(409, { error: "Sorry, that time was just taken. Please choose another slot." });

      const booking = { id: newId(), slot, name, email, notes, cancelToken: crypto.randomUUID(), createdAt: new Date(now).toISOString() };
      const { modified } = await store.setJSON(keyFor(start), booking, { onlyIfNew: true });
      if (!modified) return json(409, { error: "Sorry, someone just booked that time. Please choose another slot." });

      return json(201, { id: booking.id, slot, cancelToken: booking.cancelToken });
    }

    if (req.method === "DELETE") {
      const data = await readBody(req);
      const start = new Date(data?.slot);
      if (!data || isNaN(start) || typeof data.cancelToken !== "string") return json(400, { error: "Invalid request." });

      const key = keyFor(start);
      const existing = await store.get(key, { type: "json" });
      if (!existing) return json(200, { ok: true }); // already gone
      if (existing.cancelToken !== data.cancelToken) return json(403, { error: "You can only cancel your own booking." });
      await store.delete(key);
      return json(200, { ok: true });
    }

    return json(405, { error: "Method not allowed" });
  };
}

export default createHandler(() => getStore({ name: "bookings", consistency: "strong" }));
