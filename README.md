# Kairoos

Caller performance dashboard for Kairos Scales. Built with Next.js, React, Clerk authentication, Prisma/Postgres, and optional Resend email and Tally submissions.

- [Ownership and deployment handoff](docs/HANDOFF.md)
- [Calendar integration instructions for T and his coding agent](docs/CALENDAR-INTEGRATION.md)
- [Blank environment variable template](.env.example)

## Run locally

Use the Node version in `.nvmrc`. Install dependencies with `npm ci`, copy `.env.example` to `.env`, and fill it with development credentials from accounts you control. The Prisma configuration loads `.env`; Next.js loads it too. Never commit the populated file.

```sh
npm ci
npx prisma generate --config prisma7.config.ts
npm run dev
```

On a new, empty development database, apply the checked-in migrations before using the app:

```sh
npx prisma migrate deploy --config prisma7.config.ts
```

Use a separate development database and Clerk instance. See the handoff guide before touching an existing production database. Do not run seed scripts against production.

## Checks and build

```sh
npm run lint
npx prisma generate --config prisma7.config.ts
npm run build
```

On Vercel, set the build command to `npx prisma generate --config prisma7.config.ts && npm run build` because generated Prisma files are excluded from Git. Database migrations are a separate, reviewed step.

```sh
npm test
```

## Metrics rollout

Dials and contacts come from end-of-day reports. Bookings come from the handoff forms. Shows and closes come from the Log outcome button. Until `METRICS_OFFER_ALLOWLIST` is `*`, Caller Performance and the Leaderboard include only the pilot offer named by `pilotOfferKey` in `KAIROOS_DIRECTORY`. Submissions that cannot be credited (unknown caller, unknown offer, unreadable counts, or a handoff with no prospect email) stay on the Needs a match list and are not added to anyone's totals.

The hourly Vercel cron calls `/api/cron/reconcile`. That route rebuilds yesterday from the stored reports at 09:00 Europe/Ljubljana, including across daylight saving time. Set `CRON_SECRET` in the production environment. Apply `prisma migrate deploy` before the new columns are used. Point the three Tally form webhooks at `/api/tally-webhook?secret=...` so submissions land here.

## Client and caller directory

The list of clients and callers is private, so it lives in the `KAIROOS_DIRECTORY` environment variable, not in the code. The app does not start without it. It is one JSON object:

```json
{
  "offers": [
    {
      "key": "acme-media",
      "canonical": "Acme Media",
      "aliases": ["acme media", "acme"],
      "emails": ["owner@acmemedia.example"],
      "domains": ["acmemedia.example"]
    }
  ],
  "pilotOfferKey": "acme-media",
  "callerEmailAliases": { "personal.inbox@mail.example": "roster.inbox@mail.example" },
  "callerNameAliases": { "jane d": "roster.inbox@mail.example" },
  "tallyForms": {
    "eod": ["EOD form id"],
    "handoff": ["handoff form id"],
    "playerHandoff": { "formId": "player handoff form id", "offer": "Acme Media" }
  }
}
```

- `offers`: one entry per client. `aliases` are what people type in form dropdowns and the roster, lowercase with punctuation removed. `emails` and `domains` match the client inbox typed on the handoff form.
- `pilotOfferKey`: the offer used when `METRICS_OFFER_ALLOWLIST` is unset.
- `callerEmailAliases` and `callerNameAliases`: map a form email or a lowercase name to the caller's roster email when they are the same person.
- `tallyForms`: Tally form ids for each kind of submission. `playerHandoff` is the handoff form that uses player fields and always belongs to one offer.

To add a client or an alias, edit the variable in Vercel (Settings → Environment Variables) and redeploy. Tests use made-up data from `src/lib/testDirectory.ts`.

## Current calendar status

Calendar synchronization is not implemented. Adding credentials alone will not enable it. The integration guide describes the proposed first implementation and its acceptance checks; it does not describe a shipped feature.
