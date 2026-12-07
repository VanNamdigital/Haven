FROM node:22.23.3-alpine@sha256:0a7108bf6c7bf5de370ffb1a3ed6be93d405b43ff159f681a8d18c0e2bc2e402 AS native
COPY infrastructure/native-hardening/build-zlib.sh infrastructure/native-hardening/write-proof.mjs infrastructure/native-hardening/sources.json /hardening/
RUN sh /hardening/build-zlib.sh

FROM node:22.23.3-alpine@sha256:0a7108bf6c7bf5de370ffb1a3ed6be93d405b43ff159f681a8d18c0e2bc2e402 AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json .npmrc ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY vendor ./vendor
COPY scripts/patch-loaders-polyfills.mjs scripts/patch-loaders-polyfills.mjs
COPY scripts/vite-cli-with-windows-net-use-patch.mjs scripts/vite-cli-with-windows-net-use-patch.mjs

RUN npm install --global npm@11.21.0 && npm ci

COPY frontend ./frontend
RUN npm run build -w frontend

FROM nginx:1.30.5-alpine-slim@sha256:32463212baf0e7d91aded2e9b843a4f2b9e017804b8c9d5bae7b51dcef64389c AS runner

RUN apk upgrade --no-cache
RUN rm -f /lib/libz.so.*
COPY --from=native /native/lib/ /lib/
COPY --from=native /native/usr/share/haven-hardening/ /usr/share/haven-hardening/
RUN nginx -t

COPY infrastructure/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY infrastructure/nginx/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

COPY --from=builder /app/frontend/dist /usr/share/nginx/html

COPY LICENSE NOTICE THIRD_PARTY_NOTICES.md /usr/share/nginx/html/licenses/
COPY licenses /usr/share/nginx/html/licenses/third-party/

EXPOSE 80
CMD ["/entrypoint.sh"]
