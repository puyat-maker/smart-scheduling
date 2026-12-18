/**
 * Mock "backend" for the scheduler.
 * - Generates weekday availability (9:00–17:00, 30-min slots, lunch blocked)
 * - Marks some slots as pre-booked (deterministic, so the demo looks realistic)
 * - Stores user bookings in localStorage (stands in for a real API)
 */
const SchedulerData = (() => {
  const STORAGE_KEY = "tb-bookings-v1";
  const DAYS_AHEAD = 21;
  const SLOT_MINUTES = 30;
  const DAY_START = 9;   // 9:00
  const DAY_END = 17;    // last slot starts 16:30
  const LUNCH_HOUR = 12; // 12:00–13:00 blocked

  /** Stable key for a slot, e.g. "2026-12-21T09:30" (local time). */
  function slotKey(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function keyToDate(key) {
    const [d, t] = key.split("T");
    const [y, m, day] = d.split("-").map(Number);
    const [h, min] = t.split(":").map(Number);
    return new Date(y, m - 1, day, h, min);
  }

  /** Tiny deterministic hash so the "already busy" slots stay the same between reloads. */
  function isPreBooked(key) {
    let h = 0;
    for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h % 100 < 30; // ~30% of slots already taken by "other people"
  }

  function loadBookings() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  }

  function saveBookings(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  /** Returns the next DAYS_AHEAD weekdays, each with its slots and availability. */
  function getDays(now = new Date()) {
    const booked = new Set(loadBookings().map((b) => b.slot));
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
            const key = slotKey(start);
            const isPast = start.getTime() <= now.getTime() + 60 * 60 * 1000; // need 1h notice
            const available = !isPast && !isPreBooked(key) && !booked.has(key);
            slots.push({ key, start, available, mine: booked.has(key) });
          }
        }
        days.push({ date: new Date(cursor), slots });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }

  /** "Books" a slot. Re-checks availability first to prevent double booking. */
  function book({ slot, name, email, notes }) {
    const bookings = loadBookings();
    const start = keyToDate(slot);
    if (bookings.some((b) => b.slot === slot) || isPreBooked(slot) || start <= new Date()) {
      return { ok: false, error: "Sorry, that time was just taken. Please choose another slot." };
    }
    const booking = {
      id: "SS-" + Math.random().toString(36).slice(2, 8).toUpperCase(),
      slot,
      name,
      email,
      notes,
      createdAt: new Date().toISOString(),
    };
    bookings.push(booking);
    saveBookings(bookings);
    return { ok: true, booking };
  }

  function reset() {
    localStorage.removeItem(STORAGE_KEY);
  }

  return { getDays, book, reset, keyToDate, SLOT_MINUTES };
})();
