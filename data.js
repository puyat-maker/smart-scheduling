/**
 * Data layer for the scheduler.
 * - Generates weekday availability (9:00–17:00 local time, 30-min slots, lunch blocked)
 * - Marks some slots as busy with mock data (deterministic, so the demo looks realistic)
 * - Loads slots booked by anyone from the shared server store (Netlify Function + Netlify Blobs),
 *   so a booked slot is unavailable for every visitor
 * - Remembers which bookings are "mine" in localStorage (to show "· yours" and allow Reset demo)
 *
 * If the server can't be reached (e.g. index.html opened straight from disk), it falls back
 * to "offline mode": bookings are kept in this browser only.
 */
const SchedulerData = (() => {
  const API = "/.netlify/functions/bookings";
  const MINE_KEY = "ss-my-bookings-v2";
  const DAYS_AHEAD = 21;
  const SLOT_MINUTES = 30;
  const DAY_START = 9;   // 9:00
  const DAY_END = 17;    // last slot starts 16:30
  const LUNCH_HOUR = 12; // 12:00–13:00 blocked

  let taken = new Set(); // slots booked by anyone (from the server)
  let online = false;

  /** A slot's key is its start time in UTC, so it means the same moment in every time zone. */
  const keyToDate = (key) => new Date(key);

  /** Same hash as the server (netlify/functions/bookings.mjs): ~30% of slots are mock "busy". */
  function isPreBooked(key) {
    let h = 0;
    for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h % 100 < 30;
  }

  function loadMine() {
    try {
      return JSON.parse(localStorage.getItem(MINE_KEY)) || [];
    } catch {
      return [];
    }
  }

  function saveMine(list) {
    localStorage.setItem(MINE_KEY, JSON.stringify(list));
  }

  /** Fetches the slots everyone has booked. Returns true if the shared server is reachable. */
  async function sync() {
    try {
      const res = await fetch(API, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      taken = new Set(data.taken);
      online = true;
    } catch {
      online = false;
    }
    return online;
  }

  /** Returns the next DAYS_AHEAD weekdays, each with its slots and availability. */
  function getDays(now = new Date()) {
    const mine = new Set(loadMine().map((b) => b.slot));
    const days = [];
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    while (days.length < DAYS_AHEAD) {
      const dow = cursor.getDay();
      if (dow !== 0 && dow !== 6) {
        const slots = [];
        for (let h = DAY_START; h < DAY_END; h++) {
          if (h === LUNCH_HOUR) continue;
          for (let m = 0; m < 60; m += SLOT_MINUTES) {
            const start = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), h, m);
            const key = start.toISOString();
            const isPast = start.getTime() <= now.getTime() + 60 * 60 * 1000; // need 1h notice
            const isMine = mine.has(key);
            const available = !isPast && !isPreBooked(key) && !taken.has(key) && !isMine;
            slots.push({ key, start, available, mine: isMine });
          }
        }
        days.push({ date: new Date(cursor), slots });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }

  /** Books a slot. The server has the final say, so two people can't book the same time. */
  async function book({ slot, name, email, notes }) {
    let booking;

    if (online) {
      let res;
      try {
        res = await fetch(API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ start: slot, name, email, notes }),
        });
      } catch {
        return { ok: false, error: "We couldn't reach the server. Check your connection and try again." };
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        taken.add(slot);
        return { ok: false, taken: true, error: data.error || "Sorry, that time was just taken. Please choose another slot." };
      }
      if (!res.ok) return { ok: false, error: data.error || `Booking failed (HTTP ${res.status}).` };
      booking = { id: data.id, slot: data.slot, cancelToken: data.cancelToken };
      taken.add(data.slot);
    } else {
      // Offline mode: browser-only booking
      if (loadMine().some((b) => b.slot === slot) || isPreBooked(slot) || keyToDate(slot) <= new Date()) {
        return { ok: false, taken: true, error: "Sorry, that time was just taken. Please choose another slot." };
      }
      booking = { id: "SS-" + Math.random().toString(36).slice(2, 8).toUpperCase(), slot };
    }

    booking = { ...booking, name, email, notes, createdAt: new Date().toISOString() };
    saveMine([...loadMine(), booking]);
    return { ok: true, booking };
  }

  /** Cancels every booking made from this browser (on the server too), for re-running the demo. */
  async function reset() {
    const mine = loadMine();
    if (online) {
      await Promise.all(
        mine
          .filter((b) => b.cancelToken)
          .map((b) =>
            fetch(API, {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ slot: b.slot, cancelToken: b.cancelToken }),
            }).catch(() => {})
          )
      );
    }
    localStorage.removeItem(MINE_KEY);
    await sync();
  }

  return { sync, getDays, book, reset, keyToDate, isOnline: () => online, SLOT_MINUTES };
})();
