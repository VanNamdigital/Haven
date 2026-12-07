import type { DataSource } from 'typeorm';

export async function assertRuntimeDatabaseRole(database: DataSource): Promise<void> {
  const [role] = await database.query(`
    SELECT r.rolsuper, r.rolbypassrls, r.rolcreaterole, r.rolcreatedb, r.rolreplication,
      pg_has_role(current_user, c.relowner, 'USAGE') AS owns_audit,
      has_table_privilege(current_user, c.oid, 'UPDATE') AS audit_update,
      has_table_privilege(current_user, c.oid, 'DELETE') AS audit_delete,
      has_table_privilege(current_user, c.oid, 'TRUNCATE') AS audit_truncate,
      (SELECT count(*)::int FROM pg_trigger t WHERE t.tgrelid=c.oid
        AND t.tgname='audit_logs_append_only' AND t.tgenabled IN ('O','A')) AS audit_guards
    FROM pg_roles r JOIN pg_class c ON c.oid='audit_logs'::regclass
    WHERE r.rolname=current_user
  `) as Array<Record<string, boolean | number>>;
  if (!role || role.rolsuper || role.rolbypassrls || role.rolcreaterole || role.rolcreatedb ||
      role.rolreplication || role.owns_audit || role.audit_update || role.audit_delete ||
      role.audit_truncate || role.audit_guards !== 1) {
    throw new Error('Production database runtime role must be non-owner, non-superuser and unable to mutate audit evidence; apply audit protection and provision a separate runtime role before startup.');
  }
}
