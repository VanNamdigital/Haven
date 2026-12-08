FROM node:22.23.5-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS builder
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

FROM node:22.23.5-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS runner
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
