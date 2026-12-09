# ELIMU TRACE

ELIMU TRACE is a React/Vite frontend with an Express API, PostgreSQL database,
and Prisma data layer. The public GitHub Pages site hosts the static frontend:

https://marc140.github.io/FRANCISELIMUTRACE/

## Local development

1. Install Node.js 20 or newer and PostgreSQL.
2. Install dependencies with `npm ci`.
3. Copy `.env.example` to `.env` and set `DATABASE_URL`.
4. Set distinct `JWT_SECRET` and `JWT_REFRESH_SECRET` values. Generate each
   locally with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.
5. Apply the Prisma migrations with `npm run prisma:migrate`.
6. Start the API with `npm run dev:server` and the frontend with `npm run dev`.

The development frontend proxies `/api` requests to `http://127.0.0.1:4000`.
To create an administrator account, set `ADMIN_SEED_EMAIL` and
`ADMIN_SEED_PASSWORD`, then run `npm run prisma:seed`.

The authentication update adds teacher registration and optional learner
identity fields. Apply the additive `0002_teacher_registration` migration
before deploying the updated API; it preserves existing student records.
Teachers can register only against approved institutions, and institution
administrators approve teacher accounts through the institution-scoped API.

## Authentication configuration

The API uses short-lived access JWTs and rotating refresh JWTs in HTTP-only
cookies. Refresh-token digests, rather than raw refresh tokens, are stored in
the database. Production requires distinct JWT secrets of at least 32
characters. Production cookies require HTTPS and use `SameSite=None` so the
GitHub Pages frontend can call a separately hosted API. State-changing API
requests also require an exact `Origin` match with `FRONTEND_ORIGIN`.

Password reset emails require SMTP configuration in the API environment:
`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and `SMTP_FROM`. Set `SMTP_USER` and
`SMTP_PASSWORD` when the relay requires authentication. `FRONTEND_URL` is the
full frontend base URL used to construct reset links; for GitHub Pages, include
the repository path. `FRONTEND_ORIGIN` is only the origin, without a path.

## Public deployment status

GitHub Pages deploys the frontend only. It does not host the Express API or
PostgreSQL database, so sign-in, registration, recovery, and other database
features are unavailable on the public site until an API and database have
been deployed and configured. Configure the repository variable `VITE_API_URL`
with the HTTPS API base URL to include it in the next Pages build. Configure
the API's `FRONTEND_ORIGIN` as `https://marc140.github.io`, and set production
secrets and SMTP credentials in the API hosting provider; do not put secrets
in Vite variables or source control.

## Verification

- `npm test` runs the focused authentication utility tests.
- `npm run lint` runs Oxlint.
- `npm run build` creates the GitHub Pages frontend in `dist`.

Database-backed registration, login, refresh, reset-email delivery and
authorization still require a reachable PostgreSQL database and configured
production API. The browser smoke check verifies auth pages render; it does
not replace an integration test against a configured database and SMTP relay.
