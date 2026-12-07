# Platform ports (M1 foundation)

`platform/ports` owns transport-neutral interfaces and Nest injection tokens
for the shared services below:

| Port | Existing bridge | Scope in M1 |
| --- | --- | --- |
| `OBJECT_STORAGE_PORT` | `StorageService` | Logical object lifecycle; no S3/MinIO client, bucket, or credential escapes into a caller. |
| `JOB_DISPATCH_PORT` | `JobsService` | File processing and antivirus dispatch only; worker administration stays behind the implementation. |
| `AUDIT_SINK` | `AuditService` | Write-side audit recording only. |
| `NOTIFICATION_DELIVERY_PORT` | `NotificationsServiceDeliveryAdapter` | Delivers a notification without exposing the ORM entity returned by the legacy service. |
| `REALTIME_PUBLISHER_PORT` | `EventsGateway` | User/workspace fan-out without making consumers depend on Socket.IO. |
| `EVENT_PUBLISHER_PORT` | `PlatformOutboxModule` | Transactional outbox persistence; transport delivery runs after commit. |

The existing modules export the first five tokens with `useExisting` bridges.
No current consumer is changed in M1, which keeps routes and runtime behaviour
stable while M2 can migrate Drive Core constructor dependencies one seam at a
time. The concrete legacy services remain available as compatibility facades
until their consumers have moved.

`PlatformEventsModule` is imported by both `AppModule` and `WorkerModule`.
`TransactionalEventPublisher` writes the event and initial delivery receipts in
the caller's database transaction. `OutboxDispatcher` drains those receipts
after commit, retries failed subscribers with bounded exponential delay, and
moves exhausted deliveries to `DEAD_LETTER`. Audit, notification, and realtime
subscribers share those receipts, so a retry never replays a subscriber already
marked delivered. Operators can explicitly retry one dead-letter receipt.

The outbox provides at-least-once transport delivery. External transports such
as SMTP must use their provider idempotency facilities when available; a crash
after a provider accepts a message but before its database receipt commits can
still cause a duplicate external delivery.

Port contracts must not import Business Capability modules. Business code can
depend on a port token and `ResourceReference`; Drive Core must not import a
Business module or a concrete platform transport.
