FROM node:22.23.5-alpine3.25@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS native
COPY infrastructure/native-hardening/build-zlib.sh infrastructure/native-hardening/write-proof.mjs infrastructure/native-hardening/stage-source.mjs infrastructure/native-hardening/sources.json /hardening/
COPY infrastructure/native-hardening/archives/zlib-df84af25.tar.gz /hardening/archives/
RUN sh /hardening/build-zlib.sh

FROM node:22.23.5-alpine3.25@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS builder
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

FROM nginx:1.30.7-alpine-slim@sha256:8c950211a641ec5b23f265450517001f6bcca533666120ebe36cb4cff3d00a55 AS runner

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
