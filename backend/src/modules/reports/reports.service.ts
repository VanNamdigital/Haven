import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, MoreThanOrEqual, Repository } from 'typeorm';
import { Permission } from '@common/decorators/permissions.decorator';
import {
  IssueEntity,
  JobEntity,
  TaskEntity,
  TaskStatus,
  WorkflowInstanceEntity,
  WorkflowInstanceStatus,
  WorkflowStepInstanceEntity,
  WorkflowStepInstanceStatus,
  WorkspaceEntity,
} from '@entities/index';
import { AuditService } from '@modules/audit/audit.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { csvCell } from './reports-csv';

type Actor = { id: string };
type ReportFormat = 'csv' | 'xlsx' | 'pdf';
type ExportTable = { title: string; rows: Array<Record<string, unknown>> };
type ExportPayload = { fileName: string; contentType: string; content: Buffer };

const OPEN_TASK_STATUSES = [
  TaskStatus.TODO,
  TaskStatus.IN_PROGRESS,
  TaskStatus.WAITING,
  TaskStatus.WAITING_APPROVAL,
  TaskStatus.NEEDS_CHANGES,
  TaskStatus.BLOCKED,
  TaskStatus.OVERDUE,
];

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(TaskEntity)
    private readonly taskRepository: Repository<TaskEntity>,
    @InjectRepository(WorkflowInstanceEntity)
    private readonly workflowRepository: Repository<WorkflowInstanceEntity>,
    @InjectRepository(WorkflowStepInstanceEntity)
    private readonly workflowStepRepository: Repository<WorkflowStepInstanceEntity>,
    @InjectRepository(IssueEntity)
    private readonly issueRepository: Repository<IssueEntity>,
    @InjectRepository(JobEntity)
    private readonly jobRepository: Repository<JobEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly auditService: AuditService,
  ) {}

  async taskSummary(actor: Actor, workspaceId: string): Promise<Record<string, unknown>> {
    await this.assertReportPermission(actor, workspaceId);
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - 7);
    const [open, mine, overdue, completedWeek, waitingApproval] = await Promise.all([
      this.taskRepository.count({ where: OPEN_TASK_STATUSES.map((status) => ({ workspaceId, status })) }),
      this.taskRepository.count({ where: { workspaceId, assigneeId: actor.id } }),
      this.taskRepository.count({ where: OPEN_TASK_STATUSES.map((status) => ({ workspaceId, status, dueDate: LessThan(now) })) }),
      this.taskRepository.count({ where: { workspaceId, status: TaskStatus.DONE, completedAt: MoreThanOrEqual(startOfWeek) } }),
      this.taskRepository.count({ where: { workspaceId, status: TaskStatus.WAITING_APPROVAL } }),
    ]);
    const byStatus = await this.countBy(workspaceId, 'status', this.taskRepository, 'tasks');
    const byPriority = await this.countBy(workspaceId, 'priority', this.taskRepository, 'tasks');
    return { open, mine, overdue, completedWeek, waitingApproval, byStatus, byPriority };
  }

  async tasksByAssignee(actor: Actor, workspaceId: string): Promise<Record<string, unknown>[]> {
    await this.assertReportPermission(actor, workspaceId);
    return this.taskRepository
      .createQueryBuilder('task')
      .leftJoin('users', 'assignee', 'assignee.id = task.assignee_id')
      .select('task.assignee_id', 'assigneeId')
      .addSelect('COALESCE(assignee.name, assignee.email, task.assignee_id::text)', 'assigneeName')
      .addSelect('COUNT(*)::int', 'count')
      .where('task.workspace_id = :workspaceId', { workspaceId })
      .groupBy('task.assignee_id')
      .addGroupBy('assignee.name')
      .addGroupBy('assignee.email')
      .orderBy('count', 'DESC')
      .getRawMany();
  }

  async overdueTasks(actor: Actor, workspaceId: string): Promise<Record<string, unknown>[]> {
    await this.assertReportPermission(actor, workspaceId);
    const now = new Date();
    const tasks = await this.taskRepository.find({
      where: OPEN_TASK_STATUSES.map((status) => ({ workspaceId, status, dueDate: LessThan(now) })),
      order: { dueDate: 'ASC' },
      take: 200,
    });
    return tasks
      .map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        assigneeId: task.assigneeId,
        dueDate: task.dueDate?.toISOString() ?? null,
        relatedFileId: task.relatedFileId,
      }));
  }

  async workflowSummary(actor: Actor, workspaceId: string): Promise<Record<string, unknown>> {
    await this.assertReportPermission(actor, workspaceId);
    const [waiting, approved, rejected, waitingChanges, expired] = await Promise.all([
      this.workflowRepository.count({ where: { workspaceId, status: WorkflowInstanceStatus.WAITING_APPROVAL } }),
      this.workflowRepository.count({ where: { workspaceId, status: WorkflowInstanceStatus.APPROVED } }),
      this.workflowRepository.count({ where: { workspaceId, status: WorkflowInstanceStatus.REJECTED } }),
      this.workflowRepository.count({ where: { workspaceId, status: WorkflowInstanceStatus.WAITING_CHANGES } }),
      this.workflowRepository.count({ where: { workspaceId, status: WorkflowInstanceStatus.EXPIRED } }),
    ]);
    const byStatus = await this.countBy(workspaceId, 'status', this.workflowRepository, 'workflow_instances');
    return { waiting, approved, rejected, waitingChanges, expired, byStatus };
  }

  async workflowBottlenecks(actor: Actor, workspaceId: string): Promise<Record<string, unknown>[]> {
    await this.assertReportPermission(actor, workspaceId);
    return this.workflowStepRepository
      .createQueryBuilder('step')
      .innerJoin('workflow_instances', 'instance', 'instance.id = step.workflow_instance_id')
      .leftJoin('users', 'assignee', 'assignee.id = step.assignee_id')
      .select('step.name', 'stepName')
      .addSelect('step.assignee_id', 'assigneeId')
      .addSelect('COALESCE(assignee.name, assignee.email, step.assignee_id::text)', 'assigneeName')
      .addSelect('COUNT(*)::int', 'count')
      .where('instance.workspace_id = :workspaceId', { workspaceId })
      .andWhere('step.status = :status', { status: WorkflowStepInstanceStatus.ACTIVE })
      .groupBy('step.name')
      .addGroupBy('step.assignee_id')
      .addGroupBy('assignee.name')
      .addGroupBy('assignee.email')
      .orderBy('count', 'DESC')
      .getRawMany();
  }

  async issueSummary(actor: Actor, workspaceId: string): Promise<Record<string, unknown>> {
    await this.assertReportPermission(actor, workspaceId);
    const byStatus = await this.countBy(workspaceId, 'status', this.issueRepository, 'issues');
    const byPriority = await this.countBy(workspaceId, 'priority', this.issueRepository, 'issues');
    const total = await this.issueRepository.count({ where: { workspaceId } });
    const open = Number(byStatus.find((item) => item.key === 'open')?.count ?? 0);
    return { total, open, byStatus, byPriority };
  }

  async issuesByCategory(actor: Actor, workspaceId: string): Promise<Record<string, unknown>[]> {
    await this.assertReportPermission(actor, workspaceId);
    const hasCategory = await this.hasColumn('issues', 'issue_category');
    if (!hasCategory) {
      return this.countBy(workspaceId, 'target_type', this.issueRepository, 'issues');
    }
    return this.countBy(workspaceId, 'issue_category', this.issueRepository, 'issues');
  }

  async systemQueues(actor: Actor, workspaceId: string): Promise<Record<string, unknown>[]> {
    await this.assertReportPermission(actor, workspaceId);
    return this.jobRepository
      .createQueryBuilder('job')
      .select('job.type', 'type')
      .addSelect('job.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .where('job.workspace_id = :workspaceId', { workspaceId })
      .groupBy('job.type')
      .addGroupBy('job.status')
      .orderBy('job.type', 'ASC')
      .addOrderBy('job.status', 'ASC')
      .getRawMany();
  }

  async storageUsage(actor: Actor, workspaceId?: string): Promise<Record<string, unknown>[]> {
    if (workspaceId) {
      await this.assertReportPermission(actor, workspaceId);
      const workspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } });
      return workspace ? [this.serializeStorage(workspace)] : [];
    }
    const workspaces = await this.workspaceRepository.find({ order: { name: 'ASC' } });
    const visible: WorkspaceEntity[] = [];
    for (const workspace of workspaces) {
      if (await this.hasReportPermission(actor, workspace.id)) {
        visible.push(workspace);
      }
    }
    return visible.map((workspace) => this.serializeStorage(workspace));
  }

  async exportReport(actor: Actor, workspaceId: string, dataset: string, format: string): Promise<ExportPayload> {
    const safeFormat = this.parseFormat(format);
    const table = await this.buildExportTable(actor, workspaceId, dataset);
    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'report.export',
      resourceType: 'report',
      resourceId: dataset,
      details: { dataset, format: safeFormat, rowCount: table.rows.length },
    });

    const baseName = `${this.slug(table.title)}-${new Date().toISOString().slice(0, 10)}`;
    if (safeFormat === 'csv') {
      return {
        fileName: `${baseName}.csv`,
        contentType: 'text/csv; charset=utf-8',
        content: Buffer.from(this.toCsv(table.rows), 'utf8'),
      };
    }
    if (safeFormat === 'xlsx') {
      return {
        fileName: `${baseName}.xlsx`,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content: this.toXlsx(table),
      };
    }
    return {
      fileName: `${baseName}.pdf`,
      contentType: 'application/pdf',
      content: this.toPdf(table),
    };
  }

  private async countBy<T extends { workspaceId: string }>(
    workspaceId: string,
    column: string,
    repository: Repository<T>,
    tableAlias: string,
  ): Promise<Array<{ key: string | null; count: number }>> {
    const rows = await repository
      .createQueryBuilder(tableAlias)
      .select(`${tableAlias}.${column}`, 'key')
      .addSelect('COUNT(*)::int', 'count')
      .where(`${tableAlias}.workspace_id = :workspaceId`, { workspaceId })
      .groupBy(`${tableAlias}.${column}`)
      .orderBy('count', 'DESC')
      .getRawMany<{ key: string | null; count: number }>();
    return rows.map((row) => ({ key: row.key, count: Number(row.count) }));
  }

  private serializeStorage(workspace: WorkspaceEntity): Record<string, unknown> {
    const used = Number(workspace.storageUsedBytes);
    const quota = workspace.quotaLimitBytes ? Number(workspace.quotaLimitBytes) : 0;
    return {
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      usedBytes: workspace.storageUsedBytes,
      quotaBytes: workspace.quotaLimitBytes,
      quotaMode: workspace.quotaLimitBytes ? 'workspace_limit' : 'shared_account_storage',
      percentUsed: Number.isFinite(used) && Number.isFinite(quota) && quota > 0 ? Math.round((used / quota) * 100) : 0,
    };
  }

  private async assertReportPermission(actor: Actor, workspaceId: string): Promise<void> {
    if (!(await this.hasReportPermission(actor, workspaceId))) {
      throw new ForbiddenException({
        message: 'You do not have permission to view workspace reports.',
        errorCode: 'REPORT_PERMISSION_DENIED',
      });
    }
  }

  private async hasReportPermission(actor: Actor, workspaceId: string): Promise<boolean> {
    const permissionSets = [
      [Permission.WORKSPACE_ADMIN],
      [Permission.TASK_MANAGE],
      [Permission.WORKFLOW_MANAGE],
      [Permission.ISSUE_MANAGE],
      [Permission.AUDIT_LOG],
      [Permission.ADMIN_MANAGE],
    ];
    for (const permissions of permissionSets) {
      if (await this.workspaceAccessService.hasEffectivePermissions(actor.id, workspaceId, permissions)) {
        return true;
      }
    }
    return false;
  }

  private parseFormat(format: string): ReportFormat {
    if (format === 'csv' || format === 'xlsx' || format === 'pdf') {
      return format;
    }
    throw new BadRequestException({
      message: 'Unsupported report export format.',
      errorCode: 'REPORT_EXPORT_FORMAT_UNSUPPORTED',
    });
  }

  private async buildExportTable(actor: Actor, workspaceId: string, dataset: string): Promise<ExportTable> {
    await this.assertReportPermission(actor, workspaceId);
    if (dataset === 'tasks') {
      const rows = await this.taskRepository.find({ where: { workspaceId }, order: { updatedAt: 'DESC' }, take: 5000 });
      return {
        title: 'tasks',
        rows: rows.map((task) => ({
          id: task.id,
          title: task.title,
          type: task.taskType,
          status: task.status,
          priority: task.priority,
          assigneeId: task.assigneeId,
          reporterId: task.reporterId,
          dueDate: task.dueDate?.toISOString() ?? '',
          completedAt: task.completedAt?.toISOString() ?? '',
          relatedFileId: task.relatedFileId,
          relatedWorkflowInstanceId: task.relatedWorkflowInstanceId,
          updatedAt: task.updatedAt.toISOString(),
        })),
      };
    }
    if (dataset === 'tasks-by-assignee') {
      return { title: 'tasks-by-assignee', rows: await this.tasksByAssignee(actor, workspaceId) };
    }
    if (dataset === 'tasks-overdue') {
      return { title: 'tasks-overdue', rows: await this.overdueTasks(actor, workspaceId) };
    }
    if (dataset === 'workflows') {
      const rows = await this.workflowRepository.find({ where: { workspaceId }, order: { updatedAt: 'DESC' }, take: 5000 });
      return {
        title: 'workflows',
        rows: rows.map((workflow) => ({
          id: workflow.id,
          status: workflow.status,
          fileId: workflow.fileId,
          fileVersionId: workflow.fileVersionId,
          currentStepOrder: workflow.currentStepOrder,
          startedBy: workflow.startedBy,
          startedAt: workflow.startedAt?.toISOString() ?? '',
          completedAt: workflow.completedAt?.toISOString() ?? '',
          updatedAt: workflow.updatedAt.toISOString(),
        })),
      };
    }
    if (dataset === 'workflow-bottlenecks') {
      return { title: 'workflow-bottlenecks', rows: await this.workflowBottlenecks(actor, workspaceId) };
    }
    if (dataset === 'issues') {
      const rows = await this.issueRepository.find({ where: { workspaceId }, order: { updatedAt: 'DESC' }, take: 5000 });
      return {
        title: 'issues',
        rows: rows.map((issue) => ({
          id: issue.id,
          title: issue.title,
          status: issue.status,
          priority: issue.priority,
          severity: issue.severity,
          issueCategory: issue.issueCategory,
          assignedTo: issue.assignedTo,
          targetType: issue.targetType,
          targetId: issue.targetId,
          dueDate: issue.dueDate?.toISOString() ?? '',
          closedAt: issue.closedAt?.toISOString() ?? '',
          updatedAt: issue.updatedAt.toISOString(),
        })),
      };
    }
    if (dataset === 'issues-by-category') {
      return { title: 'issues-by-category', rows: await this.issuesByCategory(actor, workspaceId) };
    }
    if (dataset === 'queues') {
      return { title: 'queue-status', rows: await this.systemQueues(actor, workspaceId) };
    }
    if (dataset === 'storage') {
      return { title: 'storage-usage', rows: await this.storageUsage(actor, workspaceId) };
    }
    throw new BadRequestException({
      message: 'Unsupported report export dataset.',
      errorCode: 'REPORT_EXPORT_DATASET_UNSUPPORTED',
    });
  }

  private toCsv(rows: Array<Record<string, unknown>>): string {
    const headers = this.headers(rows);
    const lines = [
      headers.join(','),
      ...rows.map((row) => headers.map((header) => this.csvCell(row[header])).join(',')),
    ];
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  private csvCell(value: unknown): string {
    return csvCell(value);
  }

  private headers(rows: Array<Record<string, unknown>>): string[] {
    const headers = new Set<string>();
    rows.forEach((row) => Object.keys(row).forEach((key) => headers.add(key)));
    return headers.size > 0 ? [...headers] : ['empty'];
  }

  private toXlsx(table: ExportTable): Buffer {
    const headers = this.headers(table.rows);
    const sheetRows = [
      headers,
      ...table.rows.map((row) => headers.map((header) => row[header])),
    ];
    const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows
  .map((row, rowIndex) => `<row r="${rowIndex + 1}">${row
    .map((value, columnIndex) => {
      const cellRef = `${this.columnName(columnIndex + 1)}${rowIndex + 1}`;
      return `<c r="${cellRef}" t="inlineStr"><is><t>${this.xml(value)}</t></is></c>`;
    })
    .join('')}</row>`)
  .join('')}</sheetData></worksheet>`;
    const files = [
      {
        name: '[Content_Types].xml',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
      },
      {
        name: '_rels/.rels',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      },
      {
        name: 'xl/workbook.xml',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${this.xml(table.title).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      },
      { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
    ];
    return this.zip(files.map((file) => ({ name: file.name, content: Buffer.from(file.content, 'utf8') })));
  }

  private toPdf(table: ExportTable): Buffer {
    const headers = this.headers(table.rows);
    const lines = [
      table.title,
      `Generated: ${new Date().toISOString()}`,
      headers.join(' | '),
      ...table.rows.slice(0, 80).map((row) => headers.map((header) => String(row[header] ?? '')).join(' | ')),
    ].map((line) => line.slice(0, 150));
    if (table.rows.length > 80) {
      lines.push(`Truncated to 80 rows out of ${table.rows.length}. Use CSV/XLSX for full data.`);
    }
    const content = [
      'BT',
      '/F1 9 Tf',
      '40 800 Td',
      '12 TL',
      ...lines.map((line, index) => `${index === 0 ? '' : 'T* ' }(${this.pdf(line)}) Tj`),
      'ET',
    ].join('\n');
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Length ${Buffer.byteLength(content, 'utf8')} >>\nstream\n${content}\nendstream`,
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((object, index) => {
      offsets.push(Buffer.byteLength(pdf, 'utf8'));
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xrefOffset = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, 'utf8');
  }

  private columnName(index: number): string {
    let value = index;
    let name = '';
    while (value > 0) {
      const remainder = (value - 1) % 26;
      name = String.fromCharCode(65 + remainder) + name;
      value = Math.floor((value - 1) / 26);
    }
    return name;
  }

  private xml(value: unknown): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  private pdf(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  private slug(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'report';
  }

  private zip(files: Array<{ name: string; content: Buffer }>): Buffer {
    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;
    for (const file of files) {
      const name = Buffer.from(file.name, 'utf8');
      const crc = this.crc32(file.content);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0, 6);
      local.writeUInt16LE(0, 8);
      local.writeUInt16LE(0, 10);
      local.writeUInt16LE(0, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(file.content.length, 18);
      local.writeUInt32LE(file.content.length, 22);
      local.writeUInt16LE(name.length, 26);
      local.writeUInt16LE(0, 28);
      localParts.push(local, name, file.content);

      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(0, 8);
      central.writeUInt16LE(0, 10);
      central.writeUInt16LE(0, 12);
      central.writeUInt16LE(0, 14);
      central.writeUInt32LE(crc, 16);
      central.writeUInt32LE(file.content.length, 20);
      central.writeUInt32LE(file.content.length, 24);
      central.writeUInt16LE(name.length, 28);
      central.writeUInt16LE(0, 30);
      central.writeUInt16LE(0, 32);
      central.writeUInt16LE(0, 34);
      central.writeUInt16LE(0, 36);
      central.writeUInt32LE(0, 38);
      central.writeUInt32LE(offset, 42);
      centralParts.push(central, name);
      offset += local.length + name.length + file.content.length;
    }
    const centralOffset = offset;
    const central = Buffer.concat(centralParts);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(central.length, 12);
    end.writeUInt32LE(centralOffset, 16);
    end.writeUInt16LE(0, 20);
    return Buffer.concat([...localParts, central, end]);
  }

  private crc32(buffer: Buffer): number {
    let crc = 0xffffffff;
    for (const byte of buffer) {
      crc ^= byte;
      for (let index = 0; index < 8; index += 1) {
        crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  private readonly columnCache = new Map<string, boolean>();

  private async hasColumn(tableName: string, columnName: string): Promise<boolean> {
    const key = `${tableName}.${columnName}`;
    const cached = this.columnCache.get(key);
    if (cached !== undefined) return cached;
    const result = await this.issueRepository.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2 LIMIT 1`,
      [tableName, columnName],
    );
    const value = result.length > 0;
    this.columnCache.set(key, value);
    return value;
  }
}
