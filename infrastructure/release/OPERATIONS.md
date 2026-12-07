# Vận hành release sau khi hoàn thiện mã nguồn

Tất cả cấu hình chưa biết để trống trong mẫu. Các lệnh bên dưới dành cho operator khi triển khai/nghiệm thu được thực hiện sau; chưa chạy trong lượt source-first.

## Plugin build

1. Build/scan offline builder từ root bằng `docker build -f infrastructure/release/Dockerfile.builder --build-arg NODE_IMAGE=<reviewed-node-image@sha256:digest> -t <builder-tag> .`. Cache và runner phải cùng platform/lockfile. Pin digest vào `HAVEN_BUILDER_IMAGE` sau khi review image.
2. Super Admin review package và yêu cầu build tại commit đã có trong repo. Chạy `npm run plugin:build-runner` với HTTPS API, token lấy từ secret store, repo và builder digest. Token chỉ dùng trên host runner; không đưa vào build container.
3. Runner trả artifact với base revision + candidate SHA + catalog SHA + builder digest. Review diff/generated source, migration và artifact; image production cần xây từ source release đã commit. Download/build thành công không có nghĩa đã deploy.
4. Lưu previous package/source/image digests. Dùng CLI upgrade/remove và forward migration được review; rollback cả API/worker/frontend cùng nhau, không tự chạy migration `down()`.

## Monitoring và email

Điền immutable images/token file để dùng overlay `monitoring/docker-compose.monitoring.yml`. Prometheus token phải hợp lệ với API auth và được operator refresh/rotate; mount file secret thay vì ghi token vào YAML. Điền `alerts.example.json` rồi chạy `npm run monitoring:configure -- <configured-alerts.json>`; credential path phải là `/run/secrets/alert_receiver_token`, endpoint HTTPS không mang credential trong URL. Đặt `ALERTMANAGER_CONFIG_FILE` và `ALERT_RECEIVER_TOKEN_FILE`; Prometheus đã có target Alertmanager. Generator không gửi thông báo; phải kiểm tra receiver/rotation thật sau.

Điền HTTPS target thật vào `monitoring/prometheus/public-targets.json` và `probes.example.json`; không đưa public-link secret hay token vào URL report. Blackbox kiểm tra HTTP/TLS/certificate. `npm run operations:probe -- <configured-probes.json>` tạo report tên dịch vụ/status/latency; API ready còn phụ thuộc queue worker, DB, storage, identity, office, email và ClamAV.

Email thiếu provider được giữ BLOCKED trong outbox; lỗi có backoff/dead-letter và Admin → Operations retry. SMTP là at-least-once: Message-ID ổn định hỗ trợ đối soát nhưng không đảm bảo provider chống gửi trùng khi DB commit thất bại sau khi đã gửi. Dùng SMTP production/TLS và test mailbox sau, không lấy MailHog làm bằng chứng production.

