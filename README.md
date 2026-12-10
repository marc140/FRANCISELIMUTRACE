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
requests require an exact `Origin` match with one of the comma-separated
`FRONTEND_ORIGINS` values. The legacy single-origin `FRONTEND_ORIGIN` remains
supported.

Password reset emails require SMTP configuration in the API environment:
`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and `SMTP_FROM`. Set `SMTP_USER` and
`SMTP_PASSWORD` when the relay requires authentication. `FRONTEND_URL` is the
full frontend base URL used to construct reset links; for GitHub Pages, include
the repository path. `FRONTEND_ORIGIN` is only the origin, without a path.

## Production deployment: Render and Neon

The repository includes a Render Blueprint in `render.yaml`. Create a Neon
PostgreSQL database, then configure these Render environment variables without
committing their values:

- `DATABASE_URL`: Neon pooled connection string for the running API.
- `DIRECT_URL`: Neon direct, non-pooled connection string for Prisma migrations.
- `JWT_SECRET` and `JWT_REFRESH_SECRET`: distinct random secrets of at least
  32 characters. Generate each separately with
  `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.
- `FRONTEND_ORIGINS`: `https://marc140.github.io`.
- `FRONTEND_URL`: `https://marc140.github.io/FRANCISELIMUTRACE`.

Render supplies `PORT`. The Blueprint builds with `npm ci && npm run
prisma:generate`, then starts with `npm run prisma:deploy && npm start`.
`prisma:deploy` runs `prisma migrate deploy`; it does not reset or seed the
database. The API health check is `/api/health`.

After Render deploys, set the GitHub repository **Actions variable**
`VITE_API_URL` to the HTTPS API base URL (for example,
`https://elimu-trace-api.onrender.com`, with no trailing slash), then run the
Pages workflow from **Actions → Deploy ELIMU TRACE to GitHub Pages → Run
workflow**. The existing workflow already passes this variable to the Vite
build and retains the `/FRANCISELIMUTRACE/` base path. `VITE_API_URL` is public
configuration; never put database URLs, JWT secrets, or private keys in Vite
variables.

For manual production commands, after setting the environment variables:

```sh
npm ci
npm run prisma:generate
npm run prisma:deploy
npm start
```

GitHub Pages hosts only the static frontend; deploying it does not deploy the
API or database. Cross-site authentication depends on the browser accepting
secure `SameSite=None` cookies from the Render API.

## Verification

- `npm test` runs the focused authentication utility tests.
- `npm run lint` runs Oxlint.
- `npm run build` creates the GitHub Pages frontend in `dist`.

Database-backed registration, login, refresh, reset-email delivery and
authorization still require a reachable PostgreSQL database and configured
production API. The browser smoke check verifies auth pages render; it does
not replace an integration test against a configured database and SMTP relay.
