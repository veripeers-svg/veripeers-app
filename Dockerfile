# VeriPeers — deploy edition (single service: Bun server + built client + SQLite)
# Works on Render's free tier and similar Docker hosts. See README-DEPLOY.md.
FROM oven/bun:1

WORKDIR /app

# Install dependencies first (better layer caching).
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Copy the app source and build the client into client/dist.
COPY . .
RUN bun run build

# The host injects PORT (Render sets it automatically). The server reads
# process.env.PORT and falls back to 8787 locally.
ENV PORT=8787
EXPOSE 8787

# ADMIN_PASSWORD must be set in the host's environment settings before
# first run — it is never baked into this image. If unset, the admin
# account stays locked (see server/src/actions.ts, seedAdminDemo).
CMD ["bun", "run", "server/local-server.ts"]
