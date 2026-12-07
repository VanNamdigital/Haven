# Build this image separately, review/scan it and configure its sha256 digest.
# The release runner itself has no network and cannot fetch dependencies.
ARG NODE_IMAGE
FROM ${NODE_IMAGE} AS cache
WORKDIR /source
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY vendor/ vendor/
RUN npm ci --ignore-scripts --cache /opt/haven/npm-cache && rm -rf node_modules backend/node_modules frontend/node_modules
FROM ${NODE_IMAGE}
COPY --from=cache /opt/haven/npm-cache /opt/haven/npm-cache
ENV npm_config_cache=/tmp/npm-cache npm_config_update_notifier=false HOME=/tmp
USER 1000:1000
WORKDIR /work
