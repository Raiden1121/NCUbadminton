FROM node:20-bookworm-slim AS build

WORKDIR /workspace
COPY package.json package-lock.json tsconfig.base.json ./
COPY backend/package.json backend/package.json
COPY backend/packages/api-contract/package.json backend/packages/api-contract/package.json
COPY backend/packages/config/package.json backend/packages/config/package.json
COPY backend/packages/shared/package.json backend/packages/shared/package.json
RUN npm ci

COPY backend backend
RUN npx prisma generate --schema backend/prisma/schema.prisma
RUN npm --workspace backend run build

FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=build /workspace/package.json /workspace/package-lock.json /workspace/tsconfig.base.json ./
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/backend/package.json backend/package.json
COPY --from=build /workspace/backend/dist backend/dist
COPY --from=build /workspace/backend/prisma backend/prisma
COPY --from=build /workspace/backend/packages backend/packages
EXPOSE 3000
CMD ["node", "backend/dist/server.js"]
