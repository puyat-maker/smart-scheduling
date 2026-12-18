/**
 * Netlify Function: POST /.netlify/functions/send-confirmation
 * Sends the booking confirmation email (with a calendar invite) through Brevo.
 *
 * Environment variables (set in Netlify, never in code):
 *   BREVO_API_KEY       – Brevo API key with "Transactional email" permission
 *   BREVO_SENDER_EMAIL  – a sender address you verified in Brevo
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REF_RE = /^SS-[A-Z0-9]{1,12}$/;

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const utcStamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function buildIcs({ ref, start, end, senderEmail }) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Smart Scheduling//Scheduler Prototype//EN",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${ref}@smartscheduling.demo`,
    `DTSTAMP:${utcStamp(new Date())}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(end)}`,
    "SUMMARY:Intro call (Smart Scheduling)",
    `DESCRIPTION:Video link will be sent by email. Booking reference: ${ref}`,
    `ORGANIZER;CN=Smart Scheduling:mailto:${senderEmail}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

function buildHtml({ name, ref, when, timeZone }) {
  const row = (k, v) =>
    `<tr><td style="padding:10px 14px;color:#5d6478;font-size:14px;border-bottom:1px solid #e2e5ee">${k}</td>` +
    `<td style="padding:10px 14px;color:#1b2551;font-weight:600;font-size:14px;border-bottom:1px solid #e2e5ee">${v}</td></tr>`;
  return `<!DOCTYPE html><html><body style="margin:0;background:#f6f7fb;font-family:Segoe UI,Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e2e5ee">
      <tr><td style="background:#1b2551;border-bottom:3px solid #f26b21;padding:18px 24px;color:#fff;font-weight:700;font-size:17px">Smart Scheduling</td></tr>
      <tr><td style="padding:28px 24px 8px">
        <h1 style="margin:0 0 8px;color:#1b2551;font-size:22px">You're booked, ${escapeHtml(name)}!</h1>
        <p style="margin:0;color:#5d6478;font-size:15px">Your intro call is confirmed. The calendar invite is attached.</p>
      </td></tr>
      <tr><td style="padding:16px 24px">
        <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e5ee;border-radius:10px;border-collapse:separate">
          ${row("What", "Intro call with our team")}
          ${row("When", escapeHtml(when))}
          ${row("Time zone", escapeHtml(timeZone))}
          ${row("Reference", escapeHtml(ref))}
        </table>
      </td></tr>
      <tr><td style="padding:8px 24px 28px;color:#5d6478;font-size:13px">We'll send the video link before the call. Need to change the time? Reply to this email.</td></tr>
    </table>
  </td></tr></table></body></html>`;
}

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  const missing = [!apiKey && "BREVO_API_KEY", !senderEmail && "BREVO_SENDER_EMAIL"].filter(Boolean);
  if (missing.length) {
    // Names only, never values. Helps spot a typo or a key set in the wrong deploy context.
    const similar = Object.keys(process.env).filter((k) => /BREVO/i.test(k) && !["BREVO_API_KEY", "BREVO_SENDER_EMAIL"].includes(k));
    return json(500, {
      error: `Email is not configured on the server. Missing: ${missing.join(", ")}` +
        (similar.length ? `. Found similar names: ${similar.join(", ")}` : ""),
    });
  }

  let data;
  try {
    data = await req.json();
  } catch {
    return json(400, { error: "Invalid request." });
  }

  // Validate everything that comes from the browser
  const name = String(data.name || "").trim().slice(0, 80);
  const email = String(data.email || "").trim().slice(0, 254);
  const ref = String(data.ref || "");
  const when = String(data.when || "").slice(0, 120);
  const timeZone = String(data.timeZone || "UTC").slice(0, 60);
  const start = new Date(data.start);
  const end = new Date(data.end);

  if (name.length < 2 || !EMAIL_RE.test(email) || !REF_RE.test(ref) || !when ||
      isNaN(start) || isNaN(end) || end <= start || end - start > 4 * 60 * 60 * 1000) {
    return json(400, { error: "Invalid booking details." });
  }

  const ics = buildIcs({ ref, start, end, senderEmail });

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "Smart Scheduling", email: senderEmail },
      to: [{ email, name }],
      subject: `Booking confirmed: ${when}`,
      htmlContent: buildHtml({ name, ref, when, timeZone }),
      attachment: [{ name: "smart-scheduling-call.ics", content: Buffer.from(ics).toString("base64") }],
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("Brevo error", res.status, text);
    let detail = "";
    try { detail = JSON.parse(text).message || ""; } catch {}
    return json(502, { error: `Email service error ${res.status}${detail ? ": " + detail : ""}` });
  }
  return json(200, { ok: true });
};
