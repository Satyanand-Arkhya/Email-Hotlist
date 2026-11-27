# Production images (Project Plan 10.6). Three targets from one build:
#
#   app      Next.js server (standalone output)            docker build --target app -t email-portal-app .
#   worker   background sender (bundled, prod deps only)   docker build --target worker -t email-portal-worker .
#   migrate  one-off: migrations, app-account password, first Admin   (--target migrate)
#
# All run as the unprivileged "node" user, with no build tools, source maps or dev files in app / worker.
# Settings come only from the environment at run time (never baked into an image).

ARG NODE_IMAGE=node:24-alpine

# ---------- dependencies (all, for building) ----------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

# ---------- build ----------
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
RUN pnpm exec prisma generate && pnpm build && pnpm build:worker

# ---------- production-only dependencies (worker) ----------
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

# ---------- app ----------
FROM ${NODE_IMAGE} AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=root:root /app/.next/standalone ./
COPY --from=build --chown=root:root /app/.next/static ./.next/static
COPY --from=build --chown=root:root /app/public ./public
# Files belong to root and are read-only for the app user: a compromised process can't change its own code.
# Only Next's cache folder is writable.
RUN mkdir -p .next/cache && chown node:node .next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]

# ---------- worker ----------
FROM ${NODE_IMAGE} AS worker
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps --chown=root:root /app/node_modules ./node_modules
COPY --from=build --chown=root:root /app/package.json ./
COPY --from=build --chown=root:root /app/dist/worker.mjs ./dist/worker.mjs
USER node
CMD ["node", "--conditions=react-server", "dist/worker.mjs"]

# ---------- migrate (one-off job) ----------
FROM deps AS migrate
COPY --from=build --chown=root:root /app/src ./src
COPY --from=build --chown=root:root /app/scripts ./scripts
COPY --from=build --chown=root:root /app/tsconfig.json ./
ENV NODE_ENV=production
USER node
# Applies pending migrations as the owner, sets the app account's password, creates the first Admin if none exists.
# (Plain node, not pnpm: corepack would try to download pnpm again for this user at run time.)
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && node node_modules/tsx/dist/cli.mjs scripts/db-app-role.ts && node node_modules/tsx/dist/cli.mjs prisma/seed.ts"]
