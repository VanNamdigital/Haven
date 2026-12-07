import { BadRequestException } from '@nestjs/common';
import type { InformationDeliverableEntity } from '@entities/information-management.entity';

export function validateDependencies(
  id: string,
  dependencyIds: string[],
  rows: Pick<InformationDeliverableEntity, 'id' | 'dependencyIds'>[],
) {
  const graph = new Map(rows.map((row) => [row.id, row.dependencyIds]));
  graph.set(id, dependencyIds);
  const active = new Set<string>();
  const done = new Set<string>();
  const visit = (key: string) => {
    if (active.has(key)) throw new BadRequestException('Delivery dependencies contain a cycle.');
    if (done.has(key)) return;
    if (!graph.has(key))
      throw new BadRequestException('Delivery dependency does not belong to this workspace.');
    active.add(key);
    for (const next of graph.get(key) ?? []) visit(next);
    active.delete(key);
    done.add(key);
  };
  visit(id);
}

export function validateAcceptance(
  criteria: Array<{ key: string; required: boolean }>,
  checks: Record<string, { passed: boolean; evidence?: string }>,
) {
  if (
    Object.values(checks).some(
      (check) =>
        !check ||
        typeof check.passed !== 'boolean' ||
        (check.evidence !== undefined &&
          (typeof check.evidence !== 'string' || check.evidence.length > 2000)),
    )
  )
    throw new BadRequestException('Acceptance checks require a boolean result and text evidence.');
  const missing = criteria.filter(
    (item) =>
      item.required && (checks[item.key]?.passed !== true || !checks[item.key]?.evidence?.trim()),
  );
  if (missing.length)
    throw new BadRequestException({
      errorCode: 'ACCEPTANCE_CRITERIA_INCOMPLETE',
      message: 'Every required acceptance criterion needs a passing check and evidence.',
      criteria: missing.map((item) => item.key),
    });
  if (Object.keys(checks).some((key) => !criteria.some((item) => item.key === key)))
    throw new BadRequestException('Unknown acceptance criterion.');
}

export function deliveryDashboard(rows: InformationDeliverableEntity[], now = new Date()) {
  const groups = new Map<
    string,
    { taskTeam: string; total: number; accepted: number; submitted: number; overdue: number }
  >();
  for (const row of rows) {
    const group = groups.get(row.taskTeam) ?? {
      taskTeam: row.taskTeam,
      total: 0,
      accepted: 0,
      submitted: 0,
      overdue: 0,
    };
    group.total++;
    if (row.status === 'ACCEPTED') group.accepted++;
    if (row.status === 'SUBMITTED') group.submitted++;
    if (row.status !== 'ACCEPTED' && new Date(row.plannedAt).getTime() < now.getTime())
      group.overdue++;
    groups.set(row.taskTeam, group);
  }
  return {
    total: rows.length,
    accepted: rows.filter((row) => row.status === 'ACCEPTED').length,
    submitted: rows.filter((row) => row.status === 'SUBMITTED').length,
    overdue: [...groups.values()].reduce((sum, row) => sum + row.overdue, 0),
    taskTeams: [...groups.values()].sort((a, b) => a.taskTeam.localeCompare(b.taskTeam)),
  };
}
