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

  function onSubmit(e) {
    e.preventDefault();
    const name = $("name").value.trim();
    const email = $("email").value.trim();
    const notes = $("notes").value.trim();
    if (!validate(name, email)) return;

    const btn = $("confirmBtn");
    btn.disabled = true;
    btn.textContent = "Booking…";

    // Simulate a short network round-trip
    setTimeout(() => {
      const res = SchedulerData.book({ slot: state.selectedSlot.key, name, email, notes });
      btn.disabled = false;
      btn.textContent = "Confirm booking";

      if (!res.ok) {
        $("formError").textContent = res.error;
        return;
      }
      state.lastBooking = res.booking;
      $("bookingForm").reset();
      renderDone(res.booking);
      refreshData();
      renderPick();
      setStep("done");
    }, 500);
  }

  function renderDone(b) {
    const start = SchedulerData.keyToDate(b.slot);
    const end = new Date(start.getTime() + SchedulerData.SLOT_MINUTES * 60000);
    $("doneEmail").textContent = `A confirmation has been sent to ${b.email}.`;
    const rows = [
      ["What", "Intro call with a Talent Partner"],
      ["When", `${fmtLong.format(start)}<br>${fmtTime.format(start)} – ${fmtTime.format(end)}`],
      ["Time zone", tz],
      ["Name", escapeHtml(b.name)],
      ["Reference", b.id],
    ];
    $("confirmCard").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  }

  function downloadIcs() {
    const b = state.lastBooking;
    if (!b) return;
    const start = SchedulerData.keyToDate(b.slot);
    const end = new Date(start.getTime() + SchedulerData.SLOT_MINUTES * 60000);
    const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Smart Scheduling//Scheduler Prototype//EN",
      "BEGIN:VEVENT",
      `UID:${b.id}@smartscheduling.demo`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      "SUMMARY:Intro call (Smart Scheduling)",
      "DESCRIPTION:Video link will be sent by email.",
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "smart-scheduling-call.ics" });
    a.click();
    URL.revokeObjectURL(url);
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

  function init() {
    $("tzLabel").textContent = tz.replace(/_/g, " ");
    refreshData();
    // Start on the first day that still has an opening
    const first = state.days.findIndex((d) => d.slots.some((s) => s.available));
    state.dayIndex = Math.max(0, first);
    state.stripStart = state.dayIndex;
    renderPick();

    $("prevDays").onclick = () => { state.stripStart -= visibleCount(); renderDateStrip(); };
    $("nextDays").onclick = () => { state.stripStart += visibleCount(); renderDateStrip(); };
    $("backToPick").onclick = () => setStep("pick");
    $("bookingForm").addEventListener("submit", onSubmit);
    $("bookAnother").onclick = () => setStep("pick");
    $("downloadIcs").onclick = downloadIcs;
    $("resetDemo").onclick = () => {
      SchedulerData.reset();
      refreshData();
      renderPick();
      setStep("pick");
      toast("Demo reset. All your bookings were cleared.");
    };
    window.addEventListener("resize", () => renderDateStrip());
  }

  init();
})();
