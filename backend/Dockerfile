FROM node:22-bookworm-slim AS build

WORKDIR /workspace
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json backend/package.json
COPY backend/packages/api-contract/package.json backend/packages/api-contract/package.json
COPY backend/packages/config/package.json backend/packages/config/package.json
COPY backend/packages/shared/package.json backend/packages/shared/package.json
RUN npm ci

COPY backend backend
RUN npx prisma generate --schema backend/prisma/schema.prisma
RUN npm --workspace @ncu-mis-badminton/api-contract run build \
  && npm --workspace @ncu-mis-badminton/config run build \
  && npm --workspace @ncu-mis-badminton/shared run build \
  && npm --workspace backend run build

FROM build AS migration
ENV NODE_ENV=production
USER node
CMD ["npx", "prisma", "migrate", "deploy", "--schema", "backend/prisma/schema.prisma"]

FROM build AS runtime-deps
RUN npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /workspace
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
COPY --from=runtime-deps /workspace/package.json /workspace/package-lock.json ./
COPY --from=runtime-deps /workspace/node_modules ./node_modules
COPY --from=build /workspace/backend/package.json backend/package.json
COPY --from=build /workspace/backend/dist backend/dist
COPY --from=build /workspace/backend/prisma backend/prisma
COPY --from=build /workspace/backend/packages backend/packages
USER node
EXPOSE 3000
# tsc runs with rootDir "." and compiles src/, scripts/ and tests/, so the
# emitted entrypoint keeps its src/ prefix: backend/dist/src/server.js.
CMD ["node", "backend/dist/src/server.js"]
