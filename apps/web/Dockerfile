# Our Baby for the home server. Build it with docker compose (see deploy/docker-compose.yml).
# The database lives in a mounted /data folder, never in the image.

FROM node:26-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.16.1
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    OUR_BABY_DATA_DIR=/data \
    OUR_BABY_STATE_DIR=/data
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY deploy/backup.mjs ./backup.mjs
# The one-time parent invite / password reset link maker, for the server:
#   docker compose exec app node scripts/invite-parent.mjs [--reset you@example.com]
COPY scripts/invite-parent.mjs ./scripts/invite-parent.mjs
COPY src/lib/server/auth/core.ts ./src/lib/server/auth/core.ts
# The database lives in /data (a folder on the server), never in the image.
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]
