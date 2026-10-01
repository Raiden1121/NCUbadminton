FROM node:22-bookworm-slim AS build

WORKDIR /workspace
COPY package.json package-lock.json tsconfig.base.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
COPY backend/packages/api-contract/package.json backend/packages/api-contract/package.json
COPY backend/packages/config/package.json backend/packages/config/package.json
COPY backend/packages/shared/package.json backend/packages/shared/package.json
RUN npm ci

COPY frontend frontend
COPY backend/packages/api-contract backend/packages/api-contract
COPY backend/packages/config backend/packages/config
COPY backend/packages/shared backend/packages/shared
RUN npm run build:packages \
  && npm --workspace @ncu-mis-badminton/web run build

FROM caddy:2-alpine AS runtime
COPY --from=build /workspace/frontend/dist /srv
COPY deploy/Caddyfile /etc/caddy/Caddyfile
