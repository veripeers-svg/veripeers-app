# VeriPeers — Deploy Guide (free platform, shareable live link)

This package is the full VeriPeers app — current version, including the
Community Magnet layer — as ONE service: the Bun server serves the built
client, the actions API, and a local SQLite database. It deploys with
Docker on Render's free tier, and the same Dockerfile works on similar
free Docker hosts.

This is a shareable demo deployment. Read "Honest free-tier limits"
before inviting real members.

## Before you start

- A GitHub account (free) — the code goes in a repository there.
- A Render account (free) — sign up at render.com, ideally with the same
  GitHub account so connecting the repository is one click.
- A strong admin password you choose yourself (8+ characters). You will
  type it into Render only. It is not in this package and must never be
  committed to GitHub.

## Step 1 — Put this folder on GitHub

1. Create a new repository on GitHub, e.g. `veripeers-app`.
   Private is fine — Render can deploy from a private repo you connect.
2. Upload the CONTENTS of this `VeriPeers-Deploy` folder to the repo
   root (Dockerfile, render.yaml, package.json, client/, server/,
   drizzle/ must sit at the top level of the repo).
   The included .gitignore already excludes node_modules, the built
   client, database files and .env — do not force-add them.

## Step 2 — Create the Render service

1. In Render: **New + → Blueprint**, connect GitHub, pick the repo.
   Render reads `render.yaml` and proposes one free web service
   named `veripeers-app` using the Dockerfile.
2. When asked for **ADMIN_PASSWORD**, type the strong password you
   chose. This becomes the password for the staff Admin account
   (admin@demo.veripeers.in). If you skip it, the admin account is
   seeded locked and nobody — including you — can open the Admin Panel
   until you set it in the service's Environment settings and reload
   the app.
3. Click **Apply / Create**. The first build takes a few minutes
   (install dependencies, build the client, start the server).
4. Render gives you a live link like `veripeers-app.onrender.com`.
   That is the link you share.

Do NOT point the veripeers.com domain or its DNS at this deploy. It is a
demo on a free host; the live website stays exactly as it is.

## Step 3 — First load

Open the link once yourself before sharing. On first load the app
creates its database, applies all migrations, and seeds its clearly
labelled demo data (demo members, problems, communities). Then:

- Try the one-tap demo sign-ins on the sign-in page: Founder, Mentor
  and Mentee demo accounts (password `demo1234` if typed manually:
  aarav@demo.veripeers.in, priya@demo.veripeers.in,
  rohan@demo.veripeers.in). These are demo accounts for trying the
  product — anyone with the link can use them, so treat everything in
  this deployment as public demo data.
- Sign in as Admin with admin@demo.veripeers.in and the ADMIN_PASSWORD
  you set on Render. The admin login is deliberately NOT shown on the
  sign-in page.

## Environment variables

| Name | Required | Meaning |
|---|---|---|
| ADMIN_PASSWORD | Yes, before first run | Staff Admin account password (8+ characters). Stored only in Render's environment settings. Changing it there and reloading the app rotates the admin password. |
| PORT | No | Set automatically by Render. Locally defaults to 8787. |

## Honest free-tier limits

- **Sleeps when idle.** Free services spin down after inactivity; the
  first visit after a sleep can take up to a minute to wake. Warn
  people you share the link with, or open it yourself just before.
- **Data resets.** The SQLite database file lives on the free host's
  ephemeral disk. Every restart or redeploy wipes it, and the app
  re-seeds the demo data on next load. Accounts people create, problems
  they post, and messages they send will NOT survive. This deployment
  is for showing the product, not for real members yet.
- **Demo accounts are public.** The one-tap demo sign-ins are a feature
  for demos and a risk for anything real. Do not put real personal
  data into this deployment.

## Running it locally (optional)

With Bun installed: `bun install`, then set ADMIN_PASSWORD in your
shell, then `bun run start` and open localhost port 8787.
Delete `veripeers.db` to start completely fresh.

## Before real members (later, not now)

1. Persistent database (paid disk or a hosted Postgres/SQLite service)
   so data survives restarts.
2. Delete all demo accounts and demo seed data; disable the seed
   actions and one-tap demo sign-in.
3. Real authentication: Google OAuth with server-side sessions
   (current auth is email + password with a client-side session —
   an MVP limitation documented in the code).
4. A real QR library for the VPID card (current code is a QR-style
   pattern, not camera-scannable).
5. Your own domain with HTTPS, backups, and monitoring.

## What is in this package

- `client/` — React client source and index.html
- `server/src/actions.ts` — all server actions (single source of truth)
- `server/src/schema.ts` — database schema
- `server/local-server.ts` — standalone Bun server (actions API + static client)
- `server/src/sdk.ts`, `client/src/action-client.ts`, `fields.ts`,
  `safe-area.tsx` — small shims replacing the hosted runtime imports
- `drizzle/` — SQL migrations 0001–0011 (0011 = Community Magnet layer)
- `Dockerfile`, `render.yaml` — deployment configuration
