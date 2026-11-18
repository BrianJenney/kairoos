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
npm run typecheck
```

## Client dashboards

Signed-in client users open `/client` and see only the account they are assigned to. Admins open the same URL and see every client, with each caller's calls, contacts, meetings, and conversions. `/clientdashboard` redirects there.

End-of-day reports arrive at `POST /api/tally-webhook?secret=...` (form `Y5XvbB` unless `TALLY_FORM_ID` is set). The report date is the submission time minus 6 hours, read as a New York calendar date, so submissions before 6:00 AM New York count for the previous day.

To load history from a CSV export of the EOD sheet, without writing anything:

```sh
npx tsx scripts/import-eod-csv.ts ./eod.csv --client "ABCNS"
```

Add `--write` to upsert rows. Add `--create-clients` with `--write` to create client records that are not in the database yet. Point `DATABASE_URL` at the database you mean to fill.

## Current calendar status

Calendar synchronization is not implemented. Adding credentials alone will not enable it. The integration guide describes the proposed first implementation and its acceptance checks; it does not describe a shipped feature.
