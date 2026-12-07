# Six-layer dependency boundary

Imports follow this direction only:

```text
Solution/Profile -> Business capabilities -> Capability control -> Platform services -> Drive Core -> Infrastructure
```

Drive Core consists of `workspaces`, `folders`, `files`, `shares`, `favorites`, and `search`. It must not import a Business capability module (`workflows`, `transmittals`, `tasks`, `issues`, or `handover`). Business code reaches files through Drive Core ports and `ResourceReference`; it must not copy binary data or create an alternative file entity.

`module-boundaries.spec.ts` enforces this rule for module imports and records the only legacy Core-to-Business entity imports. That exception is transitional and must be removed during M2, not expanded.

Capability Control is also below the Business layer. Its workspace resolver may
read Drive Core resources directly, but Business-owned resource lookups are
registered through `CapabilityResourceWorkspaceRegistry` by the relevant
Business module. This keeps the guard authoritative without importing
Workflow, Transmittal, Task, or Issue entities into `modules/capabilities`.
