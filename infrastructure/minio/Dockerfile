# The original Docker Hub/Quay image is no longer publicly pullable.
# Build the exact upstream release used by existing Haven installations.
FROM golang:1.26-alpine AS builder
RUN apk add --no-cache ca-certificates git
ADD --checksum=sha256:690b14a66efe9d8ae2ff52c53adc7708f0e5eabfaf6434dfdcbf36172dee1556 https://codeload.github.com/minio/minio/tar.gz/7d4c64d0753217248679a93749daaa352ffe6fde /tmp/minio.tar.gz
RUN mkdir /src && tar -xzf /tmp/minio.tar.gz -C /src --strip-components=1
WORKDIR /src
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X github.com/minio/minio/cmd.ReleaseTag=RELEASE.2025-02-18T16-25-55Z -X github.com/minio/minio/cmd.Version=2025-02-18T16:25:55Z" -o /minio .

FROM alpine:3.23
RUN apk add --no-cache ca-certificates curl && addgroup -S minio && adduser -S minio -G minio && mkdir /data && chown minio:minio /data
COPY --from=builder /minio /usr/bin/minio
COPY --from=builder /src/LICENSE /usr/share/licenses/minio/LICENSE
LABEL org.opencontainers.image.source="https://github.com/minio/minio" \
      org.opencontainers.image.revision="7d4c64d0753217248679a93749daaa352ffe6fde" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
# Keep the upstream image's root UID for compatibility with existing data volumes.
VOLUME ["/data"]
EXPOSE 9000 9001
ENTRYPOINT ["/usr/bin/minio"]
CMD ["server", "/data", "--console-address", ":9001"]
