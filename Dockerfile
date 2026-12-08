# syntax=docker/dockerfile:1

# Debian supplies the build tools and OpenSSL used by native dependencies.
FROM node:22-bookworm-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS admin-test-dependencies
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
RUN npm run db:generate -- --generator adminClient

FROM base AS classroom-dependencies
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm config set maxsockets 3 && \
    for i in 1 2 3 4 5 6 7 8; do \
      npm ci --no-audit --no-fund --prefer-offline --fetch-retries=6 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=180000 && exit 0; \
      echo "npm ci attempt $i failed, retrying in 10s"; sleep 10; \
    done; exit 1
FROM classroom-dependencies AS database-tools
COPY prisma.config.ts ./
COPY prisma/ ./prisma/
COPY apps/admin/src/lib/ ./apps/admin/src/lib/
COPY apps/admin/src/services/apply-instructor-changes.service.ts ./apps/admin/src/services/
COPY apps/admin/scripts/apply-instructor-changes.ts ./apps/admin/scripts/
RUN ./node_modules/.bin/prisma generate --generator adminClient

FROM classroom-dependencies AS classroom-image
COPY . ./
RUN npm run db:generate -- --generator client
RUN DATABASE_URL=mysql://build:build@127.0.0.1:3306/build npm run build
RUN chmod +x docker/entrypoint.sh
ENV NODE_ENV=production
EXPOSE 3000
ENTRYPOINT ["./docker/entrypoint.sh"]

FROM classroom-image AS classroom-test
# Some classroom integration tests exercise the admin services in the same process.
COPY --from=admin-test-dependencies /app/apps/admin/node_modules ./apps/admin/node_modules
COPY --from=admin-test-dependencies /app/apps/admin/src/generated ./apps/admin/src/generated

FROM classroom-image AS classroom
