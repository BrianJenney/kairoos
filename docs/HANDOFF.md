# Kairoos ownership handoff

Prepared November 2, 2026, from the local Kairoos checkout.

- Recipient: Tian (T), supplied by Brian.
- Existing deployed app: https://kairoos-seven.vercel.app/client, supplied by Brian. Transfer this existing project rather than creating a replacement deployment.
- GitHub repository: https://github.com/BrianJenney/kairoos Invite Tian as a collaborator; this collaborator invitation is separate from an ownership transfer.
- Still needed for ownership transfer: Tian's confirmed GitHub username/organization and destination Vercel team.

## Current state

The app has caller, client, offer, admin, and end-of-day reporting code. It uses Clerk for sign-in, Postgres through Prisma, optional Resend email, and an optional Tally webhook. Calendar sync is not built.

At initial inspection, the local repository had only the original scaffold commit, substantial uncommitted app code, and no Git remote. A private GitHub repository was subsequently created using the signed-in browser. The app is being imported as a source snapshot through the GitHub connector because shell networking cannot reach GitHub; this import does not commit or reset the local working tree. Use a fresh clone of the published repository for future development rather than assuming local scaffold history matches the imported history. Real-data seed scripts and local agent/editor settings are excluded from the import.

Local Vercel metadata names the project `kairoos`; live deployment settings and whether its code matches this checkout have not been verified. The Vercel connector requires authorization for the current team. No ownership transfer has been completed. GitHub collaborator management requires browser reauthentication before Tian's email invitation can be sent.

## 1. Put the code under T's ownership

The simplest route is a **private repository owned by T or his company**, with Brian invited as a collaborator to publish and maintain the code. T should provide the repository URL, not a GitHub token. Alternatively, Brian can create a private repository and later transfer it through repository Settings → General → Danger Zone → Transfer ownership. The receiving account must meet GitHub's requirements and accept the transfer when required.

Before the first push:

- Review and commit the actual app, migrations, lockfile, `.nvmrc`, and handoff docs. Preserve existing work; do not reset the checkout to the scaffold commit.
- Exclude `.env*` except the blank `.env.example`, `.vercel`, generated Prisma code, build output, dependencies, and database exports.
- Review local agent/editor folders before including them. `scripts/seed-real-sheet-data.ts` contains real names, email addresses, and performance data; do not publish it without reviewing whether that data belongs in the handoff repository. Review all seeds and repository history for credentials and customer data.
- Run the README checks and inspect the staged diff. Do not use `git add .` blindly on this checkout.
- Once the destination URL is known, attach it as `origin` and push the reviewed commit. Reauthenticate locally with `gh auth login` if using the CLI; do not send authentication tokens in chat.

[GitHub transfer documentation](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository)

## 2. Transfer hosting and connected services

Have T create a company-owned Vercel team and invite Brian so the project can be moved. The person transferring must own the source team and be a member of the destination team. Use the existing project's Settings → General → Transfer Project. Confirm the destination, billing, domains, environment variables, and repository connection in the transfer review.

Vercel copies project environment variables, except variables defined in `env`/`build.env` in `vercel.json`. Its transfer flow also handles project configuration and deployments, but integrations need reconnecting. Review the official transfer checklist before proceeding. Preserve the live project until the new owner can deploy and the app passes checks.

Separately inventory ownership of:

| Service | What T must own or control |
| --- | --- |
| GitHub | Private repository, collaborator access, recovery and billing where applicable |
| Vercel | Project, team, billing, production domain, and Git integration |
| Database (Neon or other Postgres) | Existing project, data, backups, connection credentials, and billing |
| Clerk | Existing application, production users, domains, sign-in configuration, and billing |
| Resend, if used | Sending domain, DNS verification, API key, and billing |
| Tally, if used | Form, webhook configuration, and matching webhook secret |
| Domain/DNS | Registrar ownership, renewal, and DNS management; verify separately from hosting |

Prefer retaining the existing database and Clerk application under the correct ownership. A new empty database loses the app's records; a new Clerk application changes user identities and requires a migration/relink plan. Transferring Vercel does not itself transfer these external accounts. Back up production data before any migration. Do not run seeds or reset commands on the live database.

[Vercel project transfer documentation](https://vercel.com/docs/projects/transferring-projects)

## 3. Credentials T needs for the existing app

| Variable | Where to obtain it | Required for |
| --- | --- | --- |
| `DATABASE_URL` | Existing Postgres provider's connection settings | App data; includes a database password |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk dashboard → application API keys | Sign-in; browser-safe publishable key |
| `CLERK_SECRET_KEY` | Same Clerk application and environment | Server authentication; secret |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Set to `/sign-in` | Existing app sign-in route |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Set to `/sign-up` | Existing app sign-up route |
| `RESEND_API_KEY` | Resend account API keys | Optional EOD email; scope the sending key appropriately |
| `EOD_EMAIL_FROM` | Sender address on a Resend-verified domain | Optional EOD email; set explicitly rather than leaving blank |
| `TALLY_WEBHOOK_SECRET` | Generate a strong random secret | Optional Tally integration; match the configured webhook URL |
| `KAIROOS_DIRECTORY` | Private JSON of clients, caller aliases and Tally form ids; see README | Required; the app does not start without it |

T does **not** need a Vercel API token or a GitHub personal access token just to own and deploy through the dashboard/Git integration. Calendar credentials are additional and depend on the selected provider; see the calendar guide.

### Where to enter credentials

1. T opens the correct Vercel team → Kairoos project → Settings → Environment Variables.
2. Add each name and value. Keep private keys as secret/sensitive variables where supported; never prefix private credentials with `NEXT_PUBLIC_`.
3. Select Production for production credentials. Use separate test credentials and a separate database for Preview and Development.
4. Redeploy after changing variables. Changes apply to new deployments, not existing ones.
5. For local development only, fill the ignored `.env` using `.env.example`. Do not upload a populated `.env` to GitHub.

T can enter these himself or invite Brian to the relevant project. He should not send passwords or raw API keys by email/chat. If an existing secret must be handed over, use an agreed password-manager sharing mechanism and rotate temporary credentials after setup. Do not revoke working keys until replacements are tested.

[Vercel environment variables](https://vercel.com/docs/environment-variables)

## 4. Verify before removing Brian's access

- T can open the private repository, access service dashboards, and trigger a successful deployment.
- Existing users can sign in and see the correct caller/client/admin views. T's app account has the ADMIN role; dashboard ownership alone does not grant it.
- Existing clients, caller assignments, reports, and recording links remain present.
- Submit a test EOD report; verify attribution and optional email delivery. Confirm configured Tally submissions still work.
- Confirm the production domain, HTTPS, Clerk redirects, and existing webhook URLs still point to the intended deployment.
- Confirm backups, billing, and recovery are controlled by T. Then remove temporary collaborator access if desired and rotate credentials that were shared.

The existing `scripts/make-admin.ts` provisions an app ADMIN by email, but changes database access rights. Use it only after verifying T's email and the intended database, with `DATABASE_URL` already loaded in the shell. Verify the resulting role through sign-in.

## Message Brian can send T

> I'm preparing Kairoos so you can own the code and hosting. Please send your GitHub username/company organization, Vercel team name, and the scheduling tools your clients use. Invite me as a collaborator where setup help is needed. You can enter API keys directly in your Vercel project—please don't send passwords or raw keys in chat. The current app's setup and the calendar integration plan are documented in the repo. Calendar sync still needs implementation and a real booking/reschedule/cancellation test before it can be used.