Webhook email cần `EMAIL_WEBHOOK_HEALTH_URL` HTTPS riêng; chỉ có delivery URL không được coi healthy. ClamAV dùng [VERSION theo protocol chính thức](https://docs.clamav.net/manual/Usage/ClamdProtocol.html), operator điền `CLAMAV_SIGNATURE_TIMEZONE_OFFSET` theo timezone daemon (ví dụ `+00:00` nếu thực tế chạy UTC). Age không parse được hoặc vượt `CLAMAV_MAX_SIGNATURE_AGE_HOURS` (mặc định 48h khi để trống) không đủ readiness production khi ClamAV required. Probe không thay fixture scan/quality thực.

## Storage runtime và purge

Operator tạo bốn bucket và bật versioning bằng tài khoản provisioning trước; API/worker production dùng `MINIO_RUNTIME_ACCESS_KEY`/`MINIO_RUNTIME_SECRET_KEY` riêng và `MINIO_MANAGE_BUCKETS=false`. Để trống credential trong mẫu cho tới khi cấp secret thật. `npm run storage:runtime-policy` chỉ xuất policy giới hạn theo bốn bucket đã điền; operator review/gán policy, lệnh không sửa IAM. Runtime cần quyền đọc versioning/list versions và xóa VersionId; không cần root credential hay quyền tạo bucket.

Purge đọc trạng thái bucket thực, xử lý cả Enabled/Suspended và chỉ xóa versions/delete markers của key chính xác. Theo [DeleteObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObject.html), DELETE không có VersionId có thể chỉ tạo marker; [DeleteObjects](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObjects.html) có thể trả lỗi từng object dù HTTP thành công. Mã nguồn kiểm tra Errors và xác nhận không còn versions trước khi caller hoàn tất metadata/quota. Không bypass Object Lock/retention của storage; lỗi giữ trạng thái chờ retry/reconcile. Fault/race/permission của hành vi này trên storage thật chưa chạy.

## Backup và DR

Cấu hình off-host target, retention, WAL archive/base backup và secret riêng. `postgres-daily-backup.sh` kiểm tra dump/gzip, SHA sidecar có basename, copy archive + sidecar, ghi backup-status sau thành công. API đọc status qua mount read-only; backup tuổi >25h hoặc thiếu remote-copy bị alert.

1. Quiesce writes/drain scan và chốt thời điểm snapshot DB/object; dùng read-only database credential, S3 read-only credential.
   Dừng cả worker cleanup/outbox trong thời gian snapshot/inventory để metadata và object không đổi giữa hai bản backup.
2. Với `HAVEN_WRITES_QUIESCED=true`, chạy `npm run dr:objects -- capture <inventory.ndjson>`. Lưu inventory, SHA sidecar, DB base/dump + WAL và toàn bộ bucket retained vào media độc lập cùng recovery point. Inventory lỗi có footer FAILED, không dùng làm baseline hợp lệ.
3. Restore DB trước vào recovery environment tách biệt, không ghi đè production. Restore buckets original/temp/quarantine/processed và IAM/quyền runtime phù hợp. Giữ API/worker dừng để không chạy cleanup trước verify.
4. Với `HAVEN_ENVIRONMENT=recovery`, endpoint/DB recovery và `HAVEN_DR_INVENTORY_SHA256` lấy từ evidence độc lập, chạy `npm run dr:objects -- verify <inventory.ndjson>`. Mọi reference, SHA và size phải khớp snapshot; báo lỗi nếu DB thiếu tham chiếu hoặc object mất/đổi. Derivative cache rebuild sau.
5. Chạy full audit verify, checkpoint verify, quyền/hold/versions/signed evidence và provider reconciliation; sau đó khởi động app/worker và kiểm tra scan/delivery/Office. Không gửi lại envelope timeout chưa xác định transaction.
6. Ghi bắt đầu sự cố/restore, recovery target, last committed data, thời điểm sẵn sàng, lượng WAL/object mất để đo RPO/RTO. Thời gian chạy hash verifier không tự là RTO.

Các script `backup-dr-smoke.ps1`, `pitr-drill.ps1`, `minio-media-restore-drill.ps1` sẵn có hỗ trợ drill, có thể ghi dữ liệu marker/container/bucket; dùng môi trường tách biệt và tham số explicit. Sample restore một object không thay full inventory/hash/reference verification.

## Tải và HA

`load-production.k6.js` cần staging explicit, mutation opt-in, tài khoản thật riêng từng VU và fixture file. Accounts JSON là secret input; không commit. Seed một triệu file qua API, đợi CLEAN/index drain, rồi chạy mode `upload` với 1.000 VU và mode `search`/`mixed` trên một workspace chứa ít nhất một triệu file truy cập được. Thu API/search p95, upload end-to-end, lỗi, queue drain, CPU/RAM/disk/network và quota; không suy ra đạt tải chỉ từ build.

`npm run ha:plan -- <configured-ha.json>` xuất Kubernetes List, không apply. Runtime secret phải chứa external DB/Redis/MinIO/identity/office endpoints và cấu hình bảo mật hoàn chỉnh. Backup status PVC cần read-only share được giữa replica; worker dùng heartbeat riêng mỗi pod. App replicas phải ở các node khác nhau; ingress sticky cho Socket.IO polling, TLS/egress/rate limit theo môi trường.

Điền `stateful-ha.example.json` rồi chạy `npm run ha:stateful-plan -- <configured-stateful-ha.json>` để render `stateful.json`, `redis-values.yaml` và `install-plan.json`. Đã có hai cụm CloudNativePG 3 instance cho app/identity, synchronous ANY 1 với durability required/quorum, WAL Barman plugin và daily base backup; MinIO 4 server × 4 volume; Redis replication/Sentinel 3 pod/quorum 2/AOF/noeviction/TLS; Keycloak jdbc-ping và Collabora 2 replica, anti-affinity/PDB/ingress.

Operator cài đúng version CNPG/Barman/MinIO CRD đã review trong install plan trước khi apply. Bootstrap CNPG chỉ dành cho cụm mới; chuyển DB hiện hữu cần backup/recovery/import riêng, không dùng initdb để thay dữ liệu cũ. Review failover/quorum theo [CloudNativePG replication](https://cloudnative-pg.io/docs/1.28/replication/), [failover](https://cloudnative-pg.io/docs/current/failover/) và [Barman plugin](https://cloudnative-pg.io/plugin-barman-cloud/docs/usage/). Redis dùng chart version đã pin cùng [values chính thức](https://github.com/bitnami/charts/blob/main/bitnami/redis/values.yaml); MinIO theo [Tenant CRD](https://github.com/minio/operator/blob/master/docs/tenant_crd.adoc). Kiểm tra compatibility của version/image/CRD và tài nguyên/node/zone trước server-side validation.

Runtime API/worker dùng `REDIS_SENTINELS` gồm tối thiểu 3 endpoint `host:port`, `REDIS_SENTINEL_MASTER=haven-master`, Redis credential trong `REDIS_URL`, Sentinel credential trong `REDIS_SENTINEL_PASSWORD`; `REDIS_SENTINEL_TLS=true` và mount `ca.crt` bằng `redisTlsSecret` trong app HA config. Dùng `databaseTlsSecret`/`DATABASE_CA_FILE` cho CA CNPG, tránh TLS parameter trùng trong DATABASE_URL. Chưa chọn vùng/storage class/địa chỉ/digest thật trong mẫu.

MinIO phải chọn explicit `standardParity` từ EC:4 tới EC:8 và xác minh layout thực là 16-drive erasure set. [Quorum/parity](https://min.io/docs/minio/linux/operations/concepts/erasure-coding.html) quyết định khả năng tiếp tục ghi và raw capacity; parity hiện hữu không tự đổi khi sửa setting. Không xem số replica/volume là bằng chứng chịu lỗi, không override parity bằng giá trị khác trong configuration secret.

Keycloak cluster theo [caching guide](https://www.keycloak.org/server/caching), runtime secret gồm KC_DB_URL/USERNAME/PASSWORD của identity DB. Collabora secret gồm username/password, image được review về licensing/sandbox, WOPI host allowlist; ingress hash WOPISrc và timeout cho websocket phải được kiểm tra bằng hai editor cùng tài liệu theo [Collabora deployment reference](https://github.com/CollaboraOnline/online/blob/main/kubernetes/helm/collabora-online/README.md). Runtime MinIO credential/IAM, bucket versioning, off-site replication và production TLS được provision riêng. PDB/HPA/resource template chưa chứng minh uptime hoặc an toàn khi network partition.

`npm run acceptance:failover -- <configured-failover-drill.json>` chỉ dành cho isolated staging có `HAVEN_ENVIRONMENT=staging`, `HAVEN_ALLOW_MUTATIONS=true`, `HAVEN_ALLOW_DISRUPTION=true` và `HAVEN_KUBE_CONTEXT` khớp context manifest. Fixture phải là file CLEAN dùng một lần, tên cho phép rename; mọi selector được resolve trước mutation. Runner ghi marker DB/Redis, kiểm tra version/object hash, xóa một pod đã chọn, đợi UID biến mất và probe phục hồi, rồi hoàn tên/xóa marker. Với Redis Sentinel, connection phải resolve trực tiếp IP primary pod để không giết nhầm replica. Report chỉ chứng minh các fault đã cấu hình và committed fixture; worker job progress, mất node/partition, RPO/RTO toàn bộ và SLO cần drill/evidence riêng.

## Rollout và rollback

`npm run release:manifest` tạo inventory dist/hash/lock/catalog/migrations từ source đã build. `npm run release:plan -- <configured-deployment.json>` yêu cầu manifest sạch/commit đúng, current + previous image digest đầy đủ và catalog khớp; xuất plan, không deploy.

Trình tự: backup/evidence độc lập → pause grants/drain queues → forward migration một lần bằng migration role → cấp quyền bảng mới cho runtime role → rolling API/worker/frontend cùng release → readiness/catalog/real flows → quan sát alerts/latency → mở writes.

Chạy `npm run release:preflight` để ghi tên biến và trạng thái đã cấu hình; không in secret hay kết nối dịch vụ. `PENDING_CONFIGURATION_OR_RELEASE`/nonzero exit nghĩa vẫn thiếu cấu hình/source commit (Node CLI exit 2, npm wrapper có thể trả exit 1). Gate này chỉ kiểm tra presence, không thay kiểm chứng credential/endpoint.

Trên Linux operator/CI, điền ba repository rồi chạy `bash scripts/release-build.sh --local` để build/scan ba image cùng clean revision. Chỉ dùng `--publish` khi việc publish đã được phê duyệt; script không tự login hay deploy. Evidence phải khớp revision label/runtime image ID/SBOM/native-security report; mode local chưa có registry digest không được thay bằng image ID. Registry reference thật được lấy sau push/pull; lưu cùng previous images/catalog để dùng deployment plan.

Điền `database-plan.example.json`, bao gồm backup evidence SHA và migration/psql image digests, rồi `npm run release:database-plan -- <configured-database-plan.json>`. Job chạy forward migrations 207–212 một lần có advisory lock, sau đó grants runtime role; không chạy down. Secret có DATABASE_ADMIN_URL và PGSERVICE_FILE với section `[release]`, owner connection/password/sslmode verify-full và sslrootcert phù hợp; không truyền URL có password vào argv. Optional `databaseTlsSecret` mount `/etc/haven/database-tls/ca.crt` cho cả Node/psql, DATABASE_ADMIN_URL không có TLS params trùng khi dùng DATABASE_CA_FILE. Generator không apply Job hoặc kết nối DB; không dùng owner credential cho app runtime.

Với Docker Compose, điền các image variables trong release `.env.example`, dùng thêm `release/docker-compose.images.yml`, pull và `up --no-build`. Mọi app/stateful/tunnel/backup image phải có digest đã review; không lấy các tag baseline của compose dùng cho dev làm digest production. Overlay chưa biết image sẽ fail thay vì tự dùng `latest`.

Rollback: pause writes → dừng worker mới → kiểm tra previous code tương thích forward schema → phục hồi cả ba image cùng revision/catalog → probe → resume durable ledger/outbox. Không reset audit hoặc xóa cleanup/signing evidence; schema không tương thích cần forward fix hoặc recovery theo runbook DR.

## WebSocket và thu hồi quyền

Production phải có shared Redis và `KEYCLOAK_INTROSPECTION_CLIENT_ID/SECRET` của confidential client được phép [token introspection](https://www.keycloak.org/securing-apps/oidc-layers). Server kiểm tra JWT, account/local session và active provider session; không touch/recreate local session trong revalidation. Expiry timer ngắt đúng hạn, revalidation mỗi 10s và trước delivery/join rời room bị thu hồi; lỗi auth/Redis làm disconnect. Refresh chỉ gia hạn kết nối/lease còn sống. Giới hạn 5/user dùng Redis Lua/Redis TIME, lease 45s, renew không reclaim lease đã mất; crash giải phóng qua TTL. Kiểm tra clock/identity latency và lease/fan-out khi failover dưới tải thật trước chốt SLO.

## Business acceptance và dữ liệu lịch sử

`npm run acceptance:prepare-business` chỉ tái tạo hai template, không chạy acceptance; không dùng lệnh này với file đã điền thông tin. Copy template sang file cấu hình riêng, provision role tokens/storage-state thật, CLEAN/infected/error/held/approval/preset/plugin fixtures và hash/selector theo UI. API có 14 case, browser 21 case và 8 locale/device project; Office cần hai tài khoản/phiên độc lập, dữ liệu edit có marker riêng. `projects.<project>.variables/actors` override fixture theo project; dùng dataset độc lập hoặc reset trước từng project, tránh test đầu đã mutate dữ liệu của test sau. Plugin build runner phải đang hoạt động cho case build (timeout riêng tới 25 phút). API Office assertion dùng checksum/version sau browser save, không dùng checksum cũ để báo thành công.

Sau khi môi trường sẵn sàng và nghiệm thu được phép thực hiện, dùng `npm run acceptance:api -- <configured-business-api.json>` và `HAVEN_BROWSER_MANIFEST=<configured-business-browser.json> npm run acceptance:browser`; mutation cần staging flag. Assertions kiểm tra outcomes/quyền/hash, không chỉ iframe hiện. Report API/browser/failover/load/DR là evidence tách biệt; chưa chạy nên không đánh dấu PASS.

Admin → DR/Operations → Reconciliation: Super Admin capture QUOTA/AUDIT readonly snapshot với SHA, người khác review và ghi note/decision trên đúng SHA. Audit exception được ACKNOWLEDGED, giữ nguyên history/hash. Quota REPAIR chỉ APPROVED nếu không có ambiguous versions/active reservation-transfer-purge/missing ownership; apply cần operator dừng writes/worker và bật `GOVERNANCE_RECONCILIATION_WRITES_QUIESCED=true`. Transaction khóa bảng, kiểm tra lại snapshot rồi cập nhật workspace/personal pool/user bằng bigint, audit và APPLIED cùng commit. Dữ liệu thay đổi yêu cầu capture/review lại. Tắt gate trước mở writes; không tự bật trong mẫu.

Đối với off-site objects, sau quiesce/capture inventory cùng recovery point DB+WAL, chạy `bash infrastructure/backup/object-snapshot-backup.sh` với source/backup rclone remotes đã được review, `HAVEN_BACKUP_DESTINATION_INDEPENDENT=true`, inventory + SHA và recovery point ID. Script copy/check current keys của bốn bucket, bảo quản inventory; không copy native historical VersionId metadata. Mọi immutable key của retained DB versions nằm trong mandatory inventory. Hợp đồng yêu cầu native S3 version history cần native replication/snapshot riêng. Destination independence/retention/restore/RPO/RTO phải được vận hành xác minh, không suy ra từ tên remote khác nhau.
