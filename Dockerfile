# One image: the Next.js app, ffmpeg (ffprobe reads uploaded reels), and the
# migrations. Media (reels waiting to be published and their cover images)
# lives under /app/.media — mount a persistent volume there.
FROM node:24-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@11.2.2 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Placeholders: the build only needs env validation to pass; no page is
# rendered against a live database at build time.
ENV DATABASE_URL=postgres://build:build@localhost:5432/build \
    CRON_SECRET=build-placeholder-cron-secret-0001 \
    APP_SECRET=build-placeholder-secret-value-0001 \
    NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM base AS run
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
# Full app rather than standalone output: drizzle-kit (a dev dependency) runs
# the migrations on boot.
COPY --from=build /app ./
RUN mkdir -p /app/.media
EXPOSE 3000
CMD ["sh", "-c", "pnpm db:migrate && pnpm start -p ${PORT:-3000}"]
