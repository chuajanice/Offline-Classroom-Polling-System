# syntax=docker/dockerfile:1

# Debian supplies the build tools and OpenSSL used by native dependencies.
FROM node:22-bookworm-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS admin
WORKDIR /app/apps/admin
COPY apps/admin/package.json apps/admin/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm config set maxsockets 3 && \
    for i in 1 2 3 4 5 6 7 8; do \
      npm ci --no-audit --no-fund --prefer-offline --fetch-retries=6 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=180000 && exit 0; \
      echo "npm ci attempt $i failed, retrying in 10s"; sleep 10; \
    done; exit 1
COPY apps/admin/ ./
COPY prisma/ /app/prisma/
COPY docker/healthcheck.mjs /app/docker/healthcheck.mjs
RUN npm run db:generate -- --generator adminClient
RUN DATABASE_URL=mysql://build:build@127.0.0.1:3306/build npm run build
ENV NODE_ENV=production
EXPOSE 3001
CMD ["node", "server.mjs"]

FROM base AS classroom-image
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm config set maxsockets 3 && \
    for i in 1 2 3 4 5 6 7 8; do \
      npm ci --no-audit --no-fund --prefer-offline --fetch-retries=6 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=180000 && exit 0; \
      echo "npm ci attempt $i failed, retrying in 10s"; sleep 10; \
    done; exit 1
COPY . ./
RUN npm run db:generate -- --generator client
RUN DATABASE_URL=mysql://build:build@127.0.0.1:3306/build npm run build
RUN chmod +x docker/entrypoint.sh
ENV NODE_ENV=production
EXPOSE 3000
ENTRYPOINT ["./docker/entrypoint.sh"]

FROM classroom-image AS classroom-test
# Some classroom integration tests exercise the admin services in the same process.
COPY --from=admin /app/apps/admin/node_modules ./apps/admin/node_modules
COPY --from=admin /app/apps/admin/src/generated ./apps/admin/src/generated

FROM classroom-image AS classroom
