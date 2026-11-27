# config_inventory: NestJS API + Angular SPA in one image (the API serves the SPA).
#
#   docker build -t config-inventory .
#   docker build --target tools -t config-inventory-tools .   # same code with dev dependencies (seed)

FROM node:22-alpine AS build
RUN corepack enable
ENV CI=true NG_CLI_ANALYTICS=false
WORKDIR /repo

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# One-off jobs such as `pnpm db:seed` need tsx and the TypeScript sources, which the runtime image
# does not carry. It is declared before `runtime` so a plain `docker build` still produces `runtime`.
# Never deploy this image; it only runs short-lived commands through `docker compose run`.
FROM build AS tools
WORKDIR /repo

FROM node:22-alpine AS runtime
RUN corepack enable
ENV NODE_ENV=production
WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --prod --frozen-lockfile --filter @config-inventory/api

COPY --from=build /repo/apps/api/dist apps/api/dist
COPY --from=build /repo/apps/api/drizzle apps/api/drizzle
COPY --from=build /repo/apps/web/dist/browser apps/web/dist/browser

ENV PORT=3100 RUN_MIGRATIONS=true
EXPOSE 3100
USER node
WORKDIR /app/apps/api

# GET /api/health is public and runs SELECT 1 against MySQL. The start period covers the migrations.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/api/health" || exit 1

CMD ["node", "dist/main.js"]
