# ---- Base Stage ----
FROM node:22-slim AS base

WORKDIR /app

# Install OpenSSL required by Prisma query engine
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

COPY package*.json ./

# ---- Development Stage (Hot Reload with Docker Compose Watch) ----
FROM base AS dev

ENV NODE_ENV=development

RUN npm ci
COPY prisma ./prisma/
RUN npx prisma generate
COPY . .

EXPOSE 3000
CMD ["npm", "run", "start:dev"]

# ---- Build Stage ----
FROM dev AS builder

RUN npm run build

# ---- Production Stage ----
FROM base AS runner

ENV NODE_ENV=production

# Install only production dependencies and reuse generated Prisma client + compiled dist
RUN npm ci --omit=dev
COPY prisma ./prisma/
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/dist ./dist

EXPOSE 3000
CMD ["node", "dist/src/main"]
