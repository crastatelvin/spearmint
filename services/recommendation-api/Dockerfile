# Dockerfile for recommendation-api
FROM node:26-alpine

RUN apk add --no-cache libc6-compat python3 make g++
WORKDIR /app

# Copy root config
COPY package.json ./
COPY tsconfig.base.json ./tsconfig.base.json

# Copy all package source
COPY packages/shared ./packages/shared
COPY packages/llm-gateway ./packages/llm-gateway
COPY services/recommendation-api/src ./services/recommendation-api/src
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/shared/tsconfig.json ./packages/shared/tsconfig.json
COPY packages/llm-gateway/package.json ./packages/llm-gateway/package.json
COPY packages/llm-gateway/tsconfig.json ./packages/llm-gateway/tsconfig.json
COPY services/recommendation-api/package.json ./services/recommendation-api/package.json
COPY services/recommendation-api/package-lock.json ./services/recommendation-api/package-lock.json
COPY services/recommendation-api/tsconfig.json ./services/recommendation-api/tsconfig.json

# Build shared
WORKDIR /app/packages/shared
RUN npm install --ignore-scripts && npm run build

# Build llm-gateway
WORKDIR /app/packages/llm-gateway
RUN npm install --ignore-scripts && npm run build

# Build recommendation-api
WORKDIR /app/services/recommendation-api
RUN npm install --ignore-scripts && npm run build

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nodejs
RUN chown -R nodejs:nodejs /app

USER nodejs
EXPOSE 3000
CMD ["node", "dist/index.js"]
