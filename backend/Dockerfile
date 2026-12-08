FROM node:22.23.5-alpine3.24@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json .npmrc ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY vendor ./vendor
COPY scripts/patch-loaders-polyfills.mjs scripts/patch-loaders-polyfills.mjs

RUN npm install --global npm@11.21.0 && npm ci

COPY backend ./backend
COPY scripts/copy-backend-assets.mjs scripts/copy-backend-assets.mjs
COPY scripts/haven-plugin.mjs scripts/haven-plugin.mjs
RUN npm run build -w backend

FROM node:22.23.5-alpine3.24@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS runner
WORKDIR /app

RUN apk upgrade --no-cache && apk add --no-cache ca-certificates \
    && addgroup -S app && adduser -S app -G app

COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/package.json
COPY vendor ./vendor
COPY scripts/patch-loaders-polyfills.mjs scripts/patch-loaders-polyfills.mjs
RUN npm install --global npm@11.21.0 && npm ci --omit=dev \
    && npm cache clean --force \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn* \
       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg \
    && apk del apk-tools

COPY --from=builder /app/backend/dist ./backend/dist
COPY plugins/pdf-watermark/backend/fonts ./plugins/pdf-watermark/backend/fonts
COPY LICENSE NOTICE THIRD_PARTY_NOTICES.md /usr/share/haven/licenses/
COPY licenses /usr/share/haven/licenses/third-party/

ENV NODE_OPTIONS="--max-old-space-size=1536"
USER app
WORKDIR /app/backend
EXPOSE 3000
CMD ["node", "dist/main.js"]
