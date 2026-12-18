/**
 * UI controller: three steps — pick a slot → enter details → confirmation.
 */
(() => {
  const $ = (id) => document.getElementById(id);

  const state = {
    days: [],
    dayIndex: 0,      // selected day
    stripStart: 0,    // first day visible in the date strip
    selectedSlot: null,
    lastBooking: null,
  };

  const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: "short" });
  const fmtDayNum = new Intl.DateTimeFormat(undefined, { day: "numeric" });
  const fmtMonth = new Intl.DateTimeFormat(undefined, { month: "short" });
  const fmtLong = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const fmtTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const visibleCount = () => (window.innerWidth < 560 ? 4 : 6);

  // ---------- Rendering ----------

  function refreshData() {
    state.days = SchedulerData.getDays();
  }

  function setStep(step) {
    $("stepPick").hidden = step !== "pick";
    $("stepForm").hidden = step !== "form";
    $("stepDone").hidden = step !== "done";
    const order = ["pick", "form", "done"];
    document.querySelectorAll(".steps li").forEach((li) => {
      const i = order.indexOf(li.dataset.step);
      li.classList.toggle("active", li.dataset.step === step);
      li.classList.toggle("complete", i < order.indexOf(step));
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderQuickPick() {
    const el = $("quickPick");
    for (let d = 0; d < state.days.length; d++) {
      const slot = state.days[d].slots.find((s) => s.available);
      if (slot) {
        el.hidden = false;
        el.innerHTML = `
          <div>
            <p class="qp-label">Soonest opening</p>
            <p class="qp-time">${fmtLong.format(slot.start)} · ${fmtTime.format(slot.start)}</p>
          </div>
          <button type="button" class="btn-small">Pick this</button>`;
        el.querySelector("button").onclick = () => {
          selectDay(d);
          chooseSlot(slot);
        };
        return;
      }
    }
    el.hidden = true;
  }

  function renderDateStrip() {
    const strip = $("dateStrip");
    const count = visibleCount();
    state.stripStart = Math.min(Math.max(0, state.stripStart), state.days.length - count);
    strip.innerHTML = "";

    state.days.slice(state.stripStart, state.stripStart + count).forEach((day, i) => {
      const idx = state.stripStart + i;
      const open = day.slots.filter((s) => s.available).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "date-chip" + (idx === state.dayIndex ? " selected" : "") + (open === 0 ? " full" : "");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", idx === state.dayIndex);
      btn.innerHTML = `
        <span class="dc-dow">${fmtDay.format(day.date)}</span>
        <span class="dc-num">${fmtDayNum.format(day.date)}</span>
        <span class="dc-mon">${fmtMonth.format(day.date)}</span>
        <span class="dc-open">${open === 0 ? "Full" : open + " open"}</span>`;
      btn.onclick = () => selectDay(idx);
      strip.appendChild(btn);
    });

    $("prevDays").disabled = state.stripStart === 0;
    $("nextDays").disabled = state.stripStart + count >= state.days.length;
  }

  function renderSlots() {
    const day = state.days[state.dayIndex];
    $("slotsTitle").textContent = `Available times · ${fmtLong.format(day.date)}`;
    const grid = $("slotGrid");
    grid.innerHTML = "";

    if (!day.slots.some((s) => s.available)) {
      grid.innerHTML = `<p class="empty">No open times on this day. Try another date.</p>`;
    }

    day.slots.forEach((slot) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slot" + (slot.mine ? " mine" : "");
      btn.textContent = fmtTime.format(slot.start);
      btn.disabled = !slot.available;
      if (slot.mine) btn.title = "You booked this slot";
      btn.setAttribute("aria-label", `${fmtTime.format(slot.start)}${slot.available ? "" : slot.mine ? ", booked by you" : ", unavailable"}`);
      btn.onclick = () => chooseSlot(slot);
      grid.appendChild(btn);
    });
  }

  function renderPick() {
    renderQuickPick();
    renderDateStrip();
    renderSlots();
  }

  // ---------- Actions ----------

  function selectDay(idx) {
    state.dayIndex = idx;
    const count = visibleCount();
    if (idx < state.stripStart || idx >= state.stripStart + count) state.stripStart = idx;
    renderDateStrip();
    renderSlots();
  }

  function chooseSlot(slot) {
    state.selectedSlot = slot;
    const end = new Date(slot.start.getTime() + SchedulerData.SLOT_MINUTES * 60000);
    $("formSummary").innerHTML = `
      <strong>${fmtLong.format(slot.start)}</strong>
      <span>${fmtTime.format(slot.start)} – ${fmtTime.format(end)} (${tz})</span>`;
    clearErrors();
    $("formError").textContent = "";
    setStep("form");
    $("name").focus({ preventScroll: true });
  }

  function clearErrors() {
    ["name", "email"].forEach((f) => {
      $(f + "Error").textContent = "";
      $(f).classList.remove("invalid");
      $(f).removeAttribute("aria-invalid");
    });
  }

  function validate(name, email) {
    clearErrors();
    let ok = true;
    const fail = (field, msg) => {
      $(field + "Error").textContent = msg;
      $(field).classList.add("invalid");
      $(field).setAttribute("aria-invalid", "true");
      if (ok) $(field).focus();
      ok = false;
    };
    if (name.length < 2) fail("name", "Please enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail("email", "Please enter a valid email address.");
    return ok;
  }

  async function onSubmit(e) {
    e.preventDefault();
    const name = $("name").value.trim();
    const email = $("email").value.trim();
    const notes = $("notes").value.trim();
    if (!validate(name, email)) return;

    const btn = $("confirmBtn");
    btn.disabled = true;
    btn.textContent = "Booking…";
    $("formError").textContent = "";

    const res = await SchedulerData.book({ slot: state.selectedSlot.key, name, email, notes });
    btn.disabled = false;
    btn.textContent = "Confirm booking";

    if (!res.ok) {
      $("formError").textContent = res.error;
      if (res.taken) {
        // Someone else got there first: refresh everyone's bookings so the grid is up to date
        await SchedulerData.sync();
        refreshData();
        renderPick();
      }
      return;
    }
    state.lastBooking = res.booking;
    $("bookingForm").reset();
    renderDone(res.booking);
    refreshData();
    renderPick();
    setStep("done");
    sendConfirmation(res.booking);
  }

  /** Asks the server (Netlify Function) to email the confirmation. The booking stands even if this fails. */
  async function sendConfirmation(b) {
    const status = $("doneEmail");
    const start = SchedulerData.keyToDate(b.slot);
    const end = new Date(start.getTime() + SchedulerData.SLOT_MINUTES * 60000);
    status.className = "email-status";
    status.textContent = `Sending your confirmation to ${b.email}…`;
    try {
      const res = await fetch("/.netlify/functions/send-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: b.name,
          email: b.email,
          ref: b.id,
          start: start.toISOString(),
          end: end.toISOString(),
          when: `${fmtLong.format(start)}, ${fmtTime.format(start)} – ${fmtTime.format(end)}`,
          timeZone: tz,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      if (state.lastBooking !== b) return; // user already moved on to another booking
      status.className = "email-status sent";
      status.textContent = `✉ A confirmation email has been sent to ${b.email}.`;
    } catch (err) {
      if (state.lastBooking !== b) return;
      console.warn("Confirmation email failed:", err);
      status.className = "email-status failed";
      status.textContent = `We couldn't send the email right now, but your booking is confirmed. Use Add to calendar to save it. (Reason: ${err.message})`;
    }
  }

  function renderDone(b) {
    const start = SchedulerData.keyToDate(b.slot);
    const end = new Date(start.getTime() + SchedulerData.SLOT_MINUTES * 60000);
    const rows = [
      ["What", "Intro call with our team"],
      ["When", `${fmtLong.format(start)}<br>${fmtTime.format(start)} – ${fmtTime.format(end)}`],
      ["Time zone", tz],
      ["Name", escapeHtml(b.name)],
      ["Reference", b.id],
    ];
    $("confirmCard").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    const ev = calEvent();
    $("calGoogle").href = googleUrl(ev);
    $("calOutlook").href = outlookUrl(ev);
    setCalMenu(false);
  }

  // ---------- Add to calendar ----------
  // iPhone/iPad: open the event file → iOS shows Apple Calendar's "Add event" sheet.
  // Android: open Google Calendar's "new event" link → opens the Google Calendar app.
  // Computer: show a small menu (Google, Outlook, Apple/other).

  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  const utcStamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

  function calEvent() {
    const b = state.lastBooking;
    const start = SchedulerData.keyToDate(b.slot);
    const end = new Date(start.getTime() + SchedulerData.SLOT_MINUTES * 60000);
    return {
      id: b.id,
      start,
      end,
      title: "Intro call (Smart Scheduling)",
      details: `Video link will be sent by email. Booking reference: ${b.id}`,
    };
  }

  function googleUrl(ev) {
    const q = new URLSearchParams({
      action: "TEMPLATE",
      text: ev.title,
      dates: `${utcStamp(ev.start)}/${utcStamp(ev.end)}`,
      details: ev.details,
    });
    return `https://calendar.google.com/calendar/render?${q}`;
  }

  function outlookUrl(ev) {
    const q = new URLSearchParams({
      path: "/calendar/action/compose",
      rru: "addevent",
      subject: ev.title,
      startdt: ev.start.toISOString(),
      enddt: ev.end.toISOString(),
      body: ev.details,
    });
    return `https://outlook.live.com/calendar/0/deeplink/compose?${q}`;
  }

  function icsText(ev) {
    return [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Smart Scheduling//Scheduler Prototype//EN",
      "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${ev.id}@smartscheduling.demo`,
      `DTSTAMP:${utcStamp(new Date())}`,
      `DTSTART:${utcStamp(ev.start)}`,
      `DTEND:${utcStamp(ev.end)}`,
      `SUMMARY:${ev.title}`,
      `DESCRIPTION:${ev.details}`,
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
  }

  /** Opens the event file. On iPhone this shows the Calendar "Add event" sheet; elsewhere it downloads. */
  function openIcs() {
    const blob = new Blob([icsText(calEvent())], { type: "text/calendar;charset=utf-8" });
    if (isIOS) {
      if (/CriOS|FxiOS/.test(ua)) {
        // Chrome/Firefox on iPhone can't open blob links, so use a data link instead
        const reader = new FileReader();
        reader.onload = () => (window.location.href = reader.result);
        reader.readAsDataURL(blob);
      } else {
        window.location.href = URL.createObjectURL(blob);
      }
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: "smart-scheduling-call.ics" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function setCalMenu(open) {
    $("calMenu").hidden = !open;
    $("addToCal").setAttribute("aria-expanded", String(open));
  }

  function addToCalendar() {
    if (!state.lastBooking) return;
    if (isIOS) return openIcs();
    if (isAndroid) return void (window.location.href = googleUrl(calEvent()));
    setCalMenu($("calMenu").hidden);
  }

  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), 2500);
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ---------- Wiring ----------

  /** Re-reads everyone's bookings and redraws the picker (keeps the selected day). */
  async function syncAndRender() {
    await SchedulerData.sync();
    refreshData();
    renderPick();
    renderMode();
  }

  function renderMode() {
    $("modeNote").textContent = SchedulerData.isOnline()
      ? "Bookings are shared: a time booked by anyone shows as unavailable for everyone."
      : "Offline mode: bookings are saved in this browser only.";
  }

  async function init() {
    $("tzLabel").textContent = tz.replace(/_/g, " ");
    $("slotGrid").innerHTML = `<p class="empty">Loading available times…</p>`;
    await SchedulerData.sync();
    refreshData();
    // Start on the first day that still has an opening
    const first = state.days.findIndex((d) => d.slots.some((s) => s.available));
    state.dayIndex = Math.max(0, first);
    state.stripStart = state.dayIndex;
    renderPick();
    renderMode();

    // Keep availability fresh while someone is choosing a time
    setInterval(() => {
      if (!$("stepPick").hidden && !document.hidden) syncAndRender();
    }, 20000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !$("stepPick").hidden) syncAndRender();
    });

    $("prevDays").onclick = () => { state.stripStart -= visibleCount(); renderDateStrip(); };
    $("nextDays").onclick = () => { state.stripStart += visibleCount(); renderDateStrip(); };
    $("backToPick").onclick = () => { setStep("pick"); syncAndRender(); };
    $("bookingForm").addEventListener("submit", onSubmit);
    $("bookAnother").onclick = () => { setStep("pick"); syncAndRender(); };
    $("addToCal").onclick = addToCalendar;
    $("calIcs").onclick = () => { setCalMenu(false); openIcs(); };
    $("calGoogle").onclick = $("calOutlook").onclick = () => setCalMenu(false);
    $("calOther").onclick = openIcs;
    $("calOther").hidden = !(isIOS || isAndroid);
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".cal-wrap")) setCalMenu(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setCalMenu(false);
    });
    $("resetDemo").onclick = async () => {
      const btn = $("resetDemo");
      btn.disabled = true;
      await SchedulerData.reset();
      btn.disabled = false;
      refreshData();
      renderPick();
      renderMode();
      setStep("pick");
      toast("Demo reset. Your bookings were cancelled.");
    };
    window.addEventListener("resize", () => renderDateStrip());
  }

  init();
})();
