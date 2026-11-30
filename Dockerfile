# Pollify app image (Next.js + Prisma). Debian-based on purpose: the "argon2"
# package compiles native code and often fails on Alpine.
FROM node:22-bookworm-slim

# Build tools for argon2, OpenSSL for Prisma's engines.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install packages first so Docker can cache this layer between builds.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Generate the Prisma client and build Next.js. A throw-away URL is used here
# only because the tools expect the variable to exist; no database is contacted.
ARG BUILD_DATABASE_URL="mysql://build:build@localhost:3306/build"
RUN DATABASE_URL="$BUILD_DATABASE_URL" npx prisma generate \
 && DATABASE_URL="$BUILD_DATABASE_URL" npm run build

# Make sure the startup script has Linux line endings and is executable.
RUN sed -i 's/\r$//' docker/entrypoint.sh && chmod +x docker/entrypoint.sh

ENV NODE_ENV=production
EXPOSE 3000
ENTRYPOINT ["./docker/entrypoint.sh"]
