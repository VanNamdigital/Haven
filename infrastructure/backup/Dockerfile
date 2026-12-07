FROM postgres:16-alpine

RUN apk add --no-cache ca-certificates openssh-client rclone rsync tzdata

COPY backup/postgres-daily-backup.sh /usr/local/bin/postgres-daily-backup.sh
COPY backup/entrypoint.sh /usr/local/bin/haven-postgres-backup-entrypoint.sh

RUN chmod 0755 /usr/local/bin/postgres-daily-backup.sh /usr/local/bin/haven-postgres-backup-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/haven-postgres-backup-entrypoint.sh"]
