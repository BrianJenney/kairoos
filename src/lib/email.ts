import { Resend } from "resend";

interface EodEmailPayload {
  recipients: string[];
  callerName: string;
  reportDate: Date;
  dials: number;
  pickups: number;
  sets: number;
  leads: number;
  notes: string | null;
  recordingLinks: string[];
}

export async function sendEodEmail(payload: EodEmailPayload) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || payload.recipients.length === 0) return;

  const resend = new Resend(apiKey);
  const dateLabel = payload.reportDate.toLocaleDateString();

  try {
    await resend.emails.send({
      from: process.env.EOD_EMAIL_FROM ?? "Kairoos <eod@kairoscales.com>",
      to: payload.recipients,
      subject: `EOD report — ${payload.callerName} — ${dateLabel}`,
      html: `
        <p><strong>${payload.callerName}</strong> submitted their end-of-day report for ${dateLabel}.</p>
        <ul>
          <li>Dials: ${payload.dials}</li>
          <li>Pickups: ${payload.pickups}</li>
          <li>Sets: ${payload.sets}</li>
          <li>Leads: ${payload.leads}</li>
        </ul>
        ${payload.notes ? `<p><strong>Notes:</strong> ${payload.notes}</p>` : ""}
        ${
          payload.recordingLinks.length > 0
            ? `<p><strong>Recordings:</strong></p><ul>${payload.recordingLinks
                .map((link) => `<li><a href="${link}">${link}</a></li>`)
                .join("")}</ul>`
            : ""
        }
      `,
    });
  } catch (error) {
    console.error("Failed to send EOD email:", error);
  }
}
