# Calendar integration for T and his coding agent

## Status and first decision

This is an implementation brief, not a working integration. The current code has no Meeting model, calendar connection, OAuth callback, sync job, calendar webhook, or meeting UI. Entering credentials will not create those features.

First identify the booking provider used by actual clients. Start with one provider and one consenting client. Default to importing bookings into the app; editing or rescheduling from inside Kairoos is a separate feature. A booking link by itself does not authorize reading private appointments or receiving changes.

Prefer the booking system's API/webhooks when it provides meeting details and caller tracking. If clients only use Google/Outlook calendars, use delegated calendar access instead. A calendar event may identify the prospect but does not necessarily identify the caller who booked it. Solve caller attribution explicitly.

## Credentials: choose only the matching provider

These are proposed integration settings, not variables read by the current app. The implementer must document exact variable names and callback/webhook routes when adding the chosen integration. Do not buy a plan or generate every credential below in advance.

| Provider path | Account owner supplies | Clients supply |
| --- | --- | --- |
| Calendly, one account pilot | An authorized personal access token, webhook signing key/configuration, and verified API/webhook entitlement on the account's plan | Access to the actual scheduling account; T's token only covers resources that account may access |
| Calendly, independent client accounts | A registered OAuth application with client ID, client secret, final callback URL, and webhook configuration | Each client authorizes their account through Connect; no passwords or personal keys sent to Brian |
| Google Calendar | Google Cloud project with Calendar API enabled, OAuth consent configuration, web OAuth client ID/secret, and final callback URL | Each calendar owner authorizes limited read access and chooses the calendar to import |
| Outlook / another booking tool | Provider-specific app registration/authentication and webhook setup, to be documented after selection | Authorization for the relevant account/calendar |

Calendly supports personal tokens and OAuth. Check its current account/plan requirements before choosing the pilot route. Reschedules produce cancellation/creation notifications, which must be linked so one appointment is not counted twice. See [Calendly developer documentation](https://developer.calendly.com/) and [reschedule payloads](https://developer.calendly.com/docs/api-guides/see-how-webhook-payloads-change-when-invitees-reschedule-events).

Private Google calendar access needs authorization, not just a generic Google API key. Request event-read access and calendar-list-read access only as needed for selecting calendars. Plan for consent/verification requirements before opening the connection flow to external clients. See [Google Calendar scopes](https://developers.google.com/workspace/calendar/api/auth).

The implementation also needs a server-side encryption key for stored OAuth refresh tokens or client-specific credentials, and an authentication secret for any scheduled sync endpoint. Keep shared application secrets in Vercel environment variables; store each client's connection tokens encrypted in the database. Do not reuse one client's token for all clients. Calendar owners should be able to disconnect and revoke access.

## Smallest complete implementation

Reuse existing Clerk authentication, Prisma/Postgres, Client, Caller, Offer, admin authorization, and house UI components. Inspect existing access checks and migrations before editing.

1. Add a connection record tied to the authorized client/account and selected provider calendar. Store encrypted credentials, sync status, and provider cursor/subscription metadata as needed.
2. Add a meeting record tied to that connection, Client, optional Offer, and attributed Caller. Store prospect name/email, start/end timestamps, timezone, status, meeting URL, external event/invitee IDs, and reschedule linkage as applicable. Use a provider-appropriate unique key scoped to the connection; account for group events with multiple invitees.
3. Establish caller attribution using a supported tracking field or a verified booking flow carrying an internal caller reference. Validate and authorize that reference on the server. Do not trust arbitrary tracking parameters as identity. If attribution is missing, display Unassigned for admin review rather than guessing from an attendee.
4. Backfill upcoming bookings, then ingest changes. Validate webhook signatures/authorization before processing; deduplicate retries, handle out-of-order messages, and preserve cancellation/reschedule history. Do not reset caller attribution on a reschedule.
5. Add scheduled reconciliation to recover missed notifications. Google watch channels expire and need renewal; push messages signal a change and require fetching data. Handle invalid sync tokens with a full resync. See [Google push notifications](https://developers.google.com/workspace/calendar/api/guides/push) and [incremental sync](https://developers.google.com/workspace/calendar/api/guides/sync).
6. Add an admin Meetings page with an agenda/calendar, client/caller/status filters, and explicit timezone display. Store instants in UTC and display IANA timezones such as `America/New_York` for daylight saving. Restrict clients to their own authorized records; callers see only records allowed by the existing role policy. Admins may see all authorized connections.
7. Show connection health and last successful sync; surface failed/revoked connections instead of silently presenting stale meetings as current. Document connect, disconnect, reconnect, and recovery steps.

Use Vercel route handlers for requests/webhooks and scheduled bounded sync runs, not a continuously running server or an in-memory timer. Document the actual public HTTPS callback/subscription URLs after confirming the production domain. Do not tell T to configure routes that have not been implemented and deployed.

## Required checks before calling it working

- Book a meeting: correct client, prospect, caller, and timezone appear.
- Reschedule: new time appears, the old slot is no longer active, and caller attribution is preserved.
- Cancel: the meeting stops appearing as upcoming and active.
- Replay a webhook and deliver notifications out of order: no duplicate or reverted meeting appears.
- Try an invalid webhook signature, tampered caller reference, and another client's request: reject unauthorized changes/access.
- Simulate missed notifications and expired credentials: reconciliation or a visible reconnect flow recovers without data loss.
- Verify multiple clients and a daylight-saving boundary. Existing reports, authentication, and optional email/Tally flows continue working.

Keep focused automated checks around payload mapping, idempotency/order handling, attribution, and authorization. Record exact credential names, scopes, webhook setup, plan requirements, and test results in this guide after implementation.
