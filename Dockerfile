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
RUN npm ci
COPY apps/admin/ ./
COPY prisma/ /app/prisma/
RUN npm run db:generate -- --generator adminClient
RUN DATABASE_URL=mysql://build:build@127.0.0.1:3306/build npm run build
ENV NODE_ENV=production
EXPOSE 3001
CMD ["node", "server.mjs"]

FROM base AS classroom
COPY package.json package-lock.json ./
RUN npm ci
COPY . ./
RUN npm run db:generate -- --generator client
RUN DATABASE_URL=mysql://build:build@127.0.0.1:3306/build npm run build
RUN chmod +x docker/entrypoint.sh
ENV NODE_ENV=production
EXPOSE 3000
ENTRYPOINT ["./docker/entrypoint.sh"]
