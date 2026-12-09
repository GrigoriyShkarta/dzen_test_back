FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build && npx tsc prisma/seed.ts --outDir dist-seed --module commonjs --target ES2023 --esModuleInterop --skipLibCheck

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --chown=node:node package*.json ./
COPY --chown=node:node prisma ./prisma
RUN npm ci --omit=dev && npx prisma generate && npm cache clean --force && chown -R node:node /app

COPY --chown=node:node --from=builder /app/dist ./dist
COPY --chown=node:node --from=builder /app/dist-seed ./dist-seed

USER node
EXPOSE 4000
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main"]
